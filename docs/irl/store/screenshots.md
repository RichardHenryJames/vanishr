# Store screenshots

Captured from the **real app** on an Android emulator against the live server, signed in with the review account (keep its
name off screen). Do not mock up screens, stage people or show sample data. Play rejects a screenshot whose long side is more
than twice the short side, so captures (1080x2160) are framed with a headline at **1080x1920**:

```powershell
# emulator: adb shell wm size 1080x2160 ; adb shell wm density 420 ; then screencap to <dir>\en1-home.png, hi1-home.png, ...
node scripts\store-screenshots.cjs <dir> --hindi-font <NotoSansDevanagari-800.woff2>   # -> store/play/phone/{en,hi}/
```

| # | Screen | Headline overlay (en / hi) | State (English; Hindi not captured) |
|---|---|---|---|
| 1 | Home feed with suggestions and places | Your city, this weekend / आपका शहर, इस वीकेंड | done |
| 2 | An event page with "I'm going" | See who's going / देखें कौन जा रहा है | done |
| 3 | Map with pins and preview card | Everything around you / आसपास सब कुछ | needs a real phone: the emulator drops map labels |
| 4 | Squad Plan voting | Vote. Lock it in. / वोट करें, पक्का करें | needs a real plan from real people |
| 5 | Explore | Find what you fancy / जो मन करे, ढूँढें | done |
| 6 | Community page | Find your people / अपने जैसे लोग ढूँढें | needs a real community |
| 7 | Privacy choice for "I'm going" | You decide who sees you / कौन देखे, आप तय करें | done |

Rules: the status bar is cropped off, brand colours from `tokens.ts`, Manrope (Noto Sans Devanagari for Hindi), and every claim in
a headline is true of the screen beneath it. Play needs at least 2 phone screenshots; 4 or more are recommended.
