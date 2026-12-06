"""CHECK (better ground motion, step 1): what would a separate "ground nearby" line show?

The plot's own ground status doesn't change here: this only counts EGMS Ortho cells AROUND a plot.

Definitions, fixed on 4 Dec 2026 before the first run:
  inside    cells whose centre is inside the plot (the API's rule)
  unknown   no inside cell with data, or fewer than half of the inside cells with data (GROUND_MIN_SHARE)
  nearby    cells with data whose centre is outside the plot and at most 250 m / 500 m from its edge
  plots     data/sample/plots.geojson, reported apart from the random squares (they were chosen by hand)
  cropland  500 random squares, area uniform in 1-10 ha, sides along the EPSG:3035 grid, centre uniform in the
            AOI, square and its 500 m surroundings wholly inside the AOI, at least 90 % of the square's
            WorldCover pixels cropland (class 40)
  built     500 squares of the same sizes, centred within a cell that has data, any land cover, kept only if
            the plot is `measured`. They test whether the nearby median predicts the inside median. They sit
            mostly on buildings and roads, so a good match here would NOT show that it works on fields.

Pass marks for option B, proposed 4 Dec 2026 before the first run (NOT yet agreed with the lead), both needed:
  coverage  at least 60 % of the unknown cropland squares have 5 or more nearby cells within 500 m
  match     on the built squares, the median |nearby (500 m) - inside| is at most 1.0 mm/yr, and smaller than
            when every plot is simply given the median of all cells (otherwise "nearby" adds nothing)

  uv run python checks/ground_nearby/nearby.py
  uv run python checks/ground_nearby/nearby.py --n 500 --seed 1

Needs data/processed/ground.tif and worldcover.tif. Writes the random squares and their numbers into run/ next
to this file (not to be pushed).
"""
import argparse
import json
import math
import random
import sys
from pathlib import Path

import numpy as np
import rasterio
from rasterio.features import bounds, geometry_mask
from rasterio.warp import Resampling, reproject, transform, transform_geom
from rasterio.windows import Window, from_bounds

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "pipeline"))
import flood_common  # noqa: E402
from ground import CRS, OUT as GROUND, plot_cells  # noqa: E402

PLOTS = ROOT / "data" / "sample" / "plots.geojson"
COVER = ROOT / "data" / "processed" / "worldcover.tif"
RUN = Path(__file__).resolve().parent / "run"
MIN_SHARE = 0.5  # GROUND_MIN_SHARE in api/main.py
RADII = (250, 500)  # m
COUNTS = (1, 5)  # "at least this many nearby cells"
SIZES_HA = (1, 10)
CROPLAND, BUILT = 40, 50  # WorldCover classes
CROP_MIN = 0.9
N_SQUARES = 500  # random cropland squares per set; ground_calibrated uses the same
CLASSES = {10: "tree", 20: "shrub", 30: "grass", 40: "cropland", 50: "built-up", 60: "bare", 80: "water",
           90: "wetland"}
PASS_COVERAGE, PASS_MATCH_MM = 0.6, 1.0


def distance_to_edge(x, y, rings):
    """Distance in metres from each point (x, y arrays) to the nearest edge of the polygon's rings."""
    best = np.full(x.shape, np.inf)
    for ring in rings:
        for (ax, ay), (bx, by) in zip(ring[:-1], ring[1:]):
            dx, dy = bx - ax, by - ay
            length2 = dx * dx + dy * dy
            t = np.clip(((x - ax) * dx + (y - ay) * dy) / length2, 0, 1) if length2 else 0
            best = np.minimum(best, np.hypot(x - ax - t * dx, y - ay - t * dy))
    return best


def measure(geom, band, tf):
    """One EPSG:3035 polygon: its inside cells, and per radius the nearby cells with data (values, rows, cols)."""
    inside = geometry_mask([geom], out_shape=band.shape, transform=tf, all_touched=False, invert=True)
    own = band[inside]
    own_data = own[np.isfinite(own)]
    measured = own_data.size > 0 and own_data.size / own.size >= MIN_SHARE
    reach = max(RADII)
    left, bottom, right, top = bounds(geom)
    col0, row0 = ~tf * (left - reach, top + reach)
    col1, row1 = ~tf * (right + reach, bottom - reach)
    cut = row0 < 0 or col0 < 0 or row1 > band.shape[0] or col1 > band.shape[1]  # surroundings leave the grid
    r0, r1 = max(int(row0), 0), min(math.ceil(row1), band.shape[0])
    c0, c1 = max(int(col0), 0), min(math.ceil(col1), band.shape[1])
    rows, cols = np.mgrid[r0:r1, c0:c1]
    x, y = tf.c + (cols + 0.5) * tf.a, tf.f + (rows + 0.5) * tf.e
    outside = ~inside[rows, cols] & np.isfinite(band[rows, cols])
    dist = distance_to_edge(x, y, geom["coordinates"])
    near = {}
    for radius in RADII:
        m = outside & (dist <= radius)
        near[radius] = (band[rows[m], cols[m]], rows[m], cols[m])
    return {"fit": int(own.size), "own": int(own_data.size), "measured": bool(measured),
            "own_median": float(np.median(own_data)) if own_data.size else None, "near": near, "cut": bool(cut)}


