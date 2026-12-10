import csv
import gzip
import json
import math
import sys
from datetime import date
from pathlib import Path

import numpy as np
import pytest
import rasterio
from fastapi.testclient import TestClient
from rasterio.transform import from_origin
from rasterio.warp import transform

import main

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipeline"))
import candidates  # noqa: E402

client = TestClient(main.app)
# Every test raster: 10x10 px of 0.001° over lon 28.00–28.01, lat 45.40–45.41.
GRID = dict(driver="GTiff", width=10, height=10, crs="EPSG:4326", transform=from_origin(28.0, 45.41, 0.001, 0.001))


def square(lon, lat, d=0.001):
    return {"type": "Polygon",
            "coordinates": [[[lon, lat], [lon + d, lat], [lon + d, lat + d], [lon, lat + d], [lon, lat]]]}


LEFT, RIGHT = square(28.001, 45.401), square(28.0065, 45.401)  # left half / right half of the test raster


def metres(lon, lat, east=0.0, north=0.0):
    """A lon/lat point in EPSG:3035 metres, moved east and north by the given metres."""
    (x,), (y,) = transform("EPSG:4326", "EPSG:3035", [lon], [lat])
    return [x + east, y + north]


def feature(kind, geometry, name=None):
    return {"type": "Feature", "geometry": geometry, "properties": {"kind": kind, "name": name, "population": None}}


def point(kind, name, east=0.0, north=0.0):
    return feature(kind, {"type": "Point", "coordinates": metres(28.0015, 45.4015, east, north)}, name)


def write_location(path, features, **top):
    path.write_text(json.dumps({"type": "FeatureCollection", "osm_date": "2026-12-01", "buffer_km": 50,
                                "crs": "EPSG:3035", "min_line_volts": 110_000, "features": features, **top}))
    return path


# Around LEFT (centre lon 28.0015, lat 45.4015): a town 2 km east, a village 1 km north, a road through the plot,
# rail 8 km east, no station anywhere, a power line only 60 km away, a food shop 4 km east.
LOCATION = [
    point("town", "Galati", east=2000), point("settlement", "Vladesti", north=1000),
    feature("main_road", {"type": "LineString", "coordinates": [metres(28.0015, 45.4015, 0, -1000),
                                                                 metres(28.0015, 45.4015, 0, 1000)]}, "DN25"),
    feature("railway", {"type": "LineString", "coordinates": [metres(28.0015, 45.4015, 8000, -1000),
                                                               metres(28.0015, 45.4015, 8000, 1000)]}),
    point("power_line", "far", east=60000), point("food", None, east=4000),
]


def write_slope(path, east, north):
    """A slope layer on GRID (% rise to the east and to the north), with no data on the right half."""
    bands = np.stack([east, north]).astype("float32")
    bands[:, :, 5:] = np.nan
    with rasterio.open(path, "w", count=2, dtype="float32", nodata=float("nan"), **GRID) as dst:
        dst.write(bands)


@pytest.fixture
def layers(tmp_path, monkeypatch):
    """HAND: left half 2 m, right half no data. Flood: left half seen by 3 passes, right half never seen
    (GFM excluded it). One pass (14 Sept) saw water on the whole left half, another (21 Sept) on one pixel.
    Ground: four cells with data in the lower left (a 2x2 block), no cell anywhere else.
    WorldCover (on the flood grid): cols 0-3 are trees in rows 0-4 and cropland in rows 5-9; col 4 and the right
    half have no data."""
    hand = np.full((1, 10, 10), 2.0, dtype="float32")
    hand[:, :, 5:] = np.nan
    with rasterio.open(tmp_path / "hand.tif", "w", count=1, dtype="float32", nodata=float("nan"), **GRID) as dst:
        dst.write(hand)

    n_passes = np.zeros((10, 10), "uint16")
    n_passes[:, :5] = 3
    sept14 = np.zeros((10, 10), "uint16")
    sept14[:, :5] = 1
    sept21 = np.zeros((10, 10), "uint16")
    sept21[5, 4] = 1  # one wet pixel (lon 28.004, lat 45.404): 1 of 25 px = 4 %, under FLOOD_DATE_MIN_SHARE
    n_flooded = sept14 + sept21
    with rasterio.open(tmp_path / "flood.tif", "w", count=4, dtype="uint16", **GRID) as dst:
        dst.write(np.stack([n_flooded, n_passes, sept14, sept21]))
        dst.descriptions = ("n_flooded", "n_passes", "2024-09-14T04", "2024-09-21T04")
        dst.update_tags(period_start="2024-01-01", period_end="2025-01-01")  # as flood_gfm.py writes them

    ground = np.full((10, 10), np.nan, dtype="float32")  # mm/yr; NaN = EGMS has no cell there
    ground[8, 1], ground[7, 1], ground[8, 2], ground[7, 2] = -3.2, -1.0, 1.4, -2.0  # [8, 1] is the cell under LEFT
    with rasterio.open(tmp_path / "ground.tif", "w", count=1, dtype="float32", nodata=float("nan"), **GRID) as dst:
        dst.write(ground, 1)
        dst.update_tags(RELEASE="2020-2025")  # as ground.py writes it

    cover = np.zeros((10, 10), "uint8")  # 0 = no data
    cover[:5, :4], cover[5:, :4] = 10, main.CROPLAND
    with rasterio.open(tmp_path / "worldcover.tif", "w", count=1, dtype="uint8", nodata=0, **GRID) as dst:
        dst.write(cover, 1)

    # Slope: the left half rises 3 % to the north (so it faces south), the right half has no data.
    write_slope(tmp_path / "slope.tif", np.full((10, 10), 0.0), np.full((10, 10), 3.0))

    monkeypatch.setattr(main, "SLOPE_PATH", tmp_path / "slope.tif")
    monkeypatch.setattr(main, "GROUND_PATH", tmp_path / "ground.tif")
    monkeypatch.setattr(main, "WORLDCOVER_PATH", tmp_path / "worldcover.tif")
    monkeypatch.setattr(main, "HAND_PATH", tmp_path / "hand.tif")
    monkeypatch.setattr(main, "FLOOD_PATH", tmp_path / "flood.tif")
    monkeypatch.setattr(main, "LOCATION_PATH", write_location(tmp_path / "location.json", LOCATION))
    return tmp_path


