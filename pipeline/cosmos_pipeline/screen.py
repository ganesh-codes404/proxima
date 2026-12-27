"""The protected-area screen: is a place inside, or close to, land the map marks as protected, military or reserved forest?

Areas come from OpenStreetMap alone (decision D9: no WDPA). People draw these boundaries by hand, from notifications
and old maps, so they are often approximate and some areas are missing. A flag is a question for a person to answer,
never a decision, and no flag never means a place is outside every protected area. See docs/CITY_INTELLIGENCE.md
section 7.

Inside a national park, sanctuary, tiger, conservation or community reserve, a reserved forest, or a protected area
of unknown kind, a place is flagged "restricted unless an official stay", the words decided in CITY_INTELLIGENCE.md.
Official stays inside sanctuaries are flagged too: the flag says what to ask, not that the place is wrong. Military
land is flagged at every place, and map candidates on it are left out. Eco-sensitive zones, biodiversity heritage
sites, corridors and sacred land are noted only: being inside one is a reason to ask about rules, not a restriction.
"""

import re
from dataclasses import dataclass
from pathlib import Path

import shapely
from shapely import STRtree
from shapely.geometry import Point
from shapely.geometry.base import BaseGeometry

from . import osm
from .geo import Flat, KM_PER_DEGREE, to_flat

RESTRICTED = "restricted unless an official stay"
FOREST = "reserved or state forest"  # the map uses both names, so the screen treats them alike

# The tags that bring an area into the screen. A relation's member ways come out of osmium too, with their own tags
# (an islet, bare rock), so each area is classified by its own tags and anything else is dropped.
FILTERS = ("wr/boundary=protected_area,national_park", "wr/leisure=nature_reserve", "wr/landuse=military", "wr/military",
           "wr/landuse=forest", "wr/natural=wood", "wr/boundary=forest")

RESERVED_FOREST = re.compile(r"\b(reserved?|state)\s+forests?\b|\bR\.?\s?F\.?$", re.IGNORECASE)


@dataclass(frozen=True)
class Area:
    osm: str
    name: str | None
    kind: str
    restricts: bool  # inside means "restricted unless an official stay", or military
    shape: BaseGeometry


def kind_of(tags: dict) -> tuple[str, bool] | None:
    """What the map says an area is, from its own tags, and whether being inside restricts a visit. None if not screened."""
    name = (tags.get("name") or tags.get("name:en") or "").lower()
    title = (tags.get("protection_title") or "").lower()
    words = f"{title} {name}"
    if tags.get("landuse") == "military" or tags.get("military"):
        return "military land", True
    protected = tags.get("boundary") in ("protected_area", "national_park") or tags.get("leisure") == "nature_reserve"
    if not protected:
        if tags.get("landuse") == "forest" or tags.get("natural") == "wood" or tags.get("boundary") == "forest":
            return (FOREST, True) if RESERVED_FOREST.search(tags.get("name") or "") else None
        return None
    klass = tags.get("protect_class", "")
    if re.search(r"eco[- ]?sensitive|\besz\b", words):
        return "eco-sensitive zone", False
    if "biodiversity heritage" in words:
        return "biodiversity heritage site", False
    if "corridor" in words:
        return "wildlife corridor", False
    if klass.isdigit() and 11 <= int(klass) <= 29:  # resource and social protection: water, soil, sacred or cultural land
        return "land protected for water, soil or worship", False
    if "tiger reserve" in words:
        return "tiger reserve", True
    if tags.get("boundary") == "national_park" or "national park" in words or klass == "2":
        return "national park", True
    if "conservation reserve" in words:
        return "conservation reserve", True
    if "community reserve" in words:
        return "community reserve", True
    if "bird sanctuary" in words:
        return "bird sanctuary", True
    if "sanctuary" in words or re.search(r"\bwls\b", words) or klass == "4":
        return "wildlife sanctuary", True
    if RESERVED_FOREST.search(words):
        return FOREST, True
    return "protected area of unknown kind", True


def load_areas(pbf: Path) -> list[Area]:
    areas = []
    for feature in osm.features(pbf, *FILTERS, name="screen", kinds="polygon"):
        found = kind_of(feature["properties"])
        if found:
            shape = shapely.make_valid(osm.geometry(feature))
            areas.append(Area(feature["osm"], feature["properties"].get("name"), *found, shape))
    return sorted(areas, key=lambda area: area.osm)


class Screen:
    def __init__(self, areas: list[Area], near_km: float):
        self.areas, self.near_km = areas, near_km
        self.tree = STRtree([area.shape for area in areas])

    def flags(self, lat: float, lon: float) -> list[dict]:
        """Every area the place is inside, and every restricting one whose edge is within near_km. Nearest first."""
        point = Point(lon, lat)
        reach = self.near_km / (KM_PER_DEGREE * Flat(lat, lon).shrink)  # degrees of longitude: wider than degrees of latitude
        found = []
        for index in sorted(self.tree.query(point.buffer(reach, quad_segs=4))):
            area = self.areas[index]
            inside = area.shape.covers(point)
            if not inside and not area.restricts:
                continue
            flat = Flat(lat, lon)
            edge = to_flat(flat, area.shape).boundary.distance(Point(0, 0))
            if not inside and edge > self.near_km:
                continue
            found.append({"osm": area.osm, "name": area.name, "kind": area.kind, "inside": inside, "restricts": area.restricts,
                          "edgeKm": round(edge, 2)})
        return sorted(found, key=lambda flag: (not flag["inside"], flag["edgeKm"], flag["osm"]))


def a(kind: str) -> str:
    """The kind with its article: "a national park", "an eco-sensitive zone", "military land"."""
    if kind.endswith(" land"):
        return kind
    return f"{'an' if kind[0] in 'aeiou' else 'a'} {kind}"


def words(flag: dict) -> str:
    """One flag in plain words, for the review sheet."""
    called = flag["name"] or "unnamed land"
    record = f"[{flag['osm']}](https://www.openstreetmap.org/{flag['osm']})"
    if flag["kind"] == "military land":
        where = "Inside" if flag["inside"] else f"{flag['edgeKm']:g} km from the edge of"
        return f"{where} {called} ({record}), which the map marks as military land. Never suggest it without written permission."
    if flag["inside"] and flag["restricts"]:
        return f"Inside {called} ({record}), which the map marks as {a(flag['kind'])}: {RESTRICTED}."
    if flag["inside"]:
        return f"Inside {called} ({record}), which the map marks as {a(flag['kind'])}. Ask whether visitors have rules to follow at night."
    return (f"{flag['edgeKm']:g} km from the edge of {called} ({record}), {a(flag['kind'])}. Map boundaries are approximate: "
            f"ask whether the place is inside.")
