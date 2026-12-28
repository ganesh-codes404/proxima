"""OpenStreetMap data: the dated extract from Geofabrik, cut to the region, and the features read from it.

osmium-tool does the reading. Map data © OpenStreetMap contributors, under the ODbL 1.0.
"""

import hashlib
import json
import shutil
import subprocess
import urllib.request
from pathlib import Path

import shapely
from shapely.geometry import shape

from .provenance import Ledger, sha256_file
from .settings import CACHE, Extract, Region

USER_AGENT = "cosmos-pipeline (offline, run by hand)"


def run(*args: str) -> str:
    return subprocess.run(args, check=True, capture_output=True, text=True).stdout


def fetch(extract: Extract) -> Path:
    """Download a dated extract once, and refuse it unless it matches Geofabrik's published checksum."""
    folder = CACHE / "downloads"
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / extract.name
    if not path.exists() or md5_file(path) != extract.md5:
        partial = path.with_suffix(".part")
        request = urllib.request.Request(extract.url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(request) as response, open(partial, "wb") as file:
            shutil.copyfileobj(response, file, 1 << 20)
        if md5_file(partial) != extract.md5:
            partial.unlink()
            raise RuntimeError(f"{extract.name} does not match the checksum Geofabrik publishes")
        partial.rename(path)
    return path


INDEX = "https://download.geofabrik.de/asia/india.html"  # lists every Indian extract


def outline_url(extract: Extract) -> str:
    """Geofabrik's outline of what an extract covers, a .poly file beside the extract's folder."""
    folder = extract.url.rsplit("/", 1)[0]
    return f"{folder}.poly"


def read_poly(text: str) -> shapely.Geometry:
    """An osmosis .poly outline: a name, then rings of "longitude latitude" lines, each ending with END. A ring whose
    name starts with ! is a hole in the ring before it."""
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    shells: list[list] = []
    i = 1
    while i < len(lines) and lines[i] != "END":
        hole, ring = lines[i].startswith("!"), []
        i += 1
        while lines[i] != "END":
            lon, lat = map(float, lines[i].split()[:2])
            ring.append((lon, lat))
            i += 1
        i += 1
        if hole:
            shells[-1].append(ring)
        else:
            shells.append([ring])
    if not shells:
        raise ValueError("The outline has no rings")
    return shapely.union_all([shapely.Polygon(rings[0], rings[1:]) for rings in shells])


def outlines(region: Region) -> tuple[shapely.Geometry, list[str]]:
    """What the region's extracts cover together, and a line for each outline: where it came from and its checksum."""
    found, notes = [], []
    for extract in region.extracts:
        url = outline_url(extract)
        path = CACHE / "downloads" / url.rsplit("/", 1)[1]
        if not path.exists():
            request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(request) as response:
                path.write_bytes(response.read())
        found.append(read_poly(path.read_text()))
        notes.append(f"{url} {sha256_file(path)}")
    return shapely.union_all(found), notes


def fetch_extracts(region: Region, ledger: Ledger) -> list[Path]:
    paths = [fetch(extract) for extract in region.extracts]
    if len(paths) == 1:
        extract, path = region.extracts[0], paths[0]
        ledger.layer("roads", source="OpenStreetMap contributors, extract by Geofabrik", url=extract.url, version=data_date(path),
                     licence="ODbL 1.0", checksum=sha256_file(path), note=f"MD5 {extract.md5}, as published by Geofabrik")
        return paths
    dates = sorted({data_date(path) for path in paths})
    sums = [sha256_file(path) for path in paths]
    ledger.layer(
        "roads",
        source="OpenStreetMap contributors, extracts by Geofabrik, merged",
        url=INDEX,
        version=" and ".join(dates),
        licence="ODbL 1.0",
        checksum="sha256:" + hashlib.sha256("".join(sums).encode()).hexdigest(),
        note="The checksum is of the extracts' own checksums, in this order: "
             + "; ".join(f"{e.url} (MD5 {e.md5}, as published by Geofabrik) {s}" for e, s in zip(region.extracts, sums)),
    )
    return paths


def md5_file(path: Path) -> str:
    digest = hashlib.md5()
    with open(path, "rb") as file:
        for block in iter(lambda: file.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def data_date(path: Path) -> str:
    """The time the map data runs up to, from the file's own header."""
    return run("osmium", "fileinfo", "-g", "header.option.osmosis_replication_timestamp", str(path)).strip()


def clip(region: Region, extracts: list[Path], ledger: Ledger) -> Path:
    """Cut each extract to the region's box. Several are then merged: objects in both, along a border, count once."""
    box = region.clip
    out = CACHE / "extract" / f"{region.id}.osm.pbf"
    stamp = out.with_suffix(".source")
    wanted = f"{' '.join(sha256_file(path) for path in extracts)} {box}"
    if out.exists() and stamp.exists() and stamp.read_text() == wanted:
        return out
    out.parent.mkdir(parents=True, exist_ok=True)
    bbox = f"{box['west']},{box['south']},{box['east']},{box['north']}"
    pieces = [out] if len(extracts) == 1 else [out.with_name(f"{region.id}-{path.stem.split('.')[0]}.osm.pbf") for path in extracts]
    commands = [["osmium", "extract", "--bbox", bbox, "--strategy", "complete_ways", "--overwrite", "-o", str(piece), str(path)]
                for piece, path in zip(pieces, extracts)]
    if len(extracts) > 1:
        commands.append(["osmium", "merge", "--overwrite", "-o", str(out), *map(str, pieces)])
    for command in commands:
        run(*command)
    stamp.write_text(wanted)
    ledger.command("clip", *(" ".join(command).replace(str(CACHE), "pipeline/cache") for command in commands))
    return out


def features(pbf: Path, *filters: str, name: str, kinds: str = "point,linestring,polygon") -> list[dict]:
    """Features matching osmium tag filters, as GeoJSON with their OpenStreetMap type and id."""
    folder = CACHE / "features"
    folder.mkdir(parents=True, exist_ok=True)
    picked, exported = folder / f"{name}.osm.pbf", folder / f"{name}.geojsonseq"
    run("osmium", "tags-filter", "--overwrite", "-o", str(picked), str(pbf), *filters)
    run("osmium", "export", "--overwrite", "-f", "geojsonseq", "-a", "type,id", "-x", "print_record_separator=false",
        f"--geometry-types={kinds}", "-o", str(exported), str(picked))
    found = []
    with open(exported) as file:
        for line in file:
            feature = json.loads(line)
            props = feature["properties"]
            feature["osm"] = f"{props.pop('@type')}/{props.pop('@id')}"
            found.append(feature)
    return found


def geometry(feature: dict):
    return shape(feature["geometry"])


def by_id(pbf: Path, ids: list[str], name: str) -> dict[str, dict]:
    """Features for the given records, such as "node/123", keyed by record."""
    folder = CACHE / "features"
    folder.mkdir(parents=True, exist_ok=True)
    picked = folder / f"{name}.osm.pbf"
    run("osmium", "getid", "--overwrite", "-r", "-o", str(picked), str(pbf), *(i.replace("node/", "n").replace("way/", "w").replace("relation/", "r") for i in ids))
    exported = folder / f"{name}.geojsonseq"
    run("osmium", "export", "--overwrite", "-f", "geojsonseq", "-a", "type,id", "-x", "print_record_separator=false", "-o", str(exported), str(picked))
    found: dict[str, dict] = {}
    with open(exported) as file:
        for line in file:
            feature = json.loads(line)
            props = feature["properties"]
            key = f"{props.pop('@type')}/{props.pop('@id')}"
            # A closed way is exported as an area; keep that over its outline.
            if key in ids and (key not in found or feature["geometry"]["type"].endswith("Polygon")):
                found[key] = feature
    return found
