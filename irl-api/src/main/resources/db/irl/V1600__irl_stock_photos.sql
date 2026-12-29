-- Representative photos (IRL V1600): openly licensed pictures shown when a place, event, community or plan has no photo of its own.
-- Rows come from data/photos at startup (StockPhotoLoader); clients label them "Representative image".

ALTER TABLE irl.media_assets ADD COLUMN stock boolean NOT NULL DEFAULT false;

CREATE TABLE irl.stock_photos (
    pool      text NOT NULL,                                   -- 'type:cafe', 'category:nightlife', 'default'
    media_id  uuid NOT NULL REFERENCES irl.media_assets (id) ON DELETE CASCADE,
    PRIMARY KEY (pool, media_id)
);

-- The same seed always gets the same photo, and adding photos only moves a few of them. The first non-empty pool wins.
CREATE FUNCTION irl.stock_cover(seed uuid, VARIADIC pools text[]) RETURNS uuid
    LANGUAGE sql STABLE PARALLEL SAFE AS
$$
    SELECT s.media_id
      FROM unnest(pools) WITH ORDINALITY AS p(pool, n)
      JOIN irl.stock_photos s ON s.pool = p.pool
     ORDER BY p.n, md5(seed::text || s.media_id::text)
     LIMIT 1
$$;

-- What to show for a place: its own photo, else a representative one for its type.
CREATE FUNCTION irl.venue_cover(own uuid, venue uuid, venue_type text, category_ids text[]) RETURNS uuid
    LANGUAGE sql STABLE PARALLEL SAFE AS
$$
    SELECT coalesce(own, irl.stock_cover(venue, 'type:' || coalesce(venue_type, 'other'), 'category:' || coalesce(category_ids[1], 'other'), 'default'))
$$;

-- What to show for an event: its own photo, else its venue's real photo, else a representative one for its category.
CREATE FUNCTION irl.event_cover(own uuid, venue uuid, event uuid, category text) RETURNS uuid
    LANGUAGE sql STABLE PARALLEL SAFE AS
$$
    SELECT coalesce(own, (SELECT v.cover_media_id FROM irl.venues v WHERE v.id = venue),
                    irl.stock_cover(event, 'category:' || coalesce(category, 'other'), 'default'))
$$;
