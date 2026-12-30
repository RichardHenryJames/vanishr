# Store screenshots

Five framed screenshots and the feature graphic, composed by `scripts/store-screenshots.cjs`. Every app screen is a real capture
from the live server, signed in with the review account (keep its name off screen). The people on screenshot 1 and the feature
graphic are AI-generated (`store/play/art/`).

```powershell
# emulator: adb shell wm size 1080x2160 ; adb shell wm density 420 ; demo mode with the mobile network icon hidden
node scripts\store-screenshots.cjs <captures-dir>   # -> store/play/phone/en/ and store/play/feature-graphic.jpg
```

| # | Headline | Capture (`<captures-dir>`) | Screen |
|---|---|---|---|
| 1 | Your city is better together | `hero.png` | A place with a striking photo (only its top shows) |
| 2 | Find places worth going | `discover.png` | Search results full of photos, such as "park" |
| 3 | Just say I'm going | `going.png` | A place page with "I'm going" |
| 4 | From sunrise to city nights | `night.png` | A second place page |
| 5 | Make real plans | `plans.png` | The Create menu, opened from Explore |

Keep ads, test popups and notification icons out of captures. Play lists device frames among things to avoid; if the listing is
not featured, drop the frame in the script. English only for now.
