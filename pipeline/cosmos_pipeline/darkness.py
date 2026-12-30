"""Layer A: darkness. The 2025 sky glow at each place, how much it grew since 2014, and the overlay.

Darkness is the 2025 sky glow (skyglow.py): the 2015 World Atlas of Artificial Night Sky Brightness, modelled
brightness of the sky overhead caused by artificial light in mcd/m², raised by how much the satellite light reaching
each place grew from 2014 to 2025 (owner's decision of 30 December 2026). It is compared with the natural sky's
0.174 mcd/m². Words come from the atlas authors' own levels. See docs/CITY_INTELLIGENCE.md section 4.

The step also writes the darkness grid: the sky glow over the whole map area, and the growth since 2014 for each
square of SIDE by SIDE cells, so the app can judge a spot the person chooses (Phase 11). The layout is in write_grid.
"""

import json
import math
import urllib.request
import zipfile
from datetime import date
from pathlib import Path

import numpy as np
import rasterio
from rasterio.windows import Window

from . import overlay
from .osm import USER_AGENT
from .provenance import Ledger, sha256_file, write_json
from .settings import CACHE, Region, published

ATLAS_URL = "https://datapub.gfz-potsdam.de/download/10.5880.GFZ.1.4.2016.001/World_Atlas_2015.zip"
ATLAS_DOI = "https://doi.org/10.5880/GFZ.1.4.2016.001"
ATLAS_PAPER = "https://doi.org/10.1126/sciadv.1600377"
# Worked out when the file was first downloaded, on 27 December 2026. GFZ publishes no checksum.
ATLAS_CHECKSUM = "sha256:9c6a624427463c40717efbca7696e3c6bb0f332c26d1b039e7a91e0dbc831fbf"
ATLAS_TIF = "World_Atlas_2015.tif"
ATLAS_YEAR = 2015
ATLAS_CELL = 0.00833333  # degrees, as the file itself says: 30 arc-seconds, rounded. scripts/build-sky-glow.mjs uses the same

# The same numbers as src/lib/map/glow.ts. A test reads that file and compares.
NATURAL_SKY = 0.174  # mcd/m², the atlas's own natural sky (22.0 mag/arcsec²)
BAND_ENDS = (0.014, 0.087, 0.688, 3.0)  # mcd/m², Falchi and others 2016, figure 10
GLOW_RAMP = {"faintest": 0.1, "brightest": 40, "from": (38, 66, 138), "to": (238, 236, 255)}


def band(brightness: float) -> int:
    """The atlas level, 1 to 5. At 3 the Milky Way is lost; at 4 eyes never fully adapt to the dark."""
    return 1 + sum(brightness > end for end in BAND_ENDS)


def shade(times: float) -> float:
    """How far along the map's colour ramp, 0 to 1, for light that is this many times a natural sky."""
    if not times > 0:
        return 0.0
    faintest, brightest = GLOW_RAMP["faintest"], GLOW_RAMP["brightest"]
    return min(1.0, max(0.0, math.log(times / faintest) / math.log(brightest / faintest)))


def significant(value: float, digits: int = 4) -> float:
    return float(f"{value:.{digits}g}")


# The darkness grid. src/lib/map/grid.ts reads it, and a test checks the two agree.

GRID_FILE = "darkness-grid.bin"
SIDE = 6  # atlas cells along a side of a change square: 0.05°, about 5.5 km. areas.py chooses from the same squares
LOG_FROM, LOG_TO = -4.0, 3.0  # mcd/m², as powers of ten: brightness is kept from 0.0001 to 1000
CODES = 65533  # brightness codes 1 to 65534, evenly spaced in log brightness. 0 means no value
VERDICTS = ("may-have-brightened", "no-clear-rise", "unclear")  # codes 1 to 3. 0 means not worked out
RATIO_FROM, RATIO_TO = -1.0, 3.0  # the second model against the sky glow, as powers of ten: 0.1 to 1000 times
RATIO_CODES = 254  # ratio codes 1 to 254, evenly spaced in log ratio, steps of 3.7%. 0 means no value


