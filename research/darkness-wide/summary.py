"""The summary kept in the repo: no positions, only the differences by group and level. Usage: summary.py <places json> <out json>"""
import json
import sys

import numpy as np

rows = [r for r in json.load(open(sys.argv[1])) if r["residual_ext"] is not None and r["band"] <= 4]
clean = [r for r in rows if r["g"] not in ("India", "South Asia") and r["aod"] < 0.2]
pen = {b: round(float(np.median([r["residual_ext"] for r in clean if r["band"] == b])), 2) for b in [1, 2, 3, 4]}
out = {"about": "Made by research/darkness-wide (see its README). Observed minus expected faintest star, in magnitudes, each place (0.01 degree) counted once. "
                "Globe at Night, CC BY 4.0; aerosol optical depth from VIIRS Deep Blue AERDB_M3_VIIRS_SNPP (NASA). No positions kept. Never read by the app.",
       "townPenaltyFromCleanAir": pen, "cleanAirPlaces": len(clean), "groups": {}}
for g in ["India", "South Asia", "East Asia", "Europe", "US+Canada", "Latin America", "Other"]:
    sel = [r for r in rows if r["g"] == g]
    out["groups"][g] = {"places": len(sel), "medianAod": round(float(np.median([r["aod"] for r in sel])), 2), "byLevel": {
        str(b): {"places": len(s), "today": round(float(np.median([r["residual"] for r in s])), 2), "withHaze": round(float(np.median([r["residual_ext"] for r in s])), 2)}
        for b in [1, 2, 3, 4] if (s := [r for r in sel if r["band"] == b])}}
india = [r for r in rows if r["g"] == "India"]


def stats(v):
    v = np.array(v)
    return {"middle": round(float(np.median(v)), 2), "typicalMiss": round(float(np.median(np.abs(v))), 2), "withinOneMagnitude": round(float(np.mean(np.abs(v) <= 1)), 2)}


out["indiaOutOfSample"] = {"places": len(india), "today": stats([r["residual"] for r in india]), "withHaze": stats([r["residual_ext"] for r in india]),
                           "withHazeAndTownPenalty": stats([r["residual_ext"] - pen[r["band"]] for r in india])}
json.dump(out, open(sys.argv[2], "w"), indent="\t")
print(json.dumps(out["indiaOutOfSample"]), pen)
