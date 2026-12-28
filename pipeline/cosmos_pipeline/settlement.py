"""Where the city is: the urban centre that holds the city's point, from the European Commission's Global Human Settlement Layer.

GHS-SMOD R2023A applies the Degree of Urbanisation, the method the UN Statistical Commission endorsed in March 2020, to
1 km grids of population and built-up land. In the Commission's background document (51st session, item 3(j), page 6):
"An urban centre (or a high density cluster) consists of contiguous grid cells with a density of at least 1,500
inhabitants per km2. An urban centre has population of at least 50,000. Gaps in this cluster are filled and edges are
smoothed. If needed, cells that are 50% built-up can be added."

It replaced the land OpenStreetMap marks as built-up, which covers too little of Hyderabad (docs/reports/hyderabad-region.md).
The same grid is used for every city, so a city is found the same way however well its land use is mapped.
"""

import math
import shutil
import urllib.request
from pathlib import Path

import numpy as np
import rasterio
import shapely
from rasterio.features import shapes
from rasterio.windows import from_bounds
from shapely import Point, Polygon
from shapely.geometry import shape

from .osm import USER_AGENT
from .provenance import Ledger, sha256_file
from .settings import CACHE, Region

GRID_URL = "https://jrc-ghsl.s3.amazonaws.com/ghs-smod/r2023a/4326/30asec/2020/GHS_SMOD_E2020_GLOBE_R2023A_4326_30ss_V2_0.tif"
# The JRC's documentation, which would give a checksum, could not be reached on 28 and 29 December 2026. This is the
# checksum of the file downloaded on 29 December 2026, so a later download that differs is refused.
GRID_SHA256 = "sha256:20661ac0f98166bd2253ce1155e131d589b0100fc2d5eed9dc7c632228071416"
# R2023A was published in 2023, so its 2025 and 2030 grids cannot be observations. 2020 is the latest year before it.
YEAR = 2020
URBAN_CENTRE = 30  # the class code for an urban centre
DOI = "https://doi.org/10.2905/A0DF7A6F-49DE-46EA-9BDE-563437A6E2BA"
CITATION = ("Schiavina, M., Melchiorri, M., Pesaresi, M. (2023): GHS-SMOD R2023A - GHS settlement layers, application of the "
            "Degree of Urbanisation methodology (stage I) to GHS-POP R2023A and GHS-BUILT-S R2023A, multitemporal (1975-2030). "
            "European Commission, Joint Research Centre (JRC)")
DEFINITION = "https://unstats.un.org/unsd/statcom/51st-session/documents/BG-Item3j-Recommendation-E.pdf"


def fetch_grid(ledger: Ledger) -> Path:
    """Download the 2020 grid once (21 MB), and refuse it unless it is the file Cosmos was built with."""
    path = CACHE / "downloads" / "ghsl" / GRID_URL.rsplit("/", 1)[1]
    if not path.exists() or sha256_file(path) != GRID_SHA256:
        path.parent.mkdir(parents=True, exist_ok=True)
        partial = path.with_suffix(".part")
        request = urllib.request.Request(GRID_URL, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(request) as response, open(partial, "wb") as file:
            shutil.copyfileobj(response, file, 1 << 20)
        if sha256_file(partial) != GRID_SHA256:
            partial.unlink()
            raise RuntimeError(f"The settlement grid at {GRID_URL} is not the file Cosmos was built with")
        partial.rename(path)
    ledger.layer(
        "settlement",
        source="Global Human Settlement Layer, GHS-SMOD R2023A, European Commission Joint Research Centre",
        url=DOI,
        version=f"R2023A, the {YEAR} grid, 30 arcseconds",
        licence="CC BY 4.0, as stated at https://registry.opendata.aws/ghs-smod/",
        checksum=GRID_SHA256,
        note=f"{CITATION}. File: {GRID_URL}. Class {URBAN_CENTRE} is an urban centre, as defined in {DEFINITION}, page 6.",
    )
    return path


def urban_centre(cells: np.ndarray, transform, point: tuple[float, float]) -> Polygon:
    """The urban centre that holds `point` (lat, lon): cells of the urban-centre class, joined where they share an edge.

    Cells that touch only at a corner stay apart, as the JRC's own clusters do. Returns longitude and latitude.
    """
    lat, lon = point
    mask = cells == URBAN_CENTRE
    for geometry, _ in shapes(mask.astype("uint8"), mask=mask, transform=transform, connectivity=4):
        piece = shape(geometry)
        if piece.covers(Point(lon, lat)):
            return piece
    raise ValueError("The city's point is not in an urban centre")


def city_area(region: Region, grid: Path) -> Polygon:
    """The region's urban centre, read from the grid within the region's search distance of the city's point."""
    lat, lon = region.reference
    dlat = region.search_km / 111.32
    dlon = dlat / math.cos(math.radians(lat))
    with rasterio.open(grid) as source:
        if source.crs.to_epsg() != 4326 or not math.isclose(source.res[0], 1 / 120, rel_tol=1e-6):
            raise RuntimeError(f"{grid.name} is not laid out like the 30-arcsecond settlement grid")
        window = from_bounds(lon - dlon, lat - dlat, lon + dlon, lat + dlat, source.transform).round_offsets().round_lengths()
        cells = source.read(1, window=window)
        transform = source.window_transform(window)
    area = urban_centre(cells, transform, region.reference)
    edge = shapely.box(*rasterio.windows.bounds(window, source.transform)).exterior
    if area.intersects(edge):
        raise RuntimeError(f"{region.id}'s urban centre reaches beyond {region.search_km:g} km of the city's point: raise search_km")
    return area
