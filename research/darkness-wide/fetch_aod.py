"""Downloads VIIRS Deep Blue monthly aerosol maps (AERDB_M3_VIIRS_SNPP, collection 5201) from LAADS, with the
pipeline's own token handling: the token is read by cosmos_pipeline.nightlights.token(), never printed, and sent
only to LAADS with redirects refused. Usage: fetch_aod.py <pipeline dir> <first year> <last year> [months]"""

import json
import sys
import urllib.request
from pathlib import Path

sys.path.insert(0, sys.argv[1])
from cosmos_pipeline.nightlights import LAADS, NoRedirects, token  # noqa: E402
from cosmos_pipeline.osm import USER_AGENT  # noqa: E402

PRODUCT, COLLECTION = "AERDB_M3_VIIRS_SNPP", 5201
FOLDER = Path(sys.argv[1]) / "cache/downloads/aerdb"
FOLDER.mkdir(parents=True, exist_ok=True)
first, last = int(sys.argv[2]), int(sys.argv[3])
months = sys.argv[4].split(",") if len(sys.argv) > 4 else None
secret = token()
if not secret:
    sys.exit("No Earthdata token on this computer")


def get_json(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": USER_AGENT}), timeout=60) as r:
        return json.loads(r.read())


got = 0
for year in range(first, last + 1):
    days = [d["name"] for d in get_json(f"{LAADS}/archive/allData/{COLLECTION}/{PRODUCT}/{year}.json")["content"]]
    for day in days:
        if months and day not in months:
            continue
        entries = get_json(f"{LAADS}/archive/allData/{COLLECTION}/{PRODUCT}/{year}/{day}.json")["content"]
        for entry in entries:
            path = FOLDER / entry["name"]
            if path.exists() and path.stat().st_size == int(entry["size"]):
                continue
            url = entry["downloadsLink"]
            if not url.startswith(LAADS + "/"):
                raise ValueError(f"Refusing to send the token anywhere but {LAADS}: {url}")
            opener = urllib.request.build_opener(NoRedirects)
            request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Authorization": f"Bearer {secret}"})
            part = path.with_suffix(".part")
            with opener.open(request, timeout=120) as response, open(part, "wb") as file:
                while block := response.read(1 << 20):
                    file.write(block)
            if part.read_bytes()[:8] != b"\x89HDF\r\n\x1a\n" or part.stat().st_size != int(entry["size"]):
                part.unlink()
                raise RuntimeError(f"{entry['name']}: LAADS did not send the file")
            part.rename(path)
            got += 1
print(f"{got} downloaded; {len(list(FOLDER.glob('*.nc')))} in {FOLDER.name}")
