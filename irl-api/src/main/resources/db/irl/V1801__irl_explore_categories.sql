-- Explore categories (IRL V1801). Venue types for the categories that had none, and curated suggestions putting their place in
-- their category: a theatre with stand-up nights is listed under comedy, a bookshop that hosts meet-ups under networking.

INSERT INTO irl.venue_types (id, category_id, name_en, name_hi, icon, sort_order) VALUES
  ('comedy_club', 'comedy',         'Comedy club',    'कॉमेडी क्लब',  'mic',            31),
  ('live_music',  'music-concerts', 'Live music',     'लाइव संगीत',   'music',          32),
  ('campus',      'college-events', 'College campus', 'कॉलेज कैंपस',  'graduation-cap', 33);

-- Editorial suggestions (the curated lists) add their category to the place; a place only the curated lists know also gets a
-- popularity floor, so editors' picks are not listed after every unranked place. The places import keeps these categories.
CREATE FUNCTION irl.suggestion_venue_category() RETURNS trigger
    LANGUAGE plpgsql AS
$$
BEGIN
    IF EXISTS (SELECT 1 FROM irl.event_sources s WHERE s.id = NEW.source_id AND s.kind = 'editorial') THEN
        UPDATE irl.venues
        SET category_ids = CASE WHEN category_ids @> ARRAY[NEW.primary_category_id] THEN category_ids
                                ELSE array_append(category_ids, NEW.primary_category_id) END,
            popularity = CASE WHEN source = 'curated' AND popularity = 0 THEN 0.6 ELSE popularity END,
            updated_at = now()
        WHERE id = NEW.venue_id
          AND (NOT category_ids @> ARRAY[NEW.primary_category_id] OR (source = 'curated' AND popularity = 0));
    END IF;
    RETURN NULL;
END
$$;

CREATE TRIGGER events_suggestion_venue_category
    AFTER INSERT OR UPDATE OF venue_id, primary_category_id ON irl.events
    FOR EACH ROW WHEN (NEW.confidence = 'suggestion' AND NEW.venue_id IS NOT NULL)
    EXECUTE FUNCTION irl.suggestion_venue_category();

-- Suggestions loaded before this migration.
UPDATE irl.events e SET venue_id = e.venue_id
FROM irl.event_sources s
WHERE s.id = e.source_id AND s.kind = 'editorial' AND e.confidence = 'suggestion' AND e.venue_id IS NOT NULL;
