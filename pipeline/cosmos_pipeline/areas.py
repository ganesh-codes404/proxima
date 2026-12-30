"""Dark areas: where the sky is darkest within each trip, for a plan when no checked place will do (Phase 11).

For every starting point, way of travelling and longest trip in LIMITS, the darkest square of the darkness grid (about
5.5 km a side) whose middle a trip of that length reaches on clear roads, judged by the median of the 2025 sky glow
(skyglow.py) in the cells inside it. An area is never a place to stop: nobody has checked anything in it, and the app says so.

A square is left out when its middle, or the road its trip ends on, is inside land the map marks as protected,
military or reserved forest (screen.py), or within the screen's near_km of its edge, or when no road comes within
SNAP_KM of its middle. Map boundaries are approximate, so restricted land within NEARBY_KM of an area's middle or
road is named beside it. Where a square other choices already use is nearly as dark (ALIKE), it is preferred, so
fewer areas need a forecast. Trips stay shorter than STAY_FROM, because longer ones need a confirmed overnight stay
(decision D8), and an area has none.
See docs/PLANNING_ENGINE.md section 15 and the decision of 29 December 2026 in docs/decisions.md.
"""

import json
import math
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

import numpy as np
from shapely import STRtree
from shapely.geometry import MultiPolygon, Point, Polygon

from . import darkness, review, screen, skyglow
from .closures import closure_roads, route
from .closures import decode as decode_shape
from .geo import Flat, km_between, to_flat
from .osm import features, geometry
from .provenance import Ledger, write_json
from .settings import REPO, Mode, Region
from .travel import ACCESS_KEYS, access_rule, way_tags
from .trips import built_up, record
from .valhalla import THREADS, Client, RoutingError

SIDE = darkness.SIDE  # atlas cells along a side. The squares are the darkness grid's, so each has its own change since 2014
LIMITS = (45, 90, 180)  # minutes: the app's longest-trip choices up to a trip that needs a stay (DEFAULT_ZONES)
STAY_FROM = 180  # minutes, the app's PLAN_RULES.travel.stayFrom. An area's trip is always shorter
TOP = 4  # squares routed at a time for each choice, darkest first
ROUNDS = 6  # then give up on that choice: no area for it
SNAP_KM = 2.0  # the road a trip ends on is at most this far from the square's middle
NEARBY_KM = 4.0  # restricted land this close to an area's middle or road is named beside it
ALIKE = 0.1  # a square at most 10% brighter than the darkest counts as nearly as dark, by judgement
NAMED_FROM = ("town", "village")  # the kinds of place that name an area


# ---------------------------------------------------------------- the squares


def square_id(south: float, west: float) -> str:
    """area-1710-7805 is the square from about 17.10° to 17.15° N and 78.05° to 78.10° E."""
    return f"area-{round(south * 100)}-{round(west * 100)}"


def darkness_of(square: dict) -> float:
    """What areas are chosen by: the middle of the two models, or the sky glow alone without a second."""
    return square.get("middle", square["brightness"])


def squares(values: np.ndarray, layout: dict, second: np.ndarray | None = None) -> list[dict]:
    """Every square of the darkness grid with an atlas value in each of its cells, and the median of those values. With
    the second model's values, its median too, and the middle of the two on a log scale, by which areas are chosen."""
    rows, columns = values.shape[0] // SIDE, values.shape[1] // SIDE
    if (rows * SIDE, columns * SIDE) != values.shape:
        raise ValueError("The darkness grid is not a whole number of squares")
    size = SIDE * layout["cell"]
    to_blocks = lambda a: a.reshape(rows, SIDE, columns, SIDE).swapaxes(1, 2).reshape(rows, columns, SIDE * SIDE)  # noqa: E731
    blocks = to_blocks(values)
    second_blocks = None if second is None else to_blocks(second)
    found = []
    for i in range(rows):
        for j in range(columns):
            block = blocks[i, j]
            if not (block >= 0).all():
                continue
            north, west = layout["north"] - i * size, layout["west"] + j * size
            south, east = north - size, west + size
            found.append({"id": square_id(south, west), "row": i, "column": j, "at": (round(north - size / 2, 6), round(west + size / 2, 6)),
                          "box": {key: round(value, 6) for key, value in (("west", west), ("south", south), ("east", east), ("north", north))},
                          "brightness": float(np.median(block))})
            if second_blocks is not None:
                found[-1]["second"] = float(np.median(second_blocks[i, j]))
            found[-1]["middle"] = math.sqrt(found[-1]["brightness"] * max(found[-1].get("second", found[-1]["brightness"]), 1e-9))
    return found


