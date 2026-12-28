# Store screenshots: shot list

Screenshots are captured from the **real app** (wave 3, after integration) on an Android emulator with the demo data **clearly showing the "Sample" label** where it applies.
Do not mock up screens and do not stage real people. Output goes to `store/play/phone/*.png` (1080x2400), `store/play/tablet/*.png`, `store/appstore/*.png`.

| # | Screen | Headline overlay (en / hi) |
|---|---|---|
| 1 | Home feed with the hero carousel | Your city, this weekend / आपका शहर, इस वीकेंड |
| 2 | A place or event page with the date strip and "I'm going" | See who's going / देखें कौन जा रहा है |
| 3 | Map with pins and preview card | Everything around you / आसपास सब कुछ |
| 4 | Squad Plan voting | Vote. Lock it in. / वोट करें, पक्का करें |
| 5 | Explore and search with filters | Find what you fancy / जो मन करे, ढूँढें |
| 6 | Community page | Find your people / अपने जैसे लोग ढूँढें |
| 7 | Privacy settings for "I'm going" | You decide who sees you / कौन देखे, आप तय करें |

Rules: status bar clean (demo mode), consistent device frame or none, text overlay uses Manrope (Noto Sans Devanagari for Hindi), brand colours from `tokens.ts`,
every claim in an overlay is true of the screen beneath it.
