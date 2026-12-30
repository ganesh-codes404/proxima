"""The sky glow of 2025: the 2015 atlas brought up to date with NASA's satellite light.

The World Atlas of Artificial Night Sky Brightness (Falchi and others 2016) models the light of towns in the sky
from satellite data of 2014. Towns have grown since. Here every atlas cell is raised by how much the light reaching it
grew from 2014 to 2025, by NASA Black Marble's yearly night lights (VNP46A4): the satellite light of every 0.05
degree square within 100 km, weighted by distance to the power -2.5 (Walker 1977, PASP 89, 405), nearer than 1 km
counting as 1 km, worked out as one convolution at latitude 15. The growth is smoothed between the squares' middles,
on a log scale, so the map shows no steps.

The growth is never taken below 1. Satellites see little of the blue light of white LEDs, which have replaced most
of India's street lamps, so a fall in what they see is more often a change of lamp than a darker sky, and the real
rise may be larger than the satellite shows. Where too little of the ground was seen well in both years to judge
(the coverage rule of [darkness.change] in regions/bengaluru.toml), the growth of the nearest squares that can be
judged stands in.

The result is laid out exactly like the atlas, on its own cells, over south India, so every step reads it as it
read the atlas (darkness.Atlas). It is made once into the cache and made again only when its inputs change.
"""

import hashlib
import json
import math
import re
from pathlib import Path

import numpy as np
import rasterio
from rasterio.transform import from_origin
from rasterio.windows import Window

from . import darkness, nightlights
from .provenance import Ledger, sha256_file
from .settings import CACHE, load

YEAR = 2025  # the year of the satellite light the atlas is brought up to: [darkness.change] to_year
BOX = {"south": 7.5, "north": 23.5, "west": 71.5, "east": 85.5}  # the six states and both regions, with half a degree to spare
FOLDER = CACHE / "skyglow"
GLOW_FILE = "Sky_Glow_2025_South_India.tif"
GROWTH_FILE = "Sky_Glow_2025_Growth.tif"
MIDDLE_LATITUDE = 15.0
METHOD_VERSION = 1  # change it whenever the method below changes, so the cached files are made again


_POOLED: tuple | None = None


def pooled_change(ledger: Ledger) -> tuple[dict, float, float, float]:
    """The weighted satellite light of 2014 and 2025 at every 0.05 degree square over the satellite tiles.

    Returns the arrays, the grid's west and north edges, and a square's side in degrees. Worked out once a run.
    """
    global _POOLED
    if _POOLED is None:
        _POOLED = _pooled_change(ledger)
    return _POOLED


def _pooled_change(ledger: Ledger) -> tuple[dict, float, float, float]:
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
    per = round(darkness.SIDE * darkness.ATLAS_CELL / nightlights.CELL)  # satellite cells along a square's side: 12
    square = per * nightlights.CELL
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
    km_lat = square * 111.2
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
    return {"before": before, "after": after, "coverage": coverage, "rules": change, "files": lines}, west, north, square


def growth_squares(pooled: dict) -> tuple[np.ndarray, np.ndarray]:
    """The growth of each square on a log scale, never below 0 (a growth of 1), with squares too patchy to judge
    filled from their judged neighbours; and which squares were judged."""
    rules = pooled["rules"]
    before, after, coverage = pooled["before"], pooled["after"], pooled["coverage"]
    judged = (coverage >= rules.coverage) & (before > 1e-9)
    logs = np.where(judged, np.log(np.maximum(after, 1e-12) / np.maximum(before, 1e-12)), 0.0)
    logs = np.maximum(logs, 0.0)
    known = judged.copy()
    # Fill outward, one ring of neighbours at a time, with the mean of the known neighbours.
    while not known.all():
        padded_logs = np.pad(np.where(known, logs, 0.0), 1)
        padded_known = np.pad(known, 1).astype(float)
        total = sum(padded_logs[1 + di:padded_logs.shape[0] - 1 + di, 1 + dj:padded_logs.shape[1] - 1 + dj]
                    for di in (-1, 0, 1) for dj in (-1, 0, 1) if di or dj)
        count = sum(padded_known[1 + di:padded_known.shape[0] - 1 + di, 1 + dj:padded_known.shape[1] - 1 + dj]
                    for di in (-1, 0, 1) for dj in (-1, 0, 1) if di or dj)
        fresh = ~known & (count > 0)
        if not fresh.any():
            break
        logs = np.where(fresh, total / np.maximum(count, 1), logs)
        known = known | fresh
    return logs, judged


