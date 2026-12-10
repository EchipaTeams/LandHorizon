import json

import pytest

import flood_common
import location


def node(id, lat, lon, **tags):
    return {"type": "node", "id": id, "lat": lat, "lon": lon, "tags": tags}


def way(id, points, **tags):
    return {"type": "way", "id": id, "geometry": [{"lat": a, "lon": b} for a, b in points], "tags": tags}


RAW = {
    "osm3s": {"timestamp_osm_base": "2026-12-04T10:00:00Z"},
    "elements": [
        node(1, 45.43, 28.05, place="town", name="Bigtown", population="45000"),
        node(2, 45.50, 27.90, place="village", name="Smallville"),
        node(3, 45.60, 27.80, place="city", name="Nopop City"),
        way(4, [(45.40, 27.9), (45.45, 28.0)], highway="primary", name="DN2"),
        way(5, [(45.40, 27.9), (45.50, 27.95)], railway="rail"),
        node(6, 45.44, 28.02, railway="station", name="Gara"),
        way(7, [(45.30, 27.9), (45.31, 28.0)], power="line"),
        node(8, 45.45, 28.06, shop="supermarket", name="Shop"),
        way(9, [(45.46, 28.0), (45.48, 28.02)], amenity="marketplace"),
        way(10, [(45.46, 28.0)], highway="primary"),  # one point: skipped
        node(11, 45.55, 27.70, place="village", name="BigVillage", population="20000"),  # a village is never a town
        node(12, 45.65, 27.60, place="town", name="Edgetown", population="10000"),  # exactly TOWN_MIN_POP: a town
        node(13, 45.35, 28.40, place="town", name="Reni", population="19488"),  # across the Danube: settlement only
        # The query's second block: the cities and towns inside Romania, as bare ids
        {"type": "node", "id": 1}, {"type": "node", "id": 3}, {"type": "node", "id": 12},
        {"type": "way", "id": 7},  # and its third: the power lines inside Romania
    ],
}


@pytest.fixture
def feats():
    return location.build(RAW)["features"]


def of(feats, kind):
    return [f for f in feats if f["properties"]["kind"] == kind]


def test_every_kind_comes_out(feats):
    assert {f["properties"]["kind"] for f in feats} == {
        "town", "settlement", "main_road", "railway", "station", "power_line", "food"}
    assert len(of(feats, "main_road")) == 1  # the one-point way is skipped
    assert len(of(feats, "food")) == 2  # a node and a way


def test_town_threshold_and_settlements(feats):
    assert [f["properties"]["name"] for f in of(feats, "town")] == ["Bigtown", "Edgetown"]
    assert of(feats, "town")[0]["properties"]["population"] == 45000
    settlements = {f["properties"]["name"]: f["properties"]["population"] for f in of(feats, "settlement")}
    assert settlements == {"Bigtown": 45000, "Smallville": None, "Nopop City": None, "BigVillage": 20000,
                           "Edgetown": 10000, "Reni": 19488}  # a foreign town is still homes nearby
    # 2 towns, 6 settlements, road, rail, station, power line, 2 food: the bare-id elements add no feature
    assert len(feats) == 2 + 6 + 1 + 1 + 1 + 1 + 2


@pytest.mark.parametrize("tag, expected", [("12 345", 12345), ("12345", 12345), ("1.200", 1200), ("1,5", None),
                                           ("10500.5", None), ("²", None), ("about 5", None), ("", None)])
def test_population_is_a_count_or_none(tag, expected):
    raw = {"elements": [node(1, 45.4, 28.0, place="village", population=tag)]}
    assert location.build(raw)["features"][0]["properties"]["population"] == expected


def test_coordinates_are_metres_and_geometry_types(feats):
    x, y = of(feats, "town")[0]["geometry"]["coordinates"]
    assert 5e6 < x < 6.5e6 and 2e6 < y < 3.2e6  # EPSG:3035, not degrees
    road = of(feats, "main_road")[0]["geometry"]
    assert road["type"] == "LineString" and len(road["coordinates"]) == 2
    assert all(f["geometry"]["type"] == "Point" for f in of(feats, "food"))


