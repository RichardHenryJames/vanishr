# Store screenshots

Captured from the **real app** on an Android emulator with sample data, **clearly showing the "Sample" label** where it applies.
Do not mock up screens and do not stage real people. Play rejects a screenshot whose long side is more than twice the short side,
so captures (1080x2160) are framed with a headline at **1080x1920**:

```powershell
# emulator: adb shell wm size 1080x2160 ; adb shell wm density 420 ; then screencap to <dir>\en1-home.png, hi1-home.png, ...
node scripts\store-screenshots.cjs <dir> --hindi-font <NotoSansDevanagari-800.woff2>   # -> store/play/phone/{en,hi}/
```

| # | Screen | Headline overlay (en / hi) | State |
|---|---|---|---|
| 1 | Home feed with the hero card | Your city, this weekend / आपका शहर, इस वीकेंड | done |
| 2 | An event page at "Who's going" | See who's going / देखें कौन जा रहा है | done |
| 3 | Map with pins and preview card | Everything around you / आसपास सब कुछ | needs a real phone: the emulator drops map labels |
| 4 | Squad Plan voting | Vote. Lock it in. / वोट करें, पक्का करें | done |
| 5 | Explore | Find what you fancy / जो मन करे, ढूँढें | done |
| 6 | Community page | Find your people / अपने जैसे लोग ढूँढें | done |
| 7 | Privacy choice for "I'm going" | You decide who sees you / कौन देखे, आप तय करें | capture from the next build (it says "Friends") |

Rules: the status bar is cropped off, brand colours from `tokens.ts`, Manrope (Noto Sans Devanagari for Hindi), and every claim in
a headline is true of the screen beneath it. Play needs at least 2 phone screenshots; 4 or more are recommended.
