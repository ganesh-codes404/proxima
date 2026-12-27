"""Copernicus tiles: names, which squares are needed, reading windows across tile edges, blocks for far land,
and the real tiles when they are in the cache."""

import hashlib
import json
import math

import numpy as np
import pytest
import rasterio
from rasterio.transform import Affine

from cosmos_pipeline import terrain
from cosmos_pipeline.horizon import EARTH_RADIUS
from cosmos_pipeline.provenance import sha256_file
from cosmos_pipeline.settings import load
from cosmos_pipeline.terrain import BLOCK, CELLS, Copernicus, great_circle, same_as_published, short, tile_name, tiles_within

REGION = load("bengaluru")


def plane(lat, lon):
    """Made-up heights that say where they are."""
    return 1000.0 * (lat - 12) + 100.0 * (lon - 77)


def write_tile(folder, lat0: int, lon0: int) -> str:
    """A tile laid out as Copernicus lays theirs out: centres from the north-west corner, 1 arc-second apart."""
    name = tile_name(lat0, lon0)
    lats = (lat0 + 1) - np.arange(CELLS)[:, None] / CELLS
    lons = lon0 + np.arange(CELLS)[None, :] / CELLS
    transform = Affine(1 / CELLS, 0, lon0 - 0.5 / CELLS, 0, -1 / CELLS, lat0 + 1 + 0.5 / CELLS)
    with rasterio.open(folder / f"{name}.tif", "w", driver="GTiff", width=CELLS, height=CELLS, count=1, dtype="float32",
                       crs="EPSG:4326", transform=transform, tiled=True, compress="deflate") as file:
        file.update_tags(AREA_OR_POINT="Point")
        file.write(plane(lats, lons).astype(np.float32), 1)
    return name


@pytest.fixture(scope="module")
def made_up(tmp_path_factory):
    folder = tmp_path_factory.mktemp("copernicus")
    names = [write_tile(folder, 12, 77), write_tile(folder, 13, 77)]
    records = {name: {"etag": "made-up", "modified": "2026-12-27", "size": 0, "sha256": sha256_file(folder / f"{name}.tif")} for name in names}
    (folder / "tiles.json").write_text(json.dumps(records))
    return folder, set(names)  # 12N 78E has no tile: sea


class TestNames:
    def test_tiles_are_named_by_their_south_west_corner(self):
        assert tile_name(12, 77) == "Copernicus_DSM_COG_10_N12_00_E077_00_DEM"
        assert tile_name(-1, -73) == "Copernicus_DSM_COG_10_S01_00_W073_00_DEM"
        assert short(tile_name(12, 77)) == "N12E077"

    def test_squares_within_a_distance(self):
        at = (12.5, 77.5)
        assert tiles_within(at, 10) == [(12, 77)]
        # 55 km to each edge, 77 km to each corner.
        assert set(tiles_within(at, 60)) == {(12, 77), (11, 77), (13, 77), (12, 76), (12, 78)}
        assert set(tiles_within(at, 80)) == {(lat, lon) for lat in (11, 12, 13) for lon in (76, 77, 78)}
        for lat0, lon0 in tiles_within(at, 150):
            nearest = (min(max(at[0], lat0), lat0 + 1), min(max(at[1], lon0), lon0 + 1))
            assert great_circle(at, nearest) <= 150_000

    def test_a_download_matches_the_published_md5(self, tmp_path):
        path = tmp_path / "x"
        path.write_bytes(b"cosmos")
        assert same_as_published(path, f'"{hashlib.md5(b"cosmos").hexdigest()}"')
        assert not same_as_published(path, '"00000000000000000000000000000000"')
        assert same_as_published(path, '"0123456789abcdef-6"')  # a multipart upload: no MD5 to compare


