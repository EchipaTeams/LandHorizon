"""The 29 test plots of milestone 3 (data/sample/plots.geojson) against the real layers.

Skipped unless data/processed/ holds hand.tif, ground.tif, worldcover.tif, slope.tif, location.json and a flood_gfm.tif that covers all of 2024
(pipeline/hand.py, pipeline/ground.py, pipeline/worldcover.py, pipeline/slope.py, pipeline/location.py, then pipeline/flood_gfm.py 2015-01-01 2025-05-01,
the 2015 – 13 Apr 2025 history; a 2024-only build works too).

  uv run pytest api/test_plots.py
  uv run python api/test_plots.py      # the results table, for the data test

Each plot's `expect` says what the answer should be:
  flood_sept_2024     measured, with a flood date inside 12-25 Sept 2024 (storm Boris)
  never_flooded       negative control: measured, no flood date in the whole history, flooded_fraction 0
  unknown             GFM can't see it, so "unknown", never "not flooded"
  spring_false_alarm  known problem: GFM flags tilled fields on 30 Apr / 1 May 2024 (docs/flood-validation.md).
                      Marked as an expected failure; it starts passing when the false alarm is fixed.
  measured_flood      measured, with at least one flood date (2015 - 2025 file). Includes floodplain-dry-1/2/3 and
                      flood-southeast-1, whose Jan-May 2020-2023 dates may be false alarms: open until the Sentinel-2
                      decision (docs/flood-validation.md, F6)
  permanent_water     lake or river (WorldCover class 80 that GFM never saw flooded): flood unknown, water_fraction >= 0.5
  probe               no expectation: there to look at (edge of the visible area, wetland, water's edge)
"""
import json
import math
from datetime import date
from pathlib import Path

import pytest
import rasterio
from fastapi.testclient import TestClient

import main

PLOTS = json.loads((Path(__file__).resolve().parents[1] / "data" / "sample" / "plots.geojson").read_text())["features"]
EVENT = (date(2024, 9, 12), date(2024, 9, 25))    # the Sept 2024 flood (EMSR758)
SPRING = (date(2024, 4, 20), date(2024, 5, 5))    # the spring no-flood window that GFM fails
client = TestClient(main.app)


def flood_tags():
    if not main.FLOOD_PATH.exists():
        return {}
    with rasterio.open(main.FLOOD_PATH) as src:
        return src.tags()


def layers_ready():
    tags = flood_tags()
    return (main.HAND_PATH.exists() and main.GROUND_PATH.exists() and main.WORLDCOVER_PATH.exists() and main.SLOPE_PATH.exists()
            and main.LOCATION_PATH.exists() and tags.get("period_start", "9") <= "2024-01-01" and tags.get("period_end", "0") >= "2025-01-01")


STARTS_BEFORE_2024 = flood_tags().get("period_start", "9") < "2024-01-01"  # the 2015 - 2025 file, not the 2024 one


pytestmark = pytest.mark.skipif(not layers_ready(), reason="needs hand.tif, ground.tif, worldcover.tif, slope.tif, location.json and a flood_gfm.tif covering 2024")


def evidence(plot):
    r = client.post("/evidence", json=plot["geometry"])
    assert r.status_code == 200, r.text
    return r.json()


def dates_in(flood, window):
    return [d for d in flood["flood_dates"] if window[0] <= date.fromisoformat(d) <= window[1]]


def by_name(expect=None):
    return [pytest.param(p, id=p["properties"]["name"]) for p in PLOTS
            if expect is None or p["properties"]["expect"] == expect]


@pytest.mark.parametrize("plot", by_name())
def test_unknown_rule(plot):
    """Whatever the plot: missing data comes out as unknown with no value, never as a low one."""
    e = evidence(plot)
    flood, terrain, ground = e["flood"], e["terrain"], e["ground"]
    if flood["observed_fraction"] < main.MIN_OBSERVED_FRACTION:
        assert (flood["status"], flood["flooded_fraction"], flood["flood_dates"]) == ("unknown", None, [])
    else:
        assert flood["status"] == "measured" and flood["flooded_fraction"] is not None and flood["n_passes"] > 0
    assert len(flood["cropland_share"]) == len(flood["flood_dates"])  # one share per flood date
    assert all(s is None or 0 <= s <= 1 for s in flood["cropland_share"])
    assert (terrain["status"] == "unknown") == (terrain["hand_m"] is None)
    assert (ground["status"] == "unknown") == (ground["velocity_mm_yr"] is None)
    assert ground["status"] == "unknown" or ground["n_cells"] > 0  # unknown may still have cells, below GROUND_MIN_SHARE
    assert (e["overall"]["status"] == "incomplete") == (flood["status"] == "unknown" or terrain["status"] == "unknown")


@pytest.mark.parametrize("plot", by_name())
def test_likelihood_is_unknown_exactly_when_the_layer_is(plot):
    e = evidence(plot)
    assert (e["likelihood"]["flood"]["level"] == "unknown") == (e["flood"]["status"] == "unknown")
    assert (e["likelihood"]["ground"]["level"] == "unknown") == (e["ground"]["status"] == "unknown")


@pytest.mark.parametrize("plot", by_name("flood_sept_2024"))
def test_sept_2024_flood_is_found(plot):
    flood = evidence(plot)["flood"]
    assert flood["status"] == "measured" and dates_in(flood, EVENT)


@pytest.mark.skipif(not STARTS_BEFORE_2024, reason="2024-only flood file: dates may all be outside the sample")
@pytest.mark.parametrize("plot", by_name("measured_flood"))
def test_measured_flood_has_dates(plot):
    flood = evidence(plot)["flood"]
    assert flood["status"] == "measured" and flood["flood_dates"]


