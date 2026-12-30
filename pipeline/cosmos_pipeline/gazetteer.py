"""Every named place a person might plan a night at, in the six states, to find by name on the phone.

Hills, peaks, viewpoints, forts, lakes, dams, beaches, parks, camp sites, villages and towns from OpenStreetMap,
with every other and local-language name the map gives, the district and state each lies in, and a peak's height.
Searching happens on the phone: what people type never leaves it.

An unpublished destination or a lead is never in it under its name (decision D7): a map place sharing a name with one
is left out when it is that place, by its map record or by lying within sameKm of it. The owner narrowed D7 so in
December 2026: a place elsewhere that only shares the name, a village under a hill or a park by a dam, stays findable.
scripts/hidden-words.mjs gives the list, the same one scripts/check-build.mjs checks the finished site against.

Entries are filed under every word of their names worth searching by, as `bucket` says, so a search loads one file.
src/lib/spot/search.ts files words the same way; a test checks both agree.
"""

import json
import math
import re
import subprocess
import unicodedata
from pathlib import Path

import shapely
from shapely.geometry import shape

from . import osm
from .provenance import Ledger, write_json
from .settings import REPO
from .statemap import WORK, ZONES, _osm_layer, zone_pbf

# What a place is, from its tags, in the order a search prefers them when names tie.
KINDS = (
    ("peak", lambda t: t.get("natural") in ("peak", "volcano")),
    ("hill", lambda t: t.get("natural") in ("hill", "ridge")),
    ("viewpoint", lambda t: t.get("tourism") == "viewpoint"),
    ("fort", lambda t: t.get("historic") in ("fort", "castle")),
    ("camp site", lambda t: t.get("tourism") in ("camp_site", "caravan_site")),
    ("national park", lambda t: t.get("boundary") == "national_park"),
    ("nature reserve", lambda t: t.get("leisure") == "nature_reserve" or t.get("boundary") == "protected_area"),
    ("beach", lambda t: t.get("natural") == "beach"),
    ("lake", lambda t: t.get("natural") == "water" and t.get("water") in (None, "lake", "pond", "lagoon")),
    ("reservoir", lambda t: t.get("water") == "reservoir" or t.get("landuse") == "reservoir"),
    ("dam", lambda t: t.get("waterway") == "dam"),
    ("waterfall", lambda t: t.get("waterway") == "waterfall"),
    ("lighthouse", lambda t: t.get("man_made") == "lighthouse"),
    ("ruins", lambda t: t.get("historic") in ("ruins", "archaeological_site", "monument")),
    ("attraction", lambda t: t.get("tourism") in ("attraction", "picnic_site")),
    ("park", lambda t: t.get("leisure") == "park"),
    ("island", lambda t: t.get("place") in ("island", "islet")),
    ("city", lambda t: t.get("place") == "city"),
    ("town", lambda t: t.get("place") == "town"),
    ("village", lambda t: t.get("place") == "village"),
    ("hamlet", lambda t: t.get("place") in ("hamlet", "isolated_dwelling")),
    ("neighbourhood", lambda t: t.get("place") in ("suburb", "neighbourhood", "quarter", "locality")),
    ("district", lambda t: False),  # added from the district borders, not from tags
)
FILTERS = ("n/natural=peak,hill,volcano", "nw/natural=ridge", "nw/tourism=viewpoint,camp_site,caravan_site,attraction,picnic_site",
           "nwr/historic=fort,castle,ruins,archaeological_site,monument", "nwr/boundary=national_park,protected_area", "nwr/leisure=nature_reserve,park",
           "nwr/natural=beach,water", "nwr/landuse=reservoir", "nw/waterway=dam,waterfall", "nw/man_made=lighthouse",
           "nwr/place=city,town,village,hamlet,isolated_dwelling,suburb,neighbourhood,quarter,locality,island,islet")
NAME_KEYS = ("name", "name:en", "alt_name", "old_name", "official_name", "short_name", "loc_name", "alt_name:en",
             "name:kn", "name:te", "name:ta", "name:ml", "name:mr", "name:hi")
SWAP = {"c": "k", "q": "k", "w": "v", "z": "j"}  # letters people often swap: Scandagiri, Skandagiri; Wayanad, Vayanad