def test_way_food_is_the_mean_of_its_vertices():
    raw = {"elements": [way(1, [(45.4, 28.0), (45.5, 28.0)], amenity="marketplace"),
                        node(2, 45.45, 28.0, shop="convenience")]}
    a, b = [f["geometry"]["coordinates"] for f in location.build(raw)["features"]]
    assert a == pytest.approx(b, abs=50)  # the midpoint, within projection curvature


def test_top_level_keys():
    out = location.build(RAW)
    assert (out["type"], out["osm_date"], out["buffer_km"], out["crs"]) == (
        "FeatureCollection", "2026-12-04", 50, "EPSG:3035")
    assert location.build({"elements": []})["osm_date"] is None  # no date in the answer: none, never today's


def test_bbox_reaches_50_km_past_every_edge():
    lon0, lat0, lon1, lat1 = location.bbox()
    a0, b0, a1, b1 = flood_common.AOI
    assert lat0 <= b0 - 0.45 and lat1 >= b1 + 0.45  # 50 km is ~0.45 deg of latitude
    assert lat0 <= 45.27  # reaches Brăila
    assert lon0 <= a0 - 0.65 and lon1 >= a1 + 0.65  # 50 km is ~0.64 deg of longitude here


def test_main_builds_without_downloading_when_raw_exists(tmp_path, monkeypatch):
    raw, out = tmp_path / "raw.json", tmp_path / "location.json"
    raw.write_text(json.dumps(RAW))
    monkeypatch.setattr(location, "RAW", raw)
    monkeypatch.setattr(location, "OUT", out)
    monkeypatch.setattr(location, "download", lambda: pytest.fail("downloaded"))
    monkeypatch.setattr("sys.argv", ["location.py"])
    location.main()
    assert len(json.loads(out.read_text())["features"]) == len(location.build(RAW)["features"])


def test_main_downloads_when_raw_is_missing_or_asked(tmp_path, monkeypatch):
    raw, out = tmp_path / "raw.json", tmp_path / "location.json"
    calls = []

    def fake_download():
        calls.append(1)
        raw.write_text(json.dumps(RAW))

    monkeypatch.setattr(location, "RAW", raw)
    monkeypatch.setattr(location, "OUT", out)
    monkeypatch.setattr(location, "download", fake_download)
    monkeypatch.setattr("sys.argv", ["location.py"])
    location.main()
    monkeypatch.setattr("sys.argv", ["location.py", "--download"])
    location.main()
    assert len(calls) == 2 and out.exists()


@pytest.mark.parametrize("answer", [{"remark": "runtime error: Query timed out", "elements": []}, {"elements": []}])
def test_a_failed_overpass_answer_is_never_saved(tmp_path, monkeypatch, answer):
    class Resp:  # what urlopen returns: Overpass sends HTTP 200 even when the query failed
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def read(self): return json.dumps(answer).encode()

    monkeypatch.setattr(location, "RAW", tmp_path / "raw.json")
    monkeypatch.setattr(location.urllib.request, "urlopen", lambda req, timeout: Resp())
    with pytest.raises(SystemExit):
        location.download()
    assert not location.RAW.exists()


def test_only_high_voltage_lines_inside_romania():
    points = [(45.30, 27.9), (45.31, 28.0)]
    lines = {1: "110000", 2: "20000", 3: "110000;20000", 4: None, 5: "110000", 6: "0"}
    elements = [way(i, points, power="line", name=str(i), **({"voltage": v} if v else {})) for i, v in lines.items()]
    inside = [{"type": "way", "id": i} for i in (1, 2, 3, 4, 6)]  # 5 is across the border
    names = [f["properties"]["name"] for f in location.build({"elements": elements + inside})["features"]]
    assert names == ["1", "3", "4", "6"]
    with pytest.raises(SystemExit):  # an old raw file: refused, never "no power line mapped"
        location.build({"elements": elements})


def test_the_romanian_name_comes_first():
    raw = {"elements": [node(1, 45.35, 28.4, place="town", name="Рені", **{"name:ro": "Reni"}, population="19488"),
                        node(2, 45.4, 28.0, place="village", name="Smârdan")]}
    assert [f["properties"]["name"] for f in location.build(raw)["features"]] == ["Reni", "Smârdan"]  # outside Romania: a settlement, not a town
