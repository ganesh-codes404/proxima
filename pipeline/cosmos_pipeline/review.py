"""The review sheet for phone calls: docs/reviews/<region>.md.

The pipeline writes everything except the answers. People write answers into its tables, and every run keeps them:
rows are matched by lead and question, and map candidates by their OpenStreetMap record. An answer whose lead or
question has gone stops the run, so nothing anyone wrote is ever dropped without a person deciding. The questions
come from docs/place-checks.md, so the sheet always asks what that guide asks.
"""

import re
from datetime import date
from pathlib import Path

from . import screen
from .settings import REPO, Region

GUIDE = REPO / "docs" / "place-checks.md"
SVG = "../../research/generated/{region}/horizon-leads.svg"
QUESTIONS = ("Question", "Answer", "How", "Date", "Who answered")
VISIT = ("Note", "What you saw", "Date")
CANDIDATE_HEAD = ("Place", "Kind", "Car, soonest", "Car, from the centre", "Town light", "Map screen", "Decision")
EARLIER = ("Record", "Decision")
WINDS = ("north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west")


def ours(sheet: Path, title: str) -> None:
    """Refuse to overwrite a sheet the pipeline did not write. Each of ours starts with its own title."""
    if sheet.exists() and sheet.read_text().split("\n", 1)[0] != title:
        raise RuntimeError(f"{sheet.relative_to(REPO)} was not written by this step, so it is left alone. "
                           f"Move it, or give the region another id, before running the step.")


def sheet_of(region: Region) -> tuple[Path, str]:
    """The leads step's review sheet and the title it starts with."""
    return REPO / "docs" / "reviews" / f"{region.id}.md", f"# {region.id.title()}: leads to check"


def bullets(heading: str) -> list[str]:
    """The bullets under a heading of docs/place-checks.md, each cut to its first sentence."""
    text = GUIDE.read_text()
    section = text.split(f"## {heading}\n", 1)[1].split("\n## ", 1)[0]
    return [line[2:].split(". ")[0].rstrip(".") for line in section.splitlines() if line.startswith("- ")]


def cells(line: str) -> list[str]:
    return [cell.strip() for cell in line.strip().strip("|").split("|")]


def row(values) -> str:
    return "| " + " | ".join(str(value).replace("|", "/").replace("\n", " ") for value in values) + " |"


def kept(sheet: Path) -> tuple[dict, dict]:
    """What people have written: answers by (lead, table, first cell), and decisions by OpenStreetMap record."""
    answers: dict[tuple[str, str, str], list[str]] = {}
    decisions: dict[str, str] = {}
    if not sheet.exists():
        return answers, decisions
    lead, table, previous = None, None, ""
    for line in sheet.read_text().splitlines():
        if line.startswith("<!-- lead: "):
            lead = line.removeprefix("<!-- lead: ").removesuffix(" -->").strip()
        elif line.startswith("## "):
            lead = None
        starts = line.startswith("|") and not previous.startswith("|")
        previous = line
        if not line.startswith("|"):
            table = None  # a table ends at the first line that is not one of its rows
            continue
        found = cells(line)
        if starts:  # a header row: only these tables hold what people write
            table = found[0] if tuple(found) in (QUESTIONS, VISIT, CANDIDATE_HEAD, EARLIER) else None
            continue
        if set("".join(found)) <= set("-: "):
            continue
        if table in ("Question", "Note") and lead and any(found[1:]):
            answers[(lead, table, found[0])] = found[1:]
        elif table in ("Place", "Record") and found[-1]:
            record = re.search(r"openstreetmap\.org/((?:node|way|relation)/\d+)", found[0])
            if record:
                decisions[record[1]] = found[-1]
    return answers, decisions


def toward(degrees: float) -> str:
    return WINDS[round(degrees / 45) % 8]


def drive(cell: dict | None) -> str:
    return "no route" if cell is None else f"{round(cell['minutes'])} min, {cell['km']:g} km"


def step(minutes: int | None, steps: list[int]) -> str:
    if minutes is None:
        return f"over {steps[-1] // 60} h"
    before = steps[steps.index(minutes) - 1] if steps.index(minutes) else 0
    return f"{before}–{minutes} min"


