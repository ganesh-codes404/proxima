"""Has the area around a place brightened since the atlas? NASA Black Marble's yearly night lights (VNP46A4).

The atlas was made from 2014 satellite data. This compares Black Marble's light in a later year with 2014's,
around each place. Light from each patch of ground is weighted by distance to the power -2.5 (Walker's law), so
a new town nearby counts for more than growth far away. The result only flags that an area may have brightened;
it never replaces the atlas value, and it is never turned into a darkness class. Settings: [darkness.change] in
the region file. Format: Black Marble User Guide, Collection 2.0, tables 11 and 12.

Downloading needs a free NASA Earthdata token (decision D11), read from the EARTHDATA_TOKEN environment variable
or from ~/.edl_token, and the account must have signed in once at the LAADS website. The token is sent only to
NASA's LAADS server, never printed and never written anywhere else.
"""

import hashlib
import json
import math
import os
import urllib.error
import urllib.request
import warnings
from pathlib import Path

import numpy as np
import rasterio
from rasterio.errors import NotGeoreferencedWarning

from .geo import KM_PER_DEGREE
from .osm import USER_AGENT
from .provenance import Ledger, sha256_file
from .settings import CACHE, Change, Region

PRODUCT = "VNP46A4"
COLLECTION = "5200"  # LAADS's number for Collection 2, version 002
LAADS = "https://ladsweb.modaps.eosdis.nasa.gov"
PRODUCT_PAGE = f"{LAADS}/missions-and-measurements/products/{PRODUCT}"
GUIDE = "https://landweb.modaps.eosdis.nasa.gov/data/userguide/BlackMarbleUserGuide_Collection2.0_20241203.pdf"
TILE_DEGREES = 10
CELLS = 2400  # per tile side: 15 arc-seconds
CELL = TILE_DEGREES / CELLS
RADIANCE = "AllAngle_Composite_Snow_Free"  # nW·cm⁻²·sr⁻¹, float32, fill -999.9, scale 1 (table 11)
QUALITY = RADIANCE + "_Quality"  # 0 good, 1 poor (3 or fewer nights), 2 gap-filled from other years, 255 fill (table 12)
USABLE = (0, 1)
HDF5_START = b"\x89HDF\r\n\x1a\n"
FOLDER = CACHE / "downloads" / "blackmarble"
NO_TOKEN = ("Not worked out yet: the satellite files need a free NASA Earthdata token (decision D11). "
            "Until then the atlas value stands alone.")


# Where the tiles lie


def tile_bounds(h: int, v: int) -> dict[str, float]:
    west, north = -180 + TILE_DEGREES * h, 90 - TILE_DEGREES * v
    return {"west": west, "south": north - TILE_DEGREES, "east": west + TILE_DEGREES, "north": north}


def tile_of(lat: float, lon: float) -> tuple[int, int]:
    return math.floor((lon + 180) / TILE_DEGREES), math.floor((90 - lat) / TILE_DEGREES)


def tiles_for(places: dict[str, tuple[float, float]], reach_km: float) -> list[tuple[int, int]]:
    """Every tile holding ground within reach of any place."""
    found = set()
    for lat, lon in places.values():
        dlat = reach_km / KM_PER_DEGREE
        dlon = reach_km / (KM_PER_DEGREE * math.cos(math.radians(abs(lat) + dlat)))
        h0, v0 = tile_of(lat + dlat, lon - dlon)
        h1, v1 = tile_of(lat - dlat, lon + dlon)
        found |= {(h, v) for h in range(h0, h1 + 1) for v in range(v0, v1 + 1)}
    return sorted(found)


def tile_name(h: int, v: int) -> str:
    return f"h{h:02d}v{v:02d}"


# The weighted change at one place