def test_terrain(layers, monkeypatch):
    assert client.post("/evidence", json=LEFT).json()["terrain"] == {"status": "measured", "hand_m": 2.0}
    assert client.post("/evidence", json=RIGHT).json()["terrain"] == {"status": "unknown", "hand_m": None}

    # The share rule: 3x3 px plots across the data/no-data edge (HAND has data in columns 0-4).
    mostly = client.post("/evidence", json=square(28.0032, 45.4012, d=0.0026)).json()["terrain"]  # 2 of 3 columns
    assert mostly == {"status": "measured", "hand_m": 2.0}
    barely = client.post("/evidence", json=square(28.0042, 45.4012, d=0.0026)).json()["terrain"]  # 1 of 3 columns
    assert barely == {"status": "unknown", "hand_m": None}  # a median from one corner doesn't describe the plot

    assert client.post("/evidence", json=square(45.401, 28.001)).status_code == 422  # lat/lon swapped

    monkeypatch.setattr(main, "HAND_PATH", layers / "missing.tif")
    assert client.post("/evidence", json=LEFT).status_code == 503


def test_plot_across_the_edge_is_refused(layers):
    # Half of this plot is east of the test raster (it ends at lon 28.01). Answering from the half inside
    # would describe a different plot, so it is refused, as a plot wholly outside is.
    across = client.post("/evidence", json=square(28.0095, 45.401))
    assert across.status_code == 422
    assert "partly or fully outside the covered area (hand.tif)" in across.json()["detail"]
    # Just inside the north-east corner (0.0001°, about 8 m, from both edges): answered.
    assert client.post("/evidence", json=square(28.0089, 45.4089)).status_code == 200


def test_flood(layers, monkeypatch):
    measured = client.post("/evidence", json=LEFT).json()["flood"]
    assert measured == {"status": "measured", "observed_fraction": 1.0, "water_fraction": 0.0, "flood_dates": ["2024-09-14"], "n_passes": 3,
                        "flooded_fraction": 1.0, "cropland_share": [1.0],
                        "algorithm_version": "gfm-ensemble", "period_start": "2024-01-01", "period_end": "2024-12-31"}  # end reported inclusive

    # A 5x5 px plot holds the 21 Sept wet pixel, but 1 of 25 px (4 %) is under the 5 % rule...
    big = square(28.0002, 45.4002, d=0.0045)
    assert client.post("/evidence", json=big).json()["flood"]["flood_dates"] == ["2024-09-14"]
    # ...and it's the rule that drops it: with a 1 % rule the date appears.
    monkeypatch.setattr(main, "FLOOD_DATE_MIN_SHARE", 0.01)
    assert client.post("/evidence", json=big).json()["flood"]["flood_dates"] == ["2024-09-14", "2024-09-21"]
    monkeypatch.setattr(main, "FLOOD_DATE_MIN_SHARE", 0.05)

    # The unknown rule: a plot no pass could see is "unknown" with no fraction, never "0 % flooded".
    unseen = client.post("/evidence", json=RIGHT).json()["flood"]
    assert unseen == {"status": "unknown", "observed_fraction": 0.0, "water_fraction": 0.0, "flood_dates": [], "n_passes": 0,
                      "flooded_fraction": None, "cropland_share": [], "algorithm_version": "gfm-ensemble",
                      "period_start": "2024-01-01", "period_end": "2024-12-31"}  # the period is known even here

    # A barely observed plot is unknown too. 3x3 px plots across the seen/unseen edge (columns 0-4 are seen):
    mostly = client.post("/evidence", json=square(28.0032, 45.4012, d=0.0026)).json()["flood"]  # 2 of 3 columns seen
    assert (mostly["status"], mostly["observed_fraction"], mostly["flooded_fraction"]) == ("measured", 0.667, 1.0)
    barely = client.post("/evidence", json=square(28.0042, 45.4012, d=0.0026)).json()["flood"]  # 1 of 3 columns seen
    assert barely == {"status": "unknown", "observed_fraction": 0.333, "water_fraction": 0.0, "flood_dates": [], "n_passes": 3,
                      "flooded_fraction": None, "cropland_share": [], "algorithm_version": "gfm-ensemble",  # still unknown
                      "period_start": "2024-01-01", "period_end": "2024-12-31"}

    monkeypatch.setattr(main, "FLOOD_PATH", layers / "missing.tif")
    assert client.post("/evidence", json=LEFT).status_code == 503


def cropland(plot):
    return client.post("/evidence", json=plot).json()["flood"]["cropland_share"]


def flood_file(path, passes):
    """A flood layer on GRID, the left half seen by every pass; passes maps a band name to its wet pixels."""
    bands = np.stack(list(passes.values())).astype("uint16")
    n_passes = np.zeros((10, 10), "uint16")
    n_passes[:, :5] = len(passes)
    with rasterio.open(path, "w", count=2 + len(passes), dtype="uint16", **GRID) as dst:
        dst.write(np.concatenate([[bands.sum(0), n_passes], bands]))
        dst.descriptions = ("n_flooded", "n_passes", *passes)
        dst.update_tags(period_start="2024-01-01", period_end="2025-01-01")
    return path


