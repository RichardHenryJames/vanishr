package app.irlaround.api.plans;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.catalog.CatalogService;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.common.Cursors.Page;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Growth;
import app.irlaround.api.common.RateLimits;
import app.irlaround.api.common.Text;
import app.irlaround.api.media.Images;
import app.irlaround.api.messaging.ConversationService;
import app.irlaround.api.model.Dtos.CityRef;
import app.irlaround.api.model.Dtos.EventCard;
import app.irlaround.api.model.Dtos.LatLng;
import app.irlaround.api.model.Dtos.PlanDetail;
import app.irlaround.api.model.Dtos.PlanMember;
import app.irlaround.api.model.Dtos.PlanOption;
import app.irlaround.api.model.Dtos.PlanPreview;
import app.irlaround.api.model.Dtos.PlanSummary;
import app.irlaround.api.model.Dtos.PreviewOption;
import app.irlaround.api.model.Dtos.UserSummary;
import app.irlaround.api.model.Dtos.VenueSummary;
import app.irlaround.api.notifications.Notifier;
import app.irlaround.api.notifications.Notifier.Copy;
import app.irlaround.api.notifications.Targets;
import app.irlaround.api.social.Cards;
import app.irlaround.api.social.Patch;
import app.irlaround.api.users.Users;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Squad Plans. A plan is in exactly one state ({@code voting}, {@code finalized}, {@code cancelled}, {@code completed}) and every
 * transition locks the plan row first, so joins, votes and state changes are serialised per plan: capacity can't be overbooked
 * and a vote can't land in a plan that has just been finalised.
 */
@Service
public class PlanService {
    public record OptionInput(String title, String note, UUID eventId, UUID venueId) { }

    public record PlanInput(String title, String description, String timeLabel, Instant startsAt, Instant endsAt, UUID cityId, String joinPolicy,
                            Integer maxMembers, Instant votingClosesAt, List<OptionInput> options) { }

    public record InviteResult(int invited, int skipped) { }

    static final int MAX_OPEN_PLANS = 10;
    static final int MAX_OPTIONS = 8;
    static final int MAX_INVITES = 20;
    static final int VOTERS_SHOWN = 12;
    static final Set<String> PATCHABLE = Set.of("title", "description", "timeLabel", "startsAt", "endsAt", "joinPolicy", "maxMembers", "votingClosesAt");

    private record Plan(UUID id, UUID creatorId, UUID cityId, String title, String description, String timeLabel, Instant startsAt, Instant endsAt,
                        String status, UUID chosenOptionId, String shareToken, String joinPolicy, int maxMembers, Instant votingClosesAt,
                        Instant createdAt, String meRole, String meStatus) {
        boolean joined() {
            return "joined".equals(meStatus);
        }

        boolean host() {
            return joined() && "host".equals(meRole);
        }

        boolean open() {
            return status.equals("voting") || status.equals("finalized");
        }
    }

    private record OptionData(String title, String note, UUID eventId, UUID venueId) { }

    private final Db db;
    private final Users users;
    private final Images images;
    private final Cards cards;
    private final PlanCardsService summaries;
    private final Notifier notifier;
    private final ConversationService conversations;
    private final Growth growth;
    private final RateLimits limits;
    private final IrlProperties properties;
    private final Clock clock;
    private final CatalogService catalog;

    public PlanService(Db db, Users users, Images images, Cards cards, PlanCardsService summaries, Notifier notifier, ConversationService conversations,
                       Growth growth, RateLimits limits, IrlProperties properties, Clock clock, CatalogService catalog) {
        this.db = db;
        this.users = users;
        this.images = images;
        this.cards = cards;
        this.summaries = summaries;
        this.notifier = notifier;
        this.conversations = conversations;
        this.growth = growth;
        this.limits = limits;
        this.properties = properties;
        this.clock = clock;
        this.catalog = catalog;
    }

    // ------------------------------------------------------------------ lookup

    private static final String PLAN_COLUMNS = "p.id, p.creator_id, p.city_id, p.title, p.description, p.time_label, p.starts_at, p.ends_at, p.status, "
            + "p.chosen_option_id, p.share_token, p.join_policy, p.max_members, p.voting_closes_at, p.created_at, me.role AS me_role, me.status AS me_status";

    private Plan plan(UUID id, UUID viewer, boolean lock) {
        if (lock) db.list("SELECT 1 FROM irl.squad_plans WHERE id = :id FOR UPDATE", Db.p("id", id), (rs, i) -> 1); // separate statement: see CommunityService.lock
        return db.one("SELECT " + PLAN_COLUMNS + " FROM irl.squad_plans p LEFT JOIN irl.squad_plan_members me ON me.plan_id = p.id AND me.user_id = :viewer "
                        + "WHERE p.id = :id", Db.p("id", id, "viewer", viewer), (rs, i) -> map(rs))
                .orElseThrow(ApiException::notFound);
    }

    private Plan planByToken(String token, UUID viewer, boolean lock) {
        if (token == null || token.length() < 16 || token.length() > 64) throw ApiException.notFound();
        if (lock) db.list("SELECT 1 FROM irl.squad_plans WHERE share_token = :token FOR UPDATE", Db.p("token", token), (rs, i) -> 1);
        Plan plan = db.one("SELECT " + PLAN_COLUMNS + " FROM irl.squad_plans p LEFT JOIN irl.squad_plan_members me ON me.plan_id = p.id AND me.user_id = :viewer "
                        + "WHERE p.share_token = :token", Db.p("token", token, "viewer", viewer), (rs, i) -> map(rs))
                .orElseThrow(ApiException::notFound);
        UUID host = hostId(plan.id(), plan.creatorId());
        if (viewer != null && users.blockedEither(viewer, host)) throw ApiException.notFound();
        return plan;
    }

