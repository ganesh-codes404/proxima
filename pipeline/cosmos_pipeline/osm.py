"""OpenStreetMap data: the dated extract from Geofabrik, cut to the region, and the features read from it.

osmium-tool does the reading. Map data © OpenStreetMap contributors, under the ODbL 1.0.
"""

import hashlib
import json
import shutil
import subprocess
import urllib.request
from pathlib import Path

from shapely.geometry import shape

from .provenance import Ledger, sha256_file
from .settings import CACHE, Region

USER_AGENT = "cosmos-pipeline (offline, run by hand)"


def run(*args: str) -> str:
    return subprocess.run(args, check=True, capture_output=True, text=True).stdout


def fetch_extract(region: Region, ledger: Ledger) -> Path:
    """Download the dated extract once, and refuse it unless it matches Geofabrik's published checksum."""
    folder = CACHE / "downloads"
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / region.extract_name
    if not path.exists() or md5_file(path) != region.extract_md5:
        partial = path.with_suffix(".part")
        request = urllib.request.Request(region.extract_url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(request) as response, open(partial, "wb") as file:
            shutil.copyfileobj(response, file, 1 << 20)
        if md5_file(partial) != region.extract_md5:
            partial.unlink()
            raise RuntimeError(f"{region.extract_name} does not match the checksum Geofabrik publishes")
        partial.rename(path)
    ledger.layer(
        "roads",
        source="OpenStreetMap contributors, extract by Geofabrik",
        url=region.extract_url,
        version=data_date(path),
        licence="ODbL 1.0",
        checksum=sha256_file(path),
        note=f"MD5 {region.extract_md5}, as published by Geofabrik",
    )
    return path


def md5_file(path: Path) -> str:
    digest = hashlib.md5()
    with open(path, "rb") as file:
        for block in iter(lambda: file.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def data_date(path: Path) -> str:
    """The time the map data runs up to, from the file's own header."""
    return run("osmium", "fileinfo", "-g", "header.option.osmosis_replication_timestamp", str(path)).strip()


def clip(region: Region, extract: Path, ledger: Ledger) -> Path:
    box = region.clip
    out = CACHE / "extract" / f"{region.id}.osm.pbf"
    stamp = out.with_suffix(".source")
    wanted = f"{sha256_file(extract)} {box}"
    if out.exists() and stamp.exists() and stamp.read_text() == wanted:
        return out
    out.parent.mkdir(parents=True, exist_ok=True)
    bbox = f"{box['west']},{box['south']},{box['east']},{box['north']}"
    command = ["osmium", "extract", "--bbox", bbox, "--strategy", "complete_ways", "--overwrite", "-o", str(out), str(extract)]
    run(*command)
    stamp.write_text(wanted)
    ledger.command("clip", " ".join(command).replace(str(CACHE), "pipeline/cache"))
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
