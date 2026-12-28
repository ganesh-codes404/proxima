"""Region settings, read from pipeline/regions/<id>.toml, and the folders the pipeline uses."""

import json
import re
import tomllib
from dataclasses import dataclass
from pathlib import Path

PIPELINE = Path(__file__).resolve().parent.parent
REPO = PIPELINE.parent
CACHE = PIPELINE / "cache"  # downloads and routing tiles: large, ignored by Git, rebuilt from provenance.json


@dataclass(frozen=True)
class Mode:
    costing: str
    top_speed: int

    def request(self) -> dict:
        return {"costing": self.costing, "costing_options": {self.costing: {"top_speed": self.top_speed}}}


# How a lead was found, and what kind of place it is: docs/CITY_INTELLIGENCE.md section 7.
FOUND = ("official stay", "observatory", "tourism department", "astronomy club", "map")
KINDS = ("state-run stay", "camp", "observatory", "viewpoint", "private stay", "public open space")


@dataclass(frozen=True)
class Extract:
    """One of Geofabrik's dated extracts. A region near a state border may need several, merged after cutting."""

    url: str
    md5: str  # as Geofabrik publishes it beside the file

    @property
    def name(self) -> str:
        return self.url.rsplit("/", 1)[1]


@dataclass(frozen=True)
class Lead:
    id: str
    name: str
    source: str
    osm: str | None  # None until a map record is found; such a lead gets no travel times unless it has `at`
    found: str = "official stay"  # one of FOUND
    kind: str = "state-run stay"  # one of KINDS
    read: str = ""  # the day the source was read, as YYYY-MM-DD
    says: str = ""  # what the source says, in a sentence or two. Only what it says: nothing it does not
    at: tuple[float, float] | None = None  # (lat, lon), for a place with no map record: a draft's own position


@dataclass(frozen=True)
class Club:
    """People who could help: astronomy clubs, which know where they observe. Contacts, never places."""

    name: str
    url: str
    read: str
    says: str
    ask: str


@dataclass(frozen=True)
class Screen:
    """How leads and map candidates are screened. See [screen] in the region file."""

    near_km: float
    darkest_band: int
    same_place_m: float


@dataclass(frozen=True)
class Change:
    """How the change in satellite light since the atlas is measured. See [darkness.change] in the region file."""

    from_year: int
    to_year: int
    falloff: float
    near_km: float
    reach_km: float
    rise: float
    coverage: float


@dataclass(frozen=True)
class Horizon:
    """How horizons are worked out. See [horizon] in the region file."""

    eye_m: float
    near_m: float
    fine_km: float
    refraction: float
    highest_m: float


@dataclass(frozen=True)
class Region:
    id: str
    reference: tuple[float, float]
    extracts: tuple[Extract, ...]
    clip: dict[str, float]
    places: tuple[str, ...]
    spacing_km: float
    built_up: tuple[str, ...]
    join_km: float
    search_km: float
    group_km: float
    coverage_km: float
    minutes: tuple[int, ...]
    extent_minutes: int
    extent_margin_km: float
    generalize_m: float
    speed_limits: dict[str, str]
    modes: dict[str, Mode]
    compare: dict[str, Mode]
    leads: tuple[Lead, ...]
    zooms: tuple[int, int]
    change: Change
    horizon: Horizon
    screen: Screen
    clubs: tuple[Club, ...]

    @property
    def content(self) -> Path:
        """Generated data the app may use, committed with its provenance."""
        return REPO / "src" / "content" / "regions" / self.id

    @property
    def research(self) -> Path:
        """Generated data about leads. Never read by the app."""
        return REPO / "research" / "generated" / self.id


def load(region_id: str, folder: Path = PIPELINE / "regions") -> Region:
    with open(folder / f"{region_id}.toml", "rb") as file:
        raw = tomllib.load(file)
    origins, travel, extract = raw["origins"], raw["travel"], raw["extract"]
    if raw["id"] != region_id:
        raise ValueError(f"{region_id}.toml says its id is {raw['id']}")
    return Region(
        id=raw["id"],
        reference=(raw["reference"]["lat"], raw["reference"]["lon"]),
        extracts=tuple(Extract(**part) for part in extract.get("parts") or [{"url": extract["url"], "md5": extract["md5"]}]),
        clip=extract["clip"],
        places=tuple(origins["places"]),
        spacing_km=origins["spacing_km"],
        built_up=tuple(origins["built_up"]),
        join_km=origins["join_km"],
        search_km=origins["search_km"],
        group_km=origins["group_km"],
        coverage_km=origins["coverage_km"],
        minutes=tuple(travel["minutes"]),
        extent_minutes=travel["extent_minutes"],
        extent_margin_km=travel["extent_margin_km"],
        generalize_m=travel["generalize_m"],
        speed_limits=travel["speed_limits"],
        modes={name: Mode(**mode) for name, mode in travel["modes"].items()},
        compare={name: Mode(**mode) for name, mode in travel.get("compare", {}).items()},
        leads=tuple(lead(l) for l in raw.get("leads", [])),
        zooms=tuple(raw["darkness"]["zooms"]),
        change=Change(**raw["darkness"]["change"]),
        horizon=Horizon(**raw["horizon"]),
        screen=Screen(**raw["screen"]),
        clubs=tuple(Club(**club) for club in raw.get("clubs", [])),
    )


def lead(raw: dict) -> Lead:
    at = raw.get("at")
    found = Lead(**{"osm": None, **raw, "at": None if at is None else (at["lat"], at["lon"])})
    if found.osm and found.at:
        raise ValueError(f"{found.id}: give a map record or a position, not both")
    if found.found not in FOUND or found.kind not in KINDS:
        raise ValueError(f"{found.id}: found must be one of {FOUND}, and kind one of {KINDS}")
    return found


PUBLISHED = PIPELINE / "regions" / "published.json"
ID = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")


def published(region_id: str, path: Path = PUBLISHED) -> dict[str, tuple[float, float]]:
    """Where each published destination in the region is, from the list `npm run published-places` makes from the records.

    Only these get darkness, a horizon and trips in the region's data (decision D7). Drafts are never listed.
    """
    found = {}
    for key, place in json.loads(path.read_text())["places"].items():
        lat, lon = place["lat"], place["lon"]
        if not ID.match(key) or not all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in (lat, lon)) \
                or not (-90 <= lat <= 90 and -180 <= lon <= 180):
            raise ValueError(f"{path.name}: {key} needs an id of lowercase words and a position")
        if place["region"] == region_id:
            found[key] = (lat, lon)
    return found
