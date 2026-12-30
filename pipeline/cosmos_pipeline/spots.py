"""Exact horizons for the six states' named high places, and the best of them for a night under the stars.

None of these places has been checked by anyone. The app shows them with that said first and loudest: it judges the
sky from maps and models, and knows nothing about whether a place is open at night, safe, legal to be at, or how
the last stretch goes. That was the owner's decision in December 2026 ("the app judges, with a huge asterisk").

1. Candidates: every peak, hill, viewpoint, fort and camp site in the place index (gazetteer.py), leaving out any
   that shares a name with an unpublished destination or a lead, near or far (decision D7: search may find such a
   place elsewhere, but Cosmos never suggests one).
2. Their horizons, from Copernicus 30 m heights (terrain.py, horizon.py): from the highest ground within 150 m of
   the map's point for a peak or hill, where people stand and where the map's point often misses by a little;
   from the point itself for the rest. Every 30 m cell counts within FINE_KM; beyond, 270 m blocks at their
   highest point out to FAR_KM. Squares more than half a degree beyond the six states are not loaded.
3. The best: left out if inside restricted land, or within about 100 m of it, or more than MOST_ROAD_KM from any road or track the map shows;
   the rest ranked by darkness (the middle of the 2025 sky glow and Hotham's rule, skyglow.py), open land (the south most), the way in, clear nights and haze, and the best of
   each state kept, at least SPACING_KM apart. The ranking orders; it is never shown as a score.
"""

import base64
import json
import math
import subprocess
from concurrent.futures import ProcessPoolExecutor
from dataclasses import replace
from datetime import date
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import shape

from . import darkness
from .gazetteer import hidden_places, shares_name
from .horizon import Grid, effective_radius, sweep
from .provenance import Ledger, write_json
from .settings import CACHE, load
from .statemap import WORK, ZONES, six_states, tile_key, tiles_over, zone_pbf
from .terrain import BLOCK, CELLS, FOLDER, Copernicus, fetch_tile_list, tile_name, tiles_within

KINDS = ("peak", "hill", "viewpoint", "fort", "camp site")
SUMMIT_M = 150
FINE_KM = 15
FAR_KM = 200
MARGIN = 0.5  # as elevation.py: squares loaded beyond the six states
MOST_ROAD_KM = 4.0
EDGE_DEGREES = 0.001  # about 100 m: closer than this to restricted land counts as inside it
SPACING_KM = 20
PER_STATE = 15
WORKERS = 10
ROADS = ("w/highway=motorway,motorway_link,trunk,trunk_link,primary,primary_link,secondary,secondary_link,tertiary,"
         "tertiary_link,unclassified,residential,service,track,living_street,road")
PAVED = {"motorway", "motorway_link", "trunk", "trunk_link", "primary", "primary_link", "secondary", "secondary_link",
         "tertiary", "tertiary_link", "unclassified", "residential", "living_street", "road", "service"}
NATURAL_SKY = 0.174  # mcd per square metre, as the app's rules


# Horizons


_terrain: Copernicus | None = None
_allowed: set[tuple[int, int]] = set()


def _start(allowed: set[tuple[int, int]], highest: float) -> None:
    global _terrain, _allowed
    _terrain = Copernicus(fetch_tile_list(), highest=highest)
    _allowed = allowed


def _coarse(terrain: Copernicus, at: tuple[float, float], km: float) -> Grid:
    """As Copernicus.coarse, but squares beyond the loaded ones are left out (NaN) rather than downloaded."""
    squares = tiles_within(at, km)
    south, north = min(s[0] for s in squares), max(s[0] for s in squares)
    west, east = min(s[1] for s in squares), max(s[1] for s in squares)
    side = CELLS // BLOCK
    z = np.full(((north - south + 1) * side, (east - west + 1) * side), np.nan)
    for lat0, lon0 in squares:
        if (lat0, lon0) not in _allowed:
            continue
        place = (slice((north - lat0) * side, (north - lat0 + 1) * side), slice((lon0 - west) * side, (lon0 - west + 1) * side))
        z[place] = 0.0 if terrain.path(lat0, lon0) is None else terrain.blocks[(lat0, lon0)]
    middle = (BLOCK - 1) / 2 / CELLS
    return Grid(z=z, north=north + 1 - middle, west=west + middle, step=BLOCK / CELLS)


