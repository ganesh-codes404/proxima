"""Does haze explain why people see fewer stars than the model? Globe at Night worldwide, with the VIIRS Deep Blue
monthly aerosol optical depth at each observation and the air mass towards the chart's constellation.
Usage: haze.py <wide-sky.json> <aerdb folder> <out places json>"""

import glob
import json
import math
import re
import sys
import warnings
from collections import defaultdict
from datetime import datetime

import numpy as np
import rasterio

warnings.filterwarnings("ignore")
NAT, NATMAG, F = 0.174, 22.0, 2.0
BRIGHTEST = NAT * 10 ** (0.4 * (NATMAG - 18.9))
ENDS = [0.014, 0.087, 0.688, 3]
# Where each Globe at Night chart's constellation sits: right ascension in hours, declination in degrees.
CONSTELLATIONS = {"Orion": (5.6, 2), "Leo": (10.7, 15), "Pegasus": (23.0, 20), "Crux": (12.45, -60), "Cygnus": (20.6, 42),
                  "Perseus": (3.3, 45), "Hercules": (17.2, 30), "Bootes": (14.7, 31), "Gemini": (7.1, 23), "Scorpius": (16.9, -30),
                  "Sagittarius": (19.0, -28), "Grus": (22.4, -46), "Taurus": (4.7, 16), "Canis Major": (6.8, -22), "Cetus": (1.7, -7)}


def faintest(sky_mcd, f=F):
    c = sky_mcd * 1e-3
    return -2.5 * math.log10(f * (6.505e-4 * c ** 0.25 - 8.461e-4 * c ** 0.5) ** 2 / 2.54e-6)


def band(a):
    return 1 + sum(a > e for e in ENDS)


def altitude(lat, lon, when, ra, dec):
    jd = when.timestamp() / 86400 + 2440587.5
    lst = (18.697374558 + 24.06570982441908 * (jd - 2451545.0) + lon / 15) % 24
    h = math.radians((lst - ra) * 15)
    p, d = math.radians(lat), math.radians(dec)
    return math.degrees(math.asin(math.sin(p) * math.sin(d) + math.cos(p) * math.cos(d) * math.cos(h)))


def airmass(alt):
    z = 90 - alt
    return 1 / (math.cos(math.radians(z)) + 0.50572 * (96.07995 - z) ** -1.6364)


def group(c):
    if c == "India":
        return "India"
    if c in ("United States", "Canada"):
        return "US+Canada"
    if c in ("Chile", "Argentina", "Mexico", "Brazil", "Uruguay", "Peru", "Colombia", "Costa Rica", "Ecuador", "Bolivia", "Paraguay", "Venezuela"):
        return "Latin America"
    if c in ("Japan", "Taiwan", "Korea, Republic of", "South Korea", "China", "Hong Kong"):
        return "East Asia"
    if c in ("Pakistan", "Bangladesh", "Nepal", "Sri Lanka"):
        return "South Asia"
    europe = {"Austria", "Belgium", "Bulgaria", "Croatia", "Czech Republic", "Czechia", "Denmark", "Estonia", "Finland", "France", "Germany", "Greece",
              "Hungary", "Ireland", "Italy", "Latvia", "Lithuania", "Luxembourg", "Netherlands", "Norway", "Poland", "Portugal", "Romania", "Serbia",
              "Slovakia", "Slovenia", "Spain", "Sweden", "Switzerland", "United Kingdom", "Ukraine"}
    return "Europe" if c in europe else "Other"


# The monthly maps
maps = {}
for f in sorted(glob.glob(f"{sys.argv[2]}/AERDB_M3_VIIRS_SNPP.A*.nc")):
    year, doy = re.search(r"\.A(\d{4})(\d{3})\.", f).groups()
    month = datetime.strptime(f"{year} {doy}", "%Y %j").month
    with rasterio.open(f'HDF5:"{f}"://Aerosol_Optical_Thickness_550_Land_Ocean_Mean') as d:
        a = d.read(1).astype(float)
    a[a < 0] = np.nan
    maps[(int(year), month)] = a
climate = {m: np.nanmean(np.stack([a for (y, mm), a in maps.items() if mm == m]), axis=0) for m in range(1, 13)}
print(f"{len(maps)} monthly maps, {min(maps)} to {max(maps)}")


def cell_value(grid, lat, lon):
    r, c = min(179, int(math.floor(lat + 90))), int(math.floor(lon + 180)) % 360
    v = grid[r, c]
    if np.isnan(v):
        v = np.nanmean(grid[max(0, r - 1):r + 2, [(c - 1) % 360, c, (c + 1) % 360]])
    return None if np.isnan(v) else float(v)


def aod(lat, lon, when):
    if (when.year, when.month) in maps and (v := cell_value(maps[(when.year, when.month)], lat, lon)) is not None:
        return v, "month"
    v = cell_value(climate[when.month], lat, lon)
    return (v, "climate") if v is not None else (None, None)