def encode_brightness(values: np.ndarray) -> np.ndarray:
    """Atlas values as codes. A step is 0.025%, so a value comes back within 0.013% of the atlas's."""
    codes = np.zeros(values.shape, dtype="<u2")
    good = values >= 0  # the atlas marks cells with no value by a negative number
    logs = np.log10(np.clip(values[good], 10 ** LOG_FROM, 10 ** LOG_TO))
    codes[good] = 1 + np.rint((logs - LOG_FROM) / (LOG_TO - LOG_FROM) * (CODES - 1)).astype(np.int64)
    return codes


def decode_brightness(code: int) -> float | None:
    return None if code == 0 else 10 ** (LOG_FROM + (code - 1) * (LOG_TO - LOG_FROM) / (CODES - 1))


def encode_ratio(second: np.ndarray, values: np.ndarray) -> np.ndarray:
    """The second model as a ratio to the sky glow, one byte a cell. 0 where the sky glow has no value."""
    codes = np.zeros(values.shape, dtype="u1")
    good = values >= 0
    logs = np.log10(np.clip(np.maximum(second[good], 0) / np.maximum(values[good], 10 ** LOG_FROM), 10 ** RATIO_FROM, 10 ** RATIO_TO))
    codes[good] = 1 + np.rint((logs - RATIO_FROM) / (RATIO_TO - RATIO_FROM) * (RATIO_CODES - 1)).astype(np.int64)
    return codes


def decode_ratio(code: int) -> float | None:
    return None if code == 0 else 10 ** (RATIO_FROM + (code - 1) * (RATIO_TO - RATIO_FROM) / (RATIO_CODES - 1))


