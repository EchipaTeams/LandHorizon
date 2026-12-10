"""LandHorizon API.

/evidence returns, for the plot: real terrain (HAND), real flood history (Copernicus GFM) with the cropland
share of each flood date's wet pixels (ESA WorldCover), real ground motion (EGMS) and the plot's real size.
overall judges flood and terrain (flagged, not_flagged or incomplete, with reasons); ground stays out of it.
location gives the straight-line distance to the nearest town, road, railway, station, power line and food shop
(OpenStreetMap), with a residential, an industrial and a solar verdict; it stays out of overall too.
solar says whether the land itself suits a solar park: its slope (Copernicus DEM), which way it faces and its size.

/flood-map returns where on the plot the floods were: one GeoJSON shape per flood date, oldest first (the same dates as
/evidence's flood_dates), and the parts of the plot that were never measured. For a map, stepped through date by date.

likelihood says how likely more flooding and more ground movement are (low, medium, high or unknown), counted from
the recorded flood years and the ground speed; a count of the past, not a forecast. It stays out of overall.

/similar returns better plots nearby: squares of the area (pre-scanned by pipeline/candidates.py), a little larger
than the plot and within SIMILAR_MAX_KM of it, with better evidence: the same land cover, flood measured with no flood
date, higher ground. Nearest first.
"""
import csv
import gzip
import json
import os
from datetime import date, timedelta
from functools import cache, lru_cache
from types import SimpleNamespace
from pathlib import Path
from typing import Annotated, Literal

import numpy as np
import rasterio
from fastapi import FastAPI, HTTPException
from shapely import STRtree
from shapely.geometry import shape
from pydantic import BaseModel, Field
from rasterio.features import bounds, shapes
from rasterio.mask import raster_geometry_mask
from rasterio.warp import transform_geom

app = FastAPI(title="LandHorizon API", version="0.1")
PROCESSED = Path(__file__).resolve().parents[1] / "data" / "processed"
HAND_PATH = Path(os.environ.get("HAND_PATH", PROCESSED / "hand.tif"))
FLOOD_PATH = Path(os.environ.get("FLOOD_PATH", PROCESSED / "flood_gfm.tif"))  # from pipeline/flood_gfm.py
GROUND_PATH = Path(os.environ.get("GROUND_PATH", PROCESSED / "ground.tif"))  # from pipeline/ground.py
WORLDCOVER_PATH = Path(os.environ.get("WORLDCOVER_PATH", PROCESSED / "worldcover.tif"))  # from pipeline/worldcover.py
CANDIDATES_DIR = Path(os.environ.get("CANDIDATES_DIR", PROCESSED / "candidates"))  # pipeline/candidates.py, a file a size
SLOPE_PATH = Path(os.environ.get("SLOPE_PATH", PROCESSED / "slope.tif"))  # from pipeline/slope.py
SIMILAR_N = 5  # squares /similar returns (lead to confirm)
SIMILAR_MAX_KM = 10  # "better plots around here": none further than this from the plot (Sara, 6 Dec 2026)
# The square sizes pre-scanned, in hectares. A plot gets the smallest one larger than itself: 3 ha -> 4 ha, 7.2 -> 8.
SIMILAR_SIZES_HA = (*range(1, 21), 30, 40, 50, 60, 70, 80, 90, 100)
LOCATION_PATH = Path(os.environ.get("LOCATION_PATH", PROCESSED / "location.json"))  # from pipeline/location.py
CROPLAND = 40  # ESA WorldCover class code for cropland
# ESA WorldCover 2021 class codes (0 = no data), for the land cover /similar matches on.
LAND_COVER = {10: "tree cover", 20: "shrubland", 30: "grassland", 40: "cropland", 50: "built-up", 60: "bare or sparse",
              70: "snow and ice", 80: "permanent water", 90: "wetland", 95: "mangroves", 100: "moss and lichen"}
PERMANENT_WATER = 80  # WorldCover permanent water: masked out of the flood answer (GFM's own reference water isn't yet)
# A pass counts as a flood date for the plot when it saw water on at least this share of the plot's
# observed pixels. Needs review: it keeps one stray wet pixel from becoming a "flood".
FLOOD_DATE_MIN_SHARE = 0.05
# Below this share of the plot observed, flood is "unknown": what a satellite saw on one corner doesn't
# describe the plot. Needs review: 0.5 is a judgment call, to be checked on the 20 test plots.
MIN_OBSERVED_FRACTION = 0.5
# Below this share of the plot's pixels with HAND data, terrain is "unknown": a median from one corner doesn't
# describe the plot. 0.5 mirrors MIN_OBSERVED_FRACTION; accepted by the lead on 21 Nov 2026.
TERRAIN_MIN_SHARE = 0.5
# Below this share of the cells whose centre is inside the plot with EGMS data, ground is "unknown": one cell doesn't
# describe a plot that holds several. Needs review: 0.5 mirrors the two above, the lead decides (L3).
GROUND_MIN_SHARE = 0.5
# Terrain is "flagged" when the plot's median HAND is at or under this many metres above the nearest drainage. The same
# limit as the HAND mask in our Earth Engine flood runs (docs/flood-validation.md; MERIT Hydro 90 m there, GLO-30 here);
# set by the lead on 28 Nov 2026 (L7), kept by the team on 1 Dec 2026.
LOW_HAND_M = 10.0
# Likelihood levels (POST /evidence -> likelihood): starting values chosen by the team (lead, 10 Dec 2026), NOT from a
# published source; docs/research/ground/SYNTHESIS.md found no verified velocity threshold for EGMS. A plain count of
# the past, not a forecast. Measured on 10 Dec 2026 on 300 random squares of about 0.8 ha in the area: 130 unknown; of
# the 170 measured, 58 had no flood year, 82 had 1 - 2 and 30 had 3 or more. Of the 41,181 ground.tif cells, 81 % are
# within 2 mm/yr, 16 % are 2 - 5 and 3 % are above 5.
FLOOD_HIGH_YEAR_SHARE = 0.25  # flood "high" when water was seen in at least this share of the years on record
GROUND_LOW_MM_YR = 2.0   # ground "low" up to this speed, sinking or rising
GROUND_MEDIUM_MM_YR = 5.0  # "medium" up to this speed, "high" above
# How far from the plot the nearest feature is searched. Equals the buffer pipeline/location.py downloads around the
# AOI, so the AOI edge never cuts a search short: "none within" then means none mapped, never "not downloaded".
# 50 km (lead, 5 Dec 2026: report the real distance and judge it): every plot in the AOI is under 39 km from a Romanian
# town of 10,000+, so a town is always found and every threshold below can fire.
SEARCH_KM = 50.0
# Location thresholds in km, accepted by the lead on 5 Dec 2026 (starting values; the lead can change them).
TOWN_MIN_POP = 10_000  # as in pipeline/location.py
RESIDENTIAL_TOWN_MAX_KM = 25
RESIDENTIAL_ROAD_MAX_KM = 3
RESIDENTIAL_FOOD_MAX_KM = 5
INDUSTRIAL_SETTLEMENT_MIN_KM = 0.5
INDUSTRIAL_ROAD_MAX_KM = 5
INDUSTRIAL_TOWN_MAX_KM = 30
# Solar parks (accepted by the lead on 10 Dec 2026): starting values with no published source, picked after measuring the
# solar parks OpenStreetMap maps around the area (docs/architecture.md, Open decisions -> Solar track).
SOLAR_LINE_MAX_KM = 5
SOLAR_ROAD_MAX_KM = 5
SOLAR_STEEP_MAX_PCT = 10.0  # flagged when the steepest tenth of the plot slopes more than this
SOLAR_MAX_HA = 50  # Law 18/1991 art. 92 (2) j): the most farmland outside built-up areas a solar park may take
SOLAR_WATER_MAX = 0.05  # flagged above this share of lake or river: the elevation model is flat on water
SOLAR_HA_PER_MWP = (1, 2)  # land one MWp needs (IFC, Utility-Scale Solar Photovoltaic Power Plants, 2015, 6.3.2)
# Below this overall tilt no direction is given: on nearly flat land it would be the elevation model's noise.
FACING_MIN_PCT = 2.0
# A limit at or past SEARCH_KM could never be broken: beyond it a distance is None (incomplete), never "over".
assert max(RESIDENTIAL_TOWN_MAX_KM, RESIDENTIAL_ROAD_MAX_KM, RESIDENTIAL_FOOD_MAX_KM, INDUSTRIAL_ROAD_MAX_KM,
           INDUSTRIAL_TOWN_MAX_KM, SOLAR_LINE_MAX_KM, SOLAR_ROAD_MAX_KM) < SEARCH_KM