def fold(text: str) -> str:
    """Lower case, accents dropped, only Latin letters and digits."""
    plain = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
    return "".join(ch for ch in plain if ch.isascii() and ch.isalnum())


# Words too common to find a place by. A name made only of them is filed under its first word.
COMMON = frozenset("""sri shri shree the and hill hills betta gudda gutta konda kondalu malai mala lake tank cheruvu kere kunta
    temple mandir gudi fort kota killa dam view point viewpoint park garden village nagar colony beach falls waterfall reserve
    forest national sanctuary wildlife new old road camp site resort peak top island river nadi pond city town east west north
    south upper lower big small cross circle layout extension stage phase block sector main kulam thanda tanda vaka chira
    banda guda kshethra udyan ground water junction area chinna pedda kotha kotta reservoir panchayath agraharam""".split())


def bucket(word: str) -> str:
    """The file a word is in: its first letter, then the first consonant after it, with an h after a consonant and the
    vowels dropped (Bengaluru and Bangalore, Chikmagalur and Chikkamagaluru, Scandagiri and Skandagiri go together).
    A word with no Latin letter goes by its first character, as u and its code in hexadecimal."""
    folded = fold(word)
    if not folded:
        first = unicodedata.normalize("NFC", word.strip())[:1]
        return f"u{ord(first):04x}" if first else "u0000"
    plain = re.sub(r"(?<=[^aeiou])h", "", folded)
    rest = [SWAP.get(ch, ch) for ch in plain[1:] if ch not in "aeiou"]
    return SWAP.get(plain[0], plain[0]) + (rest[0] if rest else "_")


def words(name: str) -> list[str]:
    return [w for w in re.split(r"[\s,./()\-–'’&:;]+", name) if w]


def buckets_of(names: list[str]) -> set[str]:
    """Every file a place goes in: one for each word of its names worth searching by."""
    found = set()
    for name in names:
        parts = words(name)
        useful = [w for w in parts if (len(fold(w)) >= 3 or not fold(w)) and fold(w) not in COMMON]
        for w in useful or parts[:1]:
            found.add(bucket(w))
    return found


def names_of(tags: dict) -> list[str]:
    found = []
    for key in NAME_KEYS:
        for part in (tags.get(key) or "").split(";"):
            part = part.strip()
            if part and part not in found:
                found.append(part)
    return found


def kind_of(tags: dict) -> str | None:
    return next((name for name, test in KINDS if test(tags)), None)


def hidden_places() -> tuple[list[dict], float]:
    """Unpublished destinations and leads, with id, name, position and map record, and sameKm (decision D7)."""
    out = subprocess.run(["node", "scripts/hidden-words.mjs"], cwd=REPO, capture_output=True, text=True, check=True)
    data = json.loads(out.stdout)
    return data["hidden"], data["sameKm"]


def shares_name(names: list[str], hidden: dict) -> bool:
    return any(hidden["id"] in name or hidden["name"] in name for name in names)