# ---------------------------------------------------------------- the reachable areas, read back from the travel files


def decode(text: str, precision: int = 3) -> list[tuple[float, float]]:
    """An encoded polyline as (lat, lon) points: the reverse of travel.encode."""
    factor, points, index, lat, lon = 10**precision, [], 0, 0, 0
    while index < len(text):
        values = []
        for _ in range(2):
            result = shift = 0
            while True:
                byte = ord(text[index]) - 63
                index += 1
                result |= (byte & 0x1F) << shift
                shift += 5
                if byte < 0x20:
                    break
            values.append(~(result >> 1) if result & 1 else result >> 1)
        lat, lon = lat + values[0], lon + values[1]
        points.append((lat / factor, lon / factor))
    return points


def area_shape(pieces: list[list[str]]) -> MultiPolygon:
    """One reachable area, as the travel file holds it: pieces of rings, the outline first, then holes."""
    polygons = []
    for rings in pieces:
        outline, *holes = [[(lon, lat) for lat, lon in decode(ring)] for ring in rings]
        polygons.append(Polygon(outline, holes))
    return MultiPolygon(polygons)


def reachable(region: Region) -> tuple[dict[str, dict[str, list[MultiPolygon]]], dict[str, Path]]:
    """reach[origin][mode] for every starting point, one area for each of the region's steps, and each origin's file."""
    reach, files = {}, {}
    for path in sorted((region.content / "travel").glob("*.json")):
        data = json.loads(path.read_text())
        if data["minutes"] != list(region.minutes):
            raise RuntimeError(f"{path.relative_to(REPO)} has other steps than the region's: run the travel step again")
        for origin, modes in data["reach"].items():
            reach[origin] = {mode: [area_shape(area) for area in areas] for mode, areas in modes.items()}
            files[origin] = path
    return reach, files


# ---------------------------------------------------------------- names


def place_names(pbf: Path) -> tuple[STRtree, list[tuple[float, float, str]]]:
    named = []
    for feature in features(pbf, f"n/place={','.join(NAMED_FROM)}", name="area-names", kinds="point"):
        props = feature["properties"]
        name = (props.get("name:en") or props.get("name") or "").strip()
        if name and props.get("place") in NAMED_FROM:
            point = geometry(feature)
            named.append((point.y, point.x, name))
    named.sort()
    return STRtree([Point(lon, lat) for lat, lon, _ in named]), named


def nearest_name(tree: STRtree, named: list[tuple[float, float, str]], at: tuple[float, float]) -> dict:
    """The nearest town or village, and how far it is. Degrees of longitude are a little shorter, so check a few."""
    lat, lon = at
    index = tree.nearest(Point(lon, lat))
    first = km_between(at, named[index][:2])
    reach = first / 100 + 0.01
    nearby = tree.query(Point(lon, lat).buffer(reach * 1.1))
    best = min(nearby, key=lambda i: (km_between(at, named[i][:2]), named[i][2]))
    return {"name": named[best][2], "km": round(km_between(at, named[best][:2]), 1)}


# ---------------------------------------------------------------- routing


def quick_trip(client: Client, start: tuple[float, float], end: tuple[float, float], mode: Mode) -> dict | None:
    """Minutes, and the point the trip ends on, from one /route call. None when there is no way."""
    body = {"locations": [{"lat": start[0], "lon": start[1]}, {"lat": end[0], "lon": end[1]}], **mode.request(), "units": "kilometers",
            "directions_type": "none"}
    try:
        trip = client.post("route", body)["trip"]
    except RoutingError:
        return None
    last = decode_shape(trip["legs"][-1]["shape"])[-1]
    return {"minutes": round(trip["summary"]["time"] / 60, 1), "end": (round(last[0], 5), round(last[1], 5))}


