"""The six states' borders, the atlas over them in 1 degree tiles, and the restricted land in each tile.

Borders come from OpenStreetMap's state boundaries in the southern-zone and western-zone extracts. Maharashtra's
boundary is not whole in the western-zone extract, so it is the zone's own outline less Gujarat, Dadra and Nagar
Haveli and Daman and Diu, Goa, Karnataka and Telangana: a few kilometres of its neighbours' edges may come with it.

Each darkness tile is a region darkness grid (darkness.write_grid), so the app reads it with the same code. Its
change since 2014 is worked out per 0.05 degree square, the grid's own change square, with the regions' rules
([darkness.change] in regions/bengaluru.toml), as one convolution: satellite light pooled into the squares, then
weighted by distance to the power -2.5 within 100 km, nearer than 1 km counting as 1 km, at the six states' middle
latitude. Coarser than a region's own change, which is used first wherever a region has one.
"""

import hashlib
import json
import math
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import mapping, shape

from . import darkness, nightlights, osm, screen
from .provenance import Ledger, sha256_file, write_json
from .settings import CACHE, load

STATES = ("Telangana", "Andhra Pradesh", "Karnataka", "Tamil Nadu", "Maharashtra", "Kerala")
ZONES = {"southern": "southern-zone-261226.osm.pbf", "western": "western-zone-261226.osm.pbf"}
WORK = CACHE / "states"
SQUARE = darkness.SIDE * darkness.ATLAS_CELL  # 0.05 degrees
MIDDLE_LATITUDE = 15.0


def zone_pbf(zone: str) -> Path:
    path = CACHE / "downloads" / ZONES[zone]
    if not path.exists():
        raise FileNotFoundError(f"{path.name} is missing: run a region's tiles step first, which downloads it")
    return path


def _boundaries(zone: str) -> list[dict]:
    picked = WORK / f"admin-{zone}.osm.pbf"
    exported = WORK / f"admin-{zone}.geojsonseq"
    WORK.mkdir(parents=True, exist_ok=True)
    osm.run("osmium", "tags-filter", "--overwrite", "-o", str(picked), str(zone_pbf(zone)), "r/boundary=administrative")
    osm.run("osmium", "export", "--overwrite", "-f", "geojsonseq", "-x", "print_record_separator=false", "--geometry-types=polygon",
            "-o", str(exported), str(picked))
    with open(exported) as file:
        return [json.loads(line) for line in file]


NAGPUR_NEIGHBOURS = ("Amravati", "Wardha", "Chandrapur", "Bhandara", "Gondiya")


