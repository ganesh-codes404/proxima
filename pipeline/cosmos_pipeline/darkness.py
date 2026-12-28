"""Layer A: darkness. The atlas value at each place, the change in satellite light since 2014, and the overlay.

Darkness is the 2015 World Atlas of Artificial Night Sky Brightness: modelled brightness of the sky overhead,
caused by artificial light, in mcd/m². It is compared with the natural sky's 0.174 mcd/m². Words come from the
atlas authors' own levels. Light measured from space is never turned into a darkness class: it only says
whether an area may have brightened since the atlas (nightlights.py). See docs/CITY_INTELLIGENCE.md section 4.
"""

import json
import math
import urllib.request
import zipfile
from datetime import date
from pathlib import Path

import rasterio
from rasterio.windows import Window

from . import nightlights, overlay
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


class Atlas:
    """Reads the atlas GeoTIFF. A point's value is the value of the cell it falls in, as scripts/build-sky-glow.mjs read it."""

    def __init__(self, path: Path):
        self.file = rasterio.open(path)
        transform = self.file.transform
        if (self.file.crs.to_epsg() != 4326 or self.file.count != 1 or self.file.dtypes[0] != "float32"
                or abs(transform.a - ATLAS_CELL) > 1e-12 or abs(transform.e + ATLAS_CELL) > 1e-12 or abs(transform.c + 180) > 1e-9):
            raise RuntimeError(f"{path.name} is not laid out like the 2015 atlas")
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


def darkness_at(atlas: Atlas, lat: float, lon: float) -> dict:
    brightness = atlas.at(lat, lon)
    return {"brightness": significant(brightness), "timesNatural": significant(brightness / NATURAL_SKY, 3), "band": band(brightness)}


# The step


def make_darkness(region: Region, pbf: Path, ledger: Ledger) -> None:
    from .travel import lead_positions

    tif = fetch_atlas(ledger)
    region_data = json.loads((region.content / "region.json").read_text())
    box = region_data["mapBox"]
    atlas = Atlas(tif)
    try:
        leads = lead_positions(region, pbf)
        destinations = published(region.id)  # only published destinations reach the app's data: decision D7
        places = {**leads, **destinations}
        darkness, change, change_note = darkness_of(atlas, region, places, ledger)

        pmtiles = region.content / "darkness.pmtiles"
        overlay.build(atlas, box, region, pmtiles, ledger)
    finally:
        atlas.close()

    layers = ["sky-brightness", *(["night-lights"] if change else [])]
    method = {
        "darkness": f"The atlas value in the cell each place falls in: artificial sky brightness overhead, in mcd/m², compared with a natural sky of {NATURAL_SKY}. "
                    "band is the atlas authors' level, 1 to 5 (src/lib/map/glow.ts).",
        "change": change_method(region),
    }
    app = {
        **ledger.header(*layers),
        "dataYear": ATLAS_YEAR,
        "naturalSky": NATURAL_SKY,
        "method": method,
        "change": {"fromYear": region.change.from_year, "toYear": region.change.to_year, "worked": bool(change), "note": change_note},
        "overlay": {"file": pmtiles.name, "dataYear": ATLAS_YEAR, "minZoom": region.zooms[0], "maxZoom": region.zooms[1], "bounds": box},
        "destinations": {key: darkness[key] for key in destinations},
    }
    write_json(region.content / "darkness.json", app)
    ledger.output(region.content / "darkness.json")

    research = {
        **ledger.header(*layers),
        "note": "Leads, not destinations: nothing about them is confirmed. Never read by the app.",
        "dataYear": ATLAS_YEAR,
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
                   f"run on {date.today().isoformat()}; atlas cells read with rasterio {rasterio.__version__} (GDAL {rasterio.__gdal_version__})")


def darkness_of(atlas: Atlas, region: Region, places: dict[str, tuple[float, float]], ledger: Ledger) -> tuple[dict, dict, str]:
    """The atlas value and the change since 2014 at each place."""
    darkness = {key: darkness_at(atlas, *at) for key, at in places.items()}
    change, change_note = nightlights.change_for(region, places, ledger)
    for key in darkness:
        darkness[key]["change"] = change.get(key)
    return darkness, change, change_note


def update_destinations(region: Region, ledger: Ledger) -> None:
    """Darkness for the published destinations only, leaving the overlay and the leads as they are."""
    path = region.content / "darkness.json"
    data = json.loads(path.read_text())
    places = published(region.id)
    atlas = Atlas(fetch_atlas(ledger))
    try:
        darkness, change, _ = darkness_of(atlas, region, places, ledger) if places else ({}, {}, "")
    finally:
        atlas.close()
    layers = list(data["layers"])
    write_json(path, {**data, **ledger.header(*layers), "destinations": darkness})
    ledger.output(path)


def change_method(region: Region) -> str:
    c = region.change
    return (f"NASA Black Marble yearly night lights (VNP46A4), {c.to_year} against {c.from_year}. Light from each patch of ground within "
            f"{c.reach_km:g} km is weighted by distance to the power -{c.falloff:g} (Walker 1977), counting patches nearer than {c.near_km:g} km "
            f"as if at {c.near_km:g} km. ratio is the weighted light in {c.to_year} divided by {c.from_year}'s. A ratio of {c.rise:g} or more says the area "
            f"may have brightened since the atlas; it never replaces the atlas value. Satellites see little of the blue light from white LEDs, "
            f"so the real rise may be larger. Only patches with good or poor quality in both years count; if they hold less than "
            f"{c.coverage:.0%} of the weighted ground, the change is unclear.")
