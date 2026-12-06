"""Candidate squares for "better plots nearby" (POST /similar): the area cut into squares of every size in
main.SIMILAR_SIZES_HA, each with the evidence POST /evidence would give it, computed once ahead of time (/similar
searches them while a user waits; /evidence per square would take days at ~1.5 s each).

  uv run python pipeline/candidates.py                              # the whole area -> data/processed/candidates/
  uv run python pipeline/candidates.py --bbox 27.9 45.4 28.1 45.5   # only the squares inside lon/lat bounds
  uv run python pipeline/candidates.py --check 300                  # 300 random squares against /evidence's own code

The squares lie on the flood grid (flood_gfm.tif, UTM 35N, 10 m). A size of n ha is a square of side_px() pixels:
the fewest whole pixels that hold n ha (4 ha: 20 px, 200 m; 8 ha: 29 px, 290 m, 8.41 ha). Each is drawn INSET pixels
inside its cell, because /evidence counts every pixel a plot touches: an edge exactly on a pixel border, after the
trip to lon/lat and back, can touch the next row. Inset, /evidence reads exactly the square's pixels. Squares not
wholly inside every layer are left out (/evidence would refuse them).

The rules are /evidence's own, imported from api/main.py: the flood thresholds and seen_pixels() (vectorised over
all squares here; flood_gfm.tif has 946 bands, so each is read once and summed for every size through a summed-area
table), terrain_of() and ground_of() (per square, with the same raster_geometry_mask as /evidence). --check calls
/evidence's functions on squares from the files and lists every difference.

Output: a gzipped CSV a size, <n>ha.csv.gz, one row per square (columns in COLUMNS); an empty cell is None (unknown
or no data), never 0. data/processed/ is gitignored: share the folder on the team Drive like the COGs.
"""
import argparse
import csv
import gzip
import json
import math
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

INSET = 0.1  # pixels each square is drawn inside its cell (1 m on the 10 m grid)
OUT = main.CANDIDATES_DIR
COLUMNS = ["id", "ring", "observed_fraction", "water_fraction", "flood_status", "n_passes", "n_flood_dates",
           "flooded_fraction", "terrain_status", "hand_m", "ground_status", "velocity_mm_yr", "n_cells",
           "land_cover", "cropland_share"]


def side_px(size_ha: float, res: float) -> int:
    """Side of a size_ha square, in pixels of res metres: the fewest whole pixels that hold size_ha."""
    return math.ceil(round(math.sqrt(size_ha * 10_000) / res, 6))


def summed(a: np.ndarray) -> np.ndarray:
    """Summed-area table: [r, c] is the sum of a[:r, :c]. Any block's sum is then 4 lookups, for every size at once."""
    table = np.zeros((a.shape[0] + 1, a.shape[1] + 1), "int32")  # the flood grid has ~33M pixels: fits int32
    np.cumsum(np.cumsum(a, axis=0, dtype="int32"), axis=1, out=table[1:, 1:])
    return table


def blocks(table: np.ndarray, k: int, n_rows: int, n_cols: int) -> np.ndarray:
    """Sum of each k x k block of the grid (n_rows x n_cols blocks from the top left), from its summed-area table."""
    e = table[:n_rows * k + 1:k, :n_cols * k + 1:k]
    return e[1:, 1:] - e[:-1, 1:] - e[1:, :-1] + e[:-1, :-1]


def block_pixels(a: np.ndarray, k: int, n_rows: int, n_cols: int) -> np.ndarray:
    """The k*k pixels of each block, as (rows, cols, k*k)."""
    a = a[:n_rows * k, :n_cols * k]
    return a.reshape(n_rows, k, n_cols, k).swapaxes(1, 2).reshape(n_rows, n_cols, -1)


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