    private static Plan map(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new Plan(Db.uuid(rs, "id"), Db.uuid(rs, "creator_id"), Db.uuid(rs, "city_id"), rs.getString("title"), rs.getString("description"),
                rs.getString("time_label"), Db.instant(rs, "starts_at"), Db.instant(rs, "ends_at"), rs.getString("status"), Db.uuid(rs, "chosen_option_id"),
                rs.getString("share_token"), rs.getString("join_policy"), rs.getInt("max_members"), Db.instant(rs, "voting_closes_at"),
                Db.instant(rs, "created_at"), rs.getString("me_role"), rs.getString("me_status"));
    }

    private UUID hostId(UUID plan, UUID fallback) {
        return db.one("SELECT user_id FROM irl.squad_plan_members WHERE plan_id = :p AND role = 'host' LIMIT 1", Db.p("p", plan), (rs, i) -> Db.uuid(rs, "user_id"))
                .orElse(fallback);
    }

    /** Members and invitees may see a plan; everyone else gets 404 so that plans are not discoverable. */
    private Plan viewable(UUID id, UUID viewer) {
        Plan plan = plan(id, viewer, false);
        if (!plan.joined() && !"invited".equals(plan.meStatus())) throw ApiException.notFound();
        return plan;
    }

    private Plan joinedMember(UUID id, UUID viewer, boolean lock) {
        Plan plan = plan(id, viewer, lock);
        if (plan.joined()) return plan;
        if ("invited".equals(plan.meStatus())) throw ApiException.forbidden("Accept the invitation to join this plan first.");
        throw ApiException.notFound();
    }

    private Plan hostOf(UUID id, UUID viewer, boolean lock) {
        Plan plan = joinedMember(id, viewer, lock);
        if (!plan.host()) throw ApiException.forbidden("Only the host can do that.");
        return plan;
    }

    private static void requireVoting(Plan plan) {
        if (!"voting".equals(plan.status())) throw ApiException.conflict("This plan is no longer voting.");
    }

    // ------------------------------------------------------------------ read

    public PlanDetail detail(UUID id, UUID viewer) {
        return assemble(viewable(id, viewer), viewer);
    }

    private PlanDetail assemble(Plan plan, UUID viewer) {
        PlanSummary summary = summaries.summaries(List.of(plan.id()), viewer).stream().findFirst().orElseThrow(ApiException::notFound);
        boolean member = plan.joined();
        record Raw(UUID id, String title, String note, UUID event, UUID venue, int position, UUID creator) { }
        List<Raw> options = db.list("SELECT id, title, note, event_id, venue_id, position, created_by FROM irl.squad_plan_options WHERE plan_id = :p ORDER BY position, created_at, id",
                Db.p("p", plan.id()), (rs, i) -> new Raw(Db.uuid(rs, "id"), rs.getString("title"), rs.getString("note"), Db.uuid(rs, "event_id"),
                        Db.uuid(rs, "venue_id"), rs.getInt("position"), Db.uuid(rs, "created_by")));
        record Vote(UUID option, UUID user) { }
        List<Vote> votes = db.list("SELECT v.option_id, v.user_id FROM irl.squad_plan_votes v JOIN irl.squad_plan_members m ON m.plan_id = v.plan_id AND m.user_id = v.user_id "
                        + "AND m.status = 'joined' WHERE v.plan_id = :p ORDER BY v.created_at, v.user_id", Db.p("p", plan.id()),
                (rs, i) -> new Vote(Db.uuid(rs, "option_id"), Db.uuid(rs, "user_id")));
        record Member(UUID user, String role, String status, Instant joinedAt) { }
        List<Member> members = db.list("SELECT m.user_id, m.role, m.status, m.joined_at FROM irl.squad_plan_members m WHERE m.plan_id = :p AND (m.status = 'joined'"
                        + (member ? " OR m.status = 'invited'" : "") + ") AND (" + Users.notBlocked("m.user_id", viewer) + (member ? "" : " AND m.role = 'host'") + ") "
                        + "ORDER BY (m.role = 'host') DESC, m.joined_at, m.user_id", Db.p("p", plan.id(), "viewer", viewer),
                (rs, i) -> new Member(Db.uuid(rs, "user_id"), rs.getString("role"), rs.getString("status"), Db.instant(rs, "joined_at")));

        List<UUID> userIds = new ArrayList<>(members.stream().map(Member::user).toList());
        votes.forEach(v -> userIds.add(v.user()));
        Map<UUID, UserSummary> people = users.summaries(userIds);
        Map<UUID, EventCard> events = cards.eventMap(options.stream().map(Raw::event).filter(java.util.Objects::nonNull).toList(), viewer);
        Map<UUID, VenueSummary> venues = venues(options.stream().map(Raw::venue).filter(java.util.Objects::nonNull).toList());
        List<UUID> creators = member ? options.stream().map(Raw::creator).filter(java.util.Objects::nonNull).distinct().toList() : List.of();
        Set<UUID> shownCreators = creators.isEmpty() ? Set.of() : new LinkedHashSet<>(db.column("SELECT u.id FROM irl.users u WHERE u.id IN (:ids) AND "
                + Users.notBlocked("u.id", viewer), Db.p("ids", creators, "viewer", viewer), UUID.class));

        List<PlanOption> optionViews = new ArrayList<>();
        for (Raw o : options) {
            List<UUID> voterIds = votes.stream().filter(v -> v.option().equals(o.id())).map(Vote::user).toList();
            boolean byMe = viewer != null && voterIds.contains(viewer);
            List<UserSummary> voters = member ? voterIds.stream().limit(VOTERS_SHOWN).map(people::get).filter(java.util.Objects::nonNull).toList() : List.of();
            optionViews.add(new PlanOption(o.id(), o.title(), o.note(), o.event() == null ? null : events.get(o.event()), o.venue() == null ? null : venues.get(o.venue()),
                    o.position(), voterIds.size(), voters, byMe, o.creator() != null && shownCreators.contains(o.creator()) ? o.creator() : null));
        }
        CityRef city = plan.cityId() == null ? null : db.one("SELECT slug, name FROM irl.cities WHERE id = :id", Db.p("id", plan.cityId()),
                (rs, i) -> new CityRef(rs.getString("slug"), rs.getString("name"))).orElse(null);
        UUID conversation = member ? db.one("SELECT id FROM irl.conversations WHERE kind = 'plan' AND plan_id = :p", Db.p("p", plan.id()),
                (rs, i) -> Db.uuid(rs, "id")).orElse(null) : null;
        List<PlanMember> memberViews = members.stream().filter(m -> people.containsKey(m.user()))
                .map(m -> new PlanMember(people.get(m.user()), m.role(), m.status(), m.joinedAt())).toList();
        return new PlanDetail(summary, plan.description(), city, plan.endsAt(), optionViews, memberViews, plan.chosenOptionId(), plan.joinPolicy(),
                plan.maxMembers(), plan.votingClosesAt(), member ? shareUrl(plan.shareToken()) : null, conversation, plan.createdAt());
    }

