"""CHECK (ground context beyond EGMS): would slope and roughness say anything about the plots whose ground is unknown?

This changes nothing in the API or the contract: ground stays `unknown` where EGMS has no reliable measurement, and
slope is not movement. It only measures how much slope there is under the plots and under random cropland squares.

Definitions, fixed on 7 Dec 2026 before the first run:
  DEM       Copernicus DEM GLO-30 (30 m, open COG on AWS), the AOI window, warped to EPSG:3035 at 30 m (bilinear),
            the grid ground.tif sits in.
  slope     degrees, from np.gradient of the DEM at 30 m spacing (central differences), per pixel
  roughness standard deviation of the DEM in the 3x3 pixels (90 m) around each pixel, metres
  plot      the pixels whose centre is inside the plot (the EGMS rule); the plot's slope is the median over them,
            and its steepest part the 90th percentile
  plots     data/sample/plots.geojson (reported apart: chosen by hand)
  squares   the same 500 random cropland squares as checks/ground_nearby (its function, same seed), `unknown` by the
            API's rule (no inside EGMS cell with data, or fewer than half)
  sloping   a plot whose median slope is at least 5 degrees. The 5 is our own provisional line: the ground research
            found no published slope threshold for this terrain, so it must not be quoted as a source
            (also reported at 2 and 10 degrees, for context only)

Pass mark, proposed 7 Dec 2026 before the first run (NOT agreed with the lead): a slope line is worth an API field
only if at least 20 % of the unknown cropland squares are sloping. Under 20 % the line would say "flat" for four plots
in five, and the check stops there.

  uv run python checks/slope/slope.py
  uv run python checks/slope/slope.py --seed 1

Needs data/processed/ground.tif and worldcover.tif. The first run reads the AOI window of two 30 m DEM tiles over
HTTP (internet needed) and caches the warped DEM, about 21 MB, as run/dem_3035.tif next to this file (not to be
pushed). Delete it if ground.tif's extent changes.
"""
import argparse
import json
import random
import sys
from pathlib import Path

import numpy as np
import rasterio
from rasterio.features import geometry_mask
from rasterio.merge import merge
from rasterio.warp import Resampling, reproject, transform_geom

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "checks" / "ground_nearby"))
sys.path.insert(0, str(ROOT / "pipeline"))
import flood_common  # noqa: E402
import nearby  # noqa: E402

RUN = Path(__file__).resolve().parent / "run"
DEM_URL = ("https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N{lat:02d}_00_E{lon:03d}_00_DEM/"
           "Copernicus_DSM_COG_10_N{lat:02d}_00_E{lon:03d}_00_DEM.tif")
CELL = 30  # m
SLOPING = 5  # degrees, our own provisional line
LEVELS = (2, 5, 10)
PASS_SHARE = 0.2


def dem_on_grid(ground):
    """The DEM in EPSG:3035, 30 m, covering ground.tif's extent (the same cached file every run)."""
    path = RUN / "dem_3035.tif"
    if path.exists():
        with rasterio.open(path) as src:
            return src.read(1), src.transform
    lon0, lat0, lon1, lat1 = flood_common.AOI
    urls = [DEM_URL.format(lat=lat, lon=lon) for lat in range(int(lat0), int(lat1) + 1)
            for lon in range(int(lon0), int(lon1) + 1)]
    print(f"downloading {len(urls)} DEM tiles ...", flush=True)
    mosaic, tf = merge(urls, bounds=(lon0 - 0.02, lat0 - 0.02, lon1 + 0.02, lat1 + 0.02))
    left, bottom, right, top = ground.bounds
    width, height = int((right - left) / CELL), int((top - bottom) / CELL)
    out = np.full((height, width), np.nan, dtype="float32")
    from rasterio.transform import from_origin
    tf3035 = from_origin(left, top, CELL, CELL)
    reproject(mosaic[0], out, src_transform=tf, src_crs="EPSG:4326", dst_transform=tf3035, dst_crs=nearby.CRS,
              src_nodata=-32767, dst_nodata=np.nan, resampling=Resampling.bilinear)
    RUN.mkdir(exist_ok=True)
    with rasterio.open(path, "w", driver="GTiff", dtype="float32", count=1, crs=nearby.CRS, width=width, height=height,
                       transform=tf3035, nodata=float("nan")) as dst:
        dst.write(out, 1)
    return out, tf3035


def slope_and_roughness(dem):
    dz_dy, dz_dx = np.gradient(dem, CELL)
    slope = np.degrees(np.arctan(np.hypot(dz_dx, dz_dy)))
    # The 3x3 neighbours, with NaN beyond the grid's edge (np.roll would wrap the opposite edge in).
    h, w = dem.shape
    pad = np.pad(dem, 1, constant_values=np.nan)
    stack = [pad[1 + i:1 + i + h, 1 + j:1 + j + w] for i in (-1, 0, 1) for j in (-1, 0, 1)]
    return slope, np.std(stack, axis=0)