def short(flags: list[dict] | None) -> str:
    """A screen result in a few words, for tables."""
    if flags is None:
        return "no position"
    if not flags:
        return "nothing found"
    parts = []
    for flag in flags:
        name = flag["name"] or "unnamed land"
        parts.append(f"{'inside' if flag['inside'] else str(flag['edgeKm']) + ' km from'} {name} ({flag['kind']})")
    return "; ".join(parts)


def change_words(change: dict) -> str:
    years = f"in {change['toYear']} as in {change['fromYear']}"
    if change["verdict"] == "unclear":
        return f"Too little clear satellite data around it to tell whether it has brightened since {change['fromYear']}."
    if change["verdict"] == "may-have-brightened":
        return f"Satellite light around it was {change['ratio']:g} times as bright {years}: it may have brightened since the atlas."
    return f"Satellite light around it was {change['ratio']:g} times as bright {years}: no clear rise."


def glance(region: Region, lead: dict, travel: dict, dark: dict, horizon: dict) -> str:
    car = next(iter(region.modes))
    link = f"[{lead['name']}](#{anchor(lead['name'])})"
    if lead["at"] is None:
        return row([link, lead["kind"], "no position", "", "", "", ""])
    d, h = dark[lead["id"]], horizon[lead["id"]]
    since = {"may-have-brightened": f"may have brightened, ×{d['change']['ratio']:g}", "no-clear-rise": f"no clear rise, ×{d['change']['ratio']:g}",
             "unclear": "unclear"}[d["change"]["verdict"]]
    return row([link, lead["kind"], drive(travel["times"][car]["city-point"][lead["id"]]), f"{d['timesNatural']:g} × natural", since,
                f"{h['highest']['degrees']:g}°", short(lead["screen"])])


def anchor(heading: str) -> str:
    """GitHub's anchor for a heading."""
    return re.sub(r"[^\w\- ]", "", heading.lower()).replace(" ", "-")


def lead_section(region: Region, lead: dict, travel: dict, dark: dict, horizon: dict, origins: dict, questions: list[str],
                 notes: list[str], answers: dict) -> list[str]:
    read = date.fromisoformat(lead["read"]).strftime("%-d %B %Y") if lead["read"] else "on an unknown day"
    lines = [f"## {lead['name']}", "", f"<!-- lead: {lead['id']} -->", "",
             f"**Source:** [{lead['source'].split('/')[2]}]({lead['source']}) ({lead['found']}), read on {read}. It says: {lead['says']}", ""]
    if lead["at"] is None:
        lines += [f"**No map record yet,** so no travel times, darkness, horizon or map screen. Find the place on OpenStreetMap, set its "
                  f"`osm` in `pipeline/regions/{region.id}.toml` and run the pipeline again.", ""]
    else:
        at, record = lead["at"], lead["osm"]
        lines += [f"**Where:** {at['lat']}, {at['lon']}, from [{record}](https://www.openstreetmap.org/{record}). Check this is the place "
                  f"itself and not only something near it.", ""]
        lines += travel_lines(region, lead["id"], travel, origins)
        d = dark[lead["id"]]
        lines += [f"**Darkness:** artificial light {d['timesNatural']:g} times a natural sky's own glow, in the 2015 atlas: level {d['band']} "
                  f"of 5. {change_words(d['change'])}", ""]
        h = horizon[lead["id"]]
        south = max(h["degrees"][135:226])
        lines += [f"**Horizon:** the ground is {h['groundM']:g} m up. Land rises highest, {h['highest']['degrees']:g}° above level, "
                  f"toward {h['highest']['toward']}° ({toward(h['highest']['toward'])}), {h['highest']['km']:g} km away. Between south-east "
                  f"and south-west it rises up to {south:g}°. Read from a surface model, so trees and roofs count in part. "
                  f"[All round]({SVG.format(region=region.id)})", ""]
        if lead["beside"]:
            others = [f"{p['name'] or 'an unnamed ' + p['kind']} ({p['kind']}, [{p['osm']}](https://www.openstreetmap.org/{p['osm']}))"
                      for p in lead["beside"]]
            lines += [f"**Also on the map within {region.screen.same_place_m:g} m:** {'; '.join(others)}. Ask whether it is part of the "
                      f"same place.", ""]
        flags = lead["screen"]
        lines += ["**Map screen:**", ""]
        lines += [f"- {screen.words(flag)}" for flag in flags] or ["- Nothing found. The map's boundaries are incomplete, so ask anyway."]
        lines += [""]
    lines += ["### Questions to ask", "", row(QUESTIONS), row(["---"] * len(QUESTIONS))]
    lines += [row([q, *answers.pop((lead["id"], "Question", q), [""] * 4)]) for q in questions]
    lines += ["", "### On a visit", "", row(VISIT), row(["---"] * len(VISIT))]
    lines += [row([n, *answers.pop((lead["id"], "Note", n), [""] * 2)]) for n in notes]
    return lines + [""]


