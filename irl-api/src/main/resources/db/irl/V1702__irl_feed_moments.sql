-- Time-of-day sections of the home feed (IRL V1702). Each enabled row whose hours include the city's local hour adds a section of
-- places of those types. Hours are [start_hour, end_hour) and wrap past midnight when start_hour > end_hour. Adding or changing a
-- moment is a data change only. Titles and subtitles are per language; English is the fallback.

CREATE TABLE irl.feed_moments (
    code         text PRIMARY KEY CHECK (code ~ '^[a-z0-9-]{2,32}$'),
    start_hour   smallint NOT NULL CHECK (start_hour BETWEEN 0 AND 23),
    end_hour     smallint NOT NULL CHECK (end_hour BETWEEN 1 AND 24),
    venue_types  text[] NOT NULL CHECK (cardinality(venue_types) > 0),   -- irl.venue_types ids
    titles       jsonb NOT NULL CHECK (jsonb_exists(titles, 'en')),      -- {"en": "...", "hi": "..."}
    subtitles    jsonb,
    position     integer NOT NULL DEFAULT 220,                            -- between the categories (200) and today (300)
    enabled      boolean NOT NULL DEFAULT true,
    CHECK (start_hour <> end_hour)
);

INSERT INTO irl.feed_moments (code, start_hour, end_hour, venue_types, titles, subtitles) VALUES
    ('morning', 5, 11, '{cafe,park,garden}',
     jsonb_build_object('en', 'Start your morning', 'hi', 'सुबह की शुरुआत'),
     jsonb_build_object('en', 'Coffee, parks and gardens', 'hi', 'कड़क कॉफ़ी या पार्क की सैर')),
    ('lunch', 11, 16, '{restaurant}',
     jsonb_build_object('en', 'Time for lunch', 'hi', 'दोपहर के खाने का वक़्त'),
     jsonb_build_object('en', 'Good places for a meal together', 'hi', 'साथ बैठकर खाने की अच्छी जगहें')),
    ('evening', 16, 20, '{park,viewpoint,market,cafe}',
     jsonb_build_object('en', 'This evening', 'hi', 'शाम की सैर'),
     jsonb_build_object('en', 'Parks, viewpoints, markets and cafes', 'hi', 'पार्क, व्यू पॉइंट, बाज़ार और कैफ़े')),
    ('night', 20, 2, '{bar,pub,brewery,restaurant}',
     jsonb_build_object('en', 'Out tonight', 'hi', 'रात की महफ़िल'),
     jsonb_build_object('en', 'Bars, pubs, breweries and restaurants', 'hi', 'बार, पब, ब्रुअरी और रेस्तरां'));

-- The feed's "New places": places people and staff added recently (bulk imports don't count).
CREATE INDEX venues_recent_idx ON irl.venues (city_id, created_at DESC) WHERE status = 'active' AND source IN ('user', 'admin', 'demo');