def smooth(logs: np.ndarray, west: float, north: float, square: float, lats: np.ndarray, lons: np.ndarray) -> np.ndarray:
    """The log growth at every cell centre (rows by lats, columns by lons), bilinear between the squares' middles."""
    fi = np.clip((north - lats) / square - 0.5, 0, logs.shape[0] - 1)
    fj = np.clip((lons - west) / square - 0.5, 0, logs.shape[1] - 1)
    i0, j0 = np.floor(fi).astype(int), np.floor(fj).astype(int)
    i1, j1 = np.minimum(i0 + 1, logs.shape[0] - 1), np.minimum(j0 + 1, logs.shape[1] - 1)
    di, dj = (fi - i0)[:, None], (fj - j0)[None, :]
    return ((1 - di) * (1 - dj) * logs[np.ix_(i0, j0)] + (1 - di) * dj * logs[np.ix_(i0, j1)]
            + di * (1 - dj) * logs[np.ix_(i1, j0)] + di * dj * logs[np.ix_(i1, j1)])


def _fingerprint(pooled_files: list[str], rules) -> str:
    text = json.dumps({"atlas": darkness.ATLAS_CHECKSUM, "lights": pooled_files, "box": BOX, "method": METHOD_VERSION,
                       "rules": {k: getattr(rules, k) for k in ("from_year", "to_year", "falloff", "near_km", "reach_km", "coverage")}},
                      sort_keys=True)
    return "sha256:" + hashlib.sha256(text.encode()).hexdigest()


def make(ledger: Ledger) -> tuple[Path, Path]:
    """The 2025 sky glow and its growth, laid out like the atlas, made into the cache if missing or out of date."""
    tif = darkness.fetch_atlas(ledger)
    pooled, west, north, square = pooled_change(ledger)
    rules = pooled["rules"]
    if rules.to_year != YEAR:
        raise RuntimeError(f"[darkness.change] to_year is {rules.to_year}, but the sky glow is made for {YEAR}: change both on purpose")
    FOLDER.mkdir(parents=True, exist_ok=True)
    glow_path, growth_path, stamp = FOLDER / GLOW_FILE, FOLDER / GROWTH_FILE, FOLDER / "made.json"
    fingerprint = _fingerprint(pooled["files"], rules)
    made = json.loads(stamp.read_text()) if stamp.exists() else {}
    if not (glow_path.exists() and growth_path.exists() and made.get("fingerprint") == fingerprint):
        atlas = darkness.Atlas(tif)
        try:
            layout = darkness.grid_layout(atlas, BOX)
            values = darkness.atlas_window(atlas, layout)
            nodata = atlas.file.nodata
        finally:
            atlas.close()
        logs, judged = growth_squares(pooled)
        lats = layout["north"] - (np.arange(layout["rows"]) + 0.5) * layout["cell"]
        lons = layout["west"] + (np.arange(layout["columns"]) + 0.5) * layout["cell"]
        growth = np.exp(smooth(logs, west, north, square, lats, lons)).astype(np.float32)
        glow = np.where(values >= 0, values * growth, values).astype(np.float32)
        transform = from_origin(layout["west"], layout["north"], layout["cell"], layout["cell"])
        profile = {"driver": "GTiff", "width": layout["columns"], "height": layout["rows"], "count": 1, "dtype": "float32",
                   "crs": "EPSG:4326", "transform": transform, "tiled": True, "blockxsize": 128, "blockysize": 128}
        # Uncompressed 128 by 128 tiles, like the atlas itself, so scripts/build-sky-glow.mjs reads it the same way.
        with rasterio.open(glow_path, "w", nodata=nodata, **profile) as out:
            out.write(glow, 1)
        with rasterio.open(growth_path, "w", nodata=0, **profile) as out:
            out.write(growth, 1)
        stamp.write_text(json.dumps({"fingerprint": fingerprint, "judgedShare": round(float(judged.mean()), 4), "year": YEAR,
                                     "glow": GLOW_FILE, "west": layout["west"], "north": layout["north"], "cell": layout["cell"],
                                     "columns": layout["columns"], "rows": layout["rows"]}, indent=1) + "\n")
        print(f"Made the {YEAR} sky glow: {layout['rows']} by {layout['columns']} cells; growth from {growth.min():.2f} to {growth.max():.2f}")
    ledger.command("sky-glow", "made by any step that reads the sky glow (pipeline/cosmos_pipeline/skyglow.py)",
                   f"{GLOW_FILE}, the atlas raised by the growth of satellite light from {rules.from_year} to {rules.to_year}; fingerprint {fingerprint}")
    return glow_path, growth_path


