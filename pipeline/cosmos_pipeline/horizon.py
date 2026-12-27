"""Layer B: the horizon. How high the land stands in every direction around a place.

For each whole-degree direction, 0 north and 90 east, the steepest angle from an observer's eyes to the land,
allowing for the Earth's curve and the usual bending of light near the ground. Each value is the highest land seen
within half a degree either side of its direction, so a narrow peak between two directions is never missed, and a
hill close by fills every direction it covers. See docs/CITY_INTELLIGENCE.md section 5.

This module is geometry only: it works on any grid of heights, so tests can use made-up land. terrain.py supplies
the real land, from Copernicus elevation tiles.
"""

import math
from dataclasses import dataclass
from typing import Protocol

import numpy as np

from .settings import Horizon

EARTH_RADIUS = 6_371_000.0  # metres, the mean radius. geo.KM_PER_DEGREE (111.2) comes from the same
DIRECTIONS = 360
CHUNK = 256  # grid rows worked on at once, to keep memory small


@dataclass(frozen=True)
class Grid:
    """Heights in metres at the centres of a regular latitude-longitude grid. Row 0 is the northernmost.
    NaN means the land there was not loaded, because it cannot matter."""

    z: np.ndarray
    north: float  # latitude of row 0
    west: float  # longitude of column 0
    step: float  # degrees between centres, both ways

    def height(self, lat: float, lon: float) -> float:
        """The height at a point, interpolated between the four nearest centres."""
        y, x = (self.north - lat) / self.step, (lon - self.west) / self.step
        row, column = math.floor(y), math.floor(x)
        corners = self.z[row:row + 2, column:column + 2] if row >= 0 and column >= 0 else np.empty((0, 0))
        if corners.shape != (2, 2) or np.isnan(corners).any():
            raise ValueError(f"No heights around {lat}, {lon}")
        down, right = y - row, x - column
        top = corners[0, 0] * (1 - right) + corners[0, 1] * right
        bottom = corners[1, 0] * (1 - right) + corners[1, 1] * right
        return float(top * (1 - down) + bottom * down)

    def half_diagonal(self) -> float:
        """Metres from a cell's centre to its corner, at the equator: the most it can be anywhere."""
        return math.radians(self.step) * EARTH_RADIUS * math.sqrt(2) / 2


class Terrain(Protocol):
    def fine(self, at: tuple[float, float], km: float) -> Grid:
        """Heights at full detail, reaching at least km from at in every direction."""

    def coarse(self, at: tuple[float, float], km: float) -> Grid:
        """Heights in blocks, each at its highest point, reaching at least km from at. Used beyond the fine distance."""


def effective_radius(setting: Horizon) -> float:
    """Light bends gently towards the ground, so the Earth seems larger: radius / (1 - k), k the refraction coefficient."""
    return EARTH_RADIUS / (1 - setting.refraction)


def sweep(best: np.ndarray, grid: Grid, at: tuple[float, float], eye: float, radius: float,
          beyond: float = 0.0, within: float = math.inf, watch: int | None = None) -> tuple[float, float]:
    """Raise best, in degrees for each direction, to the steepest angle to any cell more than beyond and at most
    within metres away. A cell counts in every direction it covers, as seen from the observer.
    Returns the steepest angle seen in direction `watch`, and the distance in metres of the land that gave it."""
    watched = (-90.0, math.nan)
    lat0, lon0 = math.radians(at[0]), math.radians(at[1])
    rows, columns = grid.z.shape
    dlon = np.radians(grid.west + np.arange(columns) * grid.step) - lon0
    side = math.radians(grid.step) * EARTH_RADIUS  # a cell's height, north to south, in metres
    for start in range(0, rows, CHUNK):
        lat = np.radians(grid.north - np.arange(start, min(rows, start + CHUNK)) * grid.step)[:, None]
        z = grid.z[start:start + CHUNK]
        cos_lat = np.cos(lat)
        # Great-circle distance and starting direction to every cell centre (haversine).
        a = np.sin((lat - lat0) / 2) ** 2 + math.cos(lat0) * cos_lat * np.sin(dlon / 2) ** 2
        distance = 2 * EARTH_RADIUS * np.arcsin(np.sqrt(np.minimum(a, 1.0)))
        keep = (distance > beyond) & (distance <= within) & ~np.isnan(z)
        if not keep.any():
            continue
        distance, height = distance[keep], z[keep]
        cos_lat = np.broadcast_to(cos_lat, keep.shape)[keep]
        sin_dlon, cos_dlon = (np.broadcast_to(f(dlon), keep.shape)[keep] for f in (np.sin, np.cos))
        sin_lat = np.broadcast_to(np.sin(lat), keep.shape)[keep]
        bearing = np.arctan2(sin_dlon * cos_lat, math.cos(lat0) * sin_lat - math.sin(lat0) * cos_lat * cos_dlon)
        direction = np.degrees(bearing) % 360
        # The land drops away below a level line by distance² / 2R over a curved Earth.
        angle = np.degrees(np.arctan2(height - eye - distance ** 2 / (2 * radius), distance))
        # Half the cell's width across the line of sight, as an angle: half its side looking along the grid, half its
        # diagonal looking corner-on. The cell is side · cos(latitude) wide east to west and side tall north to south.
        across = 0.5 * side * (cos_lat * np.abs(np.cos(bearing)) + np.abs(np.sin(bearing)))
        half = np.degrees(np.arctan(across / distance))
        first = np.floor(direction - half + 0.5).astype(np.int64)
        span = np.minimum(np.floor(direction + half + 0.5).astype(np.int64) - first, DIRECTIONS - 1)
        for extra in range(int(span.max()) + 1):
            wide = slice(None) if extra == 0 else span >= extra
            np.maximum.at(best, (first[wide] + extra) % DIRECTIONS, angle[wide])
        if watch is not None:
            covers = (watch - first) % DIRECTIONS <= span
            if covers.any():
                k = int(np.argmax(np.where(covers, angle, -np.inf)))
                if angle[k] > watched[0]:
                    watched = (float(angle[k]), float(distance[k]))
    return watched


