"""Fetch satellite cloud (NASA POWER) and archived forecasts (Open-Meteo's previous runs) for the test squares.

Every answer is cached in pipeline/cache/forecast-check, so the script can stop and start again.
    python -I research/forecast-check/fetch.py power
    python -I research/forecast-check/fetch.py forecasts best_match,ecmwf_ifs025,gfs_seamless,jma_seamless 2025
One year of one model for 51 squares counts as about 1,300 of Open-Meteo's 10,000 free calls a day.
"""
import json
import math
import sys
import time
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
CACHE = REPO / "pipeline" / "cache" / "forecast-check"
AGENT = {"User-Agent": "cosmos-forecast-check/1 (non-commercial stargazing app)"}
LEADS = range(1, 8)


def squares() -> list[tuple[float, float]]:
    """Every other one-degree square, like a chessboard, that holds a listed town in the six states: their middles."""
    towns = json.loads((REPO / "src" / "content" / "towns.json").read_text())
    states = {"Andhra Pradesh", "Karnataka", "Kerala", "Maharashtra", "Tamil Nadu", "Telangana"}
    found = sorted({(math.floor(r[3]), math.floor(r[4])) for r in towns if r[2] in states})
    return [(a + 0.5, b + 0.5) for a, b in found if (a + b) % 2 == 0]


def get(url: str, attempts: int = 4) -> bytes:
    for attempt in range(1, attempts + 1):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=300) as answer:
                return answer.read()
        except Exception as error:  # noqa: BLE001
            if attempt == attempts:
                raise
            print("retry", attempt, error, flush=True)
            time.sleep(20 * attempt)
    raise AssertionError


def power() -> None:
    folder = CACHE / "power"
    folder.mkdir(parents=True, exist_ok=True)
    for lat, lon in squares():
        out = folder / f"{lat}_{lon}.json"
        if out.exists():
            continue
        body = get("https://power.larc.nasa.gov/api/temporal/hourly/point?parameters=CLOUD_AMT&community=RE&format=JSON"
                   f"&time-standard=UTC&latitude={lat}&longitude={lon}&start=20110101&end=20251231")
        values = json.loads(body)["properties"]["parameter"]["CLOUD_AMT"]
        out.write_text(json.dumps(values))
        print("power", lat, lon, flush=True)
        time.sleep(1)


def forecasts(models: list[str], years: list[int]) -> None:
    names = ",".join(["cloud_cover"] + [f"cloud_cover_previous_day{n}" for n in LEADS])
    for model in models:
        folder = CACHE / "previous-runs" / model
        folder.mkdir(parents=True, exist_ok=True)
        for year in years:
            for lat, lon in squares():
                out = folder / f"{lat}_{lon}_{year}.json"
                if out.exists():
                    continue
                body = get(f"https://previous-runs-api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}"
                           f"&start_date={year}-01-01&end_date={year}-12-31&hourly={names}&models={model}&timeformat=unixtime")
                answer = json.loads(body)
                if "hourly" not in answer:
                    raise RuntimeError(f"{model} {lat} {lon}: {str(answer)[:200]}")
                out.write_text(json.dumps(answer["hourly"]))
                print(model, year, lat, lon, flush=True)
                time.sleep(3.2)  # about 19 requests a minute, each counted as 26 calls: under 600 a minute


if __name__ == "__main__":
    if len(sys.argv) < 2 or sys.argv[1] not in ("power", "forecasts") or (sys.argv[1] == "forecasts" and len(sys.argv) < 4):
        sys.exit(__doc__)
    if sys.argv[1] == "power":
        power()
    else:
        forecasts(sys.argv[2].split(","), [int(y) for y in sys.argv[3].split(",")])