def square(x, y, side):
    h = side / 2
    ring = [(x - h, y - h), (x + h, y - h), (x + h, y + h), (x - h, y + h), (x - h, y - h)]
    return {"type": "Polygon", "coordinates": [ring]}


def in_aoi(geom, margin):
    """Is the square's bounding box, grown by `margin` metres, wholly inside the lon/lat AOI?"""
    left, bottom, right, top = bounds(geom)
    grown = square((left + right) / 2, (bottom + top) / 2, right - left + 2 * margin)
    lon, lat = zip(*transform_geom(CRS, "EPSG:4326", grown)["coordinates"][0])
    a = flood_common.AOI
    return min(lon) >= a[0] and min(lat) >= a[1] and max(lon) <= a[2] and max(lat) <= a[3]


def cropland_of(geom, cover):
    """Share of the square's WorldCover pixels (centre inside, with data) that are cropland."""
    g = transform_geom(CRS, cover.crs, geom)
    w = from_bounds(*bounds(g), cover.transform)
    col, row = math.floor(w.col_off), math.floor(w.row_off)
    window = Window(col, row, math.ceil(w.col_off + w.width) - col, math.ceil(w.row_off + w.height) - row)
    codes = cover.read(1, window=window, boundless=True, fill_value=0)
    inside = geometry_mask([g], out_shape=codes.shape, transform=cover.window_transform(window), invert=True)
    codes = codes[inside & (codes > 0)]
    return float((codes == CROPLAND).mean()) if codes.size else 0.0


def random_squares(n, rng, propose, keep):
    found, tries = [], 0
    while len(found) < n:
        tries += 1
        if tries > n * 2000:
            sys.exit(f"only {len(found)} of {n} squares after {tries} tries")
        area = rng.uniform(*SIZES_HA)
        x, y = propose()
        geom = square(x, y, math.sqrt(area * 10_000))
        if (result := keep(geom)) is not None:
            found.append({"area_ha": area, "geometry": geom, **result})
    return found, tries


def cropland_squares(rng, n, band, tf, cover):
    """n random cropland squares inside the AOI, drawn from rng. Step 1 and step 2 both call this, so they get the same squares."""
    lon, lat = [flood_common.AOI[0], flood_common.AOI[2]], [flood_common.AOI[1], flood_common.AOI[3]]

    def anywhere():
        x, y = transform("EPSG:4326", CRS, [rng.uniform(*lon)], [rng.uniform(*lat)])
        return x[0], y[0]

    def crop(geom):
        if not in_aoi(geom, max(RADII)):
            return None
        share = cropland_of(geom, cover)
        return {"cropland": share, **measure(geom, band, tf)} if share >= CROP_MIN else None

    return random_squares(n, rng, anywhere, crop)


def class_shares(band, tf):
    """Per WorldCover class, its share of every EGMS cell (NaN where the cell has no WorldCover data)."""
    with rasterio.open(COVER) as src:
        codes, src_tf, src_crs = src.read(1), src.transform, src.crs
    shares = {}
    for code in CLASSES:
        mask = np.where(codes == 0, np.nan, (codes == code).astype("float32")).astype("float32")
        out = np.full(band.shape, np.nan, dtype="float32")
        reproject(mask, out, src_transform=src_tf, src_crs=src_crs, src_nodata=np.nan, dst_transform=tf,
                  dst_crs=CRS, dst_nodata=np.nan, resampling=Resampling.average)
        shares[code] = out
    return shares


def pct(a, b):
    return f"{a}/{b} ({a / b:.0%})" if b else "0/0"


def quantiles(values, qs=(5, 25, 50, 75, 95)):
    return "  ".join(f"p{q} {v:+.1f}" for q, v in zip(qs, np.percentile(values, qs)))


def counts_table(title, items):
    groups = [("all", items), ("unknown", [i for i in items if not i["measured"]])]
    print(f"\n{title}")
    print(f"{'group':<9} {'radius':>6} " + " ".join(f"{f'>= {k} cells':>16}" for k in COUNTS) + "  cells (median)")
    for name, group in groups:
        for radius in RADII:
            sizes = [i["near"][radius][0].size for i in group]
            cols = " ".join(f"{pct(sum(s >= k for s in sizes), len(group)):>16}" for k in COUNTS)
            print(f"{name:<9} {radius:5d}m {cols}  {np.median(sizes) if sizes else 0:.0f}")