def restricted_at(found: screen.Screen, at: tuple[float, float], near_km: float) -> bool:
    """Inside restricted land, or this close to its edge."""
    return any(flag["restricts"] and (flag["inside"] or flag["edgeKm"] <= near_km) for flag in found.flags(*at))


def choose(region: Region, origins: list[dict], reach: dict, usable: list[dict], client: Client, fence: screen.Screen) -> dict:
    """chosen[origin][mode][limit] = (square id, quick trip): the darkest square a trip within the limit reaches.

    Then each choice moves to the square most used by others among those it reaches that are nearly as dark."""
    tree = STRtree([Point(s["at"][1], s["at"][0]) for s in usable])
    order: dict[tuple[str, str, int], list[int]] = {}
    for origin in origins:
        start = (origin["at"]["lat"], origin["at"]["lon"])
        for name in region.modes:
            for limit in LIMITS:
                area = reach[origin["id"]][name][region.minutes.index(limit)]
                inside = tree.query(area, predicate="contains")
                order[(origin["id"], name, limit)] = sorted(
                    (int(i) for i in inside), key=lambda i: (darkness_of(usable[i]), km_between(start, usable[i]["at"]), usable[i]["id"]))

    starts = {o["id"]: (o["at"]["lat"], o["at"]["lon"]) for o in origins}
    trips: dict[tuple[str, str, int], dict | None] = {}
    valid: dict[tuple[str, str, int], list[int]] = {}
    open_choices = set(order)
    for round_ in range(ROUNDS):
        wanted = sorted({(o, n, i) for (o, n, limit) in open_choices for i in order[(o, n, limit)][round_ * TOP:(round_ + 1) * TOP]} - set(trips))
        with ThreadPoolExecutor(THREADS) as pool:
            found = list(pool.map(lambda job: quick_trip(client, starts[job[0]], usable[job[2]]["at"], region.modes[job[1]]), wanted))
        trips.update(zip(wanted, found))
        for key in sorted(open_choices):
            origin, name, limit = key
            valid[key] = [i for i in order[key][:(round_ + 1) * TOP] if (trip := trips.get((origin, name, i)))
                          and trip["minutes"] <= limit and trip["minutes"] < STAY_FROM and km_between(trip["end"], usable[i]["at"]) <= SNAP_KM
                          and not restricted_at(fence, trip["end"], region.screen.near_km)]
            if valid[key]:
                open_choices.discard(key)
        if not open_choices:
            break

    used: dict[int, int] = {}
    for key, found in valid.items():
        if found:
            used[found[0]] = used.get(found[0], 0) + 1
    chosen: dict = {}
    for key in sorted(valid):
        if not valid[key]:
            continue
        darkest = darkness_of(usable[valid[key][0]])
        alike = [i for i in valid[key] if darkness_of(usable[i]) <= darkest * (1 + ALIKE)]
        pick = min(alike, key=lambda i: (-used.get(i, 0), darkness_of(usable[i]), usable[i]["id"]))
        origin, name, limit = key
        chosen.setdefault(origin, {}).setdefault(name, {})[limit] = (usable[pick]["id"], trips[(origin, name, pick)])
    return chosen


# ---------------------------------------------------------------- the step