def open_glow(ledger: Ledger) -> "darkness.Atlas":
    """The 2025 sky glow, read like the atlas."""
    return darkness.Atlas(make(ledger)[0])


class Growth:
    """How much the sky glow at a point was raised from the atlas, and how well the satellite saw the ground there."""

    def __init__(self, ledger: Ledger):
        _, growth_path = make(ledger)
        self.file = rasterio.open(growth_path)
        self.transform = self.file.transform
        self.pooled, self.west, self.north, self.square = pooled_change(ledger)

    def ratio(self, lat: float, lon: float) -> float:
        row, column = math.floor((lat - self.transform.f) / self.transform.e), math.floor((lon - self.transform.c) / self.transform.a)
        return float(self.file.read(1, window=Window(column, row, 1, 1))[0, 0])

    def change_at(self, lat: float, lon: float) -> dict | None:
        """The change record the app reads (src/lib/map/darkness.ts DarknessAt.change): the growth the sky glow carries."""
        rules = self.pooled["rules"]
        i, j = math.floor((self.north - lat) / self.square), math.floor((lon - self.west) / self.square)
        if not (0 <= i < self.pooled["coverage"].shape[0] and 0 <= j < self.pooled["coverage"].shape[1]):
            return None
        coverage = float(self.pooled["coverage"][i, j])
        ratio = self.ratio(lat, lon)
        verdict = "unclear" if coverage < rules.coverage else "may-have-brightened" if ratio >= rules.rise else "no-clear-rise"
        return {"fromYear": rules.from_year, "toYear": rules.to_year, "ratio": round(min(ratio, 655), 2),
                "coverage": round(min(max(coverage, 0), 1), 3), "verdict": verdict}

    def close(self) -> None:
        self.file.close()


# The second model: Hotham's rule, run on the same 2025 satellite light.
#
# Hotham (2026, Darkest Skies, https://doi.org/10.5281/zenodo.23757708) spreads each patch of ground's light with
# (d² + d0²)^(-alpha/2) out to a reach, and fits one scale to 5,775 Globe at Night sky-meter readings of 2019 to 2025.
# Cosmos uses his published rule and constants (results.json, "model"), not his map, and runs them on NASA Black Marble
# 2025 light over land, on the atlas's own cells. Against Globe at Night in the six states neither model ranks places
# better than the other (docs/decisions.md), and his comes out about 3 times brighter on land, so the app shows the two
# as the ends of a range. Satellites see little of the blue light of white LEDs, in both.

