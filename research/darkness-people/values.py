"""Every model's value at each Globe at Night sighting in the six states, for fit.mjs. Research only.

Input: the darkness-wide observations with Sun and Moon (research/darkness-wide: gan_wide.py, then sky.mjs).
Output: the sightings inside the sky glow's box, each with the 2015 atlas, the 2025 sky glow, Hotham's rule on 2025
light, and the two parts of the people model (satellite light and people, each spread at that month's typical haze,
unscaled). Keeps positions, so it stays outside the repo.
"""
import json
import math
import sys
from datetime import datetime
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "pipeline"))  # the repo's own pipeline, run with -I
from cosmos_pipeline import darkness, peopleglow, skyglow
from cosmos_pipeline.provenance import Ledger
from cosmos_pipeline.settings import CACHE

INPUT, OUTPUT = Path(sys.argv[1]), Path(sys.argv[2])
box = skyglow.BOX
ledger = Ledger(OUTPUT.with_suffix(".ledger.json"))  # never saved: research only
data = json.loads(INPUT.read_text())
inside = [o for o in data["observations"] if box["south"] <= o["lat"] <= box["north"] and box["west"] <= o["lon"] <= box["east"]]
print(len(inside), "sightings in the box", flush=True)

layout, parts = peopleglow.parts(ledger)
haze_file = json.loads(peopleglow.HAZE_FILE.read_text())
monthly = {m: peopleglow.haze_grid(layout, m, haze_file) for m in range(1, 13)}
atlas = darkness.Atlas(darkness.fetch_atlas(ledger))
glow = skyglow.open_glow(ledger)
second = skyglow.open_second(ledger)


def cell(lat, lon):
    return math.floor((layout["north"] - lat) / layout["cell"]), math.floor((lon - layout["west"]) / layout["cell"])


out = []
for o in inside:
    r, c = cell(o["lat"], o["lon"])
    if not (0 <= r < layout["rows"] and 0 <= c < layout["columns"]):
        continue
    month = datetime.fromisoformat(o["ut"].replace("Z", "+00:00")).month
    aod = monthly[month][r:r + 1, c:c + 1]
    try:
        values = {"atlas2015": atlas.at(o["lat"], o["lon"]), "glow2025": glow.at(o["lat"], o["lon"]), "hotham2025": second.at(o["lat"], o["lon"])}
    except ValueError:
        continue
    light = float(peopleglow.between({a: parts["light"][a][r:r + 1, c:c + 1] for a in peopleglow.AODS}, aod)[0, 0])
    people = float(peopleglow.between({a: parts["people"][a][r:r + 1, c:c + 1] for a in peopleglow.AODS}, aod)[0, 0])
    out.append({**{k: o[k] for k in ("lat", "lon", "ut", "chart", "meter", "sun", "moon")}, "year": int(o["ut"][:4]), **values,
                "light": light, "people": people, "aod": round(float(aod[0, 0]), 3)})
OUTPUT.write_text(json.dumps(out))
print(len(out), "sightings with values", flush=True)
