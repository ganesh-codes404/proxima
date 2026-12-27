"""The generated files: provenance, spacing, nested reachable areas, believable travel times, and the hand check."""

import json
import re

import pytest
from shapely import MultiPolygon, Point, Polygon, union_all

from cosmos_pipeline.closures import decode
from cosmos_pipeline.geo import Flat, km_between
from cosmos_pipeline.origins import group_of
from cosmos_pipeline.provenance import sha256_file
from cosmos_pipeline.settings import REPO, load

REGION = load("bengaluru")
CONTENT = REGION.content
PROVENANCE = json.loads((CONTENT / "provenance.json").read_text())
REGION_DATA = json.loads((CONTENT / "region.json").read_text())
TRAVEL = sorted((CONTENT / "travel").glob("*.json"))
LEADS_FILE = REGION.research / "travel-to-leads.json"
LEADS = json.loads(LEADS_FILE.read_text())
DARKNESS = [CONTENT / "darkness.json", REGION.research / "darkness-leads.json"]
HORIZON = [CONTENT / "horizon.json", REGION.research / "horizon-leads.json"]
SCREENED = REGION.research / "leads.json"
MADE = [CONTENT / "region.json", *TRAVEL, LEADS_FILE, *[p for p in [CONTENT / "closures.json", *DARKNESS, *HORIZON, SCREENED] if p.exists()]]
BINARY = [p for p in [CONTENT / "darkness.pmtiles", REGION.research / "horizon-leads.svg"] if p.exists()]
ORIGINS = REGION_DATA["origins"]
TRIPS = REPO / "docs" / "reviews" / f"{REGION.id}-trips.md"


def area(pieces: list) -> MultiPolygon:
    rings = lambda piece: [[(lon, lat) for lat, lon in decode(ring, precision=3)] for ring in piece]
    return MultiPolygon([Polygon(r[0], r[1:]) for r in map(rings, pieces)])


ROUNDING = 0.001  # the share of an area allowed outside the next, for rounding to the 0.001-degree grid


def outside(inner: MultiPolygon, outer: MultiPolygon) -> float:
    return inner.difference(outer).area / inner.area


def reaches():
    for path in TRAVEL:
        data = json.loads(path.read_text())
        for origin, modes in data["reach"].items():
            for mode, steps in modes.items():
                yield path.name, origin, mode, data["minutes"], [area(step) for step in steps]


class TestProvenance:
    def test_every_generated_file_is_listed_with_its_checksum(self):
        for path in [*MADE, *BINARY]:
            assert PROVENANCE["outputs"].get(str(path.relative_to(REPO))) == sha256_file(path), f"{path.name} changed since the pipeline made it"
        for name in PROVENANCE["outputs"]:
            assert (REPO / name).exists(), f"{name} is listed but missing"

    def test_every_generated_file_names_the_layers_it_came_from(self):
        for path in MADE:
            data = json.loads(path.read_text())
            assert data["provenance"] == "provenance.json"
            for layer, version in data["layers"].items():
                assert PROVENANCE["layers"][layer]["version"] == version, f"{path.name}: {layer}"

    def test_every_layer_has_a_source_licence_link_date_and_checksum(self):
        for name, layer in PROVENANCE["layers"].items():
            assert layer["source"] and layer["licence"], name
            assert layer["url"].startswith("https://"), name
            assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", layer["retrieved"]), name
            assert re.fullmatch(r"sha256:[0-9a-f]{64}", layer["checksum"]), name

    def test_the_region_record_repeats_provenance_exactly(self):
        for entry in REGION_DATA["data"]:
            layer = PROVENANCE["layers"][entry["layer"]]
            assert {key: entry[key] for key in ("source", "url", "version", "retrieved", "licence", "checksum")} == {key: layer[key] for key in ("source", "url", "version", "retrieved", "licence", "checksum")}


class TestStartingPoints:
    def test_no_two_are_closer_than_3_km(self):
        for i, a in enumerate(ORIGINS):
            for b in ORIGINS[i + 1:]:
                assert km_between((a["at"]["lat"], a["at"]["lon"]), (b["at"]["lat"], b["at"]["lon"])) >= REGION.spacing_km, f"{a['id']} and {b['id']}"

    def test_each_has_a_unique_id_a_map_record_and_the_right_square(self):
        flat = Flat(*REGION.reference)
        assert len({o["id"] for o in ORIGINS}) == len(ORIGINS) > 0
        for origin in ORIGINS:
            assert re.fullmatch(r"[a-z0-9-]+", origin["id"])
            assert re.fullmatch(r"(node|way|relation)/\d+", origin["osm"])
            assert origin["group"] == group_of(flat, (origin["at"]["lat"], origin["at"]["lon"]), REGION.group_km)

    def test_each_lies_on_the_map(self):
        box = REGION_DATA["mapBox"]
        for origin in ORIGINS:
            assert box["west"] < origin["at"]["lon"] < box["east"] and box["south"] < origin["at"]["lat"] < box["north"], origin["id"]