def make_outline(content: Path, ledger: Ledger) -> None:
    states, districts = {}, []
    for zone in ZONES:
        for feature in _boundaries(zone):
            tags = feature["properties"]
            name = tags.get("name:en") or tags.get("name")
            if tags.get("admin_level") == "4" and name:
                states[name] = shapely.make_valid(shape(feature["geometry"]))
            elif tags.get("admin_level") == "5" and name:
                others = [tags[key] for key in ("name", "alt_name", "old_name", "official_name", "name:kn", "name:te", "name:ta", "name:ml", "name:mr")
                          if tags.get(key) and tags[key] != name]
                districts.append({"name": name, "others": others, "zone": zone, "shape": shapely.make_valid(shape(feature["geometry"]))})
    western = osm.read_poly((CACHE / "downloads" / "western-zone.poly").read_text())
    goa = shapely.union_all([d["shape"] for d in districts if d["name"] in ("North Goa", "South Goa")])
    others = [states[name] for name in ("Gujarat", "Dadra and Nagar Haveli and Daman and Diu", "Karnataka", "Telangana")]
    # The western zone's own border runs far out to sea, so what is left once the neighbours are taken away is clipped to
    # Maharashtra's districts. Nagpur's border is cut by the extract and missing, so the land among the districts
    # around it stands in for it. The districts are those the zone's Maharashtra relation lists, matched by name.
    rest = western.difference(shapely.union_all([*others, goa]))
    named = [d for d in districts if d["zone"] == "western" and rest.covers(d["shape"].representative_point())
             and d["name"] not in ("North Goa", "South Goa")]
    around_nagpur = shapely.convex_hull(shapely.union_all([d["shape"] for d in named if d["name"] in NAGPUR_NEIGHBOURS]))
    land = shapely.union_all([*[d["shape"] for d in named], around_nagpur]).buffer(0.01)
    states["Maharashtra"] = shapely.make_valid(rest.intersection(land))
    missing = [name for name in STATES if name not in states]
    if missing:
        raise RuntimeError(f"No border for {', '.join(missing)}")
    kept = []
    for d in districts:
        point = d["shape"].representative_point()
        state = next((name for name in STATES if states[name].covers(point)), None)
        if state:
            kept.append({"type": "Feature", "properties": {"district": d["name"], "others": d["others"], "state": state}, "geometry": mapping(d["shape"])})
    (WORK / "districts.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": kept}))
    (WORK / "states.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": [
        {"type": "Feature", "properties": {"state": name}, "geometry": mapping(states[name])} for name in STATES]}))

    _osm_layer(ledger)
    simple = {name: shapely.simplify(states[name], 0.01, preserve_topology=True) for name in STATES}
    path = content / "outline.json"
    write_json(path, {
        **ledger.header("openstreetmap-states"),
        "note": "The six states' borders, simplified to about 1 km, to tell whether a spot is inside them. Maharashtra's may take in a kilometre or so of its neighbours' edges, and of Madhya Pradesh north of Nagpur.",
        "states": {name: _rounded(mapping(simple[name])) for name in STATES},
    })
    ledger.output(path)
    ledger.command("outline", "uv run python -m cosmos_pipeline.states outline", "state and district boundaries from the two zone extracts")
    print(f"{len(STATES)} states, {len(kept)} districts")


def _osm_layer(ledger: Ledger) -> None:
    sums = "".join(f"{name}:{sha256_file(zone_pbf(zone))}" for zone, name in ZONES.items())
    ledger.layer("openstreetmap-states", source="OpenStreetMap, Geofabrik's India southern-zone and western-zone extracts",
                 url="https://download.geofabrik.de/asia/india.html", version="261226", licence="ODbL 1.0, © OpenStreetMap contributors",
                 checksum="sha256:" + hashlib.sha256(sums.encode()).hexdigest(), note="The checksum is of the two extracts' own checksums")


def _rounded(geometry: dict, places: int = 4) -> dict:
    def walk(value):
        if isinstance(value, (list, tuple)):
            return [walk(v) for v in value] if not isinstance(value[0], (int, float)) else [round(v, places) for v in value]
        return value
    return {"type": geometry["type"], "coordinates": walk(geometry["coordinates"])}


def six_states() -> shapely.Geometry:
    path = WORK / "states.geojson"
    if not path.exists():
        raise FileNotFoundError("Run the outline step first")
    return shapely.union_all([shape(f["geometry"]) for f in json.loads(path.read_text())["features"]])


def tiles_over(area: shapely.Geometry, margin: float = 0.05) -> list[tuple[int, int]]:
    """Every whole-degree square, by its south-west corner, that touches the area or comes within `margin` of it."""
    grown = area.buffer(margin)
    west, south, east, north = grown.bounds
    return [(lat, lon) for lat in range(math.floor(south), math.ceil(north)) for lon in range(math.floor(west), math.ceil(east))
            if grown.intersects(shapely.box(lon, lat, lon + 1, lat + 1))]


def tile_key(lat: int, lon: int) -> str:
    return f"{lat}_{lon}"


# Darkness


