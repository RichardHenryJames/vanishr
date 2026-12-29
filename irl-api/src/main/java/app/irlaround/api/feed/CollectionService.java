package app.irlaround.api.feed;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Geo;
import app.irlaround.api.events.Caller;
import app.irlaround.api.events.EventAccess;
import app.irlaround.api.events.EventCardsService;
import app.irlaround.api.media.Images;
import app.irlaround.api.model.Dtos.CommunitySummary;
import app.irlaround.api.model.Dtos.EventCard;
import app.irlaround.api.model.Dtos.ImageRef;
import app.irlaround.api.model.Dtos.LatLng;
import app.irlaround.api.model.Dtos.VenueSummary;
import app.irlaround.api.spi.Spi;
import app.irlaround.api.users.Users;
import app.irlaround.api.venues.VenueCardsService;
import com.fasterxml.jackson.annotation.JsonInclude;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

/**
 * GET /v1/collections/{id}: a published curated collection (the ones the home feed lists) with the items this viewer may see,
 * in the curator's order. Items that are not public any more, or whose author is blocked, are left out.
 */
@Component
public class CollectionService {
    /** Exactly one of {@code event}, {@code venue} and {@code community} is present, matching {@code type}. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record CollectionItem(String type, EventCard event, VenueSummary venue, CommunitySummary community) { }

    public record CollectionDetail(UUID id, String slug, String title, String subtitle, ImageRef cover, String citySlug, List<CollectionItem> items) { }

    private record Item(String type, UUID id) { }

    private final Db db;
    private final Images images;
    private final EventCardsService eventCards;
    private final VenueCardsService venueCards;
    private final ObjectProvider<Spi.CommunityCards> communityCards;

    public CollectionService(Db db, Images images, EventCardsService eventCards, VenueCardsService venueCards,
                             ObjectProvider<Spi.CommunityCards> communityCards) {
        this.db = db;
        this.images = images;
        this.eventCards = eventCards;
        this.venueCards = venueCards;
        this.communityCards = communityCards;
    }

    public CollectionDetail get(UUID id, Caller caller, Double lat, Double lng, String lang) {
        LatLng near = Geo.optional("lat", lat, lng);
        CollectionDetail head = db.one("SELECT k.id, k.slug, k.title, k.subtitle, ci.slug AS city_slug, " + Images.columns("m", "cover")
                        + " FROM irl.curated_collections k JOIN irl.cities ci ON ci.id = k.city_id "
                        + "LEFT JOIN irl.media_assets m ON m.id = coalesce(k.cover_media_id, irl.stock_cover(k.id, 'default')) AND m.status = 'ready' "
                        + "WHERE k.id = :id AND k.status = 'published' AND ci.status <> 'hidden'", Db.p("id", id),
                (rs, i) -> new CollectionDetail(Db.uuid(rs, "id"), rs.getString("slug"), rs.getString("title"), rs.getString("subtitle"),
                        images.read(rs, "cover"), rs.getString("city_slug"), List.of()))
                .orElseThrow(ApiException::notFound);
        List<Item> items = db.list("SELECT item_type, item_id FROM irl.curated_collection_items WHERE collection_id = :id ORDER BY position, item_type, item_id",
                Db.p("id", id), (rs, i) -> new Item(rs.getString("item_type"), Db.uuid(rs, "item_id")));

        Map<UUID, EventCard> events = new HashMap<>();
        eventCards.load(visible("irl.events e", "e", EventAccess.listed("e", caller), ids(items, "event"), caller), caller, near, lang)
                .forEach(e -> events.put(e.id(), e));
        Map<UUID, VenueSummary> venues = new HashMap<>();
        venueCards.load(visible("irl.venues v", "v", "v.status = 'active' AND " + Users.notBlocked("v.created_by", caller.id()), ids(items, "venue"), caller), near, caller)
                .forEach(v -> venues.put(v.id(), v));
        Map<UUID, CommunitySummary> communities = new HashMap<>();
        Spi.CommunityCards provider = communityCards.getIfAvailable();
        if (provider != null) {
            List<UUID> shown = visible("irl.communities c", "c", "c.status = 'active' AND c.visibility = 'public' AND "
                    + Users.notBlocked("c.owner_id", caller.id()), ids(items, "community"), caller);
            provider.load(shown, caller.id()).forEach(c -> communities.put(c.id(), c));
        }

        List<CollectionItem> out = new ArrayList<>();
        for (Item item : items) {
            switch (item.type()) {
                case "event" -> {
                    if (events.containsKey(item.id())) out.add(new CollectionItem("event", events.get(item.id()), null, null));
                }
                case "venue" -> {
                    if (venues.containsKey(item.id())) out.add(new CollectionItem("venue", null, venues.get(item.id()), null));
                }
                default -> {
                    if (communities.containsKey(item.id())) out.add(new CollectionItem("community", null, null, communities.get(item.id())));
                }
            }
        }
        return new CollectionDetail(head.id(), head.slug(), head.title(), head.subtitle(), head.cover(), head.citySlug(), out);
    }

    private static List<UUID> ids(List<Item> items, String type) {
        return items.stream().filter(i -> i.type().equals(type)).map(Item::id).toList();
    }

    /** The ids that pass the public rule for their table, so staff and owners see the same collection as everyone else. */
    private List<UUID> visible(String table, String alias, String rule, List<UUID> ids, Caller caller) {
        if (ids.isEmpty()) return List.of();
        return db.column("SELECT " + alias + ".id FROM " + table + " WHERE " + alias + ".id IN (:ids) AND " + rule,
                EventAccess.bind(Db.p("ids", ids), caller), UUID.class);
    }
}