def travel_lines(region: Region, lead: str, travel: dict, origins: dict) -> list[str]:
    modes = list(region.modes)
    car = modes[0]
    times = {source: row_[lead] for source, row_ in travel["times"][car].items() if source != "city-point" and row_[lead]}
    nearest = min(times, key=lambda source: (times[source]["minutes"], source))
    farthest = max(times, key=lambda source: (times[source]["minutes"], source))
    head = ["From", *[mode.capitalize() for mode in modes]]
    lines = ["**Getting there,** on clear roads, so at least this long:", "", row(head), row(["---"] * len(head))]
    for label, source in (("The city's point", "city-point"), (f"Nearest starting point, {origins[nearest]['name']}", nearest),
                          (f"Farthest starting point, {origins[farthest]['name']}", farthest)):
        lines.append(row([label, *[drive(travel["times"][mode][source][lead]) for mode in modes]]))
    warning = travel["roadWarnings"].get(lead, {}).get(car, {})
    road = []
    if warning.get("trackKm"):
        road.append(f"{warning['trackKm']:g} km on tracks, whose speed the router cannot judge")
    if warning.get("unpavedKm"):
        road.append(f"{warning['unpavedKm']:g} km unpaved")
    if warning.get("limitedKm"):
        road.append(f"{warning['limitedKm']:g} km on roads the map limits ({', '.join(warning['limitedBy'])})")
    lines += ["", f"By car from the city's point: {'; '.join(road)}. Ask about this road." if road else "By car from the city's point: no tracks, unpaved or limited roads on the map.", ""]
    return lines


def candidate_rows(candidates: list[dict], steps: list[int], decisions: dict) -> list[str]:
    lines = [row(CANDIDATE_HEAD), row(["---"] * len(CANDIDATE_HEAD))]
    for c in candidates:
        kind = c["kind"] if len(c["members"]) == 1 else f"{c['kind']}, {len(c['members'])} on the map within 500 m"
        lines.append(row([f"[{c['name']}](https://www.openstreetmap.org/{c['osm']})", kind, step(c["car"]["soonest"], steps),
                          step(c["car"]["centre"], steps), f"{c['timesNatural']:g} ×", short(c["screen"]), decisions.pop(c["osm"], "")]))
    return lines


