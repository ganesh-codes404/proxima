"""The darkness overlay: the atlas drawn as web map tiles, in one PMTiles file per region.

Each zoom's tiles are drawn by averaging the atlas's light into the map's own pixels (rasterio, with GDAL's
average resampling), so a small bright town is neither lost nor exaggerated when zoomed out. Light is coloured
with the ramp in src/lib/map/glow.ts, as scripts/build-sky-glow.mjs colours the Places map. Pixels outside the
region's map box are left clear. The tiles go into an MBTiles file, and the official `pmtiles` tool turns that
into the PMTiles file the app reads. pmtiles.py reads it back to check that it covers the map box.
"""

import math
import sqlite3
import subprocess
import zlib
from pathlib import Path

import numpy as np
from rasterio.transform import Affine
from rasterio.warp import Resampling, reproject
from rasterio.windows import Window

from .pmtiles import Archive
from .provenance import Ledger
from .settings import CACHE, Region

TILE = 256
EARTH = 6378137.0  # metres: the sphere web maps draw on
HALF = math.pi * EARTH
SHADES = 64


def tile_range(box: dict, zoom: int) -> tuple[int, int, int, int]:
    """First and last column, then first and last row, of the tiles that touch the box."""
    n = 1 << zoom
    column = lambda lon: (lon + 180) / 360 * n
    row = lambda lat: (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    return (math.floor(column(box["west"])), math.ceil(column(box["east"])) - 1,
            math.floor(row(box["north"])), math.ceil(row(box["south"])) - 1)


def tile_lat(row: float, zoom: int) -> float:
    return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * row / (1 << zoom)))))


def shades(brightness: np.ndarray, natural_sky: float, ramp: dict) -> np.ndarray:
    """Palette numbers, 0 to 63: glowShade in glow.ts, for every pixel at once. 0 is clear."""
    with np.errstate(divide="ignore", invalid="ignore"):
        times = brightness / natural_sky
        along = np.log(times / ramp["faintest"]) / math.log(ramp["brightest"] / ramp["faintest"])
    along = np.where(times > 0, np.clip(along, 0, 1), 0)
    return np.rint(np.nan_to_num(along) * (SHADES - 1)).astype(np.uint8)


def palette(ramp: dict) -> tuple[bytes, bytes]:
    """Colours and their opacity, exactly as scripts/build-sky-glow.mjs makes them."""
    steps = [i / (SHADES - 1) for i in range(SHADES)]
    colours = bytes(round(start + (end - start) * s) for s in steps for start, end in zip(ramp["from"], ramp["to"]))
    opacity = bytes(round(225 * min(1, s * 1.6)) for s in steps)
    return colours, opacity


def png(indexes: np.ndarray, colours: bytes, opacity: bytes) -> bytes:
    """A palette PNG, written by hand so no imaging library is needed. The same bytes every time."""
    def chunk(kind: bytes, body: bytes) -> bytes:
        return len(body).to_bytes(4, "big") + kind + body + zlib.crc32(kind + body).to_bytes(4, "big")

    height, width = indexes.shape
    rows = np.zeros((height, width + 1), dtype=np.uint8)  # each row starts with filter 0: none
    rows[:, 1:] = indexes
    header = width.to_bytes(4, "big") + height.to_bytes(4, "big") + bytes([8, 3, 0, 0, 0])
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"PLTE", colours) + chunk(b"tRNS", opacity)
            + chunk(b"IDAT", zlib.compress(rows.tobytes(), 9)) + chunk(b"IEND", b""))


