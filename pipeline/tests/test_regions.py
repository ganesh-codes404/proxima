"""What a second region needed: several extracts merged, leads given by position, and sheets that are never overwritten."""

import dataclasses
import subprocess

import pytest
import shapely

from cosmos_pipeline import osm, review
from cosmos_pipeline.provenance import Ledger
from cosmos_pipeline.settings import load, lead

BENGALURU, HYDERABAD = load("bengaluru"), load("hyderabad")


def test_one_extract_or_several():
    assert [e.name for e in BENGALURU.extracts] == ["southern-zone-261226.osm.pbf"]
    assert [e.name for e in HYDERABAD.extracts] == ["southern-zone-261226.osm.pbf", "western-zone-261226.osm.pbf"]


def test_a_lead_has_a_map_record_or_a_position_never_both():
    base = {"id": "a", "name": "A", "source": "https://example.test/", "read": "2026-12-19", "says": "A place."}
    assert lead({**base, "at": {"lat": 17.3, "lon": 78.4}}).at == (17.3, 78.4)
    assert lead({**base, "osm": "node/1"}).at is None
    with pytest.raises(ValueError, match="not both"):
        lead({**base, "osm": "node/1", "at": {"lat": 17.3, "lon": 78.4}})


def test_a_sheet_the_pipeline_did_not_write_is_left_alone(tmp_path, monkeypatch):
    monkeypatch.setattr(review, "REPO", tmp_path)
    sheet = tmp_path / "sheet.md"
    review.ours(sheet, "# Ours")  # no sheet yet: fine
    sheet.write_text("# Ours\n\nAnswers a person wrote.\n")
    review.ours(sheet, "# Ours")
    sheet.write_text("# Written by hand\n")
    with pytest.raises(RuntimeError, match="left alone"):
        review.ours(sheet, "# Ours")
    assert sheet.read_text() == "# Written by hand\n"


def test_the_leads_step_refuses_before_doing_any_work(tmp_path, monkeypatch):
    from cosmos_pipeline import candidates

    monkeypatch.setattr(review, "REPO", tmp_path)
    (tmp_path / "docs" / "reviews").mkdir(parents=True)
    (tmp_path / "docs" / "reviews" / "hyderabad.md").write_text("# Hyderabad: places waiting for a second review\n")
    with pytest.raises(RuntimeError, match="left alone"):
        candidates.make_leads(dataclasses.replace(HYDERABAD), tmp_path / "none.osm.pbf", Ledger(tmp_path / "provenance.json"))
    assert not (tmp_path / "provenance.json").exists()


def node(i: int, lat: float, lon: float) -> str:
    return f'<node id="{i}" version="1" timestamp="2026-12-26T00:00:00Z" lat="{lat}" lon="{lon}"/>'


def osm_file(path, *nodes: str):
    path.write_text('<?xml version="1.0"?><osm version="0.6" generator="test">' + "".join(nodes) + "</osm>")
    return path


def test_extracts_are_cut_to_the_box_and_merged_counting_shared_objects_once(tmp_path, monkeypatch):
    monkeypatch.setattr(osm, "CACHE", tmp_path / "cache")
    region = dataclasses.replace(BENGALURU, id="test", clip={"west": 77.0, "south": 12.0, "east": 78.0, "north": 13.0})
    border = node(2, 12.5, 77.5)  # in both extracts, as a road along a state border is
    south = osm_file(tmp_path / "south.osm", node(1, 12.2, 77.2), border, node(9, 11.0, 77.5))  # 9 is outside the box
    west = osm_file(tmp_path / "west.osm", border, node(3, 12.8, 77.8))
    ledger = Ledger(tmp_path / "provenance.json")
    out = osm.clip(region, [south, west], ledger)
    found = subprocess.run(["osmium", "cat", "-f", "opl", str(out)], check=True, capture_output=True, text=True).stdout
    assert [line.split()[0] for line in found.splitlines()] == ["n1", "n2", "n3"]
    assert ledger.commands["clip"][-1].startswith("osmium merge")
    assert osm.clip(region, [south, west], ledger) == out  # the second time, nothing is redone


def test_an_outline_is_read_with_its_holes():
    text = "zone\n1\n 0 0\n 4 0\n 4 4\n 0 4\n 0 0\nEND\n!1\n 1 1\n 2 1\n 2 2\n 1 2\n 1 1\nEND\n2\n 10 10\n 11 10\n 11 11\n 10 10\nEND\nEND\n"
    outline = osm.read_poly(text)
    assert outline.area == 16 - 1 + 0.5
    assert outline.contains(shapely.Point(3, 3)) and not outline.contains(shapely.Point(1.5, 1.5))


def test_an_outline_sits_beside_its_extracts_folder():
    assert [osm.outline_url(e) for e in HYDERABAD.extracts] == [
        "https://download.geofabrik.de/asia/india/southern-zone.poly", "https://download.geofabrik.de/asia/india/western-zone.poly"]


def test_reachable_areas_near_the_edge_of_the_map_data_are_refused(tmp_path, monkeypatch):
    from cosmos_pipeline import travel

    covered = shapely.box(77.0, 12.0, 78.5, 14.0)  # the map data stops at 78.5° E
    monkeypatch.setattr(travel, "outlines", lambda region: (covered, ["outline sha256:0"]))
    ledger = Ledger(tmp_path / "provenance.json")
    travel.inside_map_data(BENGALURU, shapely.box(77.3, 12.5, 78.0, 13.5), ledger)  # 50 km inside: fine
    assert ledger.commands["coverage"][1] == "outline sha256:0"
    with pytest.raises(RuntimeError, match="edge of the map data"):
        travel.inside_map_data(BENGALURU, shapely.box(77.3, 12.5, 78.47, 13.5), ledger)  # stops 3 km short of the edge
