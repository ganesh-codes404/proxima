"""Which usual odds of a clear night predict a year best? Each year from 2017 to 2025 is held out in turn and predicted
from the other years. Also prints the clear share year by year, to show the step in NASA POWER's record in 2017.

Reads the POWER answers that fetch.py saves. Run from the repository root:
    (cd pipeline && uv run python -I ../research/forecast-check/climatology.py)
"""
import json
import sys
from datetime import date, timedelta
from pathlib import Path

import numpy as np

REPO = Path(__file__).resolve().parents[2]
CACHE = REPO / "pipeline" / "cache" / "forecast-check" / "power"
sys.path.insert(0, str(Path(__file__).parent))
from fetch import squares  # noqa: E402

WINDOWS = {"evening": [15, 16, 17, 18], "dawn": [21, 22, 23]}
CLEAR = 30
TEST_YEARS = range(2017, 2026)


def nights(values: dict, hours: list[int]) -> np.ndarray:
    """Rows of (year, day of year 0 to 364, month 1 to 12, clear 0 or 1) for every night with no gaps."""
    rows = []
    d = date(2011, 1, 1)
    while d <= date(2025, 12, 31):
        key = d.strftime("%Y%m%d")
        cloud = [values.get(key + f"{h:02d}", -999) for h in hours]
        if min(cloud) >= 0:
            rows.append((d.year, min(d.timetuple().tm_yday - 1, 364), d.month, float(np.mean(cloud) <= CLEAR)))
        d += timedelta(days=1)
    return np.array(rows)


def by_day(rows: np.ndarray, half_width: int = 15) -> np.ndarray:
    """The clear share for each day of the year, from the days within half_width either side, wrapping at the year's end."""
    clear, count = np.zeros(365), np.zeros(365)
    np.add.at(clear, rows[:, 1].astype(int), rows[:, 3])
    np.add.at(count, rows[:, 1].astype(int), 1)
    k = np.ones(2 * half_width + 1)
    wrap = lambda a: np.convolve(np.concatenate([a[-half_width:], a, a[:half_width]]), k, mode="valid")
    return wrap(clear) / np.maximum(wrap(count), 1)


def by_month(rows: np.ndarray) -> np.ndarray:
    return np.array([rows[rows[:, 2] == m, 3].mean() for m in range(1, 13)])


WAYS = {
    "months of 2021 to 2025 (what the app used)": lambda rest, test: by_month(rest[rest[:, 0] >= 2021])[test[:, 2].astype(int) - 1],
    "months of 2017 to 2025": lambda rest, test: by_month(rest[rest[:, 0] >= 2017])[test[:, 2].astype(int) - 1],
    "31 days around the date, 2011 to 2025": lambda rest, test: by_day(rest)[test[:, 1].astype(int)],
    "31 days around the date, 2017 to 2025 (clear-odds.json)": lambda rest, test: by_day(rest[rest[:, 0] >= 2017])[test[:, 1].astype(int)],
}

scores = {name: [0.0, 0] for name in WAYS}
by_year = {}
for lat, lon in squares():
    values = json.loads((CACHE / f"{lat}_{lon}.json").read_text())
    for window, hours in WINDOWS.items():
        rows = nights(values, hours)
        by_year[(lat, lon, window)] = {int(y): float(rows[rows[:, 0] == y, 3].mean()) for y in np.unique(rows[:, 0])}
        for year in TEST_YEARS:
            test, rest = rows[rows[:, 0] == year], rows[rows[:, 0] != year]
            for name, way in WAYS.items():
                p = way(rest, test)
                scores[name][0] += float(np.sum((p - test[:, 3]) ** 2))
                scores[name][1] += len(test)

print("Brier score on held-out years 2017 to 2025, lower is better:")
for name, (total, n) in scores.items():
    print(f"  {total / n:.4f}  {name}  ({n} nights)")

print("\nClear share of evenings by year, mean of all squares, and at two squares with a clear step:")
years = range(2011, 2026)
mean = [np.mean([v[y] for (_, _, w), v in by_year.items() if w == "evening" and y in v]) for y in years]
print("  year   " + " ".join(f"{y}" for y in years))
print("  all    " + " ".join(f"{m:4.2f}" for m in mean))
for lat, lon in [(17.5, 73.5), (13.5, 75.5)]:
    v = by_year.get((lat, lon, "evening"))
    if v:
        print(f"  {lat},{lon} " + " ".join(f"{v.get(y, float('nan')):4.2f}" for y in years))
