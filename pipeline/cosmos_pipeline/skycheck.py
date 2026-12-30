"""Globe at Night observations in a region's map area, with the atlas value where each was made.

Globe at Night (https://globeatnight.org) collects what people see at night: the faintest of its star charts that
matches their sky, and sometimes a sky-meter reading. Its data is under CC BY 4.0. This step keeps observations made
under a clear sky inside the map area, drops the free-text comments, rounds each position to 0.01 degree (about
1 km) for the file, and adds the 2025 sky glow (skyglow.py) and the 2015 atlas value at the exact position. scripts/darkness-check.mjs then sets them
against the app's own darkness model, after leaving out those made in twilight or with the Moon up.
"""

import csv
import hashlib
import json
import urllib.request
from datetime import date, datetime, timedelta
from pathlib import Path

from . import skyglow
from .darkness import Atlas, darkness_at, fetch_atlas
from .osm import USER_AGENT
from .provenance import Ledger, sha256_file, write_json
from .settings import CACHE, Region

FOLDER = CACHE / "globe-at-night"
PAGE = "https://globeatnight.org/maps.php"
# Each year's file has its own document number, listed on PAGE (read 28 December 2026).
FILES = {2006: 678, 2007: 677, 2008: 676, 2009: 675, 2010: 674, 2011: 673, 2012: 672, 2013: 671, 2014: 670, 2015: 669,
         2016: 668, 2017: 667, 2018: 666, 2019: 665, 2020: 679, 2021: 663, 2022: 662, 2023: 661, 2024: 926, 2025: 1190}
COLUMNS = ["ID", "ObsType", "Latitude", "Longitude", "Elevation(m)", "LocalDate", "LocalTime", "UTDate", "UTTime", "LimitingMag",
           "SQMReading", "SQMSerial", "CloudCover", "Constellation", "SkyComment", "LocationComment", "Country"]
# A sky meter reads from about 16 in a city centre to about 22 under the darkest skies. Globe at Night stores 0 for
# no reading, and a few entries are far outside any real sky (6, 25, 100), so readings outside this range are dropped.
SQM_RANGE = (14.0, 22.5)
INDIA = timedelta(hours=5, minutes=30)  # India Standard Time, the same all year
PLACES = 2  # decimal places a position needs: 0.01 degree is about 1 km, near the atlas's 0.9 km cells
CHARTS = range(0, 8)  # the charts show skies whose faintest stars are of magnitude 0 to 7; -999 and -9999 mean none


def url(year: int) -> str:
    return f"https://globeatnight.org/documents/{FILES[year]}/GaN{year}.csv"


