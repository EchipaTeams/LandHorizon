# Would a "ground nearby" line help? (better ground motion, step 1)

Date: 4 Dec 2026. Measured, not decided: decisions live in [architecture.md](../../architecture.md). Step 2 (Calibrated points) is in [ground-calibrated.md](ground-calibrated.md).

Script: `uv run python checks/ground_nearby/nearby.py` (`--seed 0`, the default). Data: `ground.tif` (EGMS Ortho vertical, release 2020-2025) and `worldcover.tif` (ESA WorldCover 2021). No download.

## Method
Fixed in the script before the first run.
- **Nearby:** cells with data whose centre is outside the plot and at most 250 m or 500 m from its edge.
- **Unknown:** the API's rule (no inside cell with data, or fewer than half).
- **Plots:** the 29 sample plots, and 500 random cropland squares (1–10 ha, at least 90 % WorldCover cropland, square and 500 m around it inside the AOI).
- **Nearby against inside:** 500 further squares that are `measured`, any land cover, centred within a cell with data.
- **Pass marks for option B, proposed before the run, not yet agreed with the lead:** at least 60 % of unknown cropland squares have 5 or more cells within 500 m; and on the measured squares the median |nearby − inside| is at most 1.0 mm/yr and smaller than when every square is given the median of all cells (−0.6).

## How many unknown plots get a nearby line

| Group | Radius | At least 1 cell | At least 5 cells |
|---|---|---|---|
| Unknown sample plots (27 of 29) | 250 m | 8 (30 %) | 3 (11 %) |
| Unknown sample plots | 500 m | 9 (33 %) | 7 (26 %) |
| Unknown cropland squares (497 of 500) | 250 m | 84 (17 %) | 23 (5 %) |
| Unknown cropland squares | 500 m | 174 (35 %) | 84 (17 %) |

- **99 % of the cropland squares are unknown;** 9 of 500 (2 %) have any inside cell with data.
- **About two cropland squares in three have no cell at all within 500 m.**
- **Size makes little difference:** 16–18 % get 5 cells within 500 m in each of 1–3, 3–6 and 6–10 ha.
- **Seeds 1 and 2** give 17–19 % at 500 m and 5–6 % at 250 m (at least 5 cells).

## What the nearby value says
Unknown cropland squares with at least 5 nearby cells, seed 0:

| | 250 m (23 squares) | 500 m (84 squares) |
|---|---|---|
| Nearby median, mm/yr: p5 / p50 / p95 | −6.3 / −0.8 / +0.1 | −4.4 / −0.7 / +0.6 |
| Share with \|nearby median\| ≤ 2 mm/yr | 65 % | 81 % |
| Interquartile range inside one surrounding (median) | 0.7 | 1.1 |

2 mm/yr is only a yardstick here, not a stability threshold (decision 5: no classes). At 250 m the sample is small and moves with the seed (65–79 % within 2 mm/yr).

## What the nearby cells sit on
Mean land cover of the cells used at 500 m (unknown cropland squares, seed 0):

| Class | Nearby cells | All cells with data | All cells |
|---|---|---|---|
| Cropland | 32 % | 15 % | 68 % |
| Grass | 37 % | 35 % | 16 % |
| Built-up | 20 % | 32 % | 4 % |
| Tree | 10 % | 17 % | 8 % |

- **Built-up is about 4–5 times more common under the nearby cells than in the area as a whole** (15–20 % across seeds, against 4 %). 53 % of nearby cells hold some built-up pixel.
- **This is the cell's land cover, not the reflector.** A cell that is mostly grass or cropland may get its signal from one building or road in it. These numbers can't say which.

## Does nearby predict inside?
500 measured squares, seed 0:

| | 250 m | 500 m |
|---|---|---|
| \|nearby − inside\|, median / p90, mm/yr | 0.35 / 1.25 | 0.40 / 1.54 |
| The same with −0.6 for every square | 0.60 / 2.14 | 0.60 / 2.18 |
| Correlation, nearby against inside | 0.85 | 0.82 |
| Inside differs from −0.6 by over 2 mm/yr, and nearby does too | 27 of 54 | 25 of 55 |

- **Nearby is usually close to inside, but only somewhat better than one number for everyone.**
- **It misses about half of the squares that move differently** (41–57 % caught across seeds and radii).
- **This doesn't show it works on fields.** These squares have their own data, so they sit mostly on reflecting surfaces. There is no inside value to compare with on an unmeasured field.

## Pass marks

| Mark | Needed | Result (seeds 0–2) | |
|---|---|---|---|
| Coverage, 5 cells within 500 m | ≥ 60 % | 17–19 % | **fail** |
| Match, median \|nearby − inside\| | ≤ 1.0 and < 0.60 mm/yr | 0.35–0.40 | pass |

## Reading
- **Option B would add a line to about 1 unknown cropland plot in 6** (5 cells, 500 m), or 1 in 3 if a single cell were enough. It changes no status.
- **By the proposed marks, B isn't recommended.** The marks are a proposal: the lead may weigh "some context for 1 plot in 6" differently, and that choice would then be made with the numbers known.
- **If B is built anyway,** the line should give the radius and the cell count, say that it is not the plot, say that the cells include buildings and roads, and say nothing when there are too few cells.

## Limits
- One area (Galați) and one release.
- The sample plots were chosen by hand, mostly to test flood. The random squares are not real parcels: they are axis-aligned squares and may overlap.
- WorldCover is a 2021 map; its cropland accuracy around Galați hasn't been checked.
- `plateau-1` is `unknown` only because no cell centre falls inside it, yet has 49 cells within 500 m: it is not the typical field.