def grid_layout(atlas: "Atlas", box: dict) -> dict:
    """The atlas's own cells covering the map box, whole change squares of them, from the cell holding its north-west corner.

    The atlas's cell edges fall between round degrees, so the grid starts a little north and west of the box.
    """
    t = atlas.transform
    row, column = atlas.cell(box["north"], box["west"])
    last_row, last_column = atlas.cell(box["south"], box["east"])
    whole = lambda count: -(-count // SIDE) * SIDE  # noqa: E731
    return {"row": row, "column": column, "rows": whole(last_row - row + 1), "columns": whole(last_column - column + 1),
            "north": t.f + row * t.e, "west": t.c + column * t.a, "cell": t.a}


def atlas_window(atlas: "Atlas", layout: dict) -> np.ndarray:
    return atlas.file.read(1, window=Window(layout["column"], layout["row"], layout["columns"], layout["rows"]))


def change_squares(layout: dict) -> dict[str, tuple[float, float]]:
    """The middle of every change square, keyed "grid <row> <column>" from the north-west."""
    size = SIDE * layout["cell"]
    return {f"grid {i} {j}": (round(layout["north"] - (i + 0.5) * size, 6), round(layout["west"] + (j + 0.5) * size, 6))
            for i in range(layout["rows"] // SIDE) for j in range(layout["columns"] // SIDE)}


def write_grid(atlas: "Atlas", layout: dict, change: dict[str, dict | None], path: Path, second: "Atlas | None" = None) -> dict:
    """The darkness grid, and its layout for darkness.json.

    Parts one after another, each row by row from the north-west corner, little-endian: the brightness code of every
    atlas cell (2 bytes), then for every change square the ratio × 100 (2 bytes, 0 when there is none), the coverage
    × 1000 (2 bytes) and the verdict code (1 byte); then, with a second model, its ratio code for every cell (1 byte).
    """
    values = atlas_window(atlas, layout)
    extra = b"" if second is None else encode_ratio(atlas_window(second, layout), values).tobytes()
    rows, columns = layout["rows"] // SIDE, layout["columns"] // SIDE
    ratio = np.zeros((rows, columns), dtype="<u2")
    coverage = np.zeros((rows, columns), dtype="<u2")
    verdict = np.zeros((rows, columns), dtype="u1")
    for key in change_squares(layout):
        found = change.get(key)
        if not found:
            continue
        _, i, j = key.split()
        i, j = int(i), int(j)
        ratio[i, j] = 0 if found["ratio"] is None else round(found["ratio"] * 100)
        coverage[i, j] = round(found["coverage"] * 1000)
        verdict[i, j] = 1 + VERDICTS.index(found["verdict"])
    path.write_bytes(encode_brightness(values).tobytes() + ratio.tobytes() + coverage.tobytes() + verdict.tobytes() + extra)
    found = {
        "file": path.name,
        "west": layout["west"],
        "north": layout["north"],
        "cell": layout["cell"],
        "columns": layout["columns"],
        "rows": layout["rows"],
        "brightness": {"logFrom": LOG_FROM, "logTo": LOG_TO, "codes": CODES,
                       "note": "Code c from 1 is 10 to the power (logFrom + (c - 1) × (logTo - logFrom) / (codes - 1)) mcd/m². 0 is no value."},
        "change": {"side": SIDE, "columns": columns, "rows": rows, "verdicts": list(VERDICTS), "worked": any(change.values()),
                   "note": "The change since the atlas, worked out at the middle of each square as for a destination. Verdict 0 is not worked out."},
    }
    if second is not None:
        found["second"] = {"logFrom": RATIO_FROM, "logTo": RATIO_TO, "codes": RATIO_CODES,
                           "note": "The second model at each cell, as a ratio to its brightness: code c from 1 is 10 to the power "
                                   "(logFrom + (c - 1) × (logTo - logFrom) / (codes - 1)). 0 is no value."}
    return found


def read_change(path: Path, grid: dict) -> dict[tuple[int, int], dict | None]:
    """The change for every square of a darkness grid, as darkness.json gives it for a destination."""
    data = path.read_bytes()
    cells = grid["rows"] * grid["columns"]
    squares = grid["change"]["rows"] * grid["change"]["columns"]
    start = cells * 2
    ratio = np.frombuffer(data, dtype="<u2", count=squares, offset=start)
    coverage = np.frombuffer(data, dtype="<u2", count=squares, offset=start + squares * 2)
    verdict = np.frombuffer(data, dtype="u1", count=squares, offset=start + squares * 4)
    if len(data) != start + squares * 5 + (cells if grid.get("second") else 0):
        raise ValueError(f"{path.name} is not the size its layout says")
    found = {}
    for index in range(squares):
        i, j = divmod(index, grid["change"]["columns"])
        found[(i, j)] = None if verdict[index] == 0 else {
            "ratio": None if ratio[index] == 0 else ratio[index] / 100, "coverage": coverage[index] / 1000,
            "verdict": VERDICTS[verdict[index] - 1]}
    return found


# The atlas file


def fetch_atlas(ledger: Ledger) -> Path:
    """Download the atlas once (684 MB), check it, and unpack the GeoTIFF (3 GB) into the cache."""
    folder = CACHE / "downloads" / "atlas"
    folder.mkdir(parents=True, exist_ok=True)
    archive = folder / ATLAS_URL.rsplit("/", 1)[1]
    if not archive.exists():
        print(f"Downloading the atlas, 684 MB: {ATLAS_URL}")
        part = archive.with_suffix(".part")
        request = urllib.request.Request(ATLAS_URL, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(request, timeout=120) as response, open(part, "wb") as file:
            while block := response.read(1 << 20):
                file.write(block)
        part.rename(archive)
    stamp = folder / "checked.txt"
    if not stamp.exists() or stamp.read_text().strip() != ATLAS_CHECKSUM:
        found = sha256_file(archive)
        if found != ATLAS_CHECKSUM:
            raise RuntimeError(f"The atlas download is not the file Cosmos was built with: {found}")
        stamp.write_text(ATLAS_CHECKSUM + "\n")
    tif = folder / ATLAS_TIF
    with zipfile.ZipFile(archive) as unzipped:
        size = unzipped.getinfo(ATLAS_TIF).file_size
        if not tif.exists() or tif.stat().st_size != size:
            print("Unpacking the atlas GeoTIFF, 3 GB")
            unzipped.extract(ATLAS_TIF, folder)
    ledger.layer(
        "sky-brightness",
        source="World Atlas of Artificial Night Sky Brightness (Falchi and others 2016), GFZ Data Services",
        url=ATLAS_DOI,
        version=str(ATLAS_YEAR),
        licence="CC BY-NC 4.0: non-commercial use only, citing the dataset and the paper",
        checksum=ATLAS_CHECKSUM,
        note=f"Artificial brightness of the sky overhead, mcd/m², in 30 arc-second cells, modelled from 2014 satellite data. "
             f"The paper: {ATLAS_PAPER}. The checksum is of {archive.name}.",
    )
    return tif


ATLAS_WEST, ATLAS_NORTH = -180.0, 85.0541668645001  # the atlas's own north-west corner, as its file says


class Atlas:
    """Reads the atlas GeoTIFF, or the 2025 sky glow made from it (skyglow.py), which lies on the same cells.

    A point's value is the value of the cell it falls in.
    """

    def __init__(self, path: Path):
        self.file = rasterio.open(path)
        transform = self.file.transform
        on_cells = lambda edge, origin: abs((edge - origin) / ATLAS_CELL - round((edge - origin) / ATLAS_CELL)) < 1e-4  # noqa: E731
        if (self.file.crs.to_epsg() != 4326 or self.file.count != 1 or self.file.dtypes[0] != "float32"
                or abs(transform.a - ATLAS_CELL) > 1e-12 or abs(transform.e + ATLAS_CELL) > 1e-12
                or not on_cells(transform.c, ATLAS_WEST) or not on_cells(transform.f, ATLAS_NORTH)):
            raise RuntimeError(f"{path.name} is not laid out on the 2015 atlas's cells")
        self.transform = transform

    def cell(self, lat: float, lon: float) -> tuple[int, int]:
        """Row and column of the cell holding the point. A point on an edge belongs to the cell east or south of it."""
        t = self.transform
        return math.floor((lat - t.f) / t.e), math.floor((lon - t.c) / t.a)

    def at(self, lat: float, lon: float) -> float:
        row, column = self.cell(lat, lon)
        value = float(self.file.read(1, window=Window(column, row, 1, 1))[0, 0])
        if not value >= 0:
            raise ValueError(f"The atlas has no value at {lat}, {lon}")
        return value

    def close(self) -> None:
        self.file.close()


def darkness_at_value(brightness: float, second: float | None = None) -> dict:
    """A sky glow value as the app's DarknessAt, without its change record, with the second model's when given."""
    found = {"brightness": significant(brightness), "timesNatural": significant(brightness / NATURAL_SKY, 3), "band": band(brightness)}
    return found if second is None else {**found, "second": significant(max(second, 0))}


def darkness_at(atlas: Atlas, lat: float, lon: float, second: Atlas | None = None) -> dict:
    return darkness_at_value(atlas.at(lat, lon), None if second is None else second.at(lat, lon))


# The step


def make_darkness(region: Region, pbf: Path, ledger: Ledger) -> None:
    from .travel import lead_positions
    from . import skyglow  # noqa: PLC0415

    region_data = json.loads((region.content / "region.json").read_text())
    box = region_data["mapBox"]
    glow = skyglow.open_glow(ledger)
    second = skyglow.open_second(ledger)
    growth = skyglow.Growth(ledger)
    try:
        leads = lead_positions(region, pbf)
        destinations = published(region.id)  # only published destinations reach the app's data: decision D7
        places = {**leads, **destinations}
        layout = grid_layout(glow, box)
        squares = change_squares(layout)
        darkness = {key: {**darkness_at(glow, *at, second), "change": growth.change_at(*at)} for key, at in places.items()}

        pmtiles = region.content / "darkness.pmtiles"
        overlay.build(glow, box, region, pmtiles, ledger)
        grid_path = region.content / GRID_FILE
        grid = write_grid(glow, layout, {key: growth.change_at(*at) for key, at in squares.items()}, grid_path, second)
        ledger.output(grid_path)
    finally:
        glow.close()
        second.close()
        growth.close()

    layers = ["sky-brightness", "night-lights", "second-model"]
    rules = growth.pooled["rules"]
    method = {
        "darkness": f"The {skyglow.YEAR} sky glow in the cell each place falls in: artificial sky brightness overhead, in mcd/m², compared with a "
                    f"natural sky of {NATURAL_SKY}. band is the atlas authors' level, 1 to 5 (src/lib/map/glow.ts).",
        "change": skyglow.method(rules),
        "second": skyglow.second_method(),
        "grid": f"The sky glow's cells over the whole map area, the second model's at each as a ratio to it, and the growth since "
                f"{rules.from_year} at the middle of each square of {SIDE} by {SIDE} of them, for a spot the person chooses.",
    }
    app = {
        **ledger.header(*layers),
        "dataYear": skyglow.YEAR,
        "atlasYear": ATLAS_YEAR,
        "naturalSky": NATURAL_SKY,
        "method": method,
        "change": {"fromYear": rules.from_year, "toYear": rules.to_year, "worked": True,
                   "note": f"Counted in every value: the 2015 atlas raised by the growth of satellite light from {rules.from_year} to {rules.to_year}. "
                           "Satellites see little of the blue light of white LEDs, so the real sky may be brighter still."},
        "overlay": {"file": pmtiles.name, "dataYear": skyglow.YEAR, "minZoom": region.zooms[0], "maxZoom": region.zooms[1], "bounds": box},
        "grid": grid,
        "destinations": {key: darkness[key] for key in destinations},
    }
    write_json(region.content / "darkness.json", app)
    ledger.output(region.content / "darkness.json")

    research = {
        **ledger.header(*layers),
        "note": "Leads, not destinations: nothing about them is confirmed. Never read by the app.",
        "dataYear": skyglow.YEAR,
        "method": method,
        "change": app["change"],
        "leads": [{"id": lead.id, "name": lead.name, "at": {"lat": leads[lead.id][0], "lon": leads[lead.id][1]}, **darkness[lead.id]}
                  for lead in region.leads if lead.id in leads],
        "noPosition": [lead.id for lead in region.leads if lead.id not in leads],
    }
    path = region.research / "darkness-leads.json"
    write_json(path, research)
    ledger.output(path)
    ledger.command("darkness", f"uv run python -m cosmos_pipeline {region.id} darkness",
                   f"run on {date.today().isoformat()}; {skyglow.YEAR} sky glow cells read with rasterio {rasterio.__version__} (GDAL {rasterio.__gdal_version__})")


def update_destinations(region: Region, ledger: Ledger) -> None:
    """Darkness for the published destinations only, leaving the overlay and the leads as they are."""
    path = region.content / "darkness.json"
    data = json.loads(path.read_text())
    from . import skyglow  # noqa: PLC0415

    places = published(region.id)
    darkness = {}
    if places:
        glow, second, growth = skyglow.open_glow(ledger), skyglow.open_second(ledger), skyglow.Growth(ledger)
        try:
            darkness = {key: {**darkness_at(glow, *at, second), "change": growth.change_at(*at)} for key, at in places.items()}
        finally:
            glow.close()
            second.close()
            growth.close()
    layers = list(data["layers"])
    write_json(path, {**data, **ledger.header(*layers), "destinations": darkness})
    ledger.output(path)
