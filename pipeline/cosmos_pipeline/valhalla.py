"""Valhalla, the open-source router (MIT licence), run on this computer in a container (decision D3).

The container reads and writes only pipeline/cache, which Colima shares with it at /data.
The server listens on this computer only, and is stopped when the run ends.
"""

import json
import subprocess
import time
import urllib.error
import urllib.request
from pathlib import Path

from .provenance import Ledger, sha256_file
from .settings import CACHE

IMAGE = "ghcr.io/valhalla/valhalla:3.9.3"
CONTAINER = "cosmos-valhalla"
PORT = 8002
THREADS = 8

# Our changes to Valhalla's defaults. Everything else stays as Valhalla ships it.
LIMITS = {
    ("isochrone", "max_contours"): 12,  # default 4: we need 15-minute steps to 3 hours
    ("isochrone", "max_time_contour"): 180,  # default 120 minutes
    ("auto", "max_matrix_distance"): 500_000.0,  # metres; default 400 km
    ("motorcycle", "max_matrix_distance"): 500_000.0,  # default 200 km, too short for the furthest leads
    ("motor_scooter", "max_matrix_distance"): 500_000.0,
}


def docker(*args: str, capture: bool = True) -> str:
    result = subprocess.run(["docker", *args], check=True, capture_output=capture, text=True)
    return result.stdout if capture else ""


def image_digest() -> str:
    return docker("image", "inspect", IMAGE, "--format", "{{index .RepoDigests 0}}").strip().split("@")[1]


def in_container(*command: str) -> list[str]:
    return ["run", "--rm", "-v", f"{CACHE}:/data", IMAGE, "sh", "-c", " ".join(command)]


def folder(region_id: str) -> Path:
    """Each region's own routing tiles and settings, so building one region never overwrites another's."""
    return CACHE / "valhalla" / region_id


def write_config(region_id: str) -> Path:
    config = json.loads(docker("run", "--rm", IMAGE, "valhalla_build_config"))
    mjolnir = config["mjolnir"]
    base = f"/data/valhalla/{region_id}"
    mjolnir.update({
        "tile_dir": f"{base}/tiles",
        "tile_extract": f"{base}/tiles.tar",
        "admin": f"{base}/admins.sqlite",
        "timezone": f"{base}/timezones.sqlite",
        "concurrency": THREADS,
    })
    for (section, key), value in LIMITS.items():
        config["service_limits"][section][key] = value
    path = folder(region_id) / "valhalla.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(config, indent=1, sort_keys=True) + "\n")
    return path


def built_from(pbf: Path) -> str:
    """What the tiles depend on: the router's image, the map data and our limits. Not the file paths."""
    return f"{IMAGE}@{image_digest()} {sha256_file(pbf)} {json.dumps(sorted((f'{s}.{k}', v) for (s, k), v in LIMITS.items()))}"


def build(region_id: str, pbf: Path, ledger: Ledger) -> None:
    """Time zones, country borders and routing tiles. Skipped when the inputs have not changed."""
    write_config(region_id)
    stamp = folder(region_id) / "built-from"
    wanted = built_from(pbf)
    inside = f"/data/{pbf.relative_to(CACHE)}"
    base = f"/data/valhalla/{region_id}"
    steps = [
        f"valhalla_build_timezones > {base}/timezones.sqlite",
        f"valhalla_build_admins -c {base}/valhalla.json {inside}",
        f"valhalla_build_tiles -c {base}/valhalla.json {inside}",
        f"valhalla_build_extract -c {base}/valhalla.json --overwrite",
    ]
    if not (stamp.exists() and stamp.read_text() == wanted):
        for step in steps:
            docker(*in_container(step), capture=False)
        stamp.write_text(wanted)
    ledger.command("tiles", *(f"docker run {IMAGE} {step}" for step in steps))
    ledger.layer(
        "routing",
        source="Valhalla 3.9.3, run on this computer",
        url="https://github.com/valhalla/valhalla",
        version="3.9.3",
        licence="MIT",
        checksum=image_digest(),
        note="Container image digest. Limits changed from the defaults: " + ", ".join(f"{s}.{k}={v}" for (s, k), v in LIMITS.items()),
    )


def serve(region_id: str) -> "Client":
    stop()
    docker("run", "-d", "--name", CONTAINER, "-p", f"127.0.0.1:{PORT}:8002", "-v", f"{CACHE}:/data", IMAGE,
           "valhalla_service", f"/data/valhalla/{region_id}/valhalla.json", str(THREADS))
    client = Client()
    for _ in range(120):
        try:
            client.get("status")
            return client
        except (urllib.error.URLError, ConnectionError):
            time.sleep(0.5)
    raise RuntimeError("Valhalla did not start within a minute")


def stop() -> None:
    """Stops and removes only our own container, by name."""
    subprocess.run(["docker", "rm", "-f", CONTAINER], capture_output=True)


class RoutingError(Exception):
    pass


class Client:
    def __init__(self, base: str = f"http://127.0.0.1:{PORT}"):
        self.base = base

    def get(self, action: str) -> dict:
        with urllib.request.urlopen(f"{self.base}/{action}", timeout=10) as response:
            return json.load(response)

    def post(self, action: str, body: dict) -> dict:
        request = urllib.request.Request(f"{self.base}/{action}", data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(request, timeout=600) as response:
                return json.load(response)
        except urllib.error.HTTPError as error:
            detail = error.read().decode(errors="replace")
            raise RoutingError(f"{action}: {error.code} {detail}") from None
