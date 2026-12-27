"""Starting neighbourhoods: the places people set out from.

The method, from docs/CITY_INTELLIGENCE.md section 3:

1. The built-up area is land OpenStreetMap marks as homes, offices, shops or industry, with
   patches joined where they lie close together. Only the part that contains the city's point is kept,
   so nearby towns stay out.
2. Every named place tagged suburb, quarter or neighbourhood inside it is a candidate, and so is
   every village or hamlet the city has grown around.
3. Each candidate is moved to the nearest road a car can use. Valhalla does this, outside this module.
4. Candidates are taken in a fixed order: places with a Wikidata or Wikipedia link first, then
   suburbs, quarters, neighbourhoods, villages and hamlets, nearer the centre first. Each is kept only if it is far enough from every one kept before it.

Everything here works on plain values, so the tests need no map data.
"""

import math
import re
import unicodedata
from dataclasses import dataclass

import numpy as np
from shapely import Geometry, MultiPolygon, Point, Polygon, contains_xy, unary_union

from .geo import Flat, km_between

PLACE_ORDER = ("suburb", "quarter", "neighbourhood", "village", "hamlet")


@dataclass(frozen=True)
class Candidate:
    osm: str  # such as "node/245690012"
    name: str
    place: str  # one of PLACE_ORDER
    at: tuple[float, float]  # (lat, lon)
    known: bool = False  # has a Wikidata or Wikipedia link in OpenStreetMap, a sign that people know the name


def built_up_area(patches: list[Geometry], inside: tuple[float, float], join_km: float) -> Geometry:
    """Join patches of built-up land (in flat kilometres) and keep the piece that contains `inside`."""
    if not patches:
        raise ValueError("No built-up land was found")
    joined = unary_union(patches).buffer(join_km, quad_segs=4)
    pieces = list(joined.geoms) if isinstance(joined, MultiPolygon) else [joined]
    city = next((piece for piece in pieces if piece.contains(Point(inside))), None)
    if city is None:
        raise ValueError("The city's point is not inside any built-up land")
    # Undo the widening. Gaps narrower than twice the joining distance stay filled.
    return city.buffer(-join_km, quad_segs=4)


def in_order(candidates: list[Candidate], centre: tuple[float, float]) -> list[Candidate]:
    """Well-known places first, then by kind of place, then nearer the centre. The map record breaks ties."""
    return sorted(candidates, key=lambda c: (not c.known, PLACE_ORDER.index(c.place), km_between(c.at, centre), c.osm))


def needs_a_look(name: str, names: list[str]) -> str:
    """Why a person should look closely at a name, or an empty string."""
    if names.count(name) > 1:
        return "Same name as another starting point"
    if re.match(r"(sector|phase|stage|block|zone)\b", name, re.I) or len(name) < 4:
        return "Name alone may not say where this is"
    return ""


def thin(candidates: list[Candidate], spacing_km: float) -> list[Candidate]:
    """Keep each candidate, in the order given, only if it is at least `spacing_km` from all kept so far."""
    kept: list[Candidate] = []
    for candidate in candidates:
        if all(km_between(candidate.at, other.at) >= spacing_km for other in kept):
            kept.append(candidate)
    return kept


def slug(name: str) -> str:
    plain = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", plain.lower()).strip("-")


def ids_for(candidates: list[Candidate]) -> list[str]:
    """Readable ids from names. Two places with the same name get -2, -3 and so on, in order."""
    seen: dict[str, int] = {}
    ids = []
    for candidate in candidates:
        base = slug(candidate.name) or f"{candidate.place}-{candidate.osm.split('/')[1]}"
        seen[base] = seen.get(base, 0) + 1
        ids.append(base if seen[base] == 1 else f"{base}-{seen[base]}")
    return ids


def group_of(flat: Flat, at: tuple[float, float], group_km: float) -> str:
    """A square of the given size, with the city's point at the middle of square n0e0."""
    x, y = flat.xy(*at)
    col, row = math.floor(x / group_km + 0.5), math.floor(y / group_km + 0.5)
    return f"{'n' if row >= 0 else 's'}{abs(row)}{'e' if col >= 0 else 'w'}{abs(col)}"


def coverage(area: Geometry, points: list[tuple[float, float]], km: float) -> float:
    """The share of the area (flat km) within `km` of a point (flat km)."""
    near = unary_union([Point(p).buffer(km, quad_segs=16) for p in points])
    return area.intersection(near).area / area.area


def farthest(area: Geometry, points: list[tuple[float, float]], step_km: float = 0.25) -> float:
    """The longest distance, in km, from anywhere in the area to its nearest point, sampled on a grid."""
    west, south, east, north = area.bounds
    xs, ys = np.meshgrid(np.arange(west, east, step_km), np.arange(south, north, step_km))
    grid = np.column_stack([xs.ravel(), ys.ravel()])
    grid = grid[contains_xy(area, grid[:, 0], grid[:, 1])]
    # The far corners of an area lie on its outline, which a grid can miss, so the outline's own points are measured too.
    outline = np.array([xy for polygon in polygons_only(area) for ring in [polygon.exterior, *polygon.interiors] for xy in ring.coords])
    grid = np.vstack([grid, outline]) if len(outline) else grid
    if len(grid) == 0:
        return 0.0
    targets = np.array(points)
    nearest = np.full(len(grid), np.inf)
    for target in targets:
        nearest = np.minimum(nearest, np.hypot(grid[:, 0] - target[0], grid[:, 1] - target[1]))
    return float(nearest.max())


def polygons_only(geometry: Geometry) -> list[Polygon]:
    if isinstance(geometry, Polygon):
        return [geometry]
    if isinstance(geometry, MultiPolygon):
        return list(geometry.geoms)
    return [part for part in getattr(geometry, "geoms", []) if isinstance(part, Polygon)]