SECOND_FILE = "Sky_Glow_2025_Hotham_Rule_South_India.tif"
HOTHAM_RECORD = "https://doi.org/10.5281/zenodo.23757708"
# results.json in that record, where the constants were read (Zenodo gives its md5 as f5ce900fc6767d632fdd1db7ff3a7ebd)
HOTHAM_RESULTS = "sha256:fe211cd00252a136ae6e964ebef7e15fd7338ebe8637b7af8b1c45498134052a"
HOTHAM_K = 20.458955071638044  # micro cd/m² from nW·cm⁻²·sr⁻¹ times km² of ground, through the kernel
HOTHAM_ALPHA = 2.3
HOTHAM_D0_KM = 1.0
HOTHAM_REACH_KM = 250.0
HOTHAM_KM_PER_DEGREE = 111.195  # his
SECOND_VERSION = 1  # change it whenever the method below changes


def hotham_kernel(latitude: float, cell: float, sub: int = 3) -> np.ndarray:
    """Hotham's kernel between cells `cell` degrees wide at this latitude: (d² + d0²)^(-alpha/2) averaged over sub by
    sub points of each of the two cells, as his own 30 arc-second runs do, and nothing beyond the reach."""
    dy = cell * HOTHAM_KM_PER_DEGREE
    dx = dy * math.cos(math.radians(latitude))
    ny, nx = math.ceil(HOTHAM_REACH_KM / dy), math.ceil(HOTHAM_REACH_KM / dx)
    iy, ix = np.arange(-ny, ny + 1)[:, None], np.arange(-nx, nx + 1)[None, :]
    points = (np.arange(sub) + 0.5) / sub - 0.5
    gaps, counts = np.unique(np.round((points[:, None] - points[None, :]).ravel(), 9), return_counts=True)
    weights = counts / counts.sum()
    kernel = np.zeros((2 * ny + 1, 2 * nx + 1))
    for a, wa in zip(gaps, weights):
        for b, wb in zip(gaps, weights):
            d = np.hypot((iy + a) * dy, (ix + b) * dx)
            kernel += wa * wb * (d * d + HOTHAM_D0_KM**2) ** (-HOTHAM_ALPHA / 2)
    kernel[np.hypot(iy * dy, ix * dx) > HOTHAM_REACH_KM + max(dx, dy)] = 0
    return kernel


def hotham_values(layout: dict, emission: np.ndarray, margin: tuple[int, int]) -> np.ndarray:
    """Artificial brightness overhead by Hotham's rule, mcd/m², on the layout's cells. `emission` is each cell's
    radiance times km² of ground, on the same cells with `margin` (rows, columns) more on every side."""
    rows, columns, cell = layout["rows"], layout["columns"], layout["cell"]
    margin_rows, margin_columns = margin
    out = np.zeros((rows, columns))
    band = max(1, round(2.0 / cell))  # two degrees of latitude, each with the kernel of its middle
    for first in range(0, rows, band):
        last = min(first + band, rows)
        kernel = hotham_kernel(layout["north"] - (first + last) / 2 * cell, cell)
        ky, kx = kernel.shape[0] // 2, kernel.shape[1] // 2
        if ky > margin_rows or kx > margin_columns:
            raise ValueError("The margin is narrower than Hotham's reach")
        block = emission[first + margin_rows - ky:last + margin_rows + ky]
        shape = (block.shape[0] + kernel.shape[0] - 1, block.shape[1] + kernel.shape[1] - 1)
        full = np.fft.irfft2(np.fft.rfft2(block, shape) * np.fft.rfft2(kernel, shape), shape)
        out[first:last] = full[2 * ky:2 * ky + last - first, kx + margin_columns:kx + margin_columns + columns]
    return np.maximum(out, 0) * HOTHAM_K / 1000


