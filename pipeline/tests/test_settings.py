"""Region settings agree with the app, and their numbers come from the sources they name."""

import re

import pytest

from cosmos_pipeline.settings import PIPELINE, REPO, load

REGIONS = [load(path.stem) for path in sorted((PIPELINE / "regions").glob("*.toml"))]
each = pytest.mark.parametrize("region", REGIONS, ids=lambda region: region.id)


def test_both_cities_have_settings():
    assert [region.id for region in REGIONS] == ["bengaluru", "hyderabad"]


@each
def test_the_city_point_is_the_apps_own(region):
    cities = (REPO / "src" / "content" / "cities.ts").read_text()
    match = re.search(rf"id: '{region.id}'.*?at: \{{ lat: ([\d.]+), lon: ([\d.]+) \}}", cities)
    assert match, f"{region.id} is missing from src/content/cities.ts"
    assert region.reference == (float(match[1]), float(match[2]))


@each
def test_the_region_exists_in_the_app(region):
    assert f"fromCity('{region.id}')" in (REPO / "src" / "content" / "regions.ts").read_text()


@each
def test_starting_points_are_spaced_as_decided(region):
    assert region.spacing_km >= 3  # decision D4, and ORIGIN_SPACING_KM in src/lib/regions/regions.ts


@each
def test_top_speeds_never_exceed_the_legal_maximums(region):
    # S.O. 1522(E), 6 April 2018: cars 120 km/h at most, motorcycles 80.
    legal = {"auto": 120, "motorcycle": 80, "motor_scooter": 80}
    for mode in [*region.modes.values(), *region.compare.values()]:
        assert mode.top_speed <= legal[mode.costing]
    assert region.speed_limits["checksum"].startswith("sha256:")


@each
def test_bands_step_by_15_minutes_and_include_the_map_extent(region):
    assert list(region.minutes) == list(range(15, 181, 15))
    assert region.extent_minutes in region.minutes
    assert list(region.modes)[0] == "car"  # the map area is worked out from the first mode


@pytest.mark.parametrize("region,lead", [(r, l) for r in REGIONS for l in r.leads], ids=lambda x: getattr(x, "id", ""))
def test_each_lead_names_its_source_and_where_it_is(region, lead):
    assert lead.source.startswith("https://")
    assert lead.osm is None or re.fullmatch(r"(node|way|relation)/\d+", lead.osm)
    assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", lead.read) and lead.says
    times = REPO / "research" / "generated" / region.id / "travel-to-leads.json"
    if region.id != "bengaluru" and not times.exists():
        pytest.skip(f"{region.id}'s travel step has not run yet")
    assert lead.id in times.read_text()


@each
def test_the_extracts_are_dated_not_latest(region):
    assert region.extracts
    for extract in region.extracts:
        assert re.search(r"-\d{6}\.osm\.pbf$", extract.url)
        assert re.fullmatch(r"[0-9a-f]{32}", extract.md5)
    assert len({e.name.rsplit("-", 1)[1] for e in region.extracts}) == 1, "all parts from the same day"


@each
def test_the_box_holds_the_city_and_its_leads(region):
    box = region.clip
    for lat, lon in [region.reference, *(lead.at for lead in region.leads if lead.at)]:
        assert box["west"] < lon < box["east"] and box["south"] < lat < box["north"]


@pytest.mark.parametrize("region", [r for r in REGIONS if any(lead.at for lead in r.leads)], ids=lambda region: region.id)
def test_a_lead_given_by_position_is_where_its_record_says(region):
    # A lead with no map record repeats its draft's position, so the draft and its research describe the same spot.
    records = (REPO / "src" / "content" / "destinations" / f"{region.id}.ts").read_text()
    found = {m[1]: (m[2], (float(m[3]), float(m[4])))
             for m in re.finditer(r"id: '([a-z0-9-]+)',\s*name: '([^']*)',\s*at: \{ lat: ([\d.]+), lon: ([\d.]+) \}", records)}
    for lead in region.leads:
        if lead.at:
            assert found.get(lead.id) == (lead.name, lead.at), lead.id
