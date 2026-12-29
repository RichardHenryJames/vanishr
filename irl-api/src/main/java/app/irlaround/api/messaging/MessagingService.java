package app.irlaround.api.messaging;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.common.Cursors.Page;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.RateLimits;
import app.irlaround.api.common.Text;
import app.irlaround.api.media.Images;
import app.irlaround.api.model.Dtos.CommunitySummary;
import app.irlaround.api.model.Dtos.Conversation;
import app.irlaround.api.model.Dtos.ImageRef;
import app.irlaround.api.model.Dtos.Message;
import app.irlaround.api.model.Dtos.Messages;
import app.irlaround.api.model.Dtos.PlanSummary;
import app.irlaround.api.model.Dtos.TargetRef;
import app.irlaround.api.model.Dtos.UserSummary;
import app.irlaround.api.notifications.Notifier;
import app.irlaround.api.notifications.Notifier.Copy;
import app.irlaround.api.notifications.Targets;
import app.irlaround.api.security.Accounts;
import app.irlaround.api.spi.Spi;
import app.irlaround.api.users.Users;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Conversations and messages for events, plans, communities and direct threads. Access always follows the underlying
 * relationship (attendance, plan membership, community membership, or being one of the two people in a DM); member rows are a
 * cache of that, created when someone opens a chat and closed when they lose access. Messages are plain text, no encryption claims.
 */
@Service
public class MessagingService {
    public record SendInput(String body, Long replyToId, UUID clientMsgId) { }

    public record UnreadCount(long count, long conversations) { }

    static final int MAX_LENGTH = 2000;
    static final int PAGE_DEFAULT = 30;
    static final int PAGE_MAX = 50;
    static final int NEW_THREADS_PER_DAY = 5;
    static final int SEND_PER_MINUTE = 30;
    static final int NOTIFY_LIMIT = 200;
    static final String REMOVED = "[removed]";

    private record Conv(UUID id, String kind, UUID eventId, UUID planId, UUID communityId, String dmKey) { }

    private record Access(boolean read, boolean send, boolean moderate, boolean blockedDm) {
        static final Access NONE = new Access(false, false, false, false);
    }

    private final Db db;
    private final Users users;
    private final Images images;
    private final Accounts accounts;
    private final ConversationService conversations;
    private final Notifier notifier;
    private final RateLimits limits;
    private final Spi.PlanCards plans;
    private final Spi.CommunityCards communities;
    private final Clock clock;

    public MessagingService(Db db, Users users, Images images, Accounts accounts, ConversationService conversations, Notifier notifier, RateLimits limits,
                            Spi.PlanCards plans, Spi.CommunityCards communities, Clock clock) {
        this.db = db;
        this.users = users;
        this.images = images;
        this.accounts = accounts;
        this.conversations = conversations;
        this.notifier = notifier;
        this.limits = limits;
        this.plans = plans;
        this.communities = communities;
        this.clock = clock;
    }

    // ------------------------------------------------------------------ access

    private Conv conv(UUID id) {
        return db.one("SELECT id, kind, event_id, plan_id, community_id, dm_key FROM irl.conversations WHERE id = :id", Db.p("id", id),
                (rs, i) -> new Conv(Db.uuid(rs, "id"), rs.getString("kind"), Db.uuid(rs, "event_id"), Db.uuid(rs, "plan_id"), Db.uuid(rs, "community_id"),
                        rs.getString("dm_key"))).orElseThrow(ApiException::notFound);
    }

    static UUID otherInDm(String key, UUID me) {
        if (key == null) return null;
        String[] parts = key.split(":");
        if (parts.length != 2) return null;
        UUID a = UUID.fromString(parts[0]);
        UUID b = UUID.fromString(parts[1]);
        if (a.equals(me)) return b;
        return b.equals(me) ? a : null;
    }

    static String dmKey(UUID a, UUID b) {
        return a.toString().compareTo(b.toString()) < 0 ? a + ":" + b : b + ":" + a;
    }

