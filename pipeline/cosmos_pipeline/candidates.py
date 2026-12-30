"""Leads and map candidates, screened, and the review sheet for phone calls.

Leads are the region file's [[leads]]: places with an official source, worth a call. Map candidates are places
OpenStreetMap tags as a camp site, guest house, chalet, hut, viewpoint, peak or observatory, at the region's darkest
atlas levels and within the map's reach by car, for a person to look at before anything else. Neither is a
destination and neither reaches the app (decision D7): both are written to research/generated/ and the review sheet.
See docs/CITY_INTELLIGENCE.md section 7 and docs/place-checks.md.

The map's reach is read from the reachable areas the travel step made, so a candidate's drive time is the 15-minute
step whose area holds it, from the starting point that reaches it soonest. Those areas are smoothed, so near an
edge the step can be one out either way.
"""

import glob
import json
from datetime import date
from pathlib import Path

from shapely import MultiPolygon, Point, Polygon, STRtree, prepare

from . import darkness, osm, review, screen, skyglow
from .closures import decode
from .geo import km_between
from .provenance import Ledger, write_json
from .settings import Region

# OpenStreetMap tags for leads, as CITY_INTELLIGENCE.md section 7 lists them, and how the sheet names each.
STAYS = {"camp_site": "camp site", "guest_house": "guest house", "chalet": "chalet", "alpine_hut": "hut", "wilderness_hut": "hut"}
OPEN = {"viewpoint": "viewpoint", "peak": "peak"}
TAGS = {**STAYS, **OPEN, "observatory": "observatory"}
FILTERS = ("nwr/tourism=camp_site,guest_house,chalet,alpine_hut,wilderness_hut,viewpoint", "n/natural=peak", "nwr/man_made=observatory")


def tag_of(tags: dict) -> str | None:
    for key in ("tourism", "natural", "man_made"):
        if tags.get(key) in TAGS:
            return tags[key]
    return None


class Reach:
    """The travel step's reachable areas by car, for every starting point."""

    def __init__(self, region: Region):
        data = json.loads((region.content / "region.json").read_text())
        self.origins = {o["id"]: o for o in data["origins"]}
        car = next(iter(region.modes))
        self.areas: dict[str, list] = {}
        for path in sorted(glob.glob(str(region.content / "travel" / "*.json"))):
            travel = json.loads(Path(path).read_text())
            self.minutes = travel["minutes"]
            for origin, modes in travel["reach"].items():
                self.areas[origin] = [area(step) for step in modes[car]]
        for steps in self.areas.values():
            for step in steps:
                prepare(step)
        self.centre = min(self.origins.values(), key=lambda o: (km_between((o["at"]["lat"], o["at"]["lon"]), region.reference), o["id"]))["id"]

    def step(self, origin: str, point: Point) -> int | None:
        return next((minutes for minutes, step in zip(self.minutes, self.areas[origin]) if step.contains(point)), None)

    def at(self, lat: float, lon: float) -> dict | None:
        """The soonest step from any starting point, which one that is, and the step from the centre. None if out of reach."""
        point = Point(lon, lat)
        steps = {origin: self.step(origin, point) for origin in sorted(self.areas)}
        reached = {origin: minutes for origin, minutes in steps.items() if minutes is not None}
        if not reached:
            return None
        soonest = min(reached, key=lambda origin: (reached[origin], origin))
        return {"soonest": reached[soonest], "from": soonest, "centre": steps[self.centre]}


def area(pieces: list) -> MultiPolygon:
    rings = lambda piece: [[(lon, lat) for lat, lon in decode(ring, precision=3)] for ring in piece]
    return MultiPolygon([Polygon(r[0], r[1:]) for r in map(rings, pieces)])


