"""The darkest areas (Phase 11) and the darkness grid, on small invented grids and trips."""

import numpy as np
import pytest
from rasterio.windows import Window

from cosmos_pipeline import areas, darkness
from cosmos_pipeline.settings import Mode
from cosmos_pipeline.travel import encode


class TestDarknessGrid:
    def test_brightness_keeps_four_significant_figures(self):
        values = np.array([[0.0123456, 1.0, 17.89], [250.0, 0.0001, -1.0]], dtype=np.float32)
        codes = darkness.encode_brightness(values)
        assert codes[1, 2] == 0, "no value stays no value"
        for value, code in zip(values.ravel()[:5], codes.ravel()[:5]):
            assert abs(darkness.decode_brightness(int(code)) / float(value) - 1) < 0.0003

    def test_brightness_beyond_the_range_is_kept_at_its_ends(self):
        codes = darkness.encode_brightness(np.array([[0.0, 5000.0]], dtype=np.float32))
        assert codes.tolist() == [[1, darkness.CODES]]

    def test_the_change_for_each_square_comes_back_as_it_went_in(self, tmp_path):
        class File:
            def read(self, band, window: Window):
                assert band == 1 and (window.width, window.height) == (12, 6)
                return np.full((6, 12), 0.05, dtype=np.float32)

        class Atlas:
            file = File()

        layout = {"row": 10, "column": 20, "rows": 6, "columns": 12, "north": 17.6, "west": 78.1, "cell": darkness.ATLAS_CELL}
        change = {"grid 0 0": {"ratio": 1.63, "coverage": 0.987, "verdict": "may-have-brightened"},
                  "grid 0 1": {"ratio": None, "coverage": 0.2, "verdict": "unclear"}}
        path = tmp_path / "grid.bin"
        grid = darkness.write_grid(Atlas(), layout, change, path)
        assert grid["change"]["columns"] == 2 and grid["change"]["side"] == darkness.SIDE
        assert path.stat().st_size == 6 * 12 * 2 + 2 * 5
        found = darkness.read_change(path, grid)
        assert found[(0, 0)] == change["grid 0 0"] and found[(0, 1)] == change["grid 0 1"]

    def test_the_second_model_follows_as_one_byte_a_cell_a_ratio_to_the_sky_glow(self, tmp_path):
        class File:
            def __init__(self, value):
                self.value = value

            def read(self, band, window: Window):
                return np.full((6, 12), self.value, dtype=np.float32)

        class Atlas:
            def __init__(self, value):
                self.file = File(value)

        layout = {"row": 10, "column": 20, "rows": 6, "columns": 12, "north": 17.6, "west": 78.1, "cell": darkness.ATLAS_CELL}
        path = tmp_path / "grid.bin"
        grid = darkness.write_grid(Atlas(0.05), layout, {}, path, Atlas(0.2))
        assert path.stat().st_size == 6 * 12 * 3 + 2 * 5 and grid["second"]["codes"] == darkness.RATIO_CODES
        assert darkness.read_change(path, grid)[(0, 0)] is None
        code = path.read_bytes()[6 * 12 * 2 + 2 * 5]
        assert darkness.decode_ratio(code) == pytest.approx(4, rel=0.02)

    def test_squares_are_six_atlas_cells_a_side_from_the_grid_corner(self):
        layout = {"row": 0, "column": 0, "rows": 12, "columns": 6, "north": 17.6, "west": 78.1, "cell": darkness.ATLAS_CELL}
        assert list(darkness.change_squares(layout)) == ["grid 0 0", "grid 1 0"]
        lat, lon = darkness.change_squares(layout)["grid 1 0"]
        assert lat == pytest.approx(17.6 - 1.5 * 6 * darkness.ATLAS_CELL) and lon == pytest.approx(78.1 + 3 * darkness.ATLAS_CELL)


class TestSquares:
    LAYOUT = {"north": 17.6, "west": 78.1, "cell": 0.05 / 6}

    def test_each_square_has_the_median_of_its_cells(self):
        values = np.zeros((6, 12), dtype=np.float32)
        values[:, :6] = np.arange(36, dtype=np.float32).reshape(6, 6)
        values[:, 6:] = 0.5
        found = areas.squares(values, self.LAYOUT)
        assert [s["brightness"] for s in found] == [17.5, 0.5]
        assert found[0]["id"] == "area-1755-7810" and found[1]["box"]["west"] == pytest.approx(78.15)

    def test_with_a_second_model_a_square_is_chosen_by_the_middle_of_the_two(self):
        values = np.full((6, 12), 0.1, dtype=np.float32)
        second = np.full((6, 12), 0.4, dtype=np.float32)
        second[:, 6:] = 0.1
        found = areas.squares(values, self.LAYOUT, second)
        assert [s["second"] for s in found] == pytest.approx([0.4, 0.1])
        assert [s["middle"] for s in found] == pytest.approx([0.2, 0.1])

    def test_a_square_with_a_cell_without_a_value_is_left_out(self):
        values = np.full((6, 12), 0.2, dtype=np.float32)
        values[2, 8] = -1
        assert [s["column"] for s in areas.squares(values, self.LAYOUT)] == [0]

    def test_reachable_areas_read_back_as_the_travel_step_wrote_them(self):
        ring = [(78.0, 17.0), (78.2, 17.0), (78.2, 17.2), (78.0, 17.2), (78.0, 17.0)]
        hole = [(78.05, 17.05), (78.1, 17.05), (78.1, 17.1), (78.05, 17.1), (78.05, 17.05)]
        shape = areas.area_shape([[encode(ring), encode(hole)]])
        assert shape.area == pytest.approx(0.04 - 0.0025)
        assert areas.decode(encode(ring)) == [(lat, lon) for lon, lat in ring]


