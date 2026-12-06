# Flood validation log

What was run and what came out. The decisions and pass criteria live in [architecture.md](architecture.md#verification). This file only records measurements.

Reference: Copernicus EMS **EMSR758 AOI03 (Pechea)**, Sept 2024 floods. It has two outlines:
- **PRODUCT v1** (16 Sept): riverine flood, 867 ha. Mapped from **PAZ** (X-band radar, 15 Sept 2024 15:59 UTC, 3 m).
- **MONIT01 v1** (18 Sept): flash flood, 427 ha. Mapped from **COSMO-SkyMed Second Generation** (X-band radar, 17 Sept 2024 16:13 UTC, 3 m).

Neither is Sentinel-1 (the pre-event image is Sentinel-2, 24 Aug 2024), so the Galați scores are against independent references and aren't flattered. Sensors as printed on the EMS map PDFs inside the zips.

The files are in `data/raw/reference/`, which is gitignored. All scores are computed only inside the EMS area of interest.

## Facts about the pilot AOI
- **Sentinel-1 relative orbits** over `AOI`: 36, 58, 109, 131.
- **Passes in the 12–25 Sept 2024 window:**

  | Orbit | Direction | Date |
  |---|---|---|
  | 109 | descending | 14 Sept |
  | 131 | ascending | 15 Sept |
  | 36 | descending | 21 Sept |
  | 58 | ascending | 22 Sept |

  Most pixels see 3 of these passes; a strip where two orbits overlap sees all 4. The flash flood was visible on 14–15 Sept and had mostly drained by 21–22 Sept, so requiring several passes to agree throws away real flooding.
- **Compute per 13-day event export:**
  - v0.1: 898.7 EECU-seconds, about 0.25 EECU-h
  - v0.2: 3,754.2 EECU-seconds, about 1.04 EECU-h, so **4.2× v0.1**. That's mostly the 30 m focal median on every pass, plus VH doubling the bands.
  - Scaled the same way, a v0.2 10-year run could exceed the 150 EECU-h monthly quota. Measure one full year before the batch; a cheaper speckle filter or the 2019–2024 fallback may be needed.

## v0.1 (placeholder thresholds), 9 Nov 2026
Settings: VV < −18 dB, more than 3 dB below baseline, JRC occurrence ≤ 80 %, baseline 1 Jun–1 Sep 2023, no speckle filter.

| Flooded in | Predicted | Precision (PRODUCT) | Recall (PRODUCT) | Precision (MONIT01) | Recall (MONIT01) |
|---|---|---|---|---|---|
| ≥1 pass | 6,814 ha | 7.8 % | 61.0 % | 4.6 % | 72.9 % |
| ≥2 passes | 1,280 ha | 19.0 % | 28.1 % | 14.2 % | 42.5 % |
| ≥3 passes | 106 ha | 63.5 % | 7.8 % | 50.0 % | 12.5 % |

Flag rate at ≥1 pass is 61–73 % inside the EMS outlines and 11 % outside them. The signal is real but buried in false alarms. These cluster on farmland parcels, which fits harvested or bare fields compared with a summer baseline.

## Tuning runs
Dry window: 12–25 Sept 2023. Event window: 12–25 Sept 2024, scored against PRODUCT. All runs use `flood_earthengine.py --evaluate`.

| Run | Change | Dry flagged ≥1 | Event recall ≥1 | Event precision ≥1 |
|---|---|---|---|---|
| 0 | v0.1 as is (summer-2023 baseline, no filter) | 11.85 % | 61.0 % | 7.8 % |
| A | same-season baseline 15 Aug–31 Oct 2022 | 10.52 % | 56.2 % | 7.6 % |
| B1 | speckle 30 m | 3.45 % | 55.2 % | 12.7 % |
| B2 | speckle 50 m | 2.16 % | 51.4 % | 14.6 % |
| B3 | speckle 30 m + same-season baseline | 2.67 % | 50.0 % | 12.5 % |
| B4 | speckle 50 m + same-season baseline | 1.59 % | 46.0 % | 14.3 % |
| C1 | speckle 30 m, drop −4 dB | 1.95 % | 51.8 % | 12.6 % |
| C2 | speckle 30 m, drop −5 dB | 0.95 % | 46.6 % | 12.6 % |
| C3 | speckle 30 m, water −20 dB | 0.70 % | 37.1 % | 33.8 % |
| C4 | speckle 50 m, drop −4 dB | 1.07 % | 47.8 % | 14.4 % |
| D1 | speckle 30 m, HAND ≤ 15 m | 2.11 % | 54.6 % | 18.9 % |
| D2 | speckle 30 m, HAND ≤ 10 m | 1.91 % | 54.6 % | 22.1 % |
| E1 | speckle 30 m, HAND ≤ 10 m, drop −4 dB | **1.11 %** | **51.2 %** | 21.9 % |
| E2 | speckle 30 m, HAND ≤ 10 m, drop −4.5 dB | **0.80 %** | **48.9 %** | 21.7 % |
| E3 | speckle 30 m, HAND ≤ 15 m, drop −4.5 dB | 0.88 % | 48.9 % | 18.5 % |
| E4 | speckle 30 m, HAND ≤ 10 m, water −19 dB | 0.95 % | 46.3 % | 32.1 % |

| F1 | E1 + VH < −22 dB | 1.08 % | 51.2 % | 21.9 % |
| **F2** | **E1 + VH < −24 dB → v0.2** | **0.92 %** | **50.7 %** | **22.1 %** |
| F3 | E1 + VH < −26 dB | 0.62 % | 48.2 % | 22.8 % |
| F4 | D2 + VH < −24 dB (drop −3 dB) | 1.60 % | 54.0 % | 22.4 % |

Unless stated, runs use the summer-2023 baseline, water −18 dB and drop −3 dB. HAND comes from MERIT Hydro (`hnd`, 90 m). There were 41 runs at about 30 s each. They are interactive computations, not export tasks, so they don't appear in the Tasks list. The quota dashboard read 6.64 % of 150 EECU-h on 10 Nov 2026 and didn't change after the last 9 runs. The cost per evaluate run is therefore not measured yet.

### Result, 10 Nov 2026: no configuration passes both criteria
- **Closest misses:** E1 fails the dry limit by 0.11 points, and E2 misses recall by 1.1 points. The criteria stay as written, so v0.2 is **not** locked in and the constants stay at v0.1.
- **Speckle is the main source of false alarms.** A 30 m focal median cuts the dry rate from 11.9 % to 3.5 % for a small loss of recall. The same-season baseline helps only a little and costs recall, so harvested fields are a smaller factor than first assumed.
- **HAND mostly removes event-window false alarms on high farmland.** It nearly triples precision but barely moves the dry rate, so the remaining dry false alarms lie low in the floodplain.
- **Precision is stuck around 20–30 %, not the ~50 % the 1 % limit implied.** Inside the EMS area, the event window flags far more non-reference land than the dry window does. Either storm-wet fields count as false alarms against EMS's outline, or the EMS outline (1:25,000, 576 m² minimum mapping unit) is incomplete. **Untested hypothesis:** neither explanation has been checked.
- **Overfitting risk:** every choice was tuned on one event and one dry window. Any final setting needs a second event before it's trusted.
- **Possible next steps** (team decision):
  - add VH polarisation (better for water vs. bare soil)
  - a second validation event
  - a second dry window to see how much the 1 % varies year to year

### Result 2, 10 Nov 2026: F2 passes and becomes v0.2
- **Settings:** speckle 30 m, VV < −18 dB, drop −4 dB, VH < −24 dB, HAND ≤ 10 m. Dry rate 0.92 % (limit 1 %), recall 50.7 % (limit 50 %), precision 22 %.
- **Confirmed on the exported v0.2 COG** (local check, same numbers as `--evaluate`):
  - vs PRODUCT: precision 22.1 %, recall 50.7 %
  - vs MONIT01: precision 13.8 %, recall 64.5 %
  - flag rate: 51–65 % inside the outlines, 2.8–3.1 % outside (v0.1: 11 %)
  - The leftover false alarms are compact clusters on the north-western farmland, not scattered speckle.
- **VH helps only a little.** At −24 dB it removes about a sixth of the remaining dry false alarms for 0.5 points of recall.
- **The margin is thin.** It passes by 0.08 and 0.7 points, after 41 configurations tuned on one event and one dry window. Before the 10-year batch, check it on a second dry window and a second flood event. If either fails, report it; don't retune quietly.

## Local pipeline (flood_local.py), 10 Nov 2026: not finished
The local prototype downloads scenes from the Copernicus Data Space and processes them with ESA SNAP.
- **What works:** SNAP processing of real scenes (2 of 34 cached), on the same 10 m grid as the Earth Engine export, with plausible values (VV median −9.4 dB, VH −17.5 dB on the first scene).
- **Why it stopped:** at about 2 MB/s a full event plus baseline is 6–10 hours of downloading. The run was paused when GFM (below) turned out to be the better option.
- **Status:** kept as a fallback; no scores yet.

## Copernicus GFM, 10 Nov 2026
GFM (CEMS Global Flood Monitoring) publishes a flood map for every Sentinel-1 pass, made by an ensemble of three algorithms, plus an exclusion mask and a reference water mask. `pipeline/gfm_score.py` reads it from the EODC STAC catalogue and scores it exactly like our own method:
- **Same grid:** UTM 35N, 10 m.
- **Same land definition:** not JRC permanent water above 80 %.
- **Same windows and references.**
- **Unknown pixels:** where GFM excludes a pixel or has no data, it doesn't count as a pass, so the pixel stays unknown.

GFM was **not tuned** on any of this data, so unlike v0.2, these are out-of-sample results.

### Galați: the pre-registered criteria
| | v0.2 (EE) | GFM | Criterion |
|---|---|---|---|
| Dry window 12–25 Sept 2023, land flagged ≥1 pass | 0.92 % | **0.09 %** | ≤ 1 % |
| Sept 2024 vs EMSR758 PRODUCT, recall ≥1 pass | 50.7 % | **58.0 %**, or **54.7 %** counting flood GFM can't see as missed | ≥ 50 % |
| … precision ≥1 pass | 22.1 % | **27.1 %** | |
| … precision ≥2 passes | 37.3 % | **72.4 %** | |

- **v0.2's 0.92 % is flattering:** it includes high ground that v0.2's HAND mask could never flag. GFM's 0.09 % counts only land GFM can see, so its real advantage is larger.
- **GFM's 58.0 % recall is measured on the 817 of 867 ha of EMS flood it can see.**

### What GFM can't see (exclusion mask, 14 Sept 2024 pass)
42 % of the AOI is excluded, almost all of it high ground:

| HAND | Share of AOI | Excluded |
|---|---|---|
| 0–2 m | 56 % | 13 % |
| 2–5 m | 11 % | 42 % |
| 5–10 m | 9 % | 62 % |
| 10–30 m | 16 % | 95 % |
| 30+ m | 9 % | 99.8 % |

- **The real flood is barely affected:** only 5.8 % of the EMS flood outline is excluded.
- **The eastern edge** (the Prut wetland around Lacul Manta, plus the Moldovan hills) is about 80 % excluded. That's how GFM avoids the seasonal-lake false alarms v0.2 had there.

### Second event: Botoșani, July 2018 (EMSR293 AOI01)
- **Reference:** a river flood in the Jijia/Prut basin. The outlines come from **COSMO-SkyMed** images of 2 and 3 July 2018, an independent radar satellite rather than Sentinel-1, so they don't flatter GFM.
- **Window:** 29 June–12 July 2018, chosen before looking at any result.
- **Area:** the EMS area of interest.
- **Passes:** 9 Sentinel-1 passes saw the area; in 2018 there were two Sentinel-1 satellites.

| Reference | EMS flood | Seen by GFM | Precision ≥1 | Recall ≥1 | Recall, unseen = missed |
|---|---|---|---|---|---|
| 2 July (PRODUCT) | 314 ha | 98 % | **96.7 %** | 67.6 % | **66.0 %** |
| 3 July (MONIT01) | 373 ha | 97 % | **99.3 %** | 58.5 % | **56.9 %** |

*Re-scored under decision 1a on 26 Nov 2026 (the 2 July 16:00 pass drops out): see* Re-score under decision 1a *at the end.*

- **75 % of this area is excluded** (hilly plateau), yet 97–98 % of the flood lies in the part GFM sees.
- **Precision is far higher than at Galați.** A slow river flood stays in place and is seen by many passes. Why Galați's precision is only 27 % is **an untested hypothesis**: possibly storm-soaked fields around a short flash flood, or EMS mapping only part of the water. Neither has been checked.

### Result
GFM passes both pre-registered criteria with a wide margin and holds on a second, independent event. It beats v0.2 on every number. **Proposed as the flood source; needs the lead's review** (see architecture.md, *Flood method*).

*Added 11 Nov 2026:* the lead accepted it as the flood source for now. A third criterion added later, the spring window, fails: see *Review of PR #1* below.

### Advisory flags, and a spring false alarm (10 Nov 2026)
Building the 2024 history (`flood_gfm.py`) showed 17 % of the seen AOI flagged as flood at least once.
- **Where it came from:** most of it was **30 Apr and 1 May 2024**, seen by two different orbits. About 15,000 ha were flagged, 77 % of it less than 1 m above the river, mostly in the agricultural polder north of Lake Brateș (lat 45.51–45.62, lon 28.07–28.15).
- **No flood on record:** there's no recorded flood in Galați County then; the only 2024 events are September's (storm Boris).
- **Checked with Sentinel-2:** the NDWI image of 29 Apr 2024 (Copernicus Browser) shows **no water** in the polder, only large bare, freshly worked fields. Lake Brateș, the Danube and Lacul Manta all show water as expected. So this was a **false alarm on tilled soil**, a case GFM's user manual lists itself.
- **What separates it from a real flood:**

| Flagged as flood | 30 Apr 2024 (false) | 21 Sept 2024 (real) |
|---|---|---|
| Pixels | 1.49 M | 0.43 M |
| …with a GFM advisory flag | **40 %** | **0.7 %** |
| Likelihood (median) | 72 | 73 |

- **Fix:** pixels under an advisory flag now count as **not seen** for that pass, as GFM's manual advises ("use with caution").
- **Effect on validation:**
  - dry window 0.09 %, Galați recall 58.0 % / precision 27.1 %, Botoșani 96.7 % / 67.6 % (2 July) and 99.3 % / 58.5 % (3 July)
  - the advisory layer is missing for 2 of the 31 scenes from 2018; those counted as having no warnings when these numbers were made (not seen since decision 1a, 25 Nov 2026; re-scored in *Re-score under decision 1a* below)
- **What's left:** most of the false alarm carried no advisory flag, so it remains. Removing it would need an optical cross-check (e.g. Sentinel-2 NDWI), which isn't built.
- **2024 history after the fix:**

| | Before | After |
|---|---|---|
| Seen area flagged at least once | 17.05 % | 13.34 % |
| 30 Apr | 7.63 % | 4.61 % |
| 1 May | 6.12 % | 5.79 % |
| 21 Sept (real flood) | 2.20 % | 2.19 % |
| Median passes per pixel | 92 | 69 |

  The pass count drops because passes under a warning (frost, snow, dry soil) no longer count.
- **API check on real plots** (`POST /evidence`, ~1 ha squares):
  - **Inside the Pechea EMS outline:** measured, 99 % flooded, date 21 Sept 2024.
  - **Polder plot (45.644 N, 28.131 E):** dates went from 11 Apr, 30 Apr, 1 May, 5 May to **11 Apr, 5 May**. Both remaining dates are unverified and probably the same tilled-soil effect.
  - **Plateau near the Tecuci road:** unknown, `flooded_fraction` null, HAND 13.7 m.
  - **Danube floodplain south of Galați:** measured, never flooded, 49 passes.

## Review of PR #1, 10 Nov 2026

### Spring no-flood window: fails
The lead asked for a spring window, because the September one can't catch false alarms on tilled fields. The criterion was committed before the run (`0a80f0c`): **20 Apr–5 May 2024, at most 1 % of land flagged in ≥1 pass.**

| | Land flagged ≥1 pass | ≥2 passes | ≥3 passes |
|---|---|---|---|
| Spring window (`gfm_score.py 2024-04-20 2024-05-06`) | **9.06 %** | 2.17 % | 0.32 % |
| Limit | 1 % | | |

- **Result: it fails.** Almost all of it comes from 30 Apr (7.55 % of what that pass saw) and 1 May (6.36 %).
- **Other passes in the window:** 23 Apr 0.33 %, 5 May 0.50 %.
- **Not adjusted:** the method stays as it is. How the report shows flood dates outside a verified event is to be decided with the lead.

### Spring window on GFM v4, 2025: fails, cause unknown (25 Nov 2026)
The criterion and the possible outcomes were pushed before the run (`79f0d6a`, `17dfccb`, in PR #14): **20 Apr–5 May 2025, at most 1 % of land flagged in ≥1 pass.** All 30 scenes are GFM v4.0.0 and have an advisory layer.

**Dryness check, before the run: passed on the polder.**
- **Floods on record:** a web search found none in Galați County for the window. No gauge readings were found. The nearest were warnings for 26–27 May 2025, after the window.
- **Sentinel-2 checked by eye:** 21, 24, 29 Apr and 3 May 2025, no standing water on the polder's fields. 4 and 5 May weren't checked.
- **NDWI > 0 on polder land JRC has never seen wet:** 0.08 % on all four dates. On permanent water, as a control: 94–96 %.
- **Gap:** the check centred on the polder, but 98 % of the flags turned out to be elsewhere. After the run, the land under the flags was looked at on 29 Apr: dark green crops by eye, no water, and NDWI > 0 on 0.0 % of it. Water standing under dense crops wouldn't show.

| | Land flagged ≥1 pass | ≥2 passes | ≥3 passes |
|---|---|---|---|
| Spring 2025, v4 (`gfm_score.py 2025-04-20 2025-05-06 --save-passes`) | **15.81 %** | 4.95 % | 0.99 % |
| Spring 2024, v3 (above) | 9.06 % | 2.17 % | 0.32 % |
| Limit | 1 % | | |

| Pass | Sees of the AOI | Flagged, of what it saw | Flagged land, outside the polder box | Inside it |
|---|---|---|---|---|
| 25 Apr 04h | 49 % | 1.82 % | 2,905 ha | 58 ha |
| 26 Apr 16h | 49 % | 5.97 % | 9,518 ha | 136 ha |
| 30 Apr 04h | 56 % | 14.41 % | 26,435 ha | 521 ha |
| 1 May 16h | 0 % | 8.86 % | 12 ha | 0 ha |
| Any pass | 56 % | | 28,133 ha | 636 ha |

The polder box is lat 45.51–45.62, lon 28.07–28.15. The other 7 of the 11 passes saw nothing of the AOI. On 1 May GFM had data on 8.7 % of the AOI, 99.5 % of it under advisory flag 1 (low regional backscatter). 43.6 % of the AOI was never seen. "Flagged, of what it saw" divides by every pixel the pass saw, permanent water included, so it doesn't compare with the land percentages and the 1 % limit above.

- **Result: v4 fails the spring test too. The cause is unknown:** the criterion puts it down to tilled fields only if the images show bare fields where the flags are, and mostly they don't.
- **Inside the polder box (2 % of the flags):** bare fields, 93 % of the flagged area has NDVI < 0.25. This part looks like 2024's tilled-field false alarm.
- **Outside it (98 %):** green land, 6 % has NDVI < 0.25. Dense green land (NDVI ≥ 0.6) is flagged on 26 % of its seen area, bare land (NDVI < 0.3) on 5 %.
- **Found after the run:** the NDVI split (Sentinel-2, 29 Apr, 40 m) wasn't in the criterion. Cutoffs from 0.2 to 0.5 all leave about 90 % of the flags on green land.
- **Hypothesis, untested:** dense spring crops. GFM's documentation names "certain growing conditions" over cropland. Crop types weren't checked.
- **Not a comparison of versions:** the version, the fields and the passes all differ between 2024 and 2025, and no v3 run of 2025 exists. This doesn't validate or reject v4.
- **2024, not yet checked the same way:** on 30 Apr 2024, 7,426 of the 8,995 ha of flagged land were outside the polder box too (local `flood_gfm.tif`, after the advisory fix). What grew there hasn't been looked at.
- **Nothing adjusted:** the method stays as it is, and the history stops before v4 (decision 1b, *Period of the flood history* in [architecture.md](architecture.md)).

### GFM passes without an advisory layer, per year (asked before any 10-year run)
The fix above treats pixels under a GFM advisory flag as not seen. The lead asked how many older passes don't have the advisory layer at all, because the fix can't apply there.

**Method:**
- **Scenes:** every GFM scene over the AOI per year, 2015–2025, from the EODC catalogue.
- **The check:** a request for each scene's `advisory_flags` file.
- **Moved files:** a missing file was looked up again in the catalogue, in case EODC had moved it.
- **Run on:** 25 Nov 2026 with `has_advisory()` from `checks/advisory_layer/advisory_check.py`. It replaces a first scan of 10–11 Nov, which found 198 and couldn't tell for 27. 219 of the 224 are inside the history (2015 – 13 Apr 2025).

| Year | Scenes | No advisory layer | Share |
|---|---|---|---|
| 2015 | 388 | 6 | 1.5 % |
| 2016 | 683 | 11 | 1.6 % |
| 2017 | 1,081 | 14 | 1.3 % |
| 2018 | 1,086 | 54 | 5.0 % |
| 2019 | 1,094 | 68 | 6.2 % |
| 2020 | 1,136 | 42 | 3.7 % |
| 2021 | 1,131 | 24 | 2.1 % |
| 2022 | 616 | 0 | 0 % |
| 2023 | 516 | 0 | 0 % |
| 2024 | 630 | 0 | 0 % |
| 2025 | 741 | 5 | 0.7 % |
| **Total** | **9,102** | **224** | **2.5 %** |

**Missing doesn't mean empty:**
- **GFM publishes empty layers:** an advisory file where every pixel is 0 when nothing is flagged (2 of 8 July 2024 scenes checked).
- **So a missing file was never produced.** The catalogue still lists `advisory_flags` for these scenes; the link just returns 404.
- **The code was wrong here** until 25 Nov 2026: `gfm_score.passes()` treated a missing layer as "no warnings", but the honest reading is "**unknown** whether there were warnings".

**Pattern:**
- **The older archive (2015–2021):** 1–6 % of passes are missing the layer.
- **2022–2024:** none are missing.
- **2025:** a few.
- **Hint, not proven:** the gaps may come from GFM's reprocessing of its archive. The one scene compared in detail (2 July 2018, Botoșani) was processed separately from its sibling scene. It was also a real flood scene: 14,085 flooded pixels vs 112 on the sibling.

**Consequences:**
- **The 2024 history isn't affected,** since no 2024 pass lacks the layer.
- **A 10-year build would hit this in roughly 1 in 20–50 older passes.**
- **Treating them as "no warnings"** lets any false alarms in them through.
- **Treating them as "not seen"** is safer, but also drops real observations. At Botoșani it would remove a real flood scene and lower the recall.
- **Decided by the lead (1a, 17 Nov 2026): not seen,** per scene. In `gfm_score.passes()` since 25 Nov 2026. The scores above are from before; the re-score follows.

## Re-score under decision 1a, 26 Nov 2026 (F2)
Every flood test re-run with `gfm_score.py` on main after PR #15, with the **same arguments as the first runs** (the end date is exclusive). The method wasn't changed.

**Prediction, written before the runs:** no 2023 or 2024 scene lacks its advisory layer, so every Galați number stays the same, and a change would be a bug, not a result. Botoșani changes, because the 2 July 16:00 scene drops out.

**Galați and the dry windows: unchanged, as predicted.** No scene was dropped in any of these runs.

| Test | Arguments | Before | Under 1a | Criterion |
|---|---|---|---|---|
| Dry window, Sept 2023, land flagged ≥1 / ≥2 / ≥3 passes | `2023-09-12 2023-09-25` | 0.09 % | 0.09 / 0.01 / 0.00 % | ≤ 1 % |
| Sept 2024 vs EMSR758 PRODUCT, recall ≥1 | `2024-09-12 2024-09-25 --reference …PRODUCT_v1.zip` | 58.0 % (54.7 % unseen = missed) | 58.0 % (54.7 %) | ≥ 50 % |
| … precision ≥1 / ≥2 | same | 27.1 / 72.4 % | 27.1 / 72.4 % | |
| Sept 2024 vs EMSR758 MONIT01, recall ≥1 | `2024-09-12 2024-09-25 --reference …MONIT01_v1.zip` | not run on GFM before | 70.0 % (65.3 % unseen = missed) | |
| … precision ≥1 / ≥2 | same | | 16.0 / 57.5 % | |
| Spring 2024, land flagged ≥1 / ≥2 / ≥3 | `2024-04-20 2024-05-06` | 9.06 / 2.17 / 0.32 % | 9.06 / 2.17 / 0.32 % | ≤ 1 %, fails |

**Botoșani (EMSR293 AOI01), `2018-06-29 2018-07-12 --area-from-reference`:**

| Outline | EMS flood | Seen by GFM | Precision ≥1 | Recall ≥1 (seen part) | Recall, unseen = missed |
|---|---|---|---|---|---|
| 2 July (PRODUCT) | 314 ha | 98 % → **97.6 %** | 96.7 % → **96.9 %** | 67.6 % → **65.4 %** | 66.0 % → **63.9 %** |
| 3 July (MONIT01) | 373 ha | 97 % → **97.3 %** | 99.3 % → **99.3 %** | 58.5 % → **56.6 %** | 56.9 % → **55.0 %** |

- **What 1a drops in the window:** 2 of the 31 scenes.
  - **2 July 16:00** (`ENSEMBLE_FLOOD_20180702T160053_VV_EU020M_E060N015T3`): the only scene of that pass over the area, so the whole pass drops out. It's the real flood scene noted above.
  - **7 July 04:12** (`ENSEMBLE_FLOOD_20180707T041222_VV_EU020M_E060N015T3`): it saw none of the area, so it changes nothing.
- **Passes that saw the area:** 9 before, 8 now.
- **Effect:** recall falls by about 2 points on each outline, and precision stays the same or rises slightly.
- **For decision 2 (L9):** under 1a the ensemble's Botoșani recall at ≥1 pass is **65.4 %** (2 July) and **56.6 %** (3 July), on the seen part, as in the first table. A per-algorithm rule must reach at least **55.4 %** and **46.6 %**.

**How these were run**
- **The Botoșani command wasn't recorded.** It is recovered from the log above ("2 of the 31 scenes from 2018"): `2018-06-29 2018-07-12` gives 31 scenes holding these 2 missing layers, and `2018-07-13` gives 34. Ending on the label's last day is also how the September commands were written. With `2018-07-13` the ≥1 numbers are identical.
- **The Botoșani outlines** exist only in EMS's old format (shapefiles: `EMSR293_01BOTOSANI_01DELINEATION_MAP_v1_vector.zip`, `…_MONIT01_v1_vector.zip`, from mapping.emergency.copernicus.eu). They were converted with every feature kept (`checks/ems_reference/convert_old_format.py`) to the zip layout `flood_common.ems()` reads (`EMSR293_AOI01_DEL_PRODUCT_v1.zip`, `…MONIT01_v1.zip`). Check: 313.6 and 373.3 ha on the grid, against 314 and 373 logged; one shared area of interest.
- **"Unseen = missed"** = true positives ÷ all EMS flood pixels in the area of interest, seen or not. `gfm_score.py` doesn't print it; it was computed from the `--write` output, and it reproduces the logged Galați 54.7 %.
- **The September windows end one day early.** `… 2023-09-25` covers 12–24 Sept, while the criterion says 12–25. Re-run with `2023-09-26`: the one pass on 25 Sept 2023 (04h) saw none of the AOI, so the dry rate stays at 0.09 %. No GFM scene exists on 25 Sept 2024.

## Flood history 2015 – 13 Apr 2025 (F3), 26 Nov 2026
The history `flood_gfm.tif` is extended from 2024 to the whole GFM v3 period (decision 1b). The plan's fallback, if the build couldn't finish by Sat 28 Nov or made the API slow, was to keep 2024 only. Both were measured first.

### One month first: June 2019
`flood_gfm.py 2019-06-01 2019-07-01`, a two-satellite month (97 scenes, the 2019 average is 91) on the track with missing advisory layers.

| Measured | |
|---|---|
| Scenes / passes / passes that saw the AOI | 97 / 42 / 15 |
| Scenes dropped by 1a (no advisory layer) | 8: five 04:29 scenes, every 6 days, and three 16:00 scenes, every 12 days |
| Passes with flood (one band each) | 11 |
| Wall time | 3 min 46 s, of which the catalogue query took ~16 s and the final write 7 s |
| File | 3.45 MB, 13 bands |

- **The run found a bug:** on a fresh clone, without `data/processed/`, the first build crashed at pass 10, because the checkpoint was saved before the folder was created. Fixed in the same PR (`OUT.mkdir` before the loop).
- **Extrapolated:** about 2.2 s per scene. 2015–2024 has 8,361 scenes (table above), plus 2025 up to 13 Apr, so about 8,550 scenes, which is **5–5½ hours** of reading.
- **Bands:** 2024 has 88 flood passes from 630 scenes (14 %), June 2019 11 from 97 (11 %), so the 10-year file gets roughly **950–1,200 bands**.

### How the file scales: synthetic test at 1,200 bands
The 88 real flood bands of the 2024 file were repeated to 1,200 bands and written with `flood_gfm.py`'s own code (same checkpoint, GTiff options and COG copy). Synthetic, measurement only.

| Measured at 1,200 bands | |
|---|---|
| Flood indices in memory / one checkpoint save | 472 MB / 0.6 s (605 MB file), every 10 passes, about 2 min over the run |
| GTiff write | ≤ 4 min, 120 MB |
| **COG copy as the code was** (with overviews) | **over 49 min on one core without finishing; stopped** |
| COG copy with `NUM_THREADS=6` | still in the overview step after 30 min, using ~2.5 of 6 cores (GDAL builds overviews mostly on one thread); stopped |
| COG copy with `OVERVIEWS="NONE"` | **5.7 min**, 100 MB |

**`POST /evidence`** on the 20 test plots (in-process, warm, same machine):

| `flood_gfm.tif` | Median per plot | Slowest plot |
|---|---|---|
| 2024 file (88 flood bands, pixel interleave, with overviews) | 0.19–0.22 s | 0.54 s |
| Synthetic 10-year (1,202 bands, band interleave, no overviews) | 0.59 s | 1.67 s |

- **Result: the build fits before Saturday and the API stays usable,** so the fallback isn't needed.
- **One change:** the overview step would have added an hour or more, with no known end, after 5½ hours of reading, so `flood_gfm.tif` is now written without overviews. The API reads full resolution only; the old overviews were cubic-resampled, meaningless on 0/1 bands. Why, and how to revert it: *Why these choices* (COG) in [architecture.md](architecture.md).
- **API cost:** the API reads every band under the plot, so its time grows with the band count: about 3× for 13× the bands. If it matters later, read only the bands with flood under the plot. Not done now.

### Full run
`uv run python pipeline/flood_gfm.py 2015-01-01 2025-05-01`. The end date lies past the v3 → v4 change on purpose, so the history stops on the catalogue's version change (decision 1b) and not on a date we typed.
- **First start, 26 Nov 2026 17:14, stopped at 17:22 on purpose** (moved to another machine). The catalogue gave **8,543 scenes** (as the plan said), and the run printed "GFM's major version changes on 2025-04-14: the history stops before that day", so decision 1b works on the real catalogue. 51 passes were done (Jan–Apr 2015) and no scene had been dropped by 1a yet.
- **How to run it:** detached, so closing the terminal doesn't stop it, with a timestamped log in `data/processed/` (gitignored):
  `setsid nohup bash -c 'uv run python -u pipeline/flood_gfm.py 2015-01-01 2025-05-01 2>&1 | gawk "{print strftime(\"%F %T\"), \$0; fflush()}" >> data/processed/flood_gfm_2015-2025.log' < /dev/null > /dev/null 2>&1 &`
  The whole pipe must be inside `setsid`, or the log writer dies with the terminal and takes the build with it. If the build dies, the same command resumes from `data/processed/flood_gfm_1a_2015-01-01_2025-04-14.checkpoint.npz`.
- **Expected:** 5–5½ h of reading, then ~10 min of writing; 950–1,200 bands; `period_end` tag 2025-04-14 (the API reports 2025-04-13).
- **Second start, 27 Nov 2026, on another machine (Ryzen 7 7700, 8 cores / 16 threads, 30 GB): done.**
  - **Serial, 16:58 – 17:14:48:** 160 passes (Jan – 14 Dec 2015) in 13.7 min of reading, after ~3 min of catalogue query. At that pace the 3,619 passes would have taken about 5.2 h, as expected. The machine was at half of one core: the build waited on HTTP and warped one scene at a time.
  - **Parallel, from 17:14:48** (commit `dd2f3da`): `gfm_score.passes()` now reads 8 passes at once (`WORKERS` in `flood_gfm.py`); the output and its order don't change. Checked first on June 2019: 8 workers and 1 worker gave the same file (13 bands, same band names, tags and pixels) and the same log, 36 s against 189 s, 7.6 GB peak memory. Stopped the serial run, same command again: it resumed from the checkpoint at 160 passes.
  - **Times:** catalogue query 17:14:48 – 17:17:06; reading 17:17:06 – 18:08:04 (**51 min** for 3,459 passes); final write 18:08:04 – 18:11:00 (**2 min 56 s**). From the first start to the file: 1 h 13 min.

| Measured | |
|---|---|
| Scenes | **8,543** (2015-01-01 – 2025-04-13; the history stopped on the version change, 2025-04-14) |
| Passes | **3,619**; 3,615 listed in `gfm_versions` (in 4 passes no scene counted) |
| Scenes dropped by 1a (no advisory layer) | **219** unique, as expected: 6 / 11 / 14 / 54 / 68 / 42 / 24 in 2015 – 2021, none in 2022 – 2025. The log has 220 such lines: the restart re-read the 5 passes done after the last checkpoint, one of them with a dropped scene |
| Read failures, retries, moved files | 0 |
| Bands | **948**: n_flooded, n_passes and **946** passes with flood (2015: 47, 2016: 77, 2017: 130, 2018: 132, 2019: 121, 2020: 98, 2021: 98, 2022: 71, 2023: 59, 2024: 88, 2025: 25) |
| File | **81.4 MB**, COG, band interleave, no overviews |
| Tags | `period_start` 2015-01-01, `period_end` 2025-04-14 (exclusive; the API says 2025-04-13); `gfm_versions`: all 3,615 passes `GFM v3.1.0` |
| Grid | EPSG:32635, 5910 × 5620, origin (538820, 5078150), 10 m: **identical** to `worldcover.tif` (crs, transform, width, height) |
| AOI seen by ≥1 pass | **59 %** (2024 file: 58.7 %) |
| Ever flooded, share of the seen area | **44.27 %** (2024 file: 13.34 %); in ≥2 passes 28.71 % (2024: 5.06 %) |

- **Ever flooded tripled.** The 44 % sums every single-pass flag over 10 years, real floods and false alarms alike; it isn't a flood map. Which of it is real isn't checked here. On the 20 test plots the new dates are all in January – May (F6 below).

## The 20 test plots on the 10-year file (F6), 27 Nov 2026
`api/test_plots.py` on the F3 file (2015-01-01 – 2025-04-13, 946 flood bands) against the 2024 file it replaces (`flood_gfm_2024_10-11-2026.tif` on the Drive, 88 flood bands). Same `hand.tif`, `ground.tif`, `worldcover.tif`. The method wasn't changed. The 2024 table: `FLOOD_PATH=data/processed/flood_gfm_2024_10-11-2026.tif uv run python api/test_plots.py`.

- **`period_start` / `period_end`** in the answer: **2015-01-01 / 2025-04-13**, as expected.
- **`uv run pytest`:** 2024 file 70 passed, 4 xfailed; **10-year file 68 passed, 3 failed, 4 xfailed**; with the 3 marked as expected failures (PR #23), 68 passed, 7 xfailed.
  - **The 4 xfails** (spring false alarm, `xfail(strict=True)`) still fail, as expected: no unexpected pass.
  - **The 3 failures are new and known**, now expected failures on a file that starts before 2024 (`xfail(strict=True)`, lead, 27 Nov; on the 2024 file the test still has to pass): `test_dry_plot_has_no_flood_date` on `floodplain-dry-1/2/3`. See *The dry plots* below.
- **Re-run with the expected failures, 29 Nov 2026** (asked by the lead; main at #25, the `xfail` from #23; same five files in `data/processed/` as on 27 Nov):
  - **10-year file:** `uv run pytest api/test_plots.py -v` 27 passed, **7 xfailed** (3 `floodplain-dry`, 4 spring), no failure, no unexpected pass; whole suite 68 passed, 7 xfailed.
  - **2024 file** (`FLOOD_PATH=data/processed/flood_gfm_2024_10-11-2026.tif`): `api/test_plots.py` 30 passed, 4 xfailed, so the dry plots pass there as they must; whole suite 71 passed, 4 xfailed (70 on 27 Nov, plus the parallel-read test from #23).
  - `uv run python api/test_plots.py` prints the same numbers as the table below.

| Plot | Expect | 2024 file: passes, flooded, flood dates (cropland share) | 10-year file: passes, flooded, flood dates added (cropland share) |
|---|---|---|---|
| flood-pechea-1 | sept 2024 | 69, 100 %: 2024-09-14 (18 %) | 1010, 100 %: none added |
| flood-pechea-2 | sept 2024 | 67, 100 %: 2024-09-14 (28 %), 09-21 (0 %) | 983, 100 %: 2016-10-14 (22 %), 2018-04-20 (100 %), 2018-04-27 (98 %) |
| flood-pechea-3 | sept 2024 | 65, 90 %: 2024-09-21, 09-26 (100 %) | 974, 91 %: 2021-03-22 (100 %) |
| flood-north-1 | sept 2024 | 66, 100 %: 2024-09-10, 09-21 (100 %) | 983, 100 %: 14 dates, all 100 %: 2017-01-12, 01-18, 01-26; 2019-03-15, 03-21, 03-27, 04-02, 04-10; 2021-04-28, 05-03, 05-05, 05-09; 2023-04-25, 05-07 |
| flood-and-spring-1 | probe | 75, 100 %: 2024-05-01, 05-25, 09-21, 09-26 (100 %) | 1019, 100 %: none added |
| polder-1 | spring false alarm | 65, 100 %: 2024-04-30 (100 %) | 929, 100 %: 2021-03-30, 2022-04-10, 2022-05-16 (100 %) |
| polder-2 | spring false alarm | 77, 99 %: 2024-04-30, 05-01, 05-12 (100 %) | 921, 100 %: 2019-04-22, 2021-05-05 (100 %) |
| polder-3 | spring false alarm | 60, 100 %: 2024-02-23, 04-30, 05-01, 05-05, 05-12 (100 %) | 790, 100 %: 2018-04-08 (100 %) |
| spring-west-1 | spring false alarm | 90, 100 %: 2024-04-11, 04-30, 05-01, 05-05 (100 %) | 1292, 100 %: 2015-01-12 (100 %) |
| plateau-1/2/3 | unknown | unknown, 0 % seen | unknown, 0 % seen |
| edge-40, edge-50 | probe | unknown (38 %, 48 % seen) | unknown (same) |
| edge-65 | probe | 66, 25 %: 2024-05-25, 08-09 (0 %) | 1017, 26 %: none added |
| **floodplain-dry-1** | **never flooded** | 73, 0 %: none | 868, **26 %**: 2020-05-14, 2022-03-17 (100 %) |
| **floodplain-dry-2** | **never flooded** | 64, 0 %: none | 957, **82 %**: 2021-05-05 (98 %), 05-09, 05-16 (100 %) |
| **floodplain-dry-3** | **never flooded** | 65, 0 %: none | 939, **98 %**: 2020-02-26, 2021-03-30, 04-11, 2022-04-10, 04-22, 2023-01-19, 03-08 (100 %) |
| water-edge-1 | probe | 37, 0 %: none | 617, 37 %: 2015-04-18 (0 %) |
| manta-wetland-1 | probe | 10, 0 %: none | 172, 0 %: none |

"passes" is the median count of passes that saw the plot; "flooded" the share of the plot flagged in ≥1 pass. The 2024 dates and their cropland shares are the same on both files.

- **Every added date but one is in January – May**; the exception is `flood-pechea-2` 2016-10-14 (22 %). The spring ones are 98 – 100 % cropland, except `water-edge-1` 2015-04-18 (0 %, not farmland).
- **Cropland share, per date against pooled** (asked in F6: do 10 years of spring flags change it?). The 2024 per-date numbers don't change. Pooled over every pixel ever flagged on the plot gives 18 / 27 / 100 / 100 % on `flood-pechea-1/2/3`, `flood-north-1` on both files, so on these plots pooling didn't drift either. Per date is still the more informative: on `flood-pechea-2` pooled stays 27 %, while per date the 2018 spring dates read 100 / 98 % and Sept 2024 28 / 0 %.

### The dry plots now fail: known, not fixed (27 Nov 2026)
`floodplain-dry-1/2/3` were labelled `never_flooded` from the 2024 file, and the test asserts no flood date over the whole history. On the 10-year file they get 2, 3 and 7 dates in 2020 – 2023, none in 2024. **Left failing on purpose** (Sover's decision, 27 Nov): no marker, no change to the test or the method. It is to be fixed once the team decides whether to use Sentinel-2 (*Open decisions → False flood dates outside real floods* in [architecture.md](architecture.md)).
- **What fits the spring false alarm:** every one of the 12 dates is in January – May (tillage season), 98 – 100 % cropland on the plot, and none is in a verified flood.
- **What doesn't prove it:** region-wide, a real flood looks the same in our data.

| Region-wide (whole AOI) | Cropland share of the flagged land | Share inside the 30 Apr / 1 May 2024 false-alarm footprint (16,657 ha) |
|---|---|---|
| The 12 dates (141 – 7,624 ha each) | 87 – 100 % | 10 – 40 % |
| 2024 false alarm, 30 Apr / 1 May | 98.9 / 99.2 % | (the footprint) |
| Real flood, 14 / 21 Sept 2024 | 75.5 / 94.0 % | 9.5 / 30.1 % |

  Several dates flag thousands of hectares (2021-03-30: 7,624 ha), which could be spring high water as much as tilled soil. River levels and EMS activations for these dates weren't checked.
- **What would settle it:** a clear Sentinel-2 image near each date, as for 30 Apr 2024 (bare fields, no water). Not run. Sentinel-2 is suggested as part of the fix for the spring false alarm in general: what it could and couldn't do, and its cost, in [architecture.md](architecture.md), *Open decisions → False flood dates outside real floods*.
- **For whoever picks this up:** see the 4 Dec 2026 line below (the test and its xfail mark are gone).

4 Dec 2026: floodplain-dry-1/2/3 relabelled measured_flood on the 10-year file (lead decision, audit fixes); the test and its mark are removed; never-flooded-1 is the new negative control. If Sentinel-2 shows the dates are false alarms, move them to a spring_false_alarm-style strict xfail; if real floods, the label stands.

### API time on the real file
`checks/api_timing/api_timing.py`, `POST /evidence` on the 20 plots, in-process, warm, on the F3 machine (Ryzen 7 7700), idle:

| `flood_gfm.tif` | Median per plot | Slowest plot |
|---|---|---|
| 2024 file (88 flood bands) | 0.06 s | 0.11 – 0.17 s |
| **10-year file (946 flood bands, no overviews)** | **0.13 s** | **0.76 s** |

This machine is about 3× faster than the one of the synthetic estimate (2024 file there: 0.19 – 0.22 s median, 0.54 s slowest; synthetic 1,202 bands: 0.59 / 1.67 s). On the same machine the 10-year file costs about 2× the median and 5× the slowest plot of the 2024 file.

## Per-algorithm exploration (decision 2): stop, 28 Nov 2026
`uv run --frozen python -u checks/per_algorithm/explore.py --reference EMSR758_AOI03_DEL_PRODUCT_v1.zip`, on main at ae5eb3a (scoring under 1a-B). The stop rule was fixed on 23 Nov, before this run ([briefs/2-held-out-test.md](research/briefs/2-held-out-test.md)): continue only if one algorithm flags less than half of the ensemble's polder area on both 30 Apr and 1 May 2024, and still at least 80 % of what the ensemble flags inside the EMSR758 outline in Sept 2024.

Hectares flagged, seen pixels only (one scene per day):

| | Ensemble | DLR | LIST | TUW |
|---|---|---|---|---|
| Polder, 30 Apr 2024 | 1,570 | 1,805 | 1,990 | 152 (10 %) |
| Polder, 1 May 2024 | 381 | 1,557 | 379 | 217 (57 %) |
| EMSR758 outline, 12–25 Sept 2024 (4 scenes summed) | 684 | 736 | 816 | 402 (59 %) |

- **Result: stop.** No algorithm meets both conditions. DLR and LIST flag as much of the polder as the ensemble or more. TUW is the closest: it passes 30 Apr but not 1 May (217 ha against a limit of 190.5), and it keeps 59 % of the September flood, not 80 %. Per scene, TUW's September share is 120 %, 32 % and 75 % (the fourth scene flagged nothing), so it fails on either reading of the 80 % condition.
- **Consequence:** no per-algorithm rule, no held-out run; the spring false alarm stays unfixed and is shown as a caveat (decision 3, `cropland_share`).
- **Part 2 (catalogue only):** 261 of 262 spring scenes in 2018–2023 carry all three algorithms, so missing members wouldn't have blocked a held-out run.
- **Checks:** every layer decoded as 0/1 only. The output stayed in `checks/per_algorithm/run/`, not pushed.

## Clear Sentinel-2 images near the flood dates (F7), 4 Dec 2026
`checks/s2_clear/s2_clear.py`, on the 10-year `flood_gfm.tif` (946 passes with flood on 894 days, 12 Jan 2015 – 13 Apr 2025). For each pass, is there a Sentinel-2 L2A product over the AOI within ±1, ±3 or ±5 days with cloud cover ≤ 20 %? Copernicus Data Space catalogue, metadata only, no pixels read. The catalogue answer stayed in `checks/s2_clear/run/`, not pushed.

- **One tile covers the whole AOI** (MGRS 35TNL), 1,308 L2A products, the first on 16 Jul 2015. The archive is reprocessed back to 2015 (baseline N0500); L1C has the same counts, so L2A loses nothing.
- **The cloud cover is the tile's** (110 km), not the plot's: a "clear" day can still be cloudy over a given plot. These shares are an **upper bound** for F8. The 20 % is a counting choice, not F8's rule.

| Passes | n | ±1 day | ±3 days | ±5 days |
|---|---|---|---|---|
| 2015 | 47 | 6 % | 6 % | 15 % |
| 2016 | 77 | 13 % | 36 % | 48 % |
| 2017 – 2025, per year | 25 – 132 | 32 – 45 % | 56 – 66 % | 72 – 81 % |
| **All** | **946** | **36 %** | **58 %** | **71 %** |
| Jan – May 2015 | 31 | 0 % | 0 % | 0 % |
| Jan – May 2016 | 31 | 13 % | 23 % | 35 % |
| Jan – May 2017 – 2025, per year | 25 – 98 | 24 – 41 % | 50 – 65 % | 62 – 83 % |
| **Jan – May, all** | **513** | **29 %** | **52 %** | **65 %** |

Cloud limit changes it a lot: all passes ±3 days 45 % at ≤ 10 %, 58 % at ≤ 20 %, 73 % at ≤ 50 %; Jan – May 38 / 52 / 67 %.

- **Result: not "very few", so F8 isn't dropped.** About half the spring passes have a clear tile within ±3 days, two thirds within ±5. Before 2017 there are few (Sentinel-2A only, 2B from 2017; nothing before Jul 2015): the check can't help the 2015 – 2016 dates.
- **The gap is the trade-off for F8:** ±1 day covers 29 % of the spring passes, ±3 days 52 %. A longer gap labels more dates but lets a real flood drain before the image, so a dry image says less.
- **The 12 `floodplain-dry` dates** (F8's first test), nearest clear image within ±5 days:

| Plot | Date | Nearest clear image |
|---|---|---|
| floodplain-dry-1 | 2020-05-14 | none |
| floodplain-dry-1 | 2022-03-17 | +4 d (7.4 %) |
| floodplain-dry-2 | 2021-05-05 | +5 d (0.0 %) |
| floodplain-dry-2 | 2021-05-09 | +1 d (0.0 %) |
| floodplain-dry-2 | 2021-05-16 | none |
| floodplain-dry-3 | 2020-02-26 | +1 d (14.8 %) |
| floodplain-dry-3 | 2021-03-30 | −4 d (6.6 %) |
| floodplain-dry-3 | 2021-04-11 | −1 d (1.2 %) |
| floodplain-dry-3 | 2022-04-10 | −5 d (1.5 %) |
| floodplain-dry-3 | 2022-04-22 | none |
| floodplain-dry-3 | 2023-01-19 | none |
| floodplain-dry-3 | 2023-03-08 | none |

  7 of 12 have one within ±5 days, 4 within ±3, 3 within ±1. The images aren't looked at yet: that is F8, after the rule is agreed.
- **Found on the way: a stale `flood_gfm.tif.aux.xml` renames bands.** GDAL writes this sidecar when a tool computes statistics (QGIS, `gdalinfo -stats`). One left from the 2024 file, next to the 10-year file, overrode the first 90 band names: 88 passes of 2015 – 2016 read as 2024 dates, in the API too, with no error. Whoever swaps `flood_gfm.tif` (laptops, the VM) should delete the `.aux.xml` next to it. The script refuses duplicate band names.
- **Also on the way:** one catalogue request for the whole period lost every product before Aug 2016 in paging and then timed out; the script asks one year at a time.


## Sentinel-2 check of the sample plots' flood dates, by eye (task 1, step 1), 6 Dec 2026
Every flood date of the `spring_false_alarm` and `measured_flood` plots in `data/sample/plots.geojson` (10-year `flood_gfm.tif`, `uv run python api/test_plots.py` on `matei-dev` at `8873b68`): 70 plot-dates on 41 GFM dates. Checked by eye by Szilly in Copernicus Browser, Sentinel-2 L2A, judged mainly on True color (NDWI as a second view, Scene classification for unclear cases). For each date, the clearest image within ±3 days (the candidate dates from `checks/s2_clear/`'s catalogue cache). Verdicts: **water**, **no water**, or **no clear image** (cloud, fog, or haze over the plot on every image within ±3 days). No clear image is never "no water".

**Control first:** `flood-pechea-2`, 79–83 % inside the EMSR758 AOI03 mapped flood outline (PRODUCT / MONIT01): **water** on 16 Sept 2024 ([image](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.55164&lng=27.68285&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2024-09-16T00%3A00%3A00.000Z&toTime=2024-09-16T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers)) and 18 Sept 2024 ([image](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.55164&lng=27.68285&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2024-09-18T00%3A00%3A00.000Z&toTime=2024-09-18T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers)). True color shows it plainly (smooth, muddy light-brown water over the field boundaries), so "no water" below, judged the same way, is evidence, not a blind spot.
- **NDWI misses this flood.** The same images in Copernicus Browser's NDWI view (green vs near-infrared) show the flooded area pale green to white, not blue: muddy, sediment-laden water reflects near-infrared like soil, so NDWI stays near 0. Clear water (rivers, lakes) is blue as expected. So an automatic check (step 2) can't rely on NDWI; an index with SWIR (MNDWI, or the SWIR composite, where water stays dark) is the candidate, to be tested on this control first.

### Result: no water on any of the 70 dates

| | Plot-dates | No water | No clear image | Water |
|---|---|---|---|---|
| `spring_false_alarm` (6 plots) | 29 | 20 | 9 | 0 |
| `measured_flood` (6 plots) | 41 | 21 | 20 | 0 |
| **All** | **70** | **41** | **29** | **0** |

| Plot | Label | No water | No clear image | Water |
|---|---|---|---|---|
| flood-bank-galati-1 | measured_flood | 3 | 0 | 0 |
| flood-north-2 | measured_flood | 10 | 7 | 0 |
| flood-southeast-1 | measured_flood | 4 | 5 | 0 |
| floodplain-dry-1 | measured_flood | 0 | 2 | 0 |
| floodplain-dry-2 | measured_flood | 2 | 1 | 0 |
| floodplain-dry-3 | measured_flood | 2 | 5 | 0 |
| flood-west-2 | spring_false_alarm | 3 | 2 | 0 |
| polder-1 | spring_false_alarm | 2 | 2 | 0 |
| polder-2 | spring_false_alarm | 4 | 1 | 0 |
| polder-3 | spring_false_alarm | 5 | 1 | 0 |
| polder-4 | spring_false_alarm | 3 | 1 | 0 |
| spring-west-1 | spring_false_alarm | 3 | 2 | 0 |

- **The 2024 spring false alarm is confirmed on every plot that had a clear image** (11 Apr, 29 Apr, 6 May, 11 May 2024): no water, bare or green fields. 1 May 2024 was cloudy on all five plots.
- **`measured_flood` plots: no date shows water.** 21 dates are contradicted (no water within ±3 days), 20 can't be checked. Read with the gap: a flood can drain before an image 2–3 days later, so a contradicted date is evidence against a flood, not proof.
- **`flood-north-2` is outside the EMSR758 area** (0 % of the plot in the AOI03 area of interest). Its 2024-09-10 and 2024-09-21 dates are both dry (8 Sept: "driest plot so far"; 21 Sept: same-day image, 0 % tile cloud), so nothing confirms its Sept 2024 flood either. All 10 of its checkable dates are dry. `flood-north-1` (label `flood_sept_2024`, not in this check) has the same dates.
- **`flood-pechea-1`** (label `flood_sept_2024`, not in this check) is inside the EMSR758 area with **0 %** mapped flooded, while GFM flags it 100 %. Not checked by eye.
- **January 2017 (`flood-north-2`)**: the plot is white on all three images; on 13 Jan, NDSI says snow and Scene classification cloud and cirrus, so no verdict. Whether GFM's January dates are wet snow isn't known.
- **No plot is relabelled.** `floodplain-dry-1` has no checkable date; `floodplain-dry-2/3` and `flood-southeast-1` have dates contradicted but none confirmed and many not checkable, so the images don't show that the plot's dates are all false alarms. Moving them to `spring_false_alarm` also wouldn't work as the 4 Dec note pictures it: that test only checks 20 Apr – 5 May 2024, where these plots have no dates, so it would pass and its strict xfail fail. The label and the test are the lead's call.
- **Limits:** one person, by eye; the nearest clear image can be up to 3 days off; water under crops isn't visible optically; muddy floodwater and freshly tilled soil are both brown in True color (told apart by texture and field boundaries, as on the control), not re-checked with SWIR; links open Copernicus Browser with the NDWI layer (switch to True color) (a free account may be needed to see the image).

| Plot | Label | GFM date | Image (link) | Verdict | Note |
|---|---|---|---|---|---|
| flood-west-2 | spring_false_alarm | 2015-01-12 | — | no clear image | no image within ±3 days |
| flood-west-2 | spring_false_alarm | 2024-04-11 | [2024-04-11](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.36500&lng=27.54460&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2024-04-11T00%3A00%3A00.000Z&toTime=2024-04-11T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water |  |
| flood-west-2 | spring_false_alarm | 2024-04-30 | [2024-04-29](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.36500&lng=27.54460&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2024-04-29T00%3A00%3A00.000Z&toTime=2024-04-29T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water |  |
| flood-west-2 | spring_false_alarm | 2024-05-01 | [2024-05-01](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.36500&lng=27.54460&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2024-05-01T00%3A00%3A00.000Z&toTime=2024-05-01T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no clear image | partially covered by clouds and foggy |
| flood-west-2 | spring_false_alarm | 2024-05-05 | [2024-05-06](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.36500&lng=27.54460&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2024-05-06T00%3A00%3A00.000Z&toTime=2024-05-06T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water |  |
| polder-1 | spring_false_alarm | 2021-03-30 | [2021-03-31](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.55337&lng=28.09567&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2021-03-31T00%3A00%3A00.000Z&toTime=2021-03-31T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no clear image | clouds everywhere |
| polder-1 | spring_false_alarm | 2022-04-10 | [2022-04-10](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.55337&lng=28.09567&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2022-04-10T00%3A00%3A00.000Z&toTime=2022-04-10T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no clear image | large cloud covers the whole pass |
| polder-1 | spring_false_alarm | 2022-05-16 | [2022-05-17](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.55337&lng=28.09567&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2022-05-17T00%3A00%3A00.000Z&toTime=2022-05-17T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water | slight fog(?), but no water visible |
| polder-1 | spring_false_alarm | 2024-04-30 | [2024-04-29](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.55337&lng=28.09567&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2024-04-29T00%3A00%3A00.000Z&toTime=2024-04-29T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water | bare brown fields |
| polder-2 | spring_false_alarm | 2019-04-22 | [2019-04-23](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.51393&lng=28.14368&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2019-04-23T00%3A00%3A00.000Z&toTime=2019-04-23T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water | dry, brown |
| polder-2 | spring_false_alarm | 2021-05-05 | [2021-05-05](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.51393&lng=28.14368&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2021-05-05T00%3A00%3A00.000Z&toTime=2021-05-05T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water | green plants, no flooding |
| polder-2 | spring_false_alarm | 2024-04-30 | [2024-04-29](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.51393&lng=28.14368&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2024-04-29T00%3A00%3A00.000Z&toTime=2024-04-29T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water |  |
| polder-2 | spring_false_alarm | 2024-05-01 | [2024-05-01](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.51393&lng=28.14368&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2024-05-01T00%3A00%3A00.000Z&toTime=2024-05-01T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no clear image | fully covered by clouds |
| polder-2 | spring_false_alarm | 2024-05-12 | [2024-05-11](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.51393&lng=28.14368&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2024-05-11T00%3A00%3A00.000Z&toTime=2024-05-11T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water |  |
| polder-3 | spring_false_alarm | 2018-04-08 | [2018-04-08](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.52720&lng=28.08453&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2018-04-08T00%3A00%3A00.000Z&toTime=2018-04-08T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water | plot is brown (looks almost dried up) |
| polder-3 | spring_false_alarm | 2024-02-23 | [2024-02-24](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.52720&lng=28.08453&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2024-02-24T00%3A00%3A00.000Z&toTime=2024-02-24T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water | polder with a weird green color, no flooding |
| polder-3 | spring_false_alarm | 2024-04-30 | [2024-04-29](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.52720&lng=28.08453&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2024-04-29T00%3A00%3A00.000Z&toTime=2024-04-29T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water |  |
| polder-3 | spring_false_alarm | 2024-05-01 | [2024-05-01](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.52720&lng=28.08453&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2024-05-01T00%3A00%3A00.000Z&toTime=2024-05-01T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no clear image | fully covered by clouds |
| polder-3 | spring_false_alarm | 2024-05-05 | [2024-05-06](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.52720&lng=28.08453&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2024-05-06T00%3A00%3A00.000Z&toTime=2024-05-06T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water |  |
| polder-3 | spring_false_alarm | 2024-05-12 | [2024-05-11](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.52720&lng=28.08453&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2024-05-11T00%3A00%3A00.000Z&toTime=2024-05-11T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water |  |
| polder-4 | spring_false_alarm | 2024-04-11 | [2024-04-11](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.52150&lng=28.08450&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2024-04-11T00%3A00%3A00.000Z&toTime=2024-04-11T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water |  |
| polder-4 | spring_false_alarm | 2024-04-30 | [2024-04-29](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.52150&lng=28.08450&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2024-04-29T00%3A00%3A00.000Z&toTime=2024-04-29T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water |  |
| polder-4 | spring_false_alarm | 2024-05-01 | [2024-05-01](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.52150&lng=28.08450&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2024-05-01T00%3A00%3A00.000Z&toTime=2024-05-01T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no clear image | fully covered by clouds |
| polder-4 | spring_false_alarm | 2024-05-05 | [2024-05-06](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.52150&lng=28.08450&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2024-05-06T00%3A00%3A00.000Z&toTime=2024-05-06T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water |  |
| spring-west-1 | spring_false_alarm | 2015-01-12 | — | no clear image | no image within ±3 days |
| spring-west-1 | spring_false_alarm | 2024-04-11 | [2024-04-11](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.36551&lng=27.54461&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2024-04-11T00%3A00%3A00.000Z&toTime=2024-04-11T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water |  |
| spring-west-1 | spring_false_alarm | 2024-04-30 | [2024-04-29](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.36551&lng=27.54461&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2024-04-29T00%3A00%3A00.000Z&toTime=2024-04-29T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water |  |
| spring-west-1 | spring_false_alarm | 2024-05-01 | [2024-05-01](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.36551&lng=27.54461&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2024-05-01T00%3A00%3A00.000Z&toTime=2024-05-01T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no clear image | partially covered by clouds and foggy |
| spring-west-1 | spring_false_alarm | 2024-05-05 | [2024-05-06](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.36551&lng=27.54461&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2024-05-06T00%3A00%3A00.000Z&toTime=2024-05-06T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water |  |
| flood-bank-galati-1 | measured_flood | 2019-05-14 | [2019-05-13](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.44500&lng=28.17000&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2019-05-13T00%3A00%3A00.000Z&toTime=2019-05-13T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water | no water, green plants |
| flood-bank-galati-1 | measured_flood | 2022-05-04 | [2022-05-05](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.44500&lng=28.17000&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2022-05-05T00%3A00%3A00.000Z&toTime=2022-05-05T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water | dark green cropland, no flooding (tip of Northern corner covered by a cloud) |
| flood-bank-galati-1 | measured_flood | 2022-05-16 | [2022-05-17](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.44500&lng=28.17000&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2022-05-17T00%3A00%3A00.000Z&toTime=2022-05-17T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water | dark green/dry plot, no flood |
| flood-north-2 | measured_flood | 2017-01-12 | [2017-01-13](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.80130&lng=27.65250&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2017-01-13T00%3A00%3A00.000Z&toTime=2017-01-13T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no clear image | plot is white (no idea why, can't tell whether it's clouds or snow) |
| flood-north-2 | measured_flood | 2017-01-18 | [2017-01-16](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.80130&lng=27.65250&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2017-01-16T00%3A00%3A00.000Z&toTime=2017-01-16T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no clear image | plot is white (looks more like snow, still unsure) |
| flood-north-2 | measured_flood | 2017-01-26 | [2017-01-26](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.80130&lng=27.65250&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2017-01-26T00%3A00%3A00.000Z&toTime=2017-01-26T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no clear image | plot is white (starting to think it's just snow) |
| flood-north-2 | measured_flood | 2019-03-15 | [2019-03-14](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.80130&lng=27.65250&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2019-03-14T00%3A00%3A00.000Z&toTime=2019-03-14T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water | darker brown plot, no water |
| flood-north-2 | measured_flood | 2019-03-21 | [2019-03-19](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.80130&lng=27.65250&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2019-03-19T00%3A00%3A00.000Z&toTime=2019-03-19T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water | small cloud to the side, but still can tell that the plot is completely dry; dark brown |
| flood-north-2 | measured_flood | 2019-03-27 | [2019-03-27](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.80130&lng=27.65250&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2019-03-27T00%3A00%3A00.000Z&toTime=2019-03-27T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water | dark brown land, completely dry |
| flood-north-2 | measured_flood | 2019-04-02 | [2019-04-01](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.80130&lng=27.65250&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2019-04-01T00%3A00%3A00.000Z&toTime=2019-04-01T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water | dry, dark brown |
| flood-north-2 | measured_flood | 2019-04-10 | [2019-04-11](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.80130&lng=27.65250&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2019-04-11T00%3A00%3A00.000Z&toTime=2019-04-11T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no clear image | huge cloud covers the whole plot, no visibility |
| flood-north-2 | measured_flood | 2020-03-03 | [2020-03-03](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.80130&lng=27.65250&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2020-03-03T00%3A00%3A00.000Z&toTime=2020-03-03T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no clear image | clouds cover everything |
| flood-north-2 | measured_flood | 2021-04-28 | [2021-04-25](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.80130&lng=27.65250&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2021-04-25T00%3A00%3A00.000Z&toTime=2021-04-25T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water | dry, dark brown |
| flood-north-2 | measured_flood | 2021-05-03 | [2021-05-02](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.80130&lng=27.65250&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2021-05-02T00%3A00%3A00.000Z&toTime=2021-05-02T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no clear image | fully covered by clouds |
| flood-north-2 | measured_flood | 2021-05-05 | [2021-05-05](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.80130&lng=27.65250&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2021-05-05T00%3A00%3A00.000Z&toTime=2021-05-05T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water | no visible water on plot |
| flood-north-2 | measured_flood | 2021-05-09 | [2021-05-10](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.80130&lng=27.65250&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2021-05-10T00%3A00%3A00.000Z&toTime=2021-05-10T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water | dry plot |
| flood-north-2 | measured_flood | 2023-04-25 | [2023-04-27](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.80130&lng=27.65250&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2023-04-27T00%3A00%3A00.000Z&toTime=2023-04-27T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water | no flooding visible |
| flood-north-2 | measured_flood | 2023-05-07 | [2023-05-07](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.80130&lng=27.65250&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2023-05-07T00%3A00%3A00.000Z&toTime=2023-05-07T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no clear image | clouds mostly cover the plot |
| flood-north-2 | measured_flood | 2024-09-10 | [2024-09-08](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.80130&lng=27.65250&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2024-09-08T00%3A00%3A00.000Z&toTime=2024-09-08T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water | driest plot so far |
| flood-north-2 | measured_flood | 2024-09-21 | [2024-09-21](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.80130&lng=27.65250&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2024-09-21T00%3A00%3A00.000Z&toTime=2024-09-21T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water | dry plot |
| flood-southeast-1 | measured_flood | 2020-02-26 | [2020-02-27](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.53120&lng=28.13530&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2020-02-27T00%3A00%3A00.000Z&toTime=2020-02-27T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water | dark brown, dry land |
| flood-southeast-1 | measured_flood | 2020-02-28 | [2020-02-27](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.53120&lng=28.13530&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2020-02-27T00%3A00%3A00.000Z&toTime=2020-02-27T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water | same image as before? |
| flood-southeast-1 | measured_flood | 2021-03-30 | [2021-03-31](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.53120&lng=28.13530&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2021-03-31T00%3A00%3A00.000Z&toTime=2021-03-31T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no clear image | clouds everywhere |
| flood-southeast-1 | measured_flood | 2021-04-05 | [2021-04-05](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.53120&lng=28.13530&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2021-04-05T00%3A00%3A00.000Z&toTime=2021-04-05T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water | green plants, no visible water |
| flood-southeast-1 | measured_flood | 2021-04-11 | [2021-04-12](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.53120&lng=28.13530&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2021-04-12T00%3A00%3A00.000Z&toTime=2021-04-12T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water | green plants, no visible water |
| flood-southeast-1 | measured_flood | 2022-04-10 | [2022-04-10](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.53120&lng=28.13530&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2022-04-10T00%3A00%3A00.000Z&toTime=2022-04-10T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no clear image | large cloud covers the whole pass |
| flood-southeast-1 | measured_flood | 2022-04-22 | [2022-04-22](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.53120&lng=28.13530&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2022-04-22T00%3A00%3A00.000Z&toTime=2022-04-22T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no clear image | fully covered by clouds |
| flood-southeast-1 | measured_flood | 2023-01-19 | [2023-01-20](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.53120&lng=28.13530&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2023-01-20T00%3A00%3A00.000Z&toTime=2023-01-20T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no clear image | clouds cover everything west of the Prut |
| flood-southeast-1 | measured_flood | 2023-03-08 | [2023-03-08](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.53120&lng=28.13530&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2023-03-08T00%3A00%3A00.000Z&toTime=2023-03-08T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no clear image | clouds |
| floodplain-dry-1 | measured_flood | 2020-05-14 | [2020-05-15](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.37165&lng=27.99599&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2020-05-15T00%3A00%3A00.000Z&toTime=2020-05-15T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no clear image | cloud covers whole image |
| floodplain-dry-1 | measured_flood | 2022-03-17 | [2022-03-18](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.37165&lng=27.99599&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2022-03-18T00%3A00%3A00.000Z&toTime=2022-03-18T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no clear image | plot covered by a huge cloud |
| floodplain-dry-2 | measured_flood | 2021-05-05 | [2021-05-05](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.54547&lng=27.59451&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2021-05-05T00%3A00%3A00.000Z&toTime=2021-05-05T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no clear image | partially covered by clouds, can't get any information about the plot |
| floodplain-dry-2 | measured_flood | 2021-05-09 | [2021-05-10](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.54547&lng=27.59451&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2021-05-10T00%3A00%3A00.000Z&toTime=2021-05-10T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water | dark green cropland, no water |
| floodplain-dry-2 | measured_flood | 2021-05-16 | [2021-05-15](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.54547&lng=27.59451&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2021-05-15T00%3A00%3A00.000Z&toTime=2021-05-15T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water | darker green, still no water |
| floodplain-dry-3 | measured_flood | 2020-02-26 | [2020-02-27](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.53363&lng=28.13537&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2020-02-27T00%3A00%3A00.000Z&toTime=2020-02-27T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water | dark brown, dry land |
| floodplain-dry-3 | measured_flood | 2021-03-30 | [2021-03-31](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.53363&lng=28.13537&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2021-03-31T00%3A00%3A00.000Z&toTime=2021-03-31T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no clear image | clouds everywhere |
| floodplain-dry-3 | measured_flood | 2021-04-11 | [2021-04-12](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.53363&lng=28.13537&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2021-04-12T00%3A00%3A00.000Z&toTime=2021-04-12T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no water | green plants, no visible water |
| floodplain-dry-3 | measured_flood | 2022-04-10 | [2022-04-10](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.53363&lng=28.13537&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2022-04-10T00%3A00%3A00.000Z&toTime=2022-04-10T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no clear image | large cloud covers the whole pass |
| floodplain-dry-3 | measured_flood | 2022-04-22 | [2022-04-22](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.53363&lng=28.13537&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2022-04-22T00%3A00%3A00.000Z&toTime=2022-04-22T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no clear image | fully covered by clouds |
| floodplain-dry-3 | measured_flood | 2023-01-19 | [2023-01-20](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.53363&lng=28.13537&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2023-01-20T00%3A00%3A00.000Z&toTime=2023-01-20T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no clear image | clouds cover everything west of the Prut |
| floodplain-dry-3 | measured_flood | 2023-03-08 | [2023-03-08](https://browser.dataspace.copernicus.eu/?zoom=15&lat=45.53363&lng=28.13537&themeId=DEFAULT-THEME&visualizationUrl=U2FsdGVkX18rklCTHWwCOGdUSvJ7djOkj8huQRmhp3LEmRNTdhNjCUprv7IH%2BdnfSjd30oJZzqtEA4w%2FCO08%2BoYhvxipNIen2yJR9tmdn81TmQquI71x8GJynd3ELdSj&datasetId=S2_L2A_CDAS&fromTime=2023-03-08T00%3A00%3A00.000Z&toTime=2023-03-08T23%3A59%3A59.999Z&layerId=7-NDWI&demSource3D=%22MAPZEN%22&cloudCoverage=100&dateMode=SINGLE&panel=layers) | no clear image | clouds |
