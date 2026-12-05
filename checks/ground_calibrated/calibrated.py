"""CHECK (better ground motion, step 2): do EGMS Calibrated (L2b) points land inside the plots Ortho leaves unknown?

Nothing in the API changes here: this only counts L2b measurement points inside plots, per satellite track.

Definitions, fixed on 4 Dec 2026 before the first run (before any L2b file was opened):
  data      EGMS Calibrated (L2b), downloaded by hand from EGMS Explorer into data/raw/egms_l2b/: every burst of one
            ascending track (58) and one descending track (109) that intersects the AOI (pipeline/flood_common.py).
            The release, tracks and burst IDs are printed from the file names. Column names and the coordinate
            system are read from the files themselves, not assumed.
  tracks    kept apart throughout: ascending and descending are never combined, averaged or compared as one number.
            Within a track, points that appear in two overlapping bursts are counted once (same pid, else the same
            position), and the number dropped is reported.
  values    mean_velocity is along the satellite's line of sight (LOS), not vertical. It is reported as LOS per track
            and never as velocity_mm_yr; nothing is converted to vertical.
  covered   a plot is covered by a track only if it lies wholly inside the union of that track's burst footprints
            (from the zip's own metadata if it has one, else the CDSE burst catalogue footprint of the same burst).
            A plot outside is "not covered", never "0 points".
  inside    points inside the plot; "deep" = points at least 15 m inside the edge (point positions are good to
            about 8-12 m). Reported: plots with >= 1 and >= 3 points, inside and deep, per track.
  Ortho     next to it, the Ortho cells with data whose centre is inside the same plot (the API's rule, ground.tif).
  unknown   the API's rule on ground.tif: no inside cell with data, or fewer than half of them (GROUND_MIN_SHARE).
  plots     data/sample/plots.geojson, reported apart (chosen by hand); and the 500 random cropland squares of step 1,
            made by checks/ground_nearby/nearby.py with the same seed (0): area uniform 1-10 ha, sides along the
            EPSG:3035 grid, centre uniform in the AOI, at least 90 % WorldCover class 40, square and 500 m around it
            inside the AOI. Only the squares covered by at least one track are counted; how many is reported.
  points in unknown plots, per track: the WorldCover class under each point, and the quantiles of
            temporal_coherence, mean_velocity (LOS) and mean_velocity_std.

Pass mark for option A, proposed 4 Dec 2026 before the first run; agreed by the lead on 5 Dec 2026 (asked before the run):
  at least 30 % of the unknown cropland squares covered by at least one track have 3 or more deep points
  (at least 15 m inside the edge) on at least one track.

Not done here, on purpose: no all_touched=True, no borrowing of the nearest value, no change to GROUND_MIN_SHARE,
api/main.py or the contract.

  uv run python checks/ground_calibrated/calibrated.py
  uv run python checks/ground_calibrated/calibrated.py --seed 1

Needs data/processed/ground.tif, worldcover.tif and the L2b zips (or their CSVs) in data/raw/egms_l2b/. Writes the
squares, their counts and the points inside plots into run/ next to this file (not to be pushed).
"""
import argparse
import csv
import io
import json
import re
import sys
import zipfile
from pathlib import Path

import random

import numpy as np
import rasterio
from rasterio.features import bounds
from rasterio.warp import transform, transform_geom

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / "checks" / "ground_nearby"))
# The squares, the Ortho rule and the helpers are step 1's (nearby.py also puts pipeline/ on the path)
from nearby import (CLASSES, COVER, CRS, CROP_MIN, GROUND, PLOTS, RADII, cropland_of, distance_to_edge,  # noqa: E402
                    in_aoi, measure, pct, quantiles, random_squares, square)
import flood_common  # noqa: E402

RAW = ROOT / "data" / "raw" / "egms_l2b"
FOOTPRINTS = RAW / "burst_footprints_esa.geojson"
RUN = HERE / "run"
NAME = re.compile(r"EGMS_L2b_(\d{3})_(\d{4})_(IW\d)_(VV)_(\d{4})_(\d{4})_(\d+)$")
TEXT = ("pid",)
NUMBERS = ("mp_type", "easting", "northing", "temporal_coherence", "mean_velocity", "mean_velocity_std")
N_SQUARES = 500  # step 1's default --n, so the squares are the same
DEEP_M = 15
COUNTS = (1, 3)
COVER_STEP_M = 10
PASS_SHARE, PASS_POINTS = 0.3, 3


