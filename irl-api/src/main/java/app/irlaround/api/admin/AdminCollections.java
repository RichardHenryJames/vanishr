package app.irlaround.api.admin;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.AuditLog;
import app.irlaround.api.common.Cursors;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Curated collections: a titled, ordered list of events, venues and communities that the home feed can show. */
@Service
public class AdminCollections {
    static final int MAX_ITEMS = 30;
    static final List<String> TYPES = List.of("event", "venue", "community");

    public record ItemInput(String type, UUID id) { }

    /** Create: cityId and title are required. Update: only the fields present change; items, when present, replace the list. */
    public record CollectionInput(UUID cityId, String title, String subtitle, UUID coverImageId, Integer position, String status, List<ItemInput> items) { }

    public record CollectionItem(String type, UUID id, String title) { }

    public record AdminCollection(UUID id, UUID cityId, String citySlug, String slug, String title, String subtitle, UUID coverImageId, int position,
                                  String status, List<CollectionItem> items, Instant createdAt) { }

    private record Row(UUID id, UUID cityId, String citySlug, String slug, String title, String subtitle, UUID cover, int position, String status,
                       Instant createdAt) { }

    private final Db db;
    private final AuditLog audit;

    public AdminCollections(Db db, AuditLog audit) {
        this.db = db;
        this.audit = audit;
    }

    public Cursors.Page<AdminCollection> list(String city, String status, String cursor, Integer requestedLimit) {
        if (status != null && !status.isBlank() && !List.of("draft", "published").contains(status)) throw ApiException.invalid("status", "Use draft or published.");
        int limit = Cursors.limit(requestedLimit);
        MapSqlParameterSource p = Db.p("limit", limit + 1);
        StringBuilder sql = new StringBuilder(select()).append(" WHERE TRUE");
        if (city != null && !city.isBlank()) {
            sql.append(" AND c.slug = :city");
            Db.add(p, "city", city);
        }
        if (status != null && !status.isBlank()) {
            sql.append(" AND k.status = :status");
            Db.add(p, "status", status);
        }
        Keyset.after(sql, p, cursor, "k.created_at", "k.id", false, true);
        sql.append(Keyset.order("k.created_at", "k.id", false)).append(" LIMIT :limit");
        List<Row> rows = db.list(sql.toString(), p, AdminCollections::row);
        return Keyset.page(rows, limit, Row::createdAt, Row::id, this::map);
    }

    public AdminCollection one(UUID id) {
        List<Row> rows = db.list(select() + " WHERE k.id = :id", Db.p("id", id), AdminCollections::row);
        if (rows.isEmpty()) throw ApiException.notFound();
        return map(rows).get(0);
    }

    @Transactional
    public AdminCollection create(UUID actor, CollectionInput input) {
        if (input == null) throw ApiException.badRequest("Send the collection as a JSON object.");
        String title = Text.clean(input.title());
        String subtitle = Text.clean(input.subtitle());
        String status = input.status() == null ? "draft" : input.status();
        int position = input.position() == null ? 0 : input.position();
        Text.checks().require(input.cityId() != null && db.exists("SELECT 1 FROM irl.cities WHERE id = :c", Db.p("c", input.cityId())), "cityId", "Choose a city.")
                .require(title != null && title.codePointCount(0, title.length()) >= 2 && title.codePointCount(0, title.length()) <= 80, "title", "Use 2 to 80 characters.")
                .require(subtitle == null || subtitle.codePointCount(0, subtitle.length()) <= 160, "subtitle", "Use at most 160 characters.")
                .require(List.of("draft", "published").contains(status), "status", "Use draft or published.")
                .require(position >= 0 && position <= 1000, "position", "Use a position from 0 to 1000.").verify();
        requireImage(input.coverImageId());
        List<ItemInput> items = input.items() == null ? List.of() : input.items();
        checkItems(input.cityId(), items);
        String base = Text.slug(title, 60);
        String slug = base;
        while (db.exists("SELECT 1 FROM irl.curated_collections WHERE city_id = :c AND slug = :s", Db.p("c", input.cityId(), "s", slug))) slug = base + "-" + Text.slugSuffix();
        UUID id = db.one("INSERT INTO irl.curated_collections (city_id, slug, title, subtitle, cover_media_id, position, status) VALUES (:c, :s, :t, :sub, :m, :p, :st) RETURNING id",
                Db.p("c", input.cityId(), "s", slug, "t", title, "sub", subtitle, "m", input.coverImageId(), "p", position, "st", status),
                (rs, i) -> Db.uuid(rs, "id")).orElseThrow();
        writeItems(id, items);
        audit.record(actor, "collection.create", "collection", id.toString(), Map.of("title", title, "items", items.size(), "status", status));
        return one(id);
    }

