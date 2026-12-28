# IRL Around: infrastructure cost estimate

Date of estimate: 2026-12-27. Currency: USD per month unless stated (1 USD is about 85 INR; the owner's existing planning budget is INR 1,200 per month).
**Verified prices:** Azure VM prices were read from the public Azure Retail Prices API (Central India, Linux, pay-as-you-go) on 2026-12-27.
**Other prices** come from the vendors' pricing pages as found on 2026-12-27 (links at the end); they change, re-check before committing. Nothing here has been purchased.
Treat every figure as plus or minus 40 percent: the usage assumptions below are guesses until real traffic exists.

## Assumptions (stated so they can be changed)

| Item | Assumption |
|---|---|
| Active users | DAU = 10% of registered, MAU = 30% (an optimistic engagement ratio, so costs are not understated) |
| Behaviour per DAU | 2 sessions a day, 25 API calls per session = 50 calls a day |
| API response size | 15 KB average (JSON, gzip) |
| Images | 30 images per session at about 65 KB (480 px and 960 px JPEG variants), so about 120 MB a month per DAU, served by R2 behind a CDN |
| Image storage | 3 variants of about 260 KB per uploaded image; 1 uploaded image per 10 registered users per month at first (organizers, covers, avatars) |
| Analytics | 40 events per DAU per day, about 150 bytes each with index, raw retention 60 days, daily roll-ups kept |
| Push | FCM, free. Reminders and social notifications are small |
| Email | One-time sign-in codes only: about 2 per registered user per month |
| Origin cache | Public anonymous GETs cached by the CDN: 0% at 1k and 10k, 40% at 100k, 60% at 1M |

## Derived load

| Registered users | DAU | API calls per month | Image egress per month | JSON egress from origin | Postgres size | R2 storage |
|---|---|---|---|---|---|---|
| 1,000 | 100 | 0.15 M | 12 GB | 2 GB | under 1 GB | 2 GB |
| 10,000 | 1,000 | 1.5 M | 120 GB | 22 GB | about 3 GB | 15 GB |
| 100,000 | 10,000 | 15 M (9 M after cache) | 1.2 TB | 135 GB | about 25 GB | 120 GB |
| 1,000,000 | 100,000 | 150 M (60 M after cache) | 12 TB | 900 GB | about 200 GB | 1.2 TB |

Peak load is about 10 times the average. At 100,000 registered users the average is about 3.5 requests per second, at 1 million about 23; a single modest server handles the first, the second needs several nodes and a database replica.

## Monthly estimate by scale

| Component | 1,000 | 10,000 | 100,000 | 1,000,000 |
|---|---|---|---|---|
| API and database compute | Existing VM `Standard_B2pts_v2` (USD 4.09 compute) | `Standard_B2ps_v2`, 2 vCPU 4 GiB (USD 32.70) | App VM `Standard_B2ps_v2` x2 (65.40) plus database VM `Standard_D4ps_v6`, 16 GiB (67.45) | 4 app nodes `D4ps_v6` (270) plus primary and replica database `D8ps_v6` class (about 270) |
| Disks, IP, backups to R2 | 7 (the repo's current baseline is INR 901 in total, about USD 10.60 with compute) | 10 | 30 | 90 |
| Web hosting (Next.js SSR) | Cloudflare Workers Free (0) until the daily cap, plan for 5 | Workers Paid 5 | Workers Paid 5 to 8 | Workers Paid about 30 (60 M requests) |
| Object storage and image delivery (R2, free egress) | 0 (under 10 GB) | 0.1 | 2 plus operations 3 | 18 plus operations 40 |
| API egress (Azure, first 100 GB free, then 0.12 per GB) | 0 | 0 | 5 | 96 |
| Email sign-in codes (Brevo free is 300 a day) | 0 | 9 (Starter) | 25 | 150 (prefer Google and Apple sign-in) |
| Maps (OpenFreeMap, MapLibre) | 0 (donation encouraged) | 0 | 0 | 0 to self-host tiles |
| Push (FCM), Google sign-in, Apple sign-in | 0 | 0 | 0 | 0 |
| Monitoring, logs | 0 | 0 | 10 | 50 |
| Domain | 1 | 1 | 1 | 1 |
| **Approximate total** | **about 17 (INR 1,450)** | **about 58 (INR 4,900)** | **about 205 (INR 17,400)** | **about 1,000 (INR 85,000)** |

Managed database alternative at 10,000 users: Neon Launch is usage based (USD 0.106 per compute-hour, 0.35 per GB-month); a 0.5 CU database running all month is about 40, more than the self-hosted VM and not needed until backup, failover or operations time becomes the constraint. At 100,000 and above it is worth pricing again against the self-managed pair.

## What the owner's current plan already covers

* The 1,000-user column needs no change to the existing Azure VM except swapping the Postgres image for the PostGIS image (see docs/irl/DEPLOYMENT.md). The only new recurring cost is web hosting.
* Free tiers that matter: Cloudflare R2 (10 GB storage, 1 M writes, 10 M reads, free egress), Cloudflare Workers Free (100,000 requests a day, 10 ms CPU), Brevo (300 emails a day), FCM, OpenFreeMap (no keys, no limits, commercial use allowed), EAS (15 Android and 15 iOS cloud builds a month in the low-priority queue; local Android builds are free).

## Unexpected-cost checklist

0. **EAS Update (OTA for the mobile app) is free up to 1,000 monthly active updated users per Expo account, and the account is shared with RefOpen.** Beyond that: Starter USD 19 per month. Local Gradle builds (no EAS cloud builds) cost nothing. Plan the self-hosted update server (see ARCHITECTURE.md section 3a) before the combined audience nears 1,000.
1. **Vercel Hobby is not allowed**: its fair-use policy restricts it to personal non-commercial use and lists ads as commercial. The Android app already shows AdMob ads, so the product is commercial. Do not host IRL Around on Hobby; Vercel Pro is USD 20 per seat.
2. Workers Free stops serving at 100,000 requests a day (error 1027) and gives 10 ms CPU per request, which Next.js SSR can exceed: use the USD 5 paid plan from the first public launch.
3. Resend free allows only 100 emails a day, so a launch spike breaks sign-in; Brevo's 300 a day is safer.
4. Azure outbound data is free for the first 100 GB a month and USD 0.12 per GB after; keep images on R2 (free egress), never on the VM.
5. R2 write operations beyond 1 million a month cost USD 4.50 per million: batch analytics and never write a file per event.
6. Raw analytics rows are the largest table; keep the 60-day retention (or sample impressions) or database size triples.
7. Apple Developer Program USD 99 per year (required for iOS), Google Play one-time USD 25 (already paid), a domain about USD 10 to 15 per year.
8. Phone OTP is not offered: in India SMS needs DLT registration and costs per message.
9. A second environment (staging) doubles the 1,000-user column; the Azure budget alert is INR 1,200 and is not a hard cap.

## Sources checked on 2026-12-27

Cloudflare R2 pricing (developers.cloudflare.com/r2/pricing), Cloudflare Workers pricing (developers.cloudflare.com/workers/platform/pricing), Vercel fair use guidelines (vercel.com/docs/limits/fair-use-guidelines), Neon plans (neon.com/docs/introduction/plans), Brevo and Resend free tiers (vendor pricing pages, comparison summaries), Expo EAS pricing, OpenFreeMap (openfreemap.org), OpenStreetMap tile usage policy (operations.osmfoundation.org/policies/tiles), Azure Retail Prices API (prices.azure.com).
