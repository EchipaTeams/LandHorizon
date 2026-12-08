# Would slope and roughness say anything about plots whose ground is unknown?

Date: 8 Dec 2026. Measured, not decided: decisions live in [architecture.md](../../architecture.md). The two earlier ideas are in [ground-nearby.md](ground-nearby.md) (Ortho cells around the plot) and [ground-calibrated.md](ground-calibrated.md) (Calibrated points inside it). Both failed their pass marks.

Script: `uv run python checks/slope/slope.py` (`--seed 0`, the default). Data: Copernicus DEM GLO-30 (the open COGs on AWS, the same tiles `pipeline/hand.py` reads for HAND), plus `ground.tif` and `worldcover.tif` as in the earlier checks. The first run reads the AOI window of two tiles over HTTP (about 20 s) and caches the warped DEM, about 21 MB, in `checks/slope/run/`.

**Slope is not ground motion.** This check changes nothing in the API or the contract. Where EGMS has no reliable measurement, `ground.status` stays `unknown` and `velocity_mm_yr` stays `null`. The only question is whether a separate, labelled context line would say something useful about those plots.

## Method
The definitions were fixed in the script's docstring on 7 Dec 2026, before the first run. They are committed unchanged in the branch's first commit.
- **DEM:** GLO-30, warped to EPSG:3035 at 30 m (bilinear), over `ground.tif`'s extent.
- **Slope:** degrees per pixel, from `np.gradient` at 30 m spacing (central differences).
- **Roughness:** standard deviation of the DEM over the 3×3 pixels (90 m) around each pixel, in metres.
- **Plot:** the pixels whose centre is inside it (the EGMS rule, as in the API). A plot's slope is the median over those pixels; its steepest part is the 90th percentile.
- **Plots:** the 29 sample plots, reported separately because they were chosen by hand, and **the same 500 random cropland squares as the two earlier checks** (same function, same seed). `unknown` means the API's rule on Ortho (`ground.tif`).
- **Sloping:** a median slope of at least 5°. **This is our own provisional line.** The ground research found no published slope threshold for this terrain ([SYNTHESIS.md](SYNTHESIS.md), section 6), so it must not be quoted as a source. The script also reports 2° and 10°, for context only.
- **Pass mark, proposed before the run (not agreed with the lead):** at least 20 % of the unknown cropland squares are sloping. Below that, the line would say "flat" for four plots in five.

### Review changes (8 Dec 2026, before seeds 1 and 2)
None of these changes a definition or the pass mark. Seed 0 prints the same numbers before and after them.
- **Roughness at the grid's edge:** `np.roll` wrapped the opposite edge into the 3×3 window of edge pixels. The window is now padded with NaN, so edge pixels have no roughness. No plot or square lies on the edge.
- **A square with no DEM pixel** would have crashed the run (`{**None}`). Such a square is now left out and counted. None was left out in seeds 0 to 2.
- **The size breakdown** paired squares with their results by position (`zip`), which would misalign once a square is left out. Each result now carries its own area.
- **`self_check`** asserted only that roughness is above 0. It now asserts the exact value of a 10 % ramp along x and along y (5.71°, √6 m), and NaN roughness at the edge.
- **Docstring:** the first run reads tile windows and caches only the warped DEM, rather than downloading two 25 MB tiles.
- **Checked and correct:** the slope formula (30 m spacing on a 30 m EPSG:3035 grid), the inside rule (`all_touched=False`, the same as `checks/ground_nearby/nearby.py` and the API), and the tile names (`Copernicus_DSM_COG_10_N45_00_E027/E028`, the two 1° tiles holding the AOI).

## Results

Unknown cropland squares, median slope over each square:

| Seed | Unknown squares | ≥ 2° | ≥ 3° | ≥ 4° | **≥ 5°** | ≥ 10° | Median, p50 / p95 |
|---|---|---|---|---|---|---|---|
| 0 | 497 of 500 | 101 (20 %) | 73 (15 %) | 42 (8 %) | **21 (4 %)** | 0 | 0.5° / 4.8° |
| 1 | 498 of 500 | 100 (20 %) | 64 (13 %) | 34 (7 %) | **18 (4 %)** | 0 | 0.4° / 4.4° |
| 2 | 499 of 500 | 125 (25 %) | 78 (16 %) | 42 (8 %) | **16 (3 %)** | 0 | 0.5° / 4.7° |

The 3° and 4° columns come from a one-off count outside the script. The script prints only 2°, 5° and 10°.

- **Size makes little difference.** Sloping squares (≥ 5°) by size: 2 of 114, 10 of 175 and 9 of 208 (1–3, 3–6 and 6–10 ha, seed 0). Seeds 1 and 2 are similar: 2–6 % in every size group.
- **Roughness follows slope.** The median square has 0.2 m and the 95th percentile about 2 m, in all seeds.
- **For comparison, the whole DEM grid** has a median slope of 0.8° and a 95th percentile of 8.7°: the cropland squares are flatter than the area as a whole.

Sample plots (29; 27 are unknown for ground):

