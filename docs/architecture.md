# LandHorizon architecture

What we agreed and why. If you change a decision, change it here in the same commit.

LandHorizon takes a land plot drawn on a map and reports what satellites measured there: flood history (Sentinel-1), ground motion (EGMS) and terrain height above the nearest river (HAND). Where nothing was measured, it says **unknown**, never "low risk".

## Data flow

```
Ingest → Process → Store (COGs) → Serve (FastAPI + TiTiler) → Web (React + MapLibre)
                                      ↓
                             evidence JSON → score → PDF report
```

The pipeline turns raw data into COGs **once, ahead of time**, for one pilot region, Galați (locked on 25 Nov 2026). The app only reads those COGs for the plot a user draws. Nothing heavy runs while a user waits, and nothing per request is stored.

| Layer | Source | Raw data | Processed | Result |
|---|---|---|---|---|
| Flood (Sentinel-1; 2015 – 13 Apr 2025) | Copernicus GFM (CEMS Global Flood Monitoring), per-pass flood + exclusion layers from the EODC STAC catalogue, no account | Not downloaded: only the AOI window of each pass is read over HTTP | Locally, counted per pixel (`pipeline/flood_gfm.py`) | `flood_gfm.tif` |
| Ground motion (EGMS Ortho) | EGMS Explorer, login, manual download | `data/raw/` | Locally, from the CSVs (csv + numpy + rasterio), rasterized once (`pipeline/ground.py`) | `ground.tif` |
| Land cover (ESA WorldCover 2021 v200, CC BY 4.0) | Public COG on AWS (one 3°x3° tile, N45E027), no account | Not downloaded: only the AOI window is read over HTTP | Locally, warped onto the flood grid, nearest neighbour (`pipeline/worldcover.py`) | `worldcover.tif` |
| Terrain (HAND) | ASF tiles (Copernicus 30 m DEM), public COGs | Not downloaded: only the AOI window is read over HTTP | Locally, rasterio merge + clip (`pipeline/hand.py`) | `hand.tif` |
| Slope (10 Dec 2026, for the solar track) | Copernicus DEM GLO-30, public COGs on AWS, no account | Not downloaded: only the AOI window is read over HTTP | Locally, warped to 30 m UTM 35N, two bands: the rise to the east and to the north in % (`pipeline/slope.py`) | `slope.tif` |
| Location (towns, roads, railways, stations, high-voltage lines, food shops; 5 Dec 2026) | OpenStreetMap, ODbL, one Overpass query over the AOI + 50 km, no account | `data/raw/osm_location.json` (downloaded once; `--download` repeats it) | Locally, from the raw file, features in EPSG:3035 (`pipeline/location.py`, stdlib + rasterio) | `location.json` (GeoJSON, not a COG) |
| Validation | Copernicus EMS outlines (EMSR758, EMSR293), PAZ | `data/raw/reference/` | Compared with the flood output (`pipeline/gfm_score.py`) | Precision and recall |

Flood is the core of the project. With GFM it is no longer the heavy layer: the flood detection itself is done by Copernicus. Flood and terrain come first. Ground motion is shown where it exists, because plots of 1 ha or less get only 0–1 EGMS cells.

## Flood method
**Copernicus Global Flood Monitoring (GFM): proposed on 10 Nov 2026, accepted by the lead on 11 Nov 2026 as the flood source for now.** It fails the spring false-alarm test (see *Verification*), so how floods are detected and reported is still under review (see *Open decisions*).
- **What GFM is:** a Copernicus Emergency Management service that maps floods on every Sentinel-1 pass worldwide since 2015, with an ensemble of three published algorithms (DLR, LIST, TU Wien). For each pass it also publishes an **exclusion mask** (where Sentinel-1 can't see floods: high ground, cities, dense forest, radar shadow) and a **reference water mask** (permanent and seasonal water, never counted as flood).
- **What we do with it:** `pipeline/flood_gfm.py` reads the AOI part of every pass and writes `flood_gfm.tif` with, per pixel, the passes that saw flood (`n_flooded`), the passes that could see it at all (`n_passes`), and one band per pass that saw any flood (for the flood dates). Excluded pixels don't count as a pass, so they stay **unknown**. Pixels under a GFM **advisory flag** (GFM's own warning that the result is unreliable that pass: dry or tilled soil, frost, snow, wind on water) don't count either, as GFM's user manual advises. A scene with **no advisory layer at all** isn't seen either (decision 1a, below).
- **Known false alarm:** freshly tilled farmland can look like water to radar. GFM's manual lists it ("agricultural practices over cropland"). On 30 Apr–1 May 2024 GFM flagged ~15,000 ha of the polder north of Lake Brateș, and a Sentinel-2 image of 29 April shows bare fields, no water. The advisory flags remove part of it (30 Apr: 7.6 % → 4.6 % of the seen area; 1 May: 6.1 % → 5.8 %), so floodplain farmland can still show false spring flood dates. Removing them needs an optical cross-check (e.g. Sentinel-2), which isn't built.
  - **The 10-year file adds more of the same kind of dates** (F6, 27 Nov 2026): the three `floodplain-dry` test plots, dry in 2024, get 2–7 dates each in Jan–May 2020–2023, all 98–100 % cropland. Whether they are this false alarm or real spring floods isn't known, so on 4 Dec 2026 they were relabelled `measured_flood` (lead decision, audit fixes), F6 stays open until the Sentinel-2 decision, and the never-flooded control is now `never-flooded-1` (*Open decisions → False flood dates*; evidence in [flood-validation.md](flood-validation.md#the-dry-plots-now-fail-known-not-fixed-27-nov-2026)).