    String shareUrl(String token) {
        return properties.baseUrl() + "/p/" + token;
    }

    private Map<UUID, VenueSummary> venues(List<UUID> ids) {
        if (ids.isEmpty()) return Map.of();
        Map<UUID, VenueSummary> found = cards.venueMap(ids, null);
        if (found != null) return found;
        Map<UUID, VenueSummary> fallback = new LinkedHashMap<>();
        db.list("SELECT v.id, v.slug, c.slug AS city_slug, v.name, v.locality, v.address, ST_Y(v.location::geometry) AS lat, ST_X(v.location::geometry) AS lng, "
                        + "v.category_ids, v.kind, v.confidence, v.venue_type, v.attribution, " + Images.columns("m", "cover") + " FROM irl.venues v JOIN irl.cities c ON c.id = v.city_id "
                        + "LEFT JOIN irl.media_assets m ON m.id = irl.venue_cover(v.cover_media_id, v.id, v.venue_type, v.category_ids) AND m.status = 'ready' WHERE v.id IN (:ids)", Db.p("ids", ids),
                (rs, i) -> new VenueSummary(Db.uuid(rs, "id"), rs.getString("slug"), rs.getString("city_slug"), rs.getString("name"), rs.getString("locality"),
                        rs.getString("address"), new LatLng(rs.getDouble("lat"), rs.getDouble("lng")), images.read(rs, "cover"), Db.strings(rs, "category_ids"),
                        rs.getString("kind"), null, rs.getString("confidence"), 0, rs.getString("venue_type"), rs.getString("attribution"), 0))
                .forEach(v -> fallback.put(v.id(), v));
        return fallback;
    }

    public Page<PlanSummary> mine(UUID me, String cursor, Integer requested) {
        int limit = Cursors.limit(requested);
        Cursors.TimeKey key = Cursors.decodeTimeId(cursor);
        var params = Db.p("viewer", me, "limit", limit + 1);
        String paging = "";
        if (key != null) {
            paging = " AND (p.updated_at, p.id) < (cast(:t AS timestamptz), cast(:id AS uuid))";
            Db.add(params, "t", key.time());
            Db.add(params, "id", key.id());
        }
        record Ref(UUID id, Instant updatedAt) { }
        List<Ref> rows = db.list("SELECT p.id, p.updated_at FROM irl.squad_plan_members m JOIN irl.squad_plans p ON p.id = m.plan_id WHERE m.user_id = :viewer "
                        + "AND m.status IN ('joined', 'invited') AND " + Users.notBlocked("p.creator_id", me) + paging + " ORDER BY p.updated_at DESC, p.id DESC LIMIT :limit",
                params, (rs, i) -> new Ref(Db.uuid(rs, "id"), Db.instant(rs, "updated_at")));
        return Cursors.page(rows, limit, r -> Cursors.encodeTime(r.updatedAt(), r.id()), shown -> summaries.summaries(shown.stream().map(Ref::id).toList(), me));
    }

    public PlanPreview preview(String token, UUID viewer) {
        Plan plan = planByToken(token, viewer, false);
        UserSummary host = users.summary(hostId(plan.id(), plan.creatorId()));
        int joined = (int) db.count("SELECT count(*) FROM irl.squad_plan_members WHERE plan_id = :p AND status = 'joined'", Db.p("p", plan.id()));
        boolean standIns = catalog.standInPhotos();
        List<PreviewOption> options = db.list("SELECT o.title, " + Images.columns("m", "cover") + " FROM irl.squad_plan_options o LEFT JOIN irl.events e ON e.id = o.event_id "
                        + "LEFT JOIN irl.venues v ON v.id = o.venue_id LEFT JOIN irl.media_assets m ON m.id = coalesce("
                        + "CASE WHEN e.id IS NOT NULL THEN irl.event_cover(e.cover_media_id, e.venue_id, e.id, e.primary_category_id) END, "
                        + "CASE WHEN v.id IS NOT NULL THEN irl.venue_cover(v.cover_media_id, v.id, v.venue_type, v.category_ids) END, "
                        + "irl.stock_cover(o.id, 'default')) AND m.status = 'ready' "
                        + "WHERE o.plan_id = :p ORDER BY o.position, o.id LIMIT " + MAX_OPTIONS, Db.p("p", plan.id()),
                (rs, i) -> {
                    var cover = images.read(rs, "cover");
                    // a bare URL can't say it is a stand-in photo, so none is sent while those are switched off
                    return new PreviewOption(rs.getString("title"), cover == null || cover.representative() && !standIns ? null : cover.urls().get("md"));
                });
        boolean joinable = plan.open() && "link".equals(plan.joinPolicy()) && joined < plan.maxMembers();
        String timeZone = plan.cityId() == null ? null : db.one("SELECT timezone FROM irl.cities WHERE id = :id", Db.p("id", plan.cityId()),
                (rs, i) -> rs.getString(1)).orElse(null);
        return new PlanPreview(plan.title(), plan.timeLabel(), plan.startsAt(), timeZone, plan.status(), host, joined, plan.maxMembers(), options, joinable);
    }

    // ------------------------------------------------------------------ create

