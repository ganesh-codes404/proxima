"""Observed minus expected, worldwide, by country group and atlas level, each place (0.01 degree) counted once."""
import json, sys, math
from collections import defaultdict
import numpy as np

NAT, NATMAG, F, BRIGHTEST_MAG = 0.174, 22.0, 2.0, 18.9
BRIGHTEST = NAT * 10 ** (0.4 * (NATMAG - BRIGHTEST_MAG))
BAND_ENDS = [float(x) for x in sys.argv[2].split(",")]

def faintest(sky_mcd, f=F):
    c = sky_mcd * 1e-3
    t = f * (6.505e-4 * c ** 0.25 - 8.461e-4 * c ** 0.5) ** 2
    return -2.5 * math.log10(t / 2.54e-6)

def meter(sky_mcd): return NATMAG - 2.5 * math.log10(sky_mcd / NAT)
def band(a): return 1 + sum(a > e for e in BAND_ENDS)

EUROPE = set("Austria Belgium Bulgaria Croatia Czech Republic Czechia Denmark Estonia Finland France Germany Greece Hungary Ireland Italy Latvia Lithuania Luxembourg Netherlands Norway Poland Portugal Romania Serbia Slovakia Slovenia Spain Sweden Switzerland United Kingdom Ukraine".split(" ")) | {"Czech Republic", "United Kingdom"}
def group(c):
    if c == "India": return "India"
    if c in ("United States", "USA", "United States of America", "Canada"): return "US+Canada"
    if c in EUROPE: return "Europe"
    if c in ("Chile", "Argentina", "Mexico", "Brazil", "Uruguay", "Peru", "Colombia", "Costa Rica", "Ecuador", "Bolivia", "Paraguay", "Venezuela"): return "Latin America"
    if c in ("Japan", "Taiwan", "Korea, Republic of", "South Korea", "China", "Hong Kong"): return "East Asia"
    if c in ("Pakistan", "Bangladesh", "Nepal", "Sri Lanka"): return "South Asia (not India)"
    return "Other"

data = json.load(open(sys.argv[1]))["observations"]
fit = [o for o in data if o["sun"] <= -18 and o["moon"] <= 0 and o["atlas"] >= 0]
print(f"{len(fit)} of {len(data)} dark and moonless")
places = defaultdict(list)
for o in fit: places[(round(o["lat"], 2), round(o["lon"], 2))].append(o)
rows = []
for key, obs in places.items():
    a = float(np.median([o["atlas"] for o in obs])); sky = NAT + a
    charts = [o["chart"] for o in obs if o["chart"] is not None]
    meters = [o["meter"] for o in obs if o["meter"] is not None]
    rows.append({"g": group(obs[0]["country"]), "band": band(a), "atlas": a,
                 "chart": (float(np.median(charts)) - faintest(sky)) if charts and sky <= BRIGHTEST else None,
                 "meter": (float(np.median(meters)) - meter(sky)) if meters else None,
                 "year": int(np.median([int(o["ut"][:4]) for o in obs]))})
def show(sel, label):
    c = [r["chart"] for r in sel if r["chart"] is not None]; m = [r["meter"] for r in sel if r["meter"] is not None]
    q = lambda v: f"{np.median(v):+.2f} ({np.percentile(v,25):+.2f} to {np.percentile(v,75):+.2f}) n={len(v)}" if v else "-"
    print(f"{label:28s} charts {q(c):38s} meters {q(m)}")
print("\nBy group, all levels")
for g in ["India", "South Asia (not India)", "East Asia", "Europe", "US+Canada", "Latin America", "Other"]:
    show([r for r in rows if r["g"] == g], g)
for g in ["India", "Europe", "US+Canada"]:
    print(f"\n{g} by atlas level")
    for b in range(1, 6): show([r for r in rows if r["g"] == g and r["band"] == b], f"  level {b}")
json.dump(rows, open(sys.argv[1].replace(".json", "-places.json"), "w"))
