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
import org.springframework.transaction.annotation.Transactional;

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

    public InvitationService(Db db, Users users, Cards cards, PlanCardsService planCards, CommunityCardsService communityCards, PlanService plans,
                             CommunityService communities, Growth growth) {
        this.db = db;
        this.users = users;
        this.cards = cards;
        this.planCards = planCards;
        this.communityCards = communityCards;
        this.plans = plans;
        this.communities = communities;
        this.growth = growth;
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

    /**
     * Accepting joins the plan, marks interest in the event, or joins the community. If the target is gone or closed the invitation
     * is expired and the caller gets 409; those writes are kept (no rollback for the expected failures).
     */
    @Transactional(noRollbackFor = ApiException.class)
    public void answer(UUID me, UUID id, boolean accept) {
        var row = db.one("SELECT kind, status, plan_id, event_id, community_id FROM irl.invitations WHERE id = :id AND invitee_id = :me FOR UPDATE", Db.p("id", id, "me", me),
                (rs, i) -> new String[]{rs.getString("kind"), rs.getString("status"), rs.getString("plan_id"), rs.getString("event_id"), rs.getString("community_id")})
                .orElseThrow(ApiException::notFound);
        String kind = row[0];
        String status = row[1];
        if (accept && status.equals("accepted") || !accept && status.equals("declined")) return;
        if (!status.equals("pending")) throw ApiException.conflict("This invitation is no longer open.");
        UUID plan = row[2] == null ? null : UUID.fromString(row[2]);
        UUID event = row[3] == null ? null : UUID.fromString(row[3]);
        UUID community = row[4] == null ? null : UUID.fromString(row[4]);
        if (!accept) {
            if (plan != null) plans.declineInvitation(me, plan);
            close(id, "declined");
            return;
        }
        switch (kind) {
            case "plan" -> {
                if (!plans.isOpen(plan)) {
                    close(id, "expired");
                    throw ApiException.conflict("This plan is closed.");
                }
                plans.joinByInvitation(me, plan);
            }
            case "event" -> {
                if (!db.exists("SELECT 1 FROM irl.events WHERE id = :e AND status = 'published'", Db.p("e", event))) {
                    close(id, "expired");
                    throw ApiException.conflict("This event is no longer available.");
                }
                markInterested(me, event);
            }
            default -> {
                if (!db.exists("SELECT 1 FROM irl.communities WHERE id = :c AND status = 'active'", Db.p("c", community))) {
                    close(id, "expired");
                    throw ApiException.conflict("This community is no longer available.");
                }
                communities.joinByInvitation(me, community);
            }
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