def _pooled_change(ledger: Ledger) -> tuple[dict, float, float]:
    """The change since 2014 at every 0.05 degree square over the satellite tiles, and the grid's north-west corner."""
    change = load("bengaluru").change
    tiles = [(h, v) for h in (25, 26) for v in (6, 7, 8)]
    files = nightlights.wanted_files((change.from_year, change.to_year), tiles)
    secret = None
    paths = {}
    for entry in files:
        path = nightlights.FOLDER / entry["name"]
        if not path.exists():
            secret = secret or nightlights.token()
            if not secret:
                raise RuntimeError(nightlights.NO_TOKEN)
            path = nightlights.download(entry, secret)
        paths[(entry["year"], entry["tile"])] = path
    per = round(SQUARE / nightlights.CELL)  # satellite cells along a square's side: 12
    west, north = nightlights.tile_bounds(25, 6)["west"], nightlights.tile_bounds(25, 6)["north"]
    rows, columns = 3 * nightlights.CELLS // per, 2 * nightlights.CELLS // per
    light = {year: np.zeros((rows, columns)) for year in (change.from_year, change.to_year)}
    good = np.ones((3 * nightlights.CELLS, 2 * nightlights.CELLS), dtype=bool)
    full = {year: np.zeros((3 * nightlights.CELLS, 2 * nightlights.CELLS)) for year in light}
    for (year, (h, v)), path in paths.items():
        radiance, usable = nightlights.read_tile(path, h, v)
        r, c = slice((v - 6) * nightlights.CELLS, (v - 5) * nightlights.CELLS), slice((h - 25) * nightlights.CELLS, (h - 24) * nightlights.CELLS)
        full[year][r, c] = np.nan_to_num(radiance)
        good[r, c] &= usable
    pool = lambda a: a.reshape(rows, per, columns, per).sum(axis=(1, 3))  # noqa: E731
    for year in light:
        light[year] = pool(full[year] * good)
    share = pool(good.astype(float)) / per**2

    # The kernel: weight of a square at each offset, by the distance between square middles.
    km_lat = SQUARE * 111.2
    km_lon = km_lat * math.cos(math.radians(MIDDLE_LATITUDE))
    reach = math.ceil(change.reach_km / km_lon)
    dy, dx = np.meshgrid(np.arange(-reach, reach + 1), np.arange(-reach, reach + 1), indexing="ij")
    km = np.hypot(dy * km_lat, dx * km_lon)
    kernel = np.where(km <= change.reach_km, np.maximum(km, change.near_km) ** -change.falloff, 0.0)

    def convolve(a: np.ndarray) -> np.ndarray:
        shape_ = (a.shape[0] + kernel.shape[0] - 1, a.shape[1] + kernel.shape[1] - 1)
        out = np.fft.irfft2(np.fft.rfft2(a, shape_) * np.fft.rfft2(kernel, shape_), shape_)
        return out[reach:reach + a.shape[0], reach:reach + a.shape[1]]

    before, after = convolve(light[change.from_year]), convolve(light[change.to_year])
    coverage = convolve(share) / convolve(np.ones_like(share))
    lines = sorted(f"{p.name} {sha256_file(p)}" for p in paths.values())
    ledger.layer("night-lights", source=f"NASA Black Marble {nightlights.PRODUCT}, yearly night lights, Collection 2, from LAADS DAAC",
                 url=nightlights.PRODUCT_PAGE, version=f"collection 2 (002): {change.from_year} and {change.to_year}",
                 licence="NASA Earth science data: free and open, no restrictions on use",
                 checksum="sha256:" + hashlib.sha256("\n".join(lines).encode()).hexdigest(), note="Tiles h25v06 to h26v08: " + "; ".join(lines))
    return {"before": before, "after": after, "coverage": coverage, "rules": change}, west, north


def _change_at(pooled: dict, west: float, north: float, lat: float, lon: float) -> dict | None:
    i, j = math.floor((north - lat) / SQUARE), math.floor((lon - west) / SQUARE)
    if not (0 <= i < pooled["before"].shape[0] and 0 <= j < pooled["before"].shape[1]):
        return None
    rules = pooled["rules"]
    before, after, coverage = float(pooled["before"][i, j]), float(pooled["after"][i, j]), float(pooled["coverage"][i, j])
    ratio = after / before if before > 1e-9 else None
    if coverage < rules.coverage:
        verdict = "unclear"
    elif ratio is None:
        verdict = "may-have-brightened" if after > 1e-9 else "no-clear-rise"
    else:
        verdict = "may-have-brightened" if ratio >= rules.rise else "no-clear-rise"
    return {"fromYear": rules.from_year, "toYear": rules.to_year, "ratio": None if ratio is None else round(min(ratio, 655), 2),
            "coverage": round(min(max(coverage, 0), 1), 3), "verdict": verdict}