    private Access access(UUID me, Conv c) {
        switch (c.kind()) {
            case "dm": {
                UUID other = otherInDm(c.dmKey(), me);
                if (other == null || !db.exists("SELECT 1 FROM irl.conversation_members WHERE conversation_id = :c AND user_id = :u AND left_at IS NULL", Db.p("c", c.id(), "u", me)))
                    return Access.NONE;
                boolean blocked = users.blockedEither(me, other);
                boolean active = db.exists("SELECT 1 FROM irl.users WHERE id = :id AND status = 'active'", Db.p("id", other));
                return new Access(!blocked, !blocked && active, false, blocked);
            }
            case "plan": {
                var row = db.one("SELECT p.status, p.closed_at, m.role FROM irl.squad_plans p JOIN irl.squad_plan_members m ON m.plan_id = p.id AND m.user_id = :u AND m.status = 'joined' "
                        + "WHERE p.id = :p", Db.p("u", me, "p", c.planId()), (rs, i) -> new Object[]{rs.getString("status"), Db.instant(rs, "closed_at"), rs.getString("role")});
                if (row.isEmpty()) return Access.NONE;
                String status = (String) row.get()[0];
                Instant closed = (Instant) row.get()[1];
                boolean writable = !status.equals("cancelled") && !(status.equals("completed") && closed != null && closed.isBefore(clock.instant().minusSeconds(7 * 86400L)));
                return new Access(true, writable, "host".equals(row.get()[2]), false);
            }
            case "community": {
                var row = db.one("SELECT m.role FROM irl.community_members m JOIN irl.communities c ON c.id = m.community_id WHERE m.community_id = :c AND m.user_id = :u "
                        + "AND m.status = 'active' AND c.status = 'active'", Db.p("c", c.communityId(), "u", me), (rs, i) -> rs.getString(1));
                if (row.isEmpty()) return Access.NONE;
                return new Access(true, true, row.get().equals("owner") || row.get().equals("moderator"), false);
            }
            default: {
                var status = db.one("SELECT e.status FROM irl.events e WHERE e.id = :e AND e.status IN ('published', 'completed', 'cancelled') AND (EXISTS (SELECT 1 FROM irl.event_attendees a "
                                + "WHERE a.event_id = e.id AND a.user_id = :u) OR e.created_by = :u OR EXISTS (SELECT 1 FROM irl.organizer_members om WHERE om.organizer_id = e.organizer_id "
                                + "AND om.user_id = :u) OR :staff)", Db.p("e", c.eventId(), "u", me, "staff", accounts.isStaff(me)), (rs, i) -> rs.getString(1));
                if (status.isEmpty()) return Access.NONE;
                return new Access(true, !status.get().equals("cancelled"), accounts.isStaff(me), false);
            }
        }
    }

    private Conv readable(UUID me, UUID id) {
        Conv c = conv(id);
        if (!access(me, c).read()) throw ApiException.notFound();
        return c;
    }

    // ------------------------------------------------------------------ listing and opening

    private record Row(UUID id, String kind, UUID eventId, UUID planId, UUID communityId, String dmKey, boolean muted, long unread, Instant sortAt, boolean allowed,
                       boolean moderates) { }

    private static final String ALLOWED = "CASE c.kind "
            + "WHEN 'dm' THEN TRUE "
            + "WHEN 'plan' THEN EXISTS (SELECT 1 FROM irl.squad_plan_members pm WHERE pm.plan_id = c.plan_id AND pm.user_id = :me AND pm.status = 'joined') "
            + "WHEN 'community' THEN EXISTS (SELECT 1 FROM irl.community_members x JOIN irl.communities cc ON cc.id = x.community_id WHERE x.community_id = c.community_id "
            + "AND x.user_id = :me AND x.status = 'active' AND cc.status = 'active') "
            + "ELSE EXISTS (SELECT 1 FROM irl.events e WHERE e.id = c.event_id AND e.status IN ('published', 'completed', 'cancelled') AND (EXISTS (SELECT 1 FROM irl.event_attendees a "
            + "WHERE a.event_id = e.id AND a.user_id = :me) OR e.created_by = :me OR EXISTS (SELECT 1 FROM irl.organizer_members om WHERE om.organizer_id = e.organizer_id "
            + "AND om.user_id = :me) OR :staff)) END";

