package app.irlaround.api.plans;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.common.Cursors.Page;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Growth;
import app.irlaround.api.communities.CommunityCardsService;
import app.irlaround.api.communities.CommunityService;
import app.irlaround.api.model.Dtos.CommunitySummary;
import app.irlaround.api.model.Dtos.EventCard;
import app.irlaround.api.model.Dtos.Invitation;
import app.irlaround.api.model.Dtos.PlanSummary;
import app.irlaround.api.model.Dtos.UserSummary;
import app.irlaround.api.social.Cards;
import app.irlaround.api.users.Users;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** The caller's invitations to plans, events and communities, and answering them. */
@Service
public class InvitationService {
    private final Db db;
    private final Users users;
    private final Cards cards;
    private final PlanCardsService planCards;
    private final CommunityCardsService communityCards;
    private final PlanService plans;
    private final CommunityService communities;
    private final Growth growth;
    private final TransactionTemplate transaction;

    public InvitationService(Db db, Users users, Cards cards, PlanCardsService planCards, CommunityCardsService communityCards, PlanService plans,
                             CommunityService communities, Growth growth, PlatformTransactionManager transactions) {
        this.db = db;
        this.users = users;
        this.cards = cards;
        this.planCards = planCards;
        this.communityCards = communityCards;
        this.plans = plans;
        this.communities = communities;
        this.growth = growth;
        this.transaction = new TransactionTemplate(transactions);
    }

    private record Row(UUID id, String kind, UUID inviter, String message, String status, Instant createdAt, UUID plan, UUID event, UUID community) {
        String order() {
            return ("pending".equals(status) ? "1:" : "0:") + id;
        }
    }

    /** Pending invitations first, then the answered ones from the last 30 days, newest first within each group. */
    public Page<Invitation> list(UUID me, String cursor, Integer requested) {
        int limit = Cursors.limit(requested);
        Cursors.TimeKey key = Cursors.decodeTime(cursor);
        var params = Db.p("viewer", me, "limit", limit + 1);
        String paging = "";
        if (key != null) {
            String[] parts = key.id().split(":", 2);
            if (parts.length != 2 || !(parts[0].equals("0") || parts[0].equals("1"))) throw ApiException.invalid("cursor", "The page cursor is not valid.");
            try {
                UUID.fromString(parts[1]);
            } catch (IllegalArgumentException e) {
                throw ApiException.invalid("cursor", "The page cursor is not valid.");
            }
            paging = " AND ((i.status = 'pending')::int, i.created_at, i.id) < (:flag, cast(:t AS timestamptz), cast(:id AS uuid))";
            Db.add(params, "flag", Integer.parseInt(parts[0]));
            Db.add(params, "t", key.time());
            Db.add(params, "id", parts[1]);
        }
        List<Row> rows = db.list("SELECT i.id, i.kind, i.inviter_id, i.message, i.status, i.created_at, i.plan_id, i.event_id, i.community_id FROM irl.invitations i "
                        + "WHERE i.invitee_id = :viewer AND (i.status = 'pending' OR i.created_at > now() - interval '30 days') AND " + Users.notBlocked("i.inviter_id", me) + paging
                        + " ORDER BY (i.status = 'pending') DESC, i.created_at DESC, i.id DESC LIMIT :limit", params,
                (rs, i) -> new Row(Db.uuid(rs, "id"), rs.getString("kind"), Db.uuid(rs, "inviter_id"), rs.getString("message"), rs.getString("status"),
                        Db.instant(rs, "created_at"), Db.uuid(rs, "plan_id"), Db.uuid(rs, "event_id"), Db.uuid(rs, "community_id")));
        return Cursors.page(rows, limit, r -> Cursors.encodeTime(r.createdAt(), r.order()), shown -> assemble(me, shown));
    }