Status = Literal["measured", "unknown"]
Flag = Literal["flagged", "not_flagged", "incomplete"]  # incomplete: a core layer is unknown, never a low risk
Ring = Annotated[list[tuple[float, float]], Field(min_length=4)]  # closed ring: first point == last


class Polygon(BaseModel):
    """GeoJSON Polygon, WGS84 lon/lat (what MapLibre draw gives you)."""
    type: Literal["Polygon"]
    coordinates: list[Ring]


class Plot(BaseModel):
    area_ha: float
    n_pixels: int


class Flood(BaseModel):
    status: Status                   # unknown when observed_fraction is under MIN_OBSERVED_FRACTION
    observed_fraction: float         # share of the plot's pixels at least one pass could see, not counting permanent water never seen flooded (0 to 1)
    water_fraction: float            # share of the plot's pixels that are permanent water (ESA WorldCover 80); can overlap observed_fraction (water seen flooded stays observed), so the two can sum to over 1
    flood_dates: list[date]          # days a satellite pass saw water on the plot's observed pixels (see FLOOD_DATE_MIN_SHARE); flooded_fraction and cropland_share are over those pixels too
    n_passes: int                    # typical number of passes that observed each observed pixel of the plot
    flooded_fraction: float | None   # share of the observed plot ever seen flooded; None when unknown
    cropland_share: list[float | None]  # one per flood date: cropland share of that day's wet pixels; None = no data
    algorithm_version: str
    period_start: date               # first day of the flood history (inclusive)
    period_end: date                 # last day of the flood history (inclusive)


class Ground(BaseModel):
    status: Status
    velocity_mm_yr: float | None
    n_cells: int
    release: str


class Terrain(BaseModel):
    status: Status
    hand_m: float | None


class Verdict(BaseModel):
    status: Flag
    reasons: list[str]


class Overall(BaseModel):
    status: Flag         # incomplete if flood or terrain is, else flagged if either is, else not_flagged
    reasons: list[str]   # the reasons of the layer(s) that decided it
    flood: Verdict
    terrain: Verdict


KINDS = ("town", "settlement", "main_road", "railway", "station", "power_line", "food")


class Nearest(BaseModel):
    kind: Literal["town", "settlement", "main_road", "railway", "station", "power_line", "food"]
    name: str | None          # OSM name; None when the feature has none
    distance_km: float | None  # straight line in EPSG:3035; None = none mapped within search_km, not a measured absence


class Location(BaseModel):
    search_km: float
    osm_date: str | None      # date of the OpenStreetMap download
    nearest: list[Nearest]    # always all seven kinds, in the order of KINDS
    residential: Verdict
    industrial: Verdict
    solar: Verdict            # added 10 Dec 2026, additive


Level = Literal["low", "medium", "high", "unknown"]  # unknown: a layer is unknown, never low


class LevelVerdict(BaseModel):
    level: Level
    reasons: list[str]


class Likelihood(BaseModel):
    """How likely more flooding and more ground movement are, counted from the recorded data (not a forecast)."""
    flood: LevelVerdict
    ground: LevelVerdict


class Slope(BaseModel):
    """In percent: metres up or down per 100 m."""
    status: Status
    median_pct: float | None
    steep_pct: float | None   # the steepest tenth of the plot slopes at least this much
    facing: Literal["N", "NE", "E", "SE", "S", "SW", "W", "NW"] | None  # the way it falls; None = nearly flat, or unknown


class Solar(BaseModel):
    """Does the land itself suit a solar park? The distances are judged in location.solar; flood and ground stay apart."""
    slope: Slope
    capacity_mwp: tuple[float, float]  # from - to: what the plot's area has room for (SOLAR_HA_PER_MWP), not a design
    verdict: Verdict                   # slope, size and permanent water; incomplete when the slope is unknown


class Evidence(BaseModel):
    plot: Plot
    flood: Flood
    ground: Ground
    terrain: Terrain
    overall: Overall
    location: Location
    likelihood: Likelihood  # added 10 Dec 2026, additive: overall and every other field are unchanged
    solar: Solar            # added 10 Dec 2026, additive as well