class TestReading:
    def test_a_window_across_two_tiles_reads_every_height_in_its_place(self, made_up):
        folder, listed = made_up
        grid = Copernicus(listed, highest=3000, folder=folder).fine((12.99, 77.5), 3)
        rows, columns = grid.z.shape
        lats = grid.north - np.arange(rows)[:, None] * grid.step
        lons = grid.west + np.arange(columns)[None, :] * grid.step
        assert grid.north > 13 > lats[-1, 0]
        assert np.allclose(grid.z, plane(lats, lons), atol=1e-3)

    def test_a_window_whose_southern_row_is_a_whole_degree(self, made_up):
        # The row on 13 degrees is the top row of the tile below, 12N. Here it is the window's southern row.
        folder, listed = made_up
        km = 0.5
        lat = 13 + 0.5 / CELLS + km / 111.2 + 2 / CELLS
        grid = Copernicus(listed, highest=3000, folder=folder).fine((lat, 77.5), km)
        assert grid.north - (grid.z.shape[0] - 1) * grid.step == pytest.approx(13.0, abs=1e-12)
        assert grid.z[-1] == pytest.approx(plane(13.0, grid.west + np.arange(grid.z.shape[1]) * grid.step), abs=1e-3)

    def test_sea_squares_read_as_zero(self, made_up):
        folder, listed = made_up
        source = Copernicus(listed, highest=3000, folder=folder)
        grid = source.fine((12.5, 77.999), 1)
        columns = grid.west + np.arange(grid.z.shape[1]) * grid.step
        assert (grid.z[:, columns >= 78] == 0).all() and (grid.z[:, columns < 78] > 0).all()
        assert source.sea == {"N12E078"}

    def test_far_land_is_read_in_blocks_at_their_highest_cell(self, made_up):
        folder, listed = made_up
        grid = Copernicus(listed, highest=3000, folder=folder).coarse((12.5, 77.5), 60)  # squares 11 to 13 N, 76 to 78 E
        assert grid.step == BLOCK / CELLS and grid.z.shape == (1200, 1200)
        middle = (BLOCK - 1) / 2 / CELLS
        assert grid.north == pytest.approx(14 - middle) and grid.west == pytest.approx(76 + middle)
        # The plane rises to the north-east, so each block's highest cell is its north-east corner: 4 cells from the centre.
        for row, column in [(0, 400), (399, 799), (400, 407), (799, 523)]:  # in the land tiles, 13N and 12N at 77E
            lat, lon = grid.north - row * grid.step, grid.west + column * grid.step
            assert grid.z[row, column] == pytest.approx(plane(lat + middle, lon + middle), abs=1e-3)
        # Squares of sea within 60 km read 0 m. The corner squares are 77 km away at their nearest, so they are not loaded.
        tile = lambda lat0, lon0: grid.z[(13 - lat0) * 400:(14 - lat0) * 400, (lon0 - 76) * 400:(lon0 - 75) * 400]
        assert all((tile(*square) == 0).all() for square in [(12, 76), (12, 78), (11, 77)])
        assert all(np.isnan(tile(*square)).all() for square in [(13, 76), (13, 78), (11, 76), (11, 78)])

    def test_a_tile_higher_than_the_highest_land_stops_the_run(self, made_up):
        folder, listed = made_up
        with pytest.raises(RuntimeError, match="rises to"):
            Copernicus(listed, highest=500, folder=folder).fine((12.5, 77.5), 1)

    def test_a_changed_file_is_refused(self, made_up, tmp_path):
        folder, listed = made_up
        name = sorted(listed)[0]
        (tmp_path / f"{name}.tif").write_bytes((folder / f"{name}.tif").read_bytes() + b"x")
        (tmp_path / "tiles.json").write_text((folder / "tiles.json").read_text())
        with pytest.raises(RuntimeError, match="not the file that was downloaded"):
            Copernicus({name}, highest=3000, folder=tmp_path).fine((12.5, 77.5), 1)


REAL = terrain.FOLDER


def real(lat0: int, lon0: int) -> bool:
    return (REAL / f"{tile_name(lat0, lon0)}.tif").exists() and (REAL / "tiles.json").exists()


@pytest.mark.skipif(not real(12, 77), reason="the Copernicus tiles are not in pipeline/cache")
class TestRealTiles:
    def source(self) -> Copernicus:
        return Copernicus(terrain.fetch_tile_list(), highest=REGION.horizon.highest_m)

    def test_bengalurus_centre_stands_about_920_m_high(self):
        grid = self.source().fine(REGION.reference, 0.1)
        assert 880 < grid.height(*REGION.reference) < 960

    @pytest.mark.skipif(not real(11, 76), reason="the tile with Doddabetta is not in the cache")
    def test_doddabetta_is_the_highest_land_near_where_it_is_published(self):
        # 2,637 m at 11.402417 N, 76.736722 E. A surface model may read a few metres either way.
        grid = self.source().fine((11.402417, 76.736722), 1.0)
        assert 2610 < grid.z.max() < 2660
        row, column = np.unravel_index(np.argmax(grid.z), grid.z.shape)
        top = (grid.north - row * grid.step, grid.west + column * grid.step)
        assert great_circle(top, (11.402417, 76.736722)) < 300

    def test_no_tile_is_higher_than_the_highest_land_in_the_settings(self):
        source = self.source()
        for record in json.loads((REAL / "tiles.json").read_text()):
            parts = record.split("_")
            lat0 = int(parts[4][1:]) * (1 if parts[4][0] == "N" else -1)
            lon0 = int(parts[6][1:]) * (1 if parts[6][0] == "E" else -1)
            source.path(lat0, lon0)  # checks the file, its layout and its highest cell
        assert source.checked


def test_the_notice_and_disclaimer_are_the_licences_own_words():
    """Article 6 (b) and (c) of the Copernicus WorldDEM-30 licence, as read on 27 December 2026."""
    assert terrain.NOTICE.startswith("produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018")
    assert terrain.NOTICE.endswith("provided under COPERNICUS by the European Union and ESA; all rights reserved")
    assert terrain.DISCLAIMER == "The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30"


def test_earth_radius_matches_the_km_per_degree_used_elsewhere():
    from cosmos_pipeline.geo import KM_PER_DEGREE
    assert math.radians(1) * EARTH_RADIUS / 1000 == pytest.approx(KM_PER_DEGREE, abs=0.01)
