"""Candidate squares for "similar plots": the area cut into squares, each with the evidence POST /evidence would give
it, computed once ahead of time (POST /similar searches them while a user waits; /evidence per square would take
hours at ~1.5 s each).

  uv run python pipeline/candidates.py                              # the whole area -> data/processed/candidates.csv
  uv run python pipeline/candidates.py --bbox 27.9 45.4 28.1 45.5   # only the squares inside lon/lat bounds
  uv run python pipeline/candidates.py --check 200                  # 200 random squares against /evidence's own code

The squares lie on the flood grid (flood_gfm.tif, UTM 35N, 10 m): a SQUARE_M square is exactly SQUARE_M / 10 pixels
a side. Each is drawn INSET pixels inside its cell, because /evidence counts every pixel a plot touches: an edge
exactly on a pixel border, after the trip to lon/lat and back, can touch the next row. Inset, /evidence reads the
same 400 pixels as the pre-scan. Squares not wholly inside every layer are left out (/evidence would refuse them).

The rules are /evidence's own, imported from api/main.py: the flood thresholds and seen_pixels() (vectorised over
all squares here, one flood band at a time, as flood_gfm.tif has 946 bands), terrain_of() and ground_of() (per
square, with the same raster_geometry_mask as /evidence). --check calls /evidence's functions on squares from the
file and lists every difference.

Output: one row per square (columns in COLUMNS); an empty cell is None (unknown or no data), never 0.
data/processed/ is gitignored: share the file on the team Drive like the COGs.
"""
import argparse
import csv
import json
import random
import sys
import time
import warnings
from datetime import date
from pathlib import Path

import numpy as np
import rasterio
from rasterio.mask import raster_geometry_mask
from rasterio.warp import transform
from rasterio.windows import Window

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "api"))
import main  # noqa: E402  (the API's rules, so the pre-scan says what /evidence would)

SQUARE_M = 200  # side of a candidate square, in the flood grid's units; 200 or 500 m, the lead decides
INSET = 0.1  # pixels each square is drawn inside its cell (1 m on the 10 m grid)
OUT = main.PROCESSED / "candidates.csv"
COLUMNS = ["id", "ring", "observed_fraction", "water_fraction", "flood_status", "n_passes", "n_flood_dates",
           "flooded_fraction", "terrain_status", "hand_m", "ground_status", "velocity_mm_yr", "n_cells",
           "land_cover", "cropland_share"]


