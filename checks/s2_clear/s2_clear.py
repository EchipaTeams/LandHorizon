"""F7 (docs/plan-week4.md): how many GFM flood dates have a clear Sentinel-2 image a few days off?

For each pass in the 10-year flood_gfm.tif (its band names), look for a Sentinel-2 L2A product over the AOI
within +-1, +-3 and +-5 days whose cloud cover is at or under MAX_CLOUD %. Catalogue metadata only, no pixels.
One MGRS tile (35TNL) covers the AOI; its cloud cover is for the whole 110 km tile, not the plot, so a "clear"
day can still be cloudy over a given plot: these shares are an upper bound for F8.
Also lists the nearest clear image for the 12 floodplain-dry dates (F6), F8's first test.

  uv run python checks/s2_clear/s2_clear.py [MAX_CLOUD]

The catalogue answer is cached in run/ next to this file (not to be pushed).
"""
import json
import sys
import urllib.parse
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

import rasterio

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "pipeline"))
from flood_common import aoi_wkt  # noqa: E402
from gfm_score import get_json  # noqa: E402

FLOOD = ROOT / "data" / "processed" / "flood_gfm.tif"
CATALOGUE = "https://catalogue.dataspace.copernicus.eu/odata/v1/Products"
CACHE = Path(__file__).parent / "run" / "s2_l2a.json"
MAX_CLOUD = 20.0  # %, per tile; a judgment call for counting only, F8's rule sets the real one
GAPS = (1, 3, 5)
DRY = {"floodplain-dry-1": ["2020-05-14", "2022-03-17"],  # docs/flood-validation.md, F6 table
       "floodplain-dry-2": ["2021-05-05", "2021-05-09", "2021-05-16"],
       "floodplain-dry-3": ["2020-02-26", "2021-03-30", "2021-04-11", "2022-04-10", "2022-04-22", "2023-01-19",
                            "2023-03-08"]}


def s2_products(start, end):
    """(day, tile, cloud %) of every L2A product over the AOI in [start, end), cached."""
    if CACHE.exists():
        return [(date.fromisoformat(d), t, c) for d, t, c in json.loads(CACHE.read_text())]
    rows = []
    # One request per year: one request for the whole period silently lost 2015-mid 2016 (paging), then timed out.
    for year in range(start.year, end.year + 1):
        lo, hi = max(start, date(year, 1, 1)), min(end, date(year + 1, 1, 1))
        flt = (f"Collection/Name eq 'SENTINEL-2' and Attributes/OData.CSC.StringAttribute/any(a:a/Name eq "
               f"'productType' and a/OData.CSC.StringAttribute/Value eq 'S2MSI2A') "
               f"and OData.CSC.Intersects(area=geography'SRID=4326;{aoi_wkt()}') "
               f"and ContentDate/Start ge {lo}T00:00:00.000Z and ContentDate/Start lt {hi}T00:00:00.000Z")
        page = get_json(CATALOGUE + "?" + urllib.parse.urlencode({"$filter": flt, "$expand": "Attributes", "$top": 1000}))
        assert len(page["value"]) < 1000, f"{year}: a full page, results may be cut"
        for p in page["value"]:
            attrs = {a["Name"]: a["Value"] for a in p["Attributes"]}
            rows.append((p["ContentDate"]["Start"][:10], attrs["tileId"], attrs["cloudCover"]))
        print(f"  {year}: {len(page['value'])} L2A products", flush=True)
    CACHE.parent.mkdir(exist_ok=True)
    CACHE.write_text(json.dumps(rows))
    return [(date.fromisoformat(d), t, c) for d, t, c in rows]


def nearest(day, cloud_by_day, max_cloud, gap=max(GAPS)):
    """(offset in days, cloud %) of the clear image closest to day within gap, or None."""
    for n in sorted(range(-gap, gap + 1), key=abs):
        if cloud_by_day.get(day + timedelta(n), 101.0) <= max_cloud:
            return n, cloud_by_day[day + timedelta(n)]
    return None


def main(max_cloud=MAX_CLOUD):
    with rasterio.open(FLOOD) as src:
        passes = [date.fromisoformat(name[:10]) for name in src.descriptions[2:]]
    # A stale flood_gfm.tif.aux.xml (GDAL sidecar) from an older file renames bands: names must be unique.
    assert len(set(src.descriptions)) == src.count, "duplicate band names: remove flood_gfm.tif.aux.xml"
    products = s2_products(min(passes) - timedelta(max(GAPS)), max(passes) + timedelta(max(GAPS) + 1))
    cloud_by_day = {}
    for day, _, cloud in products:  # a tile reprocessed twice: keep the clearer copy
        cloud_by_day[day] = min(cloud, cloud_by_day.get(day, 101.0))
    print(f"{len(passes)} GFM passes on {len(set(passes))} days, {min(passes)} to {max(passes)}; "
          f"{len(products)} L2A products, tiles {sorted({t for _, t, _ in products})}, first {min(cloud_by_day)}; "
          f"clear = tile cloud cover <= {max_cloud:g} %")

    groups = defaultdict(list)
    for day in passes:
        for name in (str(day.year), "all") + ((f"Jan-May {day.year}", "Jan-May all") if day.month <= 5 else ()):
            groups[name].append(day)
    print(f"\n{'passes':16s} {'n':>4s}  " + "  ".join(f"{f'+-{g} d':>6s}" for g in GAPS))
    for name in sorted(groups, key=lambda k: (k.startswith("Jan"), k.endswith("all"), k)):
        days = groups[name]
        shares = [sum(nearest(d, cloud_by_day, max_cloud, g) is not None for d in days) / len(days) for g in GAPS]
        print(f"{name:16s} {len(days):4d}  " + "  ".join(f"{s:6.0%}" for s in shares))

    print(f"\nfloodplain-dry dates: nearest clear image within +-{max(GAPS)} d (offset, tile cloud %)")
    for plot, days in DRY.items():
        for d in days:
            hit = nearest(date.fromisoformat(d), cloud_by_day, max_cloud)
            print(f"  {plot}  {d}  " + (f"{hit[0]:+d} d, {hit[1]:.1f} %" if hit else "none"))


if __name__ == "__main__":
    main(float(sys.argv[1]) if len(sys.argv) > 1 else MAX_CLOUD)
