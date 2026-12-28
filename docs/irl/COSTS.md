# IRL Around: infrastructure cost estimate

Date: 2026-12-28 (supersedes the 2026-12-27 draft, which assumed Cloudflare Workers and R2). Currency: USD per month unless stated (85 INR per USD).
**Verified prices:** Azure VM prices come from the public Azure Retail Prices API (Central India, Linux, pay-as-you-go), read on 2026-12-27. Azure Container Apps,
Static Web Apps, App Service, Vercel and Expo prices come from the vendors' pages as found on 2026-12-27/28. **The owner's actual bill** (the Visual Studio subscription, INR 5,729
for 14 Nov to 13 Dec) is analysed in [AZURE.md](AZURE.md); that file is the one to read for "what does IRL add to my Azure bill today": **INR 0 to about 100 a month**.
Nothing has been purchased. Treat every figure as plus or minus 40 percent: usage assumptions are guesses until real traffic exists.

## Assumptions (change them here, the rest follows)

| Item | Assumption |
|---|---|
| Active users | DAU = 10% of registered, MAU = 30% (an optimistic engagement ratio, so costs are not understated) |
| Behaviour per DAU | 2 sessions a day, 25 API calls per session = 50 calls a day; 30% of sessions on the web |
| API response size | 15 KB average (JSON, gzip) |
| Images | 30 images per session at about 65 KB (480 px and 960 px JPEG variants), about 120 MB a month per DAU, cached by a free CDN proxy at roughly 90% once traffic justifies it |
| Image storage | 3 variants of about 260 KB per uploaded image; 1 uploaded image per 10 registered users per month at first |
| Analytics | 40 events per DAU per day, about 150 bytes each with index, raw retention 60 days, daily roll-ups kept |
| Push | FCM and Expo push, free |
| Email | One-time sign-in codes only, about 2 per registered user per month, half of users choosing email over Google/Apple |
| Mobile updates | OTA through EAS Update; updated MAU = 30% of registered |

## Derived load

| Registered users | DAU | API calls per month | Image egress per month | JSON egress from origin | Postgres size | Image storage |
|---|---|---|---|---|---|---|
| 1,000 | 100 | 0.15 M | 12 GB | 2 GB | under 1 GB | 2 GB |
| 10,000 | 1,000 | 1.5 M | 120 GB | 22 GB | about 3 GB | 15 GB |
| 100,000 | 10,000 | 15 M | 1.2 TB | 135 GB | about 25 GB | 120 GB |
| 1,000,000 | 100,000 | 150 M | 12 TB | 900 GB | about 200 GB | 1.2 TB |

Peak load is about 10 times the average: about 6 requests per second at 10,000 registered users, 35 at 100,000, 230 at 1 million.

## Monthly estimate by scale (USD)

| Component | 1,000 | 10,000 | 100,000 | 1,000,000 |
|---|---|---|---|---|
| API and database compute | **0** (existing Vanishr VM, already paid) | `Standard_B2ps_v2`, 2 vCPU 4 GiB: 32.70 | 2 app VMs `B2ps_v2` 65.40 + database VM `D4ps_v6` 67.45 | 4 app nodes `D4ps_v6` 270 + primary and replica database ~270 |
| Disks, public IP, backups | 0 (existing) | 6 | 25 | 80 |
| Web app (Container Apps, scale to zero) | 0 (free grant) | 0 (free grant) | 25 | 120 |
| Images: storage and delivery | 0 (VM disk) | 0 (VM disk, free CDN proxy) | 4 (Blob 120 GB) | 35 |
| API egress (Azure: first 100 GB free, then 0.12 per GB) | 0 | 0 | 5 | 96 |
| Email sign-in codes (Brevo free is 300 a day) | 0 | 9 | 25 | 150 |
| Mobile OTA (EAS Update) | 0 (while the Expo account stays under 1,000 MAU, shared with RefOpen) | 19 (Starter) | 199 (Production) or self-host: 0 | self-host (0) |
| Monitoring | 0 | 0 | 10 | 50 |
| Domain | 1 | 1 | 1 | 1 |
| **Approximate total** | **about 1 (INR 100)** | **about 68 (INR 5,800)** | **about 427, or 228 with a self-hosted update server (INR 36,000 / 19,400)** | **about 1,070 (INR 91,000)** |

