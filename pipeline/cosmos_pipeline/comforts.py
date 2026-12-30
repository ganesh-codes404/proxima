"""Food, a bed, and how well the ground suits a tent, near every place Cosmos suggests.

For the six states' suggested spots (spots.json) and every dark area in the regions (regions/<id>/areas.json):

- Food: the nearest places to eat that OpenStreetMap shows, within FOOD_KM: restaurants, dhabas, cafés, fast food.
- A bed: the nearest hotels, guest houses, homestays, hostels, resorts and camp sites, within SLEEP_KM.
- Campability, for spots only (an area is a 5 km square, with no one place to stand): how well the ground there suits
  a tent, from 0 to 10, with its reasons. Flat ground within 150 m (Copernicus 30 m heights), the way in (the spot's
  distance to a road or track), distance from restricted land (statemap.py), a camp site or toilets nearby, and a
  bed within reach if the night turns.

None of it has been checked. Places to eat and stay are only what the map shows: they may have closed, may not open
at night, and may not want walk-ins. Campability judges the ground, never permission: camping on private land, or in
a forest without the forest department's leave, is not allowed whatever the number says. The app must say so
wherever it shows these. Names are given in English where the map has one (name:en, or a name in Latin letters);
otherwise the local name is kept apart, so the app can say what script it is in.
"""

import json
import math
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import shape

from . import osm
from .provenance import Ledger, write_json
from .settings import REPO, load
from .statemap import ZONES, _osm_layer, zone_pbf
from .terrain import Copernicus, fetch_tile_list

FOOD_KM = 20.0
SLEEP_KM = 40.0
MOST = 3  # of each, nearest first
FLAT_DEGREES = 10.0  # a slope a tent can stand on
FLAT_WITHIN_M = 150.0
FACILITY_KM = 5.0
BACKUP_BED_KM = 15.0
# How much each part counts towards campability. A judgement, stated in the file and the report. Flat ground is not
# among them: without it no tent stands, so it scales the whole score instead (full at FLAT_FULL of the ground).
WEIGHTS = {"road": 2.0, "restricted": 2.0, "campSite": 1.5, "facilities": 1.0, "bed": 0.5}
FLAT_FULL = 0.4
SAME_PLACE_KM = 0.3  # listings closer than this to one already kept are taken as the same place (a resort's hall, its block)

FILTERS = (
    "nwr/amenity=restaurant,fast_food,cafe,food_court",
    "nwr/tourism=hotel,motel,guest_house,hostel,chalet,apartment,camp_site,caravan_site",
    "nwr/leisure=resort",
    "nw/amenity=toilets,drinking_water",
)
NOT_CHECKED = ("Nobody has checked these. Places to eat and stay are what OpenStreetMap shows: they may have closed or "
               "may not open at night. Campability judges the ground from maps, never permission: do not camp on private "
               "land, or in a forest without the forest department's leave.")


def english_name(tags: dict) -> tuple[str | None, str | None]:
    """The English name and, when the map's own name is in another script, that name."""
    name = (tags.get("name") or "").strip()
    english = (tags.get("name:en") or tags.get("int_name") or "").strip()
    latin = bool(name) and all(ord(ch) < 0x250 or ch in "’‘–—" for ch in name)
    if english:
        return english, (name if name and not latin and name != english else None)
    return (name, None) if latin else (None, name or None)


def kind_of(tags: dict) -> tuple[str, str] | None:
    """("food" or "sleep" or "facility", plain kind), or None."""
    amenity, tourism, leisure = tags.get("amenity"), tags.get("tourism"), tags.get("leisure")
    named = (tags.get("name") or "").lower() + " " + (tags.get("name:en") or "").lower()
    if amenity == "restaurant":
        return "food", "dhaba" if "dhaba" in named or "dhaba" in (tags.get("cuisine") or "") else "restaurant"
    if amenity in ("fast_food", "cafe", "food_court"):
        return "food", {"fast_food": "fast food", "cafe": "café", "food_court": "food court"}[amenity]
    if tourism == "guest_house":
        return "sleep", "homestay" if tags.get("guest_house") == "homestay" or "homestay" in named or "home stay" in named else "guest house"
    if tourism in ("hotel", "motel", "hostel", "chalet", "apartment"):
        return "sleep", {"chalet": "cottage"}.get(tourism, tourism)
    if tourism in ("camp_site", "caravan_site"):
        return "sleep", "camp site"
    if leisure == "resort":
        return "sleep", "resort"
    if amenity in ("toilets", "drinking_water"):
        return "facility", "toilets" if amenity == "toilets" else "drinking water"
    return None