class FakeClient:
    """Answers /route with a trip of the given minutes, ending where `ends` says for each destination."""

    def __init__(self, minutes: dict, ends: dict):
        self.minutes, self.ends = minutes, ends

    def post(self, action: str, body: dict) -> dict:
        assert action == "route"
        start = (body["locations"][0]["lat"], body["locations"][0]["lon"])
        end = (body["locations"][1]["lat"], body["locations"][1]["lon"])
        last = self.ends.get(end, end)
        minutes = self.minutes.get((start, end), self.minutes.get(end))
        shape = encode([(body["locations"][0]["lon"], body["locations"][0]["lat"]), (last[1], last[0])], precision=6)
        return {"trip": {"summary": {"time": minutes * 60}, "legs": [{"shape": shape}]}}


class NoFence:
    def __init__(self, restricted=()):
        self.restricted = set(restricted)

    def flags(self, lat, lon):
        return [{"inside": True, "restricts": True, "edgeKm": 0.0}] if (round(lat, 3), round(lon, 3)) in self.restricted else []


class Settings:
    """Just what choose reads from a region."""

    modes = {"car": Mode("auto", 120)}
    minutes = (15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165, 180)

    class screen:
        near_km = 1.0


def square(id_: str, lat: float, lon: float, brightness: float) -> dict:
    return {"id": id_, "at": (lat, lon), "brightness": brightness}


class TestChoosing:
    ORIGIN = {"id": "home", "at": {"lat": 17.0, "lon": 78.0}}

    OTHER = {"id": "other", "at": {"lat": 17.2, "lon": 78.2}}

    def choose(self, usable: list[dict], minutes: dict, ends: dict | None = None, restricted=(), origin: str = "home"):
        from shapely.geometry import box

        everywhere = box(77, 16, 80, 19)
        reach = {o: {"car": [everywhere] * len(Settings.minutes)} for o in ("home", "other")}
        found = areas.choose(Settings, [self.ORIGIN, self.OTHER], reach, usable, FakeClient(minutes, ends or {}), NoFence(restricted))
        return found[origin]["car"]

    def test_the_darkest_square_within_each_limit(self):
        usable = [square("near", 17.1, 78.1, 0.5), square("far", 17.5, 78.5, 0.05), square("farthest", 18.0, 79.0, 0.01)]
        minutes = {(17.1, 78.1): 30, (17.5, 78.5): 80, (18.0, 79.0): 200}
        chosen = self.choose(usable, minutes)
        assert {limit: found[0] for limit, found in chosen.items()} == {45: "near", 90: "far", 180: "far"}

    def test_a_square_whose_road_ends_far_from_its_middle_is_passed_over(self):
        usable = [square("roadless", 17.5, 78.5, 0.01), square("open", 17.4, 78.4, 0.05)]
        minutes = {(17.5, 78.5): 60, (17.4, 78.4): 60}
        chosen = self.choose(usable, minutes, ends={(17.5, 78.5): (17.45, 78.45)})  # about 7.5 km away
        assert chosen[90][0] == "open"

    def test_a_square_whose_road_is_in_restricted_land_is_passed_over(self):
        usable = [square("reserve", 17.5, 78.5, 0.01), square("open", 17.4, 78.4, 0.05)]
        minutes = {(17.5, 78.5): 60, (17.4, 78.4): 60}
        assert self.choose(usable, minutes, restricted={(17.5, 78.5)})[90][0] == "open"

    def test_a_trip_of_three_hours_or_more_never_counts(self):
        usable = [square("edge", 17.5, 78.5, 0.01), square("inside", 17.4, 78.4, 0.05)]
        minutes = {(17.5, 78.5): 180, (17.4, 78.4): 170}
        assert self.choose(usable, minutes)[180][0] == "inside"

    def test_a_square_other_choices_use_wins_when_nearly_as_dark(self):
        # From home, "best" is 5% darker than "shared" within 180 minutes. From the other starting point "best" is
        # too far, so "shared" is the darkest there for 90 and 180 minutes. Home's 180 moves to "shared".
        usable = [square("best", 17.6, 78.6, 0.0950), square("shared", 17.5, 78.5, 0.1), square("near", 17.1, 78.1, 0.5)]
        minutes = {(17.6, 78.6): 150, (17.5, 78.5): 80, (17.1, 78.1): 30, ((17.2, 78.2), (17.6, 78.6)): 200}
        assert {limit: found[0] for limit, found in self.choose(usable, minutes, origin="other").items()} == {45: "near", 90: "shared", 180: "shared"}
        assert self.choose(usable, minutes)[180][0] == "shared"

    def test_a_much_darker_square_is_never_given_up_for_sharing(self):
        usable = [square("best", 17.6, 78.6, 0.05), square("shared", 17.5, 78.5, 0.1), square("near", 17.1, 78.1, 0.5)]
        minutes = {(17.6, 78.6): 150, (17.5, 78.5): 80, (17.1, 78.1): 30, ((17.2, 78.2), (17.6, 78.6)): 200}
        assert self.choose(usable, minutes)[180][0] == "best"
