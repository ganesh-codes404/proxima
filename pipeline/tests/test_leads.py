"""Phase 5: map candidates are grouped, the review sheet keeps what people write, and leads stay out of the app.

Done when tests show that leads never reach the app, and that a lead inside a protected area is flagged (docs/ROADMAP.md).
"""

import json
import re
import shutil

import pytest

from cosmos_pipeline import review
from cosmos_pipeline.candidates import Reach, representative, same_places
from cosmos_pipeline.geo import Flat
from cosmos_pipeline.screen import RESTRICTED
from cosmos_pipeline.settings import REPO, load

REGION = load("bengaluru")
LEADS_FILE = REGION.research / "leads.json"
SHEET = REPO / "docs" / "reviews" / f"{REGION.id}.md"
pytestmark = pytest.mark.skipif(not LEADS_FILE.exists(), reason="the leads step has not run")


def place(osm: str, name: str, east_m: float) -> dict:
    lat, lon = Flat(12.5, 77.5).latlon(east_m / 1000, 0)
    return {"osm": osm, "name": name, "at": {"lat": lat, "lon": lon}}


class TestGrouping:
    def test_places_to_stay_close_together_count_as_one_even_in_a_chain(self):
        found = [place("node/1", "Cottage 1", 0), place("node/2", "Cottage 2", 400), place("node/3", "Cottage 3", 800), place("node/4", "Far", 2000)]
        groups = sorted(same_places(found, 500), key=len)
        assert [[f["osm"] for f in g] for g in groups] == [["node/4"], ["node/1", "node/2", "node/3"]]

    def test_a_group_is_named_by_its_most_common_name_preferring_words_to_numbers(self):
        assert representative([place("node/1", "715", 0), place("node/2", "HPV701", 10)])["name"] == "HPV701"
        group = [place("node/1", "Room 2", 0), place("node/2", "Hill Camp", 10), place("node/3", "Hill Camp", 20)]
        chosen = representative(group)
        assert chosen["name"] == "Hill Camp" and chosen["osm"] == "node/2" and chosen["members"] == ["node/1", "node/2", "node/3"]


# ---------------------------------------------------------------- the sheet keeps what people write


@pytest.fixture(scope="module")
def inputs():
    data = json.loads(LEADS_FILE.read_text())
    research = REGION.research
    travel = json.loads((research / "travel-to-leads.json").read_text())
    dark = {lead["id"]: lead for lead in json.loads((research / "darkness-leads.json").read_text())["leads"]}
    horizon = {lead["id"]: lead for lead in json.loads((research / "horizon-leads.json").read_text())["leads"]}
    return {"leads": data["leads"], "candidates": data["candidates"], "left_out": data["leftOut"], "travel": travel, "dark": dark,
            "horizon": horizon, "reach": Reach(REGION)}


def write(sheet, inputs, **changes):
    given = {**inputs, **changes}
    review.write(sheet, REGION, given["leads"], given["candidates"], given["left_out"], given["travel"], given["dark"], given["horizon"], given["reach"])


FIRST = "Can visitors be here after 9 pm? Must they stay overnight or book?"


def answer(sheet, lead_id: str, question: str, cells: list[str]) -> None:
    """Fill one row of a lead's questions, as a person would."""
    lines, lead = sheet.read_text().splitlines(), None
    for i, line in enumerate(lines):
        if line.startswith("<!-- lead: "):
            lead = line[11:-4]
        if lead == lead_id and line.startswith(f"| {question} |"):
            lines[i] = review.row([question, *cells])
            sheet.write_text("\n".join(lines) + "\n")
            return
    raise AssertionError(f"no row for {lead_id}: {question}")


def listed(inputs) -> dict:
    """The first map candidate the sheet lists. Peaks are only in leads.json."""
    return next(c for c in inputs["candidates"] if c["tag"] != "peak")


def decide(sheet, record: str, decision: str) -> None:
    text = sheet.read_text()
    line = next(l for l in text.splitlines() if f"openstreetmap.org/{record})" in l and l.startswith("| ["))
    sheet.write_text(text.replace(line, line[: line.rstrip().rstrip("|").rstrip().rfind("|") + 1] + f" {decision} |"))