    private List<Invitation> assemble(UUID me, List<Row> rows) {
        Map<UUID, UserSummary> inviters = users.summaries(rows.stream().map(Row::inviter).toList());
        Map<UUID, PlanSummary> planMap = new HashMap<>();
        planCards.summaries(rows.stream().map(Row::plan).filter(Objects::nonNull).toList(), me).forEach(p -> planMap.put(p.id(), p));
        Map<UUID, EventCard> eventMap = cards.eventMap(rows.stream().map(Row::event).filter(Objects::nonNull).toList(), me);
        Map<UUID, CommunitySummary> communityMap = new HashMap<>();
        communityCards.load(rows.stream().map(Row::community).filter(Objects::nonNull).toList(), me).forEach(c -> communityMap.put(c.id(), c));
        return rows.stream().filter(r -> inviters.containsKey(r.inviter())).map(r -> new Invitation(r.id(), r.kind(), inviters.get(r.inviter()), r.message(), r.createdAt(),
                r.status(), r.plan() == null ? null : planMap.get(r.plan()), r.event() == null ? null : eventMap.get(r.event()),
                r.community() == null ? null : communityMap.get(r.community()))).toList();
    }

    private record Target(String kind, String status, UUID plan, UUID event, UUID community) { }

    /**
     * Accepting joins the plan, marks interest in the event, or joins the community, together with the invitation update in one
     * transaction. If the target is gone or closed the invitation is expired (committed on its own) and the caller gets 409; if the
     * plan is full nothing changes and the invitation stays pending.
     */
    public void answer(UUID me, UUID id, boolean accept) {
        Target target = db.one("SELECT kind, status, plan_id, event_id, community_id FROM irl.invitations WHERE id = :id AND invitee_id = :me", Db.p("id", id, "me", me),
                (rs, i) -> new Target(rs.getString("kind"), rs.getString("status"), Db.uuid(rs, "plan_id"), Db.uuid(rs, "event_id"), Db.uuid(rs, "community_id")))
                .orElseThrow(ApiException::notFound);
        if (accept && target.status().equals("accepted") || !accept && target.status().equals("declined")) return;
        if (!target.status().equals("pending")) throw ApiException.conflict("This invitation is no longer open.");
        if (accept && !stillAvailable(target)) {
            transaction.executeWithoutResult(status -> close(id, "expired"));
            throw ApiException.conflict("This invitation is no longer available.");
        }
        transaction.executeWithoutResult(status -> apply(me, id, accept));
    }

    private boolean stillAvailable(Target target) {
        return switch (target.kind()) {
            case "plan" -> plans.isOpen(target.plan());
            case "event" -> db.exists("SELECT 1 FROM irl.events WHERE id = :e AND status = 'published'", Db.p("e", target.event()));
            default -> db.exists("SELECT 1 FROM irl.communities WHERE id = :c AND status = 'active'", Db.p("c", target.community()));
        };
    }

    private void apply(UUID me, UUID id, boolean accept) {
        Target target = db.one("SELECT kind, status, plan_id, event_id, community_id FROM irl.invitations WHERE id = :id AND invitee_id = :me FOR UPDATE", Db.p("id", id, "me", me),
                (rs, i) -> new Target(rs.getString("kind"), rs.getString("status"), Db.uuid(rs, "plan_id"), Db.uuid(rs, "event_id"), Db.uuid(rs, "community_id")))
                .orElseThrow(ApiException::notFound);
        if (accept && target.status().equals("accepted") || !accept && target.status().equals("declined")) return;
        if (!target.status().equals("pending")) throw ApiException.conflict("This invitation is no longer open.");
        if (!accept) {
            if (target.plan() != null) plans.declineInvitation(me, target.plan());
            close(id, "declined");
            return;
        }
        switch (target.kind()) {
            case "plan" -> plans.joinByInvitation(me, target.plan());
            case "event" -> markInterested(me, target.event());
            default -> communities.joinByInvitation(me, target.community());
        }
        close(id, "accepted");
    }

    private void close(UUID id, String status) {
        db.update("UPDATE irl.invitations SET status = :s, responded_at = now() WHERE id = :id", Db.p("s", status, "id", id));
    }

    /** Same statements as discovery's attendance endpoint for "interested": an existing row is kept, the counter moves in the same transaction. */
    private void markInterested(UUID user, UUID event) {
        int inserted = db.update("INSERT INTO irl.event_attendees (event_id, user_id, status) VALUES (:e, :u, 'interested') ON CONFLICT (event_id, user_id) DO NOTHING",
                Db.p("e", event, "u", user));
        if (inserted > 0) db.update("UPDATE irl.events SET interested_count = interested_count + 1 WHERE id = :e", Db.p("e", event));
        growth.firstAction(user, "event_interest");
    }
}