def reach(degrees: np.ndarray, eye: float, highest: float, radius: float) -> np.ndarray:
    """For each direction, the distance in metres beyond which no land as high as `highest` could stand above that
    direction's horizon. Land at distance d must be eye + d·tan(angle) + d²/2R high to reach the angle; past the larger
    root of that equals highest, it would need to be higher still."""
    slope = np.tan(np.radians(degrees))
    discriminant = slope ** 2 + 2 * (highest - eye) / radius
    far = radius * (-slope + np.sqrt(np.maximum(discriminant, 0.0)))
    return np.where(discriminant < 0, 0.0, np.maximum(far, 0.0))


@dataclass(frozen=True)
class Profile:
    ground: float  # metres above the geoid, where the observer stands
    degrees: np.ndarray  # one per direction, 0 north, 90 east
    looked_km: float  # how far out land was read: beyond this, nothing could change the profile
    top: int  # the direction with the highest horizon (the first, if several tie)
    top_km: float  # how far away the land is that sets it


def profile(at: tuple[float, float], terrain: Terrain, setting: Horizon) -> Profile:
    radius = effective_radius(setting)
    fine_m = setting.fine_km * 1000
    fine = terrain.fine(at, setting.fine_km)
    ground = fine.height(*at)
    eye = ground + setting.eye_m
    best = np.full(DIRECTIONS, -90.0)
    sweep(best, fine, at, eye, radius, beyond=setting.near_m, within=fine_m)
    needed = reach(best, eye, setting.highest_m, radius)
    looked, coarse = fine_m, None
    if needed.max() > fine_m:
        looked = float(needed.max())
        coarse = terrain.coarse(at, looked / 1000)
        # Blocks whose centres lie just inside the fine distance still reach beyond it, so they count too.
        sweep(best, coarse, at, eye, radius, beyond=fine_m - coarse.half_diagonal())
    # More land can only raise the horizon, and so shorten the distance that matters: what was read was enough.
    if (reach(best, eye, setting.highest_m, radius) > needed + 1e-6).any():
        raise AssertionError(f"The horizon at {at} fell after reading more land")
    # Which land sets the highest point: a second look in that one direction.
    top = int(np.argmax(best))
    spare = best.copy()
    found = [sweep(spare, fine, at, eye, radius, beyond=setting.near_m, within=fine_m, watch=top)]
    if coarse is not None:
        found.append(sweep(spare, coarse, at, eye, radius, beyond=fine_m - coarse.half_diagonal(), watch=top))
    angle, distance = max(found)
    if angle != best[top]:
        raise AssertionError(f"The highest point of the horizon at {at} was not found again")
    return Profile(ground=ground, degrees=best, looked_km=looked / 1000, top=top, top_km=distance / 1000)


def tenths(value: float) -> float:
    """Degrees to 0.1, without a negative zero."""
    rounded = round(float(value), 1)
    return 0.0 if rounded == 0 else rounded