def _summit(terrain: Copernicus, at: tuple[float, float]) -> tuple[float, float]:
    """The highest 30 m cell within SUMMIT_M of a point."""
    grid = terrain.fine(at, SUMMIT_M / 1000 + 0.05)
    rows, columns = grid.z.shape
    lat = grid.north - np.arange(rows)[:, None] * grid.step
    lon = grid.west + np.arange(columns)[None, :] * grid.step
    metres = np.hypot((lat - at[0]) * 111_195, (lon - at[1]) * 111_195 * math.cos(math.radians(at[0])))
    z = np.where(metres <= SUMMIT_M, grid.z, -np.inf)
    row, column = np.unravel_index(np.argmax(z), z.shape)
    return float(lat[row, 0]), float(lon[0, column])


def _horizon(job: tuple[str, tuple[float, float], bool]) -> tuple[str, float, list[float], float, float, tuple[float, float]]:
    key, at, high = job
    terrain = _terrain
    setting = replace(load("bengaluru").horizon, fine_km=FINE_KM)
    stand = _summit(terrain, at) if high else at
    radius = effective_radius(setting)
    fine = terrain.fine(stand, FINE_KM)
    ground = fine.height(*stand)
    eye = ground + setting.eye_m
    best = np.full(360, -90.0)
    sweep(best, fine, stand, eye, radius, beyond=setting.near_m, within=FINE_KM * 1000)
    coarse = _coarse(terrain, stand, FAR_KM)
    sweep(best, coarse, stand, eye, radius, beyond=FINE_KM * 1000 - coarse.half_diagonal(), within=FAR_KM * 1000)
    top = int(np.argmax(best))
    spare = best.copy()
    found = [sweep(spare, fine, stand, eye, radius, beyond=setting.near_m, within=FINE_KM * 1000, watch=top),
             sweep(spare, coarse, stand, eye, radius, beyond=FINE_KM * 1000 - coarse.half_diagonal(), within=FAR_KM * 1000, watch=top)]
    # Directions with no land at all within reach look down to the sea's horizon.
    dip = -math.degrees(math.acos(radius / (radius + max(0.0, eye))))
    degrees = [max(float(d), dip) for d in best]
    return key, ground, degrees, max(found)[1] / 1000, FAR_KM, stand


def pack(degrees: list[float]) -> str:
    quarters = np.clip(np.round(np.array(degrees) * 4), -128, 127).astype(np.int8)
    return base64.b64encode(quarters.tobytes()).decode()


# The way in


