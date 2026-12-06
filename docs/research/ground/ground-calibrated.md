# Do Calibrated points fill the unknown plots? (better ground motion, step 2)

Date: 5 Dec 2026. Measured, not decided: decisions live in [architecture.md](../../architecture.md). Step 1 (Ortho cells nearby) is in [ground-nearby.md](ground-nearby.md).

Script: `uv run python checks/ground_calibrated/calibrated.py` (`--seed 0`, the default). Data: EGMS Calibrated (L2b), release 2020-2025 v1, downloaded by hand from EGMS Explorer into `data/raw/egms_l2b/` (14 burst zips, about 3.4 GB of CSV), plus the ESA burst footprints of tracks 58 and 109 (CDSE Bursts catalogue); `ground.tif` and `worldcover.tif` as in step 1. The first run reads the CSVs in about 1.5 min and caches the columns it uses in `run/`; later runs take about 10 s.

## Method
Fixed in the script's docstring on 4 Dec 2026, before any L2b file was opened.
- **Tracks:** ascending 58 and descending 109 are kept apart throughout. `mean_velocity` is along the line of sight (LOS), not vertical, and is never converted.
- **Covered:** a plot is covered by a track only if it lies wholly inside the union of that track's burst footprints. A plot outside is "not covered", never "0 points".
- **Inside / deep:** points inside the plot; "deep" = at least 15 m from the edge (point positions are good to about 8–12 m).
- **Unknown:** the API's rule on Ortho (`ground.tif`), as in step 1.
- **Plots:** the 29 sample plots, and **the same 500 random cropland squares as step 1** (same generator and seed; the geometries were checked identical).
- **Pass mark for option A, proposed before the run; agreed by the lead (Matei) on 5 Dec 2026, asked before the run:** at least 30 % of the unknown cropland squares covered by a track have 3 or more deep points on at least one track.

Checks on the data. The script reads `easting`/`northing` as EPSG:3035 (from `ground.py`) and does not check it; the coordinate check below was a one-off run outside the script.
- **Coordinates (one-off, not in the script):** `easting`/`northing` are EPSG:3035. The file's own lat/lon, projected, land within 0.07 m of them.
- **Footprints:** the zips' XML has none, and EGMS burst numbers aren't ESA's, so each file was matched to the ESA footprint holding most of its points. 10 files sit 99–100 % inside one footprint. The other 4 (`058_0266_IW2`, `058_0269_IW1`, `058_0270_IW1`, `109_0802_IW2`) match none and have **no point in the AOI**, so they are left out. The script stops if a file without a footprint ever does reach the AOI.
- **Files used (EGMS burst → ESA burst footprint):** track 58 ascending: `0267_IW1` → 122699 IW1, `0267_IW2` → 122699 IW2, `0268_IW1` → 122700 IW1, `0268_IW2` → 122700 IW2, `0269_IW2` → 122701 IW2, `0270_IW2` → 122702 IW2. Track 109 descending: `0802_IW1` → 232778, `0803_IW1` → 232779, `0804_IW1` → 232780, `0805_IW1` → 232781 (all IW1). All are release 2020-2025, version 1, VV.
- **Duplicates:** no pid appears in two files. 15 369 (track 58) and 12 165 (track 109) points repeat an exact position in a burst overlap and are counted once.
- **Points left:** 1 166 183 on track 58, 1 053 870 on track 109.

## How many unknown plots get points

| Group | Track | Covered | ≥ 1 inside | ≥ 3 inside | ≥ 1 deep | ≥ 3 deep |
|---|---|---|---|---|---|---|
| Unknown sample plots (27 of 29) | 58 asc | 27 (100 %) | 3 (11 %) | 3 (11 %) | 3 (11 %) | 3 (11 %) |
| | 109 desc | 27 (100 %) | 4 (15 %) | 3 (11 %) | 3 (11 %) | 2 (7 %) |
| Unknown cropland squares (497 of 500) | 58 asc | 497 (100 %) | 14 (3 %) | 9 (2 %) | 11 (2 %) | 5 (1 %) |
| | 109 desc | 497 (100 %) | 10 (2 %) | 8 (2 %) | 6 (1 %) | 6 (1 %) |

- **Every square is covered by both tracks.** The gap is not coverage: inside the footprints, the fields simply return almost no points.
- **9 of 497 unknown squares (2 %) get 3 deep points on at least one track.** Seeds 1 and 2: 8 of 498 and 10 of 499, also 2 %.
- **Size matters little, and only at the top end:** at seed 0, 1 of 114 (1–3 ha), 0 of 175 (3–6 ha) and 8 of 208 (6–10 ha) pass.
- **Against Ortho, plot by plot.** The 29 sample plots are all covered by both tracks. The ones with any L2b point:

| Plot | Ortho cells with data, of inside | Status | 58 asc: inside / deep | 109 desc: inside / deep |
|---|---|---|---|---|
| `danube-bank-1` | 8 of 79 | unknown | 150 / 104 | 114 / 69 |
| `edge-65` | 4 of 8 | measured | 15 / 13 | 12 / 8 |
| `edge-50` | 1 of 2 | measured | 3 / 2 | 2 / 1 |
| `plateau-2` | 0 of 4 | unknown | 0 / 0 | 5 / 4 |
| `flood-pechea-4` | 0 of 25 | unknown | 4 / 4 | 1 / 1 |
| `never-flooded-1` | 0 of 2 | unknown | 3 / 3 | 0 / 0 |
| `plateau-1` | 0 of 0 | unknown | 0 / 0 | 3 / 0 |

  The other 22 plots, all unknown, have no L2b point on either track: every flood, polder and floodplain plot. `danube-bank-1`'s points sit mostly on built-up land and water per WorldCover. The two plots Ortho measures get points too.

