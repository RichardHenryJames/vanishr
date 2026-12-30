# Store screenshots

Five framed screenshots and the feature graphic, composed by `scripts/store-screenshots.cjs`. Every app screen is a real capture
from the live server, signed in with the review account (keep its name off screen). The people on screenshot 1 and the feature
graphic are AI-generated (`store/play/art/`).

```powershell
# emulator: adb shell wm size 1080x2160 ; adb shell wm density 420 ; demo mode with the mobile network icon hidden
node scripts\store-screenshots.cjs <captures-dir>   # -> store/play/phone/en/ and store/play/feature-graphic.jpg
```

| # | Headline (search intent) | Capture (`<captures-dir>`) | Screen |
|---|---|---|---|
| 1 | Things to do near you | `hero.png` | A place with a striking photo (only its top shows) |
| 2 | Find places to hang out | `discover.png` | Search results full of photos, such as "park" |
| 3 | Weekend plans, sorted | `going.png` | A place page with "I'm going" |
| 4 | Go out together | `night.png` | A second place page |
| 5 | Plan with your squad | `plans.png` | The Create menu, opened from Explore |

Headlines follow what people search for ("things to do near me", "places to hang out", "weekend plans"). Tablet (7", 10") and
Chromebook screenshots are plain captures without headlines, as Play asks, in `store/play/tablet-7/`, `tablet-10/` and
`chromebook/`. Keep ads, test popups and notification icons out of captures. Play lists device frames among things to avoid; if
the listing is not featured, drop the frame in the script. English only for now.