    /** May the person remove other people's messages: community owners and moderators, the plan host, staff in event chats. Mirrors {@link #access}. */
    private static final String MODERATES = "CASE c.kind "
            + "WHEN 'community' THEN EXISTS (SELECT 1 FROM irl.community_members y WHERE y.community_id = c.community_id AND y.user_id = :me "
            + "AND y.status = 'active' AND y.role IN ('owner', 'moderator')) "
            + "WHEN 'plan' THEN EXISTS (SELECT 1 FROM irl.squad_plan_members h WHERE h.plan_id = c.plan_id AND h.user_id = :me AND h.status = 'joined' AND h.role = 'host') "
            + "WHEN 'event' THEN :staff ELSE FALSE END";

    /** Messages of others after the last read one, leaving out deleted ones and blocked senders; counted up to 100 per conversation. */
    private static final String UNREAD = "(SELECT count(*) FROM (SELECT 1 FROM irl.messages m WHERE " + MessageSql.inConversation("c.id")
            + " AND m.id > cm.last_read_message_id AND m.sender_id IS DISTINCT FROM :me AND m.deleted_at IS NULL "
            + "AND NOT EXISTS (SELECT 1 FROM irl.blocks ub WHERE (ub.blocker_id = :me AND ub.blocked_id = m.sender_id) OR (ub.blocker_id = m.sender_id AND ub.blocked_id = :me))"
            + MessageSql.OLDEST_FIRST + " LIMIT 100) u)";

    private static final String SELECT_ROWS = "SELECT c.id, c.kind, c.event_id, c.plan_id, c.community_id, c.dm_key, cm.muted, coalesce(c.last_message_at, c.created_at) AS sort_at, "
            + UNREAD + " AS unread, " + ALLOWED + " AS allowed, " + MODERATES + " AS moderates "
            + "FROM irl.conversation_members cm JOIN irl.conversations c ON c.id = cm.conversation_id "
            + "WHERE cm.user_id = :me AND cm.left_at IS NULL";

    private Row rowMapper(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new Row(Db.uuid(rs, "id"), rs.getString("kind"), Db.uuid(rs, "event_id"), Db.uuid(rs, "plan_id"), Db.uuid(rs, "community_id"), rs.getString("dm_key"),
                rs.getBoolean("muted"), rs.getLong("unread"), Db.instant(rs, "sort_at"), rs.getBoolean("allowed"), rs.getBoolean("moderates"));
    }

    /** The caller's conversations, most recent first. Direct threads with blocked people are hidden; lost access closes the member row. */
    @Transactional
    public Page<Conversation> list(UUID me, String cursor, Integer requested) {
        int limit = Cursors.limit(requested);
        Cursors.TimeKey key = Cursors.decodeTimeId(cursor);
        var params = Db.p("me", me, "staff", accounts.isStaff(me), "limit", limit + 1);
        String paging = "";
        if (key != null) {
            paging = " AND (coalesce(c.last_message_at, c.created_at), c.id) < (cast(:t AS timestamptz), cast(:id AS uuid))";
            Db.add(params, "t", key.time());
            Db.add(params, "id", key.id());
        }
        List<Row> rows = db.list(SELECT_ROWS + paging + " ORDER BY coalesce(c.last_message_at, c.created_at) DESC, c.id DESC LIMIT :limit", params, (rs, i) -> rowMapper(rs));
        boolean more = rows.size() > limit;
        List<Row> page = more ? rows.subList(0, limit) : rows;
        List<UUID> lost = page.stream().filter(r -> !r.allowed()).map(Row::id).toList();
        if (!lost.isEmpty()) db.update("UPDATE irl.conversation_members SET left_at = now() WHERE user_id = :u AND conversation_id IN (:ids)", Db.p("u", me, "ids", lost));
        Set<UUID> blockedWith = blockedPeople(me);
        List<Row> shown = page.stream().filter(Row::allowed)
                .filter(r -> !r.kind().equals("dm") || !blockedWith.contains(otherInDm(r.dmKey(), me))).toList();
        String next = more ? Cursors.encodeTime(page.get(page.size() - 1).sortAt(), page.get(page.size() - 1).id()) : null;
        return new Page<>(views(me, shown), next);
    }

