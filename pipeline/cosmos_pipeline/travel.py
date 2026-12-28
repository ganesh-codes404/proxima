"""Starting neighbourhoods, reachable areas, the region's map area, travel times to leads, and (through trips.py) trips to published destinations.

All times are for clear roads, at Valhalla's usual speed for each kind of road, capped at India's legal maximums
for divided highways: 120 km/h for cars, 80 for two-wheelers. On two-lane roads Valhalla's speeds can exceed the
legal 70 and 60 km/h, so times lean optimistic. They are never traffic predictions.
"""

import json
import math
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from pathlib import Path

import shapely
from shapely import MultiPolygon, Point
from shapely.geometry import mapping, shape

from . import origins as places, review, settlement, valhalla
from .geo import Flat, box_around, from_flat, km_between, to_flat
from .osm import USER_AGENT, by_id, features, geometry, outlines
from .provenance import Ledger, sha256_file, write_json
from .settings import CACHE, REPO, Mode, Region, published
from .valhalla import THREADS, Client

GRID = 0.001  # degrees, about 110 m: reachable areas are stored on this grid
# Reachable areas must stay this far inside the map data. Roads end where an extract ends, so an area cut short at a
# state border would stop at the edge, not cross it. Geofabrik's outlines run out to sea along the coast.
EDGE_KM = 5
DENOISE = 0.2  # Valhalla drops pieces of a reachable area smaller than this share of the largest piece


def chunks(items: list, size: int):
    for start in range(0, len(items), size):
        yield items[start:start + size]


def polygonal(geometry) -> MultiPolygon:
    parts = places.polygons_only(shapely.make_valid(geometry))
    return MultiPolygon(parts)


# ---------------------------------------------------------------- starting neighbourhoods


def snap(client: Client, candidates: list[places.Candidate]) -> tuple[list[places.Candidate], dict[str, float], int]:
    """Move each candidate to the nearest road a car can use. Returns the moved candidates, metres moved, and how many had no road."""
    moved, metres, roadless = [], {}, 0
    for batch in chunks(candidates, 20):
        answers = client.post("locate", {"locations": [{"lat": c.at[0], "lon": c.at[1]} for c in batch], "costing": "auto", "verbose": False})
        for candidate, answer in zip(batch, answers):
            edges = answer.get("edges") or []
            if not edges:
                roadless += 1
                continue
            best = min(edges, key=lambda e: km_between(candidate.at, (e["correlated_lat"], e["correlated_lon"])))
            at = (round(best["correlated_lat"], 5), round(best["correlated_lon"], 5))
            metres[candidate.osm] = km_between(candidate.at, at) * 1000
            moved.append(replace(candidate, at=at))
    return moved, metres, roadless


