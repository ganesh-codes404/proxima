"""The people and haze sky glow (cosmos_pipeline/peopleglow.py): the published PSFs, the people grid, haze, and the
cached map when it has been made."""

import math

import numpy as np
import pytest
import rasterio
from rasterio.transform import from_origin

from cosmos_pipeline import nightlights, peopleglow, skyglow


def test_the_psf_is_simoneaus_published_fit_inside_72_km():
    a, b, c, d, e, f = 0.0, 0.0, 0.0, 0.0, 0.0, 0.0
    for aod, (a, b, c, d, e, f) in peopleglow.PSF_550.items():
        for r in (0.5, 5.0, 50.0):
            u = math.log10(r)
            assert peopleglow.psf(r, aod) == pytest.approx(10 ** (a + b * u + c * u**2 + d * u**3 + e * u**4 + f * u**5), rel=1e-9)


def test_the_psf_never_rises_and_falls_at_least_as_fast_as_distance_squared_beyond_the_fit():
    for aod in peopleglow.AODS:
        r = np.array([0.15, 1, 10, 50, 72, 100, 200, 250])
        values = peopleglow.psf(r, aod)
        assert np.all(np.diff(values) < 0)
        assert values[-1] / values[-3] <= (250 / 100) ** -2 * 1.0001
    assert peopleglow.psf(0.01, 0.1) == peopleglow.psf(peopleglow.NEAREST_KM, 0.1)


def test_haze_brightens_the_glow_near_a_town_and_dims_it_far_away():
    near, far = 1.0, 50.0
    assert peopleglow.psf(near, 0.4) > peopleglow.psf(near, 0.1)
    assert peopleglow.psf(far, 0.4) < peopleglow.psf(far, 0.1)


def test_the_kernel_stops_at_the_reach():
    k = peopleglow.kernel(15.0, 1 / 120, 0.1)
    ky, kx = k.shape[0] // 2, k.shape[1] // 2
    assert k[ky, kx] == k.max() and k[0, 0] == 0 and k[-1, -1] == 0
    assert k[ky - 260, kx] > 0  # about 241 km north


def test_between_gives_the_five_hazes_exactly_and_logarithmic_lines_between():
    parts = {aod: np.full((1, 1), 10.0 * (i + 1)) for i, aod in enumerate(peopleglow.AODS)}
    for i, aod in enumerate(peopleglow.AODS):
        assert peopleglow.between(parts, np.full((1, 1), aod))[0, 0] == pytest.approx(10.0 * (i + 1))
    middle = math.sqrt(0.1 * 0.2)  # halfway between 0.1 and 0.2 on a log scale
    assert peopleglow.between(parts, np.full((1, 1), middle))[0, 0] == pytest.approx(math.sqrt(20 * 30))
    assert peopleglow.between(parts, np.full((1, 1), 2.0))[0, 0] == pytest.approx(50.0)  # held at the end


def test_people_are_split_into_quarters_and_every_person_is_counted(tmp_path):
    n, fine = nightlights.CELLS, nightlights.CELL
    north0, west0 = nightlights.tile_bounds(25, 6)["north"], nightlights.tile_bounds(25, 6)["west"]
    values = np.zeros((10, 10), dtype=np.float32)
    values[3, 4] = 1000
    values[5, 5] = -99999  # no data
    path = tmp_path / "people.tif"
    transform = from_origin(west0 + 100 * fine, north0 - 200 * fine, 2 * fine, 2 * fine)
    with rasterio.open(path, "w", driver="GTiff", width=10, height=10, count=1, dtype="float32", crs="EPSG:4326",
                       transform=transform, nodata=-99999) as out:
        out.write(values, 1)
    spread = peopleglow.people_fine(path)
    assert spread.shape == (3 * n, 2 * n)
    assert spread.sum() == pytest.approx(1000)
    assert spread[200 + 6:200 + 8, 100 + 8:100 + 10].tolist() == [[250, 250], [250, 250]]


def test_haze_fills_gaps_from_neighbours_and_reads_between_cell_middles():
    file = {"grid": {"south": 10, "west": 75, "step": 1, "rows": 2, "columns": 2},
            "months": {str(m): [0.2, 0.4, None, 0.4] for m in range(1, 13)}}
    layout = {"north": 12.0, "west": 75.0, "cell": 0.5, "rows": 4, "columns": 4}
    grid = peopleglow.haze_grid(layout, 6, file)
    assert not np.isnan(grid).any()
    assert grid[0, 0] == pytest.approx(0.4 * 0.75 + 0.4 * 0.25, rel=0.2)  # the gap took its neighbours' mean, 0.333
    assert grid[3, 0] == pytest.approx(0.2)  # the south-west cell's middle
    assert grid[3, 3] == pytest.approx(0.4)


made = pytest.mark.skipif(not (peopleglow.FOLDER / peopleglow.FILE).exists(), reason="the people glow is not in pipeline/cache: uv run python -m cosmos_pipeline.peopleglow")


@made
def test_the_made_map_lies_on_the_glows_cells_with_a_band_for_the_year_and_each_month():
    glow_file = skyglow.FOLDER / skyglow.GLOW_FILE
    with rasterio.open(peopleglow.FOLDER / peopleglow.FILE) as people, rasterio.open(glow_file) as glow:
        assert people.count == 13 and people.transform == glow.transform and people.shape == glow.shape
        year, june, glow_values = people.read(1), people.read(7), glow.read(1)
    land = glow_values >= 0
    assert (year[land] >= 0).all() and (year[~land] == glow_values[~land]).all()
    assert 0.5 < float(np.median(year[land] / np.maximum(glow_values[land], 1e-6))) < 2
    assert not np.array_equal(year, june)  # the month's haze changes the glow
