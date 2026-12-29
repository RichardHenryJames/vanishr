package app.irlaround.api.communities;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.IrlProperties;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.common.Cursors.Page;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Growth;
import app.irlaround.api.common.RateLimits;
import app.irlaround.api.common.Text;
import app.irlaround.api.media.Images;
import app.irlaround.api.model.Dtos.CommunityDetail;
import app.irlaround.api.model.Dtos.CommunityMember;
import app.irlaround.api.model.Dtos.CommunityPost;
import app.irlaround.api.model.Dtos.CommunitySummary;
import app.irlaround.api.model.Dtos.EventCard;
import app.irlaround.api.model.Dtos.ImageRef;
import app.irlaround.api.model.Dtos.Membership;
import app.irlaround.api.model.Dtos.UserSummary;
import app.irlaround.api.notifications.Notifier;
import app.irlaround.api.notifications.Notifier.Copy;
import app.irlaround.api.notifications.Targets;
import app.irlaround.api.security.Accounts;
import app.irlaround.api.social.Cards;
import app.irlaround.api.social.Patch;
import app.irlaround.api.users.Users;
import app.irlaround.api.safety.AutoModeration;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Communities: lifecycle, membership, moderation, posts and events. Every membership change locks the community row first and
 * recounts {@code member_count} in the same transaction, so the count is always the number of active members.
 */
@Service
public class CommunityService {
    public record CommunityInput(String name, String description, String categoryId, UUID cityId, UUID coverImageId, String visibility,
                                 String joinPolicy) { }

    public record PostInput(String body, UUID imageId, UUID eventId) { }

    public record InviteResult(int invited, int skipped) { }

    static final int MAX_OWNED = 3;
    static final int MAX_PINNED = 3;
    static final int MAX_INVITES = 20;
    static final int FAN_OUT = 500;
    static final Set<String> PATCHABLE = Set.of("name", "description", "categoryId", "coverImageId", "visibility", "joinPolicy", "cityId");

    private record Row(UUID id, UUID ownerId, String visibility, String joinPolicy, String status, UUID cityId, String citySlug, String slug,
                       String name, Instant createdAt, String meRole, String meStatus) {
        boolean activeMember() {
            return "active".equals(meStatus);
        }
    }

    private final Db db;
    private final Users users;
    private final Images images;
    private final CommunityCardsService cards;
    private final Cards eventCards;
    private final Accounts accounts;
    private final Notifier notifier;
    private final Growth growth;
    private final RateLimits limits;
    private final IrlProperties properties;
    private final AutoModeration auto;

    public CommunityService(Db db, Users users, Images images, CommunityCardsService cards, Cards eventCards, Accounts accounts, Notifier notifier,
                            Growth growth, RateLimits limits, IrlProperties properties, AutoModeration auto) {
        this.db = db;
        this.users = users;
        this.images = images;
        this.cards = cards;
        this.eventCards = eventCards;
        this.accounts = accounts;
        this.notifier = notifier;
        this.growth = growth;
        this.limits = limits;
        this.properties = properties;
        this.auto = auto;
    }

    // ------------------------------------------------------------------ lookup and permissions

    public UUID resolve(String citySlug, String slug) {
        return db.one("SELECT c.id FROM irl.communities c JOIN irl.cities ci ON ci.id = c.city_id WHERE ci.slug = :city AND c.slug = :slug",
                Db.p("city", citySlug, "slug", slug), (rs, i) -> Db.uuid(rs, "id")).orElseThrow(ApiException::notFound);
    }

    private Row row(UUID id, UUID viewer, boolean lock) {
        if (lock) lock(id);
        boolean staff = viewer != null && accounts.isStaff(viewer);
        return db.one("SELECT c.id, c.owner_id, c.visibility, c.join_policy, c.status, c.city_id, ci.slug AS city_slug, c.slug, c.name, c.created_at, "
                        + "me.role AS me_role, me.status AS me_status FROM irl.communities c JOIN irl.cities ci ON ci.id = c.city_id "
                        + "LEFT JOIN irl.community_members me ON me.community_id = c.id AND me.user_id = :viewer WHERE c.id = :id AND "
                        + CommunityCardsService.visible("c", "me", viewer),
                Db.p("id", id, "viewer", viewer, "staff", staff), (rs, i) -> new Row(Db.uuid(rs, "id"), Db.uuid(rs, "owner_id"),
                        rs.getString("visibility"), rs.getString("join_policy"), rs.getString("status"), Db.uuid(rs, "city_id"),
                        rs.getString("city_slug"), rs.getString("slug"), rs.getString("name"), Db.instant(rs, "created_at"),
                        rs.getString("me_role"), rs.getString("me_status")))
                .orElseThrow(ApiException::notFound);
    }

