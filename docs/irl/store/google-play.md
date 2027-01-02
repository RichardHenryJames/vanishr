# Google Play listing: IRL Around

Updates the existing listing (`app.vanishr.android`, developer AiEdu Services). **Submitted for review on 31 Dec 2026** with production release 100 (1.0.0).
Character limits in brackets.

## Store listing

**App name** (30): `IRL Around: Events Near Me`

**Short description** (80): `Events near you, things to do and new people to meet. See who's going.`

**Full description** (4000):

```
Looking for things to do near you? Places to hang out this weekend? IRL Around shows what's around you, who's going and helps you make plans with friends.

IRL Around helps you work out what to do this weekend and who to do it with. Live now in Bengaluru, Mumbai, Delhi NCR, Hyderabad, Pune, Chennai, Kolkata and Ahmedabad, with more cities coming.

DISCOVER
• Cafes, restaurants, bars, parks, museums, markets, events and more, on a feed and a map
• Search by what you fancy, filter by today, this weekend, free, distance or category
• Browse without an account

SEE WHO'S GOING
• Tap "I'm going" for a place or event on a date
• See which of the people you follow will be there too
• Your plans are visible to your friends only (people you follow back) unless you choose otherwise

MAKE IT HAPPEN
• Squad Plans: put up a few options, invite friends with a link, vote and lock one in
• Join communities that share your interests
• Follow people, save events and get reminders

YOUR CONTROL
• Choose who sees your profile, activity and plans
• Block and report anyone, anytime
• Download your data or delete your account in the app
• Your live location is never shown to other people

English and हिन्दी. Light and dark themes.

IRL Around is for adults 18 and over. Events are published by organisers and permitted sources; place information includes data from OpenStreetMap contributors. Check details with the venue before you go.
```

**Category:** Social (secondary thought: Events). **Tags:** Social, Events, Lifestyle.
**Contact email:** richardhenryjames64@gmail.com. **Website:** the web app URL. **Privacy policy:** `<web>/privacy`. **Account deletion URL:** `<web>/delete-account`.

## Graphics

* App icon 512x512: `brand/dist/app/play-store-icon-512.png`. Feature graphic 1024x500: `store/play/feature-graphic.jpg`.
* Phone screenshots: the five in `store/play/phone/en/`, in order. 7" tablet, 10" tablet and Chromebook: `store/play/tablet-7/`,
  `store/play/tablet-10/`, `store/play/chromebook/`, in order. See [screenshots.md](screenshots.md).

## Policy forms

### Target audience and content
* Target age: **18 and over only**. Not directed at children. Contains ads: **yes** (AdMob).
* Content rating (IARC): social networking with user interaction and user generated content; users can communicate and share location-related plans (opt-in); no violence, gambling or sexual content by design; moderation and reporting exist.
* **Child safety standards:** published at `<web>/child-safety`; in-app reporting; point of contact as above.
* News: no. Health: no. Financial features: no. Government: no.

### Data safety (draft answers)

Data is **encrypted in transit**. Users can **request deletion** (in app and web). Data is processed for app functionality, analytics and advertising.

| Data type | Collected | Shared | Optional | Purpose |
|---|---|---|---|---|
| Name | yes | no | required | account, functionality |
| Email address | yes | no | required | account management |
| User IDs | yes | no | required | account management |
| Photos (uploaded) | yes | no | optional | functionality |
| Approximate and precise location | yes (processed ephemerally: used for the request, not stored) | Google for ads may derive approximate location | optional | functionality |
| Messages (in-app) | yes | no | optional | functionality |
| Other user-generated content, search history | yes | no | optional | functionality |
| App interactions | yes | Google (ads) | optional (analytics toggle) | analytics, advertising |
| Device or other IDs (push token, advertising ID) | yes | Google (ads) | optional | notifications, advertising |

Check the AdMob data disclosure page for the SDK version that ships and match this table before submitting.

### Permissions declarations
* Location (coarse and fine), foreground only, requested when the user taps "Near me" or opens nearby results.
* Notifications (Android 13+), asked after first meaningful action.
* Photos via the system picker (no media permission).
* Advertising ID (`com.google.android.gms.permission.AD_ID`) for AdMob.
* No contacts, camera, microphone, SMS or background location.

### App access (instructions for reviewers)
Most content is visible without signing in. For signed-in features, provide the review sign-in email and 6-digit code configured with `IRL_REVIEW_EMAIL` / `IRL_REVIEW_CODE`
(entered only in Play Console, never in this repository). Steps: open app, Profile, Sign in, enter the email, enter the code. Unset both after approval.

## Release
* Track order: internal testing, closed testing if required by the account, then production with staged rollout (start 10%).
* Upload the AAB built by `apps/mobile/scripts/build-aab-local.cjs` (verified by `verify-aab.ps1`), signed with the existing upload key.
* Release notes (500), en-US: `Discover events and places in your city, see who's going and plan together.`
* hi-IN: `अपने शहर के इवेंट और घूमने की जगहें देखें, जानें कौन-कौन जा रहा है और साथ में प्लान बनाएँ।`

Release notes for 1.0.1 (101), en-US:

```
A fresh Home and Explore:
• Picture-first places and events
• A new mix every time you open or pull to refresh
• Only the filters your city has something for
• Photos that load faster and use less data
```

hi-IN:

```
होम और एक्सप्लोर अब नए रूप में:
• बड़ी तस्वीरों के साथ जगहें और इवेंट
• ऐप खोलने या रीफ़्रेश करने पर हर बार नया मिक्स
• सिर्फ़ वही फ़िल्टर, जिनमें आपके शहर में कुछ है
• कम डेटा में तेज़ी से खुलती तस्वीरें
```

## Owner actions before publishing
Set the review credentials, publish the legal pages, add the Grievance Officer name, review the declarations, complete the Play forms, and confirm the web URL.
