"""The generated files of every region: provenance, spacing, nested reachable areas, believable travel times, and the hand check."""

import json
import re
from dataclasses import dataclass
from functools import cache, cached_property
from pathlib import Path

import pytest
from shapely import MultiPolygon, Point, Polygon, union_all

from cosmos_pipeline.closures import decode
from cosmos_pipeline.geo import Flat, km_between
from cosmos_pipeline.origins import group_of
from cosmos_pipeline.provenance import sha256_file
from cosmos_pipeline.settings import PIPELINE, REPO, Region, load


@dataclass(frozen=True)
class Outputs:
    """What the pipeline made for one region."""

    region: Region

    @property
    def content(self) -> Path:
        return self.region.content

    @cached_property
    def provenance(self) -> dict:
        return json.loads((self.content / "provenance.json").read_text())

    @cached_property
    def data(self) -> dict:
        return json.loads((self.content / "region.json").read_text())

    @cached_property
    def origins(self) -> list[dict]:
        return self.data["origins"]

    @property
    def travel(self) -> list[Path]:
        return sorted((self.content / "travel").glob("*.json"))

    @property
    def leads_file(self) -> Path:
        return self.region.research / "travel-to-leads.json"

    @cached_property
    def leads(self) -> dict:
        return json.loads(self.leads_file.read_text())

    @property
    def darkness(self) -> list[Path]:
        return [self.content / "darkness.json", self.region.research / "darkness-leads.json"]

    @property
    def horizon(self) -> list[Path]:
        return [self.content / "horizon.json", self.region.research / "horizon-leads.json"]

    @property
    def screened(self) -> Path:
        return self.region.research / "leads.json"

    @property
    def areas(self) -> Path:
        return self.content / "areas.json"

    @property
    def made(self) -> list[Path]:
        optional = [self.content / "closures.json", *self.darkness, *self.horizon, self.screened, self.areas]
        return [self.content / "region.json", *self.travel, self.leads_file, *[p for p in optional if p.exists()]]

    @property
    def binary(self) -> list[Path]:
        return [p for p in [self.content / "darkness.pmtiles", self.content / "darkness-grid.bin", self.region.research / "horizon-leads.svg"] if p.exists()]

    @property
    def trips(self) -> Path:
        return REPO / "docs" / "reviews" / f"{self.region.id}-trips.md"


REGION_IDS = sorted(path.stem for path in (PIPELINE / "regions").glob("*.toml"))


@cache
def outputs_of(region_id: str) -> Outputs:
    return Outputs(load(region_id))


@pytest.fixture(params=REGION_IDS)
def out(request) -> Outputs:
    return outputs_of(request.param)


def placed(lead) -> bool:
    """A lead the pipeline can place: it has a map record or gives its position."""
    return bool(lead.osm or lead.at)


def area(pieces: list) -> MultiPolygon:
    rings = lambda piece: [[(lon, lat) for lat, lon in decode(ring, precision=3)] for ring in piece]
    return MultiPolygon([Polygon(r[0], r[1:]) for r in map(rings, pieces)])


ROUNDING = 0.001  # the share of an area allowed outside the next, for rounding to the 0.001-degree grid


def outside(inner: MultiPolygon, outer: MultiPolygon) -> float:
    return inner.difference(outer).area / inner.area


def reaches(out: Outputs):
    for path in out.travel:
        data = json.loads(path.read_text())
        for origin, modes in data["reach"].items():
            for mode, steps in modes.items():
                yield path.name, origin, mode, data["minutes"], [area(step) for step in steps]


