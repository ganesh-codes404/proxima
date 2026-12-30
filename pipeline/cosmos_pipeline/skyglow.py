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


def method(rules) -> str:
    return (f"The 2015 atlas raised by how much the satellite light reaching each place grew from {rules.from_year} to {rules.to_year} "
            f"(NASA Black Marble VNP46A4): light from each 0.05 degree square within {rules.reach_km:g} km, weighted by distance to the power "
            f"-{rules.falloff:g} (Walker 1977), nearer than {rules.near_km:g} km counting as {rules.near_km:g} km, smoothed between squares. "
            f"Never lowered: satellites see little of the blue light of white LEDs, so the real sky may be brighter still. Where under "
            f"{rules.coverage:.0%} of the weighted ground was seen well in both years, the growth of the nearest squares that could be judged "
            f"stands in. ratio is the growth the place's value carries; a ratio of {rules.rise:g} or more is a clear rise.")