def make_areas(region: Region, pbf: Path, client: Client, ledger: Ledger) -> None:
    region_data = json.loads((region.content / "region.json").read_text())
    origins, box = region_data["origins"], region_data["mapBox"]
    grid = json.loads((region.content / "darkness.json").read_text()).get("grid")
    atlas, second = skyglow.open_glow(ledger), skyglow.open_second(ledger)
    try:
        layout = darkness.grid_layout(atlas, box)
        if not grid or (grid["west"], grid["north"], grid["rows"], grid["columns"]) != (layout["west"], layout["north"], layout["rows"], layout["columns"]):
            raise RuntimeError("The darkness grid is missing or for another map area: run the darkness step first")
        every = squares(darkness.atlas_window(atlas, layout), layout, darkness.atlas_window(second, layout))
    finally:
        atlas.close()
        second.close()
    change = darkness.read_change(region.content / grid["file"], grid)
    fence = screen.Screen([area for area in screen.load_areas(pbf) if area.restricts], NEARBY_KM)
    usable = [s for s in every if not restricted_at(fence, s["at"], region.screen.near_km)]
    reach, files = reachable(region)
    missing = [o["id"] for o in origins if o["id"] not in reach]
    if missing:
        raise RuntimeError(f"No reachable areas for {', '.join(missing)}: run the travel step again")

    chosen = choose(region, origins, reach, usable, client, fence)
    by_id = {s["id"]: s for s in usable}

    # Full trips, with the route and what the map says on the way, for each chosen square from each starting point.
    jobs = sorted({(origin, name, chosen[origin][name][limit][0]) for origin in chosen for name in chosen[origin] for limit in chosen[origin][name]})
    starts = {o["id"]: (o["at"]["lat"], o["at"]["lon"]) for o in origins}
    with ThreadPoolExecutor(THREADS) as pool:
        full = list(pool.map(lambda job: route(client, starts[job[0]], by_id[job[2]]["at"], region.modes[job[1]].request()), jobs))
    tags = way_tags(pbf, {way for trip in full if trip for way in trip["ways"]})
    roads = closure_roads(pbf)
    flat = Flat(*region.reference)
    city = to_flat(flat, built_up(region))
    records, ends = {}, {}
    for (origin, name, square), trip in zip(jobs, full):
        if trip is None:
            raise RuntimeError(f"Valhalla found a quick trip from {origin} to {square} but no full one")
        mode = region.modes[name]
        rules = {way: access_rule(tags.get(way, {}), ACCESS_KEYS[mode.costing]) for way in trip["ways"]}
        records[(origin, name, square)] = record(trip, city, flat, roads, mode, rules)
        ends.setdefault(square, []).append((round(trip["shape"][-1][0], 5), round(trip["shape"][-1][1], 5)))

    tree, named = place_names(pbf)
    areas = {}
    for square in sorted({job[2] for job in jobs}):
        s = by_id[square]
        road = min(ends[square], key=lambda end: (km_between(end, s["at"]), end))
        cautions = {}
        for at in (s["at"], road):
            for flag in fence.flags(*at):
                if flag["restricts"] and not flag["inside"]:
                    known = cautions.get(flag["osm"])
                    if not known or flag["edgeKm"] < known["km"]:
                        cautions[flag["osm"]] = {"name": flag["name"], "kind": flag["kind"], "km": flag["edgeKm"]}
        found_change = change.get((s["row"], s["column"]))
        areas[square] = {
            "near": nearest_name(tree, named, s["at"]),
            "at": {"lat": s["at"][0], "lon": s["at"][1]},
            "road": {"lat": road[0], "lon": road[1]},
            "box": s["box"],
            "darkness": {**darkness.darkness_at_value(s["brightness"], s.get("second")),
                         "change": None if found_change is None else {"fromYear": region.change.from_year, "toYear": region.change.to_year, **found_change}},
            "cautions": sorted(cautions.values(), key=lambda c: (c["km"], c["name"] or "")),
        }

    layers = ["sky-brightness", *(["night-lights"] if grid["change"]["worked"] else []), "second-model", "roads", "routing", "speed-limits", "settlement"]
    method = {
        "areas": f"For each starting point, way of travelling and longest trip of {', '.join(str(m) for m in LIMITS)} minutes, the darkest square of the darkness grid "
                 f"(6 by 6 atlas cells, about 5.5 km a side) whose middle a trip of that length reaches on clear roads, always under {STAY_FROM} minutes, "
                 f"by the middle, on a log scale, of the median of its 36 cells by each model: the 2025 sky glow and Hotham's rule on 2025 light. A square other choices also use is taken instead when it is at most {ALIKE:.0%} brighter, "
                 f"so fewer areas need a forecast. Left out: squares whose middle, or the road the trip ends on, is inside land OpenStreetMap marks "
                 f"as protected, military or reserved forest, or within {region.screen.near_km:g} km of its edge (pipeline/cosmos_pipeline/screen.py), "
                 f"and squares with no road within {SNAP_KM:g} km of their middle. An area is not a place to stop: nothing in it has been checked.",
        "near": "The nearest place OpenStreetMap tags town or village to the middle of the square, and how far it is in km.",
        "road": "Where the trips end: the road nearest the middle of the square that Valhalla routes to.",
        "darkness": "The median 2025 sky glow of the square, as darkness.json gives a destination's, with the second model's median and the growth since 2014 at the middle of the square.",
        "cautions": f"Restricted land OpenStreetMap marks within {NEARBY_KM:g} km of the middle or the road: kind as in screen.py, km to its edge. "
                    "Map boundaries are approximate, and some areas are missing.",
    }
    write_json(region.content / "areas.json", {**ledger.header(*layers), "method": method, "limits": list(LIMITS), "areas": areas})
    ledger.output(region.content / "areas.json")

    for path in sorted(set(files.values())):
        data = json.loads(path.read_text())
        data["areas"] = {
            origin: {name: [{"within": [limit for limit in LIMITS if chosen[origin][name].get(limit, (None,))[0] == square], "area": square,
                             **records[(origin, name, square)]}
                            for square in sorted({chosen[origin][name][limit][0] for limit in chosen[origin][name]},
                                                 key=lambda sq: min(limit for limit in chosen[origin][name] if chosen[origin][name][limit][0] == sq))]
                     for name in sorted(chosen.get(origin, {}))}
            for origin in sorted(data["reach"])
        }
        write_json(path, data)
        ledger.output(path)

    write_sheet(region, origins, chosen, areas, records)
    unreached = sorted(f"{o}/{n}/{limit}" for o in reach for n in region.modes for limit in LIMITS if limit not in chosen.get(o, {}).get(n, {}))
    print(f"{len(areas)} dark areas from {len(usable)} usable squares of {len(every)}; no area for {len(unreached)} choices"
          + (f": {', '.join(unreached[:8])}{'…' if len(unreached) > 8 else ''}" if unreached else ""))
    ledger.command("areas", f"uv run python -m cosmos_pipeline {region.id} areas",
                   f"run on {date.today().isoformat()}; Valhalla /route and /trace_attributes from every starting point to candidate squares")