class TestReachableAreas:
    def test_the_45_minute_area_lies_inside_the_90_minute_area(self):
        for name, origin, mode, minutes, steps in reaches():
            inner, outer = steps[minutes.index(45)], steps[minutes.index(90)]
            assert outside(inner, outer) <= ROUNDING, f"{name} {origin} {mode}"

    def test_every_step_lies_inside_the_next(self):
        for name, origin, mode, minutes, steps in reaches():
            for (m, inner), outer in zip(zip(minutes, steps), steps[1:]):
                assert outside(inner, outer) <= ROUNDING, f"{name} {origin} {mode} at {m} minutes"
                assert outer.area >= inner.area

    def test_every_starting_point_lies_inside_its_own_15_minute_area(self):
        at = {o["id"]: Point(o["at"]["lon"], o["at"]["lat"]) for o in ORIGINS}
        for name, origin, mode, _, steps in reaches():
            assert steps[0].buffer(0.002).contains(at[origin]), f"{name} {origin} {mode}"

    def test_every_starting_point_has_both_ways_of_travelling(self):
        found = {(origin, mode) for _, origin, mode, _, _ in reaches()}
        assert found == {(o["id"], mode) for o in ORIGINS for mode in REGION.modes}

    def test_the_map_area_holds_every_3_hour_car_area(self):
        box = REGION_DATA["mapBox"]
        step = REGION.minutes.index(REGION.extent_minutes)
        west, south, east, north = union_all([steps[step] for _, _, mode, _, steps in reaches() if mode == "car"]).bounds
        assert box["west"] <= west and box["south"] <= south and east <= box["east"] and north <= box["north"]

    def test_files_fit_the_static_hosting_limit(self):
        for path in TRAVEL:
            assert path.stat().st_size < 25 * 1024 * 1024, f"{path.name} is over Cloudflare's 25 MiB limit for one file"


class TestTravelTimes:
    def sources(self):
        return {"city-point": REGION.reference, **{o["id"]: (o["at"]["lat"], o["at"]["lon"]) for o in ORIGINS}}

    def test_times_agree_with_route_lengths(self):
        """A road is never shorter than a straight line, nor wildly longer, and the average speed is believable."""
        sources, leads = self.sources(), {l["id"]: (l["at"]["lat"], l["at"]["lon"]) for l in LEADS["leads"] if l["at"]}
        on_tracks = {(lead, mode) for lead, modes in LEADS["roadWarnings"].items() for mode, warning in modes.items() if warning.get("trackKm")}
        for mode, table in LEADS["times"].items():
            top = LEADS["modes"][mode]["topSpeed"]
            for source, row in table.items():
                for lead, cell in row.items():
                    if cell is None:
                        continue
                    straight = km_between(sources[source], leads[lead])
                    assert straight - 1 <= cell["km"] <= 3 * straight + 20, f"{mode} {source} to {lead}: {cell['km']} km by road, {straight:.0f} km straight"
                    speed = cell["km"] / (cell["minutes"] / 60)
                    slowest = 5 if (lead, mode) in on_tracks else 10  # Valhalla crawls on tracks, and the trip's warning says so
                    assert slowest <= speed <= top * 1.02, f"{mode} {source} to {lead}: {speed:.0f} km/h on average"

    def test_a_car_reaches_every_lead_with_a_map_record_from_every_starting_point(self):
        for source, row in LEADS["times"]["car"].items():
            assert all(cell is not None for cell in row.values()), source

    def test_every_starting_point_and_the_city_point_have_times(self):
        for table in LEADS["times"].values():
            assert set(table) == set(self.sources())

    def test_leads_never_appear_in_the_apps_data(self):
        app_text = " ".join(path.read_text() for path in sorted(CONTENT.rglob("*.json")) if path.name != "provenance.json")
        for lead in LEADS["leads"]:
            assert lead["id"] not in app_text and lead["name"] not in app_text
        if SCREENED.exists():  # map candidates have names like "Valley View", so their records are checked instead
            data = json.loads(SCREENED.read_text())
            for lead in data["leads"]:
                assert lead["id"] not in app_text and lead["name"] not in app_text, lead["id"]
            for candidate in data["candidates"]:
                for record in candidate["members"]:
                    assert f'"{record}"' not in app_text, record


def hand_checks() -> list[dict]:
    rows = []
    for line in TRIPS.read_text().splitlines():
        cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
        if len(cells) == 9 and cells[0].isdigit():
            rows.append({"trip": int(cells[0]), "ours": cells[3], "maps": cells[6], "read": cells[7]})
    return rows