def read_zip(path):
    """The columns used here from one L2b zip's CSV, cached in run/points/ as .npz (the CSV is 150-380 MB)."""
    cache = RUN / "points" / f"{path.stem}.npz"
    if cache.exists():
        return dict(np.load(cache))
    with zipfile.ZipFile(path) as zf:
        (member,) = [n for n in zf.namelist() if n.endswith(".csv")]
        with zf.open(member) as f:
            rows = csv.reader(io.TextIOWrapper(f, "utf-8"))
            head = next(rows)
            idx = [head.index(c) for c in TEXT + NUMBERS]  # a missing column fails here, by name
            cols = list(zip(*([r[i] for i in idx] for r in rows)))
    out = {"pid": np.array(cols[0])}
    out |= {c: np.array(v, dtype="float64") for c, v in zip(NUMBERS, cols[1:])}
    cache.parent.mkdir(parents=True, exist_ok=True)
    np.savez(cache, **out)
    return out


def inside_polygon(x, y, rings):
    """Even-odd point-in-polygon test for arrays x, y (holes included, as rings of the same polygon)."""
    hit = np.zeros(x.shape, dtype=bool)
    for ring in rings:
        for (ax, ay), (bx, by) in zip(ring[:-1], ring[1:]):
            crosses = (ay > y) != (by > y)
            with np.errstate(divide="ignore", invalid="ignore"):
                at = ax + (y - ay) * (bx - ax) / (by - ay)
            hit ^= crosses & (x < at)
    return hit


def match_footprints(files, footprints):
    """Each file gets the ESA footprint of its track holding most of its points (EGMS burst numbers aren't ESA's)."""
    print("\nFootprint match (ESA burst holding most of a file's points, same track; sample of 20 000 points):")
    rng = np.random.default_rng(0)
    for f in files:
        pick = rng.choice(f["x"].size, min(20_000, f["x"].size), replace=False)
        x, y = f["x"][pick], f["y"][pick]
        shares = [(np.mean(inside_polygon(x, y, fp["rings"])), fp) for fp in footprints if fp["track"] == f["track"]]
        share, best = max(shares, key=lambda s: s[0])
        f["footprint"] = best if share >= 0.5 else None
        name = f"ESA {best['burst_id']} {best['swath']}" if f["footprint"] else "NONE"
        print(f"  {f['name']:<36} {f['x'].size:>8} points  -> {name:<18} holds {share:.0%} of them")


def load():
    footprints = [{"track": g["properties"]["track"], "swath": g["properties"]["swath"],
                   "burst_id": g["properties"]["burst_id"],
                   "rings": transform_geom("EPSG:4326", CRS, g["geometry"])["coordinates"]}
                  for g in json.loads(FOOTPRINTS.read_text())["features"]]
    files = []
    for path in sorted(RAW.glob("EGMS_L2b_*.zip")):
        m = NAME.match(path.stem)
        if not m:
            sys.exit(f"unexpected file name {path.name}")
        track, burst, swath, pol, y0, y1, version = m.groups()
        p = read_zip(path)
        files.append({"name": path.stem, "track": int(track), "burst": burst, "swath": swath,
                      "release": f"{y0}-{y1} v{version}", "x": p["easting"], "y": p["northing"], **p})
    releases = sorted({f["release"] for f in files})
    print(f"{len(files)} L2b files, release {', '.join(releases)}; tracks "
          + ", ".join(f"{t}: {sum(f['track'] == t for f in files)} files" for t in sorted({f['track'] for f in files})))
    return files, footprints


def in_aoi_points(x, y):
    lon, lat = transform(CRS, "EPSG:4326", x.tolist(), y.tolist())
    a = flood_common.AOI
    lon, lat = np.array(lon), np.array(lat)
    return (lon >= a[0]) & (lon <= a[2]) & (lat >= a[1]) & (lat <= a[3])