def weighted_change(light: dict[int, np.ndarray], usable: np.ndarray, west: float, north: float,
                    at: tuple[float, float], change: Change) -> dict:
    """Weighted light in to_year over from_year around one place. Arrays share one grid, starting at (west, north)."""
    lat, lon = at
    reach_lat = change.reach_km / KM_PER_DEGREE
    reach_lon = change.reach_km / (KM_PER_DEGREE * math.cos(math.radians(abs(lat) + reach_lat)))
    rows = slice(max(0, math.floor((north - lat - reach_lat) / CELL)), math.ceil((north - lat + reach_lat) / CELL) + 1)
    columns = slice(max(0, math.floor((lon - reach_lon - west) / CELL)), math.ceil((lon + reach_lon - west) / CELL) + 1)
    lats = north - (np.arange(rows.start, rows.stop) + 0.5) * CELL
    lons = west + (np.arange(columns.start, columns.stop) + 0.5) * CELL
    shape = (len(lats), len(lons))
    if any(array[rows, columns].shape != shape for array in (usable, *light.values())):
        raise ValueError(f"The satellite tiles do not reach {change.reach_km:g} km around {lat}, {lon}")
    # The same distance rule as geo.km_between, for every patch at once.
    shrink = np.cos(np.radians((lat + lats) / 2))[:, None]
    km = KM_PER_DEGREE * np.hypot((lats - lat)[:, None], (lons - lon)[None, :] * shrink)
    weight = np.where(km <= change.reach_km, np.maximum(km, change.near_km) ** -change.falloff, 0)
    good = usable[rows, columns]
    coverage = float((weight * good).sum() / weight.sum())
    before, after = (float((weight * good * light[year][rows, columns]).sum()) for year in (change.from_year, change.to_year))
    ratio = after / before if before > 0 else None
    if coverage < change.coverage:
        verdict = "unclear"
    elif ratio is None:
        verdict = "may-have-brightened" if after > 0 else "no-clear-rise"
    else:
        verdict = "may-have-brightened" if ratio >= change.rise else "no-clear-rise"
    return {"fromYear": change.from_year, "toYear": change.to_year, "ratio": None if ratio is None else round(ratio, 2),
            "coverage": round(coverage, 3), "verdict": verdict}


# Files


def token() -> str | None:
    """The Earthdata token, if this computer has one. Never printed."""
    if found := os.environ.get("EARTHDATA_TOKEN", "").strip():
        return found
    path = Path.home() / ".edl_token"
    if not path.exists():
        return None
    if path.stat().st_mode & 0o077:
        raise PermissionError(f"{path} can be read by other users of this computer. Run: chmod 600 {path}")
    return path.read_text().strip() or None


