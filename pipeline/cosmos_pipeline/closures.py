"""Night closures and two-wheeler rules in the map data, and whether Valhalla obeys them.

docs/CITY_INTELLIGENCE.md section 6 asks two questions this step answers for the region:

- Does OpenStreetMap tag roads that close at night, such as highways through tiger reserves, and does
  Valhalla follow those tags? Each closure found is tested with the same trip at noon and at 11 pm.
- Are roads closed to two-wheelers tagged, such as the Bengaluru-Mysuru expressway's main carriageway,
  and which of Valhalla's two-wheeler options keeps off them?
"""

import json
import re
from pathlib import Path

from shapely import LineString

from .geo import Flat, km_between, to_flat
from .osm import features
from .provenance import Ledger, write_json
from .settings import Region
from .valhalla import Client, RoutingError

KEYS = ("access:conditional", "vehicle:conditional", "motor_vehicle:conditional", "motorcar:conditional", "motorcycle:conditional")
NOON = "2027-01-15T12:00"  # a Friday; any ordinary date would do


def decode(encoded: str, precision: int = 6) -> list[tuple[float, float]]:
    """Valhalla's route line, an encoded polyline, as (lat, lon) points."""
    points, index, lat, lon = [], 0, 0, 0
    while index < len(encoded):
        for which in (0, 1):
            shift = result = 0
            while True:
                byte = ord(encoded[index]) - 63
                index += 1
                result |= (byte & 0x1F) << shift
                shift += 5
                if byte < 0x20:
                    break
            delta = ~(result >> 1) if result & 1 else result >> 1
            if which == 0:
                lat += delta
            else:
                lon += delta
        points.append((lat / 10**precision, lon / 10**precision))
    return points


def length_km(line: list[tuple[float, float]]) -> float:
    return sum(km_between(a, b) for a, b in zip(line, line[1:]))


def share_followed(road: list[tuple[float, float]], route: list[tuple[float, float]], flat: Flat, within_km: float = 0.03) -> float:
    """How much of a road (lat, lon points) lies within 30 m of a route."""
    if len(route) < 2:
        return 0.0
    road_line = to_flat(flat, LineString([(lon, lat) for lat, lon in road]))
    route_line = to_flat(flat, LineString([(lon, lat) for lat, lon in route]))
    return road_line.intersection(route_line.buffer(within_km)).length / road_line.length


TRACE_KM = 190  # Valhalla reads back at most 200 km of a path at once (service_limits.trace.max_distance)


def pieces(points: list[tuple[float, float]], most_km: float = TRACE_KM) -> list[list[tuple[float, float]]]:
    """A long path cut into pieces no longer than most_km, each starting where the last ended.

    Where a piece ends partway along a road, that one stretch may be counted in both pieces: well under the
    half-kilometre a warning needs.
    """
    found, piece, km = [], [points[0]], 0.0
    for a, b in zip(points, points[1:]):
        step = km_between(a, b)
        if km + step > most_km and len(piece) > 1:
            found.append(piece)
            piece, km = [a], 0.0
        piece.append(b)
        km += step
    return [*found, piece]


def route(client: Client, start: tuple[float, float], end: tuple[float, float], request: dict, when: str | None = None) -> dict | None:
    """A trip, with the kilometres it spends on each OpenStreetMap way. None when Valhalla finds no way."""
    body = {"locations": [{"lat": start[0], "lon": start[1]}, {"lat": end[0], "lon": end[1]}], **request, "units": "kilometers"}
    if when:
        body["date_time"] = {"type": 1, "value": when}
    try:
        trip = client.post("route", body)["trip"]
    except RoutingError:
        return None
    ways: dict[int, float] = {}
    track_km = unpaved_km = 0.0
    shape: list[tuple[float, float]] = []
    edges: list[dict] = []
    for leg in trip["legs"]:
        points = decode(leg["shape"])
        shape += points
        # Read back the ways the trip used. The shape came from this router, so walking it edge by edge (or, where that
        # fails, matching it to the map) reproduces the trip. Access rules are switched off so the match cannot wander from it.
        costing = request["costing"]
        options = {costing: {**request["costing_options"][costing], "ignore_access": True, "ignore_restrictions": True, "ignore_oneways": True}}
        walked_edges = []
        for piece in pieces(points):
            walked = client.post("trace_attributes", {"shape": [{"lat": lat, "lon": lon} for lat, lon in piece], "costing": costing, "costing_options": options,
                                                      "shape_match": "walk_or_snap", "filters": {"attributes": ["edge.way_id", "edge.length", "edge.use", "edge.unpaved"], "action": "include"}})
            walked_edges += walked.get("edges", [])
        edges += walked_edges
        for edge in walked_edges:
            ways[edge["way_id"]] = ways.get(edge["way_id"], 0.0) + edge["length"]
            track_km += edge["length"] if edge.get("use") == "track" else 0
            unpaved_km += edge["length"] if edge.get("unpaved") else 0
    return {"minutes": round(trip["summary"]["time"] / 60, 1), "km": round(trip["summary"]["length"], 1), "ways": ways,
            "trackKm": round(track_km, 1), "unpavedKm": round(unpaved_km, 1), "shape": shape,
            "edges": [(edge["way_id"], edge["length"], edge.get("use") == "track", bool(edge.get("unpaved"))) for edge in edges]}