def draw(atlas, box: dict, zoom: int, natural_sky: float, ramp: dict) -> dict[tuple[int, int], np.ndarray]:
    """Palette numbers for every tile at one zoom, by column and row."""
    first_x, last_x, first_y, last_y = tile_range(box, zoom)
    size = 2 * HALF / (TILE << zoom)  # metres per pixel
    width, height = (last_x - first_x + 1) * TILE, (last_y - first_y + 1) * TILE
    left, top = -HALF + first_x * TILE * size, HALF - first_y * TILE * size
    to_map = Affine(size, 0, left, 0, -size, top)

    # The atlas cells under these tiles, with a margin of two cells.
    n = 1 << zoom
    west, east = first_x / n * 360 - 180, (last_x + 1) / n * 360 - 180
    north, south = tile_lat(first_y, zoom), tile_lat(last_y + 1, zoom)
    row0, column0 = atlas.cell(north, west)
    row1, column1 = atlas.cell(south, east)
    window = Window(column0 - 2, row0 - 2, column1 - column0 + 5, row1 - row0 + 5)
    cells = atlas.file.read(1, window=window)
    light = np.full((height, width), np.nan, dtype=np.float32)
    reproject(cells, light, src_transform=atlas.file.window_transform(window), src_crs="EPSG:4326", src_nodata=atlas.file.nodata,
              dst_transform=to_map, dst_crs="EPSG:3857", dst_nodata=np.nan, resampling=Resampling.average)

    # Clear outside the map box, judged at each pixel's centre.
    lons = np.degrees((left + (np.arange(width) + 0.5) * size) / EARTH)
    lats = np.degrees(np.arctan(np.sinh((top - (np.arange(height) + 0.5) * size) / EARTH)))
    inside = np.outer((lats >= box["south"]) & (lats <= box["north"]), (lons >= box["west"]) & (lons <= box["east"]))
    indexes = np.where(inside, shades(light, natural_sky, ramp), 0).astype(np.uint8)
    if np.isnan(light[inside]).any():
        raise RuntimeError(f"Zoom {zoom}: the atlas left gaps inside the map box")
    return {(first_x + i, first_y + j): indexes[j * TILE:(j + 1) * TILE, i * TILE:(i + 1) * TILE]
            for j in range(last_y - first_y + 1) for i in range(last_x - first_x + 1)}


def pmtiles_version() -> str:
    found = subprocess.run(["brew", "list", "--versions", "pmtiles"], capture_output=True, text=True).stdout.split()
    return found[-1] if found else "unknown"


def build(atlas, box: dict, region: Region, out: Path, ledger: Ledger) -> None:
    from .darkness import ATLAS_YEAR, GLOW_RAMP, NATURAL_SKY

    colours, opacity = palette(GLOW_RAMP)
    mbtiles = CACHE / "overlay" / f"{region.id}-darkness.mbtiles"
    mbtiles.parent.mkdir(parents=True, exist_ok=True)
    mbtiles.unlink(missing_ok=True)
    minzoom, maxzoom = region.zooms
    with sqlite3.connect(mbtiles) as db:
        db.execute("CREATE TABLE metadata (name TEXT, value TEXT)")
        db.execute("CREATE TABLE tiles (zoom_level INTEGER, tile_column INTEGER, tile_row INTEGER, tile_data BLOB)")
        db.executemany("INSERT INTO metadata VALUES (?, ?)", [
            ("name", f"{region.id}-darkness"),
            ("format", "png"),
            ("type", "overlay"),
            ("version", str(ATLAS_YEAR)),
            ("minzoom", str(minzoom)),
            ("maxzoom", str(maxzoom)),
            ("bounds", ",".join(f"{box[key]:g}" for key in ("west", "south", "east", "north"))),
            ("center", f"{region.reference[1]:g},{region.reference[0]:g},{minzoom + 3}"),
            ("description", f"Town light in the night sky, from the World Atlas of Artificial Night Sky Brightness, {ATLAS_YEAR}. Made by pipeline/ (Cosmos)."),
            ("attribution", "Falchi and others 2016, World Atlas of Artificial Night Sky Brightness, CC BY-NC 4.0"),
        ])
        for zoom in range(minzoom, maxzoom + 1):
            for (x, y), indexes in draw(atlas, box, zoom, NATURAL_SKY, GLOW_RAMP).items():
                db.execute("INSERT INTO tiles VALUES (?, ?, ?, ?)", (zoom, x, (1 << zoom) - 1 - y, png(indexes, colours, opacity)))
    out.unlink(missing_ok=True)
    subprocess.run(["pmtiles", "convert", "--quiet", str(mbtiles), str(out)], check=True)
    missing = missing_tiles(Archive(out), box, region.zooms)
    if missing:
        raise RuntimeError(f"The overlay is missing tiles: {missing[:5]}")
    ledger.output(out)
    ledger.command("overlay", f"pmtiles convert {mbtiles.relative_to(CACHE.parent)} {out.name}",
                   f"pmtiles {pmtiles_version()} (Homebrew); tiles drawn by cosmos_pipeline/overlay.py, zooms {minzoom} to {maxzoom}")


def missing_tiles(archive: Archive, box: dict, zooms: tuple[int, int]) -> list[tuple[int, int, int]]:
    """Tiles that touch the box at each zoom but are not in the file."""
    have = archive.tiles()
    wanted = []
    for zoom in range(zooms[0], zooms[1] + 1):
        first_x, last_x, first_y, last_y = tile_range(box, zoom)
        wanted += [(zoom, x, y) for x in range(first_x, last_x + 1) for y in range(first_y, last_y + 1)]
    return [tile for tile in wanted if tile not in have]
