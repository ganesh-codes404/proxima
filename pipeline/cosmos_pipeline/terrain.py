"""Elevation from Copernicus DEM GLO-30, and the horizon at every destination and lead.

The tiles come from the copy on AWS Open Data: one GeoTIFF per 1-degree square, heights in metres above the EGM2008
geoid, in cells 1 arc-second apart (about 30 m). Each cell's height is given at its centre, and the centres include
the square's north and west edges, so neighbouring tiles meet without overlapping. Squares that are all sea have no
tile; the bucket's readme says to take their heights as 0. Tiles are downloaded only where land could matter.

Licence: the Copernicus WorldDEM-30 licence (COP-DEM-GLO-30-F), which ships with every tile as INFO/eula_F.pdf.
Use, copying, sharing and adapting are free. Anything made from the data must carry NOTICE, and anything shared with
the public must carry DISCLAIMER (Article 6). See docs/CITY_INTELLIGENCE.md section 5.
"""

import hashlib
import json
import math
import urllib.request
from datetime import date
from email.utils import parsedate_to_datetime
from pathlib import Path

import numpy as np
import rasterio
from rasterio.windows import Window

from .horizon import EARTH_RADIUS, Grid, Profile, profile, tenths
from .osm import USER_AGENT
from .provenance import Ledger, sha256_file, write_json
from .settings import CACHE, Horizon, Region, published

BUCKET = "https://copernicus-dem-30m.s3.amazonaws.com"
REGISTRY = "https://registry.opendata.aws/copernicus-dem/"
LICENCE_FILE = "INFO/eula_F.pdf"
CELLS = 3600  # per tile side, below 50 degrees of latitude
BLOCK = 9  # cells per block side beyond the fine distance: 270 m
FOLDER = CACHE / "downloads" / "copernicus-dem"
NOTICE = ("produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 "
          "provided under COPERNICUS by the European Union and ESA; all rights reserved")
DISCLAIMER = ("The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability "
              "for any use of the Copernicus WorldDEM-30")


def tile_name(lat0: int, lon0: int) -> str:
    """The tile whose south-west corner is (lat0, lon0)."""
    ns, ew = ("N" if lat0 >= 0 else "S"), ("E" if lon0 >= 0 else "W")
    return f"Copernicus_DSM_COG_10_{ns}{abs(lat0):02d}_00_{ew}{abs(lon0):03d}_00_DEM"


def short(name: str) -> str:
    """N12E077 for Copernicus_DSM_COG_10_N12_00_E077_00_DEM."""
    parts = name.split("_")
    return parts[4] + parts[6]


def tiles_within(at: tuple[float, float], km: float) -> list[tuple[int, int]]:
    """Every 1-degree square that comes within km of a point."""
    lat, lon = at
    dlat = km / 111.2 + 1
    dlon = km / (111.2 * math.cos(math.radians(min(89.0, abs(lat) + dlat)))) + 1
    found = []
    for lat0 in range(math.floor(lat - dlat), math.floor(lat + dlat) + 1):
        for lon0 in range(math.floor(lon - dlon), math.floor(lon + dlon) + 1):
            nearest = (min(max(lat, lat0), lat0 + 1), min(max(lon, lon0), lon0 + 1))
            if great_circle(at, nearest) <= km * 1000:
                found.append((lat0, lon0))
    return found


def great_circle(a: tuple[float, float], b: tuple[float, float]) -> float:
    (lat1, lon1), (lat2, lon2) = (map(math.radians, p) for p in (a, b))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 2 * EARTH_RADIUS * math.asin(math.sqrt(h))