def test_cropland_share(layers, monkeypatch):
    # One share per flood date, in the order of flood_dates. 14 Sept saw water on the whole left half (cols 0-4).
    # WorldCover no-data pixels (col 4) are left out of the share, not counted as "not cropland".
    assert cropland(square(28.0002, 45.4002, d=0.0045)) == [1.0]  # cols 0-4, rows 5-9: 20 px cropland, 5 no data
    assert cropland(square(28.0002, 45.4042, d=0.0016)) == [0.5]  # cols 0-1, rows 4-5: 2 px trees, 2 px cropland
    assert cropland(square(28.0002, 45.4082, d=0.0016)) == [0.0]  # cols 0-1, rows 0-1: wet, all trees: a real 0
    # WorldCover has no data on the date's wet pixels (col 4): null, not 0 and not 1.
    assert cropland(square(28.0042, 45.4012, d=0.0004)) == [None]
    # A second date (21 Sept, its one wet pixel in col 4, no WorldCover data) gets its own entry.
    monkeypatch.setattr(main, "FLOOD_DATE_MIN_SHARE", 0.01)
    assert cropland(square(28.0002, 45.4002, d=0.0045)) == [1.0, None]
    monkeypatch.setattr(main, "FLOOD_DATE_MIN_SHARE", 0.05)
    # No flood date: an empty list, like flood_dates. Flood unknown (nothing observed): empty too.
    assert cropland(RIGHT) == []

    # Each date counts only its own pixels. Plot: cols 0-1, rows 4-5 (row 4 trees, row 5 cropland). A spring pass
    # wets the cropland row; on 14 Sept one pass wets the trees row and a second the cropland pixel of col 0.
    # Pooled over the history the answer would be 0.5 for both dates.
    wet = {name: np.zeros((10, 10), bool) for name in ("2024-04-30T04", "2024-09-14T04", "2024-09-14T16")}
    wet["2024-04-30T04"][5, :4] = wet["2024-09-14T04"][4, :4] = wet["2024-09-14T16"][5, 0] = True
    monkeypatch.setattr(main, "FLOOD_PATH", flood_file(layers / "two_dates.tif", wet))
    flood = client.post("/evidence", json=square(28.0002, 45.4042, d=0.0016)).json()["flood"]
    assert (flood["flood_dates"], flood["cropland_share"]) == (["2024-04-30", "2024-09-14"], [1.0, 0.333])

    # Seen by passes, but no pass saw water: no date, no share (never a 0).
    dry = {name: np.zeros((10, 10), bool) for name in wet}
    monkeypatch.setattr(main, "FLOOD_PATH", flood_file(layers / "dry.tif", dry))
    dry = client.post("/evidence", json=LEFT).json()["flood"]
    assert (dry["status"], dry["flooded_fraction"], dry["cropland_share"]) == ("measured", 0.0, [])


def test_permanent_water_is_not_seen(layers, monkeypatch):
    # Dry in every pass: water GFM never saw flooded is dropped.
    monkeypatch.setattr(main, "FLOOD_PATH", flood_file(layers / "dry.tif", {"2024-09-14T04": np.zeros((10, 10), bool)}))
    with rasterio.open(layers / "worldcover.tif", "r+") as dst:
        dst.write(np.full((1, 10, 10), main.PERMANENT_WATER, "uint8"))
    flood = client.post("/evidence", json=LEFT).json()["flood"]
    assert (flood["status"], flood["water_fraction"], flood["flood_dates"], flood["flooded_fraction"]) == ("unknown", 1.0, [], None)
    assert "100.0% of the plot is a lake or river" in main.judge_flood(main.Flood(**flood)).reasons[0]


def test_water_seen_flooded_stays_seen(layers):
    # Class 80 on the whole of LEFT: the 14 Sept wet pixels still count, so the date survives.
    with rasterio.open(layers / "worldcover.tif", "r+") as dst:
        dst.write(np.full((1, 10, 10), main.PERMANENT_WATER, "uint8"))
    flood = client.post("/evidence", json=LEFT).json()["flood"]
    assert (flood["status"], flood["flood_dates"], flood["water_fraction"]) == ("measured", ["2024-09-14"], 1.0)


def test_partly_permanent_water(layers, monkeypatch):
    # The 5x5 px plot (cols 0-4, rows 5-9): water on col 4, dry in every pass; wet only on col 0 (land).
    with rasterio.open(layers / "worldcover.tif", "r+") as dst:
        cover = dst.read(1)
        cover[:, 4] = main.PERMANENT_WATER
        dst.write(cover, 1)
    wet = np.zeros((10, 10), bool)
    wet[:, 0] = True
    monkeypatch.setattr(main, "FLOOD_PATH", flood_file(layers / "partial.tif", {"2024-09-14T04": wet}))
    flood = client.post("/evidence", json=square(28.0002, 45.4002, d=0.0045)).json()["flood"]
    # Observed is the land share (4 of 5 cols); flooded_fraction is over those pixels only (1 of 4 cols).
    assert (flood["observed_fraction"], flood["water_fraction"], flood["flooded_fraction"]) == (0.8, 0.2, 0.25)
    assert (flood["status"], flood["flood_dates"]) == ("measured", ["2024-09-14"])


def box(geometry):
    """(west, south, east, north) of a GeoJSON MultiPolygon."""
    lon, lat = np.array([p for polygon in geometry["coordinates"] for ring in polygon for p in ring]).T
    return lon.min().round(6), lat.min().round(6), lon.max().round(6), lat.max().round(6)


def test_flood_map(layers, monkeypatch):
    big = square(28.0002, 45.4002, d=0.0045)  # cols 0-4, rows 5-9: all seen, all wet on 14 Sept
    m = client.post("/flood-map", json=big).json()
    assert (m["status"], m["period_start"], m["period_end"]) == ("measured", "2024-01-01", "2024-12-31")
    assert (m["not_seen"], m["permanent_water"]) == (None, None)
    (sept14,) = m["floods"]["features"]
    assert sept14["properties"] == {"index": 0, "date": "2024-09-14", "wet_fraction": 1.0, "cropland_share": 1.0}
    assert box(sept14["geometry"]) == (28.0, 45.4, 28.005, 45.405)  # the 5x5 pixels, whole

    # The same dates, order and cropland shares as /evidence, also when a second date appears (1 % rule): oldest
    # first, and each date's shape is only that day's pixels (21 Sept: the one pixel at col 4, row 5).
    monkeypatch.setattr(main, "FLOOD_DATE_MIN_SHARE", 0.01)
    features = client.post("/flood-map", json=big).json()["floods"]["features"]
    flood = client.post("/evidence", json=big).json()["flood"]
    assert [f["properties"]["date"] for f in features] == flood["flood_dates"] == ["2024-09-14", "2024-09-21"]
    assert [f["properties"]["cropland_share"] for f in features] == flood["cropland_share"]
    assert [f["properties"]["index"] for f in features] == [0, 1]
    assert box(features[1]["geometry"]) == (28.004, 45.404, 28.005, 45.405)
    assert features[1]["properties"]["wet_fraction"] == 0.04
    monkeypatch.setattr(main, "FLOOD_DATE_MIN_SHARE", 0.05)

    # The unknown rule: nothing seen -> unknown, no flood shape, and the unseen part is drawn as not seen, never dry.
    unseen = client.post("/flood-map", json=RIGHT).json()
    assert (unseen["status"], unseen["floods"]["features"], unseen["permanent_water"]) == ("unknown", [], None)
    assert box(unseen["not_seen"])[0] >= 28.005  # the plot's pixels, all in the never-seen right half

    # A lake never seen flooded is permanent water, not "not seen".
    monkeypatch.setattr(main, "FLOOD_PATH", flood_file(layers / "dry.tif", {"2024-09-14T04": np.zeros((10, 10), bool)}))
    with rasterio.open(layers / "worldcover.tif", "r+") as dst:
        dst.write(np.full((1, 10, 10), main.PERMANENT_WATER, "uint8"))
    lake = client.post("/flood-map", json=LEFT).json()
    assert (lake["status"], lake["not_seen"], lake["floods"]["features"]) == ("unknown", None, [])
    assert lake["permanent_water"] is not None

    # Errors as /evidence: outside the area 422, a missing layer 503.
    assert client.post("/flood-map", json=square(28.0095, 45.401)).status_code == 422
    monkeypatch.setattr(main, "FLOOD_PATH", layers / "missing.tif")
    assert client.post("/flood-map", json=LEFT).status_code == 503


