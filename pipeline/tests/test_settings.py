"""Region settings agree with the app, and their numbers come from the sources they name."""

import re

import pytest

from cosmos_pipeline.settings import REPO, load

REGION = load("bengaluru")


def test_the_city_point_is_the_apps_own():
    cities = (REPO / "src" / "content" / "cities.ts").read_text()
    match = re.search(r"id: 'bengaluru'.*?at: \{ lat: ([\d.]+), lon: ([\d.]+) \}", cities)
    assert match, "Bengaluru is missing from src/content/cities.ts"
    assert REGION.reference == (float(match[1]), float(match[2]))


def test_the_region_exists_in_the_app():
    assert f"fromCity('{REGION.id}')" in (REPO / "src" / "content" / "regions.ts").read_text()


def test_starting_points_are_spaced_as_decided():
    assert REGION.spacing_km >= 3  # decision D4, and ORIGIN_SPACING_KM in src/lib/regions/regions.ts


def test_top_speeds_never_exceed_the_legal_maximums():
    # S.O. 1522(E), 6 April 2018: cars 120 km/h at most, motorcycles 80.
    legal = {"auto": 120, "motorcycle": 80, "motor_scooter": 80}
    for mode in [*REGION.modes.values(), *REGION.compare.values()]:
        assert mode.top_speed <= legal[mode.costing]
    assert REGION.speed_limits["checksum"].startswith("sha256:")


def test_bands_step_by_15_minutes_and_include_the_map_extent():
    assert list(REGION.minutes) == list(range(15, 181, 15))
    assert REGION.extent_minutes in REGION.minutes
    assert list(REGION.modes)[0] == "car"  # the map area is worked out from the first mode


@pytest.mark.parametrize("lead", REGION.leads, ids=lambda lead: lead.id)
def test_each_lead_names_its_source_and_map_record(lead):
    assert lead.source.startswith("https://")
    assert lead.osm is None or re.fullmatch(r"(node|way|relation)/\d+", lead.osm)
    assert lead.id in (REPO / "research" / "generated" / REGION.id / "travel-to-leads.json").read_text()


def test_the_extract_is_dated_not_latest():
    assert re.search(r"-\d{6}\.osm\.pbf$", REGION.extract_url)
    assert re.fullmatch(r"[0-9a-f]{32}", REGION.extract_md5)