def read_plot(path: Path, polygon: Polygon, missing_hint: str, all_touched: bool = True):
    """The raster's pixels under the plot as a masked array (bands, rows, cols), its band descriptions and tags, and
    where those pixels are: (CRS, transform of the window read).

    all_touched=True: a small plot still gets every pixel it touches (right for the 10-30 m layers).
    all_touched=False: a pixel counts only if its centre is inside the plot (the rule for the 100 m EGMS cells).
    """
    if not path.exists():  # a broken server, not a satellite gap: fail loudly instead of saying "unknown"
        raise HTTPException(503, f"Layer missing at {path}; {missing_hint}")
    with rasterio.open(path) as src:
        geom = transform_geom("EPSG:4326", src.crs, polygon.model_dump())
        # mask() only fails when the plot misses the raster entirely; a plot across its edge would be answered
        # from the part inside, and nothing would say so. Each layer is a rectangle in its own CRS, so comparing
        # the plot's bounds with the raster's is exact.
        left, bottom, right, top = bounds(geom)
        b = src.bounds
        if left < b.left or bottom < b.bottom or right > b.right or top > b.top:
            raise HTTPException(422, f"Plot is partly or fully outside the covered area ({path.name}); "
                                     f"draw it inside the area of interest.")
        # Only pixels outside the plot are masked, not filled with 0 (0 is a real value). Unlike mask(), no-data
        # pixels inside the plot stay unmasked (NaN), so a layer can tell how much of the plot has data.
        outside, _, window = raster_geometry_mask(src, [geom], crop=True, all_touched=all_touched)
        data = src.read(window=window)
        return (np.ma.masked_array(data, np.broadcast_to(outside, data.shape).copy()), src.descriptions, src.tags(),
                (src.crs, src.window_transform(window)))


def land_cover(polygon: Polygon) -> np.ndarray:
    """WorldCover class codes under the plot, on the flood grid (0 = no data and outside the plot)."""
    if not WORLDCOVER_PATH.exists():
        raise HTTPException(503, f"Layer missing at {WORLDCOVER_PATH}; run pipeline/worldcover.py")
    with rasterio.open(WORLDCOVER_PATH) as c, rasterio.open(FLOOD_PATH) as f:
        same_grid = (c.crs, c.transform, c.shape) == (f.crs, f.transform, f.shape)
    # Checked before read_plot: a worldcover.tif smaller than the flood grid would otherwise answer 422 ("draw it
    # inside the area"), blaming the user's plot for a server that needs worldcover.tif rebuilt.
    if not same_grid:  # worldcover.tif must be pixel for pixel on the grid of flood_gfm.tif
        raise HTTPException(503, f"{WORLDCOVER_PATH.name} is not on the grid of {FLOOD_PATH.name}; rebuild it with "
                                 f"pipeline/worldcover.py")
    cover, *_ = read_plot(WORLDCOVER_PATH, polygon, "run pipeline/worldcover.py")
    return cover[0].filled(0)


def cropland_share(cover: np.ndarray, wet) -> float | None:
    """Share of the wet pixels that WorldCover maps as cropland, where GFM's spring false alarm on tilled fields
    happens. A caveat, not a verdict: it doesn't say a flood date is false.
    None when WorldCover has no data on them, never 0."""
    codes = cover[wet]
    codes = codes[codes > 0]  # 0 = no data: left out, not counted as "not cropland"
    return round(float((codes == CROPLAND).mean()), 3) if codes.size else None


def seen_pixels(n_flooded: np.ndarray, n_passes: np.ndarray, cover: np.ndarray) -> np.ndarray:
    """The pixels at least one pass could see, as plain arrays on the flood grid (also used by pipeline/candidates.py).

    Permanent water that GFM never saw flooded is neither "seen" nor "never flooded": the denominator stays every
    pixel of the plot, so a mostly-water plot falls under MIN_OBSERVED_FRACTION and is unknown. Water pixels GFM
    did see flooded (fish ponds, seasonal lakes, shifted banks) stay seen, so the mask can only drop dry pixels:
    it never turns a flagged plot into a clear one."""
    return (n_passes > 0) & ~((cover == PERMANENT_WATER) & (n_flooded == 0))


def flood_pixels(polygon: Polygon) -> SimpleNamespace:
    """What flood() and flood_map() read under the plot, by one set of rules, so the map shows the report's dates.

    wet maps each flood date, oldest first, to the plot's observed pixels seen wet that day by any pass of the day;
    it is empty when the plot is unknown (observed under MIN_OBSERVED_FRACTION)."""
    data, names, tags, grid = read_plot(FLOOD_PATH, polygon, "run pipeline/flood_gfm.py")
    # flood_gfm.py writes the build period with an exclusive end (2025-01-01); report it inclusive.
    period = dict(period_start=date.fromisoformat(tags["period_start"]),
                  period_end=date.fromisoformat(tags["period_end"]) - timedelta(days=1))
    n_flooded, n_passes = data[0], data[1]
    inside = ~np.ma.getmaskarray(n_passes)  # the plot's pixels
    # Read first, so a missing layer is a 503 whatever the plot (a broken server, not missing data).
    cover = land_cover(polygon)
    water = inside & (cover == PERMANENT_WATER)
    seen = inside & seen_pixels(n_flooded.filled(0), n_passes.filled(0), cover)
    # Rounded before the MIN_OBSERVED_FRACTION test, so the reported share and the status always agree.
    observed = round(float(seen.sum() / max(inside.sum(), 1)), 3)
    wet = {}
    if observed >= MIN_OBSERVED_FRACTION:
        passes = [(date.fromisoformat(name[:10]), band.filled(0)) for name, band in zip(names[2:], data[2:])]
        dates = sorted({day for day, band in passes if band[seen].mean() >= FLOOD_DATE_MIN_SHARE})
        # A date's pixels are those seen wet that day by any pass. The cropland check behind the field compared
        # single events; pooling every date would drift, as the false alarm recurs each spring, towards "how much
        # of the plot is farmland".
        wet = {d: seen & np.any([band > 0 for day, band in passes if day == d], axis=0) for d in dates}
    return SimpleNamespace(period=period, n_flooded=n_flooded, n_passes=n_passes, inside=inside, cover=cover,
                           water=water, seen=seen, observed=observed, wet=wet, grid=grid)


