-- Where visitors came from (IRL V1701): optional campaign fields and the referrer's host on analytics events. A host only, never a
-- full URL, and nothing that identifies a person (the server still never looks at IP addresses or Referer headers).

ALTER TABLE irl.analytics_events
    ADD COLUMN utm_source    text CHECK (char_length(utm_source) <= 64),
    ADD COLUMN utm_medium    text CHECK (char_length(utm_medium) <= 64),
    ADD COLUMN utm_campaign  text CHECK (char_length(utm_campaign) <= 64),
    ADD COLUMN referrer_host text CHECK (char_length(referrer_host) <= 100);
