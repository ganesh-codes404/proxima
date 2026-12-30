"""Darkness: the atlas read at known cells, the band edges, the overlay's tiles, and the change since 2014.

Tests marked "atlas" need the 3 GB atlas GeoTIFF in pipeline/cache. They are skipped where it is missing.
"""

import json
import math
import re
import shutil
import struct
import subprocess
import urllib.error
import urllib.request
import warnings
import zlib

import numpy as np
import pytest
import rasterio
from rasterio.transform import Affine

from cosmos_pipeline import darkness, nightlights, overlay, skyglow
from cosmos_pipeline.darkness import ATLAS_CELL, ATLAS_NORTH, ATLAS_TIF, ATLAS_YEAR, BAND_ENDS, GLOW_RAMP, NATURAL_SKY, Atlas, band, shade
from cosmos_pipeline.pmtiles import Archive, id_to_zxy, zxy_to_id
from cosmos_pipeline.settings import CACHE, PIPELINE, REPO, Change, load

REGION = load("bengaluru")
CONTENT = REGION.content
GLOW_TS = (REPO / "src" / "lib" / "map" / "glow.ts").read_text()
ATLAS_FILE = CACHE / "downloads" / "atlas" / ATLAS_TIF
atlas_needed = pytest.mark.skipif(not ATLAS_FILE.exists(), reason="the atlas GeoTIFF is not in pipeline/cache")
GLOW_FILE = skyglow.FOLDER / skyglow.GLOW_FILE
glow_needed = pytest.mark.skipif(not GLOW_FILE.exists(), reason="the 2025 sky glow is not in pipeline/cache: any darkness step makes it")


class TestTheSameRulesAsTheApp:
    def test_constants_match_glow_ts(self):
        number = lambda name: float(re.search(rf"export const {name} = ([\d.]+)", GLOW_TS).group(1))
        assert number("NATURAL_SKY") == NATURAL_SKY
        assert number("GLOW_YEAR") == skyglow.YEAR
        assert number("ATLAS_YEAR") == ATLAS_YEAR
        ends = re.search(r"export const BAND_ENDS = \[([^\]]+)\]", GLOW_TS).group(1)
        assert tuple(float(end) for end in ends.split(",")) == BAND_ENDS
        ramp = re.search(r"export const GLOW_RAMP = \{ faintest: ([\d.]+), brightest: ([\d.]+), from: \[([^\]]+)\], to: \[([^\]]+)\] \}", GLOW_TS)
        assert float(ramp.group(1)) == GLOW_RAMP["faintest"] and float(ramp.group(2)) == GLOW_RAMP["brightest"]
        assert tuple(int(c) for c in ramp.group(3).split(",")) == GLOW_RAMP["from"]
        assert tuple(int(c) for c in ramp.group(4).split(",")) == GLOW_RAMP["to"]

    def test_band_edges_fall_where_the_atlas_authors_put_them(self):
        # The same cases as tests/map.test.ts: a value exactly on an edge stays in the darker band.
        assert [band(v) for v in [0, 0.014, 0.0594, 0.087, 0.11, 0.688, 2.18, 3, 7.1]] == [1, 1, 2, 2, 3, 3, 4, 4, 5]
        for level, end in enumerate(BAND_ENDS, start=1):
            assert band(end) == level and band(math.nextafter(end, math.inf)) == level + 1

    def test_shades_match_glow_shade_one_by_one_and_all_at_once(self):
        assert [shade(t) for t in (0, -1, math.nan, 0.1, 40, 400)] == [0, 0, 0, 0, 1, 1]
        times = np.array([0, 0.05, 0.1, 0.3, 1, 2, 10, 39.9, 40, 1000])
        many = overlay.shades(times * NATURAL_SKY, NATURAL_SKY, GLOW_RAMP)
        assert list(many) == [round(shade(t) * (overlay.SHADES - 1)) for t in times]
        assert list(many) == sorted(many)

    def test_the_palette_is_the_ramp_of_the_places_map(self):
        colours, opacity = overlay.palette(GLOW_RAMP)
        assert colours[:3] == bytes(GLOW_RAMP["from"]) and colours[-3:] == bytes(GLOW_RAMP["to"])
        assert opacity[0] == 0 and opacity[-1] == 225 and len(opacity) == overlay.SHADES