def flood(polygon: Polygon) -> Flood:
    """Flood history under the plot from GFM. Barely or never observed -> unknown, never "not flooded"."""
    p = flood_pixels(polygon)
    # How much data sits behind the answer is reported either way, so "unknown" can say why.
    behind = dict(observed_fraction=p.observed, water_fraction=round(float(p.water.sum() / max(p.inside.sum(), 1)), 3),
                  n_passes=int(np.median(p.n_passes.filled(0)[p.seen])) if p.seen.any() else 0,
                  algorithm_version="gfm-ensemble", **p.period)
    if p.observed < MIN_OBSERVED_FRACTION:  # GFM excluded (most of) the plot: high ground, city, forest, radar shadow
        return Flood(status="unknown", flood_dates=[], flooded_fraction=None, cropland_share=[], **behind)
    return Flood(status="measured", flood_dates=list(p.wet),
                 flooded_fraction=round(float((p.n_flooded.filled(0)[p.seen] > 0).mean()), 3),
                 cropland_share=[cropland_share(p.cover, w) for w in p.wet.values()], **behind)


def terrain(polygon: Polygon) -> Terrain:
    """Median HAND under the plot. Less than TERRAIN_MIN_SHARE of the plot with data -> unknown, never a guess."""
    data, *_ = read_plot(HAND_PATH, polygon, "run pipeline/hand.py")
    return terrain_of(data.compressed())  # the plot's pixels


def terrain_of(inside: np.ndarray) -> Terrain:
    """The terrain rule on a plot's HAND pixels (NaN = no data); also used by pipeline/candidates.py."""
    values = inside[~np.isnan(inside)]
    if values.size == 0 or values.size / inside.size < TERRAIN_MIN_SHARE:
        return Terrain(status="unknown", hand_m=None)
    return Terrain(status="measured", hand_m=round(float(np.median(values)), 1))


COMPASS = ("N", "NE", "E", "SE", "S", "SW", "W", "NW")


def slope(polygon: Polygon) -> Slope:
    """How steep the plot is and which way it faces. Less than TERRAIN_MIN_SHARE of it with data -> unknown, never flat."""
    data, *_ = read_plot(SLOPE_PATH, polygon, "run pipeline/slope.py")
    inside = data.data[:, ~np.ma.getmaskarray(data)[0]]  # (2, pixels): the rise towards the east and the north, in %
    east, north = inside[:, ~np.isnan(inside).any(axis=0)]
    if east.size == 0 or east.size / inside.shape[1] < TERRAIN_MIN_SHARE:
        return Slope(status="unknown", median_pct=None, steep_pct=None, facing=None)
    steep = np.hypot(east, north)
    e, n = east.mean(), north.mean()  # the plot's overall tilt; it faces downhill
    facing = COMPASS[round(float(np.degrees(np.arctan2(-e, -n))) / 45) % 8] if np.hypot(e, n) >= FACING_MIN_PCT else None
    return Slope(status="measured", median_pct=round(float(np.median(steep)), 1),
                 steep_pct=round(float(np.percentile(steep, 90)), 1), facing=facing)


def ground(polygon: Polygon) -> Ground:
    """Median EGMS vertical velocity of the cells whose centre is inside the plot.

    The same rule as pipeline/ground.py --plots. Counting every 100 m cell a plot merely touches would
    give a 0.5 ha plot the motion of a building next to it. Less than GROUND_MIN_SHARE of those cells with data
    (or no cell at all) -> unknown, never 0.
    """
    data, _, tags, _ = read_plot(GROUND_PATH, polygon, "run pipeline/ground.py", all_touched=False)
    # The cells whose centre is inside the plot; NaN where EGMS has no cell. RELEASE is written by ground.py from
    # the EGMS file names, e.g. "2020-2025".
    return ground_of(data.compressed(), tags["RELEASE"])


def ground_of(inside: np.ndarray, release: str) -> Ground:
    """The ground rule on the cells whose centre is inside a plot; also used by pipeline/candidates.py."""
    values = inside[~np.isnan(inside)]
    # n_cells counts the cells with data either way, so an "unknown" can say how much data sits behind it.
    if values.size == 0 or values.size / inside.size < GROUND_MIN_SHARE:
        return Ground(status="unknown", velocity_mm_yr=None, n_cells=int(values.size), release=release)
    return Ground(status="measured", velocity_mm_yr=round(float(np.median(values)), 1),
                  n_cells=int(values.size), release=release)


def ring_area(ring) -> float:
    """Shoelace area of one ring, in the units of its coordinates squared."""
    x, y = np.array(ring, dtype=float).T
    return abs(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1))) / 2


def plot(polygon: Polygon) -> Plot:
    """The plot's size: its area, and how many pixels of the flood grid it covers.

    Call it after flood(), which answers 503 / 422 when the flood layer is missing or the plot isn't fully inside it.
    """
    # n_pixels (reading accepted by the lead, 19 Nov 2026): the pixels of the flood grid (10 m) the plot
    # touches. These are the pixels flood.observed_fraction is a share of. Only the grid is used, no pixel is read.
    with rasterio.open(FLOOD_PATH) as src:
        outside, _, _ = raster_geometry_mask(src, [transform_geom("EPSG:4326", src.crs, polygon.model_dump())],
                                             crop=True, all_touched=True)
    return Plot(area_ha=area_ha(polygon), n_pixels=int((~outside).sum()))


def area_ha(polygon: Polygon) -> float:
    """Area in ETRS89-LAEA (EPSG:3035), an equal-area projection, as pipeline/ground.py does. Holes are subtracted."""
    outer, *holes = transform_geom("EPSG:4326", "EPSG:3035", polygon.model_dump())["coordinates"]
    return round((ring_area(outer) - sum(ring_area(h) for h in holes)) / 10_000, 2)