def md5_file(path: Path) -> str:
    digest = hashlib.md5()
    with open(path, "rb") as file:
        for block in iter(lambda: file.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def same_as_published(path: Path, etag: str) -> bool:
    """S3 gives a plain upload's MD5 as its ETag. A multipart upload's ETag has a dash and is no MD5, so size must do."""
    etag = etag.strip('"')
    return "-" in etag or md5_file(path) == etag


def fetch_tile_list() -> set[str]:
    path = FOLDER / "tileList.txt"
    if not path.exists():
        FOLDER.mkdir(parents=True, exist_ok=True)
        request = urllib.request.Request(f"{BUCKET}/tileList.txt", headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(request, timeout=60) as response:
            path.write_bytes(response.read())
    return {line.strip() for line in path.read_text().splitlines() if line.strip()}


class Copernicus:
    """Copernicus tiles on demand: downloaded once into the cache, checked, then read."""

    def __init__(self, listed: set[str], highest: float, folder: Path = FOLDER):
        self.listed, self.highest, self.folder = listed, highest, folder
        self.record_path = folder / "tiles.json"
        self.records: dict[str, dict] = json.loads(self.record_path.read_text()) if self.record_path.exists() else {}
        self.blocks: dict[tuple[int, int], np.ndarray] = {}
        self.checked: set[str] = set()
        self.used: set[str] = set()  # tiles read in this run
        self.sea: set[str] = set()  # squares with no tile, taken as 0 m

    # Files

    def path(self, lat0: int, lon0: int) -> Path | None:
        """The tile's file, downloading it first if needed. None for a square of sea."""
        name = tile_name(lat0, lon0)
        if name not in self.listed:
            self.sea.add(short(name))
            return None
        path = self.folder / f"{name}.tif"
        if not path.exists():
            self.download(name, path)
        if name not in self.checked:
            self.check(name, path, lat0, lon0)
        self.used.add(name)
        return path

    def download(self, name: str, path: Path) -> None:
        self.keep(name, self.fetch(name, path))

    def fetch(self, name: str, path: Path) -> dict:
        """Download one tile and check it arrived whole. Safe to run for several tiles at once; keep() records each."""
        url = f"{BUCKET}/{name}/{name}.tif"
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        part = path.with_suffix(".part")
        self.folder.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(request, timeout=120) as response, open(part, "wb") as file:
            size, etag = int(response.headers["Content-Length"]), response.headers["ETag"]
            modified = parsedate_to_datetime(response.headers["Last-Modified"]).date().isoformat()
            print(f"Downloading {short(name)}, {size / 1e6:.0f} MB")
            while block := response.read(1 << 20):
                file.write(block)
        if part.stat().st_size != size or not same_as_published(part, etag):
            part.unlink()
            raise RuntimeError(f"{name} did not arrive whole: its size or MD5 differs from the server's")
        part.rename(path)
        return {"etag": etag.strip('"'), "modified": modified, "size": size, "sha256": sha256_file(path)}

    def keep(self, name: str, record: dict) -> None:
        self.records[name] = record
        self.record_path.write_text(json.dumps(self.records, indent=1, sort_keys=True) + "\n")

    def check(self, name: str, path: Path, lat0: int, lon0: int) -> None:
        """The file must be the one downloaded, laid out as Copernicus says, and no higher than the highest land."""
        record = self.records.get(name)
        if record is None or sha256_file(path) != record["sha256"]:
            raise RuntimeError(f"{path.name} is not the file that was downloaded. Delete it and run again")
        with rasterio.open(path) as file:
            t = file.transform
            layout = (file.width, file.height, file.count, file.dtypes[0], file.crs.to_epsg(), file.tags().get("AREA_OR_POINT"))
            if layout != (CELLS, CELLS, 1, "float32", 4326, "Point"):
                raise RuntimeError(f"{path.name} is laid out differently: {layout}")
            # GDAL describes each cell by its corner, half a cell north-west of the centre the file gives.
            corner = (lon0 - 0.5 / CELLS, lat0 + 1 + 0.5 / CELLS)
            if abs(t.a - 1 / CELLS) > 1e-12 or abs(t.e + 1 / CELLS) > 1e-12 or t.b or t.d or abs(t.c - corner[0]) > 1e-9 or abs(t.f - corner[1]) > 1e-9:
                raise RuntimeError(f"{path.name} is not on the expected grid: {t}")
            z = file.read(1)
        if file.nodata is not None or not np.isfinite(z).all():
            raise RuntimeError(f"{path.name} has gaps")
        if z.max() > self.highest:
            raise RuntimeError(f"{path.name} rises to {z.max():.0f} m, above the {self.highest:.0f} m the horizon settings assume")
        self.blocks[(lat0, lon0)] = z.reshape(CELLS // BLOCK, BLOCK, CELLS // BLOCK, BLOCK).max(axis=(1, 3))
        self.checked.add(name)

    # Land

    def fine(self, at: tuple[float, float], km: float) -> Grid:
        """Full detail around a point. Rows and columns are counted in arc-seconds from the equator and the meridian."""
        lat, lon = at
        dlat = km / 111.2 + 2 / CELLS
        dlon = km / (111.2 * math.cos(math.radians(abs(lat) + dlat))) + 2 / CELLS
        top, bottom = math.ceil((lat + dlat) * CELLS), math.floor((lat - dlat) * CELLS)
        left, right = math.floor((lon - dlon) * CELLS), math.ceil((lon + dlon) * CELLS)
        z = np.full((top - bottom + 1, right - left + 1), np.nan, dtype=np.float32)
        # A row on a whole degree belongs to the tile below it, whose top row it is.
        for lat0 in range(math.floor((bottom - 1) / CELLS), math.floor(top / CELLS) + 1):
            for lon0 in range(math.floor(left / CELLS), math.floor(right / CELLS) + 1):
                # This tile's rows run from lat0 + 1 (row 0) down to just above lat0; its columns from lon0 eastwards.
                rows = range(max(bottom, lat0 * CELLS + 1), min(top, (lat0 + 1) * CELLS) + 1)
                columns = range(max(left, lon0 * CELLS), min(right, lon0 * CELLS + CELLS - 1) + 1)
                if not rows or not columns:
                    continue
                place = (slice(top - rows[-1], top - rows[0] + 1), slice(columns[0] - left, columns[-1] - left + 1))
                path = self.path(lat0, lon0)
                if path is None:
                    z[place] = 0.0
                    continue
                window = Window(columns[0] - lon0 * CELLS, (lat0 + 1) * CELLS - rows[-1], len(columns), len(rows))
                with rasterio.open(path) as file:
                    z[place] = file.read(1, window=window)
        if np.isnan(z).any():
            raise RuntimeError(f"Missing heights around {at}")
        return Grid(z=z.astype(np.float64), north=top / CELLS, west=left / CELLS, step=1 / CELLS)

    def coarse(self, at: tuple[float, float], km: float) -> Grid:
        """270 m blocks, each at its highest cell, for every square within km. Squares farther away are left out (NaN)."""
        squares = tiles_within(at, km)
        south, north = min(s[0] for s in squares), max(s[0] for s in squares)
        west, east = min(s[1] for s in squares), max(s[1] for s in squares)
        side = CELLS // BLOCK
        z = np.full(((north - south + 1) * side, (east - west + 1) * side), np.nan)
        for lat0, lon0 in squares:
            place = (slice((north - lat0) * side, (north - lat0 + 1) * side), slice((lon0 - west) * side, (lon0 - west + 1) * side))
            z[place] = 0.0 if self.path(lat0, lon0) is None else self.blocks[(lat0, lon0)]
        middle = (BLOCK - 1) / 2 / CELLS  # a block's centre lies 4 cells in from its tile's corner cell
        return Grid(z=z, north=north + 1 - middle, west=west + middle, step=BLOCK / CELLS)

    def record(self, ledger: Ledger) -> None:
        names = sorted(self.used)
        listing = "\n".join(f"{name} {self.records[name]['sha256']}" for name in names)
        dates = sorted({self.records[name]["modified"] for name in names})
        ledger.layer(
            "elevation",
            source="Copernicus DEM GLO-30 (Copernicus WorldDEM-30), from the copy on AWS Open Data",
            url=REGISTRY,
            version=f"GLO-30 public, files of {dates[0]}" + (f" to {dates[-1]}" if len(dates) > 1 else ""),
            licence="Copernicus WorldDEM-30 licence (COP-DEM-GLO-30-F): free to use, copy, share and adapt, with Copernicus's notice and disclaimer",
            checksum="sha256:" + hashlib.sha256(listing.encode()).hexdigest(),
            note=f"Heights above the EGM2008 geoid, 1 arc-second cells. The checksum is of the list of tiles and their own checksums. "
                 f"Tiles: {', '.join(short(n) for n in names)}. Squares with no tile, all sea, taken as 0 m: {', '.join(sorted(self.sea)) or 'none'}. "
                 f"Which squares have tiles: {BUCKET}/tileList.txt, {sha256_file(self.folder / 'tileList.txt')}. "
                 f"Licence: {BUCKET}/{names[0]}/{LICENCE_FILE}",
        )


def entry(found: Profile) -> dict:
    degrees = [tenths(x) for x in found.degrees]
    highest = {"degrees": degrees[found.top], "toward": found.top, "km": round(found.top_km, 2)}
    return {"groundM": round(found.ground, 1), "degrees": degrees, "highest": highest, "lookedKm": math.ceil(found.looked_km)}


def panoramas(leads: list[dict]) -> str:
    """Every lead's horizon as a strip, all to one scale, for people checking them. Heights are drawn 4 times taller
    than widths, or the hills would hardly show."""
    across, up = 2.0, 8.0  # pixels per degree
    low, high = -2, 20
    left, gap, title = 44, 30, 18
    height = (high - low) * up
    width = left + 360 * across + 12
    rows = []
    for i, lead in enumerate(leads):
        top = 12 + i * (height + gap + title)
        y = lambda d: top + title + (high - min(max(d, low), high)) * up
        points = " ".join(f"{left + d * across:.1f},{y(v):.1f}" for d, v in enumerate([*lead["degrees"], lead["degrees"][0]]))
        base = top + title + height
        h = lead["highest"]
        words = (f"{lead['name']}: ground {lead['groundM']:.0f} m. Highest {h['degrees']:.1f}° toward {h['toward']}°, "
                 f"set by land {h['km']:.2f} km away")
        rows.append(
            f'<text x="{left}" y="{top + 12}" class="name">{escape(words)}</text>'
            f'<polygon points="{left},{base} {points} {left + 360 * across},{base}" class="land"/>'
            f'<line x1="{left}" x2="{left + 360 * across}" y1="{y(0):.1f}" y2="{y(0):.1f}" class="level"/>'
            + "".join(f'<line x1="{left + d * across}" x2="{left + d * across}" y1="{top + title}" y2="{base}" class="grid"/>'
                      f'<text x="{left + d * across}" y="{base + 12}" class="tick">{label}</text>'
                      for d, label in ((0, "N"), (90, "E"), (180, "S"), (270, "W"), (360, "N")))
            + "".join(f'<text x="{left - 6}" y="{y(v) + 4:.1f}" class="axis">{v}°</text>' for v in (0, 10, 20))
        )
    total = 12 + len(leads) * (height + gap + title)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{width:.0f}" height="{total:.0f}" viewBox="0 0 {width:.0f} {total:.0f}">'
            "<style>text{font:12px system-ui,sans-serif;fill:#1c2333}.tick{text-anchor:middle;fill:#5b6478}.axis{text-anchor:end;fill:#5b6478}"
            ".land{fill:#3d4f73}.level{stroke:#c9821f;stroke-width:1}.grid{stroke:#d7dbe3;stroke-width:1}</style>"
            f'<rect width="100%" height="100%" fill="#ffffff"/>{"".join(rows)}</svg>\n')


def escape(text: str) -> str:
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def method(setting: Horizon) -> str:
    return (f"For each whole-degree direction, 0 north and 90 east, the steepest angle in degrees from eyes {setting.eye_m:g} m above the ground "
            f"to the land, allowing for the Earth's curve and for light bending near the ground (refraction coefficient {setting.refraction:g}). "
            f"Each value is the highest land within half a degree either side. Ground closer than {setting.near_m:g} m is left out: there a 30 m "
            f"surface model mostly shows the trees and buildings at the spot, which visitors record. Every 30 m cell counts within "
            f"{setting.fine_km:g} km; beyond, 270 m blocks at their highest point, out to where not even land {setting.highest_m:g} m high "
            f"(Anamudi, the highest south of the Himalayas) could stand above the horizon. Heights are a surface model, so forest and buildings "
            f"count in part.")


def update_destinations(region: Region, ledger: Ledger) -> None:
    """Horizons for the published destinations only, leaving the leads as they are."""
    path = region.content / "horizon.json"
    data = json.loads(path.read_text())
    places = published(region.id)
    found = {}
    if places:
        setting = region.horizon
        terrain = Copernicus(fetch_tile_list(), highest=setting.highest_m)
        found = {key: entry(profile(at, terrain, setting)) for key, at in places.items()}
        terrain.record(ledger)
    write_json(path, {**data, **ledger.header(*data["layers"]), "destinations": found})
    ledger.output(path)


def make_horizon(region: Region, pbf: Path, ledger: Ledger) -> None:
    from .travel import lead_positions  # noqa: PLC0415

    setting = region.horizon
    terrain = Copernicus(fetch_tile_list(), highest=setting.highest_m)
    leads = lead_positions(region, pbf)
    destinations = published(region.id)  # only published destinations reach the app's data: decision D7
    places = {**leads, **destinations}
    found = {key: profile(at, terrain, setting) for key, at in places.items()}
    terrain.record(ledger)

    about = {"notice": NOTICE, "disclaimer": DISCLAIMER, "method": method(setting), "eyeM": setting.eye_m,
             "directions": "degrees[0] is north, degrees[90] east, degrees[180] south, degrees[270] west"}
    app = {**ledger.header("elevation"), **about, "destinations": {key: entry(found[key]) for key in destinations}}
    write_json(region.content / "horizon.json", app)
    ledger.output(region.content / "horizon.json")

    research = {
        **ledger.header("elevation"), **about,
        "note": "Leads, not destinations: nothing about them is confirmed. Never read by the app.",
        "leads": [{"id": lead.id, "name": lead.name, "at": {"lat": leads[lead.id][0], "lon": leads[lead.id][1]}, **entry(found[lead.id])}
                  for lead in region.leads if lead.id in leads],
        "noPosition": [lead.id for lead in region.leads if lead.id not in leads],
    }
    path = region.research / "horizon-leads.json"
    write_json(path, research)
    ledger.output(path)
    picture = region.research / "horizon-leads.svg"
    picture.write_text(panoramas(research["leads"]))
    ledger.output(picture)
    ledger.command("horizon", f"uv run python -m cosmos_pipeline {region.id} horizon",
                   f"run on {date.today().isoformat()}; tiles read with rasterio {rasterio.__version__} (GDAL {rasterio.__gdal_version__})")