def road_distances(points: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """For each (lon, lat) point, km to the nearest road the map shows, and to the nearest paved or proper road."""
    tree = shapely.STRtree(shapely.points(points))
    any_road = np.full(len(points), np.inf)
    paved = np.full(len(points), np.inf)
    reach = MOST_ROAD_KM / 111.2 * 1.6
    for zone in ZONES:
        folder = CACHE / "features"
        folder.mkdir(parents=True, exist_ok=True)
        picked, exported = folder / f"roads-{zone}.osm.pbf", folder / f"roads-{zone}.geojsonseq"
        if not exported.exists():
            subprocess.run(["osmium", "tags-filter", "--overwrite", "-o", str(picked), str(zone_pbf(zone)), ROADS], check=True)
            subprocess.run(["osmium", "export", "--overwrite", "-f", "geojsonseq", "-x", "print_record_separator=false",
                            "--geometry-types=linestring", "-o", str(exported), str(picked)], check=True)
        lines, kinds = [], []

        def flush():
            if not lines:
                return
            geoms = np.array(lines)
            pairs = tree.query(geoms, predicate="dwithin", distance=reach)
            if pairs.size:
                road, point = pairs
                km = shapely.distance(geoms[road], shapely.points(points[point])) * 111.2
                # Longitude degrees are shorter: a little generous east to west, which only matters within a few km.
                np.minimum.at(any_road, point, km)
                proper = np.array([kinds[i] in PAVED for i in road])
                np.minimum.at(paved, point[proper], km[proper])
            lines.clear()
            kinds.clear()

        with open(exported) as file:
            for line in file:
                feature = json.loads(line)
                lines.append(shapely.linestrings(feature["geometry"]["coordinates"]))
                kinds.append(feature["properties"].get("highway"))
                if len(lines) >= 100_000:
                    flush()
        flush()
    return any_road, paved


# The step


def candidates(content: Path) -> list[dict]:
    index = json.loads((content / "places" / "index.json").read_text())
    kinds = index["kinds"]
    wanted = {kinds.index(k) for k in KINDS}
    # Suggestions stay strict (decision D7): none shares a name with an unpublished destination or a lead, near or far.
    hidden, _ = hidden_places()
    seen, found = set(), []
    for name in index["files"]:
        for entry in json.loads((content / "places" / f"{name}.json").read_text()):
            text, others, kind, lat, lon, district, height = entry
            key = f"{lat:.4f},{lon:.4f}"
            if kind not in wanted or key in seen or any(shares_name([text, *others.split("|")], h) for h in hidden):
                continue
            seen.add(key)
            district_name, state = index["districts"][district]
            found.append({"key": key, "name": text, "others": others, "kind": kinds[kind], "lat": lat, "lon": lon,
                          "district": district_name, "state": state, "heightM": height})
    return sorted(found, key=lambda c: (round(c["lat"]), round(c["lon"]), c["lat"], c["lon"]))


def atlas_at(content: Path, lat: float, lon: float) -> tuple[float | None, float | None, float]:
    """The 2025 sky glow at a point from the six states' darkness tiles, the second model's there, and how much the glow
    grew since 2014 (1 when none found)."""
    index = json.loads((content / "darkness" / "index.json").read_text())
    layout = index["tiles"].get(tile_key(math.floor(lat), math.floor(lon)))
    if not layout:
        return None, None, 1.0
    data = (content / "darkness" / layout["file"]).read_bytes()
    row = math.floor((layout["north"] - lat) / layout["cell"])
    column = math.floor((lon - layout["west"]) / layout["cell"])
    code = int.from_bytes(data[(row * layout["columns"] + column) * 2:][:2], "little")
    brightness = darkness.decode_brightness(code) if code else None
    change = darkness.read_change(content / "darkness" / layout["file"], layout)
    square = change.get((row // layout["change"]["side"], column // layout["change"]["side"]))
    growth = square["ratio"] if square and square["ratio"] and square["ratio"] > 1 else 1.0
    second = None
    if brightness is not None and layout.get("second"):
        cells = layout["rows"] * layout["columns"]
        squares = layout["change"]["rows"] * layout["change"]["columns"]
        ratio = darkness.decode_ratio(data[cells * 2 + squares * 5 + row * layout["columns"] + column])
        second = None if ratio is None else brightness * ratio
    return brightness, second, growth


def make_spots(content: Path, ledger: Ledger) -> None:
    places = candidates(content)
    print(f"{len(places)} high places")
    area = six_states()
    allowed = set(tiles_over(area, MARGIN))
    setting = load("bengaluru").horizon
    jobs = [(p["key"], (p["lat"], p["lon"]), p["kind"] in ("peak", "hill")) for p in places]
    chunk = max(1, len(jobs) // (WORKERS * 8))
    horizons = {}
    with ProcessPoolExecutor(WORKERS, initializer=_start, initargs=(allowed, setting.highest_m)) as pool:
        for i, (key, ground, degrees, km, looked, stand) in enumerate(pool.map(_horizon, jobs, chunksize=chunk)):
            horizons[key] = {"ground": ground, "degrees": degrees, "km": km, "looked": looked, "stand": stand}
            if i % 500 == 0:
                print(f"{i} horizons")
    terrain = Copernicus(fetch_tile_list(), highest=setting.highest_m)
    for lat0, lon0 in allowed:
        terrain.path(lat0, lon0)
    terrain.record(ledger)

    folder = content / "horizons"
    folder.mkdir(parents=True, exist_ok=True)
    for old in folder.glob("*.json"):
        old.unlink()
    ledger.forget_outputs_under(folder)
    by_square: dict[str, dict] = {}
    for p in places:
        h = horizons[p["key"]]
        square = tile_key(math.floor(p["lat"]), math.floor(p["lon"]))
        by_square.setdefault(square, {})[p["key"]] = [round(h["ground"]), pack(h["degrees"]), round(h["km"], 1), h["looked"]]
    for square, found in sorted(by_square.items()):
        path = folder / f"{square}.json"
        write_json(path, {**ledger.header("elevation", "openstreetmap-states"), "places": found})
        ledger.output(path)

    # The best: open, dark, reachable, and outside restricted land.
    restricted = []
    for path in (content / "restricted").glob("*.json"):
        if path.name != "index.json":
            restricted += [shape(a["shape"]) for a in json.loads(path.read_text())["areas"] if a["restricts"]]
    blocked = shapely.STRtree(restricted)
    points = np.array([[p["lon"], p["lat"]] for p in places])
    inside = np.zeros(len(places), dtype=bool)
    # On the edge counts as in: the map draws edges to about 50 m, and a peak on a park's border is in the park.
    hit_point, _ = blocked.query(shapely.points(points), predicate="dwithin", distance=EDGE_DEGREES)
    inside[hit_point] = True
    any_road, paved = road_distances(points)
    haze = json.loads((content / "typical-haze.json").read_text())
    clear = json.loads((REPO_CONTENT / "clear-nights.json").read_text())

    def typical_haze(lat: float, lon: float) -> float | None:
        grid = haze["grid"]
        row, column = math.floor((lat - grid["south"]) / grid["step"]), math.floor((lon - grid["west"]) / grid["step"])
        if not (0 <= row < grid["rows"] and 0 <= column < grid["columns"]):
            return None
        values = [v for m in ("11", "12", "1", "2") if (v := haze["months"][m][row * grid["columns"] + column]) is not None]
        return sum(values) / len(values) if values else None

    def clear_pct(lat: float, lon: float) -> float | None:
        square = clear.get(f"{math.floor(lat)},{math.floor(lon)}")
        return sum(square[0][m] for m in (9, 10, 11, 0, 1, 2, 3)) / 7 if square else None

    ranked = []
    for i, p in enumerate(places):
        if inside[i] or any_road[i] > MOST_ROAD_KM or not shapely.contains_xy(area, p["lon"], p["lat"]):
            continue
        brightness, second, growth = atlas_at(content, p["lat"], p["lon"])
        if brightness is None:
            continue
        h = horizons[p["key"]]["degrees"]
        mean_up = sum(max(0.0, d) for d in h) / 360
        south = max(h[120:241])
        # The middle of the range the two models give, on a log scale. The growth since 2014 is already in both.
        middle = brightness if second is None else math.sqrt(brightness * max(second, 1e-6))
        dark = NATURAL_SKY / (NATURAL_SKY + middle)
        opened = 0.5 * min(1, max(0, 1 - mean_up / 8)) + 0.5 * min(1, max(0, 1 - south / 15))
        way_in = 1.0 if any_road[i] <= 0.3 else max(0.4, 1 - 0.15 * (any_road[i] - 0.3))
        sky = clear_pct(p["lat"], p["lon"])
        air = typical_haze(p["lat"], p["lon"])
        rank = dark * (0.6 + 0.4 * opened) * way_in * (0.5 + 0.5 * (sky if sky is not None else 50) / 100) * min(1, max(0.5, 1.1 - (air or 0.3)))
        ranked.append({**{k: p[k] for k in ("name", "others", "kind", "lat", "lon", "district", "state", "heightM")},
                       "glow": darkness.significant(brightness), "second": None if second is None else darkness.significant(second),
                       "growth": round(growth, 2), "landMean": round(mean_up, 1), "southMost": round(south, 1),
                       "roadKm": round(float(any_road[i]), 1), "pavedKm": None if math.isinf(paved[i]) else round(float(paved[i]), 1),
                       "clearPct": None if sky is None else round(sky), "haze": None if air is None else round(air, 2), "rank": rank})
    chosen = []
    for state in sorted({p["state"] for p in ranked}):
        kept = []
        for p in sorted((p for p in ranked if p["state"] == state), key=lambda p: -p["rank"]):
            if all(math.dist((p["lat"], p["lon"] * math.cos(math.radians(p["lat"]))), (q["lat"], q["lon"] * math.cos(math.radians(q["lat"])))) * 111.2 >= SPACING_KM for q in kept):
                kept.append(p)
            if len(kept) == PER_STATE:
                break
        chosen += kept
    for p in chosen:
        p.pop("rank")
    path = content / "spots.json"
    write_json(path, {
        **ledger.header("openstreetmap-states", "elevation", "viirs-deep-blue-aerosol", "sky-brightness", "night-lights", "second-model"),
        "notChecked": "Nobody has checked any of these places. Cosmos chose them from maps and models: it does not know whether they are open "
                      "at night, safe, legal to be at, or how the last stretch goes.",
        "method": f"Peaks, hills, viewpoints, forts and camp sites the map names, left out if inside restricted land the map marks, or within "
                  f"about 100 m of its edge, or more than "
                  f"{MOST_ROAD_KM:g} km from any road or track it shows. The rest ranked by darkness (the middle, on a log scale, of the 2025 sky glow, the 2015 atlas raised by the "
                  f"growth of satellite light since 2014, and the second model, Hotham's rule on 2025 light), open land (the average height of the land all round, and the highest toward the south, from 30 m heights), the way in "
                  f"(distance to the nearest road or track), clear nights from October to April (NASA POWER) and winter haze (VIIRS Deep Blue). "
                  f"The best {PER_STATE} of each state, at least {SPACING_KM} km apart. The ranking orders; it is not a score.",
        "spots": chosen,
    })
    ledger.output(path)
    ledger.command("spots", "uv run python -m cosmos_pipeline.states spots",
                   f"run on {date.today().isoformat()}; {len(places)} horizons, {len(ranked)} places ranked, {len(chosen)} kept")
    print(f"{len(horizons)} horizons in {len(by_square)} squares; {len(ranked)} ranked; {len(chosen)} kept")


REPO_CONTENT = Path(__file__).resolve().parents[2] / "src" / "content"
