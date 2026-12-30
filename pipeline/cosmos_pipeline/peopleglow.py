"""Cosmos's own sky glow: 2025 satellite light and 2026 people, spread through the night air with its usual haze.

Why people. Satellites see little of the blue light of white LEDs, which replaced most of India's street lamps after
2015, so the light they measure falls short of what lights the sky, and by most where people are. Each place's light
is taken as its NASA Black Marble 2025 light (VNP46A4, over land) plus a share for the people living there (WorldPop
Global2, 2026, 1 km, constrained and matched to UN totals). The share is set so that, at the middle of the places where
Globe at Night observers in the six states reported their sky, people and satellite light count equally. Against those
observers' star charts this ranks places better than satellite light alone, and better than the 2025 sky glow the app
has used, in every period tested (docs/reports/darkness-people.md, research/darkness-people/).

How light spreads. From each patch of ground to the sky overhead elsewhere, by Simoneau and others' published point
spread functions (2021, MNRAS 504, 951, table A1): 550 nm, summer, obstacles 9 m high, 5% of light sent upwards, one
for each of five hazes (aerosol optical depth 0.05 to 0.8). They were fitted out to about 72 km; beyond that the slope
at 72 km carries on, never shallower than distance to the power -2, out to 250 km. Each place is read between the
five by its typical haze for the month (src/content/states/typical-haze.json, NASA's VIIRS Deep Blue maps), straight
lines between logarithms. Haze makes the glow near a town brighter and the glow far from it fainter.

Scale. One number, fixed so that the middle of Globe at Night's 16 sky-meter readings in the six states, made on
dark moonless nights, matches this model (docs/reports/darkness-people.md).

The result is laid out exactly like the atlas and the 2025 sky glow (skyglow.py), with 13 bands: the typical year
(each place's middle monthly haze), then January to December. It is made once into the cache, and again only when
its inputs change. The app does not read it yet.
"""

import hashlib
import json
import math
import urllib.request
from pathlib import Path

import numpy as np
import rasterio

from . import darkness, nightlights, skyglow
from .osm import USER_AGENT
from .provenance import Ledger, sha256_file
from .settings import CACHE, REPO

LIGHT_YEAR = skyglow.YEAR
PEOPLE_YEAR = 2026
PEOPLE_FILE = f"ind_pop_{PEOPLE_YEAR}_CN_1km_R2025A_UA_v1.tif"
PEOPLE_URL = f"https://data.worldpop.org/GIS/Population/Global_2015_2030/R2025A/{PEOPLE_YEAR}/IND/v1/1km_ua/constrained/{PEOPLE_FILE}"
PEOPLE_DOI = "https://doi.org/10.5258/SOTON/WP00840"
PEOPLE_CHECKSUM = "sha256:717fb3f533e1f079f9f5d9dc288936c9694e9f27a14c733ec13053fe1dff338e"
PEOPLE_FOLDER = CACHE / "downloads" / "worldpop"

# Simoneau, Aubé, Leblanc, Boucher, Roby and Grenier 2021, MNRAS 504, 951, table A1, 550 nm, summer, obstacles 9 m,
# ULOR 5%: log10(PSF) = a + b u + c u² + d u³ + e u⁴ + f u⁵ with u = log10(distance in km). Keyed by aerosol optical depth.
PSF_550 = {
    0.05: (-10.924, -1.220, -0.240, -0.127, 0.145, -0.059),
    0.1: (-10.856, -1.235, -0.254, -0.184, 0.184, -0.069),
    0.2: (-10.757, -1.250, -0.303, -0.288, 0.265, -0.087),
    0.4: (-10.643, -1.270, -0.399, -0.459, 0.400, -0.114),
    0.8: (-10.550, -1.317, -0.639, -0.716, 0.677, -0.180),
}
PSF_PAPER = "https://doi.org/10.1093/mnras/stab681"
AODS = tuple(PSF_550)
FIT_KM = 72.0  # half the side of the 145 km square they were fitted in
NEAREST_KM = 0.15  # nearer than this counts as this: the fit's first distance
REACH_KM = 250.0
KM_PER_DEGREE = skyglow.HOTHAM_KM_PER_DEGREE