def read_features() -> list[dict]:
    """Every place to eat, place to stay and toilet or tap in both zones, as points, each record once."""
    found, seen = [], set()
    for zone in ZONES:
        for feature in osm.features(zone_pbf(zone), *FILTERS, name=f"comforts-{zone}"):
            if feature["osm"] in seen:
                continue
            seen.add(feature["osm"])
            tags = feature["properties"]
            kind = kind_of(tags)
            if not kind:
                continue
            geometry = osm.geometry(feature)
            point = geometry if geometry.geom_type == "Point" else geometry.representative_point()
            english, local = english_name(tags)
            if kind[0] != "facility" and not (english or local):
                continue  # an unnamed place cannot be found or asked about
            found.append({"group": kind[0], "kind": kind[1], "name": english, "localName": local, "lat": point.y, "lon": point.x,
                          "osm": feature["osm"], "openingHours": tags.get("opening_hours")})
    return found


def km_to(lat: float, lon: float, lats: np.ndarray, lons: np.ndarray) -> np.ndarray:
    """Great-circle distances, km."""
    p1, p2 = math.radians(lat), np.radians(lats)
    a = np.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * np.cos(p2) * np.sin(np.radians(lons - lon) / 2) ** 2
    return 2 * 6371.0 * np.arcsin(np.sqrt(np.minimum(a, 1)))


class Nearby:
    """The features, grouped, for finding the nearest to a point."""

    def __init__(self, features: list[dict]):
        self.groups = {}
        for group in ("food", "sleep", "facility"):
            items = [f for f in features if f["group"] == group]
            self.groups[group] = (items, np.array([f["lat"] for f in items]), np.array([f["lon"] for f in items]))

    def nearest(self, group: str, lat: float, lon: float, within: float, most: int, kind: str | None = None) -> list[dict]:
        items, lats, lons = self.groups[group]
        if not items:
            return []
        d = km_to(lat, lon, lats, lons)
        order: list[int] = []
        for i in np.argsort(d):
            if d[i] > within or len(order) == most:
                break
            if kind is not None and items[i]["kind"] != kind:
                continue
            if any(km_to(items[i]["lat"], items[i]["lon"], np.array([items[j]["lat"]]), np.array([items[j]["lon"]]))[0] < SAME_PLACE_KM for j in order):
                continue
            order.append(int(i))
        return [{**{k: v for k, v in items[i].items() if k not in ("group", "lat", "lon") and v is not None},
                 "lat": round(items[i]["lat"], 5), "lon": round(items[i]["lon"], 5), "km": round(float(d[i]), 1)} for i in order]


def flat_share(terrain: Copernicus, lat: float, lon: float) -> float:
    """The share of ground within 150 m whose slope is gentle enough for a tent, from 30 m heights."""
    grid = terrain.fine((lat, lon), FLAT_WITHIN_M / 1000 + 0.1)
    dy = grid.step * 111_195.0
    dx = dy * math.cos(math.radians(lat))
    gy, gx = np.gradient(grid.z, dy, dx)
    slope = np.degrees(np.arctan(np.hypot(gx, gy)))
    rows = grid.north - (np.arange(grid.z.shape[0])) * grid.step
    columns = grid.west + (np.arange(grid.z.shape[1])) * grid.step
    near = np.hypot((rows[:, None] - lat) * 111_195.0, (columns[None, :] - lon) * 111_195.0 * math.cos(math.radians(lat))) <= FLAT_WITHIN_M
    return float((slope[near] <= FLAT_DEGREES).mean()) if near.any() else 0.0


def restricted_km(content: Path, lat: float, lon: float, cache: dict) -> float | None:
    """Distance to the nearest restricted land the map shows, km, looking in this square and its neighbours."""
    best = None
    for a in range(math.floor(lat) - 1, math.floor(lat) + 2):
        for b in range(math.floor(lon) - 1, math.floor(lon) + 2):
            key = f"{a}_{b}"
            if key not in cache:
                path = content / "restricted" / f"{key}.json"
                cache[key] = [shapely.make_valid(shape(x["shape"])) for x in json.loads(path.read_text())["areas"] if x.get("restricts")] if path.exists() else []
            for s in cache[key]:
                d = s.distance(shapely.Point(lon, lat)) * 111.195  # degrees to km, near enough for a check of 1 km
                best = d if best is None else min(best, d)
    return best


