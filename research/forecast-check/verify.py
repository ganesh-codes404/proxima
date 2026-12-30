"""How good were 2025's forecasts of a clear night, 0 to 7 days ahead, against what the satellite saw?

Truth: NASA POWER (CERES SYN1deg) cloud over the 1-degree square, mean over the night window, clear if 30% or less.
Forecasts: Open-Meteo previous runs at the square's middle, the same window. Baseline: the clear share for the date
from 2017 to 2024 (31-day window), so 2025 is never used to predict itself.
Calibration: logistic regression, logit P = a + b * cloud/100 + c * logit(typical), fitted per model and lead on 4/5 of
the squares and scored on the other 1/5, five times over.
"""
import json
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import numpy as np

REPO = Path(__file__).resolve().parents[2]
CACHE = REPO / "pipeline" / "cache" / "forecast-check"
sys.path.insert(0, str(Path(__file__).parent))
from fetch import squares  # noqa: E402

POINTS = squares()
WINDOWS = {"evening": [15, 16, 17, 18], "dawn": [21, 22, 23]}
MODELS = ["best_match", "ecmwf_ifs025", "gfs_seamless", "jma_seamless"]  # the order of worker/forecast.ts CLOUD_MODELS
LEADS = range(0, 8)


def typical(values: dict, hours: list[int]) -> np.ndarray:
    clear, count = np.zeros(365), np.zeros(365)
    d = date(2017, 1, 1)
    while d <= date(2024, 12, 31):
        k = d.strftime("%Y%m%d")
        c = [values.get(k + f"{h:02d}", -999) for h in hours]
        if min(c) >= 0:
            i = min(d.timetuple().tm_yday - 1, 364)
            count[i] += 1
            clear[i] += np.mean(c) <= 30
        d += timedelta(days=1)
    k = np.ones(31)
    wrap = lambda a: np.convolve(np.concatenate([a[-15:], a, a[:15]]), k, mode="valid")
    return wrap(clear) / wrap(count)


rows = []  # square index, window, day of year, lead, model, forecast cloud, truth clear, typical
for si, (lat, lon) in enumerate(POINTS):
    power = json.loads((CACHE / "power" / f"{lat}_{lon}.json").read_text())
    forecasts = {}
    for m in MODELS:
        path = CACHE / "previous-runs" / m / f"{lat}_{lon}_2025.json"
        if not path.exists():
            continue
        h = json.loads(path.read_text())
        index = {t: i for i, t in enumerate(h["time"])}
        forecasts[m] = (h, index)
    for wi, (window, hours) in enumerate(WINDOWS.items()):
        clim = typical(power, hours)
        d = date(2025, 1, 1)
        while d <= date(2025, 12, 31):
            k = d.strftime("%Y%m%d")
            truth = [power.get(k + f"{h:02d}", -999) for h in hours]
            if min(truth) >= 0:
                doy = min(d.timetuple().tm_yday - 1, 364)
                clear = float(np.mean(truth) <= 30)
                stamps = [int(datetime(d.year, d.month, d.day, h, tzinfo=timezone.utc).timestamp()) for h in hours]
                for m, (h, index) in forecasts.items():
                    for lead in LEADS:
                        name = "cloud_cover" if lead == 0 else f"cloud_cover_previous_day{lead}"
                        vals = [h[name][index[s]] if s in index else None for s in stamps]
                        if all(v is not None for v in vals):
                            rows.append((si, wi, doy, lead, MODELS.index(m), float(np.mean(vals)), clear, float(clim[doy])))
            d += timedelta(days=1)

R = np.array(rows)
print("rows", len(R), "squares", len(set(R[:, 0])))


def logit(p):
    p = np.clip(p, 0.01, 0.99)
    return np.log(p / (1 - p))


def fit(X, y, steps=50):
    w = np.zeros(X.shape[1])
    for _ in range(steps):
        p = 1 / (1 + np.exp(-X @ w))
        g = X.T @ (p - y)
        H = (X * (p * (1 - p))[:, None]).T @ X + 1e-6 * np.eye(X.shape[1])
        w -= np.linalg.solve(H, g)
    return w


def design(cloud, typ):
    return np.column_stack([np.ones_like(cloud), cloud / 100, logit(typ)])