def fetch(year: int) -> Path:
    path = FOLDER / f"GaN{year}.csv"
    if not path.exists():
        FOLDER.mkdir(parents=True, exist_ok=True)
        request = urllib.request.Request(url(year), headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(request, timeout=120) as answer:
            path.write_bytes(answer.read())
    return path


def number(text: str | None) -> float | None:
    try:
        value = float((text or "").strip())
    except ValueError:
        return None
    return value if value == value else None  # not NaN


def decimals(text: str) -> int:
    text = text.strip()
    return len(text.split(".", 1)[1]) if "." in text else 0


def observation(row: dict, box: dict) -> dict | None:
    """One row kept as an observation, or None: outside the box, not clear, no usable reading, or no valid time."""
    lat, lon = number(row.get("Latitude")), number(row.get("Longitude"))
    if lat is None or lon is None or not (box["south"] < lat < box["north"] and box["west"] < lon < box["east"]):
        return None
    if min(decimals(row["Latitude"]), decimals(row["Longitude"])) < PLACES:
        return None  # a position like 14.0, 77.5 is a guess to within tens of kilometres: the atlas there says nothing
    if (row.get("CloudCover") or "").strip() != "clear":
        return None
    try:
        local = datetime.strptime(f"{row['LocalDate'].strip()} {row['LocalTime'].strip()}", "%Y-%m-%d %H:%M")
    except (KeyError, ValueError):
        return None
    # The files' own UT is 5.5 hours after local time in most Indian rows, the wrong way round. A region's map
    # area lies wholly inside India, so UT is worked out from local time, India's fixed 5 h 30 min ahead.
    ut = local - INDIA
    chart = number(row.get("LimitingMag"))
    meter = number(row.get("SQMReading"))
    chart = int(chart) if chart is not None and chart.is_integer() and int(chart) in CHARTS else None
    meter = meter if meter is not None and SQM_RANGE[0] <= meter <= SQM_RANGE[1] else None
    if chart is None and meter is None:
        return None
    try:
        stated = datetime.strptime(f"{row['UTDate'].strip()} {row['UTTime'].strip()}", "%Y-%m-%d %H:%M")
    except (KeyError, ValueError):
        stated = None
    return {"lat": lat, "lon": lon, "ut": ut.strftime("%Y-%m-%dT%H:%MZ"), "chart": chart, "meter": meter, "fileUtAgrees": stated == ut}


def read(path: Path, box: dict) -> list[dict]:
    with open(path, newline="", encoding="utf-8", errors="replace") as file:
        reader = csv.DictReader(file)
        if reader.fieldnames != COLUMNS:
            raise RuntimeError(f"{path.name} has different columns: {reader.fieldnames}")
        return [found for row in reader if (found := observation(row, box))]


def unique(observations: list[dict]) -> list[dict]:
    """The same position, time and readings entered twice count once."""
    seen, kept = set(), []
    for o in observations:
        key = (o["lat"], o["lon"], o["ut"], o["chart"], o["meter"])
        if key not in seen:
            seen.add(key)
            kept.append(o)
    return kept


def make_skycheck(region: Region, ledger: Ledger) -> None:
    box = json.loads((region.content / "region.json").read_text())["mapBox"]
    found, sources = [], []
    for year in sorted(FILES):
        path = fetch(year)
        sources.append({"year": year, "url": url(year), "checksum": sha256_file(path)})
        found += read(path, box)
    found = unique(found)
    disagree = sum(1 for o in found if not o.pop("fileUtAgrees"))

    atlas, glow = Atlas(fetch_atlas(ledger)), skyglow.open_glow(ledger)
    try:
        for o in found:
            o["atlas"] = darkness_at(glow, o["lat"], o["lon"])["brightness"]
            o["atlas2015"] = darkness_at(atlas, o["lat"], o["lon"])["brightness"]
            # The file keeps positions to about 1 km: many observations are made at home.
            o["lat"], o["lon"] = round(o["lat"], 2), round(o["lon"], 2)
    finally:
        atlas.close()
        glow.close()

    together = hashlib.sha256("".join(s["checksum"] for s in sources).encode()).hexdigest()
    ledger.layer("globe-at-night", source="Globe at Night, yearly observation files", url=PAGE, version=f"{min(FILES)} to {max(FILES)}",
                 licence="CC BY 4.0", checksum=f"sha256:{together}",
                 note="The checksum is of the yearly files' own checksums, in year order; each is listed in globe-at-night.json")
    path = region.research / "globe-at-night.json"
    write_json(path, {
        **ledger.header("globe-at-night", "sky-brightness", "night-lights"),
        "note": "Observations by Globe at Night participants, not by Cosmos. Research only: never read by the app.",
        "credit": "Globe at Night (globeatnight.org), under CC BY 4.0. Positions rounded to 0.01 degree; comments left out.",
        "method": (f"Rows inside the map area, with positions given to at least {PLACES} decimal places, cloud cover 'clear', a local date and time, and a chart from 0 to 7 or a sky-meter reading "
                   f"from {SQM_RANGE[0]} to {SQM_RANGE[1]}; exact repeats dropped. ut: from the local time, India being 5 h 30 min ahead; "
                   f"the files' own UT disagreed for {disagree} of them, mostly by being 5 h 30 min after local time instead of before. "
                   f"atlas: the 2025 sky glow in mcd/m² at the exact position, the town light the app's model uses; atlas2015: the 2015 atlas value there."),
        "sources": sources,
        "observations": sorted(found, key=lambda o: (o["ut"], o["lat"], o["lon"])),
    })
    ledger.output(path)
    ledger.command("skycheck", f"uv run python -m cosmos_pipeline {region.id} skycheck",
                   f"run on {date.today().isoformat()}; the yearly files from {PAGE}")
    print(f"{len(found)} observations kept in the map area")
