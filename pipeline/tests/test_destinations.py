"""Phase 9: published destinations in the region's data, trips to them, and the Globe at Night observations."""

import json

import pytest
from shapely import Polygon

from cosmos_pipeline import skycheck, trips
from cosmos_pipeline.closures import decode
from cosmos_pipeline.geo import Flat, to_flat
from cosmos_pipeline.settings import PUBLISHED, Mode, load, published

REGION = load("bengaluru")
CAR, TWO_WHEELER = REGION.modes["car"], REGION.modes["two-wheeler"]


def test_published_list_is_read_by_region(tmp_path):
    path = tmp_path / "published.json"
    path.write_text(json.dumps({"places": {
        "dark-hill-camp": {"region": "bengaluru", "name": "A", "lat": 12.5, "lon": 77.25},
        "elsewhere": {"region": "hyderabad", "name": "B", "lat": 17.1, "lon": 78.2},
    }}))
    assert published("bengaluru", path) == {"dark-hill-camp": (12.5, 77.25)}
    assert published("mysuru", path) == {}


@pytest.mark.parametrize("place", [
    {"region": "bengaluru", "name": "A", "lat": "12.5", "lon": 77.25},
    {"region": "bengaluru", "name": "A", "lat": 95, "lon": 77.25},
    {"region": "bengaluru", "name": "A", "lat": True, "lon": 77.25},
])
def test_published_list_refuses_a_bad_position(tmp_path, place):
    path = tmp_path / "published.json"
    path.write_text(json.dumps({"places": {"camp": place}}))
    with pytest.raises(ValueError):
        published("bengaluru", path)


def test_published_list_refuses_a_bad_id(tmp_path):
    path = tmp_path / "published.json"
    path.write_text(json.dumps({"places": {"Camp One": {"region": "bengaluru", "name": "A", "lat": 12.5, "lon": 77.2}}}))
    with pytest.raises(ValueError):
        published("bengaluru", path)


def test_region_data_holds_published_destinations_only():
    ours = set(published(REGION.id, PUBLISHED))
    for name in ("darkness.json", "horizon.json"):
        assert set(json.loads((REGION.content / name).read_text())["destinations"]) <= ours, name
    for path in (REGION.content / "travel").glob("*.json"):
        for to in json.loads(path.read_text())["destinations"].values():
            assert set(to) <= ours, path.name


def trip(**change) -> dict:
    return {"minutes": 90.0, "km": 80.0, "ways": {1: 10.0, 2: 0.05, 3: 4.0}, "trackKm": 0.0, "unpavedKm": 0.0, "shape": [], **change}


def test_warnings_in_plain_words():
    assert trips.warnings(0.0, 0.0, 0.0, set()) == []
    assert trips.warnings(0.4, 0.3, 0.05, {"private"}) == []
    assert trips.warnings(2.04, 12.3, 1.2, {"private", "permit"}) == [
        "2.0 km on a track, so the time for it is only a guess",
        "12 km on an unpaved road",
        "1.2 km on a road the map marks permit only or private",
    ]


def test_warnings_skip_the_start_of_the_trip():
    # A gated layout's private road where the trip begins, then highway, then a private, unpaved track at the end.
    edges = [(10, 1.5, False, False), (11, 1.0, False, True), (12, 80.0, False, False), (13, 2.0, True, True)]
    rules = {10: "access=private", 13: "motor_vehicle=private"}
    assert trips.after_start(trip(edges=edges), rules) == (2.0, 2.0, 2.0, {"private"})
    # a stretch that crosses the 3 km mark counts only beyond it
    assert trips.after_start(trip(edges=[(14, 4.0, True, False)]), {}) == (1.0, 0.0, 0.0, set())


ROADS = [
    {"road": "NICE Road", "highway": "motorway", "rules": {"motorcycle:conditional": "no @ (22:00-05:00)"}, "ways": [1]},
    {"road": "Ghat road", "highway": "secondary", "rules": {"motor_vehicle:conditional": "no @ (21:00-06:00)"}, "ways": [3]},
    {"road": "Lane", "highway": "residential", "rules": {"access:conditional": "no @ (20:00-06:00)"}, "ways": [2]},
]


def test_closures_apply_to_the_vehicles_they_name():
    assert trips.closures_met(trip(), ROADS, CAR) == [{"road": "Ghat road", "from": "21:00", "until": "06:00"}]
    assert trips.closures_met(trip(), ROADS, TWO_WHEELER) == [
        {"road": "NICE Road", "from": "22:00", "until": "05:00"},
        {"road": "Ghat road", "from": "21:00", "until": "06:00"},
    ]
    assert trips.closures_met(trip(), ROADS, Mode("motor_scooter", 80))[0]["road"] == "NICE Road"
    # 50 m on the lane is too little to count as using it
    assert all(c["road"] != "Lane" for c in trips.closures_met(trip(), ROADS, CAR))


def test_long_paths_are_read_back_in_pieces():
    from cosmos_pipeline.closures import pieces

    line = [(12.0 + i * 0.1, 77.0) for i in range(41)]  # about 445 km, in steps of 11 km
    cut = pieces(line)
    assert [len(p) for p in cut] == [18, 18, 7]
    assert all(a[-1] == b[0] for a, b in zip(cut, cut[1:]))
    assert pieces(line[:3]) == [line[:3]]