def allowed(maps_minutes: float) -> float:
    """The allowed difference: 25% of the maps app's time, or 15 minutes, whichever is larger. A judgement."""
    return max(15, 0.25 * maps_minutes)


class TestHandCheck:
    def test_the_sheet_has_10_to_20_trips(self):
        assert 10 <= len(hand_checks()) <= 20

    def test_trips_checked_by_hand_are_within_the_allowed_difference(self):
        done = [row for row in hand_checks() if row["maps"]]
        if not done:
            pytest.skip(f"No trip has been checked by hand yet: {TRIPS.relative_to(REPO)}")
        for row in done:
            assert row["read"], f"Trip {row['trip']}: say when the maps app was read"
            ours, maps = float(row["ours"]), float(row["maps"])
            assert abs(ours - maps) <= allowed(maps), f"Trip {row['trip']}: Cosmos says {ours:.0f} minutes, the maps app {maps:.0f}"


@pytest.mark.skipif(not HORIZON[1].exists(), reason="the horizon step has not run")
class TestHorizons:
    """Phase 4 is done when profiles exist for every lead (docs/ROADMAP.md)."""

    def test_every_lead_with_a_map_record_has_a_profile_all_round(self):
        data = json.loads(HORIZON[1].read_text())
        assert {lead["id"] for lead in data["leads"]} == {lead.id for lead in REGION.leads if lead.osm}
        assert data["noPosition"] == [lead.id for lead in REGION.leads if not lead.osm]
        for lead in data["leads"]:
            degrees = lead["degrees"]
            assert len(degrees) == 360 and all(-5 < d < 60 for d in degrees), lead["id"]
            assert lead["highest"]["degrees"] == max(degrees) == degrees[lead["highest"]["toward"]], lead["id"]
            assert lead["lookedKm"] >= REGION.horizon.fine_km and 0 < lead["highest"]["km"] <= lead["lookedKm"], lead["id"]

    def test_both_files_carry_copernicuss_notice_and_disclaimer(self):
        from cosmos_pipeline.terrain import DISCLAIMER, NOTICE
        for path in HORIZON:
            data = json.loads(path.read_text())
            assert data["notice"] == NOTICE and data["disclaimer"] == DISCLAIMER, path.name

    def test_each_lead_stands_where_the_travel_and_darkness_files_put_it(self):
        horizon = {lead["id"]: lead["at"] for lead in json.loads(HORIZON[1].read_text())["leads"]}
        darkness = {lead["id"]: lead["at"] for lead in json.loads(DARKNESS[1].read_text())["leads"]}
        assert horizon == darkness


@pytest.mark.skipif(not SCREENED.exists(), reason="the leads step has not run")
class TestLeadsAndCandidates:
    """Phase 5: every lead is screened, and map candidates meet the screen's own rules."""

    DATA = json.loads(SCREENED.read_text()) if SCREENED.exists() else {}

    def test_every_lead_is_listed_with_its_source_and_screened_where_it_has_a_position(self):
        leads = {lead["id"]: lead for lead in self.DATA["leads"]}
        assert list(leads) == [lead.id for lead in REGION.leads]
        travel = {lead["id"]: lead["at"] for lead in LEADS["leads"]}
        for lead in REGION.leads:
            found = leads[lead.id]
            assert found["source"] == lead.source and found["says"] and re.fullmatch(r"\d{4}-\d{2}-\d{2}", found["read"]), lead.id
            assert found["at"] == travel[lead.id], lead.id
            assert (found["screen"] is None) == (found["at"] is None), lead.id

    def test_candidates_are_dark_within_reach_named_and_away_from_leads_and_military_land(self):
        positions = [(lead["at"]["lat"], lead["at"]["lon"]) for lead in self.DATA["leads"] if lead["at"]]
        records = {lead.osm for lead in REGION.leads if lead.osm}
        assert self.DATA["candidates"], "no map candidates at all"
        for c in self.DATA["candidates"]:
            at = (c["at"]["lat"], c["at"]["lon"])
            assert c["band"] <= REGION.screen.darkest_band and c["name"], c["osm"]
            assert c["car"]["soonest"] <= REGION.extent_minutes and c["car"]["from"] in {o["id"] for o in ORIGINS}, c["osm"]
            assert all(km_between(at, lead) * 1000 > REGION.screen.same_place_m for lead in positions), c["osm"]
            assert not records & set(c["members"]), c["osm"]
            assert not any(f["kind"] == "military land" and f["inside"] for f in c["screen"]), c["osm"]

    def test_each_record_appears_once(self):
        members = [record for c in self.DATA["candidates"] for record in c["members"]]
        assert len(members) == len(set(members))