@lru_cache(maxsize=2)
def load_location(path: Path, mtime: float):
    """(osm_date, {kind: (STRtree, names)}) of location.json; cached by path and mtime, so an edited file is re-read."""
    try:  # a truncated or foreign file is a broken server (503), like a missing one
        data = json.loads(path.read_text(encoding="utf-8"))
        buffer_km, crs, osm_date = data["buffer_km"], data["crs"], data["osm_date"]
        data["min_line_volts"]  # files from before 10 Dec 2026 lack it: their power lines include foreign and 20 kV ones
        by_kind = {k: [] for k in KINDS}
        for f in data["features"]:
            by_kind[f["properties"]["kind"]].append((shape(f["geometry"]), f["properties"]["name"]))
    except (ValueError, KeyError, TypeError) as e:
        raise HTTPException(503, f"{path.name} is unreadable ({e!r}); rebuild it with pipeline/location.py")
    if buffer_km < SEARCH_KM or crs != "EPSG:3035":  # else "none mapped" could be an AOI edge
        raise HTTPException(503, f"{path.name} was built with a {buffer_km} km buffer in {crs}, "
                                 f"not {SEARCH_KM:g} km in EPSG:3035; rebuild it with pipeline/location.py")
    return osm_date, {k: (STRtree([g for g, _ in items]), [n for _, n in items])
                              for k, items in by_kind.items() if items}


def location(polygon: Polygon) -> Location:
    """Distance from the plot to the nearest feature of each kind. None when nothing is mapped within SEARCH_KM."""
    if not LOCATION_PATH.exists():
        raise HTTPException(503, f"Layer missing at {LOCATION_PATH}; run pipeline/location.py")
    osm_date, trees = load_location(LOCATION_PATH, LOCATION_PATH.stat().st_mtime)
    plot_m = shape(transform_geom("EPSG:4326", "EPSG:3035", polygon.model_dump()))
    nearest = []
    for kind in KINDS:
        found = None
        if kind in trees:
            tree, names = trees[kind]
            i, d = tree.query_nearest(plot_m, max_distance=SEARCH_KM * 1000, return_distance=True, all_matches=False)
            found = (names[i[0]], round(float(d[0]) / 1000, 1)) if len(i) else None  # touching or inside: 0.0
        nearest.append(Nearest(kind=kind, name=found[0] if found else None, distance_km=found[1] if found else None))
    return Location(search_km=SEARCH_KM, osm_date=osm_date, nearest=nearest,
                    residential=judge_residential(nearest), industrial=judge_industrial(nearest),
                    solar=judge_solar_location(nearest))


def day(d: date) -> str:
    return f"{d.day} {d:%B %Y}"


def lake(f: Flood) -> str:
    return f"; {f.water_fraction:.1%} of the plot is a lake or river, where floods aren't measured" if f.water_fraction else ""


def judge_flood(f: Flood) -> Verdict:
    """Flagged when any flood date was seen. cropland_share is a caveat for the website, never used to decide."""
    if f.status == "unknown":
        return Verdict(status="incomplete", reasons=[
            f"flood history could be judged on only {f.observed_fraction:.1%} of the plot (under {MIN_OBSERVED_FRACTION:.0%}), "
            f"so it is unknown" + lake(f)])
    if f.flood_dates:
        n = len(f.flood_dates)
        return Verdict(status="flagged", reasons=[
            f"water seen on the plot on {n} dates, {day(f.flood_dates[0])} – {day(f.flood_dates[-1])}"
            if n > 1 else f"water seen on the plot on 1 date, {day(f.flood_dates[0])}"])
    # Not "no water seen": a few wet pixels under FLOOD_DATE_MIN_SHARE can still give flooded_fraction > 0.
    return Verdict(status="not_flagged", reasons=[
        f"no satellite pass saw water on {FLOOD_DATE_MIN_SHARE:.0%} or more of the plot, "
        f"{day(f.period_start)} – {day(f.period_end)} ({f.n_passes} pass{'es' * (f.n_passes != 1)})" + lake(f)])


def judge_terrain(t: Terrain) -> Verdict:
    """Flagged when the median HAND is at or under LOW_HAND_M."""
    if t.status == "unknown" or t.hand_m is None:
        return Verdict(status="incomplete", reasons=[
            f"height above the nearest drainage is known on under {TERRAIN_MIN_SHARE:.0%} of the plot"])
    if t.hand_m <= LOW_HAND_M:
        return Verdict(status="flagged", reasons=[
            f"the plot lies only {t.hand_m} m above the nearest drainage"])
    return Verdict(status="not_flagged", reasons=[
        f"the plot lies a median {t.hand_m} m above the nearest drainage, over {LOW_HAND_M:g} m"])


def judge(f: Flood, t: Terrain) -> Overall:
    """Both layers in one status. An unknown core layer makes it incomplete even when the other is flagged."""
    verdicts = [judge_flood(f), judge_terrain(t)]
    status = next((s for s in ("incomplete", "flagged") if any(v.status == s for v in verdicts)), "not_flagged")
    reasons = [r for v in verdicts if v.status == status for r in v.reasons]
    return Overall(status=status, reasons=reasons, flood=verdicts[0], terrain=verdicts[1])


def plural(n: int) -> str:
    return "s" * (n != 1)


def likelihood_flood(f: Flood, t: Terrain) -> LevelVerdict:
    """Share of the calendar years on record with at least one flood date. The terrain and cropland_share only add
    reasons, they never change the level."""
    if f.status == "unknown":
        return LevelVerdict(level="unknown", reasons=judge_flood(f).reasons)
    record = range(f.period_start.year, f.period_end.year + 1)
    by_year = {y: [i for i, d in enumerate(f.flood_dates) if d.year == y] for y in record}
    wet = [y for y, idx in by_year.items() if idx]
    n, span = f"{len(record)} year{plural(len(record))}", f"{record[0]} – {record[-1]}" if len(record) > 1 else str(record[0])
    level = "low" if not wet else "high" if len(wet) / len(record) >= FLOOD_HIGH_YEAR_SHARE else "medium"
    reasons = [f"no satellite pass saw water on {FLOOD_DATE_MIN_SHARE:.0%} or more of the plot in the {n} "
               f"on record, {span}" if level == "low" else
               f"water seen in {len(wet)} of the {n} on record, {span}"]
    if level == "low" and t.status == "measured" and t.hand_m is not None and t.hand_m <= LOW_HAND_M:
        reasons.append(f"the plot lies only {t.hand_m} m above the nearest drainage, so a flood larger than any on record "
                       f"could still reach it")
    elif level == "low" and (t.status == "unknown" or t.hand_m is None):
        reasons.append("the height above the nearest drainage is unknown, so a flood larger than any on record can't be ruled out")
    # None is no data on the wet pixels: not counted as cropland
    farm = [y for y in wet if all((f.cropland_share[i] or 0) >= 0.5 for i in by_year[y])]
    if farm:
        which = ("that year" if len(wet) == 1 else f"all {len(wet)} of those years" if farm == wet
                 else f"{len(farm)} of those {len(wet)} years")
        reasons.append(f"{which} rest{'s' * (len(farm) == 1)} only on dates with half or more cropland among the wet pixels, "
                       f"where GFM is known to raise false alarms")
    return LevelVerdict(level=level, reasons=reasons)