def make_origins(region: Region, pbf: Path, client: Client, ledger: Ledger) -> None:
    flat = Flat(*region.reference)
    centre = region.reference

    area = to_flat(flat, settlement.city_area(region, settlement.fetch_grid(ledger)))  # the urban centre, in flat km

    found, unnamed, outside = [], 0, 0
    for feature in features(pbf, f"nwr/place={','.join(region.places)}", name="places", kinds="point,polygon"):
        props = feature["properties"]
        if props.get("place") not in region.places:
            continue
        shape_ = geometry(feature)
        point = shape_ if shape_.geom_type == "Point" else shape_.representative_point()
        if km_between((point.y, point.x), centre) > region.search_km:
            continue
        name = (props.get("name:en") or props.get("name") or "").strip()
        if not name:
            unnamed += 1
        elif not area.contains(Point(flat.xy(point.y, point.x))):
            outside += 1
        else:
            known = bool(props.get("wikidata") or props.get("wikipedia"))
            found.append(places.Candidate(osm=feature["osm"], name=name, place=props["place"], at=(point.y, point.x), known=known))

    moved, metres, roadless = snap(client, found)
    kept = places.thin(places.in_order(moved, centre), region.spacing_km)
    origins = sorted(
        ({"id": id_, "name": c.name, "at": {"lat": c.at[0], "lon": c.at[1]}, "osm": c.osm, "group": places.group_of(flat, c.at, region.group_km)}
         for id_, c in zip(places.ids_for(kept), kept)),
        key=lambda o: o["id"],
    )
    xy = [flat.xy(o["at"]["lat"], o["at"]["lon"]) for o in origins]
    summary = {
        "cityKm2": round(area.area),
        "candidates": len(found),
        "unnamed": unnamed,
        "outsideCity": outside,
        "noRoad": roadless,
        "kept": len(origins),
        "groups": len({o["group"] for o in origins}),
        "coverageKm": region.coverage_km,
        "coverage": round(places.coverage(area, xy, region.coverage_km), 3),
        "farthestKm": round(places.farthest(area, xy), 1),
    }
    ledger.command("origins", f"the urban centre (class {settlement.URBAN_CENTRE}) that holds the city's point, in GHS-SMOD R2023A for {settlement.YEAR}, "
                   "its cells joined where they share an edge", f"osmium tags-filter nwr/place={','.join(region.places)}",
                   "Valhalla /locate, costing auto", f"keep if at least {region.spacing_km} km from every place kept before it")

    region_file = region.content / "region.json"
    old = json.loads(region_file.read_text()) if region_file.exists() else {}
    write_json(region_file, {
        **ledger.header("roads", "routing", "settlement"),
        "id": region.id,
        "mapBox": old.get("mapBox") if old.get("origins") == origins else None,  # made again by the travel step
        "origins": origins,
        "data": old.get("data", []),
        "originsMethod": summary,
    })
    ledger.output(region_file)

    write_review(region, origins, kept, metres, summary, from_flat(flat, area))
    print(json.dumps(summary, indent=1))


def write_review(region: Region, origins: list[dict], kept: list[places.Candidate], metres: dict[str, float], summary: dict, area) -> None:
    """A sheet for a person to check the starting neighbourhoods, and a map file of them and the city's urban centre."""
    by_osm = {c.osm: c for c in kept}
    sheet = REPO / "docs" / "reviews" / f"{region.id}-origins.md"
    review.ours(sheet, f"# Starting neighbourhoods for {region.id.title()}: review")
    names = [o["name"] for o in origins]
    rows = [
        f"| {o['name']} | {by_osm[o['osm']].place}{', well known' if by_osm[o['osm']].known else ''} | [{o['osm']}](https://www.openstreetmap.org/{o['osm']}) | {o['at']['lat']:.5f}, {o['at']['lon']:.5f} | {o['group']} | {metres[o['osm']]:.0f} m | {places.needs_a_look(o['name'], names)} |"
        for o in origins
    ]
    sheet.write_text(f"""# Starting neighbourhoods for {region.id.title()}: review

Made by the pipeline (`pipeline/`, step `origins`) from OpenStreetMap data and the Global Human Settlement Layer. **Not yet reviewed.**

## How they were chosen

1. **The city:** the urban centre that holds the city's point, in the European Commission's Global Human Settlement Layer for {settlement.YEAR} (GHS-SMOD R2023A, CC BY 4.0). An urban centre is 1 km cells with at least 1,500 people per km², in a cluster of at least 50,000 people, with gaps filled. Cells that are at least half built-up can be added. This is the definition the UN Statistical Commission endorsed in 2020. It covers {summary['cityKm2']} km².
2. **Candidates:** every named place inside it tagged {', '.join(region.places)}: {summary['candidates']}. Villages and hamlets count because the city has grown around them. Left out: {summary['unnamed']} with no name and {summary['outsideCity']} outside the urban centre, within {region.search_km:.0f} km of the city's point.
3. **Moved to a road:** each candidate was moved to the nearest road a car can use. {summary['noRoad']} had no road nearby and were dropped.
4. **Spaced out:** places with a Wikidata or Wikipedia link first, as a sign that people know the name, then in the order {', '.join(region.places)}, nearer the centre first. Each was kept only if at least {region.spacing_km:.0f} km from every one kept before it.

**Result:** {summary['kept']} starting neighbourhoods in {summary['groups']} squares of {region.group_km:.0f} km.

- Of the urban centre, {summary['coverage'] * 100:.0f}% lies within {region.coverage_km:.0f} km of a starting point, and none of it is more than {summary['farthestKm']} km from one.

The map file [{region.id}-origins.geojson]({region.id}-origins.geojson) shows the urban centre and every starting point. GitHub and [geojson.io](https://geojson.io) can display it.

## What to check

- Is each name one people in the city would recognise?
- Is any well-known part of the city missing, or is any point in the wrong place?
- Was a point moved onto an unsuitable road? The "Moved" column says how far.
- Names marked in the last column share a name with another point, or may not say where they are on their own.

Record the outcome here, with the date and your name, then run the pipeline again if anything changes.

## The list

| Name | Tagged as | Map record | Position, on the road | Square | Moved | Look closely |
| --- | --- | --- | --- | --- | --- | --- |
""" + "\n".join(rows) + "\n")
    outline = shapely.simplify(area, 0.0005)
    collection = {"type": "FeatureCollection", "features": [
        {"type": "Feature", "properties": {"name": "Urban centre", "fill": "#f2a33a", "fill-opacity": 0.15, "stroke": "#f2a33a",
                                           "source": f"GHS-SMOD R2023A, {settlement.YEAR}, European Commission JRC, CC BY 4.0: {settlement.DOI}"},
         "geometry": json.loads(shapely.to_geojson(shapely.set_precision(outline, 0.0001)))},
        *({"type": "Feature", "properties": {"name": o["name"], "id": o["id"], "square": o["group"], "osm": o["osm"]},
           "geometry": {"type": "Point", "coordinates": [o["at"]["lon"], o["at"]["lat"]]}} for o in origins),
    ]}
    (REPO / "docs" / "reviews" / f"{region.id}-origins.geojson").write_text(json.dumps(collection, separators=(",", ":")) + "\n")