def km_between(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    return 2 * 6371.0088 * math.asin(math.sqrt(a))


def is_hidden_place(names: list[str], lat: float, lon: float, record: str | None, hidden: list[dict], same_km: float) -> bool:
    """Whether a map place is a hidden place itself: as src/lib/destinations/leaks.ts isHiddenPlace decides."""
    return any(
        shares_name(names, h) and (h["at"] is None or (record is not None and record == h["osm"])
                                   or km_between(lat, lon, h["at"]["lat"], h["at"]["lon"]) <= same_km)
        for h in hidden
    )


def elevation(tags: dict) -> int | None:
    try:
        value = float((tags.get("ele") or "").replace("m", "").replace(",", "").strip())
    except ValueError:
        return None
    return round(value) if 0 < value <= 3000 else None


def make_places(content: Path, ledger: Ledger) -> None:
    districts = json.loads((WORK / "districts.geojson").read_text())["features"]
    states = json.loads((WORK / "states.geojson").read_text())["features"]
    district_shapes = [shapely.make_valid(shape(d["geometry"])) for d in districts]
    state_shapes = [shapely.make_valid(shape(s["geometry"])) for s in states]
    tree = shapely.STRtree(district_shapes)
    for s in state_shapes:
        shapely.prepare(s)
    table = [[d["properties"]["district"], d["properties"]["state"]] for d in districts]
    table_index = {}
    hidden, same_km = hidden_places()
    dropped = 0

    entries, seen = [], {}
    for zone in ZONES:
        for feature in osm.features(zone_pbf(zone), *FILTERS, name=f"places-{zone}"):
            tags = feature["properties"]
            kind = kind_of(tags)
            names = names_of(tags)
            if not kind or not names:
                continue
            geometry = osm.geometry(feature)
            point = geometry if geometry.geom_type == "Point" else geometry.representative_point() if geometry.geom_type != "LineString" else geometry.interpolate(0.5, normalized=True)
            if is_hidden_place(names, point.y, point.x, feature.get("osm"), hidden, same_km):
                dropped += 1
                continue
            where = None
            for index in tree.query(point):
                if district_shapes[index].covers(point):
                    where = table[index]
                    break
            if where is None:
                state = next((states[i]["properties"]["state"] for i, s in enumerate(state_shapes) if s.covers(point)), None)
                if state is None:
                    continue
                where = ["", state]
            label = tuple(where)
            if label not in table_index:
                table_index[label] = len(table_index)
            lat, lon = round(point.y, 4), round(point.x, 4)
            # The same place drawn twice (a village's point and its outline): keep the first, by name, kind and ~1 km.
            key = (names[0], kind, round(lat, 2), round(lon, 2))
            if key in seen:
                continue
            seen[key] = True
            entries.append([names[0], "|".join(names[1:]), [k for k, _ in KINDS].index(kind), lat, lon, table_index[label], elevation(tags)])

    # Districts, so a vague answer like "somewhere in Coorg" still finds where it means. Each at a point inside it.
    for i, d in enumerate(districts):
        name = d["properties"]["district"]
        label = (name, d["properties"]["state"])
        if label not in table_index:
            table_index[label] = len(table_index)
        if any(shares_name([name, *d["properties"].get("others", [])], h) for h in hidden):
            continue
        point = district_shapes[i].representative_point()
        short_name = name.removesuffix(" District").strip()
        others = list(dict.fromkeys(n for n in (name, *d["properties"].get("others", [])) if n != short_name))
        entries.append([short_name, "|".join(others), [k for k, _ in KINDS].index("district"), round(point.y, 4), round(point.x, 4), table_index[label], None])

    places = content / "places"
    places.mkdir(parents=True, exist_ok=True)
    for old in places.glob("*.json"):
        old.unlink()
    ledger.forget_outputs_under(places)
    buckets: dict[str, list] = {}
    for entry in entries:
        for b in sorted(buckets_of([entry[0], *filter(None, entry[1].split("|"))])):
            buckets.setdefault(b, []).append(entry)
    _osm_layer(ledger)
    for b, items in sorted(buckets.items()):
        path = places / f"{b}.json"
        write_json(path, sorted(items, key=lambda e: (fold(e[0]), e[3], e[4])))
        ledger.output(path)
    path = places / "index.json"
    write_json(path, {
        **ledger.header("openstreetmap-states"),
        "note": "Named places in the six states, to find by name. Each file holds the places with a word in their names that files there. "
                "An entry is [name, other names joined by |, kind, latitude, longitude, district, height in metres or null]. "
                "Map data © OpenStreetMap contributors, ODbL 1.0.",
        "kinds": [k for k, _ in KINDS],
        "filing": {"common": sorted(COMMON), "swap": SWAP, "shortest": 3,
                   "how": "A word is filed under its first letter, then its first consonant after it, both swapped as swap says, after "
                          "folding (lower case, accents dropped, Latin letters and digits only) and dropping each h that follows a consonant. "
                          "Words of fewer than shortest letters and common words are skipped, unless a name has no other. A word with no "
                          "Latin letter is filed as u and the hexadecimal code of its first character."},
        "districts": [list(label) for label, _ in sorted(table_index.items(), key=lambda item: item[1])],
        "files": sorted(buckets),
        "count": len(entries),
        "leftOut": dropped,
        "leftOutWhy": f"Each is an unpublished destination or a lead, by its map record or within {same_km} km of it (decision D7).",
    })
    ledger.output(path)
    ledger.command("places", "uv run python -m cosmos_pipeline.states places",
                   f"{len(entries)} places; {dropped} left out because each is an unpublished destination or lead")
    print(f"{len(entries)} places in {len(buckets)} files; {dropped} left out")