    /**
     * The inbox badge: unread messages (at most 100 per conversation) and how many conversations have some, over the chats the list
     * shows, leaving out muted ones.
     */
    @Transactional(readOnly = true)
    public UnreadCount unread(UUID me) {
        record Unread(String kind, String dmKey, long unread) { }
        List<Unread> rows = db.list("SELECT c.kind, c.dm_key, " + UNREAD + " AS unread FROM irl.conversation_members cm JOIN irl.conversations c ON c.id = cm.conversation_id "
                        + "WHERE cm.user_id = :me AND cm.left_at IS NULL AND NOT cm.muted AND " + ALLOWED
                        // a community whose owner is blocked has no card, so it is not in the list either
                        + " AND NOT EXISTS (SELECT 1 FROM irl.communities oc JOIN irl.blocks ob ON (ob.blocker_id = :me AND ob.blocked_id = oc.owner_id) "
                        + "OR (ob.blocker_id = oc.owner_id AND ob.blocked_id = :me) WHERE oc.id = c.community_id)",
                Db.p("me", me, "staff", accounts.isStaff(me)), (rs, i) -> new Unread(rs.getString("kind"), rs.getString("dm_key"), rs.getLong("unread")));
        Set<UUID> blockedWith = blockedPeople(me);
        long total = 0;
        long threads = 0;
        for (Unread r : rows) {
            if (r.unread() == 0 || (r.kind().equals("dm") && blockedWith.contains(otherInDm(r.dmKey(), me)))) continue;
            total += r.unread();
            threads++;
        }
        return new UnreadCount(total, threads);
    }

    private Set<UUID> blockedPeople(UUID me) {
        Set<UUID> people = new HashSet<>();
        db.list("SELECT blocker_id, blocked_id FROM irl.blocks WHERE blocker_id = :me OR blocked_id = :me", Db.p("me", me),
                (rs, i) -> new UUID[]{Db.uuid(rs, "blocker_id"), Db.uuid(rs, "blocked_id")}).forEach(pair -> people.add(pair[0].equals(me) ? pair[1] : pair[0]));
        return people;
    }

    private Conversation view(UUID me, UUID conversation) {
        var params = Db.p("me", me, "staff", accounts.isStaff(me), "id", conversation);
        Row row = db.one(SELECT_ROWS + " AND c.id = :id", params, (rs, i) -> rowMapper(rs)).orElseThrow(ApiException::notFound);
        return views(me, List.of(row)).stream().findFirst().orElseThrow(ApiException::notFound);
    }

    /** One conversation in the shape of the list. A member who has not opened a group chat yet is added to it, as when opening it. */
    @Transactional
    public Conversation get(UUID me, UUID conversation) {
        readable(me, conversation);
        conversations.enter(conversation, me);
        return view(me, conversation);
    }