data = json.load(open(sys.argv[1]))["observations"]
fit = [o for o in data if o["sun"] <= -18 and o["moon"] <= 0 and o["atlas"] >= 0 and o["chart"] is not None]
places = defaultdict(list)
for o in fit:
    when = datetime.strptime(o["ut"], "%Y-%m-%dT%H:%MZ").replace(tzinfo=__import__("datetime").timezone.utc)
    sky = NAT + o["atlas"]
    if sky > BRIGHTEST:
        continue
    tau, source = aod(o["lat"], o["lon"], when)
    star = CONSTELLATIONS.get(o["constellation"])
    alt = altitude(o["lat"], o["lon"], when, *star) if star else None
    if tau is None or (alt is not None and alt < 10):
        continue
    x = airmass(alt) if alt is not None else None
    h = max(0.0, o["elevation"] or 0.0)
    k_clear = 0.1066 * math.exp(-h / 8200) + 0.02  # Rayleigh and ozone, magnitudes per air mass
    k_haze = 1.086 * tau
    o2 = {"residual": o["chart"] - faintest(sky), "aod": tau, "x": x, "kclear": k_clear, "khaze": k_haze, "source": source}
    places[(round(o["lat"], 2), round(o["lon"], 2), o["country"])].append((o, o2))

rows = []
for (lat, lon, country), items in places.items():
    with_x = [b for _, b in items if b["x"] is not None]
    rows.append({
        "lat": lat, "lon": lon, "g": group(country), "band": band(float(np.median([a["atlas"] for a, _ in items]))),
        "residual": float(np.median([b["residual"] for _, b in items])),
        "aod": float(np.median([b["aod"] for _, b in items])),
        "x": float(np.median([b["x"] for b in with_x])) if with_x else None,
        # The model with stars dimmed by the air: residual + k X (observed minus a fainter prediction)
        "residual_ext": float(np.median([b["residual"] + (b["kclear"] + b["khaze"]) * b["x"] for b in with_x])) if with_x else None,
        "residual_rayleigh": float(np.median([b["residual"] + b["kclear"] * b["x"] for b in with_x])) if with_x else None,
        "khx": float(np.median([b["khaze"] * b["x"] for b in with_x])) if with_x else None,
        "month_share": sum(b["source"] == "month" for _, b in items) / len(items),
        "year": int(np.median([int(a["ut"][:4]) for a, _ in items])),
    })
json.dump(rows, open(sys.argv[3], "w"))

q = lambda v: f"{np.median(v):+.2f} ({np.percentile(v, 25):+.2f} to {np.percentile(v, 75):+.2f}) n={len(v)}" if len(v) else "-"
print("\nMedian haze (AOD at 550 nm) at the places, by group")
for g in ["India", "South Asia", "East Asia", "Europe", "US+Canada", "Latin America", "Other"]:
    sel = [r for r in rows if r["g"] == g]
    print(f"  {g:14s} AOD {np.median([r['aod'] for r in sel]):.2f}   haze dimming kX {np.median([r['khx'] for r in sel if r['khx'] is not None]):.2f} mag   n={len(sel)}")

print("\nCharts, observed minus model, levels 1 to 4. Columns: today's model | stars dimmed by clean air only | by clean air and haze")
for g in ["India", "South Asia", "East Asia", "Europe", "US+Canada", "Latin America", "Other"]:
    for b in [1, 2, 3, 4]:
        sel = [r for r in rows if r["g"] == g and r["band"] == b and r["residual_ext"] is not None]
        if len(sel) >= 5:
            print(f"  {g:14s} level {b}  {q([r['residual'] for r in sel]):34s} | {q([r['residual_rayleigh'] for r in sel]):34s} | {q([r['residual_ext'] for r in sel])}")

print("\nWithin each level, places binned by haze: today's model residual (should fall as haze rises if haze matters)")
bins = [(0, 0.1), (0.1, 0.2), (0.2, 0.3), (0.3, 0.45), (0.45, 0.7), (0.7, 3)]
for b in [2, 3, 4]:
    line = []
    for lo, hi in bins:
        sel = [r["residual"] for r in rows if r["band"] == b and lo <= r["aod"] < hi]
        line.append(f"{lo:.2f}-{hi:.2f}: {np.median(sel):+.2f} (n={len(sel)})" if len(sel) >= 8 else f"{lo:.2f}-{hi:.2f}: -")
    print(f"  level {b}: " + "  ".join(line))

print("\nLeast squares within levels: residual = level constant + b x (haze dimming kX). Physics says b = -1.")
for name, sel in [("all", rows), ("India", [r for r in rows if r["g"] == "India"]), ("Europe", [r for r in rows if r["g"] == "Europe"]),
                  ("not India", [r for r in rows if r["g"] != "India"])]:
    sel = [r for r in sel if r["khx"] is not None and r["band"] <= 4]
    if len(sel) < 20:
        continue
    X = np.column_stack([[1.0 if r["band"] == b else 0.0 for r in sel] for b in [1, 2, 3, 4]] + [[r["khx"] for r in sel]])
    keep = X[:, :4].sum(axis=0) > 0
    X = np.column_stack([X[:, :4][:, keep], X[:, 4]])
    y = np.array([r["residual"] for r in sel])
    coef, *_ = np.linalg.lstsq(X, y, rcond=None)
    resid = y - X @ coef
    se = math.sqrt(resid.var() * np.linalg.inv(X.T @ X)[-1, -1] * len(y) / (len(y) - X.shape[1]))
    print(f"  {name:10s} b = {coef[-1]:+.2f} ± {se:.2f}  (n={len(sel)} places)")