def light_2025_fine(lights: list[str]) -> np.ndarray:
    """2025 satellite light over land, radiance times km² of ground, on the satellite's own 15 arc-second cells over
    tiles h25 to h26 and v06 to v08: 30 degrees north to 0, 70 to 90 degrees east."""
    n = nightlights.CELLS
    radiance = np.zeros((3 * n, 2 * n), dtype=np.float32)
    for line in lights:
        name = line.split()[0]
        if f".A{YEAR}001." not in name:
            continue
        found = re.search(r"\.h(\d\d)v(\d\d)\.", name)
        h, v = int(found[1]), int(found[2])
        path = nightlights.FOLDER / name
        light, usable = nightlights.read_tile(path, h, v)
        land = nightlights.read_land(path)
        radiance[(v - 6) * n:(v - 5) * n, (h - 25) * n:(h - 24) * n] = np.where(usable & land, light, 0)
    north0 = nightlights.tile_bounds(25, 6)["north"]
    latitudes = north0 - (np.arange(3 * n) + 0.5) * nightlights.CELL
    radiance *= ((nightlights.CELL * HOTHAM_KM_PER_DEGREE) ** 2 * np.cos(np.radians(latitudes)))[:, None].astype(np.float32)
    return radiance


def fine_to_cells(layout: dict, fine: np.ndarray, reach_km: float) -> tuple[np.ndarray, tuple[int, int]]:
    """Values on the satellite's 15 arc-second cells (light_2025_fine's window), summed onto the atlas's cells over the
    layout and a margin as wide as `reach_km`. The atlas's cells are 2 by 2 of the satellite's, to within 1% of a cell."""
    n, cell = nightlights.CELLS, layout["cell"]
    north0, west0 = nightlights.tile_bounds(25, 6)["north"], nightlights.tile_bounds(25, 6)["west"]
    margin_rows = math.ceil(reach_km / (cell * HOTHAM_KM_PER_DEGREE))
    farthest = max(abs(layout["north"] + margin_rows * cell), abs(layout["north"] - (layout["rows"] + margin_rows) * cell))
    margin_columns = math.ceil(reach_km / (cell * HOTHAM_KM_PER_DEGREE * math.cos(math.radians(farthest))))
    north, west = layout["north"] + margin_rows * cell, layout["west"] - margin_columns * cell
    rows, columns = layout["rows"] + 2 * margin_rows, layout["columns"] + 2 * margin_columns
    first_row, first_column = (north0 - north) / nightlights.CELL, (west - west0) / nightlights.CELL
    r0, c0 = round(first_row), round(first_column)
    if abs(first_row - r0) > 0.05 or abs(first_column - c0) > 0.05 or abs(2 * nightlights.CELL - cell) > 1e-6:
        raise ValueError("The atlas's cells are not 2 by 2 of the satellite's here")
    patches = np.zeros((2 * rows, 2 * columns), dtype=np.float32)
    top, bottom = max(r0, 0), min(r0 + 2 * rows, 3 * n)
    left, right = max(c0, 0), min(c0 + 2 * columns, 2 * n)
    patches[top - r0:bottom - r0, left - c0:right - c0] = fine[top:bottom, left:right]
    return patches.reshape(rows, 2, columns, 2).sum(axis=(1, 3), dtype=np.float64), (margin_rows, margin_columns)


def _emission_2025(layout: dict, lights: list[str]) -> tuple[np.ndarray, tuple[int, int]]:
    """2025 satellite light over land, radiance times km², summed onto the atlas's cells over the layout and a margin
    as wide as Hotham's reach."""
    return fine_to_cells(layout, light_2025_fine(lights), HOTHAM_REACH_KM)


