"""Location card data: towns, roads, railways, power lines and food shops around the AOI, from OpenStreetMap.

The API measures the straight-line distance from a plot to the nearest feature of each kind. One Overpass query
fetches the AOI plus a 50 km buffer (the API searches 50 km from a plot, so the AOI edge never cuts a search short);
the raw answer is kept in data/raw/osm_location.json and data/processed/location.json is built from it, a GeoJSON
FeatureCollection in EPSG:3035 (metres) with kind, name and population on each feature:

  uv run python pipeline/location.py [--download]

It downloads only when the raw file is missing, or with --download.
Data: OpenStreetMap, ODbL. "© OpenStreetMap contributors" must be shown wherever it is used. Never commit it.
"""
import argparse
import json
import re
import urllib.parse
import urllib.request
from pathlib import Path

from rasterio.warp import transform, transform_bounds

import flood_common

BUFFER_KM = 50  # = SEARCH_KM in api/main.py; every plot in the AOI is under 39 km from a Romanian town (lead, 5 Dec)
# A place=city|town inside Romania with at least this population tag is a "town" (lead, 5 Dec): Reni, Izmail or
# Cahul are across the Danube or the Prut. Villages across the border still count as settlements: homes are homes.
TOWN_MIN_POP = 10_000
# Only lines inside Romania, and not those tagged under 110 kV: a plot here can't connect to a line across the Prut or
# the Danube, and the 20 kV lines most small parks connect to are almost unmapped in Romania. An untagged line stays.
HIGH_VOLTAGE = 110_000
URL = "https://overpass-api.de/api/interpreter"
CRS = "EPSG:3035"
RAW = flood_common.ROOT / "data" / "raw" / "osm_location.json"
OUT = flood_common.OUT / "location.json"

QUERY = """[out:json][timeout:180];
(
  node["place"~"^(city|town|village|hamlet)$"]({b});
  way["highway"~"^(motorway|trunk|primary|motorway_link|trunk_link|primary_link)$"]({b});
  way["railway"="rail"]({b});
  node["railway"~"^(station|halt)$"]({b});
  way["power"="line"]({b});
  node["shop"~"^(supermarket|convenience)$"]({b});
  way["shop"~"^(supermarket|convenience)$"]({b});
  node["amenity"="marketplace"]({b});
  way["amenity"="marketplace"]({b});
);
out geom;
area["ISO3166-1"="RO"][admin_level=2]->.ro;
node["place"~"^(city|town)$"](area.ro)({b});
out ids;
way["power"="line"](area.ro)({b});
out ids;"""  # the last two: ids only (no coordinates) of the cities and towns, and the power lines, inside Romania


def bbox() -> tuple[float, float, float, float]:
    """The AOI plus BUFFER_KM on each side, as (lon_min, lat_min, lon_max, lat_max)."""
    x0, y0, x1, y1 = transform_bounds("EPSG:4326", CRS, *flood_common.AOI, densify_pts=21)
    d = BUFFER_KM * 1000
    return transform_bounds(CRS, "EPSG:4326", x0 - d, y0 - d, x1 + d, y1 + d, densify_pts=21)


def download():
    lon0, lat0, lon1, lat1 = bbox()
    query = QUERY.format(b=f"{lat0},{lon0},{lat1},{lon1}")  # Overpass wants south, west, north, east
    req = urllib.request.Request(URL, data=urllib.parse.urlencode({"data": query}).encode(),
                                 headers={"User-Agent": "LandHorizon-pipeline"})
    with urllib.request.urlopen(req, timeout=240) as resp:
        body = resp.read()
    # Overpass answers a timeout or memory error with HTTP 200 and a "remark". Saving it would be reused by every
    # later run, and the API would report "none mapped" where the download simply failed.
    answer = json.loads(body)
    if "remark" in answer or not answer.get("elements"):
        raise SystemExit(f"Overpass answer not saved: {answer.get('remark', 'no elements')}")
    RAW.parent.mkdir(parents=True, exist_ok=True)
    RAW.write_bytes(body)
    print(f"wrote {RAW} ({len(body) / 1e6:.1f} MB)")


def population(tag) -> int | None:
    """The OSM population tag as an int ("12345", or thousands grouped as "12 345", "1.200"); anything else is None,
    never a guess ("1,5" or "10500.5" is not a count)."""
    tag = (tag or "").strip()
    if re.fullmatch(r"[0-9]{1,3}([ ,.][0-9]{3})+|[0-9]+", tag):
        return int(re.sub(r"[ ,.]", "", tag))
    return None