TOP = ATLAS_NORTH - 7806 * ATLAS_CELL  # a row edge of the atlas's own grid, near 20 degrees north


def made_up_atlas(tmp_path, cells: dict[tuple[int, int], float]):
    """A sparse GeoTIFF on the atlas's own grid, holding a few known cells and nothing else."""
    path = tmp_path / "atlas.tif"
    with rasterio.open(path, "w", driver="GTiff", width=43200, height=1200, count=1, dtype="float32", crs="EPSG:4326",
                       transform=Affine(ATLAS_CELL, 0, -180, 0, -ATLAS_CELL, TOP), tiled=True, blockxsize=128, blockysize=128,
                       compress="deflate", sparse_ok=True) as file:
        for (row, column), value in cells.items():
            file.write(np.array([[value]], dtype=np.float32), 1, window=rasterio.windows.Window(column, row, 1, 1))
    return Atlas(path)


class TestReadingCells:
    def test_a_point_reads_the_cell_it_falls_in(self, tmp_path):
        atlas = made_up_atlas(tmp_path, {(400, 30900): 0.5, (400, 30901): 2.0, (401, 30900): 0.05})
        centre = lambda row, column, dr=0.5, dc=0.5: (TOP - (row + dr) * ATLAS_CELL, -180 + (column + dc) * ATLAS_CELL)
        assert atlas.at(*centre(400, 30900)) == 0.5
        for dr, dc in [(0.01, 0.01), (0.01, 0.99), (0.99, 0.01), (0.99, 0.99)]:  # just inside each corner
            assert atlas.at(*centre(400, 30900, dr, dc)) == 0.5
        assert atlas.at(*centre(400, 30900, 0.5, 1.01)) == 2.0  # just over the east edge
        assert atlas.at(*centre(400, 30900, 1.01, 0.5)) == pytest.approx(0.05)  # just over the south edge
        assert darkness.darkness_at(atlas, *centre(400, 30901)) == {"brightness": 2.0, "timesNatural": 11.5, "band": 4}
        atlas.close()

    def test_refuses_a_file_laid_out_differently(self, tmp_path):
        path = tmp_path / "other.tif"
        with rasterio.open(path, "w", driver="GTiff", width=10, height=10, count=1, dtype="float32", crs="EPSG:4326",
                           transform=Affine(0.01, 0, -180, 0, -0.01, 20)) as file:
            file.write(np.zeros((1, 10, 10), dtype=np.float32))
        with pytest.raises(RuntimeError, match="not laid out on the 2015 atlas's cells"):
            Atlas(path)


