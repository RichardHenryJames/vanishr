-- Ranchi (IRL V1800), with the same centre, radius and introduction as data/places/cities.json. Later cities need no migration:
-- the places import creates them from that file, and admins can add them too.
INSERT INTO irl.cities (slug, name, name_local, country_code, timezone, currency, locale, center, radius_km, status, sort_order, intro) VALUES
 ('ixr', 'Ranchi', 'राँची', 'IN', 'Asia/Kolkata', 'INR', 'en', ST_SetSRID(ST_MakePoint(85.3096, 23.3441), 4326)::geography, 40, 'live', 9,
  jsonb_build_object(
    'en', 'Ranchi is a city of waterfalls, lakes and hills: an evening by Kanke Dam, a climb up Pahari Mandir, a weekend at Hundru or Dassam. Pick a place and bring your people.',
    'hi', 'झरनों, झीलों और पहाड़ियों का शहर राँची: काँके डैम की शाम, पहाड़ी मंदिर की चढ़ाई, हुंडरू या दशम फ़ॉल्स का वीकेंड। जगह चुनिए और अपने लोगों को साथ ले चलिए।'))
ON CONFLICT (slug) DO NOTHING;
