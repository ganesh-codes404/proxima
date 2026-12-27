"""Run the pipeline for one region.

    cd pipeline
    uv run python -m cosmos_pipeline bengaluru tiles      # download, cut and build routing tiles
    uv run python -m cosmos_pipeline bengaluru origins    # starting neighbourhoods and their review sheet
    uv run python -m cosmos_pipeline bengaluru travel     # reachable areas, map area and travel times to leads
    uv run python -m cosmos_pipeline bengaluru closures   # night closures in the map data, and whether Valhalla obeys them
    uv run python -m cosmos_pipeline bengaluru darkness   # the atlas at each place, the change since 2014, and the overlay
    uv run python -m cosmos_pipeline bengaluru horizon    # Copernicus elevation, and the horizon all round each place
    uv run python -m cosmos_pipeline bengaluru leads      # the protected-area screen, map candidates and the review sheet
    uv run python -m cosmos_pipeline bengaluru all

Needs Colima running (`colima start`) for origins, travel and closures.
The darkness step needs the `pmtiles` tool, and a NASA Earthdata token for the change since 2014 (see darkness.py).
The horizon step downloads the Copernicus elevation tiles it needs, about 40 MB each, with no account (see terrain.py).
The leads step reads what travel, darkness and horizon wrote, so it runs after them.
"""

import sys

from . import osm, valhalla
from .provenance import Ledger
from .settings import load

STEPS = ("tiles", "origins", "travel", "closures", "darkness", "horizon", "leads")
NEEDS_ROUTER = ("origins", "travel", "closures")


def main(argv: list[str]) -> None:
    if len(argv) != 2 or argv[1] not in (*STEPS, "all"):
        sys.exit(__doc__)
    region = load(argv[0])
    ledger = Ledger(region.content / "provenance.json")
    steps = STEPS if argv[1] == "all" else (argv[1],)
    extract = osm.fetch_extract(region, ledger)
    pbf = osm.clip(region, extract, ledger)
    if "tiles" in steps:
        valhalla.build(pbf, ledger)
    needs_router = [step for step in steps if step in NEEDS_ROUTER]
    if needs_router:
        from . import closures, travel  # noqa: PLC0415 (only needed with the router)

        client = valhalla.serve()
        try:
            for step in needs_router:
                if step == "origins":
                    travel.make_origins(region, pbf, client, ledger)
                elif step == "travel":
                    travel.make_travel(region, pbf, client, ledger)
                elif step == "closures":
                    closures.report(region, pbf, client, ledger)
        finally:
            valhalla.stop()
    if "darkness" in steps:
        from . import darkness  # noqa: PLC0415

        darkness.make_darkness(region, pbf, ledger)
    if "horizon" in steps:
        from . import terrain  # noqa: PLC0415

        terrain.make_horizon(region, pbf, ledger)
    if "leads" in steps:
        from . import candidates  # noqa: PLC0415

        candidates.make_leads(region, pbf, ledger)
    ledger.save()


if __name__ == "__main__":
    main(sys.argv[1:])
