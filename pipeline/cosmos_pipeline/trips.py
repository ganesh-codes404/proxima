"""Trips from every starting neighbourhood to each published destination, for the app's travel files.

Each trip, for each way of travelling: minutes and kilometres on clear roads, the kilometres inside the built-up
city (where the rush-hour allowance of decision D10 applies), what the map says about the road on the way, the
night closures it meets, and the route, simplified for drawing. Only published destinations get trips: the list
comes from pipeline/regions/published.json, made from the records by `npm run published-places`.
"""

import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import shapely
from shapely import LineString
from shapely.geometry import shape

from .closures import closure_roads, km_on, route, window
from .geo import Flat, to_flat
from .provenance import Ledger, write_json
from .settings import REPO, Mode, Region
from .travel import ACCESS_KEYS, LIMITED, access_rule, encode, way_tags
from .valhalla import THREADS, Client

ROUTE_PRECISION = 5  # the app's ROUTE_PRECISION in src/lib/regions/travel.ts
ROUTE_TOLERANCE = 0.0005  # degrees, about 55 m: less than a pixel at zoom 11, where the app frames a route
WARN_KM = 0.5  # shorter tracks and unpaved stretches are left out of the warnings
START_KM = 3.0  # the warnings skip the start, the person's own neighbourhood: starting points are about 3 km apart
CLOSED_KM = 0.1  # a trip meets a closure when it runs at least this far on the closed road

# Which ways of travelling each conditional key closes a road to, by Valhalla costing.
CLOSES = {"access:conditional": None, "vehicle:conditional": None, "motor_vehicle:conditional": None,
          "motorcar:conditional": {"auto"}, "motorcycle:conditional": {"motorcycle", "motor_scooter"}}

# How a road the map limits is described on screen, after "on a road the map marks".
LIMITED_WORDS = {"private": "private", "no": "closed to traffic", "destination": "for local traffic only", "permit": "permit only",
                 "customers": "for customers only", "delivery": "for deliveries only", "agricultural": "for farm vehicles only",
                 "forestry": "for forest vehicles only"}


def built_up(region: Region) -> shapely.Geometry:
    """The city's urban centre, as the origins step drew it in its map file in docs/reviews/."""
    found = json.loads((REPO / "docs" / "reviews" / f"{region.id}-origins.geojson").read_text())
    areas = [shape(f["geometry"]) for f in found["features"] if f["properties"].get("name") == "Urban centre"]
    if len(areas) != 1:
        raise RuntimeError(f"docs/reviews/{region.id}-origins.geojson needs exactly one urban centre: run the origins step")
    return areas[0]


def distance(km: float) -> str:
    return f"{km:.1f} km" if km < 10 else f"{km:.0f} km"


def after_start(trip: dict, rules: dict[int, str | None]) -> tuple[float, float, float, set[str]]:
    """Kilometres on tracks, unpaved and on roads the map limits, beyond the first START_KM of the trip."""
    gone = track = unpaved = limited = 0.0
    limited_by: set[str] = set()
    for way, km, is_track, is_unpaved in trip["edges"]:
        counted = max(0.0, km - max(0.0, START_KM - gone))
        gone += km
        track += counted if is_track else 0
        unpaved += counted if is_unpaved else 0
        rule = rules.get(way)
        if rule and rule.split("=")[1] in LIMITED and counted:
            limited += counted
            limited_by.add(rule.split("=")[1])
    return round(track, 1), round(unpaved, 1), round(limited, 1), limited_by


def warnings(track_km: float, unpaved_km: float, limited_km: float, limited_by: set[str]) -> list[str]:
    """What the map says about the road beyond the start, in words for "On the way: …"."""
    found = []
    if track_km >= WARN_KM:
        found.append(f"{distance(track_km)} on a track, so the time for it is only a guess")
    if unpaved_km >= WARN_KM:
        found.append(f"{distance(unpaved_km)} on an unpaved road")
    if limited_km >= CLOSED_KM:
        words = sorted({LIMITED_WORDS[value] for value in limited_by})
        found.append(f"{distance(limited_km)} on a road the map marks {' or '.join(words)}")
    return found