def scan(bbox=None, out: Path = OUT, sizes: dict[int, int] | None = None) -> dict[int, int]:
    """Write a candidate file per size (hectares -> side in pixels; default: main.SIMILAR_SIZES_HA on the flood grid).
    Returns the number of squares of each size."""
    with rasterio.open(main.FLOOD_PATH) as flood_src, rasterio.open(main.WORLDCOVER_PATH) as cover_src:
        if (cover_src.crs, cover_src.transform, cover_src.shape) != (flood_src.crs, flood_src.transform, flood_src.shape):
            sys.exit(f"{main.WORLDCOVER_PATH.name} is not on the grid of {main.FLOOD_PATH.name}; run pipeline/worldcover.py")
        sizes = sizes or {n: side_px(n, flood_src.res[0]) for n in main.SIMILAR_SIZES_HA}
        grids = {}
        for size, k in sizes.items():
            g = grids[size] = {"k": k, "n_rows": flood_src.height // k, "n_cols": flood_src.width // k}
            rows, cols = np.divmod(np.arange(g["n_rows"] * g["n_cols"]), g["n_cols"])
            ring = rings(flood_src, rows, cols, k)
            keep = inside_layer(main.HAND_PATH, ring) & inside_layer(main.GROUND_PATH, ring)
            if bbox:
                lon, lat = ring[..., 0], ring[..., 1]
                keep &= (lon.min(1) >= bbox[0]) & (lat.min(1) >= bbox[1]) & (lon.max(1) <= bbox[2]) & (lat.max(1) <= bbox[3])
            g.update(rows=rows, cols=cols, ring=ring, keep=keep)
        if not any(g["keep"].any() for g in grids.values()):
            sys.exit("no square lies wholly inside every layer (and the --bbox)")
        n_flooded, n_passes, cover = flood_src.read(1), flood_src.read(2), cover_src.read(1)
        seen = main.seen_pixels(n_flooded, n_passes, cover)
        typical = np.where(seen, n_passes, np.nan).astype("float32")
        codes = sorted(main.LAND_COVER)
        for table_of, key in [(seen, "n_seen"), (cover == main.PERMANENT_WATER, "water"), (seen & (n_flooded > 0), "wet")]:
            table = summed(table_of)
            for g in grids.values():
                g[key] = blocks(table, g["k"], g["n_rows"], g["n_cols"])
        counts = {g_id: [] for g_id in grids}
        for c in codes:  # one class at a time: a summed-area table of the whole grid is ~130 MB
            table = summed(cover == c)
            for size, g in grids.items():
                counts[size].append(blocks(table, g["k"], g["n_rows"], g["n_cols"]))
        del table
        for size, g in grids.items():
            k, n = g["k"], g["n_seen"]
            g["observed"], g["water"] = n / k ** 2, g["water"] / k ** 2
            g["flooded"] = g.pop("wet") / np.maximum(n, 1)
            with warnings.catch_warnings():  # squares with no seen pixel: n_passes 0, as /evidence says
                warnings.simplefilter("ignore", RuntimeWarning)
                g["typical"] = np.nan_to_num(np.nanmedian(block_pixels(typical, k, g["n_rows"], g["n_cols"]), axis=2), nan=0)
            # Land cover: the class most of the square's pixels with data have (the lowest code on a tie, like
            # main.cover_profile() for the plot in /similar), and the cropland share of those pixels.
            c = np.stack(counts.pop(size))
            g["n_data"] = c.sum(axis=0)
            g["main_class"] = np.where(g["n_data"] > 0, np.array(codes)[c.argmax(axis=0)], 0)
            g["cropland"] = c[codes.index(main.CROPLAND)] / np.maximum(g["n_data"], 1)
            g["n_dates"], g["last_day"] = np.zeros(n.shape, int), np.full(n.shape, -1)
        del typical
        # Flood dates, one band at a time for every size: a day counts when any of its passes saw water on at least
        # FLOOD_DATE_MIN_SHARE of the square's seen pixels (the bands are in time order, so a day's passes are adjacent).
        names = flood_src.descriptions[2:]
        for i, name in enumerate(names):
            day = date.fromisoformat(name[:10]).toordinal()
            table = summed(flood_src.read(i + 3) * seen)
            for g in grids.values():
                wet = blocks(table, g["k"], g["n_rows"], g["n_cols"])
                with np.errstate(all="ignore"):
                    hit = (g["n_seen"] > 0) & (wet / g["n_seen"] >= main.FLOOD_DATE_MIN_SHARE)
                g["n_dates"] += hit & (g["last_day"] != day)
                g["last_day"][hit] = day
            if i % 100 == 0:
                print(f"  flood band {i + 1} of {len(names)}", flush=True)

    out.mkdir(parents=True, exist_ok=True)
    written = {}
    for size, g in grids.items():
        idx = np.flatnonzero(g["keep"])
        ring = g["ring"]
        terrains = (main.terrain_of(v) for v, _ in per_square(main.HAND_PATH, ring[idx], all_touched=True))
        grounds = (main.ground_of(v, tags["RELEASE"]) for v, tags in per_square(main.GROUND_PATH, ring[idx], all_touched=False))
        with gzip.open(out / f"{size}ha.csv.gz", "wt", newline="") as f:
            w = csv.writer(f)
            w.writerow(COLUMNS)
            for j, t, gr in zip(idx, terrains, grounds):
                r, c = g["rows"][j], g["cols"][j]
                obs = round(float(g["observed"][r, c]), 3)
                measured = obs >= main.MIN_OBSERVED_FRACTION
                w.writerow([
                    f"{size}ha-{r}-{c}", json.dumps(ring[j].tolist()), obs, round(float(g["water"][r, c]), 3),
                    "measured" if measured else "unknown", int(g["typical"][r, c]),
                    int(g["n_dates"][r, c]) if measured else "", round(float(g["flooded"][r, c]), 3) if measured else "",
                    t.status, "" if t.hand_m is None else t.hand_m,
                    gr.status, "" if gr.velocity_mm_yr is None else gr.velocity_mm_yr, gr.n_cells,
                    int(g["main_class"][r, c]) or "", round(float(g["cropland"][r, c]), 3) if g["n_data"][r, c] else ""])
        written[size] = idx.size
        print(f"  {size} ha: {idx.size:,} squares", flush=True)
    return written


def check(n: int, out: Path = OUT, sizes: dict[int, int] | None = None) -> int:
    """Compare about n random squares, the same number from each size file (at least one), with /evidence's own
    functions; returns how many differ."""
    files = sorted(out.glob("*ha.csv.gz"), key=lambda p: int(p.name.split("ha")[0]))
    with rasterio.open(main.FLOOD_PATH) as src:
        res = src.res[0]
    rng, bad, checked = random.Random(0), 0, 0
    for path in files:
        size = int(path.name.split("ha")[0])
        k = (sizes or {}).get(size) or side_px(size, res)
        with gzip.open(path, "rt", newline="") as f:
            rows = list(csv.DictReader(f))
        for row in rng.sample(rows, min(math.ceil(n / len(files)), len(rows))):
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
            checked += 1
            diff = {key: (got[key], want[key]) for key in want if got[key] != want[key]}
            if diff:
                bad += 1
                print(f"{row['id']}: pre-scan vs /evidence {diff}")
    print(f"{checked} squares checked in {len(files)} sizes")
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
        print(f"{n_bad} differ from /evidence")
        sys.exit(1 if n_bad else 0)
    start = time.perf_counter()
    counts = scan(a.bbox)
    mb = sum(p.stat().st_size for p in OUT.glob("*ha.csv.gz")) / 1e6
    print(f"wrote {OUT}: {sum(counts.values()):,} squares in {len(counts)} sizes, {mb:.1f} MB, "
          f"in {(time.perf_counter() - start) / 60:.1f} min")
