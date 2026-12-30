"""The six states' data: place filing, coarse heights, packed horizons, and the promises the files make."""

import base64
import json
import math

import numpy as np
import pytest

from cosmos_pipeline.elevation import POOL, SIDE, STEP_M, pooled
from cosmos_pipeline.gazetteer import COMMON, bucket, buckets_of, elevation, fold, is_hidden_place, kind_of, names_of
from cosmos_pipeline.settings import REPO
from cosmos_pipeline.spots import pack

STATES = REPO / "src" / "content" / "states"


def test_fold_keeps_latin_letters_and_digits_only():
    assert fold("Kalawara Bétta-2") == "kalawarabetta2"
    assert fold("ಕಳವಾರ") == ""


def test_spellings_of_one_name_share_a_file():
    assert bucket("Skandagiri") == bucket("Scandagiri") == bucket("Skandhagiri") == "sk"
    assert bucket("Bengaluru") == bucket("Bangalore")
    assert bucket("Wayanad") == bucket("Vayanad")
    assert bucket("ಸ್ಕಂದಗಿರಿ") == "u0cb8"


def test_a_place_is_filed_under_each_word_worth_searching_by():
    assert buckets_of(["Kalawara Betta", "Skandagiri"]) == {"kl", "sk"}  # "betta" is too common to search by
    assert buckets_of(["Lake"]) == {"lk"}  # a name of common words only is filed under its first
    assert "hill" in COMMON and "kulam" in COMMON


def test_names_kinds_and_heights_from_tags():
    tags = {"name": "Kalawara Betta", "alt_name": "Skandagiri;Kalavara", "name:kn": "ಕಳವಾರ ಬೆಟ್ಟ", "natural": "peak", "ele": "1450 m"}
    assert names_of(tags) == ["Kalawara Betta", "Skandagiri", "Kalavara", "ಕಳವಾರ ಬೆಟ್ಟ"]
    assert kind_of(tags) == "peak"
    assert kind_of({"place": "village"}) == "village"
    assert kind_of({"amenity": "cafe"}) is None
    assert elevation(tags) == 1450
    assert elevation({"ele": "0"}) is None  # a height of 0 on a hill is a mapping slip, not a height
    assert elevation({"ele": "high"}) is None


def test_coarse_heights_keep_the_highest_point_and_round_up():
    z = np.zeros((SIDE * POOL, SIDE * POOL), dtype=np.float32)
    z[7, 8] = 1450.0  # one cell of the first block
    z[-1, -1] = -5.0  # below sea level
    out = pooled(z)
    assert out.shape == (SIDE, SIDE)
    assert out[0, 0] == math.ceil(1450 / STEP_M)  # never lower than the land
    assert out[-1, -1] == 0
    assert int(pooled(np.full((SIDE * POOL, SIDE * POOL), 2695.0, dtype=np.float32)).max()) * STEP_M >= 2695


def test_horizons_pack_to_quarter_degrees_in_signed_bytes():
    degrees = [0.0] * 360
    degrees[90], degrees[270], degrees[10] = 5.1, -0.8, 40.0
    raw = np.frombuffer(base64.b64decode(pack(degrees)), dtype=np.int8)
    assert raw.size == 360
    assert raw[90] / 4 == 5.0 and raw[270] / 4 == -0.75
    assert raw[10] == 127  # clipped: no horizon in the six states stands near 32 degrees


@pytest.mark.skipif(not (STATES / "spots.json").exists(), reason="the spots step has not run")
def test_every_best_spot_says_it_is_unchecked_and_names_its_way_in():
    data = json.loads((STATES / "spots.json").read_text())
    assert data["notChecked"].startswith("Nobody has checked any of these places.")
    for spot in data["spots"]:
        assert spot["roadKm"] <= 4.0
        assert spot["kind"] in ("peak", "hill", "viewpoint", "fort", "camp site")
        assert spot["heightM"] is None or spot["heightM"] > 0


@pytest.mark.skipif(not (STATES / "terrain" / "index.json").exists(), reason="the terrain step has not run")
def test_terrain_files_are_the_size_the_index_says_and_carry_copernicus_terms():
    index = json.loads((STATES / "terrain" / "index.json").read_text())
    assert index["notice"].startswith("produced using Copernicus WorldDEM-30")
    assert "do not incur any liability" in index["disclaimer"]
    for key in index["tiles"][:10]:
        assert (STATES / "terrain" / f"{key}.bin").stat().st_size == index["cells"] ** 2


def test_a_map_place_is_hidden_only_when_it_is_the_hidden_place_itself():
    """Decision D7, narrowed: the same name elsewhere stays; the place itself, by record or position, goes."""
    hidden = [{"id": "invented-lead", "name": "Invented Lead Camp", "at": {"lat": 13.0, "lon": 77.0}, "osm": "node/1"}]
    assert is_hidden_place(["Invented Lead Camp"], 13.0027, 77.0, None, hidden, 0.5)
    assert not is_hidden_place(["Invented Lead Camp"], 13.018, 77.0, None, hidden, 0.5)
    assert is_hidden_place(["Invented Lead Camp"], 14.0, 78.0, "node/1", hidden, 0.5)
    assert not is_hidden_place(["Another Hill"], 13.0, 77.0, "node/1", hidden, 0.5)
    assert is_hidden_place(["invented-lead park"], 13.0, 77.0, None, hidden, 0.5)
    nowhere = [{**hidden[0], "at": None}]
    assert is_hidden_place(["Invented Lead Camp"], 20.0, 80.0, None, nowhere, 0.5)
