"""Run the pipeline for one region.

    cd pipeline
    uv run python -m cosmos_pipeline bengaluru tiles      # download, cut and build routing tiles
    uv run python -m cosmos_pipeline bengaluru origins    # starting neighbourhoods and their review sheet
    uv run python -m cosmos_pipeline bengaluru travel     # reachable areas, map area and travel times to leads
    uv run python -m cosmos_pipeline bengaluru closures   # night closures in the map data, and whether Valhalla obeys them
    uv run python -m cosmos_pipeline bengaluru darkness   # the atlas at each place, the change since 2014, and the overlay
    uv run python -m cosmos_pipeline bengaluru horizon    # Copernicus elevation, and the horizon all round each place
    uv run python -m cosmos_pipeline bengaluru areas      # the darkest area within each trip from each starting point
    uv run python -m cosmos_pipeline bengaluru leads      # the protected-area screen, map candidates and the review sheet
    uv run python -m cosmos_pipeline bengaluru all
    uv run python -m cosmos_pipeline bengaluru destinations  # after publishing: darkness, horizon and trips for published destinations only
    uv run python -m cosmos_pipeline bengaluru skycheck   # Globe at Night observations in the map area, with the atlas at each

The travel, darkness and horizon steps also cover published destinations, from pipeline/regions/published.json
(`npm run published-places`). The destinations step refreshes only those, without rebuilding the rest.

Needs Colima running (`colima start`) for origins, travel, closures and areas.
The darkness step needs the `pmtiles` tool, and a NASA Earthdata token for the change since 2014 (see darkness.py).
The horizon step downloads the Copernicus elevation tiles it needs, about 40 MB each, with no account (see terrain.py).
The areas step reads the travel files and the darkness grid, and the leads step reads what travel, darkness and
horizon wrote, so each runs after them.
"""

import json
import sys

from . import osm, valhalla
from .provenance import Ledger
from .settings import load, published

STEPS = ("tiles", "origins", "travel", "closures", "darkness", "horizon", "areas", "leads")
EXTRA = ("destinations", "skycheck")  # not part of "all": the steps above already cover published destinations
NEEDS_ROUTER = ("origins", "travel", "closures", "destinations")


def main(argv: list[str]) -> None:
    if len(argv) != 2 or argv[1] not in (*STEPS, *EXTRA, "all"):
        sys.exit(__doc__)
    region = load(argv[0])
    ledger = Ledger(region.content / "provenance.json")
    steps = STEPS if argv[1] == "all" else (argv[1],)
    extracts = osm.fetch_extracts(region, ledger)
    pbf = osm.clip(region, extracts, ledger)
    if "tiles" in steps:
        valhalla.build(region.id, pbf, ledger)
    needs_router = [step for step in steps if step in NEEDS_ROUTER]
    if needs_router:
        from . import closures, travel  # noqa: PLC0415 (only needed with the router)

        client = valhalla.serve(region.id)
        try:
            for step in needs_router:
                if step == "origins":
                    travel.make_origins(region, pbf, client, ledger)
                elif step == "travel":
                    travel.make_travel(region, pbf, client, ledger)
                elif step == "closures":
                    closures.report(region, pbf, client, ledger)
                elif step == "destinations":
                    from . import trips  # noqa: PLC0415

                    origins = json.loads((region.content / "region.json").read_text())["origins"]
                    trips.write_trips(region.content / "travel", trips.destination_trips(region, pbf, client, origins, published(region.id)), ledger)
        finally:
            valhalla.stop()
    if "destinations" in steps:
        from . import darkness, terrain  # noqa: PLC0415

        darkness.update_destinations(region, ledger)
        terrain.update_destinations(region, ledger)
        ledger.command("destinations", f"uv run python -m cosmos_pipeline {region.id} destinations",
                       "for each destination in pipeline/regions/published.json: Valhalla /route and /trace_attributes from every starting point, "
                       "the atlas and night lights at the place, and its horizon")
    if "skycheck" in steps:
        from . import skycheck  # noqa: PLC0415

        skycheck.make_skycheck(region, ledger)
    if "darkness" in steps:
        from . import darkness  # noqa: PLC0415

        darkness.make_darkness(region, pbf, ledger)
    if "horizon" in steps:
        from . import terrain  # noqa: PLC0415

        terrain.make_horizon(region, pbf, ledger)
    if "areas" in steps:  # after darkness, whose grid it reads, so with a router of its own
        from . import areas  # noqa: PLC0415

        client = valhalla.serve(region.id)
        try:
            areas.make_areas(region, pbf, client, ledger)
        finally:
            valhalla.stop()
    if "leads" in steps:
        from . import candidates  # noqa: PLC0415

        candidates.make_leads(region, pbf, ledger)
    ledger.save()


if __name__ == "__main__":
    main(sys.argv[1:])