# ---------------------------------------------------------------- reachable areas and the map area


def tolerance(region: Region, minutes: int) -> float:
    """Smoothing, in degrees, that grows with the area: generalize_m for the first step, in proportion after it.

    A 3-hour area spans hundreds of kilometres, so it is only ever seen whole, where a kilometre or two is a pixel or two.
    """
    return region.generalize_m * minutes / region.minutes[0] / 111_200


def reach(client: Client, at: tuple[float, float], mode: Mode, region: Region) -> list[MultiPolygon]:
    """Areas reachable from a point in each step of minutes, each containing the one before, on a 0.001-degree grid."""
    answer = client.post("isochrone", {
        "locations": [{"lat": at[0], "lon": at[1]}],
        **mode.request(),
        "contours": [{"time": minutes} for minutes in region.minutes],
        "polygons": True,
        "denoise": DENOISE,
        "generalize": region.generalize_m,
    })
    by_minutes = {round(f["properties"]["contour"]): shape(f["geometry"]) for f in answer["features"]}
    nested: list[MultiPolygon] = []
    for minutes in sorted(region.minutes):
        smooth = shapely.simplify(polygonal(by_minutes[minutes]), tolerance(region, minutes), preserve_topology=True)
        area = polygonal(shapely.set_precision(polygonal(smooth), GRID))
        if nested:
            # Smoothing each step on its own can nudge an outer edge inside an inner one. Joining them keeps every step inside the next.
            area = polygonal(shapely.union(area, nested[-1], grid_size=GRID))
        nested.append(area)
    return nested


def encode(ring: list[tuple[float, float]], precision: int = 3) -> str:
    """A ring of (lon, lat) points as an encoded polyline: the compact text Google and Valhalla use for lines."""
    factor, out, last = 10**precision, [], (0, 0)
    for lon, lat in ring:
        point = (round(lat * factor), round(lon * factor))
        for delta in (point[0] - last[0], point[1] - last[1]):
            value = ~(delta << 1) if delta < 0 else delta << 1
            while value >= 0x20:
                out.append(chr((0x20 | (value & 0x1F)) + 63))
                value >>= 5
            out.append(chr(value + 63))
        last = point
    return "".join(out)