## What the points sit on
Points inside the unknown plots, seed 0. A point is counted once per plot it falls in.

| | Cropland squares, 58 asc | Cropland squares, 109 desc | Sample plots, 58 asc | Sample plots, 109 desc |
|---|---|---|---|---|
| Points | 101 | 220 | 157 | 123 |
| WorldCover under the point | cropland 81 %, built-up 10 %, grass 5 % | cropland 65 %, grass 25 %, tree 7 % | built-up 76 %, water 15 % | built-up 80 %, water 12 % |
| temporal_coherence p5 / p50 / p95 | 0.48 / 0.66 / 0.86 | 0.59 / 0.81 / 0.92 | 0.56 / 0.67 / 0.91 | 0.56 / 0.72 / 0.87 |
| mean_velocity, LOS, mm/yr, p5 / p50 / p95 | −3.3 / −0.3 / +0.8 | −3.3 / +0.0 / +1.2 | −4.5 / −0.9 / +3.4 | −3.5 / −0.8 / +1.9 |
| mean_velocity_std, mm/yr, p50 | 0.2 | 0.1 | 0.2 | 0.2 |

- **On the cropland squares most points do sit on cropland pixels,** unlike step 1's nearby cells. They are few, and WorldCover's 10 m class doesn't say what reflects (a farm track, a ditch, a shed may sit inside a cropland pixel).
- **Many points have coherence below 0.7,** the level at which EGMS states its 0.7 mm/yr precision ([thresholds-uncertainty.md](thresholds-uncertainty.md), claim 4).
- **`mp_type`** is 0 for 89 % of all points; the rest carry numbers from 831 to 10941. Their meaning wasn't checked, so nothing here relies on it.

## Pass mark

| Mark | Needed | Result (seeds 0–2) | |
|---|---|---|---|
| Unknown cropland squares with ≥ 3 deep points on a track | ≥ 30 % | 2 % | **fail** |

## Reading
- **Option A (L2b points inside the plot) would turn about 1 unknown cropland plot in 50 into one with a few points.** It is not coverage that fails: both tracks cover every square, but fields give almost no stable reflectors.
- **By the agreed mark, A isn't recommended.** The result is far from any bar near it: even "1 point anywhere inside, either track" reaches only 19 of 497 unknown squares (4 %).
- **Calibrated reaches more fields than Ortho, but both reach very few.** L2b gives any point, on either track, to 22 of 500 squares; Ortho gives any inside cell with data to 9 of 500 (step 1). This is a measurement for this AOI only, and it doesn't source the "Calibrated is denser" claim that [SYNTHESIS.md](SYNTHESIS.md) flags.

## What showing line-of-sight values would mean
This is a sketch for the joint recommendation, not a proposal: by the numbers above, it would apply to about 1 unknown cropland plot in 50.

**For a user.** A Calibrated value is motion along the satellite's line of sight, not up or down. On a typical point here (one-off run outside the script: the `los_*` columns, medians of the first 20 000 points of one file per track):

| Track | los_east | los_north | los_up | Incidence |
|---|---|---|---|---|
| 58 ascending | −0.62 | −0.11 | 0.78 | 38° |
| 109 descending | +0.55 | −0.11 | 0.83 | 34° |

- **The same ground motion reads differently on each track.** Pure sinking shows on both, at about 0.8 of its size. Pure east–west motion shows with opposite signs. So one plot can read "−1.5" on one track and "+0.5" on the other with nothing wrong.
- **What a user could be told:** "moving towards / away from the satellite, X mm/yr, ascending pass", one line per track, with the number of points. Not "sinking X mm/yr".
- **Turning a value into vertical motion** (LOS ÷ los_up) assumes there is no horizontal motion. That would have to be said every time it's shown. Ortho already does this properly, from both tracks together, which is why the API uses it.
- **Many points are less reliable than the stated precision.** EGMS states 0.7 mm/yr only above coherence 0.7, and on the cropland squares the median is 0.66 (ascending) and 0.81 (descending). A coherence floor would remove part of the already few points.

**For the contract.** None of this changes `Ground` (`status`, `velocity_mm_yr`, `n_cells`, `release`): the Ortho answer stays as it is, and LOS never goes into `velocity_mm_yr`. An addition would be a new, optional block, for example a list with one entry per track: `track`, `direction`, `covered`, `n_points`, `los_velocity_mm_yr` (median of the points), `coherence_median`, `release`. It would need:
- **A point-to-plot rule:** points at least 15 m inside the edge, at least 3 of them (the pass mark's rule), and possibly a coherence floor. Below that the track's entry is `unknown`, never 0.
- **Per-track handling:** never averaged across tracks, never one combined number, and "not covered" kept apart from "no points".
- **No effect on `overall` or the plot's ground status:** a few points on a field don't make the plot measured.
- **Pipeline and size:** about 2.2 million points in the 10 files used (both tracks, much of it outside the AOI), delivered as about 3.4 GB of CSV. A new point layer would have to be built from them, with only these columns, stored, read per request and kept in step with the Ortho release.
- **Frontend:** a new line in the report, and Misu and Sara regenerate their types (an additive contract change).

## Limits
- One area (Galați), one release, two tracks (one per direction; other tracks may cross the AOI and weren't downloaded).
- The ESA footprints are from the CDSE catalogue (Sept 2024), matched to the EGMS files by where their points fall, not by an ID.
- "Covered" is tested on the plot's edge every 10 m and on a 10 m grid inside it, not as an exact polygon test (no shapely).
- The random squares are not real parcels, as in step 1. The sample plots were chosen by hand, mostly to test flood.
- WorldCover is a 2021 map; its cropland accuracy around Galați hasn't been checked.
