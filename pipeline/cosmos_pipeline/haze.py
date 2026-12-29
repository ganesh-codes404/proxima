"""Typical haze for each month, over India, from NASA's VIIRS Deep Blue monthly aerosol maps.

Haze dims the stars themselves (docs/reports/darkness-haze.md). The app takes each night's haze from the forecast,
which reaches about 7 days ahead. Beyond that, or where the forecast has no value, it uses the typical haze for the
place and month from this file: the middle of every monthly map from March 2012, on 1 degree cells.

The maps come from LAADS (AERDB_M3_VIIRS_SNPP, collection 5201), with the same Earthdata token as the change in
night lights: read by nightlights.token(), never printed, sent only to LAADS, with redirects refused.
"""

import hashlib
import json
import math
import re
import urllib.request
import warnings
from datetime import datetime
from pathlib import Path

import numpy as np
import rasterio

from .nightlights import LAADS, NoRedirects, token
from .osm import USER_AGENT
from .provenance import Ledger, sha256_file, write_json
from .settings import CACHE

PRODUCT, COLLECTION = "AERDB_M3_VIIRS_SNPP", 5201
FOLDER = CACHE / "downloads" / "aerdb"
LAYER = "Aerosol_Optical_Thickness_550_Land_Ocean_Mean"
# All of India and a margin, in whole degrees: south, north, west, east.
BOX = (6, 38, 68, 98)
FIRST_YEAR, LAST_YEAR = 2012, 2025


def _json(url: str):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": USER_AGENT}), timeout=60) as answer:
        return json.loads(answer.read())


def fetch_maps() -> list[Path]:
    """Every monthly map from FIRST_YEAR to LAST_YEAR, about 6 MB each, downloaded once into the cache."""
    secret = None
    paths = []
    for year in range(FIRST_YEAR, LAST_YEAR + 1):
        for day in (d["name"] for d in _json(f"{LAADS}/archive/allData/{COLLECTION}/{PRODUCT}/{year}.json")["content"]):
            for entry in _json(f"{LAADS}/archive/allData/{COLLECTION}/{PRODUCT}/{year}/{day}.json")["content"]:
                path = FOLDER / entry["name"]
                paths.append(path)
                if path.exists() and path.stat().st_size == int(entry["size"]):
                    continue
                secret = secret or token()
                if not secret:
                    raise RuntimeError("The haze maps need a NASA Earthdata token in ~/.edl_token (see nightlights.py)")
                url = entry["downloadsLink"]
                if not url.startswith(LAADS + "/"):
                    raise ValueError(f"Refusing to send the token anywhere but {LAADS}: {url}")
                FOLDER.mkdir(parents=True, exist_ok=True)
                part = path.with_suffix(".part")
                request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Authorization": f"Bearer {secret}"})
                with urllib.request.build_opener(NoRedirects).open(request, timeout=120) as answer, open(part, "wb") as file:
                    while block := answer.read(1 << 20):
                        file.write(block)
                if part.read_bytes()[:8] != b"\x89HDF\r\n\x1a\n" or part.stat().st_size != int(entry["size"]):
                    part.unlink()
                    raise RuntimeError(f"{entry['name']}: LAADS did not send the file. Is the token still valid?")
                part.rename(path)
    return paths


def month_of(path: Path) -> tuple[int, int]:
    year, day = re.search(r"\.A(\d{4})(\d{3})\.", path.name).groups()
    return int(year), datetime.strptime(f"{year} {day}", "%Y %j").month


def read_map(path: Path) -> np.ndarray:
    """A 180 by 360 grid of 1 degree cells, the first row at the south pole, missing values as NaN."""
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")  # the layer has no geotransform: rows and columns are fixed by the product
        with rasterio.open(f'HDF5:"{path}"://{LAYER}') as layer:
            values = layer.read(1).astype(float)
    if values.shape != (180, 360):
        raise RuntimeError(f"{path.name} is not a 1 degree global grid")
    values[values < 0] = np.nan
    return values


def typical(maps: dict[int, list[np.ndarray]]) -> dict[int, list[float | None]]:
    """The middle of each calendar month's maps, in BOX, row by row from the south. A cell with no value takes the
    mean of its neighbours, so a coast or a cloudy season still has a figure; otherwise null."""
    south, north, west, east = BOX
    rows = slice(south + 90, north + 90)
    columns = slice(west + 180, east + 180)
    out = {}
    for month, grids in maps.items():
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", RuntimeWarning)  # all-NaN cells are expected over the sea
            middle = np.nanmedian(np.stack([g[rows, columns] for g in grids]), axis=0)
            padded = np.pad(middle, 1, constant_values=np.nan)
            around = np.nanmean(np.stack([padded[1 + dr:padded.shape[0] - 1 + dr, 1 + dc:padded.shape[1] - 1 + dc]
                                          for dr in (-1, 0, 1) for dc in (-1, 0, 1)]), axis=0)
        filled = np.where(np.isnan(middle), around, middle)
        out[month] = [None if math.isnan(v) else round(float(v), 2) for v in filled.ravel()]
    return out


def make_typical_haze(content: Path, ledger: Ledger) -> None:
    paths = fetch_maps()
    maps: dict[int, list[np.ndarray]] = {}
    for path in paths:
        maps.setdefault(month_of(path)[1], []).append(read_map(path))
    together = "".join(sha256_file(p) for p in sorted(paths))
    ledger.layer("viirs-deep-blue-aerosol", source="NASA VIIRS Deep Blue Level 3 monthly aerosol, AERDB_M3_VIIRS_SNPP collection 5201",
                 url=f"{LAADS}/archive/allData/{COLLECTION}/{PRODUCT}/", version=f"monthly maps, March {FIRST_YEAR} to December {LAST_YEAR}",
                 licence="NASA data: no restrictions on use", checksum="sha256:" + hashlib.sha256(together.encode()).hexdigest(),
                 note=f"{len(paths)} maps; the checksum is of their own checksums in name order")
    south, north, west, east = BOX
    months = typical(maps)
    path = content / "typical-haze.json"
    write_json(path, {
        **ledger.header("viirs-deep-blue-aerosol"),
        "note": "Typical aerosol optical depth at 550 nm for each month, the middle of the monthly maps for that month. A guide for nights beyond the forecast, not a forecast.",
        "grid": {"south": south, "west": west, "step": 1, "rows": north - south, "columns": east - west, "order": "rows from the south, each row from the west"},
        "months": {str(m): months[m] for m in range(1, 13)},
    })
    ledger.output(path)
    ledger.command("haze", "uv run python -m cosmos_pipeline.states haze", f"{len(paths)} monthly maps from LAADS")
    print(f"typical haze written from {len(paths)} maps")