class NoRedirects(urllib.request.HTTPRedirectHandler):
    """Refuses every redirect: following one could send the token to another server."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        where = newurl.split("?")[0]
        if "/profiles/licenses/" in where:
            # Seen on 27 December 2026 with a valid token, for every collection, until the account signed in at LAADS.
            reason = f"LAADS sent the download to its licence page. Sign in once at {LAADS} with the same Earthdata account, accept anything it asks, then run this again"
        else:
            reason = "the token was not accepted. Tokens last 60 days; make a new one at https://urs.earthdata.nasa.gov"
        raise urllib.error.HTTPError(req.full_url, code, f"redirected to {where}: {reason}", headers, fp)


def listing(year: int) -> list[dict]:
    """LAADS's list of the year's files. Public: no token needed."""
    path = FOLDER / f"{PRODUCT}-{year}.json"
    if not path.exists():
        url = f"{LAADS}/archive/allData/{COLLECTION}/{PRODUCT}/{year}/001.json"
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(request, timeout=60) as response:
            data = json.loads(response.read())
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(data, indent=1))
    data = json.loads(path.read_text())
    return data["content"] if isinstance(data, dict) else data


def wanted_files(years: tuple[int, ...], tiles: list[tuple[int, int]]) -> list[dict]:
    files = []
    for year in years:
        for h, v in tiles:
            matches = [f for f in listing(year) if f"{PRODUCT}.A{year}001.{tile_name(h, v)}.002." in f["name"]]
            if len(matches) != 1:
                raise RuntimeError(f"LAADS lists {len(matches)} files for {year} {tile_name(h, v)}")
            files.append({**matches[0], "year": year, "tile": (h, v)})
    return files


def download(entry: dict, secret: str) -> Path:
    path = FOLDER / entry["name"]
    if path.exists() and path.stat().st_size == int(entry["size"]):
        return path
    url = entry["downloadsLink"]
    if not url.startswith(LAADS + "/"):
        raise ValueError(f"Refusing to send the token anywhere but {LAADS}: {url}")
    print(f"Downloading {entry['name']}, {int(entry['size']) / 1e6:.0f} MB")
    opener = urllib.request.build_opener(NoRedirects)
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Authorization": f"Bearer {secret}"})
    part = path.with_suffix(".part")
    with opener.open(request, timeout=120) as response, open(part, "wb") as file:
        while block := response.read(1 << 20):
            file.write(block)
    if part.read_bytes()[:8] != HDF5_START or part.stat().st_size != int(entry["size"]):
        part.unlink()
        raise RuntimeError(f"{entry['name']}: LAADS did not send the file. Is the token still valid? They last 60 days.")
    part.rename(path)
    return path


def read_tile(path: Path, h: int, v: int) -> tuple[np.ndarray, np.ndarray]:
    """Radiance, and whether each patch is usable. Checks the file says it is the tile its name says."""
    # The tiles carry no geotransform, so Rasterio warns. Their place comes from the BoundingCoord tags, checked below.
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", NotGeoreferencedWarning)
        return _read_tile(path, h, v)


def _read_tile(path: Path, h: int, v: int) -> tuple[np.ndarray, np.ndarray]:
    with rasterio.open(path) as container:
        names = container.subdatasets
        tags = container.tags()

    def pick(suffix: str) -> str | None:
        found = [name for name in names if name.endswith("/" + suffix)]
        return found[0] if len(found) == 1 else None

    radiance_name, quality_name = pick(RADIANCE), pick(QUALITY)
    if not radiance_name or not quality_name:
        raise RuntimeError(f"{path.name} has no {RADIANCE} or {QUALITY}. Datasets: {names}")
    with rasterio.open(radiance_name) as file:
        radiance = file.read(1)
        tags |= file.tags()
    with rasterio.open(quality_name) as file:
        quality = file.read(1)
    if radiance.shape != (CELLS, CELLS) or quality.shape != (CELLS, CELLS) or radiance.dtype != np.float32:
        raise RuntimeError(f"{path.name}: expected {CELLS} by {CELLS} float32, found {radiance.shape} {radiance.dtype}")
    bounds = tile_bounds(h, v)
    said = {key: float(value) for name, value in tags.items() for key in bounds if name.endswith(f"{key.capitalize()}BoundingCoord")}
    if said != bounds:
        raise RuntimeError(f"{path.name} says it covers {said or 'nowhere it names'}, not {bounds}")
    usable = np.isin(quality, USABLE) & (radiance >= 0)
    return np.where(usable, radiance, 0).astype(np.float64), usable


def read_land(path: Path) -> np.ndarray:
    """Which patches of a tile are land: everything but sea water (code 3 of Land_Water_Mask, user guide table 11)."""
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", NotGeoreferencedWarning)
        with rasterio.open(path) as container:
            found = [name for name in container.subdatasets if name.endswith("/Land_Water_Mask")]
        if len(found) != 1:
            raise RuntimeError(f"{path.name} has no Land_Water_Mask")
        with rasterio.open(found[0]) as file:
            mask = file.read(1)
    if mask.shape != (CELLS, CELLS):
        raise RuntimeError(f"{path.name}: expected a {CELLS} by {CELLS} land mask, found {mask.shape}")
    return mask != 3


def change_for(region: Region, places: dict[str, tuple[float, float]], ledger: Ledger) -> tuple[dict[str, dict], str]:
    """The change at every place, or none and the reason."""
    change = region.change
    if not places:
        return {}, "No places yet."
    years = (change.from_year, change.to_year)
    tiles = tiles_for(places, change.reach_km)
    secret = token()
    if secret is None and not all((FOLDER / f"{PRODUCT}-{year}.json").exists() for year in years):
        return {}, NO_TOKEN
    files = wanted_files(years, tiles)
    missing = [entry for entry in files if not (FOLDER / entry["name"]).exists()]
    if missing and secret is None:
        return {}, NO_TOKEN
    paths = {(entry["year"], entry["tile"]): download(entry, secret) if entry in missing else FOLDER / entry["name"] for entry in files}

    # One grid over every tile, for each year.
    hs, vs = [h for h, _ in tiles], [v for _, v in tiles]
    west, north = tile_bounds(min(hs), min(vs))["west"], tile_bounds(min(hs), min(vs))["north"]
    shape = ((max(vs) - min(vs) + 1) * CELLS, (max(hs) - min(hs) + 1) * CELLS)
    light = {year: np.zeros(shape) for year in years}
    usable = np.ones(shape, dtype=bool)
    for (year, (h, v)), path in paths.items():
        radiance, good = read_tile(path, h, v)
        rows = slice((v - min(vs)) * CELLS, (v - min(vs) + 1) * CELLS)
        columns = slice((h - min(hs)) * CELLS, (h - min(hs) + 1) * CELLS)
        light[year][rows, columns] = radiance
        usable[rows, columns] &= good

    results = {key: weighted_change(light, usable, west, north, at, change) for key, at in places.items()}
    lines = sorted(f"{path.name} {sha256_file(path)}" for path in paths.values())
    combined = hashlib.sha256("\n".join(lines).encode()).hexdigest()
    ledger.layer(
        "night-lights",
        source=f"NASA Black Marble {PRODUCT}, yearly night lights, Collection 2, from LAADS DAAC",
        url=PRODUCT_PAGE,
        version=f"collection 2 (002): {change.from_year} and {change.to_year}",
        licence="NASA Earth science data: free and open, no restrictions on use",
        checksum=f"sha256:{combined}",
        note=f"Tiles {', '.join(tile_name(h, v) for h, v in tiles)}. The checksum is of the list of files and their own checksums: "
             + "; ".join(lines) + f". Format: {GUIDE}",
    )
    return results, f"Worked out from {len(paths)} files: {change.from_year} and {change.to_year}, tiles {', '.join(tile_name(h, v) for h, v in tiles)}."