class TestProvenance:
    def test_every_generated_file_is_listed_with_its_checksum(self, out):
        for path in [*out.made, *out.binary]:
            assert out.provenance["outputs"].get(str(path.relative_to(REPO))) == sha256_file(path), f"{path.name} changed since the pipeline made it"
        for name in out.provenance["outputs"]:
            assert (REPO / name).exists(), f"{name} is listed but missing"

    def test_every_generated_file_names_the_layers_it_came_from(self, out):
        for path in out.made:
            data = json.loads(path.read_text())
            assert data["provenance"] == "provenance.json"
            for layer, version in data["layers"].items():
                assert out.provenance["layers"][layer]["version"] == version, f"{path.name}: {layer}"

    def test_every_layer_has_a_source_licence_link_date_and_checksum(self, out):
        for name, layer in out.provenance["layers"].items():
            assert layer["source"] and layer["licence"], name
            assert layer["url"].startswith("https://"), name
            assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", layer["retrieved"]), name
            assert re.fullmatch(r"sha256:[0-9a-f]{64}", layer["checksum"]), name

    def test_the_region_record_repeats_provenance_exactly(self, out):
        for entry in out.data["data"]:
            layer = out.provenance["layers"][entry["layer"]]
            assert {key: entry[key] for key in ("source", "url", "version", "retrieved", "licence", "checksum")} == {key: layer[key] for key in ("source", "url", "version", "retrieved", "licence", "checksum")}


class TestStartingPoints:
    def test_no_two_are_closer_than_3_km(self, out):
        for i, a in enumerate(out.origins):
            for b in out.origins[i + 1:]:
                assert km_between((a["at"]["lat"], a["at"]["lon"]), (b["at"]["lat"], b["at"]["lon"])) >= out.region.spacing_km, f"{a['id']} and {b['id']}"

    def test_each_has_a_unique_id_a_map_record_and_the_right_square(self, out):
        flat = Flat(*out.region.reference)
        assert len({o["id"] for o in out.origins}) == len(out.origins) > 0
        for origin in out.origins:
            assert re.fullmatch(r"[a-z0-9-]+", origin["id"])
            assert re.fullmatch(r"(node|way|relation)/\d+", origin["osm"])
            assert origin["group"] == group_of(flat, (origin["at"]["lat"], origin["at"]["lon"]), out.region.group_km)

    def test_each_lies_on_the_map(self, out):
        box = out.data["mapBox"]
        for origin in out.origins:
            assert box["west"] < origin["at"]["lon"] < box["east"] and box["south"] < origin["at"]["lat"] < box["north"], origin["id"]


class TestReachableAreas:
    def test_the_45_minute_area_lies_inside_the_90_minute_area(self, out):
        for name, origin, mode, minutes, steps in reaches(out):
            inner, outer = steps[minutes.index(45)], steps[minutes.index(90)]
            assert outside(inner, outer) <= ROUNDING, f"{name} {origin} {mode}"

    def test_every_step_lies_inside_the_next(self, out):
        for name, origin, mode, minutes, steps in reaches(out):
            for (m, inner), outer in zip(zip(minutes, steps), steps[1:]):
                assert outside(inner, outer) <= ROUNDING, f"{name} {origin} {mode} at {m} minutes"
                assert outer.area >= inner.area

    def test_every_starting_point_lies_inside_its_own_15_minute_area(self, out):
        at = {o["id"]: Point(o["at"]["lon"], o["at"]["lat"]) for o in out.origins}
        for name, origin, mode, _, steps in reaches(out):
            assert steps[0].buffer(0.002).contains(at[origin]), f"{name} {origin} {mode}"

    def test_every_starting_point_has_both_ways_of_travelling(self, out):
        found = {(origin, mode) for _, origin, mode, _, _ in reaches(out)}
        assert found == {(o["id"], mode) for o in out.origins for mode in out.region.modes}

    def test_the_map_area_holds_every_3_hour_car_area(self, out):
        box = out.data["mapBox"]
        step = out.region.minutes.index(out.region.extent_minutes)
        west, south, east, north = union_all([steps[step] for _, _, mode, _, steps in reaches(out) if mode == "car"]).bounds
        assert box["west"] <= west and box["south"] <= south and east <= box["east"] and north <= box["north"]

    def test_files_fit_the_static_hosting_limit(self, out):
        for path in out.travel:
            assert path.stat().st_size < 25 * 1024 * 1024, f"{path.name} is over Cloudflare's 25 MiB limit for one file"