def tracks_of(files):
    """Per track: its points (duplicates across bursts removed, sorted by x) and its footprints."""
    out = {}
    for t in sorted({f["track"] for f in files}):
        fs = [f for f in files if f["track"] == t]
        pts = {k: np.concatenate([f[k] for f in fs]) for k in ("pid",) + NUMBERS}
        n = pts["pid"].size
        _, first = np.unique(pts["pid"], return_index=True)
        by_pid = n - first.size
        keep = np.sort(first)
        pos = np.round(pts["easting"][keep] * 100).astype("int64"), np.round(pts["northing"][keep] * 100).astype("int64")
        _, first_pos = np.unique(np.stack(pos, axis=1), axis=0, return_index=True)
        keep = keep[np.sort(first_pos)]
        by_pos = n - by_pid - keep.size
        pts = {k: v[keep] for k, v in pts.items()}
        order = np.argsort(pts["easting"], kind="stable")
        pts = {k: v[order] for k, v in pts.items()}
        direction = {58: "ascending", 109: "descending"}.get(t, "?")
        out[t] = {"direction": direction, "points": pts, "footprints": [f["footprint"] for f in fs]}
        print(f"  track {t} ({direction}): {len(fs)} files, {pts['pid'].size} points; duplicates dropped: "
              f"{by_pid} same pid, {by_pos} same position")
    return out


