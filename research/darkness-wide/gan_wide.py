"""Globe at Night, worldwide: clear-sky rows with a usable chart or meter reading and a precise position, with the
2015 atlas value at each. Same cleaning rules as pipeline/cosmos_pipeline/skycheck.py, but UT is repaired anywhere:
when a file's UT is off from local time by the wrong sign for its longitude, it is mirrored. Exploratory only."""

import csv
import json
import sys
from datetime import datetime, timedelta
from pathlib import Path

import rasterio

CACHE = Path(sys.argv[1])
OUT = Path(sys.argv[2])
SQM_RANGE = (14.0, 22.5)
CHARTS = range(0, 8)


def number(text):
    try:
        v = float((text or "").strip())
    except ValueError:
        return None
    return v if v == v else None


def decimals(text):
    text = text.strip()
    return len(text.split(".", 1)[1]) if "." in text else 0


def parse(stamp):
    try:
        return datetime.strptime(stamp, "%Y-%m-%d %H:%M")
    except ValueError:
        return None


rows, why = [], {"position": 0, "cloud": 0, "reading": 0, "time": 0, "ut": 0}
for path in sorted((CACHE / "globe-at-night").glob("GaN*.csv")):
    with open(path, newline="", encoding="utf-8", errors="replace") as f:
        for r in csv.DictReader(f):
            lat, lon = number(r.get("Latitude")), number(r.get("Longitude"))
            if lat is None or lon is None or min(decimals(r["Latitude"]), decimals(r["Longitude"])) < 2 or abs(lat) > 90 or abs(lon) > 180:
                why["position"] += 1
                continue
            if (r.get("CloudCover") or "").strip() != "clear":
                why["cloud"] += 1
                continue
            chart, meter = number(r.get("LimitingMag")), number(r.get("SQMReading"))
            chart = int(chart) if chart is not None and chart.is_integer() and int(chart) in CHARTS else None
            meter = meter if meter is not None and SQM_RANGE[0] <= meter <= SQM_RANGE[1] else None
            if chart is None and meter is None:
                why["reading"] += 1
                continue
            local = parse(f"{(r.get('LocalDate') or '').strip()} {(r.get('LocalTime') or '').strip()}")
            stated = parse(f"{(r.get('UTDate') or '').strip()} {(r.get('UTTime') or '').strip()}")
            if local is None:
                why["time"] += 1
                continue
            country = (r.get("Country") or "").strip()
            zone = lon / 15  # hours ahead of UT, roughly
            if country == "India":
                ut = local - timedelta(hours=5, minutes=30)
            elif stated is not None:
                offset = (stated - local).total_seconds() / 3600  # UT minus local
                if abs(offset + zone) <= 2.6:
                    ut = stated
                elif abs(offset - zone) <= 2.6 and abs(zone) > 1:
                    ut = local - timedelta(hours=offset)  # the wrong way round: mirror it
                else:
                    why["ut"] += 1
                    continue
            else:
                why["ut"] += 1
                continue
            rows.append({"id": r["ID"], "lat": lat, "lon": lon, "ut": ut.strftime("%Y-%m-%dT%H:%MZ"), "chart": chart, "meter": meter,
                         "country": country, "constellation": (r.get("Constellation") or "").strip(), "elevation": number(r.get("Elevation(m)"))})

seen, kept = set(), []
for o in rows:
    key = (o["lat"], o["lon"], o["ut"], o["chart"], o["meter"])
    if key not in seen:
        seen.add(key)
        kept.append(o)

with rasterio.open(CACHE / "downloads/atlas/World_Atlas_2015.tif") as atlas:
    for o, (value,) in zip(kept, atlas.sample([(o["lon"], o["lat"]) for o in kept])):
        o["atlas"] = round(float(value), 5)

OUT.write_text(json.dumps({"left": why, "observations": kept}))
print(len(kept), "kept;", why)