def velocity_table(items):
    """Nearby velocity of the unknown plots that have at least 5 nearby cells."""
    for radius in RADII:
        values = [i["near"][radius][0] for i in items if not i["measured"] and i["near"][radius][0].size >= 5]
        if not values:
            print(f"  {radius} m: no unknown plot with 5 nearby cells")
            continue
        medians = np.array([np.median(v) for v in values])
        iqr = np.array([np.subtract(*np.percentile(v, (75, 25))) for v in values])
        full = np.array([v.max() - v.min() for v in values])
        print(f"  {radius} m, {len(values)} unknown plots with >= 5 cells")
        print(f"    nearby median, mm/yr, across plots:  {quantiles(medians)}")
        print(f"    share with |nearby median| <= 1 / 2 mm/yr: {np.mean(np.abs(medians) <= 1):.0%} / "
              f"{np.mean(np.abs(medians) <= 2):.0%}")
        print(f"    spread inside one surrounding: interquartile range median {np.median(iqr):.1f}, "
              f"p90 {np.percentile(iqr, 90):.1f}; max - min median {np.median(full):.1f} mm/yr")


def land_under(items, shares, band):
    """What the nearby cells (500 m, unknown plots) sit on, against all cells with data."""
    near = [i["near"][500] for i in items if not i["measured"]]
    rows = np.concatenate([n[1] for n in near])
    cols = np.concatenate([n[2] for n in near])
    data = np.isfinite(band)
    print(f"\nLand cover under the nearby cells (500 m, unknown cropland squares, {rows.size} cell uses), "
          "mean share of a cell:")
    print(f"{'class':<10} {'nearby':>8} {'all data cells':>15} {'all cells':>10}")
    for code, name in CLASSES.items():
        s = shares[code]
        print(f"{name:<10} {np.nanmean(s[rows, cols]):8.1%} {np.nanmean(s[data]):15.1%} {np.nanmean(s):10.1%}")
    print(f"nearby cells with any built-up pixel: {np.mean(shares[BUILT][rows, cols] > 0):.0%}; "
          f"at least 10 % built-up: {np.mean(shares[BUILT][rows, cols] >= 0.1):.0%}")


def match(items, overall):
    out = {}
    for radius in RADII:
        pairs = [(i["own_median"], float(np.median(i["near"][radius][0]))) for i in items
                 if i["near"][radius][0].size >= 5]
        own, near = np.array(pairs).T
        diff, base = np.abs(near - own), np.abs(overall - own)
        print(f"  {radius} m, {len(pairs)} squares: |nearby - inside| median {np.median(diff):.2f}, "
              f"p90 {np.percentile(diff, 90):.2f} mm/yr; within 1 / 2 mm/yr: {np.mean(diff <= 1):.0%} / "
              f"{np.mean(diff <= 2):.0%}")
        print(f"        same, giving every square the median of all cells ({overall:+.1f}): median "
              f"{np.median(base):.2f}, p90 {np.percentile(base, 90):.2f}; correlation nearby vs inside "
              f"r = {np.corrcoef(own, near)[0, 1]:.2f}")
        moving = np.abs(own - overall) > 2
        if moving.any():
            shown = np.abs(near[moving] - overall) > 2
            print(f"        squares whose inside differs from that median by > 2 mm/yr: {moving.sum()}; the "
                  f"nearby median differs by > 2 too on {shown.sum()}")
        out[radius] = (float(np.median(diff)), float(np.median(base)))
    return out