class TestTravelTimes:
    def sources(self, out):
        return {"city-point": out.region.reference, **{o["id"]: (o["at"]["lat"], o["at"]["lon"]) for o in out.origins}}

    def test_times_agree_with_route_lengths(self, out):
        """A road is never shorter than a straight line, nor wildly longer, and the average speed is believable."""
        sources, leads = self.sources(out), {l["id"]: (l["at"]["lat"], l["at"]["lon"]) for l in out.leads["leads"] if l["at"]}
        on_tracks = {(lead, mode) for lead, modes in out.leads["roadWarnings"].items() for mode, warning in modes.items() if warning.get("trackKm")}
        for mode, table in out.leads["times"].items():
            top = out.leads["modes"][mode]["topSpeed"]
            for source, row in table.items():
                for lead, cell in row.items():
                    if cell is None:
                        continue
                    straight = km_between(sources[source], leads[lead])
                    assert straight - 1 <= cell["km"] <= 3 * straight + 20, f"{mode} {source} to {lead}: {cell['km']} km by road, {straight:.0f} km straight"
                    speed = cell["km"] / (cell["minutes"] / 60)
                    slowest = 5 if (lead, mode) in on_tracks else 10  # Valhalla crawls on tracks, and the trip's warning says so
                    assert slowest <= speed <= top * 1.02, f"{mode} {source} to {lead}: {speed:.0f} km/h on average"

    def test_a_car_reaches_every_lead_with_a_position_from_every_starting_point(self, out):
        for source, row in out.leads["times"]["car"].items():
            assert all(cell is not None for cell in row.values()), source

    def test_every_starting_point_and_the_city_point_have_times(self, out):
        for table in out.leads["times"].values():
            assert set(table) == set(self.sources(out))

    def test_leads_never_appear_in_the_apps_data(self, out):
        app_text = " ".join(path.read_text() for path in sorted(out.content.rglob("*.json")) if path.name != "provenance.json")
        for lead in out.leads["leads"]:
            assert lead["id"] not in app_text and lead["name"] not in app_text
        if out.screened.exists():  # map candidates have names like "Valley View", so their records are checked instead
            data = json.loads(out.screened.read_text())
            for lead in data["leads"]:
                assert lead["id"] not in app_text and lead["name"] not in app_text, lead["id"]
            for candidate in data["candidates"]:
                for record in candidate["members"]:
                    assert f'"{record}"' not in app_text, record


def hand_checks(out: Outputs) -> list[dict]:
    rows = []
    for line in out.trips.read_text().splitlines():
        cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
        if len(cells) == 9 and cells[0].isdigit():
            rows.append({"trip": int(cells[0]), "ours": cells[3], "maps": cells[6], "read": cells[7]})
    return rows


def allowed(maps_minutes: float) -> float:
    """The allowed difference: 25% of the maps app's time, or 15 minutes, whichever is larger. A judgement."""
    return max(15, 0.25 * maps_minutes)


class TestHandCheck:
    def test_the_sheet_has_10_to_20_trips(self, out):
        assert 10 <= len(hand_checks(out)) <= 20

    def test_trips_checked_by_hand_are_within_the_allowed_difference(self, out):
        done = [row for row in hand_checks(out) if row["maps"]]
        if not done:
            pytest.skip(f"No trip has been checked by hand yet: {out.trips.relative_to(REPO)}")
        for row in done:
            assert row["read"], f"Trip {row['trip']}: say when the maps app was read"
            ours, maps = float(row["ours"]), float(row["maps"])
            assert abs(ours - maps) <= allowed(maps), f"Trip {row['trip']}: Cosmos says {ours:.0f} minutes, the maps app {maps:.0f}"