    private List<Conversation> views(UUID me, List<Row> rows) {
        if (rows.isEmpty()) return List.of();
        List<UUID> ids = rows.stream().map(Row::id).toList();
        Map<UUID, Message> last = lastMessages(me, ids);
        Map<UUID, String[]> events = new HashMap<>();
        Map<UUID, ImageRef> eventCovers = new HashMap<>();
        List<UUID> eventIds = rows.stream().map(Row::eventId).filter(Objects::nonNull).toList();
        if (!eventIds.isEmpty()) {
            db.list("SELECT e.id, e.title, e.location_name, e.slug, ci.slug AS city_slug, " + Images.columns("m", "cover") + " FROM irl.events e JOIN irl.cities ci ON ci.id = e.city_id "
                            + "LEFT JOIN irl.media_assets m ON m.id = irl.event_cover(e.cover_media_id, e.venue_id, e.id, e.primary_category_id) AND m.status = 'ready' WHERE e.id IN (:ids)", Db.p("ids", eventIds), (rs, i) -> {
                        UUID id = Db.uuid(rs, "id");
                        events.put(id, new String[]{rs.getString("title"), rs.getString("location_name"), rs.getString("slug"), rs.getString("city_slug")});
                        ImageRef cover = images.read(rs, "cover");
                        if (cover != null) eventCovers.put(id, cover);
                        return id;
                    });
        }
        Map<UUID, PlanSummary> planCards = new HashMap<>();
        List<UUID> planIds = rows.stream().map(Row::planId).filter(Objects::nonNull).toList();
        if (!planIds.isEmpty()) plans.load(planIds, me).forEach(p -> planCards.put(p.id(), p));
        Map<UUID, CommunitySummary> communityCards = new HashMap<>();
        List<UUID> communityIds = rows.stream().map(Row::communityId).filter(Objects::nonNull).toList();
        if (!communityIds.isEmpty()) communities.load(communityIds, me).forEach(c -> communityCards.put(c.id(), c));
        List<UUID> others = rows.stream().filter(r -> r.kind().equals("dm")).map(r -> otherInDm(r.dmKey(), me)).filter(Objects::nonNull).toList();
        Map<UUID, UserSummary> people = users.summaries(others);

        List<Conversation> out = new ArrayList<>();
        for (Row r : rows) {
            Message lastMessage = last.get(r.id());
            switch (r.kind()) {
                case "dm" -> {
                    UserSummary other = people.get(otherInDm(r.dmKey(), me));
                    if (other == null) continue;
                    out.add(new Conversation(r.id(), "dm", other.displayName(), "@" + other.username(), other.avatar(), List.of(other), lastMessage, r.unread(), r.muted(),
                            Targets.user(other.id(), other.username()), r.moderates()));
                }
                case "plan" -> {
                    PlanSummary plan = planCards.get(r.planId());
                    if (plan == null) continue;
                    out.add(new Conversation(r.id(), "plan", plan.title(), plan.timeLabel(), plan.cover(), List.of(), lastMessage, r.unread(), r.muted(), Targets.plan(plan.id()),
                            r.moderates()));
                }
                case "community" -> {
                    CommunitySummary community = communityCards.get(r.communityId());
                    if (community == null) continue;
                    out.add(new Conversation(r.id(), "community", community.name(), null, community.cover(), List.of(), lastMessage, r.unread(), r.muted(),
                            Targets.community(community.id(), community.citySlug(), community.slug()), r.moderates()));
                }
                default -> {
                    String[] event = events.get(r.eventId());
                    if (event == null) continue;
                    out.add(new Conversation(r.id(), "event", event[0], event[1], eventCovers.get(r.eventId()), List.of(), lastMessage, r.unread(), r.muted(),
                            Targets.event(r.eventId(), event[3], event[2]), r.moderates()));
                }
            }
        }
        return out;
    }

    private Map<UUID, Message> lastMessages(UUID me, List<UUID> conversationIds) {
        Map<UUID, Message> last = new HashMap<>();
        List<RawMessage> raws = db.list("SELECT m.id, m.conversation_id, m.sender_id, m.kind, m.body, m.reply_to_id, m.created_at, m.deleted_at, m.client_msg_id FROM irl.conversations c "
                        + "CROSS JOIN LATERAL (SELECT * FROM irl.messages m WHERE " + MessageSql.inConversation("c.id") + " AND " + Users.notBlocked("m.sender_id", me)
                        + MessageSql.NEWEST_FIRST + " LIMIT 1) m "
                        + "WHERE c.id IN (:ids)", Db.p("ids", conversationIds, "viewer", me), (rs, i) -> raw(rs));
        map(raws).forEach(m -> last.put(m.conversationId(), m));
        return last;
    }

    @Transactional
    public Conversation open(UUID me, String kind, UUID target) {
        Conv found;
        switch (kind) {
            case "event" -> found = new Conv(null, "event", target, null, null, null);
            case "plan" -> found = new Conv(null, "plan", null, target, null, null);
            default -> found = new Conv(null, "community", null, null, target, null);
        }
        if (!access(me, found).read()) {
            if (kind.equals("community") && db.exists("SELECT 1 FROM irl.communities WHERE id = :id AND status = 'active' AND visibility = 'public'", Db.p("id", target)))
                throw ApiException.forbidden("Join this community to use its chat.");
            throw ApiException.notFound();
        }
        UUID id = conversations.ensure(kind, target);
        conversations.enter(id, me);
        return view(me, id);
    }