def test_cropland_layer_missing_is_503(layers, monkeypatch):
    monkeypatch.setattr(main, "WORLDCOVER_PATH", layers / "missing.tif")
    r = client.post("/evidence", json=LEFT)
    assert r.status_code == 503 and "missing.tif" in r.text


def test_cropland_layer_off_the_flood_grid_is_503(layers, monkeypatch):
    with rasterio.open(layers / "worldcover.tif", "w", count=1, dtype="uint8", nodata=0,
                       **{**GRID, "width": 5, "height": 5, "transform": from_origin(28.0, 45.41, 0.002, 0.002)}) as dst:
        dst.write(np.full((5, 5), main.CROPLAND, "uint8"), 1)
    assert client.post("/evidence", json=LEFT).status_code == 503
    # Smaller than the flood grid (e.g. flood_gfm.tif rebuilt on a bigger AOI): a plot outside it is still the
    # server's fault (503), not the user's (422).
    with rasterio.open(layers / "worldcover.tif", "w", count=1, dtype="uint8", nodata=0,
                       **{**GRID, "width": 5, "height": 5}) as dst:  # the left half only
        dst.write(np.full((5, 5), main.CROPLAND, "uint8"), 1)
    assert client.post("/evidence", json=RIGHT).status_code == 503


def test_ground(layers, monkeypatch):
    one = client.post("/evidence", json=LEFT).json()["ground"]
    assert one == {"status": "measured", "velocity_mm_yr": -3.2, "n_cells": 1, "release": "2020-2025"}
    # 2x2 cells: the median of -3.2, -2.0, -1.0 and 1.4.
    four = client.post("/evidence", json=square(28.001, 45.401, d=0.002)).json()["ground"]
    assert four == {"status": "measured", "velocity_mm_yr": -1.5, "n_cells": 4, "release": "2020-2025"}

    # The unknown rule: no EGMS cell under the plot is "unknown" with no velocity, never "0 mm/yr".
    none = client.post("/evidence", json=RIGHT).json()["ground"]
    assert none == {"status": "unknown", "velocity_mm_yr": None, "n_cells": 0, "release": "2020-2025"}

    # The centre rule: a small plot inside the -3.2 cell that doesn't contain its centre gets no cell.
    # (Flood and terrain do count this pixel: they take every pixel a plot touches.)
    corner = client.post("/evidence", json=square(28.0011, 45.4011, d=0.0003)).json()
    assert corner["ground"] == none and corner["plot"]["n_pixels"] == 1

    monkeypatch.setattr(main, "GROUND_PATH", layers / "missing.tif")
    assert client.post("/evidence", json=LEFT).status_code == 503


def test_ground_share(layers, monkeypatch):
    """Ground needs GROUND_MIN_SHARE of the cells whose centre is inside the plot to have data, like terrain and flood."""
    def rectangle(west, south, east, north):
        return {"type": "Polygon", "coordinates": [[[west, south], [east, south], [east, north], [west, north], [west, south]]]}

    # Row 8, cols 2-4: three cells fit and only the first has data (1.4). 1 of 3 is under the share: unknown, yet
    # n_cells says how much data sits behind it, as flood's n_passes does.
    one_of_three = rectangle(28.0021, 45.4011, 28.0049, 45.4019)
    under = client.post("/evidence", json=one_of_three).json()["ground"]
    assert under == {"status": "unknown", "velocity_mm_yr": None, "n_cells": 1, "release": "2020-2025"}

    # Rows 8-9, cols 1-2: four cells fit and two have data (-3.2 and 1.4). 2 of 4 is exactly the share: measured.
    two_of_four = rectangle(28.0011, 45.4001, 28.0029, 45.4019)
    at = client.post("/evidence", json=two_of_four).json()["ground"]
    assert at == {"status": "measured", "velocity_mm_yr": -0.9, "n_cells": 2, "release": "2020-2025"}

    # The constant decides, in both directions.
    monkeypatch.setattr(main, "GROUND_MIN_SHARE", 0.6)
    assert client.post("/evidence", json=two_of_four).json()["ground"]["status"] == "unknown"
    monkeypatch.setattr(main, "GROUND_MIN_SHARE", 0.3)
    assert client.post("/evidence", json=one_of_three).json()["ground"] == {
        "status": "measured", "velocity_mm_yr": 1.4, "n_cells": 1, "release": "2020-2025"}


def test_plot(layers):
    def expected_ha(lat, d):
        """A d x d degree square's area from the length of a degree on the WGS84 ellipsoid at its mid latitude."""
        f = math.radians(lat + d / 2)
        m_per_deg_lat = 111132.92 - 559.82 * math.cos(2 * f) + 1.175 * math.cos(4 * f)
        m_per_deg_lon = 111412.84 * math.cos(f) - 93.5 * math.cos(3 * f)
        return m_per_deg_lat * d * m_per_deg_lon * d / 10_000

    big = client.post("/evidence", json=square(28.0002, 45.4002, d=0.0045)).json()["plot"]  # 5x5 px of the flood grid
    assert big["n_pixels"] == 25 and big["area_ha"] == pytest.approx(expected_ha(45.4002, 0.0045), abs=0.01)
    small = client.post("/evidence", json=square(28.0032, 45.4012, d=0.0026)).json()["plot"]  # 3x3 px
    assert small["n_pixels"] == 9 and small["area_ha"] == pytest.approx(expected_ha(45.4012, 0.0026), abs=0.01)

    # A hole is not part of the plot: the area drops by the hole's area.
    ring = square(28.0002, 45.4002, d=0.0045)["coordinates"][0]
    hole = square(28.002, 45.402, d=0.001)["coordinates"][0]
    holed = client.post("/evidence", json={"type": "Polygon", "coordinates": [ring, hole]}).json()["plot"]
    assert holed["area_ha"] == pytest.approx(big["area_ha"] - expected_ha(45.402, 0.001), abs=0.01)