# From the fair test, research/darkness-people/ (docs/reports/darkness-people.md). Change them only by running it again.
PEOPLE_SHARE = 0.004826  # satellite light (nW·cm⁻²·sr⁻¹·km²) that one person counts as: equal halves at the middle observed place
SCALE = 7.142e7  # mcd/m² per unit of spread light: the middle of 17 dark, moonless sky-meter readings matched (95% range -2 to +0.75 mag)
VERSION = 1  # change it whenever the method changes, so the cached files are made again

FOLDER = CACHE / "peopleglow"
FILE = "Sky_Glow_2026_People_Haze_South_India.tif"
HAZE_FILE = REPO / "src" / "content" / "states" / "typical-haze.json"


def psf(r_km: np.ndarray | float, aod: float) -> np.ndarray:
    """The published fit to 72 km; beyond it, the log-log slope at 72 km carried on, never shallower than -2."""
    a, b, c, d, e, f = PSF_550[aod]

    def fitted(r):
        u = np.log10(np.maximum(r, NEAREST_KM))
        return 10 ** (a + b * u + c * u**2 + d * u**3 + e * u**4 + f * u**5)

    r = np.asarray(r_km, dtype=float)
    edge = fitted(FIT_KM)
    slope = min(-2.0, (math.log10(edge) - math.log10(float(fitted(FIT_KM * 0.9)))) / math.log10(1 / 0.9))
    with np.errstate(divide="ignore"):
        beyond = edge * (np.maximum(r, FIT_KM) / FIT_KM) ** slope
    return np.where(r <= FIT_KM, fitted(r), beyond)


def kernel(latitude: float, cell: float, aod: float, sub: int = 3) -> np.ndarray:
    """The spread between cells `cell` degrees wide at this latitude, averaged over sub by sub points of each of the
    two cells, and nothing beyond the reach."""
    dy = cell * KM_PER_DEGREE
    dx = dy * math.cos(math.radians(latitude))
    ny, nx = math.ceil(REACH_KM / dy), math.ceil(REACH_KM / dx)
    iy, ix = np.arange(-ny, ny + 1)[:, None], np.arange(-nx, nx + 1)[None, :]
    points = (np.arange(sub) + 0.5) / sub - 0.5
    gaps, counts = np.unique(np.round((points[:, None] - points[None, :]).ravel(), 9), return_counts=True)
    weights = counts / counts.sum()
    out = np.zeros((2 * ny + 1, 2 * nx + 1))
    for g1, w1 in zip(gaps, weights):
        for g2, w2 in zip(gaps, weights):
            out += w1 * w2 * psf(np.hypot((iy + g1) * dy, (ix + g2) * dx), aod)
    out[np.hypot(iy * dy, ix * dx) > REACH_KM + max(dx, dy)] = 0
    return out


def spread(layout: dict, emission: np.ndarray, margin: tuple[int, int], aod: float) -> np.ndarray:
    """Light from `emission` (on the layout's cells with `margin` more on every side) spread to every cell of the
    layout, in two-degree bands of latitude, each with the kernel of its middle. Unscaled."""
    rows, columns, cell = layout["rows"], layout["columns"], layout["cell"]
    margin_rows, margin_columns = margin
    out = np.zeros((rows, columns))
    band = max(1, round(2.0 / cell))
    for first in range(0, rows, band):
        last = min(first + band, rows)
        k = kernel(layout["north"] - (first + last) / 2 * cell, cell, aod)
        ky, kx = k.shape[0] // 2, k.shape[1] // 2
        if ky > margin_rows or kx > margin_columns:
            raise ValueError("The margin is narrower than the reach")
        block = emission[first + margin_rows - ky:last + margin_rows + ky]
        shape = (block.shape[0] + k.shape[0] - 1, block.shape[1] + k.shape[1] - 1)
        full = np.fft.irfft2(np.fft.rfft2(block, shape) * np.fft.rfft2(k, shape), shape)
        out[first:last] = full[2 * ky:2 * ky + last - first, kx + margin_columns:kx + margin_columns + columns]
    return np.maximum(out, 0)