@pytest.mark.parametrize("plot", by_name("permanent_water"))
def test_permanent_water_is_unknown(plot):
    flood = evidence(plot)["flood"]
    assert flood["status"] == "unknown" and flood["flood_dates"] == [] and flood["water_fraction"] >= 0.5


@pytest.mark.parametrize("plot", by_name("never_flooded"))
def test_never_flooded_control(plot):
    flood = evidence(plot)["flood"]
    assert flood["status"] == "measured" and flood["flood_dates"] == [] and flood["flooded_fraction"] == 0
    if plot["properties"]["name"] == "never-flooded-1":
        assert evidence(plot)["likelihood"]["flood"]["level"] == "low"


@pytest.mark.parametrize("plot", by_name("unknown"))
def test_unseen_plot_is_unknown(plot):
    assert evidence(plot)["flood"]["status"] == "unknown"


@pytest.mark.parametrize("plot", by_name())
def test_flood_map_matches_the_report(plot):
    """The map steps through exactly the report's flood dates, oldest first, with the same cropland shares."""
    flood, m = evidence(plot)["flood"], client.post("/flood-map", json=plot["geometry"]).json()
    props = [f["properties"] for f in m["floods"]["features"]]
    assert m["status"] == flood["status"]
    assert [p["date"] for p in props] == flood["flood_dates"] and [p["index"] for p in props] == list(range(len(props)))
    assert [p["cropland_share"] for p in props] == flood["cropland_share"]
    assert flood["status"] == "measured" or m["not_seen"] or m["permanent_water"]  # unknown is drawn, never blank


@pytest.mark.xfail(strict=True, reason="known GFM false alarm on tilled fields, 30 Apr / 1 May 2024")
@pytest.mark.parametrize("plot", by_name("spring_false_alarm"))
def test_no_flood_date_in_the_spring_no_flood_window(plot):
    assert not dates_in(evidence(plot)["flood"], SPRING)


def square_ha(lat, lon, ha):
    """A square of ha hectares centred on lat, lon."""
    side = math.sqrt(ha * 10_000)
    dlat, dlon = side / 111_320, side / (111_320 * math.cos(math.radians(lat)))
    return {"geometry": {"type": "Polygon", "coordinates": [[[lon + a * dlon / 2, lat + b * dlat / 2]
                                                              for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1), (-1, -1))]]}}


def test_farmland_next_to_water_is_measured():
    """flood-bank-galati-1 (Danube bank farmland): no permanent water inside, and its 10-year answer pinned."""
    field = evidence(next(p for p in PLOTS if p["properties"]["name"] == "flood-bank-galati-1"))["flood"]
    assert field["status"] == "measured" and field["flood_dates"] and field["water_fraction"] == 0.0
    if STARTS_BEFORE_2024:  # the 2015 - 2025 file; a 2024-only build has fewer dates
        assert len(field["flood_dates"]) == 3 and field["flooded_fraction"] == pytest.approx(0.41, abs=0.03)


@pytest.mark.skipif(not STARTS_BEFORE_2024, reason="2024-only flood file: the pond's flood date is in 2023")
def test_water_seen_flooded_keeps_its_flag():
    pond = evidence(square_ha(45.37497, 27.67108, ha=2.25))["flood"]  # class 80 pixels GFM saw flooded
    assert pond["flood_dates"] == ["2023-05-07"]


SITE_PLOTS = json.loads((Path(__file__).resolve().parents[1] / "web" / "public" / "sample-plots.geojson").read_text("utf-8"))["features"]


@pytest.mark.skipif(not STARTS_BEFORE_2024, reason="2024-only flood file: their flood dates are mostly before 2024")
@pytest.mark.parametrize("plot", [pytest.param(p, id=p["properties"]["name"]) for p in SITE_PLOTS
                                  if p["properties"]["expect"] == "flood_and_ground"])
def test_site_examples_show_both_water_and_moving_ground(plot):
    """The website's examples that promise both (not among the 29 plots above)."""
    levels = evidence(plot)["likelihood"]
    assert levels["flood"]["level"] in ("medium", "high") and levels["ground"]["level"] in ("medium", "high")


def table():
    """One line per plot: what the API answers. Run this file as a script to print it."""
    print(f"{'plot':20s} {'ha':>5s}  {'expect':18s} {'flood':8s} {'seen':>5s} {'passes':>6s} {'flooded':>7s} "
          f"{'HAND m':>6s} {'cells':>5s} {'mm/yr':>5s} {'overall':11s} flood dates (cropland share)")
    for p in PLOTS:
        props, e = p["properties"], evidence(p)
        f, t, g = e["flood"], e["terrain"], e["ground"]
        flooded = "-" if f["flooded_fraction"] is None else f"{f['flooded_fraction']:.0%}"
        hand = "-" if t["hand_m"] is None else f"{t['hand_m']:.1f}"
        motion = "-" if g["velocity_mm_yr"] is None else f"{g['velocity_mm_yr']:.1f}"
        print(f"{props['name']:20s} {props['area_ha']:5.1f}  {props['expect']:18s} {f['status']:8s} "
              f"{f['observed_fraction']:5.0%} {f['n_passes']:6d} {flooded:>7s} {hand:>6s} {g['n_cells']:5d} "
              f"{motion:>5s} {e['overall']['status']:11s} "
              + ", ".join(f"{d} ({'-' if s is None else f'{s:.0%}'})"
                          for d, s in zip(f["flood_dates"], f["cropland_share"])))


if __name__ == "__main__":
    table() if layers_ready() else print("needs hand.tif, ground.tif, worldcover.tif, slope.tif, location.json and a flood_gfm.tif covering 2024; see the docstring")