def nearest(plot=LEFT):
    return {n["kind"]: n for n in client.post("/evidence", json=plot).json()["location"]["nearest"]}


def test_location_distances(layers):
    loc = client.post("/evidence", json=LEFT).json()["location"]
    assert [n["kind"] for n in loc["nearest"]] == ["town", "settlement", "main_road", "railway", "station", "power_line", "food"]
    assert (loc["search_km"], loc["osm_date"]) == (50.0, "2026-12-01")
    near = nearest()
    assert near["town"]["name"] == "Galati" and near["town"]["distance_km"] == pytest.approx(2.0, abs=0.15)
    assert near["settlement"]["distance_km"] == pytest.approx(1.0, abs=0.15)
    assert near["railway"] == {"kind": "railway", "name": None, "distance_km": pytest.approx(8.0, abs=0.15)}  # no name
    assert near["food"]["distance_km"] == pytest.approx(4.0, abs=0.15)
    # The road runs through the plot: 0.0, not the distance to its nearest vertex (1 km away).
    assert near["main_road"] == {"kind": "main_road", "name": "DN25", "distance_km": 0.0}
    # Nothing within 50 km (the only power line is 60 km away) and no feature of that kind at all: None, not 0.
    assert near["power_line"] == {"kind": "power_line", "name": None, "distance_km": None}
    assert near["station"] == {"kind": "station", "name": None, "distance_km": None}


def test_location_layer_problems_are_503(layers, monkeypatch):
    monkeypatch.setattr(main, "LOCATION_PATH", layers / "missing.json")
    r = client.post("/evidence", json=LEFT)
    assert r.status_code == 503 and "missing.json" in r.text and "pipeline/location.py" in r.text
    # A buffer under SEARCH_KM, or another CRS, would turn the AOI edge into "none mapped": a server problem.
    monkeypatch.setattr(main, "LOCATION_PATH", write_location(layers / "narrow.json", LOCATION, buffer_km=10))
    assert client.post("/evidence", json=LEFT).status_code == 503
    monkeypatch.setattr(main, "LOCATION_PATH", write_location(layers / "wgs84.json", LOCATION, crs="EPSG:4326"))
    assert client.post("/evidence", json=LEFT).status_code == 503
    # A truncated download or a file of another shape: 503 with the rebuild hint, never a 500.
    (layers / "cut.json").write_text('{"type": "FeatureCollection", "feat')
    (layers / "other.json").write_text('{"type": "FeatureCollection", "features": []}')
    # Built before the solar track: its power lines include foreign and 20 kV ones, which must not read as high-voltage.
    old = json.loads(write_location(layers / "old.json", LOCATION).read_text())
    del old["min_line_volts"]
    (layers / "old.json").write_text(json.dumps(old))
    for name in ("cut.json", "other.json", "old.json"):
        monkeypatch.setattr(main, "LOCATION_PATH", layers / name)
        r = client.post("/evidence", json=LEFT)
        assert r.status_code == 503 and "pipeline/location.py" in r.text


def test_a_road_through_the_plot_reads_as_touching():
    on = [main.Nearest(kind="settlement", name=None, distance_km=2.0),
          main.Nearest(kind="main_road", name="DN2", distance_km=0.0),
          main.Nearest(kind="town", name=None, distance_km=10.0)]
    assert "the nearest main road (DN2) touches or crosses the plot" in main.judge_industrial(on).reasons


def test_location_file_without_features_is_all_none(layers, monkeypatch):
    monkeypatch.setattr(main, "LOCATION_PATH", write_location(layers / "empty.json", [], osm_date=None))
    loc = client.post("/evidence", json=LEFT).json()["location"]
    assert loc["osm_date"] is None and all(n["distance_km"] is None for n in loc["nearest"])
    assert loc["residential"]["status"] == loc["industrial"]["status"] == loc["solar"]["status"] == "incomplete"


def near_list(**km):
    """All seven kinds; kinds not given have no distance."""
    return [main.Nearest(kind=k, name=None, distance_km=km.get(k)) for k in main.KINDS]


def test_judge_residential():
    ok = main.judge_residential(near_list(town=25.0, main_road=3.0, food=5.0))  # the limits themselves are fine
    assert ok.status == "not_flagged" and "the nearest town of 10,000+ is 25.0 km away, within 25 km" in ok.reasons
    named = near_list(town=27.3, main_road=1.0, food=1.0)
    named[0].name = "Galați"
    far = main.judge_residential(named)
    assert far.status == "flagged"
    assert far.reasons == ["the nearest town of 10,000+ (Galați) is 27.3 km away, over 25 km"]
    both = main.judge_residential(near_list(town=1.0, main_road=3.1, food=5.1))
    assert both.status == "flagged" and len(both.reasons) == 2
    gap = main.judge_residential(near_list(town=1.0, food=1.0))
    assert gap.status == "incomplete"
    assert gap.reasons == ["no main road mapped within 50 km (OpenStreetMap can be incomplete)"]
    # Incomplete beats flagged: a broken rule next to a missing distance is not an answer.
    assert main.judge_residential(near_list(town=40.0, food=1.0)).status == "incomplete"
    assert main.judge_residential([]).status == "incomplete"  # a kind missing from the list is missing data too


def test_judge_industrial():
    ok = main.judge_industrial(near_list(settlement=0.5, main_road=5.0, town=30.0))
    assert ok.status == "not_flagged" and len(ok.reasons) == 3
    close = near_list(settlement=0.4, main_road=1.0, town=10.0)
    assert main.judge_industrial(close).reasons == ["the nearest village or town centre is 0.4 km away, under 0.5 km"]
    far = main.judge_industrial(near_list(settlement=2.0, main_road=5.1, town=30.1))
    assert far.status == "flagged" and len(far.reasons) == 2
    gap = main.judge_industrial(near_list(settlement=2.0, main_road=1.0))
    assert gap.status == "incomplete" and gap.reasons == ["no town of 10,000+ mapped within 50 km (OpenStreetMap can be incomplete)"]
    assert main.judge_industrial(near_list(settlement=0.1, main_road=1.0)).status == "incomplete"


