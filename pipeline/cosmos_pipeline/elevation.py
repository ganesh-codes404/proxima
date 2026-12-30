"""Heights over the six states, coarse enough to ship, for a rough horizon at any spot, worked out on the phone.

Each 1-degree square of Copernicus DEM GLO-30 (see terrain.py) becomes 240 x 240 cells 15 arc-seconds apart, about
460 m. A cell holds the highest of the 225 heights inside it, so the land never looks lower than it is: hills may
look a little higher and nearer, and a horizon from these files may hide a little more sky than the real one. The
app says so. Named high places get exact horizons from the full 30 m heights instead (see spots.py).

Heights are stored in one byte each, in steps of 12 m, rounded up: 0 to 3060 m. The highest land in the six
states, Anamudi, is 2695 m. Below sea level counts as 0. Squares that are all sea have no file; take them as 0 m.

Anything made from Copernicus heights carries its notice and disclaimer: index.json holds them, the app shows them.
"""

from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

import numpy as np
import rasterio

from .provenance import Ledger, write_json
from .settings import load
from .statemap import six_states, tile_key, tiles_over
from .terrain import CELLS, DISCLAIMER, FOLDER, NOTICE, Copernicus, fetch_tile_list, short, tile_name

MARGIN = 0.5  # degrees beyond the six states, so land just across a border still stands on the horizon
POOL = 15  # 1 arc-second cells per side of a cell in the app's files
SIDE = CELLS // POOL  # 240
STEP_M = 12
WORKERS = 6


def pooled(z: np.ndarray) -> np.ndarray:
    """The highest height in each 15 x 15 block, in steps of STEP_M metres, rounded up, as bytes."""
    highest = z.reshape(SIDE, POOL, SIDE, POOL).max(axis=(1, 3))
    return np.clip(np.ceil(np.maximum(highest, 0) / STEP_M), 0, 255).astype(np.uint8)


def download_missing(terrain: Copernicus, squares: list[tuple[int, int]]) -> None:
    """Fetch the tiles not yet in the cache, a few at a time. Each is checked against the server's size and MD5."""
    missing = [tile_name(*s) for s in squares if tile_name(*s) in terrain.listed and not (terrain.folder / f"{tile_name(*s)}.tif").exists()]
    if not missing:
        return
    print(f"Downloading {len(missing)} elevation tiles")
    with ThreadPoolExecutor(WORKERS) as pool:
        for name, record in zip(missing, pool.map(lambda name: terrain.fetch(name, terrain.folder / f"{name}.tif"), missing)):
            terrain.keep(name, record)


def make_terrain(content: Path, ledger: Ledger) -> None:
    setting = load("bengaluru").horizon
    terrain = Copernicus(fetch_tile_list(), highest=setting.highest_m)
    squares = tiles_over(six_states(), MARGIN)
    download_missing(terrain, squares)

    folder = content / "terrain"
    folder.mkdir(parents=True, exist_ok=True)
    for old in folder.glob("*.bin"):
        old.unlink()
    ledger.forget_outputs_under(folder)
    tiles, sea = [], []
    for lat, lon in squares:
        path = terrain.path(lat, lon)  # checks the file, and that no land rises above the highest
        if path is None:
            sea.append(tile_key(lat, lon))
            continue
        with rasterio.open(path) as file:
            z = file.read(1)
        out = folder / f"{tile_key(lat, lon)}.bin"
        out.write_bytes(pooled(z).tobytes())
        ledger.output(out)
        tiles.append(tile_key(lat, lon))
    terrain.record(ledger)

    index = folder / "index.json"
    write_json(index, {
        **ledger.header("elevation"),
        "notice": NOTICE,
        "disclaimer": DISCLAIMER,
        "note": "Heights for a rough horizon anywhere in the six states. Each file is one 1-degree square, named by its south-west corner, "
                f"holding {SIDE} x {SIDE} bytes, row by row from the north, west to east in each row. A byte is the highest land in its cell, "
                f"in steps of {STEP_M} m, rounded up. Cell centres: row r at latitude south + 1 - ({POOL} r + 7) / 3600, column c at "
                f"longitude west + ({POOL} c + 7) / 3600. Squares not listed lie beyond the data; squares listed under sea are all sea, 0 m.",
        "cells": SIDE,
        "pool": POOL,
        "offsetArcSeconds": (POOL - 1) // 2,
        "metresPerStep": STEP_M,
        "tiles": sorted(tiles),
        "sea": sorted(sea),
    })
    ledger.output(index)
    ledger.command("terrain", "uv run python -m cosmos_pipeline.states terrain",
                   f"run on {date.today().isoformat()}; {len(tiles)} squares of land, {len(sea)} of sea; tiles read with rasterio "
                   f"{rasterio.__version__}; Copernicus tiles {', '.join(short(tile_name(*map(int, t.split('_')))) for t in sorted(tiles)[:3])} and so on")
    print(f"{len(tiles)} land squares, {len(sea)} sea squares, in {folder}")