def write(sheet: Path, region: Region, leads: list[dict], candidates: list[dict], left_out: dict, travel: dict, dark: dict,
          horizon: dict, reach) -> None:
    answers, decisions = kept(sheet)
    questions, notes = bullets("Questions to ask"), bullets("On a visit, also note")
    unknown = sorted({lead for lead, _, _ in answers} - {lead["id"] for lead in leads})
    if unknown:
        raise RuntimeError(f"{sheet.name} has answers for {', '.join(unknown)}, which are no longer leads. Move them by hand first.")
    origins = reach.origins
    city = region.id.title()
    stays = [c for c in candidates if c["tag"] not in ("viewpoint", "peak")]
    viewpoints = [c for c in candidates if c["tag"] == "viewpoint"]
    peaks = [c for c in candidates if c["tag"] == "peak"]
    steps = reach.minutes
    inside = [lead["name"] for lead in leads if lead["screen"] and any(f["inside"] and f["restricts"] for f in lead["screen"])]

    title = sheet_of(region)[1]
    ours(sheet, title)
    lines = [title, "",
             f"Made by the pipeline: `cd pipeline && uv run python -m cosmos_pipeline {region.id} leads`. Write your answers in the tables. "
             f"Every run keeps them.", "",
             "**Leads, not destinations.** Nothing here is confirmed, and nothing here reaches the app. A lead becomes a destination only "
             "through the steps in [place-checks.md](../place-checks.md): a call or visit, then a second review.", "",
             "## How to use this sheet", "",
             "1. Call, using each lead's questions. Open its source first: the number to call is there.",
             "2. For each answer, write how you know it: `phoned`, `visited`, or the link to an official page. Add the date, as "
             "`2027-01-15`, and the role of the person who answered, such as `front desk` or `range forest officer`. "
             "**Never their name or number.**",
             "3. Ask about the map screen. Its boundaries come from OpenStreetMap and are often approximate.",
             f"4. When a place passes, add it to `src/content/destinations/{region.id}.ts` as a draft, as the Hyderabad places are, "
             "and ask someone else to review the evidence.", "",
             "A tent, a room or a campfire does not prove that guests may watch the sky late at night. Ask.", ""]
    if inside:
        lines += [f"**{len(inside)} of the leads are inside a protected area or reserved forest on the map:** {'; '.join(inside)}. Each has "
                  "an official source, so visitors may still be allowed. Ask what they may do after dark, and where.", ""]
    lines += ["## The leads at a glance", "",
              row(["Lead", "Kind", "Car from the city's point", "Town light, 2015", "Since 2014", "Highest land", "Map screen"]),
              row(["---"] * 7)]
    lines += [glance(region, lead, travel, dark, horizon) for lead in leads]
    lines += ["", "Town light is the 2015 atlas's artificial glow overhead, compared with a natural sky's own. Since 2014 compares "
              "satellite light around each place, which only says whether it may have brightened. Highest land is the steepest angle up "
              "to the land in any direction. Drive times are for clear roads, so real trips take longer.", ""]
    for lead in leads:
        lines += lead_section(region, lead, travel, dark, horizon, origins, questions, notes, answers)
    if answers:
        lost = sorted(f"{lead}: {first}" for lead, _, first in answers)
        raise RuntimeError(f"{sheet.name} has answers to questions the sheet no longer asks: {'; '.join(lost)}. Move them by hand first.")

    lines += ["## People who could help", "", "Contacts, not places. Ask where they observe, and whether the public may be there at night.", ""]
    for club in region.clubs:
        lines += [f"- **[{club.name}]({club.url})**, read on {date.fromisoformat(club.read).strftime('%-d %B %Y')}. {club.says} Ask: {club.ask}"]
    lines += ["", "## Found on the map: check at a desk first", "",
              f"OpenStreetMap places tagged as somewhere to stay, a viewpoint, a peak or an observatory, at atlas level "
              f"{region.screen.darkest_band} or darker and within {region.extent_minutes // 60} hours by car of at least one starting point. "
              f"The map says nothing about who runs them or whether anyone may be there at night, so each needs an official page or a "
              f"call before it can become a lead.", "",
              f"Car times are the travel step's 15-minute steps: soonest from any starting point, and from {origins[reach.centre]['name']}, "
              f"the starting point nearest the city's point. Places to stay within {region.screen.same_place_m:g} m of one another count "
              f"as one. Left out: {left_out['leads']} at a lead, {left_out['military']} on military land, {left_out['unnamed']} with no name.", "",
              "Write a decision in the last column: `lead`, then add it to the region file with its official page, or `no` and why. "
              "Decisions are kept.", "",
              f"### Places to stay ({len(stays)})", ""]
    lines += candidate_rows(stays, steps, decisions)
    lines += ["", f"### Viewpoints ({len(viewpoints)})", "", "Public places with nobody to call: look for an official page saying whether "
              "anyone may be there at night.", ""]
    lines += candidate_rows(viewpoints, steps, decisions)
    lines += ["", f"### Peaks ({len(peaks)})", "",
              f"Listed in [leads.json](../../research/generated/{region.id}/leads.json) only. A peak has nobody to call and usually no "
              f"road, so it is a lead only if an official page invites visitors at night.", ""]
    if decisions:
        lines += ["### Decided earlier, no longer found", "", "These records have left the list, because the map changed or a setting "
                  "did. The decisions are kept here.", "", row(["Record", "Decision"]), row(["---", "---"])]
        lines += [row([f"[{record}](https://www.openstreetmap.org/{record})", decision]) for record, decision in sorted(decisions.items())]
        lines += [""]
    sheet.write_text("\n".join(lines).rstrip("\n") + "\n")