def test_judge_solar_location():
    ok = main.judge_solar_location(near_list(power_line=5.0, main_road=5.0))  # the limits themselves are fine
    assert ok.status == "not_flagged" and "high-voltage line" in ok.reasons[0]
    far = main.judge_solar_location(near_list(power_line=5.1, main_road=1.0))
    assert far.status == "flagged" and len(far.reasons) == 1 and "over 5 km" in far.reasons[0]
    assert main.judge_solar_location(near_list(main_road=1.0)).status == "incomplete"  # no line mapped is not "near"


def solar(plot=LEFT):
    return client.post("/evidence", json=plot).json()["solar"]


def test_solar_slope(layers, monkeypatch):
    s = solar()
    assert s["slope"] == {"status": "measured", "median_pct": 3.0, "steep_pct": 3.0, "facing": "S"}
    assert s["verdict"]["status"] == "not_flagged" and len(s["verdict"]["reasons"]) == 2  # slope and size, both fine
    # No data is unknown, never flat, and never "not flagged".
    none = solar(RIGHT)
    assert none["slope"] == {"status": "unknown", "median_pct": None, "steep_pct": None, "facing": None}
    assert none["verdict"]["status"] == "incomplete"
    assert solar(square(28.0042, 45.4012, d=0.0026))["slope"]["status"] == "unknown"  # data on 1 of 3 columns
    assert solar(square(28.0032, 45.4012, d=0.0026))["slope"]["status"] == "measured"  # on 2 of 3

    monkeypatch.setattr(main, "SLOPE_PATH", layers / "missing.tif")
    r = client.post("/evidence", json=LEFT)
    assert r.status_code == 503 and "pipeline/slope.py" in r.text


@pytest.mark.parametrize("east, north, facing", [(0, -3, "N"), (-3, -3, "NE"), (-3, 0, "E"), (-3, 3, "SE"), (0, 3, "S"),
                                                 (3, 3, "SW"), (3, 0, "W"), (3, -3, "NW"), (1, 1, None), (0, 0, None)])
def test_solar_facing_is_downhill(layers, east, north, facing):
    write_slope(layers / "slope.tif", np.full((10, 10), east), np.full((10, 10), north))
    assert solar()["slope"]["facing"] == facing


def test_solar_steep_part_and_mixed_directions(layers):
    # The 5x5 px plot: one row of five slopes 20 %, the rest is flat. The median hides it, the steepest tenth doesn't.
    north = np.zeros((10, 10))
    north[7] = 20
    write_slope(layers / "slope.tif", np.zeros((10, 10)), north)
    s = solar(square(28.0002, 45.4002, d=0.0045))
    assert (s["slope"]["median_pct"], s["slope"]["steep_pct"], s["verdict"]["status"]) == (0.0, 20.0, "flagged")
    assert len(s["verdict"]["reasons"]) == 1 and "20% or more, over 10%" in s["verdict"]["reasons"][0]
    # A ridge falls both ways: sloping, but it faces no one direction.
    north = np.full((10, 10), 5.0)
    north[[5, 6]] = -5
    north[7] = 0
    write_slope(layers / "slope.tif", np.zeros((10, 10)), north)
    ridge = solar(square(28.0002, 45.4002, d=0.0045))["slope"]
    assert (ridge["median_pct"], ridge["facing"]) == (5.0, None)


def test_judge_solar():
    def judged(steep, area, water=0.0):
        return main.judge_solar(main.Slope(status="measured", median_pct=1.0, steep_pct=steep, facing=None), area, water)
    assert judged(10.0, 50.0).verdict.status == "not_flagged"  # the limits themselves are fine
    assert judged(10.1, 50.0).verdict.status == judged(10.0, 50.01).verdict.status == "flagged"
    assert len(judged(10.1, 50.01).verdict.reasons) == 2
    assert judged(1.0, 8.0).capacity_mwp == (4.0, 8.0)
    # The elevation model is flat on water: a lake must not read as good land.
    assert judged(0.0, 8.0, 0.05).verdict.status == "not_flagged"
    lake = judged(0.0, 8.0, 0.6).verdict
    assert lake.status == "flagged" and lake.reasons == ["60.0% of the plot is a lake or river, over 5%"]
    # An unknown slope stays incomplete even when the size is already over.
    gone = main.Slope(status="unknown", median_pct=None, steep_pct=None, facing=None)
    assert main.judge_solar(gone, 60.0, 0.0).verdict.status == "incomplete"


def test_location_is_not_part_of_overall(layers):
    e = client.post("/evidence", json=LEFT).json()
    # Town 2 km, road 0, food 4 km, village 1 km: both tracks clear, while overall is flagged by flood and terrain.
    assert (e["location"]["residential"]["status"], e["location"]["industrial"]["status"]) == ("not_flagged",) * 2
    assert e["overall"]["status"] == "flagged" and "location" not in e["overall"] and "solar" not in e["overall"]


def test_overall(layers):
    left, right = (client.post("/evidence", json=p).json()["overall"] for p in (LEFT, RIGHT))
    assert (left["status"], left["flood"]["status"], left["terrain"]["status"]) == ("flagged",) * 3
    assert (right["status"], right["flood"]["status"], right["terrain"]["status"]) == ("incomplete",) * 3
    assert "score" not in left