folds = np.arange(len(POINTS)) % 5
report = {}
for mi, m in enumerate(MODELS + ["mean of models"]):
    report[m] = {}
    for lead in LEADS:
        if m == "mean of models":
            sel = R[R[:, 3] == lead]
            # average the models' cloud for the same square, window and night, when all models have it
            key = sel[:, 0] * 10000 + sel[:, 1] * 1000 + sel[:, 2]
            uniq, inv, counts = np.unique(key, return_inverse=True, return_counts=True)
            sums = np.bincount(inv, weights=sel[:, 5])
            full = counts == len(MODELS)
            first = np.unique(inv, return_index=True)[1]
            S = sel[first][full].copy()
            S[:, 5] = (sums / counts)[full]
        else:
            S = R[(R[:, 3] == lead) & (R[:, 4] == mi)]
        if not len(S):
            continue
        cloud, y, typ = S[:, 5], S[:, 6], S[:, 7]
        p_cv = np.zeros(len(S))
        for f in range(5):
            test = folds[S[:, 0].astype(int)] == f
            w = fit(design(cloud[~test], typ[~test]), y[~test])
            p_cv[test] = 1 / (1 + np.exp(-design(cloud[test], typ[test]) @ w))
        b_typ = np.mean((typ - y) ** 2)
        b_cal = np.mean((p_cv - y) ** 2)
        said_clear = cloud <= 30
        report[m][lead] = {
            "nights": int(len(S)),
            "squares": int(len(np.unique(S[:, 0]))),
            "brier_typical": round(float(b_typ), 4),
            "brier_forecast": round(float(b_cal), 4),
            "skill": round(float(1 - b_cal / b_typ), 3),
            "said_clear_was_clear": round(float(y[said_clear].mean()), 3) if said_clear.any() else None,
            "said_cloudy_was_cloudy": round(float(1 - y[~said_clear].mean()), 3) if (~said_clear).any() else None,
            "right": round(float((said_clear == (y == 1)).mean()), 3),
            "coef": [round(float(x), 3) for x in fit(design(cloud, typ), y)],
        }
    print(m)
    for lead, r in report[m].items():
        print(f"  {lead} days ahead: skill {r['skill']:+.3f}  (Brier {r['brier_forecast']:.4f} vs typical {r['brier_typical']:.4f}); "
              f"said clear -> clear {r['said_clear_was_clear']}, said cloudy -> cloudy {r['said_cloudy_was_cloudy']}, right {r['right']}, n {r['nights']}, squares {r['squares']}")
# The usual odds alone, as a yes or no: clear when the usual share is at least a half. Each night once.
nights = R[np.unique(R[:, 0] * 10000 + R[:, 1] * 1000 + R[:, 2], return_index=True)[1]]
said = nights[:, 7] >= 0.5
baseline = {"right": round(float((said == (nights[:, 6] == 1)).mean()), 3),
            "saidClearWasClear": round(float(nights[said, 6].mean()), 3) if said.any() else None,
            "nights": int(len(nights))}
mean = report["mean of models"]
print("the usual odds alone:", baseline)
(REPO / "research" / "generated" / "forecast-check.json").write_text(json.dumps({
    "about": "Made by research/forecast-check/verify.py. docs/reports/forecast-confidence.md explains it.",
    "year": 2025, "squares": len(POINTS), "squaresWithTruth": int(len(np.unique(R[:, 0]))), "windows": WINDOWS, "clearMeans": "30% of cloud or less over the window",
    "truth": "NASA POWER hourly cloud amount (CERES SYN1deg) over the one-degree square",
    "baseline": "the clear share for the date, 2017 to 2024, 31-day window", "usualOddsAlone": baseline, "models": report}, indent=1) + "\n")
(REPO / "src" / "content" / "forecast-skill.json").write_text(json.dumps({
    "about": "Made by research/forecast-check/verify.py: how 2025's forecasts of a clear night did against the satellite record, "
             "and how to turn the mean of the four models' cloud into odds. docs/reports/forecast-confidence.md explains it.",
    "models": MODELS,
    "odds": "P(clear window) = 1 / (1 + exp(-(a + b * cloud / 100 + c * ln(u / (1 - u))))), cloud the mean of the models over the window, "
            "u the usual share for the date (src/content/clear-odds.json) clamped to 0.01 to 0.99; [a, b, c] by days ahead, 0 to 7",
    "calibration": [mean[lead]["coef"] for lead in LEADS],
    "skill": [mean[lead]["skill"] for lead in LEADS],
    "saidClearWasClear": [mean[lead]["said_clear_was_clear"] for lead in LEADS],
    "saidCloudyWasCloudy": [mean[lead]["said_cloudy_was_cloudy"] for lead in LEADS],
    "nights": [mean[lead]["nights"] for lead in LEADS],
    "squares": [mean[lead]["squares"] for lead in LEADS],
}, indent=1) + "\n")