    /**
     * Takes the row lock in its own statement: in READ COMMITTED a statement that waits for a lock keeps the snapshot it started with,
     * so the membership read that follows must be a new statement to see what the previous lock holder committed.
     */
    private void lock(UUID community) {
        db.list("SELECT 1 FROM irl.communities WHERE id = :id FOR UPDATE", Db.p("id", community), (rs, i) -> 1);
    }

    private boolean staff(UUID viewer) {
        return viewer != null && accounts.isStaff(viewer);
    }

    private boolean canModerate(Row c, UUID viewer) {
        return staff(viewer) || (c.activeMember() && ("owner".equals(c.meRole()) || "moderator".equals(c.meRole())));
    }

    private boolean isOwner(Row c, UUID viewer) {
        return viewer != null && viewer.equals(c.ownerId());
    }

    private void recount(UUID community) {
        db.update("UPDATE irl.communities SET member_count = (SELECT count(*) FROM irl.community_members WHERE community_id = :id AND status = 'active') "
                + "WHERE id = :id", Db.p("id", community));
    }

    // ------------------------------------------------------------------ read

    public Page<CommunitySummary> list(UUID viewer, String city, String q, String category, String cursor, Integer requested) {
        int limit = Cursors.limit(requested);
        int offset = Cursors.decodeOffset(cursor);
        var params = Db.p("viewer", viewer, "staff", staff(viewer), "limit", limit + 1, "offset", offset);
        StringBuilder sql = new StringBuilder("SELECT c.id FROM irl.communities c JOIN irl.cities ci ON ci.id = c.city_id "
                + "LEFT JOIN irl.community_members me ON me.community_id = c.id AND me.user_id = :viewer WHERE c.status = 'active' AND "
                + "(c.visibility = 'public' OR me.status = 'active') AND " + Users.notBlocked("c.owner_id", viewer));
        String slug = Text.clean(city);
        if (slug != null) {
            sql.append(" AND ci.slug = :city");
            Db.add(params, "city", slug);
        }
        String cat = Text.clean(category);
        if (cat != null) {
            sql.append(" AND c.category_id = :cat");
            Db.add(params, "cat", cat);
        }
        String query = Text.clean(q);
        if (query != null) {
            if (query.length() > 80) query = query.substring(0, 80);
            sql.append(" AND (c.search @@ plainto_tsquery('simple', :q) OR c.name ILIKE :like ESCAPE '\\' OR similarity(c.name, :q) >= 0.3)");
            Db.add(params, "q", query);
            Db.add(params, "like", "%" + query.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%");
        }
        sql.append(" ORDER BY c.member_count DESC, c.id LIMIT :limit OFFSET :offset");
        List<UUID> ids = db.column(sql.toString(), params, UUID.class);
        boolean more = ids.size() > limit;
        List<CommunitySummary> items = cards.load(more ? ids.subList(0, limit) : ids, viewer);
        return new Page<>(items, more ? Cursors.encodeOffset(offset + limit) : null);
    }

    public List<CommunitySummary> mine(UUID me) {
        List<UUID> ids = db.column("SELECT cm.community_id FROM irl.community_members cm JOIN irl.communities c ON c.id = cm.community_id "
                + "WHERE cm.user_id = :u AND cm.status IN ('active', 'pending') AND c.status IN ('active', 'pending_review') "
                + "ORDER BY cm.joined_at DESC, cm.community_id LIMIT 100", Db.p("u", me), UUID.class);
        return cards.load(ids, me);
    }

    public CommunityDetail detail(UUID id, UUID viewer) {
        Row c = row(id, viewer, false);
        CommunitySummary summary = cards.load(List.of(id), viewer).stream().findFirst().orElseThrow(ApiException::notFound);
        UserSummary owner = c.ownerId() == null ? null : users.summary(c.ownerId());
        List<UUID> moderatorIds = db.column("SELECT cm.user_id FROM irl.community_members cm WHERE cm.community_id = :c AND cm.status = 'active' "
                + "AND cm.role = 'moderator' AND " + Users.notBlocked("cm.user_id", viewer) + " ORDER BY cm.joined_at, cm.user_id LIMIT 10",
                Db.p("c", id, "viewer", viewer), UUID.class);
        List<UUID> upcomingIds = db.column("SELECT e.id FROM irl.community_events ce JOIN irl.events e ON e.id = ce.event_id WHERE ce.community_id = :c "
                + "AND e.status = 'published' AND e.visibility = 'public' AND e.starts_at >= now() - interval '3 hours' ORDER BY e.starts_at, e.id LIMIT 12",
                Db.p("c", id), UUID.class);
        UUID conversation = c.activeMember() || staff(viewer) ? db.one("SELECT id FROM irl.conversations WHERE kind = 'community' AND community_id = :c",
                Db.p("c", id), (rs, i) -> Db.uuid(rs, "id")).orElse(null) : null;
        boolean moderate = canModerate(c, viewer);
        return new CommunityDetail(summary, owner, users.inOrder(moderatorIds), eventCards.events(upcomingIds, viewer), shareUrl(c.citySlug(), c.slug()),
                moderate, moderate, conversation, c.createdAt(), moderate ? c.status() : null);
    }

    String shareUrl(String citySlug, String slug) {
        return properties.baseUrl() + "/" + citySlug + "/communities/" + slug;
    }

    // ------------------------------------------------------------------ create and update

    @Transactional
    public UUID create(UUID user, CommunityInput input, Runnable beforeInsert) {
        Text.Checks checks = Text.checks();
        String name = Text.clean(input.name());
        String description = Text.clean(input.description());
        checks.require(name != null, "name", "Enter a name.").length(name, 3, 80, "name").length(description, 0, 3000, "description");
        String visibility = input.visibility() == null ? "public" : input.visibility();
        String joinPolicy = input.joinPolicy() == null ? "open" : input.joinPolicy();
        checks.require(Set.of("public", "private").contains(visibility), "visibility", "Choose public or private.");
        checks.require(Set.of("open", "approval").contains(joinPolicy), "joinPolicy", "Choose open or approval.");
        checks.require(input.cityId() != null, "cityId", "Choose a city.");
        checks.verify();
        validateReferences(user, input.cityId(), input.categoryId(), input.coverImageId());
        if (db.count("SELECT count(*) FROM irl.communities WHERE owner_id = :u AND status <> 'removed'", Db.p("u", user)) >= MAX_OWNED)
            throw ApiException.conflict("You can run up to " + MAX_OWNED + " communities.");
        beforeInsert.run();
        boolean immediate = accounts.isStaff(user) || verifiedOrganizerMember(user) || auto.publishes(user)
                || db.exists("SELECT 1 FROM irl.communities WHERE owner_id = :u AND status = 'active'", Db.p("u", user));
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO irl.communities (id, city_id, slug, name, description, category_id, cover_media_id, visibility, join_policy, owner_id, "
                        + "member_count, status) VALUES (:id, :city, :slug, :name, :description, :category, :cover, :visibility, :policy, :owner, 1, :status)",
                Db.p("id", id, "city", input.cityId(), "slug", freeSlug(input.cityId(), name), "name", name, "description", description,
                        "category", input.categoryId(), "cover", input.coverImageId(), "visibility", visibility, "policy", joinPolicy, "owner", user,
                        "status", immediate ? "active" : "pending_review"));
        db.update("INSERT INTO irl.community_members (community_id, user_id, role, status) VALUES (:c, :u, 'owner', 'active')", Db.p("c", id, "u", user));
        growth.firstAction(user, "community_join");
        return id;
    }

    private boolean verifiedOrganizerMember(UUID user) {
        return db.exists("SELECT 1 FROM irl.organizer_members om JOIN irl.organizers o ON o.id = om.organizer_id WHERE om.user_id = :u "
                + "AND o.verification_status = 'verified' AND o.status = 'active'", Db.p("u", user));
    }

    private String freeSlug(UUID city, String name) {
        String base = Text.slug(name, 60);
        if (base.equals("plan")) base = "community";
        for (int attempt = 0; attempt < 8; attempt++) {
            String slug = base + "-" + Text.slugSuffix();
            if (!db.exists("SELECT 1 FROM irl.communities WHERE city_id = :c AND slug = :s", Db.p("c", city, "s", slug))) return slug;
        }
        throw ApiException.conflict("Try a different name.");
    }

    private void validateReferences(UUID user, UUID cityId, String categoryId, UUID coverId) {
        if (cityId != null && !db.exists("SELECT 1 FROM irl.cities WHERE id = :id AND status <> 'hidden'", Db.p("id", cityId)))
            throw ApiException.invalid("cityId", "Choose a city from the list.");
        if (categoryId != null && !db.exists("SELECT 1 FROM irl.categories WHERE id = :id", Db.p("id", categoryId)))
            throw ApiException.invalid("categoryId", "Choose a category from the list.");
        if (coverId != null && !db.exists("SELECT 1 FROM irl.media_assets WHERE id = :id AND owner_id = :u AND status = 'ready'", Db.p("id", coverId, "u", user)))
            throw ApiException.invalid("coverImageId", "Upload the image again.");
    }

    @Transactional
    public void update(UUID user, UUID id, Patch patch) {
        Row c = row(id, user, true);
        if (!canModerate(c, user)) throw ApiException.forbidden();
        if (patch.isEmpty()) throw ApiException.badRequest("Nothing to change.");
        Text.Checks checks = Text.checks();
        var set = new ArrayList<String>();
        var params = Db.p("id", id);
        if (patch.has("name")) {
            String name = patch.text("name");
            checks.require(name != null, "name", "Enter a name.").length(name, 3, 80, "name");
            set.add("name = :name");
            Db.add(params, "name", name);
        }
        if (patch.has("description")) {
            String description = patch.text("description");
            checks.length(description, 0, 3000, "description");
            set.add("description = :description");
            Db.add(params, "description", description);
        }
        if (patch.has("visibility")) {
            String value = patch.text("visibility");
            checks.require(value != null && Set.of("public", "private").contains(value), "visibility", "Choose public or private.");
            set.add("visibility = :visibility");
            Db.add(params, "visibility", value);
        }
        if (patch.has("joinPolicy")) {
            String value = patch.text("joinPolicy");
            checks.require(value != null && Set.of("open", "approval").contains(value), "joinPolicy", "Choose open or approval.");
            set.add("join_policy = :policy");
            Db.add(params, "policy", value);
        }
        if (patch.has("cityId") && patch.uuid("cityId") != null && !patch.uuid("cityId").equals(c.cityId()))
            checks.require(false, "cityId", "A community can't move to another city.");
        checks.verify();
        if (patch.has("categoryId")) {
            String category = patch.text("categoryId");
            validateReferences(user, null, category, null);
            set.add("category_id = :category");
            Db.add(params, "category", category);
        }
        if (patch.has("coverImageId")) {
            UUID cover = patch.uuid("coverImageId");
            validateReferences(user, null, null, cover);
            set.add("cover_media_id = :cover");
            Db.add(params, "cover", cover);
        }
        if (set.isEmpty()) return;
        db.update("UPDATE irl.communities SET " + String.join(", ", set) + ", updated_at = now() WHERE id = :id", params);
    }

    // ------------------------------------------------------------------ membership

    @Transactional
    public Membership join(UUID user, UUID id) {
        Row c = row(id, user, true);
        if (!"active".equals(c.status()) && !staff(user)) throw ApiException.notFound();
        if (c.meStatus() != null) {
            if ("banned".equals(c.meStatus())) throw ApiException.forbidden("You can't join this community.");
            return new Membership(c.meRole(), c.meStatus());
        }
        if ("approval".equals(c.joinPolicy())) {
            db.update("INSERT INTO irl.community_members (community_id, user_id, role, status) VALUES (:c, :u, 'member', 'pending')", Db.p("c", id, "u", user));
            notifyModerators(c, user);
            return new Membership("member", "pending");
        }
        db.update("INSERT INTO irl.community_members (community_id, user_id, role, status) VALUES (:c, :u, 'member', 'active')", Db.p("c", id, "u", user));
        recount(id);
        growth.firstAction(user, "community_join");
        return new Membership("member", "active");
    }

    /** Joins as an active member on behalf of an accepted invitation, whatever the join policy. */
    @Transactional
    public void joinByInvitation(UUID user, UUID id) {
        lock(id);
        var current = db.one("SELECT status FROM irl.community_members WHERE community_id = :c AND user_id = :u", Db.p("c", id, "u", user),
                (rs, i) -> rs.getString(1));
        if (current.isPresent() && current.get().equals("banned")) throw ApiException.forbidden("You can't join this community.");
        if (current.isEmpty()) {
            db.update("INSERT INTO irl.community_members (community_id, user_id, role, status) VALUES (:c, :u, 'member', 'active')", Db.p("c", id, "u", user));
        } else if (current.get().equals("pending")) {
            db.update("UPDATE irl.community_members SET status = 'active', joined_at = now() WHERE community_id = :c AND user_id = :u", Db.p("c", id, "u", user));
        }
        recount(id);
        growth.firstAction(user, "community_join");
    }

    private void notifyModerators(Row c, UUID requester) {
        List<UUID> moderators = db.column("SELECT user_id FROM irl.community_members WHERE community_id = :c AND status = 'active' "
                + "AND role IN ('owner', 'moderator') LIMIT 20", Db.p("c", c.id()), UUID.class);
        String name = notifier.displayName(requester);
        notifier.sendAll(moderators, "community_join_request",
                Copy.of(name + " asked to join " + c.name(), name + " ने " + c.name() + " से जुड़ने का अनुरोध किया"), null, requester,
                Targets.community(c.id(), c.citySlug(), c.slug()), moderator -> "community_join:" + c.id() + ":" + requester);
    }

    @Transactional
    public void leave(UUID user, UUID id) {
        Row c = row(id, user, true);
        if (c.meStatus() == null) return;
        if ("banned".equals(c.meStatus())) throw ApiException.forbidden("You can't leave this community.");
        if (isOwner(c, user) || "owner".equals(c.meRole())) throw ApiException.conflict("Transfer ownership to another member before you leave.");
        db.update("DELETE FROM irl.community_members WHERE community_id = :c AND user_id = :u", Db.p("c", id, "u", user));
        recount(id);
        leaveChat(id, user);
    }

    public Page<CommunityMember> members(UUID viewer, UUID id, String status, String cursor, Integer requested) {
        Row c = row(id, viewer, false);
        String wanted = status == null ? "active" : status;
        if (!Set.of("active", "pending", "banned").contains(wanted)) throw ApiException.invalid("status", "Use active, pending or banned.");
        boolean moderate = canModerate(c, viewer);
        if (!moderate && (!c.activeMember() || !wanted.equals("active"))) throw ApiException.forbidden();
        int limit = Cursors.limit(requested);
        Cursors.TimeKey key = Cursors.decodeTimeId(cursor);
        var params = Db.p("c", id, "status", wanted, "viewer", viewer, "limit", limit + 1);
        String paging = "";
        if (key != null) {
            paging = " AND (cm.joined_at, cm.user_id) > (cast(:t AS timestamptz), cast(:id AS uuid))";
            Db.add(params, "t", key.time());
            Db.add(params, "id", key.id());
        }
        record Member(UUID user, String role, String status, Instant joinedAt) { }
        List<Member> rows = db.list("SELECT cm.user_id, cm.role, cm.status, cm.joined_at FROM irl.community_members cm JOIN irl.users u ON u.id = cm.user_id "
                        + "AND u.status = 'active' WHERE cm.community_id = :c AND cm.status = :status AND " + Users.notBlocked("cm.user_id", viewer)
                        + paging + " ORDER BY cm.joined_at, cm.user_id LIMIT :limit", params,
                (rs, i) -> new Member(Db.uuid(rs, "user_id"), rs.getString("role"), rs.getString("status"), Db.instant(rs, "joined_at")));
        return Cursors.page(rows, limit, m -> Cursors.encodeTime(m.joinedAt(), m.user()), shown -> {
            Map<UUID, UserSummary> summaries = users.summaries(shown.stream().map(Member::user).toList());
            return shown.stream().filter(m -> summaries.containsKey(m.user()))
                    .map(m -> new CommunityMember(summaries.get(m.user()), m.role(), m.status(), m.joinedAt())).toList();
        });
    }

    @Transactional
    public void changeMember(UUID actor, UUID id, UUID target, String role, String status) {
        Row c = row(id, actor, true);
        boolean owner = isOwner(c, actor);
        boolean platformStaff = staff(actor);
        if (!canModerate(c, actor)) throw ApiException.forbidden();
        if (role == null && status == null) throw ApiException.badRequest("Choose a role or a status.");
        if (role != null && !Set.of("owner", "moderator", "member").contains(role)) throw ApiException.invalid("role", "Use moderator or member.");
        if (status != null && !Set.of("active", "banned", "removed").contains(status)) throw ApiException.invalid("status", "Use active, banned or removed.");
        if (role != null && "removed".equals(status)) throw ApiException.invalid("role", "Leave the role out when removing someone.");
        var targetRow = db.one("SELECT role, status FROM irl.community_members WHERE community_id = :c AND user_id = :u", Db.p("c", id, "u", target),
                (rs, i) -> new String[]{rs.getString("role"), rs.getString("status")}).orElseThrow(ApiException::notFound);
        String targetRole = targetRow[0];
        String targetStatus = targetRow[1];
        if ("owner".equals(targetRole)) throw ApiException.conflict("The owner can't be changed. Transfer ownership instead.");
        if (target.equals(actor) && "banned".equals(status)) throw ApiException.invalid("status", "You can't ban yourself.");
        if (target.equals(actor) && "removed".equals(status)) throw ApiException.invalid("status", "Leave the community instead.");
        if (role != null && !owner && !platformStaff) throw ApiException.forbidden("Only the owner can change roles.");
        if (role != null && role.equals("owner") && !owner) throw ApiException.forbidden("Only the owner can transfer ownership.");
        if (status != null && "moderator".equals(targetRole) && !owner && !platformStaff) throw ApiException.forbidden("Only the owner can change a moderator.");
        if ("removed".equals(status)) {
            remove(id, target);
            return;
        }
        String effective = status != null ? status : targetStatus;
        if (role != null && !role.equals("member") && !"active".equals(effective)) throw ApiException.conflict("Approve the member before promoting them.");
        if (status != null) {
            db.update("UPDATE irl.community_members SET status = :s, joined_at = CASE WHEN :s = 'active' AND status = 'pending' THEN now() ELSE joined_at END, "
                    + "role = CASE WHEN :s = 'banned' THEN 'member' ELSE role END WHERE community_id = :c AND user_id = :u", Db.p("s", status, "c", id, "u", target));
            if ("active".equals(status) && "pending".equals(targetStatus)) {
                notifier.send(target, "community_update", Copy.of("You're in: " + c.name(), "आप " + c.name() + " में शामिल हो गए"), null, actor,
                        Targets.community(id, c.citySlug(), c.slug()), "community_approved:" + id + ":" + target);
                growth.firstAction(target, "community_join");
            }
            if ("banned".equals(status)) leaveChat(id, target);
        }
        if (role != null && !(status != null && "banned".equals(status))) {
            if (role.equals("owner")) {
                db.update("UPDATE irl.community_members SET role = 'moderator' WHERE community_id = :c AND user_id = :u", Db.p("c", id, "u", actor));
                db.update("UPDATE irl.community_members SET role = 'owner' WHERE community_id = :c AND user_id = :u", Db.p("c", id, "u", target));
                db.update("UPDATE irl.communities SET owner_id = :u, updated_at = now() WHERE id = :c", Db.p("u", target, "c", id));
            } else {
                db.update("UPDATE irl.community_members SET role = :r WHERE community_id = :c AND user_id = :u", Db.p("r", role, "c", id, "u", target));
            }
        }
        recount(id);
    }

    /**
     * Declines a join request or removes a member without banning. Their unanswered invitations are withdrawn, and the old
     * request and approval notifications are deleted so that asking again notifies people again (they are deduplicated by key).
     */
    private void remove(UUID community, UUID target) {
        db.update("DELETE FROM irl.community_members WHERE community_id = :c AND user_id = :u", Db.p("c", community, "u", target));
        leaveChat(community, target);
        db.update("UPDATE irl.invitations SET status = 'revoked', responded_at = now() WHERE invitee_id = :u AND community_id = :c AND status = 'pending'",
                Db.p("u", target, "c", community));
        db.update("DELETE FROM irl.notifications WHERE dedupe_key = :k AND user_id IN (SELECT user_id FROM irl.community_members "
                        + "WHERE community_id = :c AND status = 'active' AND role IN ('owner', 'moderator'))",
                Db.p("k", "community_join:" + community + ":" + target, "c", community));
        db.update("DELETE FROM irl.notifications WHERE user_id = :u AND dedupe_key = :k", Db.p("u", target, "k", "community_approved:" + community + ":" + target));
        recount(community);
    }

    private void leaveChat(UUID community, UUID user) {
        db.update("UPDATE irl.conversation_members SET left_at = now() WHERE user_id = :u AND left_at IS NULL AND conversation_id IN "
                + "(SELECT id FROM irl.conversations WHERE kind = 'community' AND community_id = :c)", Db.p("u", user, "c", community));
    }

    // ------------------------------------------------------------------ invitations

    @Transactional
    public InviteResult invite(UUID inviter, UUID id, List<UUID> userIds, String message) {
        Row c = row(id, inviter, true);
        if (!"active".equals(c.status())) throw ApiException.conflict("This community isn't open yet.");
        boolean moderate = canModerate(c, inviter);
        boolean open = "public".equals(c.visibility()) && "open".equals(c.joinPolicy());
        if (!c.activeMember() && !staff(inviter)) throw ApiException.forbidden();
        if (!open && !moderate) throw ApiException.forbidden("Only moderators can invite people to this community.");
        if (userIds == null || userIds.isEmpty()) throw ApiException.invalid("userIds", "Choose who to invite.");
        if (userIds.size() > MAX_INVITES) throw ApiException.invalid("userIds", "Invite at most " + MAX_INVITES + " people at a time.");
        String note = Text.clean(message);
        if (note != null && note.codePointCount(0, note.length()) > 200) throw ApiException.invalid("message", "Use at most 200 characters.");
        limits.require("invite:" + inviter, 60, 3600);
        int invited = 0;
        String name = notifier.displayName(inviter);
        for (UUID invitee : new LinkedHashSet<>(userIds)) {
            if (invitee == null || invitee.equals(inviter) || users.blockedEither(inviter, invitee)) continue;
            if (!staff(inviter) && !users.follows(invitee, inviter)) continue;
            if (!db.exists("SELECT 1 FROM irl.users WHERE id = :id AND status = 'active'", Db.p("id", invitee))) continue;
            if (db.exists("SELECT 1 FROM irl.community_members WHERE community_id = :c AND user_id = :u AND status IN ('active', 'banned')", Db.p("c", id, "u", invitee))) continue;
            UUID invitation = UUID.randomUUID();
            int inserted = db.update("INSERT INTO irl.invitations (id, kind, inviter_id, invitee_id, community_id, message) VALUES (:id, 'community', :i, :u, :c, :m) "
                    + "ON CONFLICT DO NOTHING", Db.p("id", invitation, "i", inviter, "u", invitee, "c", id, "m", note));
            if (inserted == 0) continue;
            invited++;
            notifier.send(invitee, "invitation", Copy.of(name + " invited you to " + c.name(), name + " ने आपको " + c.name() + " में बुलाया"), null, inviter,
                    Targets.community(id, c.citySlug(), c.slug()), "invitation:" + invitation);
        }
        return new InviteResult(invited, new LinkedHashSet<>(userIds).size() - invited);
    }

    // ------------------------------------------------------------------ posts

    @Transactional
    public CommunityPost post(UUID user, UUID id, PostInput input, Runnable beforeInsert) {
        Row c = row(id, user, false);
        if (!c.activeMember() || !"active".equals(c.status())) throw ApiException.forbidden("Join this community to post.");
        String body = Text.clean(input.body());
        Text.Checks checks = Text.checks();
        checks.require(body != null, "body", "Write something to post.").length(body, 1, 2000, "body");
        checks.verify();
        if (input.imageId() != null && !db.exists("SELECT 1 FROM irl.media_assets WHERE id = :id AND owner_id = :u AND status = 'ready'",
                Db.p("id", input.imageId(), "u", user))) throw ApiException.invalid("imageId", "Upload the image again.");
        if (input.eventId() != null && !db.exists("SELECT 1 FROM irl.events WHERE id = :id AND status = 'published' AND visibility IN ('public', 'unlisted')",
                Db.p("id", input.eventId()))) throw ApiException.invalid("eventId", "That event isn't available.");
        limits.require("community-post:" + user, 20, 3600);
        beforeInsert.run();
        UUID post = UUID.randomUUID();
        db.update("INSERT INTO irl.community_posts (id, community_id, author_id, body, media_id, event_id) VALUES (:id, :c, :u, :b, :m, :e)",
                Db.p("id", post, "c", id, "u", user, "b", body, "m", input.imageId(), "e", input.eventId()));
        return posts(id, user, "p.id = :post", Db.p("post", post), 1, c).get(0);
    }

    public Page<CommunityPost> posts(UUID viewer, UUID id, String cursor, Integer requested) {
        Row c = row(id, viewer, false);
        if (!c.activeMember() && !staff(viewer)) throw ApiException.forbidden("Join this community to read its posts.");
        int limit = Cursors.limit(requested);
        Cursors.TimeKey key = Cursors.decodeTimeId(cursor);
        List<CommunityPost> items = new ArrayList<>();
        if (key == null) items.addAll(posts(id, viewer, "p.pinned", Db.p(), MAX_PINNED, c));
        var params = Db.p();
        String where = "NOT p.pinned";
        if (key != null) {
            where += " AND (p.created_at, p.id) < (cast(:t AS timestamptz), cast(:id AS uuid))";
            Db.add(params, "t", key.time());
            Db.add(params, "id", key.id());
        }
        List<CommunityPost> regular = posts(id, viewer, where, params, limit + 1, c);
        boolean more = regular.size() > limit;
        List<CommunityPost> shown = more ? regular.subList(0, limit) : regular;
        items.addAll(shown);
        String next = more ? Cursors.encodeTime(shown.get(shown.size() - 1).createdAt(), shown.get(shown.size() - 1).id()) : null;
        return new Page<>(items, next);
    }

    private List<CommunityPost> posts(UUID community, UUID viewer, String where, org.springframework.jdbc.core.namedparam.MapSqlParameterSource params,
                                      int limit, Row c) {
        Db.add(params, "c", community);
        Db.add(params, "viewer", viewer);
        Db.add(params, "limit", limit);
        record Raw(UUID id, UUID author, String body, UUID media, UUID event, boolean pinned, Instant createdAt) { }
        List<Raw> rows = db.list("SELECT p.id, p.author_id, p.body, p.media_id, p.event_id, p.pinned, p.created_at FROM irl.community_posts p "
                        + "WHERE p.community_id = :c AND p.status = 'visible' AND " + where + " AND " + Users.notBlocked("p.author_id", viewer)
                        + " ORDER BY p.created_at DESC, p.id DESC LIMIT :limit", params,
                (rs, i) -> new Raw(Db.uuid(rs, "id"), Db.uuid(rs, "author_id"), rs.getString("body"), Db.uuid(rs, "media_id"), Db.uuid(rs, "event_id"),
                        rs.getBoolean("pinned"), Db.instant(rs, "created_at")));
        Map<UUID, UserSummary> authors = users.summaries(rows.stream().map(Raw::author).toList());
        Map<UUID, ImageRef> media = images.load(rows.stream().map(Raw::media).toList());
        Map<UUID, EventCard> events = eventCards.eventMap(rows.stream().map(Raw::event).filter(java.util.Objects::nonNull).toList(), viewer);
        boolean moderate = canModerate(c, viewer);
        return rows.stream().map(r -> new CommunityPost(r.id(), authors.get(r.author()), r.body(), r.media() == null ? null : media.get(r.media()),
                r.event() == null ? null : events.get(r.event()), r.pinned(), r.createdAt(), moderate || r.author().equals(viewer))).toList();
    }

    @Transactional
    public void removePost(UUID user, UUID id, UUID postId) {
        Row c = row(id, user, false);
        UUID author = db.one("SELECT author_id FROM irl.community_posts WHERE id = :p AND community_id = :c AND status = 'visible'",
                Db.p("p", postId, "c", id), (rs, i) -> Db.uuid(rs, "author_id")).orElseThrow(ApiException::notFound);
        if (!user.equals(author) && !canModerate(c, user)) throw ApiException.forbidden();
        db.update("UPDATE irl.community_posts SET status = 'removed', pinned = false WHERE id = :p", Db.p("p", postId));
    }

    @Transactional
    public void pin(UUID user, UUID id, UUID postId, boolean pinned) {
        Row c = row(id, user, true);
        if (!canModerate(c, user)) throw ApiException.forbidden();
        var post = db.one("SELECT pinned, body FROM irl.community_posts WHERE id = :p AND community_id = :c AND status = 'visible'", Db.p("p", postId, "c", id),
                (rs, i) -> new Object[]{rs.getBoolean("pinned"), rs.getString("body")}).orElseThrow(ApiException::notFound);
        if (pinned == (boolean) post[0]) return;
        if (pinned && db.count("SELECT count(*) FROM irl.community_posts WHERE community_id = :c AND pinned AND status = 'visible'", Db.p("c", id)) >= MAX_PINNED)
            throw ApiException.conflict("Unpin a post first. At most " + MAX_PINNED + " posts can be pinned.");
        db.update("UPDATE irl.community_posts SET pinned = :v WHERE id = :p", Db.p("v", pinned, "p", postId));
        if (pinned) {
            String body = (String) post[1];
            String preview = body.length() > 80 ? body.substring(0, 80) + "…" : body;
            notifyMembers(c, user, Copy.of(c.name() + ": pinned post", c.name() + ": पिन किया गया पोस्ट"), Copy.same(preview));
        }
    }

    // ------------------------------------------------------------------ events

    public Page<EventCard> events(UUID viewer, UUID id, String cursor, Integer requested) {
        row(id, viewer, false);
        int limit = Cursors.limit(requested);
        Cursors.TimeKey key = Cursors.decodeTimeId(cursor);
        var params = Db.p("c", id, "limit", limit + 1);
        String paging = "";
        if (key != null) {
            paging = " AND (e.starts_at, e.id) > (cast(:t AS timestamptz), cast(:id AS uuid))";
            Db.add(params, "t", key.time());
            Db.add(params, "id", key.id());
        }
        record Ref(UUID id, Instant startsAt) { }
        List<Ref> rows = db.list("SELECT e.id, e.starts_at FROM irl.community_events ce JOIN irl.events e ON e.id = ce.event_id WHERE ce.community_id = :c "
                + "AND e.status = 'published' AND e.visibility = 'public' AND e.starts_at >= now() - interval '3 hours'" + paging
                + " ORDER BY e.starts_at, e.id LIMIT :limit", params, (rs, i) -> new Ref(Db.uuid(rs, "id"), Db.instant(rs, "starts_at")));
        return Cursors.page(rows, limit, r -> Cursors.encodeTime(r.startsAt(), r.id()), shown -> eventCards.events(shown.stream().map(Ref::id).toList(), viewer));
    }

    @Transactional
    public void attachEvent(UUID user, UUID id, UUID eventId) {
        Row c = row(id, user, false);
        if (!canModerate(c, user)) throw ApiException.forbidden();
        var event = db.one("SELECT title, starts_at FROM irl.events WHERE id = :id AND status = 'published' AND visibility IN ('public', 'unlisted')",
                Db.p("id", eventId), (rs, i) -> rs.getString("title"));
        if (event.isEmpty()) throw ApiException.invalid("eventId", "That event isn't available.");
        int inserted = db.update("INSERT INTO irl.community_events (community_id, event_id) VALUES (:c, :e) ON CONFLICT DO NOTHING", Db.p("c", id, "e", eventId));
        if (inserted > 0) notifyMembers(c, user, Copy.of(c.name() + ": new event", c.name() + ": नया इवेंट"), Copy.same(event.get()));
    }

    @Transactional
    public void detachEvent(UUID user, UUID id, UUID eventId) {
        Row c = row(id, user, false);
        if (!canModerate(c, user)) throw ApiException.forbidden();
        db.update("DELETE FROM irl.community_events WHERE community_id = :c AND event_id = :e", Db.p("c", id, "e", eventId));
    }

    /**
     * Tells active members about something new. Deduplicated to one per member per community per day and limited to six
     * announcements per community per hour; over the limit it silently does nothing.
     */
    private void notifyMembers(Row c, UUID actor, Copy title, Copy body) {
        try {
            limits.require("community-update:" + c.id(), 6, 3600);
        } catch (ApiException limited) {
            return;
        }
        List<UUID> members = db.column("SELECT user_id FROM irl.community_members WHERE community_id = :c AND status = 'active' AND user_id <> :a "
                + "ORDER BY joined_at DESC LIMIT " + FAN_OUT, Db.p("c", c.id(), "a", actor), UUID.class);
        String day = java.time.LocalDate.now(java.time.ZoneOffset.UTC).toString();
        notifier.sendAll(members, "community_update", title, body, actor, Targets.community(c.id(), c.citySlug(), c.slug()), member -> "cu:" + c.id() + ":" + day);
    }
}