def test_judge():
    flood = dict(observed_fraction=1.0, water_fraction=0.0, n_passes=212, flooded_fraction=0.0, cropland_share=[], algorithm_version="x",
                 period_start=date(2024, 1, 1), period_end=date(2024, 12, 31))
    dry = main.Flood(status="measured", flood_dates=[], **flood)
    wet = main.Flood(status="measured", flood_dates=[date(2024, 9, 14), date(2024, 9, 21)], **flood)
    unseen = main.Flood(status="unknown", flood_dates=[], **{**flood, "observed_fraction": 0.2, "flooded_fraction": None})
    low, high = main.Terrain(status="measured", hand_m=2.0), main.Terrain(status="measured", hand_m=13.7)
    nothing = main.Terrain(status="unknown", hand_m=None)

    both_clear = main.judge(dry, high)  # nothing seen, plot well above the drainage
    assert (both_clear.status, both_clear.flood.status, both_clear.terrain.status) == ("not_flagged",) * 3
    assert "14 September 2024 – 21 September 2024" in main.judge(wet, high).flood.reasons[0]
    assert main.judge(dry, main.Terrain(status="measured", hand_m=10.0)).terrain.status == "flagged"  # the limit itself
    assert main.judge(wet, high).status == "flagged" and main.judge(dry, low).status == "flagged"
    assert main.judge(dry, low).terrain.reasons == ["the plot lies only 2.0 m above the nearest drainage"]
    # A flagged layer next to an unknown one is incomplete, and the flagged layer still shows its flag.
    mixed = main.judge(wet, nothing)
    assert (mixed.status, mixed.flood.status, mixed.terrain.status) == ("incomplete", "flagged", "incomplete")
    assert main.judge(unseen, low).status == "incomplete"
    # Missing data never reads as low: an unknown layer next to a clear one is incomplete, not not_flagged.
    assert main.judge(unseen, high).status == main.judge(dry, nothing).status == "incomplete"
    # A hand-built unknown terrain with a stale height is still incomplete: status decides, not hand_m.
    assert main.judge(dry, main.Terrain(status="unknown", hand_m=13.7)).status == "incomplete"


def test_likelihood_flood():
    def flood(dates, crop=None, status="measured", start=2015, end=2025):  # 11 years on record by default
        return main.Flood(status=status, observed_fraction=1.0, water_fraction=0.0, flood_dates=dates, n_passes=212,
                          flooded_fraction=0.1, cropland_share=crop or [0.0] * len(dates), algorithm_version="x",
                          period_start=date(start, 1, 1), period_end=date(end, 12, 31))
    in_years = lambda n: [date(2015 + i, 5, 1) for i in range(n)]
    high_t, low_t, no_t = (main.Terrain(status="measured", hand_m=13.7), main.Terrain(status="measured", hand_m=10.0),
                           main.Terrain(status="unknown", hand_m=None))
    level = lambda f, t=high_t: main.likelihood_flood(f, t).level

    assert level(flood([])) == "low"
    assert level(flood(in_years(2))) == "medium" and level(flood(in_years(3))) == "high"  # 3 of 11 is over a quarter
    assert level(flood(in_years(2), start=2015, end=2022)) == "high"  # 2 of 8: exactly a quarter is high
    assert level(flood(in_years(2), start=2015, end=2023)) == "medium"  # 2 of 9
    assert level(flood([date(2020, 3, 1), date(2020, 3, 2), date(2020, 6, 1)])) == "medium"  # dates in one year count once
    unseen = main.Flood(**{**flood([]).model_dump(), "status": "unknown", "flooded_fraction": None, "observed_fraction": 0.2})
    assert level(unseen) == "unknown" and main.likelihood_flood(unseen, high_t).reasons == main.judge_flood(unseen).reasons
    assert main.likelihood_flood(flood(in_years(3)), high_t).reasons[0] == "water seen in 3 of the 11 years on record, 2015 – 2025"
    assert main.likelihood_flood(flood([]), high_t).reasons == [
        "no satellite pass saw water on 5% or more of the plot in the 11 years on record, 2015 – 2025"]
    # Low and low ground (the limit itself counts), or unknown ground: one more reason, the level stays low.
    assert "only 10.0 m above the nearest drainage" in main.likelihood_flood(flood([]), low_t).reasons[1]
    assert "unknown" in main.likelihood_flood(flood([]), no_t).reasons[1]
    assert main.likelihood_flood(flood([]), low_t).level == main.likelihood_flood(flood([]), no_t).level == "low"
    assert len(main.likelihood_flood(flood(in_years(3)), low_t).reasons) == 1  # only a low level gets them
    # Cropland: a year counts when all its dates have 0.5 or more; None is not cropland. Never changes the level.
    farm = main.likelihood_flood(flood(in_years(3), crop=[0.5, 1.0, None]), high_t)
    assert farm.level == "high" and "2 of those 3 years rest only on dates" in farm.reasons[1] and "false alarms" in farm.reasons[1]
    assert main.likelihood_flood(flood(in_years(1), crop=[1.0]), high_t).reasons[1].startswith("that year rests only on dates")
    assert len(main.likelihood_flood(flood(in_years(3), crop=[0.49, None, 0.0]), high_t).reasons) == 1
    mixed = flood([date(2020, 3, 1), date(2020, 6, 1)], crop=[1.0, 0.2])  # one date is not cropland: the year isn't farm-only
    assert len(main.likelihood_flood(mixed, high_t).reasons) == 1
    # overall is judged as before
    assert main.judge(flood(in_years(3)), high_t).status == "flagged"


def test_likelihood_ground():
    def level(v, status="measured"):
        return main.likelihood_ground(main.Ground(status=status, velocity_mm_yr=v, n_cells=4, release="2020-2025"))
    assert [level(v).level for v in (0.0, 2.0, -2.0, 2.1, -2.1, 5.0, -5.0, 5.1, -5.1)] == [
        "low", "low", "low", "medium", "medium", "medium", "medium", "high", "high"]
    assert level(-3.2).reasons == ["the ground is sinking at 3.2 mm a year, EGMS release 2020-2025, 4 squares of 100 m"]
    assert "rising at 5.1 mm a year" in level(5.1).reasons[0] and "no ground movement measured" in level(0.0).reasons[0]
    assert level(None, "unknown").level == level(7.0, "unknown").level == "unknown" and "unknown" in level(None, "unknown").reasons[0]


# --- Similar plots ------------------------------------------------------------------------------------------------

def candidate(id, lon, **changes):
    """A pre-scanned "1 ha" square (1.1 ha, larger than LEFT), 2 km north of LEFT, like the one /similar wants for it (cropland, no flood date,
    higher ground, ground measured), with changes. LEFT: 0.87 ha, flood measured (1 date, all flooded), HAND 2 m,
    ground -3.2 mm/yr, all cropland."""
    row = dict(id=id, ring=json.dumps(square(lon, 45.42, d=0.0012)["coordinates"][0]), observed_fraction=1.0, water_fraction=0.0,
               flood_status="measured", n_passes=3, n_flood_dates=0, flooded_fraction=0.0, terrain_status="measured",
               hand_m=3.0, ground_status="measured", velocity_mm_yr=-3.0, n_cells=4, land_cover=40, cropland_share=1.0)
    return {**row, **changes}