    @Transactional
    public AdminCollection update(UUID actor, UUID id, CollectionInput input) {
        if (input == null) throw ApiException.badRequest("Send at least one field to change.");
        UUID cityId = db.one("SELECT city_id FROM irl.curated_collections WHERE id = :id FOR UPDATE", Db.p("id", id), (rs, i) -> Db.uuid(rs, "city_id"))
                .orElseThrow(ApiException::notFound);
        if (input.cityId() != null && !input.cityId().equals(cityId)) throw ApiException.invalid("cityId", "A collection can't move to another city.");
        Map<String, Object> changes = new LinkedHashMap<>();
        if (input.title() != null) {
            String title = Text.clean(input.title());
            Text.checks().require(title != null && title.codePointCount(0, title.length()) >= 2 && title.codePointCount(0, title.length()) <= 80, "title", "Use 2 to 80 characters.").verify();
            db.update("UPDATE irl.curated_collections SET title = :t WHERE id = :id", Db.p("t", title, "id", id));
            changes.put("title", title);
        }
        if (input.subtitle() != null) {
            String subtitle = Text.clean(input.subtitle());
            Text.checks().require(subtitle == null || subtitle.codePointCount(0, subtitle.length()) <= 160, "subtitle", "Use at most 160 characters.").verify();
            db.update("UPDATE irl.curated_collections SET subtitle = :t WHERE id = :id", Db.p("t", subtitle, "id", id));
            changes.put("subtitle", "changed");
        }
        if (input.coverImageId() != null) {
            requireImage(input.coverImageId());
            db.update("UPDATE irl.curated_collections SET cover_media_id = :m WHERE id = :id", Db.p("m", input.coverImageId(), "id", id));
            changes.put("cover", "changed");
        }
        if (input.position() != null) {
            Text.checks().require(input.position() >= 0 && input.position() <= 1000, "position", "Use a position from 0 to 1000.").verify();
            db.update("UPDATE irl.curated_collections SET position = :p WHERE id = :id", Db.p("p", input.position(), "id", id));
            changes.put("position", input.position());
        }
        if (input.status() != null) {
            Text.checks().require(List.of("draft", "published").contains(input.status()), "status", "Use draft or published.").verify();
            db.update("UPDATE irl.curated_collections SET status = :s WHERE id = :id", Db.p("s", input.status(), "id", id));
            changes.put("status", input.status());
        }
        if (input.items() != null) {
            checkItems(cityId, input.items());
            db.update("DELETE FROM irl.curated_collection_items WHERE collection_id = :id", Db.p("id", id));
            writeItems(id, input.items());
            changes.put("items", input.items().size());
        }
        if (changes.isEmpty()) throw ApiException.badRequest("Send at least one field to change.");
        audit.record(actor, "collection.update", "collection", id.toString(), changes);
        return one(id);
    }

    @Transactional
    public void delete(UUID actor, UUID id) {
        String title = db.one("DELETE FROM irl.curated_collections WHERE id = :id RETURNING title", Db.p("id", id), (rs, i) -> rs.getString("title"))
                .orElseThrow(ApiException::notFound);
        audit.record(actor, "collection.delete", "collection", id.toString(), Map.of("title", title));
    }