def campability(spot: dict, flat: float, nearby: Nearby, restricted: float | None) -> dict:
    lat, lon = spot["lat"], spot["lon"]
    camp_sites = nearby.nearest("sleep", lat, lon, 10.0, 1, kind="camp site")
    facilities = nearby.nearest("facility", lat, lon, FACILITY_KM, 1)
    bed = nearby.nearest("sleep", lat, lon, BACKUP_BED_KM, 1)
    road_km = spot.get("roadKm")
    parts = {
        "road": 0.0 if road_km is None else max(0.0, min(1.0, (3.0 - road_km) / 2.7)),
        "restricted": 1.0 if restricted is None or restricted >= 1.0 else 0.3 + 0.7 * max(0.0, restricted - 0.1) / 0.9,
        "campSite": 0.0 if not camp_sites else 1.0 if camp_sites[0]["km"] <= 2 else 0.5,
        "facilities": 1.0 if facilities else 0.0,
        "bed": 1.0 if bed else 0.0,
    }
    gate = min(1.0, flat / FLAT_FULL)
    score = 10 * gate * sum(WEIGHTS[k] * v for k, v in parts.items()) / sum(WEIGHTS.values())
    parts = {"flat": gate, **parts}
    words = [
        f"{round(100 * flat)}% of the ground within 150 m is gentle enough for a tent." if flat >= 0.05 else "The ground within 150 m is steep: no flat patch for a tent.",
        "No road or track on the map near it." if road_km is None else f"A road or track about {road_km:g} km away." if road_km >= 0.1 else "Right by a road or track.",
    ]
    if restricted is not None and restricted < 1.0:
        words.append(f"Restricted land about {restricted:.1f} km away: stay out of it.")
    if camp_sites:
        words.append(f"A camp site on the map {camp_sites[0]['km']:g} km away.")
    words.append(f"Toilets or drinking water on the map within {FACILITY_KM:g} km." if facilities else f"No toilets or drinking water on the map within {FACILITY_KM:g} km: bring your own.")
    return {"score": round(score, 1), "parts": {k: round(v, 2) for k, v in parts.items()}, "words": words}


def make_comforts(content: Path, ledger: Ledger) -> None:
    spots = json.loads((content / "spots.json").read_text())["spots"]
    areas = {}
    for path in sorted((REPO / "src" / "content" / "regions").glob("*/areas.json")):
        for area_id, area in json.loads(path.read_text())["areas"].items():
            areas[area_id] = area["at"]
    nearby = Nearby(read_features())
    counts = {g: len(nearby.groups[g][0]) for g in nearby.groups}
    print(f"{counts['food']} places to eat, {counts['sleep']} to stay, {counts['facility']} toilets and taps")
    terrain = Copernicus(fetch_tile_list(), highest=load("bengaluru").horizon.highest_m)  # the same check as the spots step
    restricted_cache: dict = {}
    places = {}
    for spot in spots:
        lat, lon = spot["lat"], spot["lon"]
        flat = flat_share(terrain, lat, lon)
        places[f"{lat},{lon}"] = {
            "food": nearby.nearest("food", lat, lon, FOOD_KM, MOST),
            "sleep": nearby.nearest("sleep", lat, lon, SLEEP_KM, MOST),
            "camp": campability(spot, flat, nearby, restricted_km(content, lat, lon, restricted_cache)),
        }
    for area_id, at in areas.items():
        places[area_id] = {"food": nearby.nearest("food", at["lat"], at["lon"], FOOD_KM, MOST),
                           "sleep": nearby.nearest("sleep", at["lat"], at["lon"], SLEEP_KM, MOST)}
    _osm_layer(ledger)
    # The heights read here are around the same spots the spots step read, whose tiles its "elevation" layer records.
    if "elevation" not in ledger.layers:
        raise RuntimeError("Run the spots step first: its elevation layer covers the heights read here")
    out = content / "comforts.json"
    write_json(out, {
        **ledger.header("openstreetmap-states", "elevation"),
        "notChecked": NOT_CHECKED,
        "method": (f"Nearest {MOST} places to eat within {FOOD_KM:g} km and to stay within {SLEEP_KM:g} km, straight-line distance, from "
                   f"OpenStreetMap (amenity restaurant, fast_food, cafe, food_court; tourism hotel, motel, guest_house, hostel, chalet, "
                   f"apartment, camp_site, caravan_site; leisure resort), named places only. Campability 0 to 10, spots only: flat ground "
                   f"(share of 30 m cells within {FLAT_WITHIN_M:g} m with slope at most {FLAT_DEGREES:g} degrees) scales the whole score, "
                   f"in full from {FLAT_FULL:.0%} of the ground; then the way in (full marks within 0.3 km of a road or track, none beyond 3 km), restricted land (full marks beyond 1 km), "
                   f"a camp site within 2 km (half within 10 km), toilets or drinking water within {FACILITY_KM:g} km, and a bed within "
                   f"{BACKUP_BED_KM:g} km, weighted {WEIGHTS}. Listings within {SAME_PLACE_KM:g} km of one already kept are left out as the same place. Keys: a spot's \"lat,lon\" as in spots.json, or a dark area's id."),
        "counts": counts,
        "places": places,
    })
    ledger.output(out)
    ledger.command("comforts", "uv run python -m cosmos_pipeline.states comforts",
                   "osmium tags-filter and export on both zones' extracts; Copernicus 30 m heights around each spot")
    scores = [p["camp"]["score"] for p in places.values() if "camp" in p]
    print(f"{len(places)} places; campability from {min(scores)} to {max(scores)}, middle {sorted(scores)[len(scores) // 2]}")