def same_places(found: list[dict], metres: float) -> list[list[dict]]:
    """Places to stay that lie within `metres` of one another, joined into groups: many resorts map each cottage."""
    points = [Point(f["at"]["lon"], f["at"]["lat"]) for f in found]
    tree = STRtree(points)
    parent = list(range(len(found)))

    def root(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    degrees = metres / 1000 / 111.2 * 1.1  # a little wider than needed, then measured properly
    for i, point in enumerate(points):
        for j in tree.query(point.buffer(degrees)):
            j = int(j)
            if j > i and km_between((found[i]["at"]["lat"], found[i]["at"]["lon"]), (found[j]["at"]["lat"], found[j]["at"]["lon"])) * 1000 <= metres:
                parent[root(j)] = root(i)
    groups: dict[int, list[dict]] = {}
    for i, f in enumerate(found):
        groups.setdefault(root(i), []).append(f)
    return [sorted(group, key=lambda f: osm_order(f["osm"])) for group in groups.values()]


def osm_order(record: str) -> tuple[str, int]:
    kind, number = record.split("/")
    return kind, int(number)


def representative(group: list[dict]) -> dict:
    """The group's most common name, preferring one with letters in it, at its first member with that name."""
    names = [f["name"] for f in group]
    name = max(sorted(set(names)), key=lambda n: (names.count(n), any(c.isalpha() for c in n)))
    first = next(f for f in group if f["name"] == name)
    return {**first, "members": [f["osm"] for f in group]}


def find_candidates(region: Region, pbf: Path, reach: Reach, atlas: darkness.Atlas, screening: screen.Screen,
                    lead_positions: dict[str, tuple[float, float]], lead_records: set[str]) -> tuple[list[dict], dict, dict]:
    """Map candidates, how many were left out and why, and the places beside each lead, which its call can ask about."""
    found, left_out, beside = [], {"military": 0, "leads": 0, "unnamed": 0}, {}
    for feature in osm.features(pbf, *FILTERS, name="lead-tags", kinds="point,polygon"):
        tag = tag_of(feature["properties"])
        if not tag:
            continue
        shape = osm.geometry(feature)
        point = shape if shape.geom_type == "Point" else shape.representative_point()
        lat, lon = round(point.y, 5), round(point.x, 5)
        travel = reach.at(lat, lon)
        if travel is None:
            continue
        dark = darkness.darkness_at(atlas, lat, lon)
        if dark["band"] > region.screen.darkest_band:
            continue
        if feature["osm"] in lead_records:
            left_out["leads"] += 1
            continue
        close = sorted(lead for lead, at in lead_positions.items() if km_between((lat, lon), at) * 1000 <= region.screen.same_place_m)
        if close:
            left_out["leads"] += 1
            for lead in close:
                beside.setdefault(lead, []).append({"osm": feature["osm"], "name": feature["properties"].get("name"), "kind": TAGS[tag]})
            continue
        flags = screening.flags(lat, lon)
        if any(flag["kind"] == "military land" and flag["inside"] for flag in flags):
            left_out["military"] += 1
            continue
        name = feature["properties"].get("name")
        if not name:
            left_out["unnamed"] += 1
            continue
        found.append({"osm": feature["osm"], "name": name, "kind": TAGS[tag], "tag": tag, "at": {"lat": lat, "lon": lon},
                      "car": travel, **dark, "screen": flags})
    stays = [f for f in found if f["tag"] in STAYS]
    others = [f for f in found if f["tag"] not in STAYS]
    joined = [representative(group) for group in same_places(stays, region.screen.same_place_m)]
    candidates = sorted(joined + [{**f, "members": [f["osm"]]} for f in others],
                        key=lambda f: (f["car"]["soonest"], f["timesNatural"], osm_order(f["osm"])))
    return candidates, left_out, {lead: sorted(places, key=lambda p: osm_order(p["osm"])) for lead, places in sorted(beside.items())}


def make_leads(region: Region, pbf: Path, ledger: Ledger) -> None:
    sheet, title = review.sheet_of(region)
    review.ours(sheet, title)  # before any work, so a refusal leaves nothing half-written
    research = region.research
    travel = json.loads((research / "travel-to-leads.json").read_text())
    dark = {lead["id"]: lead for lead in json.loads((research / "darkness-leads.json").read_text())["leads"]}
    horizon = {lead["id"]: lead for lead in json.loads((research / "horizon-leads.json").read_text())["leads"]}
    positions = {lead["id"]: (lead["at"]["lat"], lead["at"]["lon"]) for lead in travel["leads"] if lead["at"]}
    for lead in region.leads:
        missing = [name for name, data in (("travel", positions), ("darkness", dark), ("horizon", horizon)) if (lead.osm or lead.at) and lead.id not in data]
        if missing:
            raise RuntimeError(f"{lead.id} has a position but no {' or '.join(missing)} yet: run those steps first")

    screening = screen.Screen(screen.load_areas(pbf), region.screen.near_km)
    atlas = skyglow.open_glow(ledger)  # the 2025 sky glow, read like the atlas
    reach = Reach(region)
    try:
        candidates, left_out, beside = find_candidates(region, pbf, reach, atlas, screening, positions, {l.osm for l in region.leads if l.osm})
    finally:
        atlas.close()

    leads = [{"id": lead.id, "name": lead.name, "found": lead.found, "kind": lead.kind, "source": lead.source, "read": lead.read,
              "says": lead.says, "osm": lead.osm,
              "at": None if lead.id not in positions else {"lat": positions[lead.id][0], "lon": positions[lead.id][1]},
              "screen": None if lead.id not in positions else screening.flags(*positions[lead.id]),
              "beside": beside.get(lead.id, [])}
             for lead in region.leads]
    path = research / "leads.json"
    write_json(path, {
        **ledger.header("roads", "routing", "sky-brightness"),
        "note": "Leads and map candidates, not destinations: nothing about them is confirmed. Never read by the app.",
        "screenMethod": screen_method(region),
        "candidatesMethod": candidates_method(region, reach),
        "leads": leads,
        "candidates": candidates,
        "leftOut": left_out,
    })
    ledger.output(path)
    review.write(sheet, region, leads, candidates, left_out, travel, dark, horizon, reach)
    ledger.command("leads", f"uv run python -m cosmos_pipeline {region.id} leads", f"run on {date.today().isoformat()}")
    print(f"{len(leads)} leads, {sum(1 for l in leads if l['screen'] and any(f['inside'] for f in l['screen']))} inside an area the map screens; "
          f"{len(candidates)} map candidates; left out {left_out}")


def screen_method(region: Region) -> str:
    return (f"OpenStreetMap areas tagged boundary=protected_area or national_park, leisure=nature_reserve, landuse=military or military, "
            f"and forests the map names as reserved or state forests. Each area is judged by its own tags. A place is flagged if it is inside "
            f"one, or within {region.screen.near_km:g} km of the edge of one that restricts visits. The map's boundaries are drawn by hand and "
            f"some areas are missing, so no flag never means a place is outside every protected area.")


def candidates_method(region: Region, reach: Reach) -> str:
    return (f"OpenStreetMap features tagged {', '.join(sorted(TAGS))}, within {region.extent_minutes} minutes by car of at least one starting "
            f"point by the travel step's reachable areas, and at atlas level {region.screen.darkest_band} or darker. Places on military "
            f"land, places within {region.screen.same_place_m:g} m of a lead, and places with no name are left out. Places to stay within "
            f"{region.screen.same_place_m:g} m of one another count as one. 'centre' is the step from {reach.origins[reach.centre]['name']}, "
            f"the starting point nearest the city's point.")