# A road with no name or number, in words for "The route uses …".
UNNAMED = {"motorway": "an expressway", "motorway_link": "an expressway slip road", "trunk": "a highway", "trunk_link": "a highway slip road",
           "primary": "a main road", "primary_link": "a main road's slip road"}


def plain_road(road: dict) -> str:
    named = road["road"] != road.get("highway")  # the label falls back to the kind of road when there is no number or name
    return road["road"] if named else UNNAMED.get(road["road"], "a road")


def clock(minute: int) -> str:
    return f"{minute // 60 % 24:02d}:{minute % 60:02d}"


def closures_met(trip: dict, roads: list[dict], mode: Mode) -> list[dict]:
    """The night closures on this trip's roads that apply to its way of travelling, as the app's RouteClosure."""
    met, unnamed = [], []
    for road in roads:
        if km_on(trip, set(road["ways"])) < CLOSED_KM:
            continue
        for key, rule in road["rules"].items():
            if CLOSES[key] is None or mode.costing in CLOSES[key]:
                start, end = window(rule)
                closure = {"road": plain_road(road), "from": clock(start), "until": clock(end)}
                (met if road["road"] != road.get("highway") else unnamed).append(closure)
    # An unnamed slip road closed at the same hours as a named road on the trip is part of the same closure.
    times = {(c["from"], c["until"]) for c in met}
    found = []
    for closure in [*met, *(c for c in unnamed if (c["from"], c["until"]) not in times)]:
        if closure not in found:
            found.append(closure)
    return found


def drawn(shape_: list[tuple[float, float]]) -> str:
    """The route as (lat, lon) points, simplified for drawing and encoded with latitude first."""
    line = LineString([(lon, lat) for lat, lon in shape_]).simplify(ROUTE_TOLERANCE, preserve_topology=False)
    return encode(list(line.coords), precision=ROUTE_PRECISION)


def city_km(shape_: list[tuple[float, float]], area_flat: shapely.Geometry, flat: Flat) -> float:
    line = to_flat(flat, LineString([(lon, lat) for lat, lon in shape_]))
    return line.intersection(area_flat).length


def record(trip: dict, area_flat: shapely.Geometry, flat: Flat, roads: list[dict], mode: Mode, rules: dict[int, str | None]) -> dict:
    inside = min(trip["km"], round(city_km(trip["shape"], area_flat, flat), 1))
    return {
        "minutes": trip["minutes"],
        "km": trip["km"],
        "cityKm": inside,
        "warnings": warnings(*after_start(trip, rules)),
        "closures": closures_met(trip, roads, mode),
        "route": drawn(trip["shape"]),
    }


def destination_trips(region: Region, pbf: Path, client: Client, origins: list[dict], places: dict[str, tuple[float, float]]) -> dict:
    """trips[origin][destination][mode], for every starting point and published destination. A trip with no way is left out."""
    if not places:
        return {}
    jobs = [(o["id"], (o["at"]["lat"], o["at"]["lon"]), key, at, name, mode)
            for o in origins for key, at in sorted(places.items()) for name, mode in region.modes.items()]
    with ThreadPoolExecutor(THREADS) as pool:
        found = list(pool.map(lambda job: route(client, job[1], job[3], job[5].request()), jobs))

    tags = way_tags(pbf, {way for trip in found if trip for way in trip["ways"]})
    roads = closure_roads(pbf)
    flat = Flat(*region.reference)
    area_flat = to_flat(flat, built_up(region))
    trips: dict = {}
    for (origin, _, key, _, name, mode), trip in zip(jobs, found):
        if trip is None:
            continue
        rules = {way: access_rule(tags.get(way, {}), ACCESS_KEYS[mode.costing]) for way in trip["ways"]}
        trips.setdefault(origin, {}).setdefault(key, {})[name] = record(trip, area_flat, flat, roads, mode, rules)
    return trips


def write_trips(folder: Path, trips: dict, ledger: Ledger) -> None:
    """Put each starting point's trips in its group's travel file, leaving the reachable areas as they are."""
    for path in sorted(folder.glob("*.json")):
        data = json.loads(path.read_text())
        data["destinations"] = {origin: trips[origin] for origin in sorted(data["reach"]) if trips.get(origin)}
        write_json(path, data)
        ledger.output(path)