    @Transactional
    public UUID create(UUID user, PlanInput in, Runnable beforeInsert) {
        Instant now = clock.instant();
        String title = Text.clean(in.title());
        String description = Text.clean(in.description());
        String timeLabel = Text.clean(in.timeLabel());
        String policy = in.joinPolicy() == null ? "link" : in.joinPolicy();
        int max = in.maxMembers() == null ? 20 : in.maxMembers();
        Text.Checks checks = Text.checks();
        checks.require(title != null, "title", "Give the plan a title.").length(title, 3, 100, "title").length(description, 0, 1000, "description")
                .length(timeLabel, 0, 60, "timeLabel");
        checks.require(Set.of("link", "invited_only").contains(policy), "joinPolicy", "Choose link or invited_only.");
        checks.require(max >= 2 && max <= 100, "maxMembers", "Choose between 2 and 100 people.");
        timeChecks(checks, in.startsAt(), in.endsAt(), in.votingClosesAt(), now);
        List<OptionInput> optionInputs = in.options() == null ? List.of() : in.options();
        checks.require(optionInputs.size() <= MAX_OPTIONS, "options", "A plan can have at most " + MAX_OPTIONS + " options.");
        checks.verify();
        UUID city = in.cityId() != null ? in.cityId() : db.one("SELECT city_id FROM irl.users WHERE id = :u", Db.p("u", user), (rs, i) -> Db.uuid(rs, "city_id")).orElse(null);
        if (in.cityId() != null && !db.exists("SELECT 1 FROM irl.cities WHERE id = :id AND status <> 'hidden'", Db.p("id", in.cityId())))
            throw ApiException.invalid("cityId", "Choose a city from the list.");
        List<OptionData> options = new ArrayList<>();
        for (int i = 0; i < optionInputs.size(); i++) options.add(resolveOption(optionInputs.get(i), "options[" + i + "]."));

        db.count("SELECT count(*) FROM (SELECT pg_advisory_xact_lock(hashtextextended(:u, 0))) x", Db.p("u", user.toString()));
        if (db.count("SELECT count(*) FROM irl.squad_plans WHERE creator_id = :u AND status IN ('voting', 'finalized')", Db.p("u", user)) >= MAX_OPEN_PLANS)
            throw ApiException.conflict("You have " + MAX_OPEN_PLANS + " open plans. Finish or cancel one first.");
        beforeInsert.run();
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.squad_plans (id, creator_id, city_id, title, description, time_label, starts_at, ends_at, share_token, join_policy, max_members, voting_closes_at) "
                        + "VALUES (:id, :u, :city, :title, :description, :label, :starts, :ends, :token, :policy, :max, :closes)",
                Db.p("id", id, "u", user, "city", city, "title", title, "description", description, "label", timeLabel, "starts", in.startsAt(), "ends", in.endsAt(),
                        "token", newToken(), "policy", policy, "max", max, "closes", in.votingClosesAt()));
        db.update("INSERT INTO irl.squad_plan_members (plan_id, user_id, role, status) VALUES (:p, :u, 'host', 'joined')", Db.p("p", id, "u", user));
        int position = 0;
        for (OptionData option : options) insertOption(id, option, user, position++);
        growth.firstAction(user, "plan_create");
        return id;
    }

    private void timeChecks(Text.Checks checks, Instant startsAt, Instant endsAt, Instant closesAt, Instant now) {
        checks.require(startsAt == null || startsAt.isAfter(now.minus(Duration.ofMinutes(5))), "startsAt", "Choose a time in the future.");
        checks.require(endsAt == null || startsAt == null || !endsAt.isBefore(startsAt), "endsAt", "The end can't be before the start.");
        checks.require(endsAt == null || startsAt != null, "endsAt", "Set a start time first.");
        checks.require(closesAt == null || closesAt.isAfter(now), "votingClosesAt", "Choose a closing time in the future.");
        checks.require(closesAt == null || startsAt == null || !closesAt.isAfter(startsAt), "votingClosesAt", "Voting must close before the plan starts.");
    }

    private static String newToken() {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(Text.bytes(24));
    }

    private OptionData resolveOption(OptionInput in, String prefix) {
        if (in == null) throw ApiException.invalid(prefix + "title", "Give the option a title.");
        String title = Text.clean(in.title());
        String note = Text.clean(in.note());
        if (note != null && note.codePointCount(0, note.length()) > 300) throw ApiException.invalid(prefix + "note", "Use at most 300 characters.");
        String derived = null;
        if (in.eventId() != null) {
            derived = db.one("SELECT title FROM irl.events WHERE id = :id AND status = 'published' AND visibility IN ('public', 'unlisted')", Db.p("id", in.eventId()),
                    (rs, i) -> rs.getString(1)).orElseThrow(() -> ApiException.invalid(prefix + "eventId", "That event isn't available."));
        }
        if (in.venueId() != null) {
            String venue = db.one("SELECT name FROM irl.venues WHERE id = :id AND status = 'active'", Db.p("id", in.venueId()), (rs, i) -> rs.getString(1))
                    .orElseThrow(() -> ApiException.invalid(prefix + "venueId", "That place isn't available."));
            if (derived == null) derived = venue;
        }
        if (title == null) title = derived;
        if (title == null) throw ApiException.invalid(prefix + "title", "Give the option a title.");
        if (title.codePointCount(0, title.length()) > 100) title = title.substring(0, Math.min(title.length(), 100));
        if (title.codePointCount(0, title.length()) < 2) throw ApiException.invalid(prefix + "title", "Use at least 2 characters.");
        return new OptionData(title, note, in.eventId(), in.venueId());
    }

    private void insertOption(UUID plan, OptionData o, UUID by, int position) {
        db.update("INSERT INTO irl.squad_plan_options (plan_id, title, note, event_id, venue_id, position, created_by) VALUES (:p, :t, :n, :e, :v, :pos, :by)",
                Db.p("p", plan, "t", o.title(), "n", o.note(), "e", o.eventId(), "v", o.venueId(), "pos", position, "by", by));
    }

    // ------------------------------------------------------------------ update

    @Transactional
    public void update(UUID user, UUID id, Patch patch) {
        Plan plan = hostOf(id, user, true);
        requireVoting(plan);
        if (patch.isEmpty()) throw ApiException.badRequest("Nothing to change.");
        Instant now = clock.instant();
        var set = new ArrayList<String>();
        var params = Db.p("id", id);
        Text.Checks checks = Text.checks();
        if (patch.has("title")) {
            String title = patch.text("title");
            checks.require(title != null, "title", "Give the plan a title.").length(title, 3, 100, "title");
            set.add("title = :title");
            Db.add(params, "title", title);
        }
        if (patch.has("description")) {
            String description = patch.text("description");
            checks.length(description, 0, 1000, "description");
            set.add("description = :description");
            Db.add(params, "description", description);
        }
        if (patch.has("timeLabel")) {
            String label = patch.text("timeLabel");
            checks.length(label, 0, 60, "timeLabel");
            set.add("time_label = :label");
            Db.add(params, "label", label);
        }
        if (patch.has("joinPolicy")) {
            String policy = patch.text("joinPolicy");
            checks.require(policy != null && Set.of("link", "invited_only").contains(policy), "joinPolicy", "Choose link or invited_only.");
            set.add("join_policy = :policy");
            Db.add(params, "policy", policy);
        }
        if (patch.has("maxMembers")) {
            Integer max = patch.integer("maxMembers");
            long joined = db.count("SELECT count(*) FROM irl.squad_plan_members WHERE plan_id = :p AND status = 'joined'", Db.p("p", id));
            checks.require(max != null && max >= 2 && max <= 100, "maxMembers", "Choose between 2 and 100 people.");
            checks.require(max == null || max >= joined, "maxMembers", "Already " + joined + " people have joined.");
            set.add("max_members = :max");
            Db.add(params, "max", max);
        }
        Instant starts = patch.has("startsAt") ? patch.instant("startsAt") : plan.startsAt();
        Instant ends = patch.has("endsAt") ? patch.instant("endsAt") : plan.endsAt();
        Instant closes = patch.has("votingClosesAt") ? patch.instant("votingClosesAt") : plan.votingClosesAt();
        if (patch.has("startsAt") || patch.has("endsAt") || patch.has("votingClosesAt")) {
            checks.require(!patch.has("startsAt") || starts == null || starts.isAfter(now.minus(Duration.ofMinutes(5))), "startsAt", "Choose a time in the future.");
            checks.require(ends == null || starts == null || !ends.isBefore(starts), "endsAt", "The end can't be before the start.");
            checks.require(!patch.has("endsAt") || ends == null || starts != null, "endsAt", "Set a start time first.");
            checks.require(!patch.has("votingClosesAt") || closes == null || closes.isAfter(now), "votingClosesAt", "Choose a closing time in the future.");
            checks.require(closes == null || starts == null || !closes.isAfter(starts), "votingClosesAt", "Voting must close before the plan starts.");
            if (patch.has("startsAt")) { set.add("starts_at = :starts"); Db.add(params, "starts", starts); }
            if (patch.has("endsAt")) { set.add("ends_at = :ends"); Db.add(params, "ends", ends); }
            if (patch.has("votingClosesAt")) { set.add("voting_closes_at = :closes, deadline_handled_at = NULL"); Db.add(params, "closes", closes); }
        }
        checks.verify();
        db.update("UPDATE irl.squad_plans SET " + String.join(", ", set) + ", updated_at = now() WHERE id = :id", params);
        if (patch.has("startsAt") || patch.has("title")) notifyMembers(plan, user, "plan_update", Copy.of("Plan updated: " + plan.title(), "प्लान बदला गया: " + plan.title()),
                null, "plan_update:" + id + ":" + LocalDate.now(ZoneOffset.UTC));
    }

    // ------------------------------------------------------------------ options

    @Transactional
    public void addOption(UUID user, UUID id, OptionInput input) {
        Plan plan = joinedMember(id, user, true);
        requireVoting(plan);
        if (db.count("SELECT count(*) FROM irl.squad_plan_options WHERE plan_id = :p", Db.p("p", id)) >= MAX_OPTIONS)
            throw ApiException.conflict("A plan can have at most " + MAX_OPTIONS + " options.");
        OptionData option = resolveOption(input, "");
        int position = db.value("SELECT coalesce(max(position), -1) + 1 FROM irl.squad_plan_options WHERE plan_id = :p", Db.p("p", id), Integer.class);
        insertOption(id, option, user, position);
        db.update("UPDATE irl.squad_plans SET updated_at = now() WHERE id = :id", Db.p("id", id));
    }

    @Transactional
    public void removeOption(UUID user, UUID id, UUID optionId) {
        Plan plan = joinedMember(id, user, true);
        requireVoting(plan);
        UUID creator = db.one("SELECT created_by FROM irl.squad_plan_options WHERE id = :o AND plan_id = :p", Db.p("o", optionId, "p", id), (rs, i) -> Db.uuid(rs, "created_by"))
                .orElseThrow(ApiException::notFound);
        if (!plan.host()) {
            if (!user.equals(creator)) throw ApiException.forbidden("Only the host or the person who added it can remove an option.");
            if (plan.votingClosesAt() != null && !plan.votingClosesAt().isAfter(clock.instant())) throw ApiException.conflict("Voting has closed. Only the host can change the options now.");
        }
        db.update("DELETE FROM irl.squad_plan_options WHERE id = :o", Db.p("o", optionId));
        db.update("UPDATE irl.squad_plans SET updated_at = now() WHERE id = :id", Db.p("id", id));
    }

    // ------------------------------------------------------------------ voting

    /** Approval voting: replaces all of the caller's votes in one transaction; the most approvals wins. */
    @Transactional
    public void vote(UUID user, UUID id, List<UUID> optionIds) {
        Plan plan = joinedMember(id, user, true);
        requireVoting(plan);
        if (plan.votingClosesAt() != null && !plan.votingClosesAt().isAfter(clock.instant())) throw ApiException.conflict("Voting has closed. The host will pick the winner.");
        if (optionIds == null) throw ApiException.invalid("optionIds", "Choose the options you like, or none.");
        Set<UUID> chosen = new LinkedHashSet<>(optionIds);
        if (chosen.contains(null)) throw ApiException.invalid("optionIds", "That option isn't part of this plan.");
        if (!chosen.isEmpty()) {
            long known = db.count("SELECT count(*) FROM irl.squad_plan_options WHERE plan_id = :p AND id IN (:ids)", Db.p("p", id, "ids", chosen));
            if (known != chosen.size()) throw ApiException.invalid("optionIds", "That option isn't part of this plan.");
        }
        db.update("DELETE FROM irl.squad_plan_votes WHERE plan_id = :p AND user_id = :u", Db.p("p", id, "u", user));
        for (UUID option : chosen) {
            db.update("INSERT INTO irl.squad_plan_votes (plan_id, option_id, user_id) VALUES (:p, :o, :u)", Db.p("p", id, "o", option, "u", user));
        }
        if (!chosen.isEmpty() && !plan.host()) {
            UUID host = hostId(id, plan.creatorId());
            String name = notifier.displayName(user);
            notifier.send(host, "plan_vote", Copy.of(name + " voted on " + plan.title(), name + " ने \"" + plan.title() + "\" पर वोट दिया"), null, user, Targets.plan(id),
                    "plan_vote:" + id + ":" + user + ":" + LocalDate.now(ZoneOffset.UTC));
        }
    }

    // ------------------------------------------------------------------ state changes

    @Transactional
    public void finalizePlan(UUID user, UUID id, UUID optionId) {
        Plan plan = hostOf(id, user, true);
        requireVoting(plan);
        if (optionId == null) throw ApiException.invalid("optionId", "Choose the option to go with.");
        if (!db.exists("SELECT 1 FROM irl.squad_plan_options WHERE id = :o AND plan_id = :p", Db.p("o", optionId, "p", id)))
            throw ApiException.invalid("optionId", "That option isn't part of this plan.");
        finalizeLocked(plan, optionId, user);
    }

    /** Shared by the host's finalize and the voting-deadline job. The plan row must be locked and voting. */
    private void finalizeLocked(Plan plan, UUID optionId, UUID actor) {
        var option = db.one("SELECT o.title, e.starts_at, e.ends_at FROM irl.squad_plan_options o LEFT JOIN irl.events e ON e.id = o.event_id WHERE o.id = :o",
                Db.p("o", optionId), (rs, i) -> new Object[]{rs.getString("title"), Db.instant(rs, "starts_at"), Db.instant(rs, "ends_at")}).orElseThrow();
        Instant eventStart = (Instant) option[1];
        db.update("UPDATE irl.squad_plans SET status = 'finalized', chosen_option_id = :o, starts_at = CASE WHEN cast(:s AS timestamptz) IS NOT NULL THEN :s ELSE starts_at END, "
                        + "ends_at = CASE WHEN cast(:s AS timestamptz) IS NOT NULL THEN cast(:e AS timestamptz) ELSE ends_at END, updated_at = now() WHERE id = :id",
                Db.p("o", optionId, "s", eventStart, "e", option[2], "id", plan.id()));
        String chosen = (String) option[0];
        notifyMembers(plan, actor, "plan_finalized", Copy.of("It's decided: " + chosen, "तय हो गया: " + chosen), Copy.same(plan.title()), "plan_finalized:" + plan.id());
        conversations.systemMessage("plan", plan.id(), "Final plan: " + chosen);
    }

    @Transactional
    public void cancel(UUID user, UUID id) {
        Plan plan = hostOf(id, user, true);
        if (!plan.open()) throw ApiException.conflict("This plan is already " + plan.status() + ".");
        db.update("UPDATE irl.squad_plans SET status = 'cancelled', closed_at = now(), updated_at = now() WHERE id = :id", Db.p("id", id));
        closeInvitations(id, "revoked");
        notifyMembers(plan, user, "plan_cancelled", Copy.of("Plan cancelled: " + plan.title(), "प्लान रद्द हुआ: " + plan.title()), null, "plan_cancelled:" + id);
        conversations.systemMessage("plan", id, "This plan was cancelled.");
    }

    @Transactional
    public void complete(UUID user, UUID id) {
        Plan plan = hostOf(id, user, true);
        if (!"finalized".equals(plan.status())) throw ApiException.conflict("Only a finalised plan can be completed.");
        if (plan.startsAt() != null && plan.startsAt().isAfter(clock.instant())) throw ApiException.conflict("You can complete a plan once it has started.");
        completeLocked(id);
    }

    private void completeLocked(UUID id) {
        db.update("UPDATE irl.squad_plans SET status = 'completed', closed_at = now(), updated_at = now() WHERE id = :id", Db.p("id", id));
        closeInvitations(id, "expired");
    }

    private void closeInvitations(UUID plan, String status) {
        db.update("UPDATE irl.invitations SET status = :s, responded_at = now() WHERE plan_id = :p AND status = 'pending'", Db.p("s", status, "p", plan));
        db.update("DELETE FROM irl.squad_plan_members WHERE plan_id = :p AND status = 'invited'", Db.p("p", plan));
    }

    // ------------------------------------------------------------------ membership

    @Transactional
    public void leave(UUID user, UUID id) {
        Plan plan = joinedMember(id, user, true);
        long others = db.count("SELECT count(*) FROM irl.squad_plan_members WHERE plan_id = :p AND status = 'joined' AND user_id <> :u", Db.p("p", id, "u", user));
        if (plan.host()) {
            if (others > 0) throw ApiException.conflict("Cancel the plan or finalise it before you leave. Others have joined.");
            if (plan.open()) {
                db.update("UPDATE irl.squad_plans SET status = 'cancelled', closed_at = now(), updated_at = now() WHERE id = :id", Db.p("id", id));
                closeInvitations(id, "revoked");
            }
        }
        db.update("DELETE FROM irl.squad_plan_votes WHERE plan_id = :p AND user_id = :u", Db.p("p", id, "u", user));
        db.update("UPDATE irl.squad_plan_members SET status = 'left' WHERE plan_id = :p AND user_id = :u", Db.p("p", id, "u", user));
        db.update("UPDATE irl.conversation_members SET left_at = now() WHERE user_id = :u AND left_at IS NULL AND conversation_id IN "
                + "(SELECT id FROM irl.conversations WHERE kind = 'plan' AND plan_id = :p)", Db.p("u", user, "p", id));
    }

    @Transactional
    public UUID joinByLink(UUID user, String token) {
        Plan plan = planByToken(token, user, true);
        if (plan.joined()) return plan.id();
        if (!plan.open()) throw ApiException.conflict("This plan is closed.");
        if (!"link".equals(plan.joinPolicy())) throw ApiException.forbidden("This plan is invitation only.");
        join(plan, user);
        db.update("UPDATE irl.invitations SET status = 'accepted', responded_at = now() WHERE plan_id = :p AND invitee_id = :u AND status = 'pending'", Db.p("p", plan.id(), "u", user));
        return plan.id();
    }

    /** Joins on behalf of an accepted invitation (whatever the join policy). */
    @Transactional
    public void joinByInvitation(UUID user, UUID id) {
        Plan plan = plan(id, user, true);
        if (plan.joined()) return;
        if (!plan.open()) throw ApiException.conflict("This plan is closed.");
        join(plan, user);
    }

    /** True when the plan can still take part; used to expire stale invitations. */
    boolean isOpen(UUID id) {
        return db.exists("SELECT 1 FROM irl.squad_plans WHERE id = :id AND status IN ('voting', 'finalized')", Db.p("id", id));
    }

    private void join(Plan plan, UUID user) {
        if (users.blockedEither(user, hostId(plan.id(), plan.creatorId()))) throw ApiException.notFound();
        long joined = db.count("SELECT count(*) FROM irl.squad_plan_members WHERE plan_id = :p AND status = 'joined'", Db.p("p", plan.id()));
        if (joined >= plan.maxMembers()) throw ApiException.conflict("This plan is full.");
        db.update("INSERT INTO irl.squad_plan_members (plan_id, user_id, role, status) VALUES (:p, :u, 'member', 'joined') "
                + "ON CONFLICT (plan_id, user_id) DO UPDATE SET status = 'joined', joined_at = now()", Db.p("p", plan.id(), "u", user));
        growth.firstAction(user, "plan_join");
        String name = notifier.displayName(user);
        notifier.send(hostId(plan.id(), plan.creatorId()), "plan_update", Copy.of(name + " joined " + plan.title(), name + " \"" + plan.title() + "\" में शामिल हुए"), null, user,
                Targets.plan(plan.id()), "plan_join:" + plan.id() + ":" + user);
        conversations.addMemberIfExists("plan", plan.id(), user);
    }

    @Transactional
    public void declineInvitation(UUID user, UUID planId) {
        db.update("UPDATE irl.squad_plan_members SET status = 'declined' WHERE plan_id = :p AND user_id = :u AND status = 'invited'", Db.p("p", planId, "u", user));
    }

    @Transactional
    public UUID rotateToken(UUID user, UUID id) {
        hostOf(id, user, true);
        db.update("UPDATE irl.squad_plans SET share_token = :t, updated_at = now() WHERE id = :id", Db.p("t", newToken(), "id", id));
        return id;
    }

    @Transactional
    public InviteResult invite(UUID user, UUID id, List<UUID> userIds, String message) {
        Plan plan = joinedMember(id, user, true);
        if (!plan.open()) throw ApiException.conflict("This plan is closed.");
        if ("invited_only".equals(plan.joinPolicy()) && !plan.host()) throw ApiException.forbidden("Only the host can invite people to this plan.");
        if (userIds == null || userIds.isEmpty()) throw ApiException.invalid("userIds", "Choose who to invite.");
        if (userIds.size() > MAX_INVITES) throw ApiException.invalid("userIds", "Invite at most " + MAX_INVITES + " people at a time.");
        String note = Text.clean(message);
        if (note != null && note.codePointCount(0, note.length()) > 200) throw ApiException.invalid("message", "Use at most 200 characters.");
        limits.require("invite:" + user, 60, 3600);
        Set<UUID> unique = new LinkedHashSet<>(userIds);
        int invited = 0;
        String name = notifier.displayName(user);
        UUID host = hostId(id, plan.creatorId());
        for (UUID invitee : unique) {
            if (invitee == null || invitee.equals(user) || users.blockedEither(user, invitee) || users.blockedEither(host, invitee)) continue;
            // Only people who follow the inviter: an invitation carries the inviter's own words to their phone.
            if (!users.follows(invitee, user)) continue;
            if (!db.exists("SELECT 1 FROM irl.users WHERE id = :id AND status = 'active'", Db.p("id", invitee))) continue;
            if (db.exists("SELECT 1 FROM irl.squad_plan_members WHERE plan_id = :p AND user_id = :u AND status = 'joined'", Db.p("p", id, "u", invitee))) continue;
            UUID invitation = UUID.randomUUID();
            int inserted = db.update("INSERT INTO irl.invitations (id, kind, inviter_id, invitee_id, plan_id, message) VALUES (:id, 'plan', :i, :u, :p, :m) ON CONFLICT DO NOTHING",
                    Db.p("id", invitation, "i", user, "u", invitee, "p", id, "m", note));
            if (inserted == 0) continue;
            db.update("INSERT INTO irl.squad_plan_members (plan_id, user_id, role, status) VALUES (:p, :u, 'member', 'invited') "
                    + "ON CONFLICT (plan_id, user_id) DO UPDATE SET status = 'invited'", Db.p("p", id, "u", invitee));
            invited++;
            notifier.send(invitee, "invitation", Copy.of(name + " invited you to " + plan.title(), name + " ने आपको \"" + plan.title() + "\" प्लान में बुलाया"), null, user,
                    Targets.plan(id), "invitation:" + invitation);
        }
        return new InviteResult(invited, unique.size() - invited);
    }

    // ------------------------------------------------------------------ notifications

    private void notifyMembers(Plan plan, UUID actor, String type, Copy title, Copy body, String dedupe) {
        List<UUID> members = db.column("SELECT user_id FROM irl.squad_plan_members WHERE plan_id = :p AND status = 'joined' AND user_id <> coalesce(cast(:a AS uuid), cast('00000000-0000-0000-0000-000000000000' AS uuid)) "
                + "LIMIT 200", Db.p("p", plan.id(), "a", actor), UUID.class);
        notifier.sendAll(members, type, title, body, actor, Targets.plan(plan.id()), member -> dedupe);
    }

    // ------------------------------------------------------------------ jobs (invoked by PlanJobs and by tests)

    /** Closes voting for plans whose deadline passed: a single leader wins automatically, otherwise the host is asked to decide. */
    @Transactional
    public int processDeadlines(Instant now) {
        List<UUID> due = db.column("SELECT id FROM irl.squad_plans WHERE status = 'voting' AND voting_closes_at <= :now AND deadline_handled_at IS NULL "
                + "ORDER BY voting_closes_at LIMIT 50 FOR UPDATE SKIP LOCKED", Db.p("now", now), UUID.class);
        for (UUID id : due) {
            Plan plan = plan(id, null, false);
            record Tally(UUID option, long votes) { }
            List<Tally> tally = db.list("SELECT v.option_id, count(*) AS votes FROM irl.squad_plan_votes v JOIN irl.squad_plan_members m ON m.plan_id = v.plan_id "
                            + "AND m.user_id = v.user_id AND m.status = 'joined' WHERE v.plan_id = :p GROUP BY v.option_id ORDER BY votes DESC, v.option_id LIMIT 2",
                    Db.p("p", id), (rs, i) -> new Tally(Db.uuid(rs, "option_id"), rs.getLong("votes")));
            db.update("UPDATE irl.squad_plans SET deadline_handled_at = :now WHERE id = :id", Db.p("now", now, "id", id));
            boolean unique = !tally.isEmpty() && (tally.size() == 1 || tally.get(0).votes() > tally.get(1).votes());
            if (unique) {
                finalizeLocked(plan, tally.get(0).option(), null);
            } else {
                UUID host = hostId(id, plan.creatorId());
                notifier.send(host, "plan_update", Copy.of("Voting closed on " + plan.title() + ": time to decide", "\"" + plan.title() + "\" पर वोटिंग बंद: अब आप तय करें"),
                        Copy.of(tally.isEmpty() ? "Nobody voted. Pick an option to go with." : "It's a tie. Pick the winner.",
                                tally.isEmpty() ? "किसी ने वोट नहीं दिया। एक विकल्प चुनें।" : "वोट बराबर रहे। विजेता आप चुनें।"), null, Targets.plan(id), "plan_deadline:" + id);
            }
        }
        return due.size();
    }

    /** 24 hours and 2 hours before a finalised plan starts, every joined member is reminded once. */
    @Transactional
    public int sendReminders(Instant now) {
        int sent = 0;
        record Due(UUID id, String title, Instant startsAt) { }
        List<Due> day = db.list("UPDATE irl.squad_plans SET reminder_24h_at = :now WHERE id IN (SELECT id FROM irl.squad_plans WHERE status = 'finalized' "
                        + "AND starts_at > :now AND starts_at <= cast(:now AS timestamptz) + interval '24 hours' AND reminder_24h_at IS NULL ORDER BY starts_at LIMIT 100 "
                        + "FOR UPDATE SKIP LOCKED) RETURNING id, title, starts_at", Db.p("now", now),
                (rs, i) -> new Due(Db.uuid(rs, "id"), rs.getString("title"), Db.instant(rs, "starts_at")));
        for (Due plan : day) {
            if (plan.startsAt().isAfter(now.plus(Duration.ofHours(3)))) {
                remind(plan.id(), Copy.of("Tomorrow: " + plan.title(), "कल: " + plan.title()), "plan_rem24:" + plan.id());
                sent++;
            }
        }
        List<Due> soon = db.list("UPDATE irl.squad_plans SET reminder_2h_at = :now, reminder_24h_at = coalesce(reminder_24h_at, :now) WHERE id IN (SELECT id FROM irl.squad_plans "
                        + "WHERE status = 'finalized' AND starts_at > :now AND starts_at <= cast(:now AS timestamptz) + interval '2 hours' AND reminder_2h_at IS NULL "
                        + "ORDER BY starts_at LIMIT 100 FOR UPDATE SKIP LOCKED) RETURNING id, title, starts_at", Db.p("now", now),
                (rs, i) -> new Due(Db.uuid(rs, "id"), rs.getString("title"), Db.instant(rs, "starts_at")));
        for (Due plan : soon) {
            remind(plan.id(), Copy.of("Starting soon: " + plan.title(), "जल्द शुरू: " + plan.title()), "plan_rem2:" + plan.id());
            sent++;
        }
        return sent;
    }

    private void remind(UUID planId, Copy title, String dedupe) {
        List<UUID> members = db.column("SELECT user_id FROM irl.squad_plan_members WHERE plan_id = :p AND status = 'joined' LIMIT 200", Db.p("p", planId), UUID.class);
        notifier.sendAll(members, "plan_update", title, null, null, Targets.plan(planId), member -> dedupe);
    }

    /** Finalised plans whose time has passed (or that never had one for two weeks) are marked completed. */
    @Transactional
    public int completeEnded(Instant now) {
        List<UUID> ended = db.column("SELECT id FROM irl.squad_plans WHERE status = 'finalized' AND ((starts_at IS NOT NULL AND coalesce(ends_at, starts_at + interval '6 hours') < :now - interval '1 hour') "
                + "OR (starts_at IS NULL AND updated_at < :now - interval '14 days')) ORDER BY starts_at LIMIT 200 FOR UPDATE SKIP LOCKED", Db.p("now", now), UUID.class);
        ended.forEach(this::completeLocked);
        return ended.size();
    }
}