class TestHorizons:
    """Phase 4 is done when profiles exist for every lead (docs/ROADMAP.md)."""

    @pytest.fixture(autouse=True)
    def ran(self, out):
        if not out.horizon[1].exists():
            pytest.skip(f"the horizon step has not run for {out.region.id}")

    def test_every_lead_with_a_position_has_a_profile_all_round(self, out):
        data = json.loads(out.horizon[1].read_text())
        assert {lead["id"] for lead in data["leads"]} == {lead.id for lead in out.region.leads if placed(lead)}
        assert data["noPosition"] == [lead.id for lead in out.region.leads if not placed(lead)]
        for lead in data["leads"]:
            degrees = lead["degrees"]
            assert len(degrees) == 360 and all(-5 < d < 60 for d in degrees), lead["id"]
            assert lead["highest"]["degrees"] == max(degrees) == degrees[lead["highest"]["toward"]], lead["id"]
            assert lead["lookedKm"] >= out.region.horizon.fine_km and 0 < lead["highest"]["km"] <= lead["lookedKm"], lead["id"]

    def test_both_files_carry_copernicuss_notice_and_disclaimer(self, out):
        from cosmos_pipeline.terrain import DISCLAIMER, NOTICE
        for path in out.horizon:
            data = json.loads(path.read_text())
            assert data["notice"] == NOTICE and data["disclaimer"] == DISCLAIMER, path.name

    def test_each_lead_stands_where_the_travel_and_darkness_files_put_it(self, out):
        horizon = {lead["id"]: lead["at"] for lead in json.loads(out.horizon[1].read_text())["leads"]}
        darkness = {lead["id"]: lead["at"] for lead in json.loads(out.darkness[1].read_text())["leads"]}
        assert horizon == darkness


class TestLeadsAndCandidates:
    """Phase 5: every lead is screened, and map candidates meet the screen's own rules."""

    @pytest.fixture(autouse=True)
    def ran(self, out):
        if not out.screened.exists():
            pytest.skip(f"the leads step has not run for {out.region.id}")
        self.DATA = json.loads(out.screened.read_text())

    def test_every_lead_is_listed_with_its_source_and_screened_where_it_has_a_position(self, out):
        leads = {lead["id"]: lead for lead in self.DATA["leads"]}
        assert list(leads) == [lead.id for lead in out.region.leads]
        travel = {lead["id"]: lead["at"] for lead in out.leads["leads"]}
        for lead in out.region.leads:
            found = leads[lead.id]
            assert found["source"] == lead.source and found["says"] and re.fullmatch(r"\d{4}-\d{2}-\d{2}", found["read"]), lead.id
            assert found["at"] == travel[lead.id], lead.id
            assert (found["screen"] is None) == (found["at"] is None), lead.id

    def test_candidates_are_dark_within_reach_named_and_away_from_leads_and_military_land(self, out):
        positions = [(lead["at"]["lat"], lead["at"]["lon"]) for lead in self.DATA["leads"] if lead["at"]]
        records = {lead.osm for lead in out.region.leads if lead.osm}
        assert self.DATA["candidates"], "no map candidates at all"
        for c in self.DATA["candidates"]:
            at = (c["at"]["lat"], c["at"]["lon"])
            assert c["band"] <= out.region.screen.darkest_band and c["name"], c["osm"]
            assert c["car"]["soonest"] <= out.region.extent_minutes and c["car"]["from"] in {o["id"] for o in out.origins}, c["osm"]
            assert all(km_between(at, lead) * 1000 > out.region.screen.same_place_m for lead in positions), c["osm"]
            assert not records & set(c["members"]), c["osm"]
            assert not any(f["kind"] == "military land" and f["inside"] for f in c["screen"]), c["osm"]

    def test_each_record_appears_once(self, out):
        members = [record for c in self.DATA["candidates"] for record in c["members"]]
        assert len(members) == len(set(members))