    private void requireImage(UUID image) {
        if (image != null && !db.exists("SELECT 1 FROM irl.media_assets WHERE id = :m AND status = 'ready'", Db.p("m", image))) throw ApiException.invalid("coverImageId", "That image doesn't exist.");
    }

    private void checkItems(UUID cityId, List<ItemInput> items) {
        if (items.size() > MAX_ITEMS) throw ApiException.invalid("items", "A collection holds at most " + MAX_ITEMS + " items.");
        Set<String> seen = new LinkedHashSet<>();
        for (ItemInput item : items) {
            if (item == null || item.type() == null || !TYPES.contains(item.type()) || item.id() == null) throw ApiException.invalid("items", "Each item needs a type (event, venue or community) and an id.");
            if (!seen.add(item.type() + ":" + item.id())) throw ApiException.invalid("items", "The same item is listed twice.");
            String table = switch (item.type()) {
                case "event" -> "events";
                case "venue" -> "venues";
                default -> "communities";
            };
            if (!db.exists("SELECT 1 FROM irl." + table + " WHERE id = :id AND city_id = :c", Db.p("id", item.id(), "c", cityId)))
                throw ApiException.invalid("items", "An item doesn't exist in this city.");
        }
    }

    private void writeItems(UUID collection, List<ItemInput> items) {
        List<MapSqlParameterSource> rows = new ArrayList<>();
        for (int i = 0; i < items.size(); i++) rows.add(Db.p("c", collection, "t", items.get(i).type(), "i", items.get(i).id(), "p", i));
        db.batch("INSERT INTO irl.curated_collection_items (collection_id, item_type, item_id, position) VALUES (:c, :t, :i, :p)", rows);
    }

    private static String select() {
        return "SELECT k.id, k.city_id, c.slug AS city_slug, k.slug, k.title, k.subtitle, k.cover_media_id, k.position, k.status, k.created_at "
                + "FROM irl.curated_collections k JOIN irl.cities c ON c.id = k.city_id";
    }

    private static Row row(java.sql.ResultSet rs, int i) throws java.sql.SQLException {
        return new Row(Db.uuid(rs, "id"), Db.uuid(rs, "city_id"), rs.getString("city_slug"), rs.getString("slug"), rs.getString("title"), rs.getString("subtitle"),
                Db.uuid(rs, "cover_media_id"), rs.getInt("position"), rs.getString("status"), Db.instant(rs, "created_at"));
    }

    private List<AdminCollection> map(List<Row> rows) {
        if (rows.isEmpty()) return List.of();
        Map<UUID, List<CollectionItem>> items = new LinkedHashMap<>();
        rows.forEach(r -> items.put(r.id(), new ArrayList<>()));
        db.list("SELECT i.collection_id, i.item_type, i.item_id, CASE i.item_type WHEN 'event' THEN (SELECT title FROM irl.events WHERE id = i.item_id) "
                        + "WHEN 'venue' THEN (SELECT name FROM irl.venues WHERE id = i.item_id) ELSE (SELECT name FROM irl.communities WHERE id = i.item_id) END AS title "
                        + "FROM irl.curated_collection_items i WHERE i.collection_id IN (:ids) ORDER BY i.collection_id, i.position",
                Db.p("ids", items.keySet()), (rs, n) -> {
                    items.get(Db.uuid(rs, "collection_id")).add(new CollectionItem(rs.getString("item_type"), Db.uuid(rs, "item_id"), rs.getString("title")));
                    return 0;
                });
        return rows.stream().map(r -> new AdminCollection(r.id(), r.cityId(), r.citySlug(), r.slug(), r.title(), r.subtitle(), r.cover(), r.position(),
                r.status(), items.get(r.id()), r.createdAt())).toList();
    }
}