def raw_atlas_value(lat: float, lon: float) -> float:
    """Reads a cell straight from the TIFF's bytes, without GDAL, as scripts/build-sky-glow.mjs does."""
    with open(ATLAS_FILE, "rb") as file:
        def read(at: int, size: int) -> bytes:
            file.seek(at)
            return file.read(size)

        assert read(0, 4) == b"II*\x00"
        directory = struct.unpack("<I", read(4, 4))[0]
        tags = {}
        for i in range(struct.unpack("<H", read(directory, 2))[0]):
            tag, kind, count, value = struct.unpack("<HHII", read(directory + 2 + 12 * i, 12))
            tags[tag] = value & 0xFFFF if kind == 3 and count == 1 else value
        assert (tags[258], tags[259], tags[339]) == (32, 1, 3)  # 32-bit floats, uncompressed
        scale = struct.unpack("<3d", read(tags[33550], 24))
        tie = struct.unpack("<6d", read(tags[33922], 48))
        width, tile = tags[256], tags[322]
        column, row = math.floor((lon - tie[3]) / scale[0]), math.floor((tie[4] - lat) / scale[1])
        index = (row // tile) * math.ceil(width / tile) + column // tile
        offset = struct.unpack("<I", read(tags[324] + 4 * index, 4))[0]
        return struct.unpack("<f", read(offset + 4 * ((row % tile) * tile + column % tile), 4))[0]


@atlas_needed
class TestTheRealAtlas:
    def test_rasterio_reads_the_same_numbers_as_the_raw_bytes(self):
        box = json.loads((CONTENT / "region.json").read_text())["mapBox"]
        atlas = Atlas(ATLAS_FILE)
        points = [(box["south"] + (box["north"] - box["south"]) * (i + 0.37) / 6, box["west"] + (box["east"] - box["west"]) * (j + 0.61) / 6)
                  for i in range(6) for j in range(6)]
        for lat, lon in points:
            assert atlas.at(lat, lon) == raw_atlas_value(lat, lon), (lat, lon)
        atlas.close()

    def test_known_cells(self):
        atlas = Atlas(ATLAS_FILE)
        # The middle of Bengaluru, and Vainu Bappu Observatory at Kavalur: read on 27 December 2026.
        assert atlas.at(12.97194, 77.59369) == pytest.approx(5.198767, rel=1e-6)
        assert atlas.at(12.57661, 78.82218) == pytest.approx(0.03272087, rel=1e-6)
        atlas.close()

    @glow_needed
    def test_agrees_with_the_bands_the_node_script_gave_the_hyderabad_drafts(self):
        text = (REPO / "src" / "content" / "destinations" / "hyderabad.ts").read_text()
        ids = re.findall(r"^\t\tid: '([^']+)'", text, re.M)
        ats = re.findall(r"^\t\tat: \{ lat: ([\d.]+), lon: ([\d.]+) \}", text, re.M)
        bands = re.findall(r"^\t\tskyGlow: glow\((\d)\)", text, re.M)
        assert len(ids) == len(ats) == len(bands) == 9
        atlas = Atlas(GLOW_FILE)  # npm run sky-glow reads the 2025 sky glow
        for id_, (lat, lon), expected in zip(ids, ats, bands):
            assert band(atlas.at(float(lat), float(lon))) == int(expected), id_
        atlas.close()

    @glow_needed
    def test_every_lead_reads_its_own_cell(self):
        leads = json.loads((REGION.research / "darkness-leads.json").read_text())["leads"]
        atlas = Atlas(GLOW_FILE)
        for lead in leads:
            assert lead == {**lead, **darkness.darkness_at(atlas, lead["at"]["lat"], lead["at"]["lon"])}, lead["id"]
        atlas.close()


class TestTileNumbers:
    def test_the_specifications_examples(self):
        assert [zxy_to_id(*t) for t in [(0, 0, 0), (1, 0, 0), (1, 0, 1), (1, 1, 1), (1, 1, 0), (2, 0, 0)]] == [0, 1, 2, 3, 4, 5]

    def test_round_trip(self):
        for z in range(9):
            n = 1 << z
            for x, y in {(0, 0), (n - 1, 0), (0, n - 1), (n - 1, n - 1), (n // 3, n // 2), (182 % n, 118 % n)}:
                assert id_to_zxy(zxy_to_id(z, x, y)) == (z, x, y)

    def test_tiles_touching_a_box(self):
        assert overlay.tile_range({"west": 75.4, "south": 10.8, "east": 80.2, "north": 15.4}, 8) == (181, 185, 116, 120)
        assert overlay.tile_range({"west": 0, "south": -1, "east": 1, "north": 1}, 1) == (1, 1, 0, 1)  # an edge on a tile edge


def decode(png: bytes) -> np.ndarray:
    """Palette numbers from one of the overlay's PNGs."""
    assert png[:8] == b"\x89PNG\r\n\x1a\n"
    chunks, at = {}, 8
    while at < len(png):
        size = int.from_bytes(png[at:at + 4], "big")
        chunks[png[at + 4:at + 8]] = chunks.get(png[at + 4:at + 8], b"") + png[at + 8:at + 8 + size]
        at += 12 + size
    width, height = int.from_bytes(chunks[b"IHDR"][:4], "big"), int.from_bytes(chunks[b"IHDR"][4:8], "big")
    assert chunks[b"IHDR"][8:10] == bytes([8, 3])  # 8 bits from a palette
    rows = np.frombuffer(zlib.decompress(chunks[b"IDAT"]), dtype=np.uint8).reshape(height, width + 1)
    assert not rows[:, 0].any()
    return rows[:, 1:]


class TestTheOverlay:
    FILE = CONTENT / "darkness.pmtiles"
    BOX = json.loads((CONTENT / "region.json").read_text())["mapBox"]

    def test_its_tiles_cover_the_map_box_at_every_zoom(self):
        archive = Archive(self.FILE)
        assert (archive.min_zoom, archive.max_zoom) == REGION.zooms
        assert archive.bounds == pytest.approx(self.BOX)
        assert overlay.missing_tiles(archive, self.BOX, REGION.zooms) == []
        assert {z for z, _, _ in archive.tiles()} == set(range(REGION.zooms[0], REGION.zooms[1] + 1))

    def test_every_tile_is_a_256_pixel_palette_png_clear_outside_the_box(self):
        for (z, x, y), png in Archive(self.FILE).tiles().items():
            pixels = decode(png)
            assert pixels.shape == (256, 256)
            n, size = 1 << z, 256 << z
            lons = (x * 256 + np.arange(256) + 0.5) / size * 360 - 180
            lats = np.array([overlay.tile_lat((y * 256 + j + 0.5) / 256, z) for j in range(256)])
            inside = np.outer((lats >= self.BOX["south"]) & (lats <= self.BOX["north"]), (lons >= self.BOX["west"]) & (lons <= self.BOX["east"]))
            assert not pixels[~inside].any(), (z, x, y)

    def test_known_places_have_the_right_shade_at_the_closest_zoom(self):
        tiles = Archive(self.FILE).tiles()
        z = REGION.zooms[1]

        def pixel(lat, lon):
            fx = (lon + 180) / 360 * (1 << z)
            fy = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * (1 << z)
            return int(decode(tiles[(z, int(fx), int(fy))])[int(fy % 1 * 256), int(fx % 1 * 256)])

        if not GLOW_FILE.exists():
            pytest.skip("the 2025 sky glow is not in pipeline/cache")
        glow = Atlas(GLOW_FILE)
        for lat, lon in [(12.97194, 77.59369), (12.57661, 78.82218)]:  # the middle of Bengaluru, and Kavalur
            assert abs(pixel(lat, lon) - round(shade(glow.at(lat, lon) / NATURAL_SKY) * 63)) <= 1
        glow.close()

    def test_the_official_tool_reads_the_same_tiles(self):
        if not shutil.which("pmtiles"):
            pytest.skip("the pmtiles tool is not installed")
        for (z, x, y), png in list(Archive(self.FILE).tiles().items())[::7]:
            assert subprocess.run(["pmtiles", "tile", str(self.FILE), str(z), str(x), str(y)], capture_output=True, check=True).stdout == png

    def test_the_app_record_names_the_data_year_and_the_map_box(self):
        record = json.loads((CONTENT / "darkness.json").read_text())
        assert record["dataYear"] == record["overlay"]["dataYear"] == skyglow.YEAR
        assert record["atlasYear"] == ATLAS_YEAR
        assert record["overlay"]["bounds"] == self.BOX and record["overlay"]["file"] == self.FILE.name
        assert self.FILE.stat().st_size < 2 * 1024 * 1024


CHANGE = Change(from_year=2014, to_year=2025, falloff=2.5, near_km=1, reach_km=100, rise=1.5, coverage=0.9)
WEST, NORTH, SIZE = 77.0, 13.5, 600  # a made-up grid of 600 by 600 patches, 15 arc-seconds each
AT = (NORTH - 300.5 * nightlights.CELL, WEST + 300.5 * nightlights.CELL)


def grid(value: float = 0.0) -> np.ndarray:
    return np.full((SIZE, SIZE), float(value))


class TestChangeSince2014:
    def test_tiles_are_where_the_guide_says(self):
        assert nightlights.tile_bounds(25, 7) == {"west": 70, "south": 10, "east": 80, "north": 20}
        assert nightlights.tile_of(12.97194, 77.59369) == (25, 7)
        assert nightlights.tiles_for({"city": (12.97194, 77.59369)}, 100) == [(25, 7)]
        assert nightlights.tiles_for({"south": (10.5, 79.5)}, 100) == [(25, 7), (25, 8), (26, 7), (26, 8)]

    def test_light_doubling_everywhere_is_a_ratio_of_2(self):
        result = nightlights.weighted_change({2014: grid(3), 2025: grid(6)}, grid(1) > 0, WEST, NORTH, AT, CHANGE)
        assert result == {"fromYear": 2014, "toYear": 2025, "ratio": 2.0, "coverage": 1.0, "verdict": "may-have-brightened"}

    def test_a_new_town_nearby_counts_more_than_one_far_away(self):
        before = grid(1)
        near, far = before.copy(), before.copy()
        near[300 - 11:300 - 9, 300:302] += 1000  # four bright patches about 5 km north
        far[300 - 191:300 - 189, 300:302] += 1000  # the same, about 88 km north
        ratio = lambda after: nightlights.weighted_change({2014: before, 2025: after}, grid(1) > 0, WEST, NORTH, AT, CHANGE)["ratio"]
        assert ratio(near) >= 1.5 and ratio(far) < 1.05

    def test_light_beyond_reach_is_left_out(self):
        after = grid(0)
        after[:20, :] = 50  # more than 100 km north of the place
        result = nightlights.weighted_change({2014: grid(0), 2025: after}, grid(1) > 0, WEST, NORTH, AT, CHANGE)
        assert result["ratio"] is None and result["verdict"] == "no-clear-rise"

    def test_too_many_gap_filled_patches_make_it_unclear(self):
        usable = grid(1) > 0
        usable[290:311, 290:311] = False  # the patches nearest the place weigh the most
        result = nightlights.weighted_change({2014: grid(3), 2025: grid(6)}, usable, WEST, NORTH, AT, CHANGE)
        assert result["coverage"] < 0.9 and result["verdict"] == "unclear"

    def test_refuses_a_grid_that_does_not_reach_far_enough(self):
        small = np.ones((100, 100))
        with pytest.raises(ValueError, match="do not reach"):
            nightlights.weighted_change({2014: small, 2025: small}, small > 0, WEST, NORTH, AT, CHANGE)


class TestTheToken:
    def test_none_without_a_token(self, monkeypatch, tmp_path):
        monkeypatch.delenv("EARTHDATA_TOKEN", raising=False)
        monkeypatch.setenv("HOME", str(tmp_path))
        assert nightlights.token() is None

    def test_refuses_a_token_file_others_can_read(self, monkeypatch, tmp_path):
        monkeypatch.delenv("EARTHDATA_TOKEN", raising=False)
        monkeypatch.setenv("HOME", str(tmp_path))
        (tmp_path / ".edl_token").write_text("made-up\n")
        (tmp_path / ".edl_token").chmod(0o644)
        with pytest.raises(PermissionError, match="chmod 600"):
            nightlights.token()
        (tmp_path / ".edl_token").chmod(0o600)
        assert nightlights.token() == "made-up"

    def test_never_sends_it_anywhere_but_laads(self):
        with pytest.raises(ValueError, match="Refusing"):
            nightlights.download({"name": "x.h5", "size": "1", "downloadsLink": "https://example.com/x.h5"}, "made-up")

    def test_without_a_token_the_change_waits_and_says_why(self, monkeypatch, tmp_path):
        monkeypatch.setattr(nightlights, "token", lambda: None)
        monkeypatch.setattr(nightlights, "FOLDER", tmp_path)
        assert nightlights.change_for(REGION, {"x": AT}, ledger=None) == ({}, nightlights.NO_TOKEN)

    def test_a_redirect_says_what_to_do(self):
        request = urllib.request.Request(nightlights.LAADS + "/archive/allData/5200/VNP46A4/x.h5")
        refuse = nightlights.NoRedirects().redirect_request
        with pytest.raises(urllib.error.HTTPError, match=r"Sign in once at https://ladsweb\.modaps\.eosdis\.nasa\.gov"):
            refuse(request, None, 303, "See Other", {}, nightlights.LAADS + "/profiles/licenses/archive/allData/5200/VNP46A4/x.h5")
        with pytest.raises(urllib.error.HTTPError, match="not accepted"):
            refuse(request, None, 302, "Found", {}, "https://urs.earthdata.nasa.gov/oauth/authorize?client_id=made-up")


def real_tile(year: int):
    found = sorted(nightlights.FOLDER.glob(f"{nightlights.PRODUCT}.A{year}001.h25v07.*.h5"))
    return found[-1] if found else None


@pytest.mark.skipif(not (real_tile(2014) and real_tile(2025)), reason="the Black Marble tiles are not in pipeline/cache")
class TestTheRealTiles:
    """The real files, checked by hand on 27 December 2026. These keep the reader honest if the files change."""

    @pytest.mark.parametrize("year", [2014, 2025])
    def test_reads_the_right_way_up_and_quietly(self, year):
        with warnings.catch_warnings():
            warnings.simplefilter("error")
            light, usable = nightlights.read_tile(real_tile(year), 25, 7)

        def brightest_near(lat, lon):
            row, column = math.floor((20 - lat) / nightlights.CELL), math.floor((lon - 70) / nightlights.CELL)
            return light[row - 1:row + 2, column - 1:column + 2].max()

        assert brightest_near(12.97194, 77.59369) > 40 and brightest_near(17.385, 78.4867) > 40  # Bengaluru, Hyderabad
        assert brightest_near(15.0, 71.0) == 0 and brightest_near(11.70, 76.50) == 0  # the Arabian Sea, Bandipur forest
        assert brightest_near(17.02806, 77.59369) < 5  # Bengaluru's centre mirrored across the tile
        assert usable.mean() > 0.99


def test_no_bortle_class_appears_anywhere():
    """CITY_INTELLIGENCE.md section 4: darkness uses the atlas authors' levels, never Bortle classes. Only the docs may name them, to say so."""
    word = re.compile("bort" + "le", re.I)
    folders = [REPO / "src", REPO / "scripts", REPO / "worker", REPO / "research", PIPELINE / "cosmos_pipeline", PIPELINE / "regions"]
    found = []
    for folder in folders:
        for path in folder.rglob("*"):
            if path.is_file() and path.suffix in {".ts", ".svelte", ".js", ".mjs", ".json", ".md", ".py", ".toml", ".html", ".css"}:
                if word.search(path.read_text(errors="ignore")):
                    found.append(str(path.relative_to(REPO)))
    metadata = json.dumps(Archive(CONTENT / "darkness.pmtiles").metadata())
    assert found == [] and not word.search(metadata)


POOLED_RULES = Change(from_year=2014, to_year=2025, falloff=2.5, near_km=1, reach_km=100, rise=1.5, coverage=0.9)


class TestTheSkyGlowOf2025:
    """The 2015 atlas raised by the growth of satellite light since 2014 (skyglow.py)."""

    def pooled(self, before, after, coverage):
        return {"before": np.array(before, dtype=float), "after": np.array(after, dtype=float), "coverage": np.array(coverage, dtype=float), "rules": POOLED_RULES}

    def test_growth_is_never_below_1(self):
        logs, judged = skyglow.growth_squares(self.pooled([[1, 1]], [[3, 0.5]], [[1, 1]]))
        assert np.exp(logs)[0].tolist() == pytest.approx([3, 1])
        assert judged.all()

    def test_squares_too_patchy_to_judge_take_their_judged_neighbours(self):
        logs, judged = skyglow.growth_squares(self.pooled([[1, 1, 1]], [[2, 100, 8]], [[1, 0.5, 1]]))
        assert judged.tolist() == [[True, False, True]]
        assert math.exp(logs[0, 1]) == pytest.approx(4)  # between 2 and 8 on a log scale, never the unjudged 100

    def test_smoothing_keeps_each_square_at_its_middle_and_blends_between(self):
        logs = np.log(np.array([[1.0, 4.0]]))
        square, west, north = 0.05, 77.0, 13.0
        lats = np.array([north - 0.025])
        lons = np.array([west + 0.025, west + 0.05, west + 0.075])
        assert np.exp(skyglow.smooth(logs, west, north, square, lats, lons))[0].tolist() == pytest.approx([1, 2, 4])

    def test_hotham_kernel_is_his_rule_and_stops_at_his_reach(self):
        cell = 1 / 120
        kernel = skyglow.hotham_kernel(15.0, cell)
        ky, kx = kernel.shape[0] // 2, kernel.shape[1] // 2
        dy = cell * skyglow.HOTHAM_KM_PER_DEGREE
        far = kernel[ky + 100, kx]  # 100 cells north, about 93 km
        assert far == pytest.approx(((100 * dy) ** 2 + 1) ** (-skyglow.HOTHAM_ALPHA / 2), rel=1e-3)
        assert 0 < kernel[ky, kx] < 1 and kernel[ky, kx] == kernel.max()
        assert kernel[0, 0] == 0 and kernel[-1, -1] == 0  # the corners of the box lie past 250 km
        assert kernel[ky - 260, kx] > 0  # 241 km

    def test_hotham_rule_spreads_one_lit_cell_as_his_formula_says(self):
        cell = 1 / 120
        layout = {"rows": 240, "columns": 240, "north": 16.0, "west": 77.0, "cell": cell}
        margin = (270, 290)
        emission = np.zeros((240 + 2 * 270, 240 + 2 * 290))
        emission[270 + 120, 290 + 120] = 1000.0  # radiance times km², at the middle cell
        out = skyglow.hotham_values(layout, emission, margin)
        d = 60 * cell * skyglow.HOTHAM_KM_PER_DEGREE  # 60 cells due north
        expected = skyglow.HOTHAM_K / 1000 * 1000.0 * (d * d + 1) ** (-skyglow.HOTHAM_ALPHA / 2)
        assert out[60, 120] == pytest.approx(expected, rel=2e-3)
        assert out.argmax() == 120 * 240 + 120

    @glow_needed
    def test_the_real_second_model_lies_on_the_glows_cells_and_is_mostly_brighter(self):
        second_file = skyglow.FOLDER / skyglow.SECOND_FILE
        if not second_file.exists():
            pytest.skip("the second model is not in pipeline/cache: any darkness step makes it")
        second, glow = Atlas(second_file), Atlas(GLOW_FILE)
        assert second.transform == glow.transform
        made = json.loads((skyglow.FOLDER / "second.json").read_text())
        assert 2 < made["ratioToGlow"]["median"] < 5 and made["ratioToGlow"]["below1"] < 0.2
        assert second.at(12.97194, 77.59369) > glow.at(12.97194, 77.59369)  # the middle of Bengaluru
        second.close()
        glow.close()

    @glow_needed
    @atlas_needed
    def test_the_real_glow_is_the_atlas_times_its_growth_and_never_darker(self):
        atlas, glow = Atlas(ATLAS_FILE), Atlas(GLOW_FILE)
        with rasterio.open(skyglow.FOLDER / skyglow.GROWTH_FILE) as growth_file:
            growth = growth_file.read(1)
            transform = growth_file.transform
        assert growth.min() >= 1
        for lat, lon in [(12.97194, 77.59369), (12.57661, 78.82218), (17.385, 78.4867), (19.633, 80.371)]:
            row, column = math.floor((lat - transform.f) / transform.e), math.floor((lon - transform.c) / transform.a)
            assert glow.at(lat, lon) == pytest.approx(atlas.at(lat, lon) * float(growth[row, column]), rel=1e-5)
            assert glow.at(lat, lon) >= atlas.at(lat, lon)
        atlas.close()
        glow.close()
