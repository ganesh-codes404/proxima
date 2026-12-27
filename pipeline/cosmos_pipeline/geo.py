"""Distances and a flat map around one city. At the size of a region no projection library is needed."""

import math

# The same formula as kmBetween in src/lib/core/location.ts, so a pair the pipeline accepts
# as far enough apart is accepted by the app's own rule too.
KM_PER_DEGREE = 111.2


def km_between(a: tuple[float, float], b: tuple[float, float]) -> float:
    """Kilometres between two (lat, lon) points, treating a small area as flat."""
    shrink = math.cos(math.radians((a[0] + b[0]) / 2))
    return KM_PER_DEGREE * math.hypot(a[0] - b[0], (a[1] - b[1]) * shrink)


class Flat:
    """Kilometres east and north of a centre point. Within about 60 km of it, distances are off by well under 1 per cent."""

    def __init__(self, lat: float, lon: float):
        self.lat, self.lon = lat, lon
        self.shrink = math.cos(math.radians(lat))

    def xy(self, lat: float, lon: float) -> tuple[float, float]:
        return ((lon - self.lon) * KM_PER_DEGREE * self.shrink, (lat - self.lat) * KM_PER_DEGREE)

    def latlon(self, x: float, y: float) -> tuple[float, float]:
        return (self.lat + y / KM_PER_DEGREE, self.lon + x / (KM_PER_DEGREE * self.shrink))


def box_around(points: list[tuple[float, float]], margin_km: float, step: float = 0.1) -> dict[str, float]:
    """The smallest box around (lat, lon) points, widened by a margin and rounded outward to a tidy step."""
    lats = [lat for lat, _ in points]
    lons = [lon for _, lon in points]
    middle = (min(lats) + max(lats)) / 2
    dlat = margin_km / KM_PER_DEGREE
    dlon = margin_km / (KM_PER_DEGREE * math.cos(math.radians(middle)))
    down = lambda v: round(math.floor(v / step + 1e-9) * step, 6)
    up = lambda v: round(math.ceil(v / step - 1e-9) * step, 6)
    return {
        "west": down(min(lons) - dlon),
        "south": down(min(lats) - dlat),
        "east": up(max(lons) + dlon),
        "north": up(max(lats) + dlat),
    }


def to_flat(flat: Flat, geometry):
    """A shapely geometry in (lon, lat) moved to flat kilometres around the centre."""
    import numpy as np
    import shapely

    def move(coords):
        return np.column_stack([(coords[:, 0] - flat.lon) * KM_PER_DEGREE * flat.shrink, (coords[:, 1] - flat.lat) * KM_PER_DEGREE])

    return shapely.transform(geometry, move)


def from_flat(flat: Flat, geometry):
    import numpy as np
    import shapely

    def move(coords):
        return np.column_stack([flat.lon + coords[:, 0] / (KM_PER_DEGREE * flat.shrink), flat.lat + coords[:, 1] / KM_PER_DEGREE])

    return shapely.transform(geometry, move)
