# IRL Around on the owner's Azure subscription

Analysis date: 2026-12-28. Source: Azure usage-details API (8,093 billing records, 14 Sep to 27 Dec 2026) and a read-only look at the Vanishr VM.
Currency is INR as billed. Nothing in this document has been deployed; every step marked **needs approval** changes Azure and waits for the owner.

## 1. What the subscription costs today

Subscription: Visual Studio Enterprise, offer `MSDN_2014-09-01`, **spending limit ON**. The monthly credit is USD 150 (about INR 12,750 at 85 INR per USD).
**When the credit runs out Azure disables the services in the subscription until the next period, and RefOpen production runs in the same subscription.**
That is the real constraint: IRL must be nearly free and must never be able to push the total towards the cap.

| Billing period (14th to 13th) | Total | Share of the credit |
|---|---|---|
| 14 Sep to 13 Oct (partial) | 2,611 | |
| 14 Oct to 13 Nov | 6,456 | 51% |
| 14 Nov to 13 Dec | **5,729** | **45%** |
| 14 Dec to 27 Dec (14 days) | 2,574, a run rate of about 5,700 a month | 45% |

**Headroom is about INR 7,000 a month (55%).** A budget alert `vanishr-monthly` (INR 1,200) exists on the Vanishr group; the subscription has no alert at 60 or 80% of the credit (recommended below).

### The pattern

Daily cost is flat: Monday to Thursday INR 192 to 200, Friday to Sunday 177 to 184, no spikes. The bill is **fixed-resource cost, not traffic**, so it will not grow with IRL users and it will not shrink unless a resource is changed.

By resource group (14 Nov to 13 Dec): RefOpen production 3,104 (54%), RefOpen dev 1,137 (20%), **Vanishr 783 (14%)**, RefOpen monitoring workspaces 625 (11%), default groups 80.
By service: SQL Database 1,825 (32%), storage 1,576 (28%), Log Analytics 705 (12%), Functions 406, virtual machine 335, email 333, public IP 297, managed disk 149, other 104.

The Vanishr group is the VM (B2pts v2, INR 335), a **static public IPv4 (INR 297, nearly as much as the VM)**, a 32 GB standard HDD (INR 149) and a trickle of bandwidth. It is already paid for: IRL reuses it.

## 2. Where IRL goes (all choices cost INR 0 to about 300 a month)

| Piece | Where | Incremental monthly cost | Why |
|---|---|---|---|
| API (`irl-api` inside the relay) and Postgres + PostGIS | The existing Vanishr VM, same containers | **0** | Compute, IP and disk are already paid; the new module is code in the existing JVM |
| Images (3 JPEG sizes per upload) | The VM's disk under `irl-media/` (25 GB free) | **0** | No storage account (RefOpen's storage accounts cost INR 1,576 a month mostly in per-operation charges, see below). Serve through a free CDN proxy once traffic justifies it |
| Web app (Next.js) | **Azure Container Apps, consumption plan, scale to zero**, public GitHub Container Registry image | **0 within the free grant** (180,000 vCPU-s, 360,000 GiB-s, 2 M requests a month per subscription); at most about 250 if kept always warm | No registry bill, no App Service plan |
| Mobile updates (OTA) | EAS Update on the existing Expo account | **0 up to 1,000 monthly updated users shared with RefOpen**, then USD 19 | See ARCHITECTURE.md 3a |
| Maps | MapLibre + OpenFreeMap | 0 | No key, no limit, commercial use allowed |
| Push | FCM (existing Firebase project) and Expo push | 0 | |
| Email codes | Azure Communication Services email, Azure-managed domain | about 0 (a fraction of a paisa per email) | No new account to manage. Managed domains allow about 10 emails an hour, fine while Google sign-in is the main way in; switch to Brevo (300 a day free) if email sign-ups grow |
| Backups | Nightly `pg_dump` on the VM disk, last seven kept (`start-host.sh`) | 0 | Managed disks are already triple-replicated; this covers mistakes and bad migrations |
| Monitoring | Free Azure metrics and budget alerts. **No Log Analytics, no Application Insights** | 0 | Log Analytics is the third biggest line in the bill (INR 705) |