def self_check():
    """A 100 m plot on one cell, every cell with data: the count of cells within 250 m of its edge
    matches a brute-force count of cell centres."""
    tf = rasterio.transform.from_origin(0, 2000, 100, 100)
    r = measure(square(1050, 1050, 100), np.zeros((20, 20), dtype="float32"), tf)
    ring = r["near"][250][0].size
    centres = [(100 * i, 100 * j) for i in range(-5, 6) for j in range(-5, 6) if (i, j) != (0, 0)]
    want = sum(math.hypot(max(abs(x) - 50, 0), max(abs(y) - 50, 0)) <= 250 for x, y in centres)
    assert r["fit"] == 1 and r["measured"] and ring == want, (r["fit"], ring, want)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--n", type=int, default=N_SQUARES, help="random squares per set")
    p.add_argument("--seed", type=int, default=0)
    a = p.parse_args()
    for path in (GROUND, COVER):
        if not path.exists():
            sys.exit(f"{path} not found: copy it from the team Drive")
    self_check()
    with rasterio.open(GROUND) as src:
        band, tf, release = src.read(1), src.transform, src.tags().get("RELEASE", "?")
        grid = src.bounds
    overall = float(np.median(band[np.isfinite(band)]))
    print(f"ground.tif release {release}: {np.isfinite(band).sum()} cells with data, median {overall:+.1f} mm/yr; "
          f"seed {a.seed}")

    plots = []
    for f in json.loads(PLOTS.read_text())["features"]:
        geom = transform_geom("EPSG:4326", CRS, f["geometry"])
        r = measure(geom, band, tf)
        _, fit, own, _ = plot_cells(f["geometry"], band, tf)
        assert (fit, own) == (r["fit"], r["own"])  # same inside cells as pipeline/ground.py
        plots.append({"name": f["properties"]["name"], **r})
    print(f"\nPart 1: the {len(plots)} sample plots (n = cells with data, med = their median mm/yr)")
    print(f"{'name':<22} {'inside':>7} {'status':<9} {'n250':>4} {'med250':>6} {'n500':>4} {'med500':>6}")
    for q in plots:
        cells = []
        for radius in RADII:
            v = q["near"][radius][0]
            cells.append(f"{v.size:4d} {f'{np.median(v):+.1f}' if v.size else '-':>6}")
        inside = f"{q['own']} of {q['fit']}"
        print(f"{q['name']:<22} {inside:>7} {'measured' if q['measured'] else 'unknown':<9} {' '.join(cells)}"
              f"{'  (surroundings cut by the grid edge)' if q['cut'] else ''}")
    counts_table("Sample plots with nearby cells", plots)
    print("Nearby velocity, sample plots:")
    velocity_table(plots)

    rng = random.Random(a.seed)
    with rasterio.open(COVER) as cover:
        fields, tries = cropland_squares(rng, a.n, band, tf, cover)
    unknown = sum(not f["measured"] for f in fields)
    own = sum(f["own"] > 0 for f in fields)
    print(f"\nPart 2: {len(fields)} random cropland squares ({tries} tries)")
    print(f"  own status unknown: {pct(unknown, len(fields))}; at least one inside cell with data: "
          f"{pct(own, len(fields))}")
    counts_table("Cropland squares with nearby cells", fields)
    print("by size (unknown squares, >= 5 cells):")
    for lo, hi in ((1, 3), (3, 6), (6, 10)):
        group = [f for f in fields if not f["measured"] and lo <= f["area_ha"] < hi]
        print(f"  {lo}-{hi} ha: " + ", ".join(
            f"{r} m {pct(sum(f['near'][r][0].size >= 5 for f in group), len(group))}" for r in RADII))
    print("Nearby velocity, cropland squares:")
    velocity_table(fields)
    land_under(fields, class_shares(band, tf), band)

    rows, cols = np.nonzero(np.isfinite(band))

    def on_data():
        i = rng.randrange(rows.size)
        return tf * (cols[i] + rng.random(), rows[i] + rng.random())

    def built(geom):
        if not in_aoi(geom, max(RADII)):
            return None
        r = measure(geom, band, tf)
        return r if r["measured"] else None

    measured, tries = random_squares(a.n, rng, on_data, built)
    print(f"\nPart 3: does nearby predict inside? {len(measured)} measured squares ({tries} tries)")
    matched = match(measured, overall)

    group = [f for f in fields if not f["measured"]]
    coverage = np.mean([f["near"][500][0].size >= 5 for f in group])
    diff, base = matched[500]
    ok_cov, ok_match = coverage >= PASS_COVERAGE, diff <= PASS_MATCH_MM and diff < base
    print("\nPass marks for option B (proposed, not agreed):")
    print(f"  coverage {coverage:.0%} (needs >= {PASS_COVERAGE:.0%}): {'pass' if ok_cov else 'FAIL'}")
    print(f"  match    {diff:.2f} mm/yr (needs <= {PASS_MATCH_MM} and < {base:.2f}): "
          f"{'pass' if ok_match else 'FAIL'}")

    RUN.mkdir(exist_ok=True)
    out = RUN / "cropland_squares.geojson"
    out.write_text(json.dumps({"type": "FeatureCollection", "features": [
        {"type": "Feature", "geometry": transform_geom(CRS, "EPSG:4326", f["geometry"]),
         "properties": {"area_ha": round(f["area_ha"], 2), "cropland": round(f["cropland"], 3),
                        "inside": f"{f['own']} of {f['fit']}", "measured": f["measured"],
                        **{f"n{r}": int(f["near"][r][0].size) for r in RADII},
                        **{f"median{r}": round(float(np.median(f['near'][r][0])), 1)
                           for r in RADII if f["near"][r][0].size}}} for f in fields]}))
    print(f"\nwrote {out}")


if __name__ == "__main__":
    main()
