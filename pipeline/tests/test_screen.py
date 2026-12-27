"""The protected-area screen, on made-up areas: what each kind of area means, inside, near the edge, holes and military land."""

import pytest
from shapely import Polygon

from cosmos_pipeline.geo import Flat, from_flat
from cosmos_pipeline.screen import FOREST, RESTRICTED, Area, Screen, kind_of, words

CENTRE = (12.5, 77.5)
FLAT = Flat(*CENTRE)


def square(west_km: float, south_km: float, side_km: float, hole: tuple[float, float, float] | None = None) -> Polygon:
    """A square in kilometres east and north of CENTRE, optionally with a square hole, as (lon, lat)."""
    ring = lambda w, s, d: [(w, s), (w + d, s), (w + d, s + d), (w, s + d)]
    return from_flat(FLAT, Polygon(ring(west_km, south_km, side_km), [ring(*hole)] if hole else []))


def at(east_km: float, north_km: float) -> tuple[float, float]:
    return FLAT.latlon(east_km, north_km)


@pytest.mark.parametrize("tags, expected", [
    ({"boundary": "protected_area", "leisure": "nature_reserve", "protect_class": "4", "name": "Cauvery WLS"}, ("wildlife sanctuary", True)),
    ({"boundary": "national_park", "name": "Bannerghatta National Park"}, ("national park", True)),
    ({"boundary": "protected_area", "protect_class": "2", "name": "Somewhere"}, ("national park", True)),
    ({"boundary": "protected_area", "protect_class": "4", "protection_title": "Tiger Reserve", "name": "BRT"}, ("tiger reserve", True)),
    ({"boundary": "protected_area", "protect_class": "5", "protection_title": "Conservation Reserve", "name": "Hesaraghatta"}, ("conservation reserve", True)),
    ({"boundary": "protected_area", "protect_class": "6", "protection_title": "Community Reserve"}, ("community reserve", True)),
    ({"boundary": "protected_area", "protect_class": "4", "protection_title": "Bird Sanctuary", "name": "Ranganathittu"}, ("bird sanctuary", True)),
    ({"boundary": "protected_area", "protect_class": "98", "protection_title": "Reserve Forest", "name": "Puttur"}, (FOREST, True)),
    ({"landuse": "forest", "name": "Chilandi State Forest"}, (FOREST, True)),
    ({"natural": "wood", "name": "Mangalam Reserved Forest"}, (FOREST, True)),
    ({"landuse": "forest", "name": "Kollegal R.F."}, (FOREST, True)),
    ({"boundary": "protected_area"}, ("protected area of unknown kind", True)),
    ({"leisure": "nature_reserve", "name": "Tamarind Valley"}, ("protected area of unknown kind", True)),
    ({"landuse": "military", "name": "Air Force Station"}, ("military land", True)),
    ({"military": "danger_area"}, ("military land", True)),
    # Noted, not restricting
    ({"boundary": "protected_area", "protect_class": "6", "protection_title": "Eco-Sensitive Zone", "name": "Bannerghatta ESZ"}, ("eco-sensitive zone", False)),
    ({"boundary": "protected_area", "leisure": "nature_reserve", "protection_title": "Eco Sensitive Zone"}, ("eco-sensitive zone", False)),
    ({"boundary": "protected_area", "protect_class": "21", "protection_title": "Biodiversity Heritage Site"}, ("biodiversity heritage site", False)),
    ({"leisure": "nature_reserve", "protection_title": "Tiger Corridor"}, ("wildlife corridor", False)),
    ({"boundary": "protected_area", "protect_class": "21", "landuse": "religious"}, ("land protected for water, soil or worship", False)),
    # Not screened: a relation's member ways come out with their own tags, and most forest is just forest
    ({"place": "islet"}, None),
    ({"natural": "bare_rock"}, None),
    ({"landuse": "forest", "name": "Eucalyptus plantation"}, None),
    ({"landuse": "forest"}, None),
])
def test_each_area_is_judged_by_its_own_tags(tags, expected):
    assert kind_of(tags) == expected


SANCTUARY = Area("relation/1", "Made-up Sanctuary", "wildlife sanctuary", True, square(0, 0, 10, hole=(4, 4, 2)))
ZONE = Area("relation/2", "Made-up Zone", "eco-sensitive zone", False, square(-5, -5, 20))
CAMP = Area("way/3", "Made-up Camp", "military land", True, square(30, 0, 2))
SCREEN = Screen([SANCTUARY, ZONE, CAMP], near_km=1.0)


def test_a_place_inside_a_sanctuary_is_flagged_restricted_unless_an_official_stay():
    flags = SCREEN.flags(*at(2, 2))
    sanctuary = next(f for f in flags if f["osm"] == "relation/1")
    assert sanctuary["inside"] and sanctuary["restricts"]
    assert sanctuary["edgeKm"] == pytest.approx(2, abs=0.02)
    assert words(sanctuary).endswith(f"which the map marks as a wildlife sanctuary: {RESTRICTED}.")


def test_areas_that_only_have_rules_are_noted_but_never_called_restricted():
    zone = next(f for f in SCREEN.flags(*at(2, 2)) if f["osm"] == "relation/2")
    assert zone["inside"] and not zone["restricts"]
    assert RESTRICTED not in words(zone) and "an eco-sensitive zone" in words(zone)
    assert SCREEN.flags(*at(15.5, 2)) == []  # just outside the zone: nothing, as its edge restricts nothing


def test_insides_come_first_then_edges_nearest_first():
    flags = SCREEN.flags(*at(2, 2))
    assert [f["osm"] for f in flags] == ["relation/1", "relation/2"]  # 2 km inside the sanctuary, 7 km inside the zone


def test_a_place_near_the_edge_is_flagged_with_its_distance():
    flags = SCREEN.flags(*at(10.6, 5))  # 0.6 km east of the sanctuary, inside the zone
    edge = next(f for f in flags if f["osm"] == "relation/1")
    assert not edge["inside"] and edge["edgeKm"] == pytest.approx(0.6, abs=0.01)
    assert "Map boundaries are approximate" in words(edge)


def test_a_place_beyond_the_near_distance_is_not_flagged():
    assert [f["osm"] for f in SCREEN.flags(*at(11.5, 5))] == ["relation/2"]


def test_a_hole_in_an_area_is_outside_it():
    flags = SCREEN.flags(*at(5, 5))  # the middle of the hole, 1 km from its edge
    hole = next(f for f in flags if f["osm"] == "relation/1")
    assert not hole["inside"] and hole["edgeKm"] == pytest.approx(1, abs=0.01)


def test_military_land_is_flagged_inside_and_near():
    inside = SCREEN.flags(*at(31, 1))
    assert inside[0]["kind"] == "military land" and inside[0]["inside"]
    assert "military land" in words(inside[0]) and "permission" in words(inside[0])
    near = SCREEN.flags(*at(32.5, 1))
    assert near[0]["edgeKm"] == pytest.approx(0.5, abs=0.01)


def test_nothing_nearby_means_no_flags():
    assert SCREEN.flags(*at(-40, -40)) == []
