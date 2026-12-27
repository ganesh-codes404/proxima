"""The horizon on made-up land with known answers: flat ground, a cone-shaped hill, a hilltop, a distant peak and a
pillar close by. docs/CITY_INTELLIGENCE.md section 5."""

import math

import numpy as np
import pytest

from cosmos_pipeline.horizon import DIRECTIONS, EARTH_RADIUS, Grid, effective_radius, profile, reach, sweep, tenths
from cosmos_pipeline.settings import Horizon

FINE, COARSE = 3 / 3600, 27 / 3600  # made-up land is coarser than the real 1 arc-second tiles, to keep tests quick
SETTING = Horizon(eye_m=1.6, near_m=90, fine_km=50, refraction=0.13, highest_m=0)
RADIUS = effective_radius(SETTING)


def metres(a: tuple, b: tuple) -> float:
    """Great-circle distance, the same formula as horizon.sweep."""
    (lat1, lon1), (lat2, lon2) = (map(math.radians, p) for p in (a, b))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 2 * EARTH_RADIUS * math.asin(math.sqrt(h))


def node(lat: float, lon: float, step: float) -> tuple[float, float]:
    """The grid point nearest to (lat, lon), computed as the grids compute theirs, so heights land exactly on it."""
    return round(lat / step) * step, round(lon / step) * step


def dip(height: float) -> float:
    """How far below level the horizon of perfectly flat ground lies, seen from this height: -sqrt(2h / R)."""
    return -math.degrees(math.sqrt(2 * height / RADIUS))


def toward(peak: float, distance: float, eye: float = SETTING.eye_m) -> float:
    return math.degrees(math.atan2(peak - eye - distance ** 2 / (2 * RADIUS), distance))


class MadeUp:
    """Land from a formula, on grids of any size. Grid points sit at whole multiples of the step."""

    def __init__(self, height):
        self.height = height

    def grid(self, at: tuple[float, float], km: float, step: float) -> Grid:
        lat, lon = at
        dlat = km / 111.2 + 2 * step
        dlon = km / (111.2 * math.cos(math.radians(abs(lat) + dlat))) + 2 * step
        top, bottom = math.ceil((lat + dlat) / step), math.floor((lat - dlat) / step)
        left, right = math.floor((lon - dlon) / step), math.ceil((lon + dlon) / step)
        lats = (top - np.arange(top - bottom + 1)) * step
        lons = (left + np.arange(right - left + 1)) * step
        z = np.broadcast_to(self.height(lats[:, None], lons[None, :]), (len(lats), len(lons))).astype(np.float64)
        return Grid(z=z, north=top * step, west=left * step, step=step)

    def fine(self, at, km):
        return self.grid(at, km, FINE)

    def coarse(self, at, km):
        return self.grid(at, km, COARSE)


def flat(lats, lons):
    return np.zeros(np.broadcast(lats, lons).shape)


def cone(apex: tuple[float, float], peak: float, base_m: float):
    def height(lats, lons):
        lat0, lon0 = map(math.radians, apex)
        lat, lon = np.radians(lats), np.radians(lons)
        h = np.sin((lat - lat0) / 2) ** 2 + math.cos(lat0) * np.cos(lat) * np.sin((lon - lon0) / 2) ** 2
        r = 2 * EARTH_RADIUS * np.arcsin(np.sqrt(h))
        return peak * np.maximum(0.0, 1 - r / base_m)
    return height


def setting(**change) -> Horizon:
    return Horizon(**{**SETTING.__dict__, **change})


AT = node(12.5, 77.5, COARSE)  # a grid point on both grids


class TestFlatGround:
    def test_the_horizon_lies_just_below_level_all_round(self):
        found = profile(AT, MadeUp(flat), SETTING)
        assert found.ground == 0
        assert np.allclose(found.degrees, dip(1.6), atol=0.001)
        assert -0.04 < found.degrees.max() < 0  # 0.038 degrees below level
        assert {tenths(x) for x in found.degrees} == {0.0}

    def test_flat_land_needs_no_reading_beyond_the_fine_distance(self):
        assert profile(AT, MadeUp(flat), SETTING).looked_km == SETTING.fine_km


class TestConeShapedHill:
    """A cone 500 m high with a 2 km base radius, 5 km due north, on flat ground."""

    APEX = node(AT[0] + 5000 / 111_200, AT[1], FINE)
    LAND = MadeUp(cone(APEX, 500, 2000))

    def found(self):
        return profile(AT, self.LAND, setting(highest_m=500))

    def test_its_peak_sets_the_horizon_towards_it(self):
        assert self.found().degrees[0] == pytest.approx(toward(500, metres(AT, self.APEX)), abs=1e-6)  # 5.67 degrees

    def test_its_slopes_fall_away_to_either_side(self):
        degrees = self.found().degrees
        assert degrees[0] > degrees[5] > degrees[10] > degrees[15] > degrees[20] > dip(1.6) + 0.01

    def test_beyond_its_edges_the_ground_is_flat_again(self):
        # Its base spans asin(2 / 5), 23.6 degrees, either side of north.
        degrees = self.found().degrees
        away = [d for d in range(DIRECTIONS) if 26 <= d <= 334]
        assert np.allclose(degrees[away], dip(1.6), atol=0.001)

    def test_it_names_the_land_that_sets_the_highest_point(self):
        found = self.found()
        assert found.top == 0 and found.top_km * 1000 == pytest.approx(metres(AT, self.APEX))

    def test_both_sides_mirror_each_other(self):
        degrees = self.found().degrees
        assert np.allclose(degrees[1:180], degrees[359:180:-1], atol=1e-6)