    @Transactional
    public Conversation dm(UUID me, UUID other) {
        if (other == null) throw ApiException.invalid("userId", "Choose who to message.");
        if (me.equals(other)) throw ApiException.invalid("userId", "You can't message yourself.");
        users.requireActive(other);
        if (users.blockedEither(me, other)) throw ApiException.blocked();
        String key = dmKey(me, other);
        var existing = db.one("SELECT id FROM irl.conversations WHERE dm_key = :k", Db.p("k", key), (rs, i) -> Db.uuid(rs, "id"));
        UUID id;
        if (existing.isPresent()) {
            id = existing.get();
        } else {
            // Only the recipient's follow counts: following someone is one tap and must not lift the sender's own limit.
            boolean related = users.follows(other, me);
            if (!related) {
                long recent = db.count("SELECT count(*) FROM irl.conversations WHERE kind = 'dm' AND outreach AND created_by = :u AND created_at > now() - interval '24 hours'", Db.p("u", me));
                if (recent >= NEW_THREADS_PER_DAY) throw ApiException.rateLimited(3600);
            }
            db.update("INSERT INTO irl.conversations (kind, dm_key, created_by, outreach) VALUES ('dm', :k, :u, :o) ON CONFLICT (dm_key) DO NOTHING",
                    Db.p("k", key, "u", me, "o", !related));
            id = db.value("SELECT id FROM irl.conversations WHERE dm_key = :k", Db.p("k", key), UUID.class);
        }
        conversations.enter(id, me);
        return view(me, id);
    }

    // ------------------------------------------------------------------ messages

    private record RawMessage(long id, UUID conversation, UUID sender, String kind, String body, Long replyTo, Instant createdAt, boolean deleted, UUID clientMsgId) { }

    private static RawMessage raw(java.sql.ResultSet rs) throws java.sql.SQLException {
        long reply = rs.getLong("reply_to_id");
        Long replyTo = rs.wasNull() ? null : reply;
        return new RawMessage(rs.getLong("id"), Db.uuid(rs, "conversation_id"), Db.uuid(rs, "sender_id"), rs.getString("kind"), rs.getString("body"), replyTo,
                Db.instant(rs, "created_at"), rs.getObject("deleted_at") != null, Db.uuid(rs, "client_msg_id"));
    }

    private List<Message> map(List<RawMessage> raws) {
        Map<UUID, UserSummary> senders = users.summaries(raws.stream().map(RawMessage::sender).filter(Objects::nonNull).toList());
        return raws.stream().map(r -> new Message(r.id(), r.conversation(), r.sender() == null ? null : senders.get(r.sender()), r.kind(), r.deleted() ? "" : r.body(),
                r.replyTo(), r.createdAt(), r.deleted(), r.clientMsgId())).toList();
    }

    private static final String MESSAGE_COLUMNS = "m.id, m.conversation_id, m.sender_id, m.kind, m.body, m.reply_to_id, m.created_at, m.deleted_at, m.client_msg_id";

    /** Ascending page. {@code after} polls for newer messages; {@code before} (or nothing) reads history backwards from the newest. */
    public Messages messages(UUID me, UUID conversation, Long before, Long after, Integer requested) {
        readable(me, conversation);
        int limit = requested == null ? PAGE_DEFAULT : Math.max(1, Math.min(PAGE_MAX, requested));
        if (before != null && after != null) throw ApiException.invalid("after", "Use either before or after.");
        var params = Db.p("c", conversation, "viewer", me, "limit", limit + 1);
        String filter = MessageSql.inConversation(":c") + " AND " + Users.notBlocked("m.sender_id", me);
        if (after != null) {
            Db.add(params, "after", after);
            List<RawMessage> rows = db.list("SELECT " + MESSAGE_COLUMNS + " FROM irl.messages m WHERE " + filter + " AND m.id > :after" + MessageSql.OLDEST_FIRST + " LIMIT :limit",
                    params, (rs, i) -> raw(rs));
            boolean more = rows.size() > limit;
            return new Messages(map(more ? rows.subList(0, limit) : rows), more);
        }
        String older = "";
        if (before != null) {
            older = " AND m.id < :before";
            Db.add(params, "before", before);
        }
        List<RawMessage> rows = new ArrayList<>(db.list("SELECT " + MESSAGE_COLUMNS + " FROM irl.messages m WHERE " + filter + older + MessageSql.NEWEST_FIRST + " LIMIT :limit",
                params, (rs, i) -> raw(rs)));
        boolean more = rows.size() > limit;
        if (more) rows.remove(rows.size() - 1);
        java.util.Collections.reverse(rows);
        return new Messages(map(rows), more);
    }