What this means for the owner's subscription: today's bill is about INR 5,700 and the monthly credit is about INR 12,750. **IRL fits at the 1,000-user stage; at 10,000 registered users the combined bill is about INR 11,500, close to the credit cap, so the production resources must move to a pay-as-you-go subscription before that point** (the credit is also dev/test only; see AZURE.md section 3).

Managed database alternative: Neon Launch is usage based (USD 0.106 per compute-hour, 0.35 per GB-month); a 0.5 CU database running all month is about 40, more than the self-hosted VM, and only worth it when backups, failover or operations time become the constraint.

## Free-tier facts that matter

* Azure Container Apps consumption: the first 180,000 vCPU-seconds, 360,000 GiB-seconds and 2 million requests a month per subscription are free; scale to zero. Create the environment with logs destination `none`, otherwise a Log Analytics workspace is created and billed.
* Azure outbound data: first 100 GB a month free (subscription wide), then USD 0.12 per GB.
* Brevo: 300 emails a day free. Resend free is only 100 a day.
* FCM: free. Expo push service: free. OpenFreeMap: no key, no limits, commercial use allowed (attribution required).
* EAS Update (OTA): free plan 1,000 monthly active updated users per Expo account (shared with RefOpen); Starter USD 19 (3,000), Production USD 199 (50,000). Local Gradle builds cost nothing.
* Azure Static Web Apps Free (100 GB bandwidth) and App Service Free F1 (60 CPU minutes a day, no custom-domain TLS, no SLA) exist but were rejected for the web app: hybrid Next.js on SWA is a preview feature with a 250 MB limit, and F1 throttles SSR.

## Unexpected-cost checklist

0. **EAS Update free allowance is shared with RefOpen** (1,000 MAU). Plan the self-hosted update server (ARCHITECTURE.md 3a) before the combined audience nears it; the update URL is baked into the binary, so switching needs one store release.
1. **Vercel Hobby is not allowed:** its fair-use policy restricts it to personal non-commercial use and lists ads as commercial; the Android app already shows AdMob ads. Not used.
2. **Container Apps logs destination must be `none`** (see above); the default adds a Log Analytics bill like RefOpen's INR 705 a month.
3. **Per-operation storage charges:** RefOpen's two storage accounts cost INR 1,576 a month almost entirely in read and write operations. IRL therefore keeps images on the VM disk and does one backup upload a day. Never poll a storage account.
4. **Azure outbound data** beyond 100 GB a month costs USD 0.12 per GB: put a free CDN proxy (Cloudflare, DNS only) in front of `/v1/media/*` (immutable, cacheable for a year) before image traffic grows past about 5,000 DAU.
5. **Raw analytics rows** are the largest table: keep the 60-day retention or the database triples.
6. **The VM has 950 MB and no swap.** At about 1,000 DAU it will need the B2ps_v2 resize (+USD 28.6 a month). The Azure budget alert is not a cap; the subscription spending limit is, and it would take RefOpen production down with it.
7. Apple Developer Program USD 99 a year (iOS, owner's account), Google Play USD 25 once (already paid), a domain about USD 14 a year.
8. Phone OTP is not offered: SMS in India needs DLT registration and costs per message.
9. A staging environment would double the 1,000-user column.

## Sources checked on 2026-12-27/28

Azure Retail Prices API (prices.azure.com), Azure Container Apps pricing and billing pages (learn.microsoft.com), Azure Static Web Apps quotas and Next.js hybrid support (learn.microsoft.com), Azure App Service free tier,
Visual Studio subscriber credit terms (azure.microsoft.com member offers; learn.microsoft.com Visual Studio FAQ), Cloudflare R2 and Workers pricing (considered, not used), Vercel fair use guidelines, Neon plans, Brevo and Resend free tiers, Expo EAS pricing, OpenFreeMap (openfreemap.org), OpenStreetMap tile usage policy (operations.osmfoundation.org/policies/tiles).