def coordinates(area: MultiPolygon) -> list:
    """Each piece as a list of rings, the outline first and any holes after, each ring an encoded polyline."""
    return [[encode(ring) for ring in polygon] for polygon in mapping(area)["coordinates"]]


def make_reach(region: Region, origins: list[dict], client: Client, ledger: Ledger) -> dict:
    jobs = [(o, name, mode) for o in origins for name, mode in region.modes.items()]
    with ThreadPoolExecutor(THREADS) as pool:
        areas = list(pool.map(lambda job: reach(client, (job[0]["at"]["lat"], job[0]["at"]["lon"]), job[2], region), jobs))
    found: dict[str, dict[str, list[MultiPolygon]]] = {}
    for (origin, name, _), area in zip(jobs, areas):
        found.setdefault(origin["id"], {})[name] = area

    folder = region.content / "travel"
    ledger.forget_outputs_under(folder)
    for old in folder.glob("*.json"):
        old.unlink()
    for group in sorted({o["group"] for o in origins}):
        members = [o for o in origins if o["group"] == group]
        path = folder / f"{group}.json"
        write_json(path, {
            **ledger.header("roads", "routing", "speed-limits"),
            "group": group,
            "minutes": list(region.minutes),
            "note": "Areas reachable on clear roads, never a traffic prediction. Each list follows `minutes`.",
            "encoding": "Each area is a list of pieces; each piece a list of rings, the outline first, then any holes; each ring an encoded polyline with precision 3 (0.001 degrees), latitude first.",
            "reach": {o["id"]: {name: [coordinates(a) for a in found[o["id"]][name]] for name in region.modes} for o in members},
            # Filled for published destinations by trips.py, after the reachable areas: see that module.
            "destinations": {},
        })
        ledger.output(path)
    ledger.command("travel", f"Valhalla /isochrone, contours every 15 minutes to {max(region.minutes)}, denoise {DENOISE}, generalize {region.generalize_m} m",
                   f"then smoothed by {region.generalize_m} m for {region.minutes[0]} minutes, growing in proportion, and set on a {GRID}-degree grid")
    return found


# ---------------------------------------------------------------- travel times