def likelihood_ground(g: Ground) -> LevelVerdict:
    """Speed of the ground movement, sinking or rising alike: how likely it is to continue, not that it causes damage."""
    if g.status == "unknown" or g.velocity_mm_yr is None:
        return LevelVerdict(level="unknown", reasons=[
            f"ground movement is unknown: EGMS has data on under {GROUND_MIN_SHARE:.0%} of the 100 m squares whose centre is "
            f"inside the plot ({g.n_cells} with data, release {g.release})"])
    v = g.velocity_mm_yr
    level = "low" if abs(v) <= GROUND_LOW_MM_YR else "medium" if abs(v) <= GROUND_MEDIUM_MM_YR else "high"
    what = "no ground movement measured" if v == 0 else f"the ground is {'sinking' if v < 0 else 'rising'} at {abs(v)} mm a year"
    return LevelVerdict(level=level, reasons=[f"{what}, EGMS release {g.release}, {g.n_cells} square{plural(g.n_cells)} of 100 m"])


def likelihood(f: Flood, t: Terrain, g: Ground) -> Likelihood:
    return Likelihood(flood=likelihood_flood(f, t), ground=likelihood_ground(g))


# "centre": OSM maps a settlement as one point, so a plot inside a town can still be 1-2 km from its "nearest" one.
LABELS = {"town": f"town of {TOWN_MIN_POP:,}+", "settlement": "village or town centre", "main_road": "main road",
          "food": "food shop or market", "power_line": "high-voltage line"}


def judge_distances(nearest: list[Nearest], rules) -> Verdict:
    """rules: (kind, limit_km, "max" | "min"). A missing distance makes it incomplete, even next to a broken rule."""
    got = {n.kind: n for n in nearest}
    missing = [LABELS[k] for k, _, _ in rules if got.get(k) is None or got[k].distance_km is None]
    if missing:
        return Verdict(status="incomplete", reasons=[
            f"no {label} mapped within {SEARCH_KM:g} km (OpenStreetMap can be incomplete)" for label in missing])
    flagged, fine = [], []
    for kind, limit, side in rules:
        n = got[kind]
        broken = n.distance_km > limit if side == "max" else n.distance_km < limit
        what = f"the nearest {LABELS[kind]}{f' ({n.name})' if n.name else ''}"
        if n.distance_km == 0:
            what += " touches or crosses the plot"
        else:
            what += f" is {n.distance_km} km away"
        if broken:
            flagged.append(f"{what}, {'over' if side == 'max' else 'under'} {limit:g} km")
        else:
            fine.append(what if n.distance_km == 0 else f"{what}, {'within' if side == 'max' else 'at least'} {limit:g} km")
    return Verdict(status="flagged", reasons=flagged) if flagged else Verdict(status="not_flagged", reasons=fine)


def judge_residential(nearest: list[Nearest]) -> Verdict:
    """Flagged when the nearest town, main road or food shop is farther than its limit."""
    return judge_distances(nearest, [("town", RESIDENTIAL_TOWN_MAX_KM, "max"), ("main_road", RESIDENTIAL_ROAD_MAX_KM, "max"),
                                     ("food", RESIDENTIAL_FOOD_MAX_KM, "max")])


def judge_industrial(nearest: list[Nearest]) -> Verdict:
    """Flagged when homes are too close, or the nearest main road or town is too far."""
    return judge_distances(nearest, [("settlement", INDUSTRIAL_SETTLEMENT_MIN_KM, "min"),
                                     ("main_road", INDUSTRIAL_ROAD_MAX_KM, "max"), ("town", INDUSTRIAL_TOWN_MAX_KM, "max")])


def judge_solar_location(nearest: list[Nearest]) -> Verdict:
    """Flagged when the nearest high-voltage line or main road is farther than its limit. Whether the grid has room, and
    the 20 kV lines most small parks connect to, aren't in the data."""
    return judge_distances(nearest, [("power_line", SOLAR_LINE_MAX_KM, "max"), ("main_road", SOLAR_ROAD_MAX_KM, "max")])


def judge_solar(s: Slope, area: float, water: float) -> Solar:
    """Flagged when the steepest tenth slopes more than SOLAR_STEEP_MAX_PCT, the plot is over SOLAR_MAX_HA, or more than
    SOLAR_WATER_MAX of it is permanent water (flood.water_fraction)."""
    if s.status == "unknown" or s.steep_pct is None:
        v = Verdict(status="incomplete", reasons=[f"the slope is known on under {TERRAIN_MIN_SHARE:.0%} of the plot"])
    else:
        steep, big = s.steep_pct > SOLAR_STEEP_MAX_PCT, area > SOLAR_MAX_HA
        slopes = (f"the steepest tenth of the plot slopes {s.steep_pct:g}% or more, "
                  f"{'over' if steep else 'within'} {SOLAR_STEEP_MAX_PCT:g}%")
        size = (f"the plot is {area:g} ha, {'over' if big else 'within'} the {SOLAR_MAX_HA} ha a solar park may take "
                f"on farmland outside built-up areas")
        lake = f"{water:.1%} of the plot is a lake or river, over {SOLAR_WATER_MAX:.0%}"
        flagged = [r for r, bad in ((slopes, steep), (size, big), (lake, water > SOLAR_WATER_MAX)) if bad]
        v = Verdict(status="flagged" if flagged else "not_flagged", reasons=flagged or [slopes, size])
    least, most = SOLAR_HA_PER_MWP
    return Solar(slope=s, capacity_mwp=(round(area / most, 1), round(area / least, 1)), verdict=v)


_flood = Flood(status="measured", observed_fraction=1.0, water_fraction=0.0, flood_dates=[date(2024, 9, 15)], n_passes=212,
               flooded_fraction=0.42, cropland_share=[0.6], algorithm_version="0.1",
               period_start=date(2024, 1, 1), period_end=date(2024, 12, 31))