def make_darkness_tiles(content: Path, ledger: Ledger) -> None:
    folder = content / "darkness"
    folder.mkdir(parents=True, exist_ok=True)
    for old in folder.glob("*.bin"):
        old.unlink()
    ledger.forget_outputs_under(folder)
    atlas = darkness.Atlas(darkness.fetch_atlas(ledger))
    pooled, west, north = _pooled_change(ledger)
    tiles = {}
    try:
        for lat, lon in tiles_over(six_states()):
            layout = darkness.grid_layout(atlas, {"north": lat + 1, "south": lat, "west": lon, "east": lon + 1})
            change = {key: _change_at(pooled, west, north, *at) for key, at in darkness.change_squares(layout).items()}
            path = folder / f"{tile_key(lat, lon)}.bin"
            grid = darkness.write_grid(atlas, layout, change, path)
            tiles[tile_key(lat, lon)] = {k: v for k, v in grid.items() if k not in ("brightness",)} | {"brightness": {k: v for k, v in grid["brightness"].items() if k != "note"}}
            ledger.output(path)
    finally:
        atlas.close()
    rules = pooled["rules"]
    path = folder / "index.json"
    write_json(path, {
        **ledger.header("sky-brightness", "night-lights", "openstreetmap-states"),
        "note": "The 2015 atlas over the six states, one darkness grid for each whole-degree square, keyed by its south-west corner. Each reads like a region's darkness-grid.bin.",
        "fromYear": rules.from_year, "toYear": rules.to_year,
        "method": __doc__.split("\n\n")[2].replace("\n", " "),
        "tiles": tiles,
    })
    ledger.output(path)
    ledger.command("darkness", "uv run python -m cosmos_pipeline.states darkness", f"{len(tiles)} tiles")
    print(f"{len(tiles)} darkness tiles")


# Restricted land


def make_restricted(content: Path, ledger: Ledger) -> None:
    area = six_states()
    grown = shapely.simplify(area.buffer(0.05), 0.01)
    shapely.prepare(grown)
    areas = []
    for zone in ZONES:
        loaded = screen.load_areas(zone_pbf(zone))
        print(f"{len(loaded)} areas in the {zone} zone")
        areas += [found for found in loaded if grown.intersects(found.shape)]
    seen, unique = set(), []
    for found in areas:
        if found.osm not in seen:
            seen.add(found.osm)
            unique.append(found)
    folder = content / "restricted"
    folder.mkdir(parents=True, exist_ok=True)
    for old in folder.glob("*.json"):
        old.unlink()
    ledger.forget_outputs_under(folder)
    _osm_layer(ledger)
    tree = shapely.STRtree([a.shape for a in unique])
    written = 0
    for lat, lon in tiles_over(area):
        # Land within about 4 km of the square counts, so a spot near the square's edge still hears of it.
        box = shapely.box(lon - 0.04, lat - 0.04, lon + 1.04, lat + 1.04)
        features = []
        for index in tree.query(box):
            a = unique[index]
            piece = shapely.simplify(a.shape.intersection(box), 0.0005, preserve_topology=True)
            if piece.is_empty or piece.geom_type not in ("Polygon", "MultiPolygon"):
                continue
            features.append({"osm": a.osm, "name": a.name, "kind": a.kind, "restricts": a.restricts, "shape": _rounded(mapping(piece))})
        if not features:
            continue
        path = folder / f"{tile_key(lat, lon)}.json"
        write_json(path, {"note": "Land the map marks as protected, military or reserved forest, within about 4 km of this square. Approximate: a caution, not a guarantee.",
                          "areas": sorted(features, key=lambda f: f["osm"])})
        ledger.output(path)
        written += 1
    path = folder / "index.json"
    write_json(path, {**ledger.header("openstreetmap-states"), "note": "Squares with restricted land, by south-west corner.",
                      "tiles": sorted(p.stem for p in folder.glob("*.json") if p.stem != "index")})
    ledger.output(path)
    ledger.command("restricted", "uv run python -m cosmos_pipeline.states restricted", f"{len(unique)} areas in {written} squares")
    print(f"{len(unique)} restricted areas in {written} squares")
