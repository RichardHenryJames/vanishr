-- IRL Around platform: places and "going" (V1004).
-- Hangout places (restaurants, cafes, parks, attractions ...) are first-class venues with a type, a source and a popularity score so every
-- city has content on day one; people can say "I'm going to <place> on <date>" and see who else is going.
-- Owned by the lead (reserved range V1004-V1009). Safety: going plans reveal a person's future whereabouts, so visibility defaults to 'followers'.

CREATE TABLE irl.venue_types (
    id           text PRIMARY KEY CHECK (id ~ '^[a-z_]{2,30}$'),
    category_id  text REFERENCES irl.categories (id) ON DELETE SET NULL,
    name_en      text NOT NULL,
    name_hi      text NOT NULL,
    icon         text NOT NULL,
    sort_order   integer NOT NULL DEFAULT 100
);

INSERT INTO irl.venue_types (id, category_id, name_en, name_hi, icon, sort_order) VALUES
 ('restaurant',     'food-cafes',      'Restaurant',        'रेस्तरां',              'utensils',       1),
 ('cafe',           'food-cafes',      'Cafe',              'कैफ़े',                  'coffee',         2),
 ('bar',            'nightlife',       'Bar',               'बार',                    'wine',           3),
 ('pub',            'nightlife',       'Pub',               'पब',                     'beer',           4),
 ('brewery',        'nightlife',       'Brewery',           'ब्रुअरी',                'beer',           5),
 ('nightclub',      'nightlife',       'Nightclub',         'नाइटक्लब',              'music',          6),
 ('fast_food',      'food-cafes',      'Quick bites',       'झटपट खाना',             'sandwich',       7),
 ('street_food',    'food-cafes',      'Street food',       'स्ट्रीट फ़ूड',           'soup',           8),
 ('dessert',        'food-cafes',      'Desserts & ice cream','मिठाई और आइसक्रीम',   'ice-cream-cone', 9),
 ('food_court',     'food-cafes',      'Food court',        'फ़ूड कोर्ट',             'utensils-crossed', 10),
 ('park',           'free-activities', 'Park',              'पार्क',                  'trees',          11),
 ('garden',         'free-activities', 'Garden',            'बाग़',                   'flower-2',       12),
 ('lake',           'travel-outdoors', 'Lake',              'झील',                    'waves',          13),
 ('beach',          'travel-outdoors', 'Beach',             'समुद्र तट',              'umbrella',       14),
 ('viewpoint',      'travel-outdoors', 'Viewpoint',         'व्यू पॉइंट',             'mountain',       15),
 ('trail',          'travel-outdoors', 'Trail & nature',    'ट्रेल और प्रकृति',       'footprints',     16),
 ('museum',         'art-culture',     'Museum',            'संग्रहालय',              'landmark',       17),
 ('art_gallery',    'art-culture',     'Art gallery',       'कला दीर्घा',             'frame',          18),
 ('theatre',        'art-culture',     'Theatre',           'थिएटर',                  'drama',          19),
 ('cinema',         'art-culture',     'Cinema',            'सिनेमा',                 'clapperboard',   20),
 ('heritage',       'art-culture',     'Heritage site',     'विरासत स्थल',            'castle',         21),
 ('market',         'free-activities', 'Market',            'बाज़ार',                 'shopping-basket', 22),
 ('mall',           'free-activities', 'Mall',              'मॉल',                    'shopping-bag',   23),
 ('bowling',        'sports-fitness',  'Bowling',           'बॉलिंग',                 'target',         24),
 ('arcade',         'sports-fitness',  'Arcade & games',    'आर्केड और गेम्स',        'gamepad-2',      25),
 ('sports_venue',   'sports-fitness',  'Sports venue',      'खेल परिसर',              'trophy',         26),
 ('amusement',      'travel-outdoors', 'Amusement & zoo',   'मनोरंजन और चिड़ियाघर',   'ferris-wheel',   27),
 ('bookstore',      'networking',      'Bookstore',         'किताबों की दुकान',       'book-open',      28),
 ('coworking',      'tech-startups',   'Coworking',         'को-वर्किंग',             'laptop',         29),
 ('activity_centre','workshops',       'Activity centre',   'गतिविधि केंद्र',         'palette',        30),
 ('other',          NULL,              'Place',             'जगह',                    'map-pin',        99);

ALTER TABLE irl.venues
    ADD COLUMN venue_type        text NOT NULL DEFAULT 'other' REFERENCES irl.venue_types (id),
    ADD COLUMN source            text NOT NULL DEFAULT 'user' CHECK (source IN ('user', 'admin', 'osm', 'curated', 'demo')),
    ADD COLUMN osm_ref           text,                                        -- 'node/123', 'way/456'
    ADD COLUMN attribution       text,                                        -- e.g. '© OpenStreetMap contributors'
    ADD COLUMN cuisine           text,
    ADD COLUMN opening_hours_raw text,                                        -- raw OSM tag, shown as "from OpenStreetMap, may be out of date"
    ADD COLUMN popularity        real NOT NULL DEFAULT 0 CHECK (popularity >= 0 AND popularity <= 1),
    ADD COLUMN last_imported_at  timestamptz;
CREATE UNIQUE INDEX venues_osm_ref_idx ON irl.venues (osm_ref) WHERE osm_ref IS NOT NULL;
CREATE INDEX venues_type_popularity_idx ON irl.venues (city_id, venue_type, popularity DESC) WHERE status = 'active';
CREATE INDEX venues_popularity_idx ON irl.venues (city_id, popularity DESC) WHERE status = 'active';

-- "I'm going to <place> on <date>". The date is the local date in the venue's city time zone.
CREATE TABLE irl.venue_visits (
    venue_id     uuid NOT NULL REFERENCES irl.venues (id) ON DELETE CASCADE,
    user_id      uuid NOT NULL REFERENCES irl.users (id) ON DELETE CASCADE,
    visit_date   date NOT NULL,
    time_window  text CHECK (time_window IN ('morning', 'afternoon', 'evening', 'late_night')),
    visibility   text NOT NULL DEFAULT 'followers' CHECK (visibility IN ('public', 'followers', 'private')),
    note         text CHECK (char_length(note) <= 140),
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (venue_id, user_id, visit_date)
);
CREATE INDEX venue_visits_day_idx ON irl.venue_visits (venue_id, visit_date);
CREATE INDEX venue_visits_user_idx ON irl.venue_visits (user_id, visit_date);
CREATE INDEX venue_visits_date_idx ON irl.venue_visits (visit_date);

ALTER TABLE irl.user_profiles
    ADD COLUMN going_visibility text NOT NULL DEFAULT 'followers' CHECK (going_visibility IN ('public', 'followers', 'private'));

-- two new notification types for the going feature
ALTER TABLE irl.notifications DROP CONSTRAINT notifications_type_check;
ALTER TABLE irl.notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
    'follow', 'follow_request', 'invitation', 'plan_update', 'plan_vote', 'plan_finalized', 'plan_cancelled',
    'event_reminder', 'event_changed', 'event_cancelled', 'event_approved', 'event_rejected',
    'community_update', 'community_join_request', 'organizer_announcement', 'organizer_verified',
    'organizer_rejected', 'message', 'moderation', 'system', 'going_friend', 'going_match'));