def test_unnamed_roads_are_described_and_slip_roads_join_their_road():
    ramp = {"road": "motorway_link", "highway": "motorway_link", "rules": {"motorcycle:conditional": "no @ (22:00-05:00)"}, "ways": [4]}
    met = trips.closures_met(trip(ways={1: 10.0, 4: 0.6}), [ROADS[0], ramp], TWO_WHEELER)
    assert met == [{"road": "NICE Road", "from": "22:00", "until": "05:00"}]
    alone = trips.closures_met(trip(ways={4: 0.6}), [ROADS[0], ramp], TWO_WHEELER)
    assert alone == [{"road": "an expressway slip road", "from": "22:00", "until": "05:00"}]
    other = {"road": "track", "highway": "track", "rules": {"access:conditional": "no @ (19:00-06:00)"}, "ways": [5]}
    assert trips.closures_met(trip(ways={5: 1.0}), [other], CAR) == [{"road": "a road", "from": "19:00", "until": "06:00"}]


def test_route_is_simplified_and_encoded_latitude_first():
    straight = [(12.0 + i * 0.001, 77.0) for i in range(101)]  # 100 points along a meridian
    bent = straight + [(12.1, 77.05)]
    encoded = trips.drawn(bent)
    points = decode(encoded, precision=trips.ROUTE_PRECISION)
    assert points == [(12.0, 77.0), (12.1, 77.0), (12.1, 77.05)]


def test_city_kilometres_are_the_part_inside_the_built_up_area():
    flat = Flat(12.97, 77.59)
    square = to_flat(flat, Polygon([(77.5, 12.9), (77.7, 12.9), (77.7, 13.1), (77.5, 13.1)]))
    across = [(13.0, 77.4), (13.0, 77.8)]  # 0.4 degrees of longitude, half of it inside
    km = trips.city_km(across, square, flat)
    assert km == pytest.approx(0.2 * 111.32 * 0.9744, rel=0.01)


def test_trips_go_into_each_group_and_nothing_else_changes(tmp_path):
    for group, members in (("n0e0", ["a", "b"]), ("s1w1", ["c"])):
        (tmp_path / f"{group}.json").write_text(json.dumps({"group": group, "reach": {m: {} for m in members}, "destinations": {}}))

    class Ledger:
        def __init__(self):
            self.outputs = []

        def output(self, path):
            self.outputs.append(path.name)

    ledger = Ledger()
    trips.write_trips(tmp_path, {"a": {"camp": {"car": {"minutes": 60}}}, "c": {}}, ledger)
    first = json.loads((tmp_path / "n0e0.json").read_text())
    assert first["destinations"] == {"a": {"camp": {"car": {"minutes": 60}}}}
    assert first["reach"] == {"a": {}, "b": {}}
    assert json.loads((tmp_path / "s1w1.json").read_text())["destinations"] == {}
    assert ledger.outputs == ["n0e0.json", "s1w1.json"]


BOX = {"west": 75.4, "south": 10.8, "east": 80.2, "north": 15.4}


def row(**change) -> dict:
    base = {"ID": "1", "ObsType": "GAN", "Latitude": "13.0812", "Longitude": "77.5521", "Elevation(m)": "900", "LocalDate": "2024-03-10",
            "LocalTime": "22:00", "UTDate": "2024-03-11", "UTTime": "03:30", "LimitingMag": "4", "SQMReading": "0", "SQMSerial": "",
            "CloudCover": "clear", "Constellation": "Orion", "SkyComment": "my house", "LocationComment": "terrace", "Country": "India"}
    return {**base, **change}


def test_an_observation_keeps_readings_and_works_out_ut_from_india_time():
    kept = skycheck.observation(row(), BOX)
    # The file's own UT, 03:30 the next day, is 5 h 30 min the wrong way.
    assert kept == {"lat": 13.0812, "lon": 77.5521, "ut": "2024-03-10T16:30Z", "chart": 4, "meter": None, "fileUtAgrees": False}
    assert "terrace" not in json.dumps(kept)
    assert skycheck.observation(row(UTDate="2024-03-10", UTTime="16:30", SQMReading="20.95"), BOX)["meter"] == 20.95
    assert skycheck.observation(row(UTDate="2024-03-10", UTTime="16:30"), BOX)["fileUtAgrees"] is True


@pytest.mark.parametrize("change", [
    {"Latitude": "17.4"},                              # outside the map area
    {"Latitude": "14.0", "Longitude": "77.5"},         # a guess to the nearest half degree
    {"CloudCover": "1/4 of sky"},
    {"LocalTime": "evening"},
    {"LimitingMag": "-9999", "SQMReading": "0"},       # no reading at all
    {"LimitingMag": "8", "SQMReading": "100"},         # neither is possible
])
def test_observations_left_out(change):
    assert skycheck.observation(row(**change), BOX) is None


def test_repeats_count_once():
    one = skycheck.observation(row(), BOX)
    assert len(skycheck.unique([dict(one), dict(one), {**one, "chart": 5}])) == 2