    @Transactional
    public Message send(UUID me, UUID conversation, SendInput input) {
        Conv c = conv(conversation);
        Access access = access(me, c);
        if (access.blockedDm()) throw ApiException.blocked();
        if (!access.read()) throw ApiException.notFound();
        if (!access.send()) throw ApiException.conflict("This chat is read-only.");
        UUID clientId = input.clientMsgId();
        if (clientId != null) {
            var existing = db.one("SELECT " + MESSAGE_COLUMNS + " FROM irl.messages m WHERE m.conversation_id = :c AND m.sender_id = :u AND m.client_msg_id = :k",
                    Db.p("c", conversation, "u", me, "k", clientId), (rs, i) -> raw(rs));
            if (existing.isPresent()) return map(List.of(existing.get())).get(0);
        }
        String body = Text.clean(input.body());
        if (body == null) throw ApiException.invalid("body", "Write a message.");
        if (body.codePointCount(0, body.length()) > MAX_LENGTH) throw ApiException.invalid("body", "Use at most " + MAX_LENGTH + " characters.");
        if (input.replyToId() != null && !db.exists("SELECT 1 FROM irl.messages WHERE id = :r AND conversation_id = :c", Db.p("r", input.replyToId(), "c", conversation)))
            throw ApiException.invalid("replyToId", "You can only reply to a message in this chat.");
        limits.require("msg:" + me, SEND_PER_MINUTE, 60);
        long previous = db.value("SELECT " + MessageSql.newestId(MessageSql.inConversation(":c") + " AND m.deleted_at IS NULL"), Db.p("c", conversation), Long.class);
        var inserted = db.one("INSERT INTO irl.messages (conversation_id, sender_id, body, reply_to_id, client_msg_id) VALUES (:c, :u, :b, :r, :k) "
                        + "ON CONFLICT (conversation_id, sender_id, client_msg_id) WHERE client_msg_id IS NOT NULL DO NOTHING RETURNING " + MESSAGE_COLUMNS.replace("m.", ""),
                Db.p("c", conversation, "u", me, "b", body, "r", input.replyToId(), "k", clientId), (rs, i) -> raw(rs));
        if (inserted.isEmpty()) {
            var raced = db.one("SELECT " + MESSAGE_COLUMNS + " FROM irl.messages m WHERE m.conversation_id = :c AND m.sender_id = :u AND m.client_msg_id = :k",
                    Db.p("c", conversation, "u", me, "k", clientId), (rs, i) -> raw(rs)).orElseThrow(ApiException::notFound);
            return map(List.of(raced)).get(0);
        }
        RawMessage message = inserted.get();
        db.update("UPDATE irl.conversations SET last_message_at = now() WHERE id = :c", Db.p("c", conversation));
        conversations.enter(conversation, me);
        UUID other = c.kind().equals("dm") ? otherInDm(c.dmKey(), me) : null;
        if (other != null) {
            // the recipient's thread appears with this message unread
            db.update("INSERT INTO irl.conversation_members (conversation_id, user_id, last_read_message_id) VALUES (:c, :o, :prev) "
                    + "ON CONFLICT (conversation_id, user_id) DO UPDATE SET left_at = NULL WHERE irl.conversation_members.left_at IS NOT NULL",
                    Db.p("c", conversation, "o", other, "prev", previous));
        }
        db.update("UPDATE irl.conversation_members SET last_read_message_id = GREATEST(last_read_message_id, :m) WHERE conversation_id = :c AND user_id = :u",
                Db.p("m", message.id(), "c", conversation, "u", me));
        notifyRecipients(me, c, conversation, message, previous, body);
        return map(List.of(message)).get(0);
    }