def blocks(a: np.ndarray, k: int) -> np.ndarray:
    """Sum of each k x k block of a 2-D array whose sides are multiples of k."""
    return a.reshape(a.shape[0] // k, k, a.shape[1] // k, k).sum(axis=(1, 3))


def block_pixels(a: np.ndarray, k: int) -> np.ndarray:
    """The k*k pixels of each block, as (rows, cols, k*k)."""
    return a.reshape(a.shape[0] // k, k, a.shape[1] // k, k).swapaxes(1, 2).reshape(a.shape[0] // k, a.shape[1] // k, -1)


def rings(src, rows: np.ndarray, cols: np.ndarray, k: int) -> np.ndarray:
    """Each square's closed ring in lon/lat, rounded to 7 decimals (~1 cm), as (squares, 5, 2)."""
    lo, hi = INSET, k - INSET  # the corners, INSET pixels inside the cell; rows count downwards (south)
    px = cols[:, None] * k + np.array([lo, hi, hi, lo, lo])
    py = rows[:, None] * k + np.array([hi, hi, lo, lo, hi])  # SW, SE, NE, NW, SW: counter-clockwise, as GeoJSON wants
    a, b, c, d, e, f = tuple(src.transform)[:6]
    x, y = a * px.ravel() + b * py.ravel() + c, d * px.ravel() + e * py.ravel() + f
    lon, lat = transform(src.crs, "EPSG:4326", x, y)
    return np.round(np.stack([lon, lat], axis=-1).reshape(-1, 5, 2), 7)


def inside_layer(path: Path, ring: np.ndarray) -> np.ndarray:
    """Which squares lie wholly inside a layer, as read_plot() checks it (the ring's bounds in the layer's CRS)."""
    with rasterio.open(path) as src:
        x, y = transform("EPSG:4326", src.crs, ring[..., 0].ravel(), ring[..., 1].ravel())
        x, y = np.reshape(x, ring.shape[:2]), np.reshape(y, ring.shape[:2])
        b = src.bounds
        return (x.min(1) >= b.left) & (x.max(1) <= b.right) & (y.min(1) >= b.bottom) & (y.max(1) <= b.top)


def per_square(path: Path, ring: np.ndarray, all_touched: bool):
    """Each square's pixels of a small one-band layer, read once and masked as read_plot() does."""
    with rasterio.open(path) as src:
        data, tags = src.read(1), src.tags()
        x, y = transform("EPSG:4326", src.crs, ring[..., 0].ravel(), ring[..., 1].ravel())
        xy = np.stack([x, y], axis=-1).reshape(ring.shape)
        for square in xy:
            geom = {"type": "Polygon", "coordinates": [square.tolist()]}
            outside, _, w = raster_geometry_mask(src, [geom], crop=True, all_touched=all_touched)
            yield data[w.row_off:w.row_off + w.height, w.col_off:w.col_off + w.width][~outside], tags


def scan(bbox=None, out: Path = OUT) -> int:
    """Write the candidate file; returns the number of squares."""
    with rasterio.open(main.FLOOD_PATH) as flood_src, rasterio.open(main.WORLDCOVER_PATH) as cover_src:
        if (cover_src.crs, cover_src.transform, cover_src.shape) != (flood_src.crs, flood_src.transform, flood_src.shape):
            sys.exit(f"{main.WORLDCOVER_PATH.name} is not on the grid of {main.FLOOD_PATH.name}; run pipeline/worldcover.py")
        k = round(SQUARE_M / flood_src.res[0])
        n_rows, n_cols = flood_src.height // k, flood_src.width // k
        rows, cols = np.divmod(np.arange(n_rows * n_cols), n_cols)
        ring = rings(flood_src, rows, cols, k)
        keep = inside_layer(main.HAND_PATH, ring) & inside_layer(main.GROUND_PATH, ring)
        if bbox:
            lon, lat = ring[..., 0], ring[..., 1]
            keep &= (lon.min(1) >= bbox[0]) & (lat.min(1) >= bbox[1]) & (lon.max(1) <= bbox[2]) & (lat.max(1) <= bbox[3])
        if not keep.any():
            sys.exit("no square lies wholly inside every layer (and the --bbox)")
        # Flood and land cover are read for the rectangle of squares that holds every kept one.
        r0, r1, c0, c1 = rows[keep].min(), rows[keep].max() + 1, cols[keep].min(), cols[keep].max() + 1
        window = Window(c0 * k, r0 * k, (c1 - c0) * k, (r1 - r0) * k)
        n_flooded, n_passes = flood_src.read(1, window=window), flood_src.read(2, window=window)
        cover = cover_src.read(1, window=window)
        seen = main.seen_pixels(n_flooded, n_passes, cover)
        n_seen = blocks(seen, k)
        observed, water = n_seen / k ** 2, blocks(cover == main.PERMANENT_WATER, k) / k ** 2
        flooded = blocks(seen & (n_flooded > 0), k) / np.maximum(n_seen, 1)
        typical = np.where(seen, n_passes, np.nan).astype("float32")
        with warnings.catch_warnings():  # squares with no seen pixel: n_passes 0, as /evidence says
            warnings.simplefilter("ignore", RuntimeWarning)
            typical = np.nan_to_num(np.nanmedian(block_pixels(typical, k), axis=2), nan=0)
        # Flood dates, one band at a time: a day counts when any of its passes saw water on at least
        # FLOOD_DATE_MIN_SHARE of the square's seen pixels (the bands are in time order, so a day's passes are adjacent).
        n_dates, last_day = np.zeros(n_seen.shape, int), np.full(n_seen.shape, -1)
        names = flood_src.descriptions[2:]
        for i, name in enumerate(names):
            day = date.fromisoformat(name[:10]).toordinal()
            wet = blocks(flood_src.read(i + 3, window=window) * seen, k)
            with np.errstate(all="ignore"):
                hit = (n_seen > 0) & (wet / n_seen >= main.FLOOD_DATE_MIN_SHARE)
            n_dates += hit & (last_day != day)
            last_day[hit] = day
            if i % 100 == 0:
                print(f"  flood band {i + 1} of {len(names)}", flush=True)
        # Land cover: the class most of the square's pixels with data have (the lowest code on a tie, like
        # main.cover_profile() for the plot in /similar), and the cropland share of those pixels.
        codes = sorted(main.LAND_COVER)
        counts = np.stack([blocks(cover == c, k) for c in codes])
        n_data = counts.sum(axis=0)
        main_class = np.where(n_data > 0, np.array(codes)[counts.argmax(axis=0)], 0)
        cropland = counts[codes.index(main.CROPLAND)] / np.maximum(n_data, 1)

    idx = np.flatnonzero(keep)
    terrains = (main.terrain_of(v) for v, _ in per_square(main.HAND_PATH, ring[idx], all_touched=True))
    grounds = (main.ground_of(v, tags["RELEASE"]) for v, tags in per_square(main.GROUND_PATH, ring[idx], all_touched=False))
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(COLUMNS)
        for j, t, g in zip(idx, terrains, grounds):
            r, c = rows[j] - r0, cols[j] - c0
            obs = round(float(observed[r, c]), 3)
            measured = obs >= main.MIN_OBSERVED_FRACTION
            w.writerow([
                f"{rows[j]}-{cols[j]}", json.dumps(ring[j].tolist()), obs, round(float(water[r, c]), 3),
                "measured" if measured else "unknown", int(typical[r, c]),
                int(n_dates[r, c]) if measured else "", round(float(flooded[r, c]), 3) if measured else "",
                t.status, "" if t.hand_m is None else t.hand_m,
                g.status, "" if g.velocity_mm_yr is None else g.velocity_mm_yr, g.n_cells,
                int(main_class[r, c]) or "", round(float(cropland[r, c]), 3) if n_data[r, c] else ""])
    return idx.size


def check(n: int, path: Path = OUT) -> int:
    """Compare n random squares of the file with /evidence's own functions; returns the number that differ."""
    rows = list(csv.DictReader(path.open()))
    with rasterio.open(main.FLOOD_PATH) as src:
        k = round(SQUARE_M / src.res[0])
    bad = 0
    for row in random.Random(0).sample(rows, min(n, len(rows))):
        polygon = main.Polygon(type="Polygon", coordinates=[json.loads(row["ring"])])
        f, t, g = main.flood(polygon), main.terrain(polygon), main.ground(polygon)
        code, crop = main.cover_profile(main.land_cover(polygon))
        want = {
            "observed_fraction": f.observed_fraction, "water_fraction": f.water_fraction, "flood_status": f.status,
            "n_passes": f.n_passes, "n_flood_dates": len(f.flood_dates) if f.status == "measured" else None,
            "flooded_fraction": f.flooded_fraction, "terrain_status": t.status, "hand_m": t.hand_m,
            "ground_status": g.status, "velocity_mm_yr": g.velocity_mm_yr, "n_cells": g.n_cells,
            "land_cover": code, "cropland_share": crop,
            "n_pixels": main.plot(polygon).n_pixels}
        got = {key: (None if row.get(key, "") == "" else type(value)(row[key]) if value is not None else row[key])
               for key, value in want.items() if key != "n_pixels"}
        got["n_pixels"] = k ** 2  # the square covers exactly its k x k pixels, no neighbour
        diff = {key: (got[key], want[key]) for key in want if got[key] != want[key]}
        if diff:
            bad += 1
            print(f"{row['id']}: pre-scan vs /evidence {diff}")
    return bad


def args():
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    p.add_argument("--bbox", nargs=4, type=float, metavar=("LON0", "LAT0", "LON1", "LAT1"),
                   help="only squares wholly inside these lon/lat bounds")
    p.add_argument("--check", type=int, metavar="N", help="compare N random squares of the file with /evidence")
    return p.parse_args()


if __name__ == "__main__":
    a = args()
    if a.check:
        n_bad = check(a.check)
        print(f"{a.check} squares checked, {n_bad} differ from /evidence")
        sys.exit(1 if n_bad else 0)
    start = time.perf_counter()
    n = scan(a.bbox)
    print(f"wrote {OUT}: {n:,} squares of {SQUARE_M} m, {OUT.stat().st_size / 1e6:.1f} MB, "
          f"in {(time.perf_counter() - start) / 60:.1f} min")