class TestHilltop:
    """Standing on top of the same cone: the plain all round falls away below level, by the dip from 501.6 m."""

    LAND = MadeUp(cone(AT, 500, 2000))

    def test_the_horizon_dips_below_level_in_every_direction(self):
        found = profile(AT, self.LAND, setting(highest_m=500))
        assert found.ground == pytest.approx(500)
        assert np.allclose(found.degrees, dip(501.6), atol=0.002)  # -0.67 degrees

    def test_finding_it_means_looking_beyond_the_fine_distance(self):
        # The lowest point of that dip lies about 86 km away. Stopping at 50 km would give -0.77 degrees.
        found = profile(AT, self.LAND, setting(highest_m=500))
        assert found.looked_km > 86
        near_only = MadeUp(cone(AT, 500, 2000))
        near_only.coarse = lambda at, km: Grid(np.full((3, 3), np.nan), AT[0] + COARSE, AT[1] - COARSE, COARSE)
        assert profile(AT, near_only, setting(highest_m=500)).degrees.max() < dip(501.6) - 0.05


class TestDistantPeak:
    """A peak 2,000 m high, 80 km due east, beyond the fine distance."""

    PEAK = node(AT[0], AT[1] + 80_000 / (111_200 * math.cos(math.radians(AT[0]))), COARSE)
    LAND = MadeUp(cone(PEAK, 2000, 5000))

    def test_it_is_seen_from_the_plain(self):
        found = profile(AT, self.LAND, setting(highest_m=2000))
        assert found.degrees[90] == pytest.approx(toward(2000, metres(AT, self.PEAK)), abs=1e-6)  # 1.1 degrees
        assert found.degrees[90] > 1
        assert np.allclose(found.degrees[180:360], dip(1.6), atol=0.001)
        assert found.top == 90 and found.top_km * 1000 == pytest.approx(metres(AT, self.PEAK))  # found on the coarse grid


class TestNearGround:
    """A single 100 m pillar two cells due east. It covers many directions, because it is so close."""

    PILLAR = node(AT[0], AT[1] + 2 * FINE, FINE)

    def land(self):
        lat0, lon0 = self.PILLAR
        return MadeUp(lambda lats, lons: np.where((abs(lats - lat0) < FINE / 2) & (abs(lons - lon0) < FINE / 2), 100.0, 0.0))

    def test_a_close_obstacle_fills_every_direction_it_covers(self):
        degrees = profile(AT, self.land(), setting(highest_m=100)).degrees
        expected = toward(100, metres(AT, self.PILLAR))  # about 28 degrees
        # Seen side-on from the west, the cell is one side (93 m) across at 186 m: atan(46 / 186), 14 degrees either side.
        half = math.degrees(math.atan(0.5 * math.radians(FINE) * EARTH_RADIUS / metres(AT, self.PILLAR)))
        covered = [d for d in range(DIRECTIONS) if abs(d - 90) <= half - 0.5]
        assert len(covered) == 27 and np.allclose(degrees[covered], expected, atol=1e-9)
        clear = [d for d in range(DIRECTIONS) if abs(d - 90) > half + 0.5]
        assert np.allclose(degrees[clear], dip(1.6), atol=0.001)

    def test_ground_closer_than_near_m_is_left_out(self):
        distance = metres(AT, self.PILLAR)
        kept = profile(AT, self.land(), setting(highest_m=100, near_m=distance - 1)).degrees
        left = profile(AT, self.land(), setting(highest_m=100, near_m=distance + 1)).degrees
        assert kept.max() > 20 and left.max() < 0


class TestReach:
    def test_land_as_high_as_the_highest_reaches_the_horizon_exactly_at_that_distance(self):
        for angle in (-1.0, -0.3, 0.0, 0.5, 2.0, 8.0):
            far = reach(np.array([angle]), 700.0, 2695.0, RADIUS)[0]
            assert 700 + far * math.tan(math.radians(angle)) + far ** 2 / (2 * RADIUS) == pytest.approx(2695, abs=1e-6)

    def test_nothing_needs_reading_when_no_land_could_rise_that_high(self):
        # From 3,000 m with the horizon at level, land below 3,000 m always lies under it.
        assert reach(np.array([0.0]), 3000.0, 2695.0, RADIUS)[0] == 0


class TestGrid:
    def test_heights_between_points_are_interpolated(self):
        lats, lons = (12.0 - np.arange(4) * FINE)[:, None], (77.0 + np.arange(4) * FINE)[None, :]
        grid = Grid(z=1000 + 3e4 * (lats - 12) + 2e4 * (lons - 77), north=12.0, west=77.0, step=FINE)
        lat, lon = 12.0 - 1.3 * FINE, 77.0 + 2.6 * FINE
        assert grid.height(lat, lon) == pytest.approx(1000 + 3e4 * (lat - 12) + 2e4 * (lon - 77))

    def test_no_height_where_nothing_was_loaded(self):
        with pytest.raises(ValueError):
            Grid(z=np.full((2, 2), np.nan), north=12.0, west=77.0, step=FINE).height(12.0 - FINE / 2, 77.0 + FINE / 2)

    def test_tenths_never_gives_a_negative_zero(self):
        assert str(tenths(-0.04)) == "0.0" and tenths(-0.06) == -0.1 and tenths(5.67) == 5.7


def test_sweep_leaves_directions_without_land_untouched():
    best = np.full(DIRECTIONS, -90.0)
    sweep(best, Grid(np.full((2, 2), np.nan), 12.0, 77.0, FINE), (12.0, 77.0), 1.6, RADIUS)
    assert (best == -90).all()