def covered(geom, footprints):
    """Is the polygon wholly inside the union of the footprints? Tested on its edge every COVER_STEP_M metres and on
    a COVER_STEP_M grid inside it (no shapely; the footprints are about 20 x 85 km, the plots at most a few hundred m)."""
    xs, ys = [], []
    for ring in geom["coordinates"]:
        for (ax, ay), (bx, by) in zip(ring[:-1], ring[1:]):
            k = max(int(np.hypot(bx - ax, by - ay) // COVER_STEP_M), 1)
            t = np.arange(k) / k
            xs.append(ax + t * (bx - ax))
            ys.append(ay + t * (by - ay))
    left, bottom, right, top = bounds(geom)
    gx, gy = np.meshgrid(np.arange(left, right, COVER_STEP_M), np.arange(bottom, top, COVER_STEP_M))
    gx, gy = gx.ravel(), gy.ravel()
    inner = inside_polygon(gx, gy, geom["coordinates"])
    x, y = np.concatenate(xs + [gx[inner]]), np.concatenate(ys + [gy[inner]])
    hit = np.zeros(x.shape, dtype=bool)
    for fp in footprints:
        hit |= inside_polygon(x, y, fp["rings"])
    return bool(hit.all())


def points_in(geom, pts):
    """Indices of the points inside the polygon, and their distance to its edge (m)."""
    left, bottom, right, top = bounds(geom)
    lo, hi = np.searchsorted(pts["easting"], [left, right])
    idx = np.arange(lo, hi)
    idx = idx[(pts["northing"][idx] >= bottom) & (pts["northing"][idx] <= top)]
    x, y = pts["easting"][idx], pts["northing"][idx]
    hit = inside_polygon(x, y, geom["coordinates"])
    idx, x, y = idx[hit], x[hit], y[hit]
    return idx, distance_to_edge(x, y, geom["coordinates"])


def count(geom, tracks):
    out = {}
    for t, tr in tracks.items():
        if not covered(geom, tr["footprints"]):
            out[t] = None  # not covered: never "0 points"
            continue
        idx, dist = points_in(geom, tr["points"])
        out[t] = {"idx": idx, "inside": int(idx.size), "deep": int((dist >= DEEP_M).sum())}
    return out


def self_check():
    """A 100 m square: a point at its centre is inside and 50 m deep; one 10 m in is inside, not deep; one outside
    isn't counted. A square inside one footprint is covered, one across its edge isn't."""
    sq = square(1050, 1050, 100)
    pts = {"easting": np.array([990.0, 1010.0, 1050.0]), "northing": np.array([1050.0, 1050.0, 1050.0])}
    idx, dist = points_in(sq, pts)
    assert idx.tolist() == [1, 2] and np.allclose(dist, [10, 50]), (idx, dist)
    fp = [{"rings": square(1000, 1000, 400)["coordinates"]}]
    assert covered(square(1000, 1000, 100), fp) and not covered(square(1180, 1000, 100), fp)


def cover_classes(xs, ys):
    """WorldCover class under each EPSG:3035 point (0 = no data or outside the grid)."""
    with rasterio.open(COVER) as src:
        codes, tf, crs = src.read(1), src.transform, src.crs
    x, y = transform(CRS, crs, xs.tolist(), ys.tolist())
    col, row = ~tf * (np.array(x), np.array(y))
    row, col = np.floor(row).astype(int), np.floor(col).astype(int)
    ok = (row >= 0) & (col >= 0) & (row < codes.shape[0]) & (col < codes.shape[1])
    out = np.zeros(row.shape, dtype=codes.dtype)
    out[ok] = codes[row[ok], col[ok]]
    return out


def counts_table(title, items, tracks):
    print(f"\n{title}")
    print(f"{'track':<17} {'group':<8} {'covered':>14} " + " ".join(
        f"{f'>= {k} {kind}':>16}" for kind in ("inside", "deep") for k in COUNTS) + "  points (median)")
    for t, tr in tracks.items():
        for name, group in (("all", items), ("unknown", [i for i in items if not i["measured"]])):
            cov = [i for i in group if i["l2b"][t] is not None]
            cols = " ".join(f"{pct(sum(i['l2b'][t][kind] >= k for i in cov), len(cov)):>16}"
                            for kind in ("inside", "deep") for k in COUNTS)
            med = np.median([i["l2b"][t]["inside"] for i in cov]) if cov else 0
            print(f"{t} {tr['direction']:<14} {name:<8} {pct(len(cov), len(group)):>14} {cols}  {med:.0f}")


def describe_points(items, tracks):
    """The points inside the unknown plots, per track: land cover under them and their values."""
    for t, tr in tracks.items():
        idx = [i["l2b"][t]["idx"] for i in items if not i["measured"] and i["l2b"][t] is not None]
        idx = np.concatenate(idx) if idx else np.array([], dtype=int)
        print(f"  track {t} ({tr['direction']}), {idx.size} points inside unknown plots (a point is counted once "
              f"per plot it falls in)")
        if not idx.size:
            continue
        p = {k: v[idx] for k, v in tr["points"].items()}
        codes = cover_classes(p["easting"], p["northing"])
        shares = ", ".join(f"{CLASSES.get(int(c), 'no data' if c == 0 else str(c))} {n / idx.size:.0%}"
                           for c, n in zip(*np.unique(codes, return_counts=True)))
        print(f"    WorldCover under them: {shares}")
        zero = int((p["mp_type"] == 0).sum())
        print(f"    mp_type 0: {zero}, other (831-10941 in the files, meaning not checked): {idx.size - zero}")
        print(f"    temporal_coherence: " + "  ".join(f"p{q} {v:.2f}" for q, v in
                                                      zip((5, 25, 50, 75, 95), np.percentile(p['temporal_coherence'], (5, 25, 50, 75, 95)))))
        print(f"    mean_velocity (LOS, mm/yr): {quantiles(p['mean_velocity'])}")
        print(f"    mean_velocity_std (mm/yr):  {quantiles(p['mean_velocity_std'])}")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--seed", type=int, default=0)
    a = p.parse_args()
    for path in (GROUND, COVER, FOOTPRINTS):
        if not path.exists():
            sys.exit(f"{path} not found")
    self_check()
    files, footprints = load()
    match_footprints(files, footprints)
    for f in [f for f in files if f["footprint"] is None]:
        if in_aoi_points(f["x"], f["y"]).any():
            sys.exit(f"{f['name']} has points in the AOI but no ESA footprint: its coverage can't be defined")
        print(f"  {f['name']}: no footprint and no point in the AOI, left out")
        files.remove(f)
    print("\nPoints per track:")
    tracks = tracks_of(files)

    with rasterio.open(GROUND) as src:
        band, tf, release = src.read(1), src.transform, src.tags().get("RELEASE", "?")
    print(f"\nground.tif (Ortho) release {release}; seed {a.seed}")

    plots = []
    for f in json.loads(PLOTS.read_text())["features"]:
        geom = transform_geom("EPSG:4326", CRS, f["geometry"])
        plots.append({"name": f["properties"]["name"], **measure(geom, band, tf), "l2b": count(geom, tracks)})
    print(f"\nPart 1: the {len(plots)} sample plots (Ortho = cells with data of cells inside; per track: points "
          f"inside / deep, '-' = not covered)")
    print(f"{'name':<22} {'Ortho':>7} {'status':<9} " + " ".join(f"{f'{t} {tr["direction"][:4]}':>12}"
                                                             for t, tr in tracks.items()))
    for q in plots:
        cells = " ".join(f"{'-' if q['l2b'][t] is None else f'{q["l2b"][t]["inside"]} / {q["l2b"][t]["deep"]}':>12}"
                         for t in tracks)
        print(f"{q['name']:<22} {f'{q["own"]} of {q["fit"]}':>7} {'measured' if q['measured'] else 'unknown':<9} {cells}")
    counts_table("Sample plots with L2b points", plots, tracks)

    rng = random.Random(a.seed)
    lon, lat = [flood_common.AOI[0], flood_common.AOI[2]], [flood_common.AOI[1], flood_common.AOI[3]]

    def anywhere():  # the same calls, in the same order, as checks/ground_nearby/nearby.py: the same squares
        x, y = transform("EPSG:4326", CRS, [rng.uniform(*lon)], [rng.uniform(*lat)])
        return x[0], y[0]

    with rasterio.open(COVER) as cover:
        def crop(geom):
            if not in_aoi(geom, max(RADII)):
                return None
            share = cropland_of(geom, cover)
            return {"cropland": share, **measure(geom, band, tf)} if share >= CROP_MIN else None
        fields, tries = random_squares(N_SQUARES, rng, anywhere, crop)
    for f in fields:
        f["l2b"] = count(f["geometry"], tracks)
    unknown = [f for f in fields if not f["measured"]]
    any_cov = [f for f in unknown if any(v is not None for v in f["l2b"].values())]
    print(f"\nPart 2: {len(fields)} random cropland squares ({tries} tries), Ortho unknown: "
          f"{pct(len(unknown), len(fields))}; of those covered by at least one track: {pct(len(any_cov), len(unknown))}")
    counts_table("Cropland squares with L2b points", fields, tracks)

    def passes(f):
        return any(v is not None and v["deep"] >= PASS_POINTS for v in f["l2b"].values())

    print(f"by size (unknown squares covered by a track, >= {PASS_POINTS} deep points on at least one track):")
    for lo, hi in ((1, 3), (3, 6), (6, 10)):
        group = [f for f in any_cov if lo <= f["area_ha"] < hi]
        print(f"  {lo}-{hi} ha: {pct(sum(passes(f) for f in group), len(group))}")
    print("\nPoints inside the unknown cropland squares:")
    describe_points(fields, tracks)
    print("Points inside the unknown sample plots:")
    describe_points(plots, tracks)

    share = np.mean([passes(f) for f in any_cov]) if any_cov else 0.0
    print(f"\nPass mark for option A (proposed 4 Dec, agreed by the lead 5 Dec): {share:.0%} of the "
          f"{len(any_cov)} unknown cropland squares covered by a track have >= {PASS_POINTS} deep points on at least "
          f"one track (needs >= {PASS_SHARE:.0%}): {'pass' if share >= PASS_SHARE else 'FAIL'}")

    RUN.mkdir(exist_ok=True)
    out = RUN / "cropland_squares.geojson"

    def props(f):
        d = {"area_ha": round(f["area_ha"], 2), "ortho": f"{f['own']} of {f['fit']}", "measured": f["measured"]}
        for t, v in f["l2b"].items():
            d[f"t{t}"] = "not covered" if v is None else f"{v['inside']} inside, {v['deep']} deep"
        return d
    out.write_text(json.dumps({"type": "FeatureCollection", "features": [
        {"type": "Feature", "geometry": transform_geom(CRS, "EPSG:4326", f["geometry"]), "properties": props(f)}
        for f in fields]}))
    pts_out = RUN / "points_in_plots.csv"
    with pts_out.open("w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["set", "plot", "measured", "track", *TEXT, *NUMBERS])
        for kind, items in (("sample", plots), ("square", fields)):
            for n, i in enumerate(items):
                for t, v in i["l2b"].items():
                    for j in ([] if v is None else v["idx"]):
                        pt = tracks[t]["points"]
                        w.writerow([kind, i.get("name", n), i["measured"], t, pt["pid"][j],
                                    *(pt[c][j] for c in NUMBERS)])
    print(f"\nwrote {out}\nwrote {pts_out}")


if __name__ == "__main__":
    main()