_terrain = Terrain(status="measured", hand_m=1.7)
_ground = Ground(status="unknown", velocity_mm_yr=None, n_cells=0, release="2019-2023")
_nearest = [Nearest(kind=k, name=n, distance_km=d) for k, n, d in (
    # food 6.2 km: residential flagged, industrial not, so the website's mock shows both kinds of verdict
    ("town", "Galați", 12.4), ("settlement", "Vlădești", 1.8), ("main_road", None, 2.1), ("railway", None, 6.3),
    ("station", "Tecuci", 14.0), ("power_line", None, 0.9), ("food", "Profi", 6.2))]
MOCK = Evidence(
    plot=Plot(area_ha=0.8, n_pixels=80),
    flood=_flood,
    ground=_ground,
    terrain=_terrain,
    overall=judge(_flood, _terrain),  # the same judge as the API, so the exported mock JSON is consistent
    location=Location(search_km=SEARCH_KM, osm_date="2026-12-01", nearest=_nearest,
                      residential=judge_residential(_nearest), industrial=judge_industrial(_nearest),
                      solar=judge_solar_location(_nearest)),
    likelihood=likelihood(_flood, _terrain, _ground),
    solar=judge_solar(Slope(status="measured", median_pct=2.6, steep_pct=3.4, facing="S"), 0.8, 0.0),
)


@app.post("/evidence")
def evidence(polygon: Polygon) -> Evidence:
    # Everything is read under the plot; overall is judged from its flood and terrain.
    layers = {"terrain": terrain(polygon), "flood": flood(polygon), "ground": ground(polygon)}
    size = plot(polygon)
    return Evidence(**layers, plot=size, overall=judge(layers["flood"], layers["terrain"]), location=location(polygon),
                    likelihood=likelihood(layers["flood"], layers["terrain"], layers["ground"]),
                    solar=judge_solar(slope(polygon), size.area_ha, layers["flood"].water_fraction))


# --- Flood map: where on the plot, date by date -------------------------------------------------------------------

class MultiPolygon(BaseModel):
    """GeoJSON MultiPolygon, WGS84 lon/lat: a MapLibre geojson source takes it as is."""
    type: Literal["MultiPolygon"]
    coordinates: list[list[Ring]]


class FloodAreaProperties(BaseModel):
    index: int                    # place in the list, 0 = oldest: what previous / next step through
    date: date                    # the same date as /evidence's flood.flood_dates[index]
    wet_fraction: float           # share of the plot's observed pixels seen wet that day (0 to 1)
    cropland_share: float | None  # the same value as /evidence's flood.cropland_share[index]; None = no data


class FloodArea(BaseModel):
    """GeoJSON Feature: the plot's observed pixels seen wet on one flood date, each pixel's whole 10 m square."""
    type: Literal["Feature"]
    geometry: MultiPolygon
    properties: FloodAreaProperties


class FloodAreas(BaseModel):
    """GeoJSON FeatureCollection, one feature per flood date, oldest first."""
    type: Literal["FeatureCollection"]
    features: list[FloodArea]


class FloodMap(BaseModel):
    status: Status                        # the same as /evidence's flood.status; unknown -> no flood areas
    period_start: date                    # the flood history's period, as in /evidence
    period_end: date
    floods: FloodAreas                    # where water was seen, one feature per flood date, oldest first
    not_seen: MultiPolygon | None         # pixels of the plot no pass could see: unknown, never dry; None = none
    permanent_water: MultiPolygon | None  # lake or river never seen flooded: floods aren't measured there; None = none


def outline(pixels: np.ndarray, grid) -> MultiPolygon | None:
    """Pixels (a bool array on the grid read_plot returned) as one lon/lat MultiPolygon; None when there are none."""
    crs, transform = grid
    rings = [g["coordinates"] for g, _ in shapes(pixels.astype("uint8"), mask=pixels, transform=transform)]
    if not rings:
        return None
    geom = transform_geom(crs, "EPSG:4326", {"type": "MultiPolygon", "coordinates": rings})
    return MultiPolygon(type="MultiPolygon", coordinates=[  # 6 decimals: ~0.1 m, against 10 m pixels
        [[(round(x, 6), round(y, 6)) for x, y in ring] for ring in polygon] for polygon in geom["coordinates"]])


@app.post("/flood-map")
def flood_map(polygon: Polygon) -> FloodMap:
    """Where on the plot water was seen, date by date, by /evidence's own rules (flood_pixels()).

    Each pixel counts whole: a pixel the plot only touches is drawn in full, so the shapes can reach a few metres past
    the plot's edge. GFM maps floods at 20 m; flood_gfm.tif stores them on a 10 m grid."""
    p = flood_pixels(polygon)
    n_seen = max(int(p.seen.sum()), 1)
    floods = [FloodArea(type="Feature", geometry=outline(wet, p.grid), properties=FloodAreaProperties(
                  index=i, date=day, wet_fraction=round(float(wet.sum() / n_seen), 3),
                  cropland_share=cropland_share(p.cover, wet)))
              for i, (day, wet) in enumerate(p.wet.items())]
    unseen = p.inside & ~p.seen
    return FloodMap(status="measured" if p.observed >= MIN_OBSERVED_FRACTION else "unknown", **p.period,
                    floods=FloodAreas(type="FeatureCollection", features=floods),
                    not_seen=outline(unseen & ~p.water, p.grid), permanent_water=outline(unseen & p.water, p.grid))


# --- Similar plots ------------------------------------------------------------------------------------------------

class LandCover(BaseModel):
    main: str | None              # the ESA WorldCover class most of the pixels with data have; None = no data
    cropland_share: float | None  # share of the pixels with data that are cropland (0 to 1); None = no data


class SquareFlood(BaseModel):
    """The flood evidence of a square, as /evidence gives it, with the number of flood dates instead of the list."""
    status: Status
    observed_fraction: float
    water_fraction: float
    n_passes: int
    n_flood_dates: int | None       # None when unknown, never 0
    flooded_fraction: float | None  # None when unknown


class SimilarSquare(BaseModel):
    id: str                # the square's row-column on the pre-scan grid
    polygon: Polygon       # send it to POST /evidence for the full report
    area_ha: float
    distance: float        # km from the plot, centre to centre
    flood: SquareFlood
    terrain: Terrain
    ground: Ground
    land_cover: LandCover


# The profile /similar compares, one column each: unknown must match unknown on every one of them.
FEATURES = ("hand_m", "flood_dates", "flooded_fraction", "water_fraction", "cropland_share", "velocity_mm_yr")