| Plot | Ground | Pixels | Slope, median | Slope, p90 | Roughness, m |
|---|---|---|---|---|---|
| `edge-40` | unknown | 8 | 12.8° | 14.8° | 5.7 |
| `edge-50` | measured | 22 | 7.3° | 9.1° | 3.0 |
| `edge-65` | measured | 85 | 6.2° | 10.0° | 2.7 |
| `plateau-2` | unknown | 50 | 5.6° | 6.3° | 2.4 |
| `plateau-1` | unknown | 6 | 2.5° | 2.6° | 1.0 |
| `water-edge-1` | unknown | 6 | 1.5° | 1.9° | 0.6 |
| `plateau-3` | unknown | 84 | 1.4° | 3.9° | 0.6 |
| the other 22 | unknown | 7–1 114 | 0.0–0.5° | 0.0–8.1° | 0.0–0.2 |

- **2 of the 27 unknown sample plots slope at least 5°** (`edge-40`, `plateau-2`, 7 %). The two plots Ortho measures, `edge-50` and `edge-65`, slope too.
- **Every flood, polder and floodplain plot is under 0.5°.** `lake-bratesh-1` and `manta-wetland-1` read 0.0°, because the DEM is flat over water. `danube-bank-1` has a median of 0.0° but a p90 of 8.1°: the bank is a thin steep strip beside flat water.

## Pass mark

| Mark | Needed | Result (seeds 0–2) | |
|---|---|---|---|
| Unknown cropland squares with median slope ≥ 5° | ≥ 20 % | 3–4 % | **fail** |

## Does the 5° line decide the result?
Yes. This is reported here, not used to change the mark.
- **At 2°, the share is 20 %, 20 % and 25 %** (seeds 0–2). That would just reach the 20 % bar in every seed, two of them by a single square or two (101 of 497, 100 of 498).
- **At 3° and 4°, it is 13–16 % and 7–8 %:** a fail either way. **At 10°, no square in any seed.**
- **Why this doesn't turn into a pass.** The 5° line was set before the run. Moving it to 2° after seeing the result is what Matei's rule forbids. 2° is also a very gentle slope (about 3.5 m over 100 m), and no published threshold gives it a meaning for this terrain. A line at 2° would need its own justification, written as a new criterion and agreed before any run. It is not proposed here.

## Landslide susceptibility: RO-RISK sample on Mendeley Data (coverage and licence only)
Read on 8 Dec 2026 from the dataset page (https://data.mendeley.com/datasets/43w5b8sng7/1) and Mendeley's public API for it. Nothing was downloaded or built.
- **What it is:** "Sample (unprocessed) of the landslide susceptibility map of Romania corresponding to AU3c (the Moldavian Plateau)". By Bălteanu, Micu, Jurchescu, Sima, Kucsicsa and Margarint (as Mendeley spells it), published 16 Sep 2020, version 1, DOI 10.17632/43w5b8sng7.1. It is linked to the Geomorphology article "National-scale landslide susceptibility map of Romania in a European methodological framework" (doi 10.1016/j.geomorph.2020.107432).
- **Licence:** CC0 1.0 (Public Domain Dedication), stated on the page and in the API.
- **Resolution:** not stated on the page or in the API.
- **Coverage of the AOI (lon 27.5–28.25, lat 45.35–45.85):** not stated. The page names only "Analysis Unit 3c (AU3c, i.e. the Moldavian Plateau)". It gives no counties, no bounding box and no mention of Galați. Whether the AOI's plateau part lies in AU3c is therefore **not known**. The only way to tell is to open the one file, `Lsl_Suscept_Map_Ro_AU3c.rar` (9.2 MB, RAR), which this task did not do.
- **Method, as stated:** "a mixed statistic-heuristic approach in form of a Spatial Multi-Criteria Evaluation (SMCE) procedure integrating both landslide information and expert knowledge". The input factors are not listed on the page.
- **A different hazard.** Landslide susceptibility says where slides and flows are likely. It does not measure whether the ground moves, so it couldn't stand in for EGMS any more than slope can. The ground research put landslide data out of scope after the 22 Nov gate ([SYNTHESIS.md](SYNTHESIS.md), section 6). Its regional scale would also need the same caution ELSUS states about local use.

## Reading
- **By the proposed mark, a slope line isn't recommended.** About 1 unknown cropland plot in 25 slopes at least 5°, in every seed. A slope line would say "flat" for 24 plots in 25.
- **Slope doesn't help for the flat farmland where most unknown plots are.** The plots where ground is unknown are mostly in the floodplain and on flat cropland (under 0.5°). The few sloping ones are plateau edges, where EGMS already measures some plots.
- **What this doesn't show:** it doesn't show slope is useless on the plateau. It doesn't test slope against any hazard. It isn't a statement about landslides.

## Limits
- One area (Galați), one DEM. GLO-30 is a surface model: trees, buildings and embankments add slope at field edges. The 30 m bilinear warp smooths small features.
- No published slope threshold for this terrain. The 5° line and the 20 % bar are our own, and not agreed with the lead.
- The sample plots were chosen by hand, mostly to test flood. The random squares are not real parcels, as in the earlier checks.
- WorldCover is a 2021 map; its cropland accuracy around Galați hasn't been checked.
- If slope were ever shown, the Copernicus DEM's own licence terms and attribution wording would need to be copied from its licence page. They aren't repeated here.