# ---------------------------------------------------------------- the review sheet


def sheet_of(region: Region) -> tuple[Path, str]:
    return REPO / "docs" / "reviews" / f"{region.id}-areas.md", f"# {region.id.title()}: dark areas to look over"


def write_sheet(region: Region, origins: list[dict], chosen: dict, areas: dict, records: dict) -> None:
    path, title = sheet_of(region)
    review.ours(path, title)
    named = {o["id"]: o["name"] for o in origins}
    used: dict[str, list[str]] = {}
    for origin in sorted(chosen):
        for name in sorted(chosen[origin]):
            for limit, (square, _) in sorted(chosen[origin][name].items()):
                used.setdefault(square, []).append(f"{named[origin]} ({name}, {limit} min)")
    lines = [
        title, "",
        "Made by the pipeline's areas step: run it again rather than editing. When no checked place will do, the Plan screen points to these "
        "areas, always as areas, never as places to stop. Look over each one on a map: is it farmland, villages or open country, rather than "
        "a reservoir, a quarry, or forest the map does not mark? Is a road there that anyone may use at night? Note any problem under the area.",
        "", "| Area | Darkness | Restricted land nearby | Darkest for |", "| --- | --- | --- | --- |",
    ]
    for square in sorted(areas, key=lambda sq: (-len(used.get(sq, [])), sq)):
        a = areas[square]
        place = a["near"]["name"] if a["near"]["km"] <= 6 else f"{a['near']['km']:g} km from {a['near']['name']}"
        link = f"[{place}](https://www.openstreetmap.org/?mlat={a['at']['lat']}&mlon={a['at']['lon']}#map=13/{a['at']['lat']}/{a['at']['lon']})"
        cautions = "; ".join(f"{c['name'] or 'unnamed'}, {screen.a(c['kind'])}, {c['km']:g} km" for c in a["cautions"]) or "none on the map"
        who = used.get(square, [])
        lines.append(f"| {link} | {a['darkness']['timesNatural']:g} × natural, level {a['darkness']['band']} | {cautions} | "
                     f"{len(who)} choices, such as {'; '.join(who[:3])} |")
    lines.append("")
    path.write_text("\n".join(lines))
