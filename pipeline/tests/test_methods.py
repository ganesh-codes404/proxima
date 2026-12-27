"""The pipeline's methods, on tiny made-up inputs. No map data or router needed."""

import pytest
from shapely import Point, box

from cosmos_pipeline import origins as places
from cosmos_pipeline.closures import decode, share_followed
from cosmos_pipeline.geo import Flat, box_around, from_flat, km_between, to_flat
from cosmos_pipeline.travel import pick_trips

CITY = (12.97194, 77.59369)


def candidate(name, lat, lon, place="suburb", known=False, osm=None):
    return places.Candidate(osm=osm or f"node/{abs(hash(name)) % 10**9}", name=name, place=place, at=(lat, lon), known=known)


class TestDistances:
    def test_match_the_app(self):
        # kmBetween in src/lib/core/location.ts gives 127.9 km from Bengaluru's point to Mysuru's.
        assert km_between(CITY, (12.2958, 76.6394)) == pytest.approx(127.9, abs=0.1)
        assert km_between(CITY, CITY) == 0

    def test_flat_map_round_trip(self):
        flat = Flat(*CITY)
        x, y = flat.xy(13.0, 77.7)
        assert flat.latlon(x, y) == pytest.approx((13.0, 77.7))
        square = box(77.5, 12.9, 77.6, 13.0)
        assert from_flat(flat, to_flat(flat, square)).equals_exact(square, 1e-9)

    def test_map_box_is_rounded_outward_with_its_margin(self):
        assert box_around([(12.31, 76.52), (13.88, 78.66)], 10) == {"west": 76.4, "south": 12.2, "east": 78.8, "north": 14.0}


class TestBuiltUpArea:
    def test_keeps_the_piece_with_the_city_and_joins_close_patches(self):
        city = box(-1, -1, 1, 1)
        close = box(1.2, -1, 3, 1)  # 200 m away: joined
        town = box(10, 10, 12, 12)  # a separate town: left out
        area = places.built_up_area([city, close, town], (0, 0), join_km=0.3)
        assert area.contains(Point(2, 0)) and area.contains(Point(1.1, 0))
        assert not area.contains(Point(11, 11))

    def test_refuses_land_that_misses_the_city(self):
        with pytest.raises(ValueError):
            places.built_up_area([box(5, 5, 6, 6)], (0, 0), 0.3)


class TestChoosingStartingPoints:
    def test_well_known_places_come_first_then_suburbs_then_the_centre(self):
        order = places.in_order([
            candidate("Far suburb", 13.10, 77.59),
            candidate("Village", 12.98, 77.59, place="village"),
            candidate("Near suburb", 12.98, 77.60),
            candidate("Known neighbourhood", 13.20, 77.59, place="neighbourhood", known=True),
        ], CITY)
        assert [c.name for c in order] == ["Known neighbourhood", "Near suburb", "Far suburb", "Village"]

    def test_every_kept_pair_is_far_enough_apart_and_every_dropped_one_is_near_a_kept_one(self):
        grid = [candidate(f"p{i}-{j}", 12.9 + i * 0.01, 77.5 + j * 0.01) for i in range(15) for j in range(15)]
        kept = places.thin(grid, 3.0)
        assert all(km_between(a.at, b.at) >= 3.0 for a in kept for b in kept if a is not b)
        assert all(min(km_between(c.at, k.at) for k in kept) < 3.0 for c in grid)

    def test_ids_are_readable_and_never_repeat(self):
        found = places.ids_for([candidate("HSR Layout", 0, 0), candidate("Hegganahalli", 0, 0), candidate("Hegganahalli", 1, 1), candidate("ಬೆಂಗಳೂರು", 0, 0, osm="node/7")])
        assert found == ["hsr-layout", "hegganahalli", "hegganahalli-2", "suburb-7"]

    def test_squares_are_named_from_the_city_outward(self):
        flat = Flat(*CITY)
        assert places.group_of(flat, CITY, 10) == "n0e0"
        assert places.group_of(flat, (12.97194 + 0.1, 77.59369 - 0.1), 10) == "n1w1"
        assert places.group_of(flat, (12.97194 - 0.2, 77.59369 + 0.2), 10) == "s2e2"

    def test_coverage_and_the_farthest_gap(self):
        square = box(-2, -2, 2, 2)
        assert places.coverage(square, [(0, 0)], 3) == pytest.approx(1.0)
        assert places.farthest(square, [(0, 0)], step_km=0.1) == pytest.approx(2.83, abs=0.1)

    def test_names_that_need_a_closer_look(self):
        assert places.needs_a_look("Hegganahalli", ["Hegganahalli", "Hegganahalli"]) == "Same name as another starting point"
        assert places.needs_a_look("Sector 1", ["Sector 1"]) == "Name alone may not say where this is"
        assert places.needs_a_look("Whitefield", ["Whitefield"]) == ""


class TestTripsToCheck:
    def test_spread_around_the_city_and_across_every_lead(self):
        origins = [{"id": f"o{i}", "at": {"lat": CITY[0] + d[0], "lon": CITY[1] + d[1]}} for i, d in enumerate([(0.1, 0), (0, 0.1), (-0.1, 0), (0, -0.1)])]
        trips = pick_trips(origins, {"a": (0, 0), "b": (0, 0)}, CITY, count=4)
        assert {o["id"] for o, _ in trips} == {"o0", "o1", "o2", "o3"}
        assert [lead for _, lead in trips] == ["a", "b", "a", "b"]


class TestRouteLines:
    def test_decodes_the_standard_example(self):
        found = decode("_p~iF~ps|U_ulLnnqC_mqNvxq`@", precision=5)
        assert [v for point in found for v in point] == pytest.approx([38.5, -120.2, 40.7, -120.95, 43.252, -126.453])

    def test_measures_how_much_of_a_road_a_route_follows(self):
        flat = Flat(*CITY)
        road = [(12.97, 77.59), (12.97, 77.61)]
        assert share_followed(road, road, flat) == pytest.approx(1.0)
        assert share_followed(road, [(12.97, 77.59), (12.97, 77.60)], flat) == pytest.approx(0.5, abs=0.02)
        assert share_followed(road, [(13.0, 77.59), (13.0, 77.61)], flat) == 0


class TestStoredAreas:
    def test_an_encoded_ring_decodes_to_the_same_points(self):
        from cosmos_pipeline.travel import encode

        ring = [(77.594, 12.972), (77.7, 13.0), (77.512, 12.8), (77.594, 12.972)]
        found = decode(encode(ring), precision=3)
        assert [v for point in found for v in point] == pytest.approx([v for lon, lat in ring for v in (lat, lon)])

    def test_smoothing_grows_with_the_trip(self):
        from cosmos_pipeline.settings import load
        from cosmos_pipeline.travel import tolerance

        region = load("bengaluru")
        assert tolerance(region, 15) * 111_200 == pytest.approx(250)
        assert tolerance(region, 180) * 111_200 == pytest.approx(3000)


class TestRoadWarnings:
    def test_the_most_specific_access_tag_decides(self):
        from cosmos_pipeline.travel import ACCESS_KEYS, access_rule

        bikes = ACCESS_KEYS["motorcycle"]
        assert access_rule({"motor_vehicle": "no", "motorcycle": "yes"}, bikes) == "motorcycle=yes"
        assert access_rule({"access": "private"}, bikes) == "access=private"
        assert access_rule({"motorcycle": "no", "motorcar": "yes"}, ACCESS_KEYS["auto"]) == "motorcar=yes"
        assert access_rule({"highway": "track"}, bikes) is None