class TestTheSheetKeepsAnswers:
    def test_a_fresh_sheet_holds_no_answers(self, tmp_path, inputs):
        sheet = tmp_path / "sheet.md"
        write(sheet, inputs)
        assert review.kept(sheet) == ({}, {})  # travel tables and the like are never read as answers

    def test_answers_and_decisions_survive_a_rerun(self, tmp_path, inputs):
        sheet = tmp_path / "sheet.md"
        write(sheet, inputs)
        given = ["Only guests staying overnight", "phoned", "2027-01-15", "front desk"]
        answer(sheet, "galibore-nature-camp", FIRST, given)
        record = listed(inputs)["osm"]
        decide(sheet, record, "no: private, no booking")
        write(sheet, inputs)
        answers, decisions = review.kept(sheet)
        assert answers == {("galibore-nature-camp", "Question", FIRST): given}
        assert decisions == {record: "no: private, no booking"}

    def test_an_answer_for_a_lead_that_has_gone_stops_the_run(self, tmp_path, inputs):
        sheet = tmp_path / "sheet.md"
        write(sheet, inputs)
        answer(sheet, "galibore-nature-camp", FIRST, ["Yes", "phoned", "2027-01-15", "front desk"])
        before = sheet.read_text()
        with pytest.raises(RuntimeError, match="galibore-nature-camp, which are no longer leads"):
            write(sheet, inputs, leads=[lead for lead in inputs["leads"] if lead["id"] != "galibore-nature-camp"])
        assert sheet.read_text() == before

    def test_an_answer_to_a_question_no_longer_asked_stops_the_run(self, tmp_path, inputs):
        sheet = tmp_path / "sheet.md"
        write(sheet, inputs)
        answer(sheet, "k-gudi-wilderness-camp", FIRST, ["Yes", "phoned", "2027-01-15", "front desk"])
        sheet.write_text(sheet.read_text().replace(f"| {FIRST} | Yes", "| An older wording of the question | Yes"))
        with pytest.raises(RuntimeError, match="no longer asks: k-gudi-wilderness-camp: An older wording"):
            write(sheet, inputs)

    def test_a_decision_for_a_place_that_left_the_list_is_kept(self, tmp_path, inputs):
        sheet = tmp_path / "sheet.md"
        write(sheet, inputs)
        gone = listed(inputs)
        decide(sheet, gone["osm"], "no: closed down")
        for _ in range(2):  # and kept again on the run after
            write(sheet, inputs, candidates=[c for c in inputs["candidates"] if c is not gone])
            assert review.kept(sheet)[1] == {gone["osm"]: "no: closed down"}
        assert "### Decided earlier, no longer found" in sheet.read_text()

    def test_the_real_sheet_is_what_the_pipeline_writes_from_its_inputs(self, tmp_path, inputs):
        copy = tmp_path / "sheet.md"
        shutil.copy(SHEET, copy)
        write(copy, inputs)
        assert copy.read_text() == SHEET.read_text(), "run the leads step again"


# ---------------------------------------------------------------- the real sheet


def sections() -> dict[str, str]:
    parts = re.split(r"^<!-- lead: (.+?) -->$", SHEET.read_text(), flags=re.MULTILINE)
    return {lead: text.split("\n## ", 1)[0] for lead, text in zip(parts[1::2], parts[2::2])}


def filled() -> list[tuple[str, str, list[str]]]:
    answers, _ = review.kept(SHEET)
    return [(lead, first, cells) for (lead, table, first), cells in answers.items()]


class TestTheRealSheet:
    def test_every_lead_has_a_section_asking_every_question_in_place_checks(self):
        found = sections()
        assert list(found) == [lead.id for lead in REGION.leads]
        for lead, text in found.items():
            for question in [*review.bullets("Questions to ask"), *review.bullets("On a visit, also note")]:
                assert text.count(f"| {question} |") == 1, f"{lead}: {question}"

    def test_a_lead_inside_a_protected_area_is_flagged(self):
        """Galibore and Bheemeshwari are official camps inside the Cauvery Wildlife Sanctuary, as the map draws it."""
        data = {lead["id"]: lead for lead in json.loads(LEADS_FILE.read_text())["leads"]}
        for lead in ("galibore-nature-camp", "bheemeshwari-camp"):
            sanctuary = [f for f in data[lead]["screen"] if f["name"] == "Cauvery WLS"]
            assert sanctuary and sanctuary[0]["inside"] and sanctuary[0]["restricts"], lead
            assert f"Inside Cauvery WLS ([relation/9329112](https://www.openstreetmap.org/relation/9329112)), which the map marks as a " \
                   f"wildlife sanctuary: {RESTRICTED}." in sections()[lead]

    def test_answers_name_no_one_and_give_no_numbers(self):
        """Record the date and the person's role, never their name or number (docs/place-checks.md)."""
        for lead, question, cells in filled():
            for cell in cells:
                assert not re.search(r"\d{8,}", re.sub(r"[\s()+-]", "", cell)), f"{lead}, {question}: looks like a phone number"

    def test_each_answer_says_how_and_when_it_was_found(self):
        for lead, question, cells in filled():
            if len(cells) != 4 or not cells[0]:
                continue  # visit notes have no How column
            answer_, how, when, who = cells
            assert how in ("phoned", "visited") or how.startswith("https://"), f"{lead}, {question}: How is phoned, visited or a link"
            assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", when), f"{lead}, {question}: the date, as 2027-01-15"
            if how == "phoned":
                assert who, f"{lead}, {question}: the role of the person who answered, such as front desk"

    def test_decisions_are_lead_or_no_with_a_reason(self):
        for record, decision in review.kept(SHEET)[1].items():
            assert decision == "lead" or re.match(r"no\b.+", decision), f"{record}: write lead, or no and why"