def high_voltage(tag) -> bool:
    """False only when every voltage tagged ("20000", "110000;20000") is under HIGH_VOLTAGE; no readable tag is True."""
    volts = [int(v) for v in re.findall(r"[0-9]+", tag or "")]
    return not any(volts) or max(volts) >= HIGH_VOLTAGE  # "0" is OSM for a line out of use or unknown


def build(raw: dict) -> dict:
    """The GeoJSON FeatureCollection (EPSG:3035) for an Overpass answer."""
    features = []

    def add(kind, geom_type, lonlat, tags, pop=None):
        if geom_type == "Point":
            (x,), (y,) = transform("EPSG:4326", CRS, [lonlat[0]], [lonlat[1]])
            coords = [x, y]
        else:
            xs, ys = transform("EPSG:4326", CRS, [p[0] for p in lonlat], [p[1] for p in lonlat])
            coords = [list(p) for p in zip(xs, ys)]
        features.append({"type": "Feature", "geometry": {"type": geom_type, "coordinates": coords},
                         # name:ro first: the buffer reaches Ukraine and Moldova ("Рені" -> "Reni")
                         "properties": {"kind": kind, "name": tags.get("name:ro") or tags.get("name"),
                                        "population": pop}})

    # The query's last blocks list the Romanian cities, towns and power lines as bare ids, without coordinates.
    elements = raw.get("elements", [])
    in_romania = {el["id"] for el in elements if el["type"] == "node" and "lat" not in el}
    ro_lines = {el["id"] for el in elements if el["type"] == "way" and "geometry" not in el}
    # A raw file from before 10 Dec 2026 has no such ids: every line would be dropped and read as "none mapped".
    if not ro_lines and any(el.get("tags", {}).get("power") == "line" for el in elements):
        raise SystemExit("the raw file doesn't say which power lines are in Romania; run with --download")
    for el in elements:
        if el["type"] == "node" and "lat" not in el:
            continue
        tags = el.get("tags", {})
        if el["type"] == "node":
            point = [el["lon"], el["lat"]]
        else:
            line = [[p["lon"], p["lat"]] for p in el.get("geometry", [])]
            if len(line) < 2:
                continue
            point = [sum(p[0] for p in line) / len(line), sum(p[1] for p in line) / len(line)]
        if el["type"] == "node" and tags.get("place") in ("city", "town", "village", "hamlet"):
            pop = population(tags.get("population"))
            add("settlement", "Point", point, tags, pop)
            if tags["place"] in ("city", "town") and el["id"] in in_romania and pop is not None and pop >= TOWN_MIN_POP:
                add("town", "Point", point, tags, pop)
        elif el["type"] == "way" and tags.get("highway", "").removesuffix("_link") in ("motorway", "trunk", "primary"):
            add("main_road", "LineString", line, tags)
        elif el["type"] == "way" and tags.get("railway") == "rail":
            add("railway", "LineString", line, tags)
        elif el["type"] == "node" and tags.get("railway") in ("station", "halt"):
            add("station", "Point", point, tags)
        elif el["type"] == "way" and tags.get("power") == "line":
            if el["id"] in ro_lines and high_voltage(tags.get("voltage")):
                add("power_line", "LineString", line, tags)
        elif tags.get("shop") in ("supermarket", "convenience") or tags.get("amenity") == "marketplace":
            add("food", "Point", point, tags)  # a way is its vertex mean

    stamp = raw.get("osm3s", {}).get("timestamp_osm_base")  # every real Overpass answer has it
    return {"type": "FeatureCollection", "osm_date": stamp[:10] if stamp else None,
            "buffer_km": BUFFER_KM, "crs": CRS, "min_line_volts": HIGH_VOLTAGE, "features": features}


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--download", action="store_true", help="fetch from Overpass even if the raw file exists")
    args = parser.parse_args()
    if args.download or not RAW.exists():
        download()
    out = build(json.loads(Path(RAW).read_text(encoding="utf-8")))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
    counts = {}
    for f in out["features"]:
        counts[f["properties"]["kind"]] = counts.get(f["properties"]["kind"], 0) + 1
    print(f"wrote {OUT} (OSM of {out['osm_date']}): " + ", ".join(f"{k} {n}" for k, n in sorted(counts.items())))


if __name__ == "__main__":
    main()