def similar_size(area: float) -> int | None:
    """The square size for a plot of this many hectares: the smallest of SIMILAR_SIZES_HA larger than it; None when the
    plot is as large as the largest."""
    return next((n for n in SIMILAR_SIZES_HA if n > area), None)


def candidates_path(size: int) -> Path:
    return CANDIDATES_DIR / f"{size}ha.csv.gz"


def cover_profile(codes: np.ndarray) -> tuple[int | None, float | None]:
    """The main WorldCover class (the lowest code on a tie) and the cropland share of the pixels with data."""
    codes = codes[codes > 0]  # 0 = no data (or outside the plot)
    if not codes.size:
        return None, None
    return int(np.bincount(codes).argmax()), round(float((codes == CROPLAND).mean()), 3)


@lru_cache(maxsize=8)  # a few sizes at a time: the 28 files together are ~1.2M squares
def candidates(path: Path):
    """The pre-scanned squares of one size: their rows (as CSV lines, read back by row()), their FEATURES (NaN = unknown
    or no data), land cover codes and rings."""
    if not path.exists():  # a broken server, not missing data
        raise HTTPException(503, f"Candidate squares missing at {path}; run pipeline/candidates.py")
    with gzip.open(path, "rt", newline="") as f:
        header, *lines = f.read().splitlines()
    names = header.split(",")
    cells = list(csv.reader(lines))

    def column(key):
        i = names.index(key)
        return np.array([float(c[i]) if c[i] else np.nan for c in cells])

    features = np.column_stack([column("hand_m"), np.log1p(column("n_flood_dates")), column("flooded_fraction"),
                                column("water_fraction"), column("cropland_share"), column("velocity_mm_yr")])
    rings = np.array([json.loads(c[names.index("ring")]) for c in cells]).reshape(-1, 5, 2)
    return (names, lines), features, column("land_cover"), rings


def row(rows, i: int) -> dict:
    """Square i of candidates()' rows, as a dict of its CSV cells."""
    names, lines = rows
    return dict(zip(names, next(csv.reader([lines[i]]))))


def square(row: dict, distance: float, release: str) -> SimilarSquare:
    def num(key):
        return float(row[key]) if row[key] else None
    polygon = Polygon(type="Polygon", coordinates=[json.loads(row["ring"])])
    code = int(row["land_cover"]) if row["land_cover"] else None
    return SimilarSquare(
        id=row["id"], polygon=polygon, area_ha=area_ha(polygon), distance=round(distance, 2),
        flood=SquareFlood(status=row["flood_status"], observed_fraction=num("observed_fraction"),
                          water_fraction=num("water_fraction"), n_passes=int(row["n_passes"]),
                          n_flood_dates=int(row["n_flood_dates"]) if row["n_flood_dates"] else None,
                          flooded_fraction=num("flooded_fraction")),
        terrain=Terrain(status=row["terrain_status"], hand_m=num("hand_m")),
        ground=Ground(status=row["ground_status"], velocity_mm_yr=num("velocity_mm_yr"), n_cells=int(row["n_cells"]),
                      release=release),
        land_cover=LandCover(main=LAND_COVER.get(code), cropland_share=num("cropland_share")))


@app.post("/similar")
def similar(polygon: Polygon) -> list[SimilarSquare]:
    """Better plots nearby: up to SIMILAR_N squares within SIMILAR_MAX_KM, nearest first. Empty when none qualifies.

    Size: the squares pre-scanned at similar_size() of the plot's area, so a little larger than the plot.
    Unknown matches only unknown: a square qualifies only if every one of FEATURES is known where the plot's is and
    unknown where it's unknown.
    Better evidence: flood measured with no flood date, terrain measured and higher than the plot's (any amount), and
        the same main land cover. A square with unknown flood is never "no flood date".
    """
    f, t, g = flood(polygon), terrain(polygon), ground(polygon)  # validate first: 422 / 503 whatever the size
    area = area_ha(polygon)
    # The smallest size whose squares are larger than the plot. Usually similar_size(); but each square is drawn 1 m
    # inside its pixels (pipeline/candidates.py), so a "1 ha" square is 0.96 ha, and a 0.98 ha plot needs the next.
    for size in (n for n in SIMILAR_SIZES_HA if n > area):
        rows, x, cover, rings = candidates(candidates_path(size))
        if not len(rings) or area_ha(Polygon(type="Polygon", coordinates=[rings[0].tolist()])) > area:
            break
    else:  # nothing pre-scanned is larger than this plot
        return []
    code, crop = cover_profile(land_cover(polygon))
    nan = np.nan
    p = np.array([nan if t.hand_m is None else t.hand_m,
                  np.log1p(len(f.flood_dates)) if f.status == "measured" else nan,
                  nan if f.flooded_fraction is None else f.flooded_fraction, f.water_fraction,
                  nan if crop is None else crop, nan if g.velocity_mm_yr is None else g.velocity_mm_yr])
    keep = (np.isnan(x) == np.isnan(p)).all(axis=1)          # (a) unknown matches only unknown
    with np.errstate(invalid="ignore"):                      # NaN compares False: unknown never passes (b)
        keep &= (x[:, 1] == 0) & (x[:, 0] > p[0]) & (cover == (nan if code is None else code))
    # Not the plot itself: squares whose lon/lat box overlaps the plot's are left out.
    lon, lat = np.array(polygon.coordinates[0]).T
    keep &= ((rings[..., 0].min(1) >= lon.max()) | (rings[..., 0].max(1) <= lon.min()) |
             (rings[..., 1].min(1) >= lat.max()) | (rings[..., 1].max(1) <= lat.min()))
    # km from the plot's centre to each square's (haversine; [:-1]: the rings are closed)
    lon0, lat0 = np.radians(lon[:-1].mean()), np.radians(lat[:-1].mean())
    lon1, lat1 = np.radians(rings[:, :4].mean(axis=1)).T
    h = np.sin((lat1 - lat0) / 2) ** 2 + np.cos(lat0) * np.cos(lat1) * np.sin((lon1 - lon0) / 2) ** 2
    distance = 2 * 6371 * np.arcsin(np.sqrt(h))
    keep &= distance <= SIMILAR_MAX_KM
    order = np.argsort(np.where(keep, distance, np.inf), kind="stable")
    return [square(row(rows, i), float(distance[i]), g.release) for i in order[:SIMILAR_N] if keep[i]]