def km_on(trip: dict, ways: set[int]) -> float:
    return sum(km for way, km in trip["ways"].items() if way in ways)


NOT_FOR_VEHICLES = {"footway", "path", "cycleway", "pedestrian", "steps", "bridleway", "corridor"}


def window(rule: str) -> tuple[int, int] | None:
    """The first time range in a rule, in minutes after midnight, such as (1260, 360) for 21:00-06:00."""
    match = re.search(r"(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})", rule)
    if not match:
        return None
    a, b, c, d = map(int, match.groups())
    return a * 60 + b, c * 60 + d


def inside(minute: int, span: tuple[int, int]) -> bool:
    start, end = span
    return start <= minute < end if start < end else minute >= start or minute < end


def at_night(span: tuple[int, int]) -> bool:
    """Does the closure cover any hour between 6 pm and 6 am, when people stargaze?"""
    return any(inside(minute, span) for minute in range(18 * 60, 30 * 60, 30) for minute in [minute % 1440])


def test_time(span: tuple[int, int]) -> str:
    """An hour inside the closure: an hour after it starts, or halfway through a short one."""
    start, end = span
    length = (end - start) % 1440
    minute = (start + (60 if length > 120 else length // 2)) % 1440
    return f"2027-01-15T{minute // 60:02d}:{minute % 60:02d}"


def inner(line: list[tuple[float, float]], trim: float = 0.1) -> tuple[tuple[float, float], tuple[float, float]]:
    """Points a tenth of the way in from each end of a road, so a trip starts and ends on the road itself."""
    shape_ = LineString([(lon, lat) for lat, lon in line])
    a, b = shape_.interpolate(trim, normalized=True), shape_.interpolate(1 - trim, normalized=True)
    return (a.y, a.x), (b.y, b.x)


def closure_roads(pbf: Path) -> list[dict]:
    """Roads the map closes to vehicles at some time of night, grouped by road and rule, with their ways, longest first."""
    groups: dict[tuple, dict] = {}
    for feature in features(pbf, *(f"w/{key}" for key in KEYS), name="conditional", kinds="linestring"):
        props = feature["properties"]
        rules = {key: props[key] for key in KEYS if key in props and re.search(r"\bno\s*@", props[key]) and window(props[key]) and at_night(window(props[key]))}
        if props.get("highway", "footway") in NOT_FOR_VEHICLES or not rules:
            continue
        line = [(lat, lon) for lon, lat in feature["geometry"]["coordinates"]]
        label = props.get("ref") or props.get("name") or props["highway"]
        key = (label, json.dumps(rules, sort_keys=True))
        group = groups.setdefault(key, {"road": label, "name": props.get("name"), "highway": props["highway"], "rules": rules, "ways": [], "km": 0.0, "lines": []})
        group["ways"].append(int(feature["osm"].split("/")[1]))
        group["km"] += length_km(line)
        group["lines"].append(line)
    return sorted(groups.values(), key=lambda g: -g["km"])


def night_closures(region: Region, pbf: Path, client: Client) -> list[dict]:
    found = []
    for group in closure_roads(pbf):
        lines = group.pop("lines")
        start, end, across = test_trip(lines)
        key, rule = next(iter(group["rules"].items()))
        # Test with the vehicle the rule closes the road to.
        mode = next(iter(region.modes.values())) if not key.startswith("motorcycle") else region.modes["two-wheeler"]
        span = window(rule)
        closed_at, open_at = test_time(span), NOON if not inside(12 * 60, span) else "2027-01-15T03:00"
        tests = {}
        for label, when in (("open", open_at), ("closed", closed_at)):
            trip = route(client, start, end, mode.request(), when)
            tests[label] = None if trip is None else {"at": when, "minutes": trip["minutes"], "km": trip["km"], "kmOnRoad": round(km_on(trip, set(group["ways"])), 1)}
        open_, closed = tests["open"], tests["closed"]
        if not open_ or open_["kmOnRoad"] < 0.1:
            verdict = "unclear"  # the test trip did not use the road even while it was open
        elif closed is None or closed["kmOnRoad"] < 0.2 * open_["kmOnRoad"]:
            verdict = "obeyed"  # goes round, or finds no way, while the road is closed
        elif not across:
            verdict = "unclear"  # the trip never left one stretch of road, where Valhalla may not apply the rule
        else:
            verdict = "ignored"  # uses the road while it is closed
        middle = LineString([(lon, lat) for lat, lon in max(lines, key=length_km)]).interpolate(0.5, normalized=True)
        found.append({**group, "km": round(group["km"], 1), "ways": len(group["ways"]), "testedWith": mode.costing, "testAcrossStretches": across,
                      "at": {"lat": round(middle.y, 4), "lon": round(middle.x, 4)}, "tests": tests, "verdict": verdict})
    return found


def test_trip(lines: list[list[tuple[float, float]]]) -> tuple[tuple[float, float], tuple[float, float], bool]:
    """Where to start and end a test trip along a closed road.

    A trip that never leaves one stretch of road can escape the rule, so where the closure covers several
    stretches the trip runs from the middle of the longest to the middle of another, up to 10 km away.
    """
    middle = lambda line: line[len(line) // 2]
    longest = max(lines, key=length_km)
    others = [line for line in lines if line is not longest and 1 <= km_between(middle(longest), middle(line)) <= 10]
    if not others:
        start, end = inner(longest)
        return start, end, False
    return middle(longest), middle(max(others, key=lambda line: km_between(middle(longest), middle(line)))), True


def two_wheeler_rules(region: Region, pbf: Path, client: Client) -> dict:
    """Major roads closed to motorcycles in the map data, and which two-wheeler option keeps off them."""
    closed = []
    for feature in features(pbf, "w/motorcycle=no", name="no-motorcycles", kinds="linestring"):
        props = feature["properties"]
        if props.get("highway") in ("motorway", "trunk", "motorway_link", "trunk_link", "primary"):
            closed.append((props.get("ref") or props.get("name") or props["highway"], props["highway"],
                           [(lat, lon) for lon, lat in feature["geometry"]["coordinates"]], int(feature["osm"].split("/")[1])))
    roads: dict[str, dict] = {}
    for label, highway, line, way in closed:
        road = roads.setdefault(label, {"road": label, "highways": set(), "km": 0.0, "ids": set(), "lines": []})
        road["highways"].add(highway)
        road["km"] += length_km(line)
        road["ids"].add(way)
        road["lines"].append(line)
    summary = []
    modes = {**region.modes, **region.compare}
    for road in sorted(roads.values(), key=lambda r: -r["km"])[:5]:
        longest = max(road["lines"], key=length_km)
        start, end = inner(longest, 0.02)
        tests = {}
        for name, mode in modes.items():
            trip = route(client, start, end, mode.request())
            tests[name] = None if trip is None else {"minutes": trip["minutes"], "km": trip["km"], "kmOnClosedRoad": round(km_on(trip, road["ids"]), 1)}
        summary.append({"road": road["road"], "highways": sorted(road["highways"]), "km": round(road["km"], 1), "ways": len(road["ids"]),
                        "testKm": round(length_km(longest) * 0.96, 1), "tests": tests})
    return {"roads": summary}


def report(region: Region, pbf: Path, client: Client, ledger: Ledger) -> None:
    path = region.content / "closures.json"
    data = {
        **ledger.header("roads", "routing", "time-zones"),
        "note": "Roads the map marks as closed at certain hours, found automatically. Not yet checked against official orders.",
        "nightClosures": night_closures(region, pbf, client),
        "twoWheelers": two_wheeler_rules(region, pbf, client),
    }
    write_json(path, data)
    ledger.output(path)
    ledger.command("closures", f"osmium tags-filter {' '.join('w/' + k for k in KEYS)}", "osmium tags-filter w/motorcycle=no",
                   "Valhalla /route while each road is open and while it is closed (date_time type 1), then /trace_attributes for the ways used")
    for c in data["nightClosures"]:
        print(f"{c['road']}: {c['km']} km, {c['rules']}, {c['testedWith']}: {c['verdict']} {c['tests']}")
    for r in data["twoWheelers"]["roads"]:
        print(f"{r['road']}: {r['km']} km closed to motorcycles; test over {r['testKm']} km:", {k: v and v["kmOnClosedRoad"] for k, v in r["tests"].items()})