    /**
     * At most one "message" notification per conversation per recipient every 5 minutes, and only for people who have read everything
     * before this message (someone with older unread messages was already told). Muted members and blocked pairs are skipped.
     */
    private void notifyRecipients(UUID me, Conv c, UUID conversation, RawMessage message, long previous, String body) {
        var params = Db.p("c", conversation, "me", me, "prev", previous, "limit", NOTIFY_LIMIT);
        List<UUID> recipients = db.column("SELECT cm.user_id FROM irl.conversation_members cm JOIN irl.users u ON u.id = cm.user_id AND u.status = 'active' "
                + "WHERE cm.conversation_id = :c AND cm.left_at IS NULL AND NOT cm.muted AND cm.user_id <> :me AND cm.last_read_message_id >= :prev "
                + "AND NOT EXISTS (SELECT 1 FROM irl.blocks b WHERE (b.blocker_id = :me AND b.blocked_id = cm.user_id) OR (b.blocker_id = cm.user_id AND b.blocked_id = :me)) "
                + "AND NOT EXISTS (SELECT 1 FROM irl.notifications n WHERE n.user_id = cm.user_id AND n.type = 'message' AND n.target ->> 'id' = cast(:c AS text) "
                + "AND n.created_at > now() - interval '5 minutes') LIMIT :limit", params, UUID.class);
        if (recipients.isEmpty()) return;
        UserSummary sender = users.summary(me);
        String preview = body.length() > 120 ? body.substring(0, 120) + "…" : body;
        String name = sender == null ? "Someone" : sender.displayName();
        Copy title;
        Copy text;
        if (c.kind().equals("dm")) {
            title = Copy.same(name);
            text = Copy.same(preview);
        } else {
            title = Copy.same(groupTitle(me, c, conversation));
            text = Copy.same(name + ": " + preview);
        }
        long bucket = clock.instant().getEpochSecond() / 300;
        notifier.sendAll(recipients, "message", title, text, me, Targets.conversation(conversation), user -> "msg:" + conversation + ":" + bucket);
    }

    private String groupTitle(UUID me, Conv c, UUID conversation) {
        String sql = switch (c.kind()) {
            case "event" -> "SELECT title FROM irl.events WHERE id = :t";
            case "plan" -> "SELECT title FROM irl.squad_plans WHERE id = :t";
            default -> "SELECT name FROM irl.communities WHERE id = :t";
        };
        UUID target = c.kind().equals("event") ? c.eventId() : c.kind().equals("plan") ? c.planId() : c.communityId();
        return db.one(sql, Db.p("t", target), (rs, i) -> rs.getString(1)).orElse("New message");
    }

    @Transactional
    public void read(UUID me, UUID conversation, Long lastMessageId) {
        readable(me, conversation);
        if (lastMessageId == null || lastMessageId < 0) throw ApiException.invalid("lastMessageId", "Say which message you read last.");
        conversations.enter(conversation, me);
        db.update("UPDATE irl.conversation_members SET last_read_message_id = GREATEST(last_read_message_id, LEAST(:m, " + MessageSql.newestId(MessageSql.inConversation(":c")) + ")) "
                + "WHERE conversation_id = :c AND user_id = :u", Db.p("m", lastMessageId, "c", conversation, "u", me));
        db.update("UPDATE irl.notifications SET read_at = now() WHERE user_id = :u AND type = 'message' AND read_at IS NULL AND target ->> 'id' = cast(:c AS text)",
                Db.p("u", me, "c", conversation));
    }

    @Transactional
    public void mute(UUID me, UUID conversation, boolean muted) {
        readable(me, conversation);
        conversations.enter(conversation, me);
        db.update("UPDATE irl.conversation_members SET muted = :m WHERE conversation_id = :c AND user_id = :u", Db.p("m", muted, "c", conversation, "u", me));
    }

    @Transactional
    public void delete(UUID me, UUID conversation, long messageId) {
        Conv c = conv(conversation);
        Access access = access(me, c);
        if (!access.read()) throw ApiException.notFound();
        var row = db.one("SELECT sender_id, kind, deleted_at FROM irl.messages WHERE id = :m AND conversation_id = :c", Db.p("m", messageId, "c", conversation),
                (rs, i) -> new Object[]{Db.uuid(rs, "sender_id"), rs.getString("kind"), rs.getObject("deleted_at") != null}).orElseThrow(ApiException::notFound);
        if ("system".equals(row[1])) throw ApiException.forbidden();
        boolean own = me.equals(row[0]);
        if (!own && !access.moderate()) throw ApiException.forbidden();
        if ((boolean) row[2]) return;
        db.update("UPDATE irl.messages SET deleted_at = now() WHERE id = :m", Db.p("m", messageId));
    }
}