- **Permanent water is masked (4 Dec 2026, lead's decision; `PERMANENT_WATER = 80` in `api/main.py`):** the pipeline never removed GFM's reference water, so a lake counted as "seen, never flooded" (a 78 ha square on Lake Brateș gave `observed_fraction` 1.0, `flooded_fraction` 0.0, no dates). As a stop-gap the API drops the plot's pixels that ESA WorldCover 2021 maps as permanent water (class 80) from the seen pixels, while the denominator stays every pixel of the plot. A mostly-water plot therefore falls under `MIN_OBSERVED_FRACTION` and is `unknown`, never "no water". Only water GFM never saw flooded is dropped (a water pixel wet in any pass stays seen), so the mask can't turn a flagged plot into a clear one. **Cost:** a lakeshore plot over 50 % water now reads unknown/incomplete rather than flagged, unless its water pixels were seen flooded. `flood.water_fraction` reports the share. Wetland (class 90) stays measured. **GFM's own reference water replaces this at the next flood rebuild** (flood pair). **Limit:** WorldCover is a 2021 map, so a river that moved or a lake that dried or filled since can be misclassified.
- **Why:** it passed the same pre-registered September dry-date test as our own method, by a wide margin, and was confirmed on a second, independent event. It fails the spring window that was added later. Our own v0.2 was tuned on the very data it was tested on and only passed by a hair. It also needs no compute quota and no raw-data downloads. Numbers: [flood-validation.md](flood-validation.md#copernicus-gfm-10-nov-2026).
- **What we give up:** we can't tune it, it's 20 m instead of 10 m, and we depend on the EODC catalogue staying online (we download once and keep our own COG, so the app doesn't).
- **Fallback:** our own thresholding method below stays in the repo, run either in Earth Engine (`flood_earthengine.py`) or locally (`flood_local.py`).

### Own method (v0.2), kept as fallback
Thresholding, because it's explainable and a simple baseline has to be beaten before anything fancier:
- Sentinel-1 IW, VV and VH polarisation, worked **one relative orbit at a time** (each orbit sees the ground at a different angle).
- Baseline = median of a **dry** period, per orbit, outside the event window.
- Each pass is smoothed with a 30 m focal median first, against speckle.
- Flooded = VV below −18 dB **and** VV more than 4 dB below the baseline **and** VH below −24 dB **and** not permanent water (JRC occurrence > 80 %) **and** at most 10 m above the nearest drainage (MERIT Hydro HAND).
- Output per pixel: flooded passes and total passes.

v0.2 (10 Nov 2026) set these numbers with the **dry-date test**. That test runs on dates with no known flood, against a false-alarm threshold set beforehand. They pass by a thin margin and were tuned on one event, so a second event and a second dry window must confirm them before the 10-year batch ([flood-validation.md](flood-validation.md)). They live as constants next to `ALGORITHM_VERSION` in `pipeline/flood_earthengine.py`. Bump the version when they change, because it ends up in the export filename and in the evidence JSON.

## Why these choices
- **Batch, not on request:** fast, reproducible demo; the heavy part never runs while a user waits.
- **GFM:** see *Flood method*. Validated better than our own method on the September tests, free, and no heavy processing on our side.
- **Earth Engine:** has preprocessed Sentinel-1 and runs server-side. The free tier is 150 EECU-hours a month, so measure compute before the 10-year run. A commercial product would pay for compute, which is an open cost.
- **COG (Cloud Optimized GeoTIFF):** a GeoTIFF stored in tiles with built-in overviews and an index at the start, so a reader fetches only the bytes under one plot. That index, plus data that is read-only and precomputed, is why there's **no database**.
  - **`flood_gfm.tif` has no overviews** (26 Nov 2026, F3; approved by the lead in PR #23, 27 Nov, as no code of ours reads overviews). It's still a COG, tiled with the index first, and the values don't change.
    - **Why:** at the 10-year size (~1,200 bands, synthetic test), GDAL's overview step at the end of `flood_gfm.py` ran over 49 min on one core without finishing; without overviews the COG copy took 5.7 min ([flood-validation.md](flood-validation.md#flood-history-2015--13-apr-2025-f3-26-nov-2026)). The real build (27 Nov, 948 bands) wrote the whole file in 2 min 56 s, 81.4 MB.
    - **Nothing needs them today:** `api/main.py` reads full-resolution windows only. The old overviews were cubic-resampled, which means nothing on 0/1 flood bands and pass counts.
    - **When to revert:** if TiTiler or any map view of the whole flood layer is added (it would read overviews when zoomed out). `POST /flood-map` doesn't need them: it reads full-resolution pixels under one plot, as `/evidence` does.
    - **How to revert:** delete `OVERVIEWS="NONE"` from the `rio_copy` call at the end of `pipeline/flood_gfm.py` (or `git revert` the commit "flood_gfm: write flood_gfm.tif without COG overviews"), then rebuild. Use nearest resampling (`OVERVIEW_RESAMPLING="NEAREST"`), not GDAL's cubic default, and expect the final write to take an hour or more at ~1,200 bands. Faster option: add the overviews afterwards, to a copy of the file, only for the bands the map shows.
  - `hand.tif` and `ground.tif` keep their overviews.
- **FastAPI, not Django:** Django's strengths (ORM, admin, auth) assume a database we don't have. FastAPI gives us:
  - **The contract as a Pydantic model:** the evidence JSON is checked on every request and response.
  - **Free docs:** the docs page at `/docs` is generated, nobody writes it.
  - **TiTiler:** it plugs straight in.
- **TiTiler:** renders map tiles from COGs on demand, so we don't pre-generate thousands of PNGs. It only serves the map overlays.
- **React + MapLibre:** drawing on a map needs JavaScript whatever the backend. React keeps the frontend behind the JSON contract, so it's built in parallel against the mock. MapLibre is open source and needs no token.
- **Frontend details (PR #5, merged 19 Nov 2026; the frontend team decides, [web/README.md](../web/README.md)):** TypeScript on Vite, with the client types generated from `/openapi.json` (`openapi-typescript`) so the contract isn't copied by hand; Tailwind for the layout and the `@media print` styles behind the PDF; a picker for example plots (`web/public/sample-plots.geojson`; since 10 Dec 2026 its own list of 15 that show a clear answer, no longer a copy of the 29 test plots: the known false alarms and edge cases are for tests, not visitors); a mock mode for working without the COGs. The website code lives in its own repo, `EchipaTeams/demo-repository`.
- **Mock mode (agreed on the lead's review of PR #5, 19 Nov 2026):**
  - **A manual toggle only, never an automatic fallback.** `MOCK` looks measured (flood `measured`, 42 % flooded, HAND 1.7 m). A UI that fell back to it whenever the API failed would show fake data as real, which breaks the unknown rule. It would happen often, because the API answers 503 while a COG is missing.
  - **While it is on**, every view and the printed PDF show a visible **MOCK** label.
  - **With it off**, a 503 is shown as a server error, never as mock data and never as `unknown` (unknown means the satellites didn't see the plot).
  - **No second copy:** the website's mock JSON is exported from `MOCK` in `api/main.py`, not hand-written (command in [web/README.md](../web/README.md#generated-files)).

- **Hosting (decided by the lead on 2 Dec 2026, G4):**
  - **The API** runs on one Azure Linux VM (Standard_B2s_v2: 2 vCPU, 8 GB; West Europe zone 3; a free-trial subscription, spending limit on, from 2 Dec 2026 for about 30 days) at `https://api.landhorizon.eu`, with the same `docker-compose.yml` as locally: the API behind Caddy, the COGs from a read-only folder.
  - **Why not Azure for Students (checked 2 Dec):** no VM can be created on it. The student offer allows only five regions, UBB's student management group (`STUDENTI_MG`) allows ten and a short list of small VM sizes (B1s, B1ms, B2s, B2s_v2, B2ms, a few A-series). Only France Central and Germany West Central pass both, and there Azure marks every allowed size "not available for this subscription". Only UBB's admins or Microsoft support could change that. The free trial sits under the same UBB policies but not the student offer's, and B2s_v2 is available to it in West Europe.
  - **The website** stays on Vercel at `landhorizon.eu`, where it has been live since 25 Nov. Its `vercel.json` rewrites `/evidence` to the API server to server, so the browser makes no cross-site call and the API needs no CORS ([evidence-request.md](evidence-request.md#deployment)).
  - **Why a VM:** it runs the compose file from #24 unchanged, the measured footprint is small (API ~90 MB of memory, Caddy ~12 MB, COGs ~100 MB), and the trial credit covers it past submission (10 Dec). Container Apps + Azure Files would have meant redoing that setup five days before the freeze.
  - **Why not one domain for both:** the website and the domain's DNS were already on Vercel. The website is three pages, which Caddy's single-page fallback (the 28 Nov proposal) would have served as the landing page.
  - **Rate limits on `/evidence`, in Caddy** (plugin `caddy-ratelimit`, built by `proxy.Dockerfile`): 10 requests a minute per visitor (`X-Forwarded-For`, set by Vercel) and 30 a minute in total, as one request takes ~1.5–2 s on one worker. Over the limit: 429 with a JSON `detail`. The website team made rate limits a condition for switching mock mode off. The API code doesn't change.
  - **Security (4 Dec 2026, task 5):**
    - **Docker logs rotate** (`logging:` in `docker-compose.yml`): 3 files of 10 MB per service. They can hold visitors' IPs: Caddy has no access log, but the rate limiter logs the visitor's IP (`log_key`) when it answers 429, and the API's own lines show only Caddy's address. So the privacy page says how long they're kept: until rotated out, or until the VM is removed.
    - **Security headers** on the website: HSTS, `nosniff`, `Referrer-Policy`, `X-Frame-Options: DENY` and `Permissions-Policy`, set in the website repo's `vercel.json` (`web/` here is a copy, so a file here would have no effect). No Content-Security-Policy yet: the map loads tiles from `arcgis.com` and `openfreemap.org`, so a CSP starts report-only.
    - **Dependabot** (`.github/dependabot.yml`) watches `uv` and the Docker base images weekly; npm is watched in the website repo.
  - **Legal texts (6 Dec 2026):** a privacy page at `/privacy` (`web/privacy.html`), linked from the footer and the report. The disclaimer line is on the report (`DISCLAIMER` in `web/src/report/Answers.tsx`); since 10 Dec the PDF says it at more length, in Romanian and English (`limits` in `web/src/report/sheet.ts`). Data credits are in the footer and the PDF. The page lists Vercel, Azure, Esri, OpenFreeMap, OpenStreetMap's Nominatim (the plot's centre, for the place name, and the place names typed into the map search) and Fontshare as recipients, and says Vercel Speed Insights runs without cookies: if real analytics or cookies are added, a banner becomes necessary. The responsible person is Tanase Matei Cristian, contact tanasemateicri@gmail.com.
  - **Running it:** set up, updates, demo-day checks and how to shut it off are in the README (*Deploy → On Azure*).

**If accounts or saved reports are ever added:** Postgres plus auth (PostGIS only for spatial queries). The pipeline and the COGs don't change either way.

## The evidence contract
The JSON `POST /evidence` returns is the contract between backend and frontend. **The source of truth is the Pydantic models in `api/main.py`** (browse them at `/docs`). Don't keep a second copy anywhere. Terrain, flood, ground, plot and overall are real. `overall` is `{status, reasons, flood, terrain}`, where `flood` and `terrain` are each `{status, reasons}`; every status is `flagged`, `not_flagged` or `incomplete`, and the rules are in *Score format*. `overall.score` was removed (contract change, 28 Nov 2026, L7). The mock's `overall` comes from the same `judge()` as the API, so the exported mock JSON matches it. **10 Dec 2026, an additive contract change (the lead asked for it):** `Evidence.likelihood`, see *Likelihood fields*. Nothing else changed.

**Flood fields** (real since 10 Nov 2026, from `flood_gfm.tif`):
- `status`: `unknown` when satellite passes could see less than half of the plot (GFM excluded the rest, e.g. high ground or a city). Show it together with `observed_fraction` and the terrain layer's `hand_m`, which usually explains why.
- `observed_fraction`: share of the plot's pixels that at least one pass could see, not counting permanent water that was never seen flooded, 0 to 1. `flooded_fraction`, `flood_dates` and `cropland_share` are over these observed pixels. Filled for unknown plots too. Below `MIN_OBSERVED_FRACTION` (0.5, in `api/main.py`) the plot is `unknown`, because what was seen on one corner doesn't describe the plot. The cost: a plot that was flooded in its small visible part reports unknown, not flooded. The 0.5 is a judgment call, to be checked on the 29 test plots. Added 11 Nov 2026 by the lead (a contract change).
- `water_fraction`: share of the plot's pixels that ESA WorldCover 2021 maps as permanent water (class 80), 0 to 1 (added 4 Dec 2026, additive). Water pixels GFM never saw flooded are not observed; water pixels GFM did see flooded (fish ponds, seasonal lakes, shifted banks) stay observed, so `observed_fraction` + `water_fraction` can exceed 1.
- `flooded_fraction`: share of the *observed* part of the plot that was seen flooded at least once. **`null` when unknown** (a contract change of 10 Nov 2026; it was a plain number): a `0.0` for "never observed" would read as "never flooded", which breaks the unknown rule.
- `flood_dates`: days a pass saw water on at least 5 % of the plot's observed pixels (`FLOOD_DATE_MIN_SHARE` in `api/main.py`). One flood seen by three passes shows up as three dates.
- `n_passes`: the typical number of passes that observed each observed pixel of the plot. Filled for a barely observed plot too; 0 only when nothing was seen.
- `cropland_share`: **one value per flood date**, a list of the same length and order as `flood_dates`. Each value: of the plot's observed pixels seen wet on that day (by any pass of the day), the share that ESA WorldCover 2021 (10 m) maps as cropland (class 40), 0 to 1. WorldCover pixels with no data are left out of both sides of the share. An entry is **`null`** (never 0) when WorldCover has no data on that day's wet pixels. The list is **empty** when `flood_dates` is (nothing flagged, or `status` `unknown`). A real `0.0` means that day's wet pixels are all something else (trees, grass, built-up). Added 26 Nov 2026, a contract change: decision 3, option A (`docs/research/DECISIONS.md`); L4 agreed the name and `float | None` on 25 Nov, and the lead changed it to one value per date in the PR #20 review the same day, before the website used it.
  - **Why per date:** the check that justified the field compared single events. One share over every pixel ever flagged would mix all dates, and as the spring false alarm comes back each year, a 10-year history would drift towards "how much of the plot is farmland", saying nothing about the detections. Per date it stays what the check measured, and the website can attach the caveat to the dates it concerns.
  - **Why:** GFM flags freshly tilled crop fields as water (the spring false alarm, [flood-validation.md](flood-validation.md)). On 20 Nov the check (`checks/cropland_share/cropland_share.py`) found the spring false alarm 98.9 % cropland and the real Sept 2024 flood inside EMSR758 48.6 % cropland, a gap of 50.4 points against the 20 fixed beforehand.
  - **What it means:** a **low** share is informative: the flagged pixels are unlike the false alarm. A **high** share is ambiguous: a cropland plot inside a real flood scores high too, so about half of real flood detections carry it. It is a caveat, not a detector: it doesn't say a flood date is false, and a low share doesn't confirm one. Words that show it must say "can include", never "is". The 20 test plots bear this out (2024, see *Data test*): every false-alarm date is 100 %, two real September floods on farmland are 100 % too, and only the low values (18 %, 28 %, 0 %) set a detection apart.
  - **What the website and the report may say, per date:** high share: "This detection was on farmland, where radar flood detections can include false alarms." Low share: "This detection was mostly not on farmland, so it doesn't look like the known farmland false alarm." `null`: say nothing about land cover for that date. **Never:** "false alarm" as a verdict, "filtered" or "corrected". **For the pitch:** LandHorizon shows where its flood data is weak, date by date; it doesn't remove the false alarm, and the spring test still fails.
  - **Limits:** WorldCover's published global overall accuracy is 76.7 %; its accuracy for cropland around Galați has not been checked (no Romanian validation found, `docs/research/flood/worldcover-accuracy.md`), so don't print "77 % accurate" next to the number. It is a 2021 map applied to flood dates from 2015 – 2025, so land-cover changes before or after 2021 aren't seen. The 20-point rule was chosen from the same two cases it was judged on; it is a known limit, not tested on another event (lead, 28 Nov: no second spring false alarm is known to test it on). WorldCover is partly derived from Sentinel-1, so it describes land cover and never validates GFM.
  - **Grid:** `worldcover.tif` is on exactly the grid of `flood_gfm.tif`. If it isn't (e.g. `flood_gfm.tif` was rebuilt on another grid), the API answers 503 instead of a wrong share.
- `algorithm_version`: `gfm-ensemble`.
- `period_start`, `period_end`: the period the flood history covers, both days inclusive (now 2015-01-01 … 2025-04-13; the 2024-only file gave 2024-01-01 … 2024-12-31). Read from the tags `flood_gfm.py` writes into `flood_gfm.tif`. Added 10 Nov 2026, agreed by the lead.

**Location fields** (5 Dec 2026, additive: `Evidence.location`; nothing existing changed; from `location.json`, OpenStreetMap):
- `search_km`: how far from the plot the nearest feature is searched (`SEARCH_KM`, 50). `osm_date`: the day OpenStreetMap was downloaded, read from `location.json`; `null` if the file has no date.
- `nearest`: always seven entries, in this order: `town`, `settlement`, `main_road`, `railway`, `station`, `power_line`, `food`. Each is `{kind, name, distance_km}`. `name` is `null` when OSM gives the feature none (Romanian `name:ro` is preferred).
- `distance_km`: **straight line** in EPSG:3035 from the plot's edge to the feature, to 0.1 km; `0.0` when the plot touches or crosses it. It is not a road distance, and the card must say "straight-line". **`null` means nothing is mapped within `search_km`, not a measured absence**: OSM can be incomplete.
- `town` is a Romanian city or town with an OSM `population` of at least `TOWN_MIN_POP` (10,000); `settlement` is any city, town, village or hamlet, as **one OSM point** (the centre), so a plot inside a big village can still be 1 or 2 km from its "nearest" settlement. `food` is a supermarket, convenience shop or marketplace.
- `residential` and `industrial`: one verdict (`Verdict`, as `overall.flood`) for each track. Both are always returned; the website shows the one for the track the user picked. **Not part of `overall`**, whose rules didn't change. A verdict is `incomplete` when a distance it needs is `null`, never `not_flagged`, even when another rule is already broken.
  - **Residential**, flagged when the nearest town is over 25 km, the nearest main road over 3 km, or the nearest food shop over 5 km (`RESIDENTIAL_TOWN_MAX_KM`, `RESIDENTIAL_ROAD_MAX_KM`, `RESIDENTIAL_FOOD_MAX_KM`).
  - **Industrial**, flagged when the nearest village or town centre is under 0.5 km (too close to homes), the nearest main road over 5 km, or the nearest town over 30 km (`INDUSTRIAL_SETTLEMENT_MIN_KM`, `INDUSTRIAL_ROAD_MAX_KM`, `INDUSTRIAL_TOWN_MAX_KM`). Railway and station are returned and shown but decide nothing.
  - **Solar** (`location.solar`, added 10 Dec 2026, additive), flagged when the nearest high-voltage line or the nearest main road is over 5 km (`SOLAR_LINE_MAX_KM`, `SOLAR_ROAD_MAX_KM`).
- **`power_line` since 10 Dec 2026: only lines inside Romania, and none tagged under 110 kV** (a line with no voltage tag stays). The name of the kind didn't change; the website calls it "High-voltage line". About a fifth of the lines kept have no usable voltage tag, so the website tells the user to check it. A `location.json` built before this change is refused (503): it has no `min_line_volts`. Before, the nearest line of about 12 % of random plots was across the Prut or the Danube.
  - Each reason names the distance and the limit. An import-time assert in `api/main.py` keeps every maximum under `SEARCH_KM`, because a distance past it is `null`, never "over".
- **A missing or unreadable `location.json` is a 503**, with the pipeline command, never `unknown` or `null` distances. So is one built with a smaller buffer than `SEARCH_KM` or another CRS.
- **Licence:** ODbL. Wherever the distances are shown, the site must credit "© OpenStreetMap contributors".

**Likelihood fields** (10 Dec 2026, additive: `Evidence.likelihood = {flood, ground}`, each `{level, reasons}`; `level` is `low`, `medium`, `high` or `unknown`; `overall` and every other field are unchanged; the mock uses the same functions):
- **A plain count of the past, not a forecast and not a return period.** The rules are in *Open decisions → Likelihood levels*. `unknown` is returned when the layer is unknown, never `low`.
- `reasons` are plain sentences for the website; the flood ones can say the count, a low plot's height, and how many flood years rest only on farmland dates.

**Solar fields** (10 Dec 2026, additive: `Evidence.solar = {slope, capacity_mwp, verdict}`; not part of `overall`; from `slope.tif`). Does the land itself suit a ground-mounted solar park? The distances are in `location.solar`; flood and ground keep their own answers.
- `slope`: `status`, `median_pct`, `steep_pct` (the steepest tenth of the plot slopes at least this much) and `facing`, all in % (metres per 100 m). Every pixel the plot touches counts, as for HAND. `unknown` with `null` values when under half of them have data (`TERRAIN_MIN_SHARE`), never 0.
- `facing`: the direction the plot as a whole falls towards, one of eight; `null` when the overall tilt is under 2 % (`FACING_MIN_PCT`), where it would be the elevation model's noise, or when the plot falls in several directions.
- `capacity_mwp`: [from, to], the area at 2 and at 1 ha per MWp. Room on the plot, not a design.
- `verdict`: flagged when `steep_pct` is over 10, the plot is over 50 ha, or more than 5 % of it is permanent water (`flood.water_fraction`). `incomplete` when the slope is unknown, even if another rule is already broken.
- **The website must always say what isn't checked:** soil class, room on the grid, 20 kV lines, protected areas, shade.

**Ground fields** (real since 16 Nov 2026, from `ground.tif`; the shape of the model didn't change):
- `n_cells`: EGMS cells (100 m) **with data** whose **centre is inside the plot**, the same rule as `pipeline/ground.py --plots`. Flood and terrain take every pixel a plot touches; for 100 m cells that would give a 0.5 ha plot the motion of a building next to it. It is filled when the status is `unknown` for lack of cells too, as flood keeps `n_passes`, so the answer says how much data sits behind it. Since 23 Nov 2026 `unknown` no longer means 0 cells: a plot can be `unknown` with `n_cells` 1.
- `velocity_mm_yr`: median vertical velocity of those cells, in mm/yr (negative = sinking), to 0.1 as EGMS delivers it.
- `status`: `unknown`, with `velocity_mm_yr` `null`, when less than half of the cells whose centre is inside the plot have data (`GROUND_MIN_SHARE`, 0.5, in `api/main.py`), and when no cell has its centre inside (`n_cells` 0). Never 0 mm/yr. Exactly half counts as `measured`. Until 23 Nov 2026 one cell was enough, so a plot holding several cells got the motion of the one that had data. The 0.5 mirrors `MIN_OBSERVED_FRACTION` and `TERRAIN_MIN_SHARE`. Proposed 23 Nov 2026, accepted by the lead on 25 Nov 2026 (L3) with this denominator. The alternative, max(1, round(`area_ha`)), was compared on the real `ground.tif` (`checks/ground_share/compare.py`): the two agree on all 20 test plots and on 97 % of 9,600 rectangles placed on cells with data. Where they differ, the area denominator is looser on plots of 2 ha or less (1 cell with data out of 3 or 4 that fit counts as `measured`) and depends on where the plot sits on the 100 m grid. On farmland `unknown` is the usual answer: 18 of the 20 test plots, none of them changed by the share (`edge-50`, 1 of 2 cells, and `edge-65`, 4 of 8, stay `measured`).
- `release`: the EGMS release behind the answer (now `2020-2025`), read from the tag `ground.py` writes into `ground.tif`. Filled for unknown plots too.

**Plot fields** (real since 16 Nov 2026):
- `area_ha`: the polygon's area in hectares, to 0.01, computed in EPSG:3035 (equal-area), holes subtracted.
- `n_pixels` (reading accepted by the lead on 19 Nov 2026): the pixels of the flood grid (10 m) the plot touches, the ones `flood.observed_fraction` is a share of. It tells how many flood measurements fit on the plot. Because a touched pixel counts whole, it is more than `area_ha` × 100: 89 for the 0.60 ha test plot `flood-pechea-1`. The docs didn't define it before; the mock (0.8 ha, 80 px) fits a 10 m grid.

**Terrain fields** (from `hand.tif`; the shape of the model didn't change):
- `hand_m`: median HAND (height above the nearest drainage) of the plot's pixels with data, in m, to 0.1. Every pixel the plot touches counts, as for flood.
- `status`: `unknown`, with `hand_m` `null`, when less than half of the plot's pixels have HAND data (`TERRAIN_MIN_SHARE`, 0.5, in `api/main.py`). Until 20 Nov 2026 one pixel with data was enough, so a plot with data on one corner got that corner's height. The 0.5 mirrors flood's `MIN_OBSERVED_FRACTION`. `hand.tif` has data on the whole AOI today, so none of the 20 test plots changes. Proposed 20 Nov 2026, accepted by the lead on 21 Nov 2026 (PR #9).

**A plot not wholly inside every layer is refused** (proposed 20 Nov 2026, accepted by the lead on 21 Nov 2026, PR #9): `POST /evidence` answers 422 when any part of the plot is outside a layer's raster, with a message naming the layer. Before, only a plot wholly outside was refused. A plot across the edge was answered from the part inside, and nothing said so: its `flood.observed_fraction` and `plot.n_pixels` counted only that part. The check compares the plot's bounds with each raster's bounds in the raster's own CRS, before any pixel is read. `hand.tif` covers exactly the AOI and the other layers reach a little beyond it, so in practice the AOI's edge decides. The closest of the 20 test plots is about 1.2 km inside it.

Rules:
- Every layer carries a `status` (`measured` / `unknown`) and how much data sits behind it (`n_passes`, `n_cells`, ...).
- A plot with no data must come out as unknown, never as low or medium.
- Contract changes need the lead's review, because they break the frontend.

## The report page (website, 7 Dec 2026, mibu)
- **A tab per question** (10 Dec 2026, mibu; replaced the four rows that opened on a press): Flood, Height, Ground, Location, Likely and Nearby, as bookmark tabs over one card. Flood is open first; the open tab's card shows the question ("Has it flooded?", "How high above the nearest stream?", "Is the ground sinking?", "Is the location right for homes/industry/solar?", "How likely is it to happen again?", "Are there better plots nearby?"), a one-line answer, its status chip where it has one (Flagged / Not flagged / Unknown / Measured, `statusOf()` in `web/src/api/display.ts`) and its whole detail, nothing folded. The report panel is 480 px wide so the six tabs fit. While the flood map plays, the flood calendar rings the month on the map. The PDF still prints every note and source on one A4 page.
- **Solar:** with Solar picked, the Location tab also answers "Is the land right for solar?" (`solar`) under the distances, with its own chip, and always lists what the report can't check (a seventh tab wouldn't fit the 480 px panel). The PDF gets the same in a few lines. Reports saved before 10 Dec 2026, and an API not redeployed since, have no `solar`: that part is left out and the website judges the two distances itself.
- **Location:** Homes, Industry or Solar (the API's `residential` / `industrial` / `solar`). No verdict until the user picks once; the pick is remembered in the browser. The landing's audience cards open `/report?use=residential|industrial|solar`, which picks it (10 Dec 2026, mibu). One distance ruler per kind; users may move a limit (agreed with Matei), and then the website judges with `judge()`, a port of `judge_distances`. `LIMITS` copies the API's constants; a test runs `judge()` against the API's own verdicts, so a changed limit in `api/main.py` fails `npm test`.
- **Plot size:** the website refuses plots over 100 ha (`MAX_HA`) before any request. The API has no cap yet (plan task 5).
- **Likelihood it happens again** (`likelihood`, 10 Dec 2026): the Likely tab: a Low / Medium / High bar for flooding and for ground movement, lit by the level (unknown lights none and shows the hatched "Unknown" chip), with the API's reasons under each bar and the line "This counts what was recorded. It is not a forecast." The tab is always there: reports without `likelihood` (saved before 10 Dec, or from the deployed API until it is redeployed) say the server doesn't send it yet, with no Unknown chip (unknown means the satellites couldn't see).
- **Flood map** (`POST /flood-map`): under "Has it flooded?" a strip shows the flood dates on the period line; its "Watch it on the map" asks `/flood-map` only then (a report costs 1 of the 10 requests a minute unless the user wants the map). On the map: the date large in the top-left corner (the year rolls digit by digit), a timeline along the bottom edge with a tick per date, previous / next and Play (a date every 1.8 s, stopping on the newest). The water is SVG over the map (`report/Water.ts`), not a map layer: blue with slow light ripples and a pale shoreline; a new date spreads out from its middle while the last drains (GSAP). It follows the map through one transform; the ripples move at 20 fps only while the map is open, ~2 % of the main thread in headless Chrome (10 % when the pattern itself moved). Reduced motion: still water, dates switch at once. Not seen is hatched grey and lake or river pale blue, as map layers. The farmland note per date uses the wording above, with "high" = half or more cropland (no cut-off was agreed: the lead to confirm). Not in mock mode, and not in the PDF photo.
- **The PDF** (10 Dec 2026, the lead; wording and its sources in [pdf-wording.md](research/pdf-wording.md)): a one-page information sheet a buyer can hand to a surveyor, notary, town hall or water authority. Romanian by default, with an English switch next to "Save as PDF"; every sentence is in `web/src/report/sheet.ts`.
  - **Not official, and it says so first.** Land-registry offices (OCPI) accept only documentation measured and signed by an authorised surveyor. So: no "raport", "certificat", "plan" or "expertiză", and no cadastral number.
  - **Added:** a reference code (the day and a hash of the outline, not a registration number), the perimeter, the corners in Stereo 70 (EPSG:3844; converted in the browser, `stereo70.ts`, within 1 cm of PROJ; printed to the metre because the datum shift is good to about 3 m), every flood date with a * on farmland ones, the likelihood levels, what to ask for and from whom, and a note for the surveyor. A shape with over six corners prints its centre and bounding box.
  - **Left out:** the "Flagged / Not flagged" chips and the overall verdict ("not flagged" reads as cleared), the charts, and the homes / industry verdict; the location is one line of distances.
  - **Open (Miriam):** the legal points listed as not verified in pdf-wording.md, and a proofread of the Romanian.

## Better plots nearby (`POST /similar`)
**Added 5 Dec 2026, a contract addition:** `/evidence` doesn't change. **Reworked 6 Dec 2026** (Sara, before any merge): the list is "better plots around here", not "similar plots anywhere".
- **What it does:** after a plot is checked, it lists nearby places a little larger than it with better evidence, for the pre-building pitch ("here are better candidates near this one").
- **Request:** the same `Polygon` as `/evidence`.
- **Response:** up to `SIMILAR_N` squares within `SIMILAR_MAX_KM` (10 km), nearest first, each with its evidence and its `distance` in km from the plot, centre to centre (`SimilarSquare` in `api/main.py`). An empty list is an answer, not an error. The endpoint keeps its name, `/similar`.
- **Opening a square:** a square's `polygon` opens as a full report through `POST /evidence`, like a drawn plot.

**The candidates are squares, pre-scanned once, in every size.** There is no list of real plots (no cadastre), so `pipeline/candidates.py` cuts the area into squares and writes one gzipped CSV a size to `data/processed/candidates/` (`4ha.csv.gz`, …).
- **Sizes:** `SIMILAR_SIZES_HA` in `api/main.py`: every whole hectare from 1 to 20 ha, then 30 to 100 ha in steps of 10. A plot gets the smallest size larger than itself: 0.6 ha gets 1 ha, 3 ha gets 4 ha, 7.2 ha gets 8 ha (Sara, 6 Dec 2026). Plots of 100 ha or more get an empty list: the test plots go up to 100 ha, and every size costs build time.
- **Grid:** each size is a square of whole pixels on the flood grid, the fewest that hold it (`side_px`): 4 ha is 20 px (200 m), 8 ha is 29 px (290 m, 8.41 ha).
- **Contents:** for each square, what `/evidence` would say. `/evidence`'s own rules are imported from `api/main.py` (`seen_pixels`, `terrain_of`, `ground_of` and the thresholds), not copied.
- **Why pre-scan:** calling `/evidence` per square would take days (~1.5 s each). Each of the 946 flood bands is read once and summed for every size at once through a summed-area table (any square's sum is 4 lookups).
- **Cost:** the whole area is 1,162,461 squares in 28 sizes (323,777 of 1 ha, 80,641 of 4 ha, 3,106 of 100 ha), 51.9 MB, built in 52 min on a laptop (6 Dec 2026): ~15 min for the flood bands, the rest ~2 ms a square for HAND and ground. /similar loads the size it needs the first time (up to ~6 s, for 1 ha; it keeps 8 sizes, the 1 ha one holds ~125 MB), then answers in ~1.2–2.5 s, almost all of it reading the plot itself as /evidence does.
- **A size's squares are a touch smaller than its name:** drawn inside their pixels (below), a "1 ha" square is 0.96 ha and a "4 ha" one 3.92 ha. When they aren't larger than the plot, /similar takes the next size, so a square is always larger than the plot.
- **Each square is drawn 1 m (0.1 px) inside its cell.**
  - **Why:** `/evidence` counts every pixel a plot touches. After the round trip to lon/lat, an edge lying exactly on a pixel border can touch the next row.
  - **Result:** inset, a square opened as a report reads exactly the square's pixels, as the pre-scan does.
  - **Check:** `--check N` compares N random squares, spread over the sizes, with `/evidence`'s functions. 6 Dec: 60 of 60 identical on a test area, and 308 of 308 on the whole area (11 of each size).
- **Edges:** squares not wholly inside every layer are left out, as `/evidence` would refuse them.

**5 results are provisional** (Sara, 5 Dec 2026; the lead to confirm): a short list to compare by eye; at 1440×900 about four cards show at once in the report column.

**What "better" means** (option (b) of the task, "like this plot, but with better evidence"; Sara, 5–6 Dec 2026; the lead to confirm). A square qualifies only with:
- flood measured with no flood date
- terrain measured and higher than the plot's
- the same main WorldCover class (a field is never offered a forest or a village)
- a lon/lat box that doesn't overlap the plot's (not the plot itself)

**Order: nearest first, within 10 km** (Sara, 6 Dec 2026): developers want land around here, not tens of km away.
- **Before** (5 Dec), squares were ranked by how alike the land was (permanent-water share, cropland share, ground velocity, each scaled by its spread). That pulled results far away: `flood-pechea-1` got squares 14–41 km away, `flood-pechea-4` up to 47 km. Nearest first, every test plot with results gets them within about 5 km, most within 3 km (measured on the 4 ha grid); `edge-65`'s nearest are 10.5 km and over, so it gets none.
- **"Higher" means any amount higher:** a near square is often only 0.1–0.5 m higher, still under `LOW_HAND_M`, so its terrain is still flagged. A minimum margin (e.g. 1 m) is the lead's call.

**Unknown matches only unknown.** A square qualifies only if each feature (`FEATURES`: HAND, flood dates, flooded share, permanent-water share, cropland share, ground velocity) is known where the plot's is known and unknown where the plot's is unknown.
- A square with unknown flood is never "no flood date". `n_flood_dates` and `flooded_fraction` are `null` when flood is unknown, never 0.
- A plot with ground unknown (most farmland) only gets squares with ground unknown.
- A plot with flood or terrain unknown gets no squares: "better" needs both measured, and the rule forbids matching unknown to measured.

**On the website** (`web/src/report/`; Sara, 6 Dec 2026, after a design review; fitted into the question-row report on 9 Dec):
- **Called "Better plots nearby"** (Sara, 6 Dec 2026). The intro says what better means: within 10 km, a little larger, higher above the stream, no flood seen by radar.
- **Asked for with a button** in the Nearby tab ("Find better plots nearby"), not loaded with every check: only people who want the list wait the ~2 s and use a request.
- **The list:** up to 5 cards numbered like their pins on the map. Each leads with the distance and how much higher than the plot it is, then Flood and Height; the squares' size is said once under the list. Ground shows on the cards only if some square has it measured; unknown for all of them, it is one line under the list.
- **The map:** white dashed squares with numbered paper pins. A hovered or open square's pin turns dark green, never lime: lime is only the user's own plot.
- **Opening a square:** it opens as its own report (one `/evidence` request), headed "Better plot 2 of 5 · Back to your plot", without "Check another plot" (Back is the way on). Back shows the plot's report and list again with no request, and the squares stay on the map meanwhile. The browser's Back button isn't used: the page keeps no history anywhere else either.
- **Wording:** never "lower risk". The site gives no risk answer, and a square is only higher with no flood date, not safer than a plot that never flooded. Water under 5 % in every pass shows as "Small patches (x %)", not as a flood.
- **Mock mode** shows a note instead of the button: no invented squares. So does a plot of 100 ha or more.
- **Left out:** the squares in the PDF. On a phone, Nearby is a station on the report's survey line like any other answer (see "Report page on a phone" below).
- **Location isn't part of "better"** (Sara, 9 Dec 2026): within 10 km the location card's limits (a town within 25 km, a main road within 3 or 5 km, …) almost always give a square the plot's own verdict; an opened square's report shows its location answer anyway; and filtering on it would need the homes/industry pick and the user's moved limits in the request, a contract change.

**Report page on a phone** (mibu, 11 Dec 2026; PR #58; follow-ups Sara, 12 Dec 2026). Below 1024 px (the landing's `lg` split) `/report` is
a full-screen map with a paper sheet over it; the desktop layout is unchanged above that width.
- **The sheet** (`web/src/report/BottomSheet.tsx`: not `Sheet.tsx`, which Windows and macOS can't tell from the PDF's `sheet.ts`) has two heights: down, it shows only its top, so the map stays big; up, it
  reads. Drag it (GSAP moves it, so a drag can catch it mid-way) or tap its handle. Picking a plot, a tool or the flood map
  brings it down; Example plots, How it works and My reports bring it up.
- **The report is a transect** (`Transect` in `Answers.tsx`): every answer is a station on a dotted survey line, its status
  on its mark (filled "!" flagged, green dot not flagged, hatched unknown, a dash for answers with no verdict: Location
  before a pick, Likely, Nearby), so the whole verdict reads without opening anything. Likely has no verdict but gets the
  "!" when either level is High, here and on its desktop tab; it isn't counted in Summary's "n flagged". Ground keeps
  "not flagged" whatever its rate: a sinking threshold would be a data rule (not decided). On the first report in a
  browser (`landhorizon.phone-intro`), a one-line legend sits under the stations and the pages nudge ~24 px toward the
  next one and back, once (no text; skipped with reduced motion; a touch ends it). One page per answer, side by side: swipe (native scroll-snap) or tap a station; the lime marker follows the
  swipe 1:1. The last station, Summary, holds "What this means", Copy link, the PDF and "Check another plot". The peek ends
  at the same depth on every page and in the loading view, so nothing moves while swiping or when the answers land.
- **Around the map:** one top bar (home mark, place search saying just "Search a place": the area's name is cut at
  320 px, the aria-label keeps it, menu); the tool rail becomes a strip above the sheet with
  Draw, Edit, Undo, Clear, Locate, and More (the other shapes, Note, Redo, Recent). The map frames plots between the bar
  and the sheet (`inset` on `PlotMap`, added to each fit: `setPadding` would stop a fit in flight). Zoom buttons and the
  scale are hidden (pinch zooms; the sheet gives the size); the Esri credits stay visible above the tools.

**Not deployed yet.** The Caddyfile already lets `/similar` through, sharing `/evidence`'s rate limits (10 a minute per visitor, 30 for everyone: both cost about the same). Going live needs:
- the `candidates/` folder in the server's data folder (`CANDIDATES_DIR`)
- a `/similar` rewrite in the website's `vercel.json`

## The flood map (`POST /flood-map`)
**Added 7 Dec 2026 (Sover), a contract addition:** `/evidence` doesn't change. After the feature freeze of 6 Dec: the lead decides whether it ships.
- **What it does:** shows **where on the plot** water was seen, one flood date at a time, so the website can step through the floods in time order with previous / next buttons.
- **Request:** the same `Polygon` as `/evidence`.
- **Response** (`FloodMap` in `api/main.py`): `floods`, a GeoJSON FeatureCollection with one MultiPolygon per flood date, oldest first, each with `index`, `date`, `wet_fraction` and `cropland_share`; `not_seen` (unknown, never dry) and `permanent_water` as MultiPolygons; `status` and the period, as in `/evidence`. GeoJSON so MapLibre draws it as it comes.
- **One set of rules:** `flood()` and `flood_map()` both use `flood_pixels()`, so the map's dates, order and cropland shares are exactly the report's (`api/test_plots.py` checks it on the 29 sample plots).
- **Not a map overlay:** it is vector, per plot, from full-resolution pixels; no TiTiler, no tiles, and `flood_gfm.tif` needs no overviews for it.
- **Cost:** 0.1–0.9 s and 0.3–55 kB on the sample plots. It shares `/evidence`'s rate limit in the Caddyfile.
- **Limits:** the shapes are whole 10 m pixels (GFM's own resolution is 20 m), so they're good to about 20 m and can reach a few metres past the plot's edge.
- **For the website:** what to build, and how, is in [evidence-request.md](evidence-request.md#the-flood-map-where-on-the-plot-date-by-date-post-flood-map). It needs a `/flood-map` rewrite in `vercel.json` and in the Vite dev proxy.

## Data and updates
- `data/raw/` and `data/processed/` are gitignored. The files the API reads (the COGs `hand.tif`, `flood_gfm.tif`, `ground.tif`, `worldcover.tif`, since 5 Dec 2026 `location.json`, and since 10 Dec 2026 `slope.tif`) are shared on the **team Drive**: copy them into `data/processed/`. The API answers 503 while one is missing, so this is the first step after cloning (README, *Run it*). It matters most for `ground.tif`: EGMS needs a login and can't be scripted. `worldcover.tif` (public data, a few seconds to build, ~2 MB) is rebuilt with `pipeline/worldcover.py` whenever the flood grid changes. `location.json` needs no account: `uv run python pipeline/location.py` downloads OpenStreetMap once and builds it. The `candidates/` folder (for `/similar`, one file a square size) is on the Drive too; rebuild it with `pipeline/candidates.py` whenever `hand.tif`, `flood_gfm.tif`, `ground.tif`, `worldcover.tif` or a rule in `api/main.py` changes. `/similar` answers 503 without it.
- `data/sample/` is committed (small files only): the 29 test plots. `api/test_main.py` builds its own tiny rasters, so `uv run pytest` passes on a clean clone; `api/test_plots.py` is skipped until the five COGs and `location.json` are in place.
- The deployed server reads COGs from a Docker volume: `docker-compose.yml` mounts a folder holding the five COGs and `location.json` read-only into the API container (`DATA_DIR`, and `FLOOD_FILE` for the flood file's name, in `.env`). They are never in the image or in git, so a new `flood_gfm.tif` is a file swap and a restart, not a rebuild (README, *Deploy*). **`location.json` and `slope.tif` must be in that folder before the API that reads them is deployed**, or `/evidence` answers 503 for every plot.
- **For the demo the data is frozen**, so validation and pitch numbers stay fixed. The pipeline stays one re-runnable command with a date range.
- **In a real product:** a separate scheduled job, not the web app, processes new passes into a new versioned COG.

## Working agreements
- **Python 3.14, dependencies with uv:**
  - Run `uv sync` after pulling, and `uv add <pkg>` to add a package.
  - Commit `uv.lock`.
  - Don't use pip.
- **Never commit:**
  - secrets (`gee-key.json`, `*-key.json`, `.env`)
  - large data
  - **any AIM-Space data** (course rule, `aim-space/` is gitignored)
- **Push to `main` while it's one person.** Once teammates push, use short branches and squash-merged PRs, with pairs reviewing each other.
- **Build the minimum:**
  - no scaffolding for later
  - a folder appears when its first real file does
  - tests on core logic only
- **Bus factor:** everyone should be able to explain the data, method, code and results.

## Repository layout
`(planned)` = agreed, but the file or folder doesn't exist yet. It appears with its first real file.

```
LandHorizon/
├── api/                         backend: FastAPI
│   ├── main.py                  evidence contract (Pydantic) + POST /evidence, POST /similar and POST /flood-map; TiTiler mounts here later
│   ├── test_main.py             tests
│   └── test_plots.py            the 29 test plots against the real layers (skipped without all five COGs and location.json); prints the data-test table
├── pipeline/                    batch jobs, run ahead of time, never while a user waits
│   ├── flood_gfm.py             flood history from Copernicus GFM → data/processed/flood_gfm.tif
│   ├── flood_common.py          shared by the flood scripts: AOI and grid, water masks, EMS references, scoring
│   ├── test_flood_common.py     tests for the shared helpers
│   ├── gfm_score.py             scores GFM against EMS outlines and the dry-date test, like our own method
│   ├── flood_earthengine.py     (fallback) Sentinel-1 flood counts in Earth Engine → COG on Drive; holds the thresholds
│   ├── flood_local.py           (fallback prototype) the same method run locally: CDSE download + SNAP → COG
│   ├── s1_preprocess.xml        SNAP graph for flood_local.py (the same steps as Earth Engine's S1_GRD)
│   ├── test_flood_local.py      tests for the local flood method
│   ├── hand.py                  HAND for the AOI → data/processed/hand.tif
│   ├── ground.py                EGMS Ortho U CSVs → data/processed/ground.tif
│   ├── worldcover.py            ESA WorldCover 2021 cut to the flood grid → data/processed/worldcover.tif
│   ├── slope.py                 slope and direction from the Copernicus DEM → data/processed/slope.tif
│   ├── test_slope.py            tests for the slope and its signs
│   ├── candidates.py            the area in squares of every size (1–100 ha) with their evidence, for /similar → data/processed/candidates/
│   ├── test_worldcover.py       tests for the WorldCover cut
│   ├── location.py              OpenStreetMap around the AOI (+50 km) → data/processed/location.json
│   └── test_location.py         tests for the OSM build (offline, a fake Overpass answer)
├── web/                         frontend decisions; the code is in EchipaTeams/demo-repository (React + TypeScript + Vite + Tailwind + MapLibre)
│   └── README.md                frontend decisions, generated types and mock, how the website talks to the API
├── data/                        gitignored, except sample/
│   ├── raw/                     manual downloads (EGMS)
│   │   └── reference/           flood outlines for validation (EMSR758, EMSR293, PAZ)
│   ├── processed/               COGs the API reads (hand.tif, flood_gfm.tif, ground.tif, worldcover.tif, slope.tif), location.json and candidates/, copied from the team Drive
│   └── sample/                  small files, committed: plots.geojson (the 29 test plots); small COGs (planned)
├── docs/
│   ├── architecture.md          this file
│   ├── evidence-request.md      how the website sends a plot to POST /evidence and handles the answers
│   └── flood-validation.md      flood test runs and their results
├── Dockerfile                   the API image (Python 3.14, the locked dependencies, no data)
├── docker-compose.yml           the deployment: the API behind Caddy, COGs from a volume
├── Caddyfile                    the reverse proxy: /evidence (rate-limited), /docs, /openapi.json → API; the rest 404
├── proxy.Dockerfile             Caddy built with the rate-limit plugin
├── .env.example                 deployment settings (copy to .env, gitignored): the API's domain, data folder
├── pyproject.toml               Python dependencies (uv)
├── uv.lock                      exact pinned versions, committed
├── AGENTS.md                    rules for AI assistants and new teammates
├── CLAUDE.md                    points Claude to AGENTS.md
└── README.md                    what it is + how to run it
```

## Milestones
Engineering only. Dates come from the team plan.

| # | Milestone | By | Done when | Status |
|---|---|---|---|---|
| 1 | Skeleton | 8 Nov | repo, uv, contract + mock endpoint, these docs | done |
| 2 | Terrain | 8 Nov | `POST /evidence` returns real HAND under the polygon | done |
| 3 | Data test | Sun 15 Nov | the checks below (*Data test*) have answers; pilot region locked; frontend draws a plot and shows the mock | Done, except the frontend check: data-test answers 13 Nov, Galați locked 25 Nov; the website's mock flow is checked in L8 |
| 4 | Real slice | Sun 22 Nov | plot → HAND + EGMS → result; flood baseline on one event (Sept 2024); dry-date test run; mock deployed publicly | Done, except the public deploy: plot → HAND + EGMS 16 Nov (#6), Sept 2024 flood and dry-date test 10 Nov; the website is public (mock) on Vercel since 25 Nov; the API deploy (G4) moved to 2 Dec, Azure |
| 5 | Flood validated | Sun 29 Nov | precision and recall against the reference; first full batch; scoring with the unknown rule; all 3 layers real | |
| 6 | Feature freeze | Sun 6 Dec | public URL runs the full flow; PDF via print CSS Planned: landhorizon.eu (Vercel) → api.landhorizon.eu (Azure), checked end to end in L10 |
| 7 | Submit | Thu 10 Dec | bug fixes only; README tested by someone new | |

## Data test (milestone 3)
29 realistic plots around Galați (20 until 4 Dec 2026), mostly non-urban, at three sizes (under 1 ha, 1–5 ha, larger):
- **EGMS:** the delivery format, and how many plots get cells at each size. Answered on 13 Nov 2026:
  - **Format:** EGMS Explorer → Product Archive (login), Ortho (Level 3), Vertical (U), release 2020–2025. One zip per 100 km tile, holding a CSV, a TIFF and a small XML (metadata only). The AOI needs two tiles, E56N26 and E57N26: about 58 MB zipped, 240 MB unzipped. The CSV has `easting`, `northing`, `mean_velocity` (mm/yr, rounded to 0.1), `mean_velocity_std` and more, then one column per date; EPSG:3035, 100 m grid, cell centres end in 50 m.
  - **The E57N26 TIFF is one cell off:** EGMS georeferenced it 100 m east and 100 m south of its tile name, so its values land on the neighbouring cell. The E56N26 TIFF is correct. That's why `pipeline/ground.py` reads the CSVs. E57N26 was produced later (16 Oct 2026, E56N26 on 28 Jul 2026, per the XML), so recheck it if the tiles are downloaded again.
  - **Coverage:** `ground.tif` has 41,181 cells with data, about 9 % of the AOI grid; velocity −17.8 to +16.4 mm/yr, median −0.6. Cells sit on buildings, roads and villages; fields, water and wetland are mostly empty.
  - **Cells per plot** (`uv run python pipeline/ground.py --plots data/sample/plots.geojson`; a cell counts when its centre is inside the plot): under 1 ha, 0 of 7 plots get a cell with data; 1–5 ha, 1 of 8; over 5 ha, 1 of 5 (0.0 / 0.1 / 0.8 cells with data per plot). The two are `edge-50` (1.9 ha, 1 cell) and `edge-65` (7.5 ha, 4 cells). All 20 plots are farmland, grass or wetland, so for non-urban plots ground motion is usually **unknown**, as expected for a layer shown "where it exists".
  - **Cells that fit, and the share with data** (25 Nov 2026; the API decides a plot's status from this share, so `--plots` now prints it, but only reports it: the threshold lives in `api/main.py`). Same command. The cells whose centre is inside a plot, empty ones included, are 0.7 / 2.2 / 15.6 per plot (under 1 ha / 1–5 ha / over 5 ha); the ones with data are 0.0 / 0.1 / 0.8, so the share with data is 0 % / 6 % / 5 % of the cells that fit. Two plots, `plateau-1` and `water-edge-1`, are smaller than a cell: no cell has its centre inside (0 of 0, share not defined, unknown). `edge-50` is 1 of 2 cells (50 %) and `edge-65` is 4 of 8 (50 %); the other 16 plots with a cell inside have 0 with data.
  - **In the API (16 Nov 2026):** `POST /evidence` uses the same rule, a cell's centre inside the plot (`read_plot(..., all_touched=False)` in `api/main.py`), and gives the same cells and medians for all 20 plots: `edge-50` 1 cell, −4.6 mm/yr; `edge-65` 4 cells, 0.4 mm/yr; the other 18 unknown.
  - **With the share rule** (`GROUND_MIN_SHARE` 0.5 in `api/main.py`, merged in #11; checked on 25 Nov 2026 by calling `ground()` on the 20 plots with that `api/main.py` and the real `ground.tif`): `edge-50` and `edge-65` stay `measured` (`n_cells` 1 and 4, −4.6 and 0.4 mm/yr), the other 18 stay `unknown`. Both sit **exactly at** the 0.5 threshold, 50 % each, and exactly at it counts as measured: a threshold above 0.5 would turn both `unknown`, and no test plot would be `measured`.
- **Cropland share on the test plots** (26 Nov 2026, G3; `flood.cropland_share`, see *The evidence contract*). `uv run pytest` skips the 54 tests of `api/test_plots.py` unless `data/processed/` holds `hand.tif`, `ground.tif`, `worldcover.tif` and a `flood_gfm.tif` covering 2024 (`pipeline/worldcover.py` builds the third in seconds). With all four and the 10-year flood file, `uv run pytest` gives **94 passed and 6 xfailed** (4 Dec 2026): the xfails are the 6 spring false-alarm plots. On the 2024-only file it gave 70 passed and 4 xfailed (26 Nov, 20 plots). `uv run python api/test_plots.py` prints the table, each flood date followed by its cropland share. Results with the per-date field (26 Nov 2026, the 2024 flood file built 10 Nov, `worldcover.tif` rebuilt on its grid; 70 passed, 4 xfailed):
  - **Spring false alarm** (`polder-1/2/3`, `spring-west-1`): 100 % on every date, 1 to 5 dates per plot (23 Feb, 11 Apr, 30 Apr, 1 May, 5 May, 12 May).
  - **Real Sept 2024 flood:** `flood-pechea-1` 14 Sept 18 %; `flood-pechea-2` 14 Sept 28 %, 21 Sept 0 %; `flood-pechea-3` 21 and 26 Sept 100 %; `flood-north-1` 10 and 21 Sept 100 %. `flood-pechea-3` and `flood-north-1` have no spring date, so their 100 % is the September flood's own: a real flood on cropland scores like the false alarm. The share doesn't separate the two cases plot by plot; only the low values (18 %, 28 %, 0 %) are informative.
  - **Per date against pooled:** on this one-year file they agree (the pooled version gave 18 %, 27 %, 100 %, 100 % on the four flood plots), so pooling didn't distort 2024. On the 10-year file (F6, 27 Nov) pooled is still 18 / 27 / 100 / 100 %, and per date shows what pooling hides: `flood-pechea-2` gains 2018-04-20 and 04-27 at 100 / 98 % next to Sept 2024's 28 / 0 %.
  - **Empty list** where there is no flood date (`floodplain-dry-*`, `water-edge-1`, `manta-wetland-1`) and where flood is `unknown`. `edge-65`: 25 May and 9 Aug, both 0 % (wet, none of it cropland). `flood-and-spring-1` (probe): 1 May, 25 May, 21 Sept, 26 Sept, all 100 %.
  - **On the 10-year file** (F6, 27 Nov 2026, full table in [flood-validation.md](flood-validation.md#the-20-test-plots-on-the-10-year-file-f6-27-nov-2026)): the 2024 dates and shares are unchanged. 11 plots gain dates, all but one (`flood-pechea-2` 2016-10-14, 22 %) in Jan–May, the farmland ones 98–100 % cropland: the spring plots 1–3 each, `flood-north-1` 14. `floodplain-dry-1/2/3` gain 2, 3 and 7 and are now labelled `measured_flood` (4 Dec) until the Sentinel-2 decision; whether these dates are false alarms or real spring floods isn't known. Details in [research/DECISIONS.md](research/DECISIONS.md), decision 3.
- **Flood reference:** recheck EMSR758 and the PAZ outline.
- **HAND:** confirmed on 8 Nov; the tiles open over HTTP.
- **Earth Engine:** measure the EECU-hours of one run (Tasks tab). The dry-date test plus two full 10-year runs must fit the 150 EECU-h/month free tier. Otherwise use 2019–2024.

## Verification
- **Unknown rule:** a plot with no data returns `status: "unknown"`, never a low value. Every layer gets this test when it goes live (terrain's, flood's and ground's are in `api/test_main.py`).
- **Contract:** Pydantic validates every response; tests call `POST /evidence`.
- **Terrain sanity:** known spots give plausible HAND (on 8 Nov: lake 0 m, Danube bank about 1 m, hills about 60 m).
- **Flood, dry-date test:** run on dates with no known flood. Write the allowed false-alarm rate down **before** running. If it fails, change the constants and bump `ALGORITHM_VERSION`. Criteria, fixed on 10 Nov 2026 before any test run:
  - **Dry window 12–25 Sept 2023:** at most **1 %** of land pixels flagged in ≥1 pass. Land means pixels with ≥1 pass that are not JRC permanent water.
  - **Sept 2024 event (12–25 Sept) vs Copernicus EMSR758 AOI03 (Pechea), PRODUCT v1 outline:** recall at ≥1 pass stays **at least 50 %**, so the method can't pass by flagging nothing.
  - **Why 1 %:** it was expected to give about 50 % precision on that event; the measured precision is 22–27 %. Over 10 years per-pass noise still adds up, so the *events* decision below still has to filter single-pass flags.
  - **Spring dry window 20 Apr–5 May 2024** (added 10 Nov 2026 on the lead's review, before running it): at most **1 %** of land pixels flagged in ≥1 pass, same land definition as above. Reason: the September window can't catch spring false alarms on freshly tilled fields. Command: `gfm_score.py 2024-04-20 2024-05-06` (end exclusive). If it fails, the method isn't changed silently; how the report shows dates outside a verified event is decided with the lead.
  - **Spring window on GFM v4, 20 Apr–5 May 2025** (added 24 Nov 2026, before running it): same false-alarm limit and land definition, at most **1 %** of land pixels flagged in ≥1 pass. It asks whether the spring 2024 false alarm repeats in v4; it can't validate v4 (no v4 flood with a reference outline is known), and the history stops before v4, so nothing in it depends on the result. Command: `gfm_score.py 2025-04-20 2025-05-06` (end exclusive).
    - **Dryness check, before the run:** no flood on record in Galați County, and a clear Sentinel-2 image checked by eye.
    - **Dry, above 1 %:** v4 fails the spring test too. It's put down to tilled fields only if the Sentinel-2 images show bare fields where the flags are; otherwise the cause is unknown (v4 also keeps small patches that v3 removed).
    - **Dry, 1 % or less:** it didn't repeat in this window. That doesn't show v4 fixed it: the year, the fields and the soil moisture differ, and there is no v3 run of 2025 to compare with.
    - **Not dry, or the check can't be done:** inconclusive, whatever the percentage.
    - The method isn't changed on this result.
  - Runs and results are logged in [flood-validation.md](flood-validation.md).
  - **10 Nov 2026: passed with v0.2.** The dry rate is 0.92 % and recall is 50.7 %; precision is about 22 %. The margin is thin and comes from 40 configurations tuned on one event, so it is not yet confirmed.
  - **10 Nov 2026: GFM passed the two September criteria without any tuning.** Dry rate 0.09 %, recall 54.7 % (counting flood GFM can't see as missed), precision 27 %. A second event, Botoșani July 2018 (EMSR293, outline from COSMO-SkyMed, an independent radar), gave recall 57–66 % and precision 97–99 %.
  - **11 Nov 2026: GFM fails the spring window.** 9.06 % of land flagged in ≥1 pass against the 1 % limit, almost all of it on 30 Apr and 1 May 2024. The method was not changed to make it pass. What to do about it is in *Open decisions*.
  - **26 Nov 2026: every test re-scored under decision 1a** (no advisory layer = not seen). Galați, the September dry window and the spring window are unchanged, because no 2023 or 2024 scene lacks the layer. Botoșani loses the 2 July 16:00 pass: recall 55–64 % counting flood GFM can't see as missed (was 57–66 %), precision still 97–99 %.
  - **25 Nov 2026: GFM v4 fails the spring 2025 window.** 15.81 % of land flagged in ≥1 pass against the 1 % limit. The cause is unknown: 98 % of the flags lie outside the polder, mostly on green land, so tilled fields don't explain them. The window was checked dry on the polder before the run; the land under the other 98 % was looked at only after it, and water under dense crops wouldn't show. The method was not changed; the history stops before v4 (decision 1b, *Period of the flood history*).
- **Flood validation:** compare with outlines from independent sensors and report precision and recall. Checking only against a Sentinel-1-based map would flatter the result. Done for EMSR758 (Galați: PAZ and COSMO-SkyMed SG) and EMSR293 (Botoșani: COSMO-SkyMed); none of them is Sentinel-1.
- **Fresh clone:** someone outside the team gets it running from the README in 10 minutes.

## Open decisions
- **Segment (gate, 22 Nov):** not decided. It waits for the interview summary; until then the product stays aimed at land buyers.
- **Law option (gate, 22 Nov):** provisional, until the law wording is checked with Simonel at the SAR workshop (26 Nov).
- **Flood dates in the JSON:** for now `flood_dates` lists the **pass dates** that saw water on the plot (see *The evidence contract*). Grouping passes into region-wide **events** (within about 10 days) is still open; with GFM it would be computed from the per-pass bands already in `flood_gfm.tif`, so no new data is needed.
- **False flood dates outside real floods** (under review; the lead researches detection methods on 11 Nov 2026). GFM fails the spring test, so on floodplain farmland `flood_dates` and `flooded_fraction` can include tilled-soil false alarms, and the report can't present every date as a confirmed flood. **27 Nov 2026, the lead approved a Sentinel-2 check, labels only:** each flood date gets "contradicted" (bare soil, no water), "supported" or no label (no clear image), and no date or count is removed, because a flood can drain before the next clear image. It goes into the contract only after the first two steps (F7, F8 in [plan-week4.md](plan-week4.md)), and its rule is agreed before any run. To check:
  - **A verified-event list.** Only pass dates inside a list of confirmed floods (for 2024: 12–25 Sept, EMSR758) count as flood. Other dates are reported separately as unverified, and `flooded_fraction` counts the verified passes only. It needs no new data: the per-pass bands are already in `flood_gfm.tif`. **Not adopted:**
    - The list is kept by hand, which defeats the purpose of an automatic product.
    - It is region-wide, not per plot: inside that window Galați precision was 27 %.
    - A real flood without an EMS activation would land in unverified.
  - **What doesn't remove it:** grouping passes into events (two orbits saw the false alarm on consecutive days) and requiring ≥2 passes (still 2.17 %, and it costs flash-flood recall).
  - **An optical cross-check with Sentinel-2: suggested as part of the fix** (Sover, 27 Nov 2026; approved by the lead as labels only, never removing a date: F7, F8 in [plan-week4.md](plan-week4.md); not built). Radar confuses smooth tilled soil with water; an optical image doesn't (open water against bare soil, e.g. NDWI or MNDWI with the SWIR band). It is how the 30 Apr 2024 false alarm was confirmed: a Sentinel-2 image of 29 April shows bare fields, no water.
    - **What it could do:** for each flood date, look for a clear Sentinel-2 image a few days around it and mark the date "contradicted" (bare soil, no water), "supported" or "no clear image". Tilled fields stay bare for days to weeks, so a near-date image still shows them. It would also decide the `floodplain-dry` test failures (F6, 27 Nov 2026), whose Jan–May dates can't be told from a real flood with our data (see *Known false alarm*).
    - **What it can't do:** remove the false alarm everywhere. Clouds are frequent in spring, and a date without a clear image keeps the farmland caveat (unknown stays unknown, never "no flood"). A real flood can drain within days, so a dry image 3–4 days later doesn't prove there was none: the rule may only drop a date when the gap is short and the image shows bare soil, or it will delete real short floods. Water under crops or trees isn't visible optically. Sentinel-2 starts mid-2015 (2B in 2017), so early years have fewer images.
    - **Cost:** computed once in the pipeline, like `flood_gfm.py`: 946 flood dates × 1–2 nearby images, 3–4 bands each, estimated 1–3 h (not measured), one more stored layer. The API would read one more layer, so reports stay well under a second. Checking at request time instead would add tens of seconds per report, so it shouldn't be done.
    - **Before building it:** a pre-registered rule (the gap, the indices, the thresholds) agreed with the lead before any run, like the earlier criteria; the share of the 946 dates with a clear image, which the catalogue's cloud-cover metadata gives without reading pixels; a contract change to show the result. A first, cheap test: the 12 dates on the three `floodplain-dry` plots.
- **Period of the flood history:** 2015-01-01 – 2025-04-13 (built 27 Nov 2026, F3: 8,543 scenes, 3,619 passes, 946 with flood; **not on the Drive yet**, the Drive still holds the 2024 file; [flood-validation.md](flood-validation.md#full-run)); the answer says so in `period_start`/`period_end`. Until then it was 2024 only. The spring false alarm (above) isn't solved: the lead scheduled the build with a farmland caveat shown next to flood dates. Two rules decided by the lead apply to it:
  - **1a, no advisory layer = not seen** (17 Nov 2026). A missing layer isn't "no warnings": 224 of 9,102 scenes over 2015–2025 have none, none of them in 2022–2024 ([flood-validation.md](flood-validation.md)). `gfm_score.passes()` drops that scene only; its neighbours in the same pass still count. If GFM publishes a missing layer, the next build picks the scene up. Roadmap: a weather-based stand-in for the missing warnings.
  - **1b, one major GFM version** (13 Nov 2026). Layers from different major versions can't be used together, so `flood_gfm.py` stops the history on the day the major version in the catalogue's `processing:version` changes: over this AOI v3.1.0 ends on 13 Apr 2025 and v4.0.0 starts on 14 Apr. `period_end` follows from that, not from a fixed date. Each pass's version, and the algorithms that contributed to all its scenes that counted (`flood_members`; a pass where none counted isn't listed), are in the `gfm_versions` tag of `flood_gfm.tif`; the API contract doesn't change.
- **Flood compute: Earth Engine or local.** Superseded by GFM for now; kept for the fallback. Tuning v0.2 used about 27 % of the 150 EECU-h monthly quota; each interactive evaluate run cost about 0.9 EECU-h. A v0.2 10-year batch probably doesn't fit the quota. The prototype `pipeline/flood_local.py` runs the same method locally:
  - **Data:** Copernicus Data Space GRD scenes (free account), processed with ESA SNAP. That's the same chain Earth Engine uses, so the thresholds in `flood_earthengine.py` are shared.
  - **HAND source:** the local run uses our GLO-30 `hand.tif` instead of MERIT.
  - **Cost:** no quota, but about 1.7 GB of download and a few minutes of SNAP per scene. Only a small AOI crop per scene is kept.
  - **Decision:** made after comparing its output with the Earth Engine v0.2 COG ([flood-validation.md](flood-validation.md)).
- **Baseline for the 10-year batch** (own method only; GFM handles this itself): v0.2 uses one summer-2023 baseline. Over 10 years each event needs a dry baseline outside it, for example the summer of the same or the previous year. Undecided.
- **Orphan flooded passes** (no regional event): show them as "local/unconfirmed" or drop them as noise. The dry-date test decides.
- **Score format (decided 25 Nov 2026 by the lead):** no number. `overall` gives a status for flood, a status for terrain and one status for both, each with its reasons. Ground stays out of it, because it is shown only where it exists. A core layer that is `unknown` gives `incomplete`, never a low value. L7 (28 Nov 2026, contract change) set the values and the shape, and removed `overall.score`:
  - **Values:** `flagged`, `not_flagged` and `incomplete`, for flood, for terrain and for both.
  - **Flood** is flagged when `flood_dates` isn't empty. `cropland_share` is a caveat and never decides.
  - **Terrain** is flagged when the median HAND is 10 m or less (`LOW_HAND_M`), the HAND mask limit of the Earth Engine flood runs (`docs/flood-validation.md`; those used MERIT Hydro 90 m, the API uses GLO-30 HAND, so the limit is carried over, not re-tested). Kept by the team on 1 Dec 2026, knowing it flags 16 of the 20 test plots and about 74 % of the AOI: the floodplain really is low, so the flag is true but doesn't separate plots there. Another limit would have been chosen from our own test data. A flagged terrain reason gives only the plot's height ("the plot lies only 1.7 m above the nearest drainage"), no area-wide figure.
  - **Both:** any `unknown` core layer gives `incomplete`, for that layer and for both, even when the other layer is flagged (that layer still shows its own flag). Else flagged if either is, else `not_flagged`.
- **Likelihood levels (10 Dec 2026, the lead; `likelihood_flood()` and `likelihood_ground()` in `api/main.py`).** The lead asked for classes on 10 Dec, so ground now has speed classes. **They have no published source:** these are starting values chosen by the team, and `docs/research/ground/SYNTHESIS.md` found no verified velocity threshold for EGMS. They say how likely movement is to continue, not that it causes damage or that the plot is safe.
  - **Flood**, from the flood history only: count the calendar years with at least one flood date, over the calendar years the record covers (`period_start.year` to `period_end.year`, 11 today; the website counts "in 3 of 11 years" the same way). `unknown` when flood is; no such year is `low`; a share of at least `FLOOD_HIGH_YEAR_SHARE` (0.25, one year in four) is `high`; else `medium`. Reasons add, without changing the level: a `low` plot at or under `LOW_HAND_M` could still be reached by a flood larger than any on record (or its height is unknown); and how many of the counted years rest only on dates with a `cropland_share` of 0.5 or more (`null` is not counted as cropland), where GFM raises false alarms. `cropland_share` stays a caveat and never decides.
  - **Ground**, from the absolute velocity (sinking and rising both count): `unknown` when ground is; up to `GROUND_LOW_MM_YR` (2.0) `low`; up to `GROUND_MEDIUM_MM_YR` (5.0) `medium`; above `high`. A rate of 0.0 reads "no movement measured".
  - **How the values were chosen:** measured on 10 Dec 2026 on 300 random squares of about 0.8 ha in the area: 130 unknown; of the 170 measured, 58 had no flood year, 82 had 1 – 2 and 30 had 3 or more. Of the 41,181 `ground.tif` cells, 81 % are within 2 mm/yr, 16 % are 2 – 5 and 3 % are above 5.
- **Location card: distances and verdicts (5 Dec 2026; the lead accepted the starting values and the choices below on 5 Dec).** Shape and rules: *The evidence contract → Location fields*. `pipeline/location.py`, `Nearest`/`Location` and the constants in `api/main.py`.
  - **Thresholds** (km): residential flagged at town over 25, main road over 3, food over 5; industrial flagged at settlement under 0.5, main road over 5, town over 30. Starting values, not tested against our own plots, so they stay named constants the lead can change. "Town" is 10,000 inhabitants (`TOWN_MIN_POP`), as the OSM `population` tag says; a city or town with no tag counts as a settlement, never with an invented population.
  - **Search radius and buffer: 50 km** (the lead, 5 Dec, replacing the first 30 km): the pipeline downloads the AOI + 50 km, and a plot is searched out to 50 km, so the AOI edge never cuts a search short. Why 50: every plot in the AOI is under 39 km from a Romanian town of 10,000+, so a town is always found and the real distance is reported and judged, instead of a 30 km cut-off turning far plots into `incomplete`. Nothing mapped within 50 km is still `null` and `incomplete`.
  - **Only Romanian towns count as "town"** (the lead, 5 Dec): the buffer reaches Ukraine and Moldova, and Reni, Izmail or Cahul are across the Danube or the Prut, not places a buyer in Galați County can use. The Overpass query also lists the ids of the cities and towns inside the Romania boundary, and `location.py` keeps only those as `town`. Villages across the border stay `settlement`: homes are homes.
  - **A settlement is one OSM point.** "Industrial: too close to homes" is therefore measured to the village or town centre, and a plot inside a large village can read 1 or 2 km away. The label says "village or town centre". Residential areas as polygons would fix it, and are not built.
  - **No population within a radius** (left for later): OSM `population` tags are missing on many villages, so a sum would be a lower bound and would have to stay `unknown`. "Crowded" is judged from the distance to the nearest settlement. To add with the INS 2021 census once its terms are checked.
  - **Data:** one Overpass query, ODbL, so the site must credit "© OpenStreetMap contributors" (task 7 of the website team). `location.json` is GeoJSON rather than GeoPackage (stdlib `json`, no extra reader); the API adds one dependency, `shapely`, for plot-to-line distances. An Overpass answer with a `remark` (timeout, memory) isn't saved, so a failed download can't become "none mapped".
  - **Not decided:** road distance or travel time instead of straight line (needs a routing engine and its data); railway and station decide nothing yet.
- **Solar track (10 Dec 2026; the lead chose to build it after the feature freeze and accepted the 10 %, 5 km and 5 km limits).** For ground-mounted parks of about 1 ha and up, not home panels. Shape: *The evidence contract → Solar fields*.
  - **What makes a good plot:** flat or gently south-facing, near the grid and a road, dry, about 1 – 2 ha per MWp, on low-value land outside protected areas ([IFC guide](https://documents1.worldbank.org/curated/en/690161467992462412/pdf/99396-WP-Box393199B-PUBLIC-IFC-Solar-Report-Web-08-05.pdf), 2015, chapter 6).
  - **The limits are starting values with no published source**, picked after looking at the solar parks mapped in OpenStreetMap around the area, so that comparison doesn't validate them. Parks of 2 ha or more against random open land: steepest tenth over 10 %: 1 of 19 against 20 %; high-voltage line over 5 km: 2 of 14 against 35 %; main road over 5 km: 1 of 14 against 35 %. Few parks, many on flatter land outside the area. (Slopes measured on a 30 m EPSG:3035 grid, the line share on 400 random plots through the API.)
  - **The 5 % water limit was added while building, and the lead hasn't confirmed it:** the elevation model is flat on water, so a lake read as good land.
  - **The law** (read 10 Dec 2026; **to be confirmed by Miriam**): [Law 18/1991](https://legislatie.just.ro/Public/DetaliiDocument/1459) art. 92 (2) j) allows solar parks on class III – V farmland outside built-up areas, up to 50 ha; art. 92 (3) leaves class I and II out. [Law 254/2022](https://legislatie.just.ro/Public/DetaliiDocument/257727), which added it, ends on 31 Dec 2026. An extension of the route without a zoning plan to 2028 was reportedly voted on 9 Dec 2026 and not yet promulgated (one sponsored article). So no date is shown to users.
  - **Sunshine isn't judged:** PVGIS gives 1,256 – 1,291 kWh per kWp a year at six points across the area, under 3 % apart. No live PVGIS call: the same answer everywhere, and it would send the user's plot to a third party.
  - **Why high-voltage lines only:** Romania's 20 kV lines, where small parks often connect, are almost unmapped in OpenStreetMap. A far line is therefore weak evidence, and the website says so.
  - **Not built:** protected areas (Natura 2000, EEA, CC BY 4.0: the EEA's site was down on 10 Dec 2026; OpenStreetMap's are incomplete here), trees and buildings on the plot, shade, soil class (no open data found), free grid capacity.

## Skipped until needed
PostGIS, accounts, payments, cadastral ID lookup, more regions, road distance (routing), residential areas as polygons, INS census population, ML. ML is a stretch goal only if everything else is finished.

**Cut first if time runs short:**
1. map overlays of the layers
2. TiTiler
3. the per-layer verdicts display (flood, terrain)
