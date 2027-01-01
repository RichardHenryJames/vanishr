-- Stand-in photos only while switched on (IRL V1802). Apps released before the switch show whatever the server sends, and one
-- representative photo then appears on many places, so the shared pools answer only while the standInPhotos setting is true.
CREATE OR REPLACE FUNCTION irl.stock_cover(seed uuid, VARIADIC pools text[]) RETURNS uuid
    LANGUAGE sql STABLE PARALLEL SAFE AS
$$
    SELECT s.media_id
      FROM unnest(pools) WITH ORDINALITY AS p(pool, n)
      JOIN irl.stock_photos s ON s.pool = p.pool
     WHERE (SELECT a.value = 'true'::jsonb FROM irl.app_settings a WHERE a.key = 'standInPhotos')
     ORDER BY p.n, md5(seed::text || s.media_id::text)
     LIMIT 1
$$;
