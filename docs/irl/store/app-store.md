# App Store listing: IRL Around (iOS)

iOS needs a Mac or EAS cloud build, and an Apple Developer Program membership (USD 99 a year). Nothing is submitted; this is the content to use.

**Name** (30): `IRL Around: Events & Plans`
**Subtitle** (30): `Events, places and who's going`
**Primary category:** Social Networking. **Secondary:** Lifestyle.
**Keywords** (100): `events,nearby,bengaluru,mumbai,delhi,things to do,weekend,friends,cafes,concerts,comedy,plans`
**Promotional text** (170): `See what's on this weekend, pick a cafe or a gig, tap "I'm going" and find out which friends will be there. Eight Indian cities and counting.`

**Description** (4000): use the Google Play full description (docs/irl/store/google-play.md), without the Play-specific wording.

**Support URL:** `<web>/support`. **Marketing URL:** `<web>`. **Privacy Policy URL:** `<web>/privacy`.
**Copyright:** `2027 AiEdu Services`.

## Age rating
Answer the questionnaire for user generated content, messaging and social features; set the rating to **18+** (the product is adults only). Enable in-app controls for reporting and blocking (present).

## App privacy ("nutrition label", draft)
* **Data linked to you:** contact info (email), user content (photos, messages, other), identifiers (user ID), location (precise, not stored), usage data, search history.
* **Data used to track you:** identifiers and usage data only if personalised AdMob ads are enabled. If so, add the App Tracking Transparency prompt and `NSUserTrackingUsageDescription` before release (the mobile app's iOS config must be checked).
* **Data not collected:** health, financial, contacts, browsing history, sensitive info.

## Permission strings (set in `app.config.ts`)
* Location when in use: "IRL uses your location only when you ask for places and events near you."
* Photo library: "Choose a photo for your profile, event or community."
* Notifications: asked after a meaningful action.
* Tracking (if used): "Allow tracking to show ads that are more relevant to you."

## Review notes
Provide the review sign-in email and code (see the Play document). Explain: browsing needs no account; "I'm going" is followers-only by default; reporting and blocking are on every profile, message and post; content moderation is in place; account deletion is in Settings.

## TestFlight
Build with `eas build --platform ios --profile production` (needs the owner's Apple account and certificates), then upload with `eas submit`. Start with internal testers.

## Screenshots
6.9-inch (1320x2868) and 6.5-inch iPhone sets; iPad sets only if iPad support is declared (currently phones only). See [screenshots.md](screenshots.md).