@pytest.fixture
def squares(layers, monkeypatch):
    rows = [
        candidate("best", 28.03),
        candidate("near-twin", 28.01),  # the same as "best", nearer: first
        candidate("higher", 28.05, hand_m=9.0),  # higher still, but further: height doesn't decide the order
        candidate("almost-flagged", 28.04, flooded_fraction=0.04),  # wet pixels under the date rule still qualify
        candidate("less-cropland", 28.02, cropland_share=0.5),  # the same main class: the share doesn't matter
        candidate("too-far", 28.2),  # qualifies, but ~16 km away: over SIMILAR_MAX_KM
        candidate("flood-unknown", 28.015, flood_status="unknown", observed_fraction=0.2, n_flood_dates="",
                  flooded_fraction=""),  # unknown flood is never "no flood date"
        candidate("ground-unknown", 28.06, ground_status="unknown", velocity_mm_yr="", n_cells=0),
        candidate("lower", 28.012, hand_m=1.0),
        candidate("flooded", 28.014, n_flood_dates=2, flooded_fraction=0.3),
        candidate("trees", 28.016, land_cover=10, cropland_share=0.0),
        {**candidate("itself", 0), "ring": json.dumps(square(28.0012, 45.4012, d=0.0005)["coordinates"][0])},
    ]
    folder = layers / "candidates"
    folder.mkdir()
    write_candidates(folder, 1, rows)  # LEFT (0.87 ha) gets the 1 ha squares
    monkeypatch.setattr(main, "CANDIDATES_DIR", folder)
    return folder


def write_candidates(folder, size, rows):
    with gzip.open(folder / f"{size}ha.csv.gz", "wt", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)


def ids(plot):
    r = client.post("/similar", json=plot)
    assert r.status_code == 200, r.text
    return [s["id"] for s in r.json()]


def test_similar(squares, monkeypatch):
    # Better evidence: flood measured with no date, higher ground, the same land cover; within 10 km, nearest first.
    assert ids(LEFT) == ["near-twin", "less-cropland", "best", "almost-flagged", "higher"]
    near = client.post("/similar", json=LEFT).json()[0]
    assert near["flood"] == {"status": "measured", "observed_fraction": 1.0, "water_fraction": 0.0, "n_passes": 3,
                             "n_flood_dates": 0, "flooded_fraction": 0.0}
    assert near["terrain"] == {"status": "measured", "hand_m": 3.0}
    assert near["ground"] == {"status": "measured", "velocity_mm_yr": -3.0, "n_cells": 4, "release": "2020-2025"}
    assert near["land_cover"] == {"main": "cropland", "cropland_share": 1.0}
    assert near["area_ha"] > 0 and 2.0 < near["distance"] < 2.5  # km, centre to centre
    # The square's polygon opens as a report like any drawn plot (here outside the test rasters, so 422).
    assert client.post("/evidence", json=near["polygon"]).status_code == 422

    monkeypatch.setattr(main, "SIMILAR_N", 1)
    assert ids(LEFT) == ["near-twin"]


def test_similar_steps_up_when_squares_are_smaller(squares):
    # The "1 ha" squares are drawn inside their pixels, so they can be a touch smaller than a plot just under 1 ha:
    # then the next size is used, so a square is always larger than the plot.
    write_candidates(squares, 1, [{**candidate("small", 28.01), "ring": json.dumps(square(28.01, 45.42, d=0.0008)["coordinates"][0])}])
    write_candidates(squares, 2, [candidate("two-ha", 28.02)])
    main.candidates.cache_clear()
    assert ids(LEFT) == ["two-ha"]
    main.candidates.cache_clear()


def test_similar_size():
    # The smallest pre-scanned size larger than the plot: whole hectares up to 20, then tens up to 100.
    assert [main.similar_size(a) for a in (0.6, 3, 3.2, 7.9, 20, 25, 99.5)] == [1, 4, 4, 8, 30, 30, 100]
    assert main.similar_size(100) is None  # larger plots get an empty list
    assert candidates.side_px(4, 10) == 20 and candidates.side_px(8, 10) == 29  # 8 ha: 290 m, 8.41 ha


def test_similar_unknown_matches_only_unknown(squares):
    # A small plot with no EGMS cell centre inside: ground unknown, so only the ground-unknown square matches.
    assert ids(square(28.0011, 45.4011, d=0.0003)) == ["ground-unknown"]
    # A plot no pass could see (and with no HAND or land cover data): nothing matches, never a measured square.
    assert ids(RIGHT) == []


def test_similar_without_candidates_is_503(layers, monkeypatch):
    monkeypatch.setattr(main, "CANDIDATES_DIR", layers / "missing")
    assert client.post("/similar", json=LEFT).status_code == 503


def test_similar_big_plot_is_validated_first(layers):
    # A plot of 100 ha or more has no pre-scanned size: it must still be checked (422 outside the area), never a quiet [].
    big_and_outside = square(46.5, 29.5, d=0.2)  # ~34,000 ha, far from the test layers
    assert client.post("/similar", json=big_and_outside).status_code == 422


def test_prescan_agrees_with_evidence(layers):
    """pipeline/candidates.py on the test layers: every square of every size says what /evidence says for it."""
    sizes = {1: 5, 2: 3}  # sides in pixels on the 0.001° test grid: 2x2 squares of 5 px, 3x3 of 3 px
    out = layers / "candidates"
    assert candidates.scan(out=out, sizes=sizes) == {1: 4, 2: 9}
    assert candidates.check(13, out, sizes) == 0
    with gzip.open(out / "1ha.csv.gz", "rt", newline="") as f:
        rows = {r["id"]: r for r in csv.DictReader(f)}
    # Top left: seen, wet on 14 Sept. Bottom left: the 21 Sept pixel is 1 of 25 (4 %), under the 5 % rule.
    assert (rows["1ha-0-0"]["n_flood_dates"], rows["1ha-1-0"]["n_flood_dates"]) == ("1", "1")
    assert rows["1ha-0-1"]["flood_status"] == "unknown" and rows["1ha-0-1"]["n_flood_dates"] == ""  # never 0
    # Bottom left holds the 4 EGMS cells with data, but 25 cells have their centre inside: 4 of 25 is under the share.
    assert (rows["1ha-1-0"]["ground_status"], rows["1ha-1-0"]["n_cells"], rows["1ha-0-0"]["n_cells"]) == ("unknown", "4", "0")
