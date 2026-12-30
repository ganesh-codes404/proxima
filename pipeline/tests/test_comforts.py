"""Food, a bed and campability near suggested places (cosmos_pipeline/comforts.py)."""

import json

import pytest

from cosmos_pipeline import comforts
from cosmos_pipeline.states import CONTENT


def test_english_names_first_and_other_scripts_kept_apart():
    assert comforts.english_name({"name": "ಚಿಕ್ಕಿಕೊಂಡ", "name:en": "Chikkikonda"}) == ("Chikkikonda", "ಚಿಕ್ಕಿಕೊಂಡ")
    assert comforts.english_name({"name": "Hotel Kalavara"}) == ("Hotel Kalavara", None)
    assert comforts.english_name({"name": "ಹೋಟೆಲ್"}) == (None, "ಹೋಟೆಲ್")
    assert comforts.english_name({}) == (None, None)


@pytest.mark.parametrize(("tags", "kind"), [
    ({"amenity": "restaurant"}, ("food", "restaurant")),
    ({"amenity": "restaurant", "name": "Highway Dhaba"}, ("food", "dhaba")),
    ({"amenity": "cafe"}, ("food", "café")),
    ({"tourism": "guest_house", "guest_house": "homestay"}, ("sleep", "homestay")),
    ({"tourism": "guest_house", "name": "Coffee Estate Home Stay"}, ("sleep", "homestay")),
    ({"tourism": "guest_house"}, ("sleep", "guest house")),
    ({"tourism": "camp_site"}, ("sleep", "camp site")),
    ({"leisure": "resort"}, ("sleep", "resort")),
    ({"amenity": "toilets"}, ("facility", "toilets")),
    ({"amenity": "bank"}, None),
])
def test_kinds(tags, kind):
    assert comforts.kind_of(tags) == kind


def place(group, kind, name, lat, lon):
    return {"group": group, "kind": kind, "name": name, "localName": None, "lat": lat, "lon": lon, "osm": f"node/{abs(hash(name))}", "openingHours": None}


def test_nearest_first_within_reach_and_one_listing_per_place():
    nearby = comforts.Nearby([
        place("sleep", "resort", "Resort", 12.0, 77.01),
        place("sleep", "resort", "Resort Hall", 12.0, 77.0105),  # 50 m from the resort: the same place
        place("sleep", "hotel", "Hotel", 12.0, 77.05),
        place("sleep", "hotel", "Far Hotel", 12.0, 78.0),
    ])
    found = nearby.nearest("sleep", 12.0, 77.0, 40, 3)
    assert [f["name"] for f in found] == ["Resort", "Hotel"]
    assert found[0]["km"] == pytest.approx(1.1, abs=0.05)
    assert nearby.nearest("food", 12.0, 77.0, 40, 3) == []


def test_steep_ground_sinks_campability_whatever_else_is_good():
    nearby = comforts.Nearby([place("sleep", "camp site", "Camp", 12.0, 77.001), place("facility", "toilets", "Toilets", 12.0, 77.002)])
    spot = {"lat": 12.0, "lon": 77.0, "roadKm": 0.1}
    flat = comforts.campability(spot, 0.6, nearby, None)
    steep = comforts.campability(spot, 0.02, nearby, None)
    assert flat["score"] == 10.0
    assert steep["score"] < 1
    assert "steep" in steep["words"][0]


def test_restricted_land_nearby_lowers_it_and_says_so():
    nearby = comforts.Nearby([])
    near = comforts.campability({"lat": 12.0, "lon": 77.0, "roadKm": 0.1}, 0.6, nearby, 0.2)
    far = comforts.campability({"lat": 12.0, "lon": 77.0, "roadKm": 0.1}, 0.6, nearby, 5.0)
    assert near["score"] < far["score"]
    assert any("Restricted land" in w for w in near["words"])


made = pytest.mark.skipif(not (CONTENT / "comforts.json").exists(), reason="run: uv run python -m cosmos_pipeline.states comforts")


@made
def test_the_file_covers_every_spot_says_nobody_checked_and_never_records_a_phone_number():
    data = json.loads((CONTENT / "comforts.json").read_text())
    spots = json.loads((CONTENT / "spots.json").read_text())["spots"]
    assert all(f"{s['lat']},{s['lon']}" in data["places"] for s in spots)
    assert "Nobody has checked" in data["notChecked"] and "never permission" in data["notChecked"]
    for entry in data["places"].values():
        for listing in entry["food"] + entry["sleep"]:
            assert set(listing) <= {"kind", "name", "localName", "lat", "lon", "km", "osm", "openingHours"}
            assert listing.get("name") or listing.get("localName")
        if "camp" in entry:
            assert 0 <= entry["camp"]["score"] <= 10