class TestAreas:
    """The darkest areas from each starting point (Phase 11): reachable in time, never inside restricted land."""

    @pytest.fixture(autouse=True)
    def ran(self, out):
        if not out.areas.exists():
            pytest.skip(f"The areas step has not run for {out.region.id}")

    def test_every_starting_point_has_one_area_for_each_limit_and_way_of_travelling(self, out):
        areas = json.loads(out.areas.read_text())
        for path in out.travel:
            data = json.loads(path.read_text())
            assert sorted(data["areas"]) == sorted(data["reach"]), path.name
            for origin, modes in data["areas"].items():
                assert sorted(modes) == sorted(out.region.modes), f"{origin}"
                for mode, trips in modes.items():
                    limits = sorted(limit for trip in trips for limit in trip["within"])
                    assert limits == areas["limits"], f"{origin} {mode}: each limit has exactly one area"
                    assert len({trip["area"] for trip in trips}) == len(trips), f"{origin} {mode}: an area appears once"

    def test_each_trip_fits_every_limit_it_is_the_darkest_for_and_needs_no_stay(self, out):
        for path in out.travel:
            for origin, modes in json.loads(path.read_text())["areas"].items():
                for mode, trips in modes.items():
                    for trip in trips:
                        assert trip["minutes"] <= min(trip["within"]) and trip["minutes"] < 180, f"{origin} {mode} {trip['area']}"
                        assert 0 <= trip["cityKm"] <= trip["km"] and trip["route"]

    def test_a_longer_limit_never_gives_a_much_brighter_area(self, out):
        """The darkest within a longer trip is at least as dark, give or take the 10% allowed for sharing areas."""
        areas = json.loads(out.areas.read_text())["areas"]
        for path in out.travel:
            for origin, modes in json.loads(path.read_text())["areas"].items():
                for mode, trips in modes.items():
                    by_limit = {limit: areas[trip["area"]]["darkness"]["brightness"] for trip in trips for limit in trip["within"]}
                    limits = sorted(by_limit)
                    for shorter, longer in zip(limits, limits[1:]):
                        assert by_limit[longer] <= by_limit[shorter] * 1.1 * 1.001, f"{origin} {mode}: {longer} min"

    def test_areas_are_whole_squares_in_the_map_area_with_a_road_and_a_name(self, out):
        box = out.data["mapBox"]
        for key, area in json.loads(out.areas.read_text())["areas"].items():
            b, at, road = area["box"], area["at"], area["road"]
            assert b["west"] < at["lon"] < b["east"] and b["south"] < at["lat"] < b["north"], key
            assert box["west"] - 0.06 < at["lon"] < box["east"] + 0.06 and box["south"] - 0.06 < at["lat"] < box["north"] + 0.06, key
            assert km_between((at["lat"], at["lon"]), (road["lat"], road["lon"])) <= 2.0, key
            assert area["near"]["name"].strip() and area["near"]["km"] >= 0, key
            assert 1 <= area["darkness"]["band"] <= 5 and area["darkness"]["timesNatural"] > 0, key

    def test_restricted_land_named_beside_an_area_is_never_closer_than_the_screen_allows(self, out):
        for key, area in json.loads(out.areas.read_text())["areas"].items():
            for caution in area["cautions"]:
                assert caution["km"] > out.region.screen.near_km and caution["kind"], key

    def test_the_method_states_the_margin_round_restricted_land_and_the_sharing_rule(self, out):
        method = json.loads(out.areas.read_text())["method"]["areas"]
        assert f"within {out.region.screen.near_km:g} km of its edge" in method
        assert "at most 10% brighter" in method

    def test_the_review_sheet_lists_every_area(self, out):
        sheet = (REPO / "docs" / "reviews" / f"{out.region.id}-areas.md").read_text()
        areas = json.loads(out.areas.read_text())["areas"]
        assert sheet.count("](https://www.openstreetmap.org/?mlat=") == len(areas)

    def test_the_darkness_grid_is_the_size_its_layout_says(self, out):
        grid = json.loads((out.content / "darkness.json").read_text())["grid"]
        squares = grid["change"]["rows"] * grid["change"]["columns"]
        assert (out.content / grid["file"]).stat().st_size == grid["rows"] * grid["columns"] * (3 if grid.get("second") else 2) + squares * 5
        assert grid["second"]["codes"] == 254  # the second model, one byte a cell
        assert grid["rows"] == grid["change"]["rows"] * grid["change"]["side"]
        box = out.data["mapBox"]
        cell = grid["cell"]
        assert box["north"] <= grid["north"] < box["north"] + cell and box["west"] - cell < grid["west"] <= box["west"]
        assert grid["north"] - grid["rows"] * cell <= box["south"] and grid["west"] + grid["columns"] * cell >= box["east"]