def of_plot(geom, slope, rough, tf):
    inside = geometry_mask([geom], out_shape=slope.shape, transform=tf, all_touched=False, invert=True)
    s, r = slope[inside], rough[inside]
    ok = np.isfinite(s) & np.isfinite(r)
    if not ok.any():
        return None
    return {"n": int(ok.sum()), "slope_med": float(np.median(s[ok])), "slope_p90": float(np.percentile(s[ok], 90)),
            "rough_med": float(np.median(r[ok]))}


def share(rows, key, level):
    return float(np.mean([r[key] >= level for r in rows])) if rows else float("nan")


def table(title, rows):
    print(f"\n{title} (n = {len(rows)})")
    for key, unit in (("slope_med", "deg"), ("slope_p90", "deg"), ("rough_med", "m")):
        q = np.percentile([r[key] for r in rows], [5, 25, 50, 75, 95])
        print(f"  {key:<10} 5/25/50/75/95 %: " + " / ".join(f"{v:.1f}" for v in q) + f" {unit}")
    print("  median slope at least " + ", ".join(f"{lv} deg: {share(rows, 'slope_med', lv):.0%}" for lv in LEVELS))


def self_check():
    """A 10 % ramp (rising 3 m over each 30 m pixel), along x and along y, must read 5.7 degrees and a roughness of
    sqrt(6) m (its 3x3 window holds -3, 0 and +3 m three times each); a flat surface 0; the grid's edge no roughness."""
    ramp = np.tile(np.arange(20, dtype="float64") * 3.0, (20, 1))
    for surface in (ramp, ramp.T):
        s, r = slope_and_roughness(surface)
        assert abs(s[10, 10] - np.degrees(np.arctan(0.1))) < 1e-6, s[10, 10]
        assert abs(r[10, 10] - np.sqrt(6)) < 1e-9, r[10, 10]
        assert np.isnan(r[0, 0]) and np.isnan(r[-1, -1])
    assert np.allclose(slope_and_roughness(np.full((20, 20), 7.0))[0], 0)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--n", type=int, default=nearby.N_SQUARES)
    p.add_argument("--seed", type=int, default=0)
    a = p.parse_args()
    for path in (nearby.GROUND, nearby.COVER):
        if not path.exists():
            sys.exit(f"{path} not found: copy it from the team Drive")
    self_check()
    with rasterio.open(nearby.GROUND) as g:
        band, gtf = g.read(1), g.transform
        dem, tf = dem_on_grid(g)
    slope, rough = slope_and_roughness(dem)
    print(f"DEM {dem.shape[1]}x{dem.shape[0]} px, {CELL} m; slope median {np.nanmedian(slope):.1f} deg, "
          f"95th percentile {np.nanpercentile(slope, 95):.1f} deg, whole AOI")

    plots = []
    for f in json.loads(nearby.PLOTS.read_text())["features"]:
        geom = transform_geom("EPSG:4326", nearby.CRS, f["geometry"])
        m, s = nearby.measure(geom, band, gtf), of_plot(geom, slope, rough, tf)
        if s:
            plots.append({"name": f["properties"]["name"], "measured": m["measured"], **s})
    print(f"\n{'plot':<22} {'ground':<9} {'px':>4} {'slope med':>9} {'slope p90':>9} {'rough m':>7}")
    for q in plots:
        print(f"{q['name']:<22} {'measured' if q['measured'] else 'unknown':<9} {q['n']:4d} {q['slope_med']:9.1f} "
              f"{q['slope_p90']:9.1f} {q['rough_med']:7.1f}")
    table("Sample plots", plots)
    table("Sample plots, ground unknown", [q for q in plots if not q["measured"]])

    rng = random.Random(a.seed)
    with rasterio.open(nearby.COVER) as cover:
        squares, _ = nearby.cropland_squares(rng, a.n, band, gtf, cover)
    rows = []
    for f in squares:
        if s := of_plot(f["geometry"], slope, rough, tf):  # None: no DEM pixel with data inside
            rows.append({**s, "measured": f["measured"], "area_ha": f["area_ha"]})
    if len(rows) < len(squares):
        print(f"\n{len(squares) - len(rows)} of {len(squares)} squares left out: no DEM pixel with data inside")
    unknown = [r for r in rows if not r["measured"]]
    table(f"Random cropland squares, all (seed {a.seed})", rows)
    table("Random cropland squares, ground unknown", unknown)
    by_size = {}
    for lo, hi in ((1, 3), (3, 6), (6, 10)):
        grp = [r for r in unknown if lo <= r["area_ha"] < hi]
        by_size[(lo, hi)] = share(grp, "slope_med", SLOPING)
    print("sloping share by size (unknown): " + ", ".join(f"{lo}-{hi} ha {v:.0%}" for (lo, hi), v in by_size.items()))

    got = share(unknown, "slope_med", SLOPING)
    print(f"\nPass mark (proposed, not agreed): {got:.0%} of unknown cropland squares have median slope >= {SLOPING} deg "
          f"(needs >= {PASS_SHARE:.0%}): {'pass' if got >= PASS_SHARE else 'FAIL'}")


if __name__ == "__main__":
    main()
