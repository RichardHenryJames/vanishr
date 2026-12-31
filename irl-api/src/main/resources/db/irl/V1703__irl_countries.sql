-- Countries as data (IRL V1703): an admin adds or enables a country and then its cities, with no code change. Every city's country
-- must be listed here, and cities carry their own introduction text per language. A hidden country has no visible cities.

CREATE TABLE irl.countries (
    code             char(2) PRIMARY KEY CHECK (code ~ '^[A-Z]{2}$'),
    names            jsonb NOT NULL CHECK (jsonb_exists(names, 'en')),     -- {"en": "...", "hi": "..."}
    currency         char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    default_timezone text NOT NULL,
    languages        text[] NOT NULL DEFAULT '{en}' CHECK (cardinality(languages) > 0),
    status           text NOT NULL DEFAULT 'coming_soon' CHECK (status IN ('live', 'coming_soon', 'hidden')),
    created_at       timestamptz NOT NULL DEFAULT now()
);

INSERT INTO irl.countries (code, names, currency, default_timezone, languages, status) VALUES
    ('IN', jsonb_build_object('en', 'India', 'hi', 'भारत'), 'INR', 'Asia/Kolkata', '{en,hi}', 'live');

-- Cities an admin may already have added elsewhere keep the constraint valid: their country takes the first city's currency and
-- time zone, and is enabled while any of its cities is visible.
INSERT INTO irl.countries (code, names, currency, default_timezone, languages, status)
SELECT DISTINCT ON (c.country_code) c.country_code, jsonb_build_object('en', c.country_code), c.currency, c.timezone,
       ARRAY[split_part(c.locale, '-', 1)],
       CASE WHEN EXISTS (SELECT 1 FROM irl.cities v WHERE v.country_code = c.country_code AND v.status <> 'hidden') THEN 'live' ELSE 'hidden' END
  FROM irl.cities c
 ORDER BY c.country_code, c.sort_order, c.id
    ON CONFLICT (code) DO NOTHING;

ALTER TABLE irl.cities ADD CONSTRAINT cities_country_fk FOREIGN KEY (country_code) REFERENCES irl.countries (code);
ALTER TABLE irl.cities ADD COLUMN intro jsonb CHECK (intro IS NULL OR jsonb_typeof(intro) = 'object');

UPDATE irl.cities SET intro = jsonb_build_object(
    'en', 'Bengaluru plans start late and run long: filter coffee in Basavanagudi, a gig in Indiranagar, a sunrise walk in Cubbon Park. See what is on and who is going.',
    'hi', 'बेंगलुरु में प्लान देर से शुरू होते हैं और देर तक चलते हैं: बसवनगुड़ी की फ़िल्टर कॉफ़ी, इंदिरानगर का कोई गिग, कब्बन पार्क में सुबह की सैर। देखिए क्या चल रहा है और कौन जा रहा है।') WHERE slug = 'blr';
UPDATE irl.cities SET intro = jsonb_build_object(
    'en', 'Mumbai runs on local trains and last-minute plans. Catch the breeze on Marine Drive, a play at Prithvi or a comedy set in Bandra, then bring your people.',
    'hi', 'मुंबई लोकल ट्रेन और आख़िरी वक़्त के प्लान पर चलती है। मरीन ड्राइव की हवा, पृथ्वी का नाटक या बांद्रा का कॉमेडी शो चुनिए, फिर अपने लोगों को साथ ले चलिए।') WHERE slug = 'bom';
UPDATE irl.cities SET intro = jsonb_build_object(
    'en', 'From Old Delhi food walks to Gurugram taprooms and Noida markets, the NCR has room for every kind of weekend. Pick a side of town and go.',
    'hi', 'पुरानी दिल्ली की खाने-पीने वाली गलियों से गुरुग्राम के टैपरूम और नोएडा के बाज़ारों तक, NCR में हर तरह के वीकेंड की जगह है। अपना इलाक़ा चुनिए और निकल पड़िए।') WHERE slug = 'del';
UPDATE irl.cities SET intro = jsonb_build_object(
    'en', 'Irani chai by the Charminar, lake evenings at Hussain Sagar and late nights in Jubilee Hills: Hyderabad makes plans easy. See what friends are up to.',
    'hi', 'चारमीनार के पास ईरानी चाय, हुसैन सागर की शामें और जुबली हिल्स की रातें: हैदराबाद में प्लान बनाना आसान है। देखिए आपके दोस्त क्या कर रहे हैं।') WHERE slug = 'hyd';
UPDATE irl.cities SET intro = jsonb_build_object(
    'en', 'Pune balances college energy with slow hill mornings. Trek before breakfast, wander Camp in the evening and catch a gig in Koregaon Park.',
    'hi', 'पुणे में कॉलेज की रौनक भी है और पहाड़ियों की सुकून भरी सुबहें भी। नाश्ते से पहले ट्रेक, शाम को कैंप की सैर और कोरेगाँव पार्क का कोई गिग।') WHERE slug = 'pnq';
UPDATE irl.cities SET intro = jsonb_build_object(
    'en', 'Marina mornings, sabha evenings and filter coffee in Mylapore: Chennai keeps a rhythm of its own. Find your next plan by the sea.',
    'hi', 'मरीना की सुबहें, सभाओं की शामें और मायलापुर की फ़िल्टर कॉफ़ी: चेन्नई की अपनी लय है। समंदर किनारे अपना अगला प्लान ढूँढ़िए।') WHERE slug = 'maa';
UPDATE irl.cities SET intro = jsonb_build_object(
    'en', 'Adda is a Kolkata sport. Find the cafes, bookshops, galleries and river walks where good conversations start, then turn them into plans.',
    'hi', 'अड्डा कोलकाता का पसंदीदा शौक़ है। वे कैफ़े, किताबों की दुकानें, गैलरी और नदी किनारे की सैर ढूँढ़िए जहाँ अच्छी बातें शुरू होती हैं, और उन्हें प्लान बनाइए।') WHERE slug = 'ccu';
UPDATE irl.cities SET intro = jsonb_build_object(
    'en', 'Riverfront strolls on the Sabarmati, heritage walks through the old pols and late-night food streets: Ahmedabad does evenings well. See where people are heading.',
    'hi', 'साबरमती रिवरफ़्रंट की सैर, पुराने पोलों की हेरिटेज वॉक और देर रात की खाऊ गलियाँ: अहमदाबाद की शामें ख़ास होती हैं। देखिए लोग कहाँ जा रहे हैं।') WHERE slug = 'amd';