def matrix(client: Client, sources: list[tuple[str, tuple[float, float]]], targets: list[tuple[str, tuple[float, float]]], mode: Mode) -> dict:
    table: dict[str, dict[str, dict | None]] = {}
    for batch in chunks(sources, max(1, 2500 // len(targets))):
        answer = client.post("sources_to_targets", {
            "sources": [{"lat": at[0], "lon": at[1]} for _, at in batch],
            "targets": [{"lat": at[0], "lon": at[1]} for _, at in targets],
            **mode.request(),
            "units": "kilometers",
        })
        for (source, _), row in zip(batch, answer["sources_to_targets"]):
            table[source] = {
                target: None if cell["time"] is None else {"minutes": round(cell["time"] / 60, 1), "km": round(cell["distance"], 1)}
                for (target, _), cell in zip(targets, row)
            }
    return table


def inside_map_data(region: Region, extent, ledger: Ledger) -> None:
    """Refuse reachable areas that come near the edge of the extracts, where missing roads could have cut them short."""
    covered, notes = outlines(region)
    flat = Flat(*region.reference)
    near_edge = to_flat(flat, extent).buffer(EDGE_KM, quad_segs=4).difference(to_flat(flat, covered))
    if near_edge.area > 0.01:
        lon, lat = from_flat(flat, near_edge.representative_point()).coords[0]
        raise RuntimeError(f"Reachable areas come within {EDGE_KM} km of the edge of the map data, near {lat:.2f}, {lon:.2f}: "
                           f"add the Geofabrik extract that covers it to pipeline/regions/{region.id}.toml")
    ledger.command("coverage", f"every area a car reaches in {region.extent_minutes} minutes lies at least {EDGE_KM} km inside the extracts' outlines",
                   *notes)


def lead_positions(region: Region, pbf: Path) -> dict[str, tuple[float, float]]:
    """Each lead's position: from its map record, or as given for a place with none."""
    wanted = [lead for lead in region.leads if lead.osm]
    found = by_id(pbf, [lead.osm for lead in wanted], name="leads") if wanted else {}
    positions = {lead.id: lead.at for lead in region.leads if lead.at}
    for lead in wanted:
        if lead.osm not in found:
            raise RuntimeError(f"{lead.id}: {lead.osm} is not in the map data")
        shape_ = geometry(found[lead.osm])
        point = shape_ if shape_.geom_type == "Point" else shape_.representative_point()
        positions[lead.id] = (round(point.y, 5), round(point.x, 5))
    return positions


LIMITED = {"private", "no", "destination", "permit", "customers", "delivery", "agricultural", "forestry"}
ACCESS_KEYS = {"auto": ("access", "vehicle", "motor_vehicle", "motorcar"), "motorcycle": ("access", "vehicle", "motor_vehicle", "motorcycle"),
               "motor_scooter": ("access", "vehicle", "motor_vehicle", "moped")}


def way_tags(pbf: Path, ways: set[int]) -> dict[int, dict]:
    from .osm import run

    picked = CACHE / "features" / "trip-ways.osm.pbf"
    ids = CACHE / "features" / "trip-ways.txt"  # a file, because trips from every starting point use too many ways for one command
    ids.parent.mkdir(parents=True, exist_ok=True)
    ids.write_text("".join(f"w{way}\n" for way in sorted(ways)))
    run("osmium", "getid", "--overwrite", "-o", str(picked), "-i", str(ids), str(pbf))
    tags: dict[int, dict] = {}
    for line in run("osmium", "cat", "-f", "opl", str(picked)).splitlines():
        if line.startswith("w") and " T" in line:
            way = int(line.split(" ", 1)[0][1:])
            raw = line.split(" T", 1)[1].split(" N", 1)[0]
            tags[way] = dict(pair.split("=", 1) for pair in raw.split(",") if "=" in pair)
    return tags


def access_rule(tags: dict, keys: tuple[str, ...]) -> str | None:
    """The access tag that decides for a vehicle: the most specific one present, as OpenStreetMap intends."""
    decisive = None
    for key in keys:  # from the most general to the most specific
        if key in tags:
            decisive = f"{key}={tags[key]}"
    return decisive


def road_warnings(region: Region, pbf: Path, client: Client, positions: dict[str, tuple[float, float]], modes: dict[str, Mode]) -> dict:
    """For the trip from the city's point to each lead: kilometres on tracks, unpaved roads, and roads the map limits."""
    from .closures import route  # noqa: PLC0415

    trips = {(lead, name): route(client, region.reference, at, mode.request()) for lead, at in positions.items() for name, mode in modes.items()}
    tags = way_tags(pbf, {way for trip in trips.values() if trip for way in trip["ways"]})
    warnings: dict[str, dict] = {}
    for (lead, name), trip in trips.items():
        if trip is None:
            warnings.setdefault(lead, {})[name] = {"noRoute": True}
            continue
        rules = {way: access_rule(tags.get(way, {}), ACCESS_KEYS[modes[name].costing]) for way in trip["ways"]}
        limited = {way: km for way, km in trip["ways"].items() if rules[way] and rules[way].split("=")[1] in LIMITED}
        found = {"trackKm": trip["trackKm"], "unpavedKm": trip["unpavedKm"], "limitedKm": round(sum(limited.values()), 1)}
        if limited:
            found["limitedBy"] = sorted({rules[way] for way in limited})
        warnings.setdefault(lead, {})[name] = {key: value for key, value in found.items() if value}
    return warnings


def fill_by_route(client: Client, table: dict, sources: list[tuple[str, tuple[float, float]]], targets: list[tuple[str, tuple[float, float]]], mode: Mode) -> list[str]:
    """Where the matrix finds no way to a lead from anywhere, ask for each trip on its own.

    Valhalla's single trips may end on a road the map marks private, as a guest's drive to a hotel does; its matrix may not.
    The result carries a warning from road_warnings.
    """
    from .closures import route  # noqa: PLC0415

    filled = []
    for target, at in targets:
        if all(table[source][target] is None for source, _ in sources):
            for source, start in sources:
                trip = route(client, start, at, mode.request())
                table[source][target] = None if trip is None else {"minutes": trip["minutes"], "km": trip["km"]}
            filled.append(target)
    return filled


def make_lead_times(region: Region, pbf: Path, origins: list[dict], client: Client, ledger: Ledger) -> dict:
    positions = lead_positions(region, pbf)
    targets = list(positions.items())
    sources = [("city-point", region.reference)] + [(o["id"], (o["at"]["lat"], o["at"]["lon"])) for o in origins]
    modes = {**region.modes, **region.compare}
    tables = {name: matrix(client, sources, targets, mode) for name, mode in modes.items()}
    single = {name: fill_by_route(client, tables[name], sources, targets, mode) for name, mode in modes.items()}
    warnings = road_warnings(region, pbf, client, positions, modes)
    path = region.research / "travel-to-leads.json"
    write_json(path, {
        **ledger.header("roads", "routing", "speed-limits"),
        "note": "Leads, not destinations: nothing about them is confirmed. Never read by the app. Times are for clear roads at Valhalla's usual speed for each kind of road, never above 120 km/h for cars or 80 km/h for two-wheelers.",
        "leads": [{"id": l.id, "name": l.name, "osm": l.osm, "source": l.source,
                   "at": None if l.id not in positions else {"lat": positions[l.id][0], "lon": positions[l.id][1]}} for l in region.leads],
        "modes": {name: {"costing": mode.costing, "topSpeed": mode.top_speed} for name, mode in modes.items()},
        "times": tables,
        "routedOneByOne": {name: leads for name, leads in single.items() if leads},
        "roadWarnings": warnings,
        "warningsNote": "For the trip from the city's point. trackKm: on tracks, whose speed Valhalla cannot judge (it uses 2 km/h on dirt). unpavedKm: on unpaved roads. limitedKm: on roads the map marks private, permit-only or similar, with the tags in limitedBy.",
    })
    ledger.output(path)
    return {"positions": positions, "tables": tables}


# ---------------------------------------------------------------- the travel step


def make_travel(region: Region, pbf: Path, client: Client, ledger: Ledger) -> None:
    region_file = region.content / "region.json"
    data = json.loads(region_file.read_text())
    origins = data["origins"]
    limits = region.speed_limits
    ledger.layer("speed-limits", source=limits["source"], url=limits["url"], version="2018-04-06",
                 licence="Notification in the Gazette of India", checksum=limits["checksum"], retrieved=limits["retrieved"])
    ledger.layer("time-zones", source="timezone-boundary-builder, fetched by valhalla_build_timezones",
                 url="https://github.com/evansiroky/timezone-boundary-builder/releases/tag/2026f", version="2026f", licence="ODbL 1.0",
                 checksum=sha256_file(valhalla.folder(region.id) / "timezones.sqlite"),
                 note="Used by Valhalla for times of day, such as night closures")

    started = time.time()
    found = make_reach(region, origins, client, ledger)
    car = next(iter(region.modes))  # the first mode is the car
    step = region.minutes.index(region.extent_minutes)
    extent = shapely.union_all([found[o["id"]][car][step] for o in origins])
    inside_map_data(region, extent, ledger)
    west, south, east, north = extent.bounds
    data["mapBox"] = box_around([(south, west), (north, east)], region.extent_margin_km)
    data["data"] = [
        {"layer": name, **{key: ledger.layers[name][key] for key in ("source", "url", "version", "retrieved", "licence", "checksum")}}
        for name in ("roads", "routing", "speed-limits", "settlement")
    ]
    data.update(ledger.header("roads", "routing", "speed-limits", "settlement"))
    write_json(region_file, data)
    ledger.output(region_file)
    print(f"reachable areas for {len(origins)} starting points in {time.time() - started:.0f} s; map area {data['mapBox']}")

    leads = make_lead_times(region, pbf, origins, client, ledger)
    write_trip_sheet(region, origins, leads)

    from . import trips  # noqa: PLC0415 (trips builds on this module)

    trips.write_trips(region.content / "travel", trips.destination_trips(region, pbf, client, origins, published(region.id)), ledger)


# ---------------------------------------------------------------- trips to check by hand


def osrm_minutes(start: tuple[float, float], end: tuple[float, float]) -> float | None:
    """A second opinion for cars, from OSRM on the FOSSGIS server, with empty roads. Only public places are sent.

    Answers are kept in pipeline/cache, so a free server is asked each question once.
    """
    url = f"https://routing.openstreetmap.de/routed-car/route/v1/driving/{start[1]},{start[0]};{end[1]},{end[0]}?overview=false"
    cache_file = CACHE / "osrm.json"
    cache = json.loads(cache_file.read_text()) if cache_file.exists() else {}
    if url not in cache:
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": USER_AGENT}), timeout=30) as response:
                answer = json.load(response)
        except OSError:
            return None
        cache[url] = round(answer["routes"][0]["duration"] / 60) if answer.get("code") == "Ok" else None
        cache_file.write_text(json.dumps(cache, indent=1))
        time.sleep(1)  # be gentle with a free server
    return cache[url]


def pick_trips(origins: list[dict], positions: dict[str, tuple[float, float]], reference: tuple[float, float], count: int = 16) -> list[tuple[dict, str]]:
    """Trips spread around the city and across every lead: starting points taken evenly by direction from the centre."""
    around = sorted(origins, key=lambda o: (math.atan2(o["at"]["lat"] - reference[0], o["at"]["lon"] - reference[1]), o["id"]))
    leads = sorted(positions)
    return [(around[(i * len(around)) // count], leads[i % len(leads)]) for i in range(count)]


def write_trip_sheet(region: Region, origins: list[dict], leads: dict) -> None:
    sheet = REPO / "docs" / "reviews" / f"{region.id}-trips.md"
    review.ours(sheet, f"# Travel times for {region.id.title()}: check by hand")
    kept: dict[str, list[str]] = {}
    if sheet.exists():  # keep what a person has already filled in
        for line in sheet.read_text().splitlines():
            cells = [c.strip() for c in line.strip().strip("|").split("|")]
            if len(cells) == 9 and cells[0].isdigit():
                kept[f"{cells[1]} → {cells[2]}"] = cells[6:8]
    names = {l.id: l.name for l in region.leads}
    car = next(iter(region.modes))
    rows = []
    for number, (origin, lead) in enumerate(pick_trips(origins, leads["positions"], region.reference), start=1):
        start, end = (origin["at"]["lat"], origin["at"]["lon"]), leads["positions"][lead]
        ours = leads["tables"][car][origin["id"]][lead]
        osrm = osrm_minutes(start, end)
        maps, read_on = kept.get(f"{origin['name']} → {names[lead]}", ["", ""])
        link = f"https://www.google.com/maps/dir/?api=1&origin={start[0]},{start[1]}&destination={end[0]},{end[1]}&travelmode=driving"
        rows.append(f"| {number} | {origin['name']} | {names[lead]} | {'' if ours is None else round(ours['minutes'])} | {'' if ours is None else ours['km']} | {'' if osrm is None else osrm} | {maps} | {read_on} | [Directions]({link}) |")
    sheet.write_text(f"""# Travel times for {region.id.title()}: check by hand

The pipeline's car times are for clear roads, at Valhalla's usual speed for each kind of road, never above 120 km/h. This sheet checks them against a maps app.

## How to check

1. Open each trip's directions, by car, at a quiet hour: late evening or early on a weekend morning.
2. Write the maps app's time in minutes, and the day and time you read it, such as `27 Dec, 22:30`.
3. Run `cd pipeline && uv run pytest`. The check passes when every time read is within the allowed difference.

**Allowed difference:** 25% of the maps app's time, or 15 minutes, whichever is larger. This is a judgement, set in `pipeline/tests/test_outputs.py`, and can be changed there.

The OSRM column is a second opinion, worked out with empty roads on the FOSSGIS server. It is not a check by a person.

These trips go to leads, not destinations. Nothing about the leads is confirmed.

| Trip | From | To | Cosmos, minutes | Cosmos, km | OSRM, minutes | Maps app, minutes | Read on | Directions |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
""" + "\n".join(rows) + "\n")