def fetch_people(ledger: Ledger) -> Path:
    """WorldPop's 2026 people for India, 1 km, downloaded once (16 MB) and checked."""
    PEOPLE_FOLDER.mkdir(parents=True, exist_ok=True)
    path = PEOPLE_FOLDER / PEOPLE_FILE
    if not path.exists():
        print(f"Downloading WorldPop {PEOPLE_YEAR} for India, 16 MB: {PEOPLE_URL}")
        part = path.with_suffix(".part")
        request = urllib.request.Request(PEOPLE_URL, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(request, timeout=120) as response, open(part, "wb") as file:
            while block := response.read(1 << 20):
                file.write(block)
        part.rename(path)
    found = sha256_file(path)
    if found != PEOPLE_CHECKSUM:
        raise RuntimeError(f"The WorldPop download is not the file Cosmos was built with: {found}")
    ledger.layer(
        "people",
        source=f"WorldPop Global2 (R2025A v1): people per 1 km cell in {PEOPLE_YEAR}, constrained to built-up areas and matched to UN totals",
        url=PEOPLE_DOI,
        version=f"R2025A v1, {PEOPLE_YEAR}",
        licence="CC BY 4.0. Credit: WorldPop (www.worldpop.org), University of Southampton, Global2 population 2015 to 2030",
        checksum=PEOPLE_CHECKSUM,
        note=f"{PEOPLE_URL}. A projection from census data: India's last census was in 2011.",
    )
    return path


def people_fine(path: Path) -> np.ndarray:
    """People on the satellite's 15 arc-second cells over skyglow.light_2025_fine's window. Each 30 arc-second WorldPop
    cell is split into four equal quarters, so every person is counted once, whatever the offset between the grids."""
    n, fine_cell = nightlights.CELLS, nightlights.CELL
    north0, west0 = nightlights.tile_bounds(25, 6)["north"], nightlights.tile_bounds(25, 6)["west"]
    with rasterio.open(path) as file:
        t = file.transform
        values = file.read(1).astype(np.float64)
        values[~(values > 0)] = 0
    if abs(t.a - 2 * fine_cell) > 1e-9 or abs(t.e + 2 * fine_cell) > 1e-9:
        raise ValueError("WorldPop's cells are not 30 arc-seconds")
    first_row, first_column = (north0 - t.f) / fine_cell, (t.c - west0) / fine_cell
    r0, c0 = round(first_row), round(first_column)
    if abs(first_row - r0) > 0.05 or abs(first_column - c0) > 0.05:
        raise ValueError("WorldPop's cells do not fall on the satellite's")
    quarters = np.repeat(np.repeat(values / 4, 2, axis=0), 2, axis=1)
    out = np.zeros((3 * n, 2 * n), dtype=np.float32)
    top, left = max(r0, 0), max(c0, 0)
    bottom, right = min(r0 + quarters.shape[0], 3 * n), min(c0 + quarters.shape[1], 2 * n)
    out[top:bottom, left:right] = quarters[top - r0:bottom - r0, left - c0:right - c0]
    return out


def haze_grid(layout: dict, month: int | None, file: dict | None = None) -> np.ndarray:
    """Typical aerosol optical depth on the layout's cells: for a month, or for the typical year (each 1 degree cell's
    middle month). Read between the 1 degree cells' middles by straight lines; a cell with no value takes the mean of
    its neighbours that have one."""
    file = file or json.loads(HAZE_FILE.read_text())
    g = file["grid"]
    rows, columns = g["rows"], g["columns"]
    months = np.array([[np.nan if v is None else v for v in file["months"][str(m)]] for m in range(1, 13)]).reshape(12, rows, columns)
    with np.errstate(all="ignore"):
        coarse = np.nanmedian(months, axis=0) if month is None else months[month - 1].copy()
    for _ in range(rows + columns):  # fill gaps from neighbours, outwards
        gaps = np.isnan(coarse)
        if not gaps.any():
            break
        padded = np.pad(coarse, 1, constant_values=np.nan)
        near = np.stack([padded[1 + dy:1 + dy + rows, 1 + dx:1 + dx + columns] for dy in (-1, 0, 1) for dx in (-1, 0, 1) if dy or dx])
        with np.errstate(all="ignore"):
            coarse = np.where(gaps, np.nanmean(near, axis=0), coarse)
    lats = layout["north"] - (np.arange(layout["rows"]) + 0.5) * layout["cell"]
    lons = layout["west"] + (np.arange(layout["columns"]) + 0.5) * layout["cell"]
    r = np.clip((lats - g["south"]) / g["step"] - 0.5, 0, rows - 1)
    c = np.clip((lons - g["west"]) / g["step"] - 0.5, 0, columns - 1)
    r0, c0 = np.minimum(np.floor(r).astype(int), rows - 2), np.minimum(np.floor(c).astype(int), columns - 2)
    fr, fc = (r - r0)[:, None], (c - c0)[None, :]
    a, b = coarse[r0][:, c0], coarse[r0][:, c0 + 1]
    c_, d = coarse[r0 + 1][:, c0], coarse[r0 + 1][:, c0 + 1]
    return (a * (1 - fr) * (1 - fc) + b * (1 - fr) * fc + c_ * fr * (1 - fc) + d * fr * fc).astype(np.float32)


def between(parts: dict[float, np.ndarray], aod: np.ndarray) -> np.ndarray:
    """The spread light at each cell's haze, read between the five hazes: straight lines between logarithms, held at
    the ends outside 0.05 to 0.8."""
    logs = np.log(np.array(AODS))
    x = np.log(np.clip(aod, AODS[0], AODS[-1]))
    i = np.clip(np.searchsorted(logs, x) - 1, 0, len(AODS) - 2)
    share = (x - logs[i]) / (logs[i + 1] - logs[i])
    stack = np.log(np.maximum(np.stack([parts[a] for a in AODS]), 1e-30))
    low = np.take_along_axis(stack, i[None], axis=0)[0]
    high = np.take_along_axis(stack, (i + 1)[None], axis=0)[0]
    return np.exp(low + share * (high - low))


def _fingerprint(lights: list[str]) -> str:
    return "sha256:" + hashlib.sha256(json.dumps({
        "lights": lights, "people": PEOPLE_CHECKSUM, "psf": PSF_550, "reach": REACH_KM, "fit": FIT_KM, "nearest": NEAREST_KM,
        "haze": hashlib.sha256(HAZE_FILE.read_bytes()).hexdigest(), "version": VERSION}, sort_keys=True).encode()).hexdigest()


def parts(ledger: Ledger) -> tuple[dict, dict[str, dict[float, np.ndarray]]]:
    """Satellite light and people, each spread at the five hazes, on the 2025 sky glow's cells. Cached."""
    glow_path, _ = skyglow.make(ledger)
    lights = [line for line in skyglow.pooled_change(ledger)[0]["files"] if f".A{LIGHT_YEAR}001." in line]
    glow = darkness.Atlas(glow_path)
    try:
        layout = darkness.grid_layout(glow, skyglow.BOX)
    finally:
        glow.close()
    fingerprint = _fingerprint(lights)
    folder = FOLDER / fingerprint.split(":")[1][:16]
    names = {(kind, aod): folder / f"{kind}-{aod}.npy" for kind in ("light", "people") for aod in AODS}
    if not all(path.exists() for path in names.values()):
        folder.mkdir(parents=True, exist_ok=True)
        sources = {"light": skyglow.light_2025_fine(lights), "people": people_fine(fetch_people(ledger))}
        for kind, fine in sources.items():
            emission, margin = skyglow.fine_to_cells(layout, fine, REACH_KM)
            for aod in AODS:
                np.save(names[(kind, aod)], spread(layout, emission, margin, aod).astype(np.float32))
                print(f"Spread {kind} at haze {aod}", flush=True)
    else:
        fetch_people(ledger)
    loaded = {kind: {aod: np.load(names[(kind, aod)]) for aod in AODS} for kind in ("light", "people")}
    return {**layout, "fingerprint": fingerprint}, loaded


def make(ledger: Ledger) -> Path:
    """The 13-band GeoTIFF: the typical year, then January to December. Needs PEOPLE_SHARE and SCALE from the fair test."""
    if not (PEOPLE_SHARE > 0 and SCALE > 0):
        raise RuntimeError("Run the fair test first (research/darkness-people/README.md): PEOPLE_SHARE and SCALE are not set")
    layout, spreadings = parts(ledger)
    path, stamp = FOLDER / FILE, FOLDER / "made.json"
    fingerprint = f"{layout['fingerprint']}:{PEOPLE_SHARE!r}:{SCALE!r}"
    made = json.loads(stamp.read_text()) if stamp.exists() else {}
    if not (path.exists() and made.get("fingerprint") == fingerprint):
        glow = darkness.Atlas(skyglow.make(ledger)[0])
        try:
            values = darkness.atlas_window(glow, layout)
            profile = {**glow.file.profile, "count": 13}
        finally:
            glow.close()
        land = values >= 0
        haze_file = json.loads(HAZE_FILE.read_text())
        with rasterio.open(path, "w", **profile) as out:
            for band, month in enumerate([None, *range(1, 13)], start=1):
                aod = haze_grid(layout, month, haze_file)
                total = between(spreadings["light"], aod) + PEOPLE_SHARE * between(spreadings["people"], aod)
                out.write(np.where(land, SCALE * total, values).astype(np.float32), band)
        ratio = None
        with rasterio.open(path) as written:
            year = written.read(1)
            ratio = year[land] / np.maximum(values[land], 1e-6)
        stamp.write_text(json.dumps({"fingerprint": fingerprint, "file": FILE, "bands": "typical year, then January to December",
                                     "ratioTo2025Glow": {"median": round(float(np.median(ratio)), 3),
                                                         "middleHalf": [round(float(np.percentile(ratio, 25)), 3), round(float(np.percentile(ratio, 75)), 3)]}},
                                    indent=1) + "\n")
        print(f"Made the people and haze sky glow: median {np.median(ratio):.2f} times the 2025 sky glow on land")
    ledger.layer("psf", source="Simoneau and others 2021, point spread functions of artificial sky brightness, table A1 (550 nm, summer, 9 m obstacles, ULOR 5%)",
                 url=PSF_PAPER, version="MNRAS 504, 951 (2021)", licence="Published coefficients, cited", checksum="none: numbers copied from the paper's table A1",
                 note="Fitted to about 72 km; beyond it the slope at 72 km is carried on to 250 km.")
    ledger.command("people-glow", "made by pipeline/cosmos_pipeline/peopleglow.py",
                   f"{FILE}: Black Marble {LIGHT_YEAR} light plus WorldPop {PEOPLE_YEAR} people, spread by Simoneau's PSFs at the typical haze; fingerprint {fingerprint}")
    return path


def method() -> str:
    return (f"NASA Black Marble {LIGHT_YEAR} light over land plus {PEOPLE_SHARE:.3g} nW·cm⁻²·sr⁻¹·km² for each person (WorldPop {PEOPLE_YEAR}), "
            f"spread to the sky overhead by Simoneau and others' 2021 point spread functions out to {REACH_KM:g} km at the place's typical haze "
            f"for the month, scaled to Globe at Night sky-meter readings. People stand in for the blue LED light satellites miss.")


if __name__ == "__main__":  # uv run python -m cosmos_pipeline.peopleglow
    research = Ledger(FOLDER / "provenance.json")  # its own record in the cache: the app does not read this layer yet
    print(make(research))
    research.save()