def make_second(ledger: Ledger) -> Path:
    """Hotham's rule on 2025 light, laid out exactly like the sky glow, made into the cache if missing or out of date."""
    glow_path, _ = make(ledger)
    pooled = pooled_change(ledger)[0]
    lights = [line for line in pooled["files"] if f".A{YEAR}001." in line]
    path, stamp = FOLDER / SECOND_FILE, FOLDER / "second.json"
    fingerprint = "sha256:" + hashlib.sha256(json.dumps({
        "glow": json.loads((FOLDER / "made.json").read_text())["fingerprint"], "lights": lights, "version": SECOND_VERSION,
        "hotham": [HOTHAM_K, HOTHAM_ALPHA, HOTHAM_D0_KM, HOTHAM_REACH_KM, HOTHAM_KM_PER_DEGREE]}, sort_keys=True).encode()).hexdigest()
    made = json.loads(stamp.read_text()) if stamp.exists() else {}
    if not (path.exists() and made.get("fingerprint") == fingerprint):
        glow = darkness.Atlas(glow_path)
        try:
            layout = darkness.grid_layout(glow, BOX)
            values = darkness.atlas_window(glow, layout)
            profile = {**glow.file.profile}
        finally:
            glow.close()
        emission, margin = _emission_2025(layout, lights)
        second = np.where(values >= 0, hotham_values(layout, emission, margin), values).astype(np.float32)
        with rasterio.open(path, "w", **profile) as out:
            out.write(second, 1)
        land = values >= 0
        ratio = second[land] / np.maximum(values[land], 1e-6)
        stamp.write_text(json.dumps({"fingerprint": fingerprint, "file": SECOND_FILE, "ratioToGlow": {
            "median": round(float(np.median(ratio)), 3), "below1": round(float((ratio < 1).mean()), 4)}}, indent=1) + "\n")
        print(f"Made Hotham's rule on {YEAR} light: median {np.median(ratio):.2f} times the sky glow, below it at {(ratio < 1).mean():.1%} of cells")
    ledger.layer("second-model", source="Hotham 2026, Darkest Skies: his sky glow rule and its constants fitted to Globe at Night sky-meter readings, "
                                         f"run by Cosmos on NASA Black Marble {YEAR} light over land",
                 url=HOTHAM_RECORD, version=f"v1 of 28 October 2026: k {HOTHAM_K:.4g}, alpha {HOTHAM_ALPHA:g}, d0 {HOTHAM_D0_KM:g} km, reach {HOTHAM_REACH_KM:g} km",
                 licence="CC BY 4.0 (text and derived data; code MIT). Credit: Hotham, T. (2026) Darkest skies: where you can still see the Milky Way. Zenodo",
                 checksum=HOTHAM_RESULTS,
                 note="Only the published rule and constants are used, not his map. Checksum: the record's results.json, where the constants were read.")
    ledger.command("second-model", "made by any step that reads the sky glow (pipeline/cosmos_pipeline/skyglow.py)",
                   f"{SECOND_FILE}, Hotham's rule on {YEAR} satellite light; fingerprint {fingerprint}")
    return path


def open_second(ledger: Ledger) -> "darkness.Atlas":
    """Hotham's rule on 2025 light, read like the atlas."""
    return darkness.Atlas(make_second(ledger))


def second_method() -> str:
    return (f"second: the same place by a second model, Hotham's rule (Hotham 2026, {HOTHAM_RECORD}, CC BY 4.0) run on NASA Black Marble "
            f"{YEAR} light over land: the light of every cell within {HOTHAM_REACH_KM:g} km times (d² + {HOTHAM_D0_KM:g} km²)^-{HOTHAM_ALPHA / 2:g}, "
            f"scaled by his fit to Globe at Night sky-meter readings. Neither model ranks places better than the other against what observers saw "
            f"in the six states, so the app shows the two as the ends of a range.")


def method(rules) -> str:
    return (f"The 2015 atlas raised by how much the satellite light reaching each place grew from {rules.from_year} to {rules.to_year} "
            f"(NASA Black Marble VNP46A4): light from each 0.05 degree square within {rules.reach_km:g} km, weighted by distance to the power "
            f"-{rules.falloff:g} (Walker 1977), nearer than {rules.near_km:g} km counting as {rules.near_km:g} km, smoothed between squares. "
            f"Never lowered: satellites see little of the blue light of white LEDs, so the real sky may be brighter still. Where under "
            f"{rules.coverage:.0%} of the weighted ground was seen well in both years, the growth of the nearest squares that could be judged "
            f"stands in. ratio is the growth the place's value carries; a ratio of {rules.rise:g} or more is a clear rise.")
