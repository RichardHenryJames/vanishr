-- IRL Around platform: all Indian metros go live (V1005). Cities are data, so more cities (and other countries) are added by admins without code.

UPDATE irl.cities SET status = 'live' WHERE slug IN ('blr', 'bom', 'del', 'hyd', 'pnq', 'maa', 'ccu');
UPDATE irl.cities SET radius_km = 45 WHERE slug = 'bom';   -- includes Navi Mumbai and Thane
UPDATE irl.cities SET radius_km = 60 WHERE slug = 'del';   -- Delhi NCR: includes Gurugram, Noida, Ghaziabad, Faridabad

INSERT INTO irl.cities (slug, name, name_local, country_code, timezone, currency, locale, center, radius_km, status, sort_order) VALUES
 ('amd', 'Ahmedabad', 'અમદાવાદ', 'IN', 'Asia/Kolkata', 'INR', 'en', ST_SetSRID(ST_MakePoint(72.5714, 23.0225), 4326)::geography, 35, 'live', 8);