**Hard rules for anything created for IRL** (they are the reason the estimate holds):
1. The Container Apps environment is created with `--logs-destination none`. The default creates a Log Analytics workspace and bills ingestion.
2. Container app `minReplicas 0`, `maxReplicas 2`, 0.25 vCPU / 0.5 GiB. Image from GHCR (public).
3. No new storage account, SQL database, Application Insights, Front Door, NAT gateway, Bastion or load balancer.
4. Budget alerts on the subscription at INR 8,000, 10,000 and 11,500 (63%, 78%, 90% of the credit) to catch anything unplanned.
5. Everything lives in two resource groups: `vanishr-dev-rg` (existing) and a new `irl-web-rg` (only the Container Apps environment and the web app).

## 3. Risks to decide on

| Risk | Detail | Options |
|---|---|---|
| **Memory on the VM** | The VM has 950 MB and no swap; before IRL `free` shows 311 MB available (relay 254 of 384 MB, Postgres 28 of 128). Measured on the real compose stack, fresh first start with all 8 cities and browsing load: relay about 315 MB of live memory, Postgres 115 to 126 MB. Postgres was OOM-killed at 128 MB, so `compose.irl.yml` caps it at 192 MB. This leaves roughly 150 MB free on the VM: it fits, with little headroom | After the switch, check `free -m` and `check-host.sh`. If it gets tight: move IRL's database to an external free Postgres (Neon, Mumbai), or resize to B2ps_v2 4 GiB (about +INR 2,400 a month, **needs approval**) |
| **Visual Studio credits are dev/test only** | Microsoft's terms say the credit is for individual dev/test use, has no SLA, and that Microsoft may suspend an instance it judges to be production | RefOpen production already runs under it; IRL would inherit the same risk. For a public launch consider a pay-as-you-go subscription for the production groups (the same resources would cost roughly what they cost today, about INR 5,700 plus IRL) |
| **Replacing the Postgres image** on the live VM | The PostGIS image is Debian based; the data volume was written by the Alpine image (different libc), so it needs dump and restore, and the relay (legacy Play users' chat) restarts | A scripted, tested migration with a backup first. **Needs approval**; I will not run it unprompted |
| **Domain** | Deep links (Android App Links, iOS associated domains) are baked into the app binary. The domain must be chosen before the first store build | Use the owner's domain, or buy one (a `.app` domain costs about INR 1,200 a year); the free `*.azurecontainerapps.io` name works technically but cannot be changed later without a store release |

## 4. Savings the owner can make elsewhere in the subscription (not touched; they are in RefOpen's groups)

These are findings to verify before acting, ordered by value. They matter because a lower RefOpen bill is more headroom for IRL.

1. **Storage operations, INR 1,576 a month** (`refopenstorageci` 902, `refopenstoragedevci` 674). Almost all of it is hot-tier read and "other" operations plus Azure Files writes, not capacity. This pattern is typical of an Azure Functions host polling its storage account (timer lock leases, queue polling, a content file share). Check **Metrics > Transactions by API name** on both accounts and the polling settings in `host.json`. Hypothesis, not verified.
2. **SQL Database, INR 1,825 a month** (production S0 1,366, dev Basic 458). Azure SQL offers a free serverless database allowance per subscription (about 100,000 vCore-seconds and 32 GB a month per database). If the databases are small, moving the dev database (and maybe production) onto it removes most of this line, at the price of a cold start after auto-pause. Check availability and the current limits before any move.
3. **Log Analytics, INR 705 a month** (RefOpen monitoring). Application Insights sampling and a daily ingestion cap reduce it with no change in behaviour that users see.

Together these could free roughly INR 2,000 to 3,000 a month.

## 5. Deployment plan (prepared, not executed)

1. **No Azure change:** finish and test everything locally, build the images and jars, write the scripts.
2. **Needs approval:** the PostGIS migration on the VM (backup, dump, swap image, restore, verify, rollback path), with the relay `irl` profile and the new variables; run during a quiet hour.
3. **Needs approval:** create `irl-web-rg`, the Container Apps environment (no logs) and the web app from the GHCR image; add budget alerts.
4. **Needs the owner's accounts:** domain and DNS, Brevo key, Apple Developer Program for iOS, the Play Console upload (store listing review), the first store build signed with the existing upload key.

Scripts and runbooks: `docs/irl/DEPLOYMENT.md` (written at the end of the build).
