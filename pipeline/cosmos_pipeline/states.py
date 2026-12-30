"""Data for six states at once: Telangana, Andhra Pradesh, Karnataka, Tamil Nadu, Maharashtra and Kerala.

    cd pipeline
    uv run python -m cosmos_pipeline.states haze        # typical haze for each month over India, from VIIRS Deep Blue
    uv run python -m cosmos_pipeline.states outline     # the six states' borders, from OpenStreetMap
    uv run python -m cosmos_pipeline.states darkness    # the 2015 atlas over the six states, in 1 degree tiles
    uv run python -m cosmos_pipeline.states places      # every named hill, viewpoint, fort, lake, village and town, to search by name
    uv run python -m cosmos_pipeline.states restricted  # protected, military and reserved land, to warn about
    uv run python -m cosmos_pipeline.states terrain     # elevation tiles, for the horizon at any spot
    uv run python -m cosmos_pipeline.states spots       # the best open, dark, reachable viewpoints, none of them checked
    uv run python -m cosmos_pipeline.states comforts    # food, a bed and campability near every spot and dark area, none checked

Files go to src/content/states/, with provenance.json listing every source. The regions (Bengaluru, Hyderabad)
keep their own, finer data; these files are for spots anywhere in the six states.
"""

import sys

from .provenance import Ledger
from .settings import REPO

CONTENT = REPO / "src" / "content" / "states"
STEPS = ("haze", "outline", "darkness", "places", "restricted", "terrain", "spots", "comforts")


def main(argv: list[str]) -> None:
    if len(argv) != 1 or argv[0] not in STEPS:
        sys.exit(__doc__)
    ledger = Ledger(CONTENT / "provenance.json")
    step = argv[0]
    if step == "haze":
        from .haze import make_typical_haze  # noqa: PLC0415

        make_typical_haze(CONTENT, ledger)
    elif step == "outline":
        from .statemap import make_outline  # noqa: PLC0415

        make_outline(CONTENT, ledger)
    elif step == "darkness":
        from .statemap import make_darkness_tiles  # noqa: PLC0415

        make_darkness_tiles(CONTENT, ledger)
    elif step == "places":
        from .gazetteer import make_places  # noqa: PLC0415

        make_places(CONTENT, ledger)
    elif step == "restricted":
        from .statemap import make_restricted  # noqa: PLC0415

        make_restricted(CONTENT, ledger)
    elif step == "terrain":
        from .elevation import make_terrain  # noqa: PLC0415

        make_terrain(CONTENT, ledger)
    elif step == "spots":
        from .spots import make_spots  # noqa: PLC0415

        make_spots(CONTENT, ledger)
    elif step == "comforts":  # after spots, whose places it reads
        from .comforts import make_comforts  # noqa: PLC0415

        make_comforts(CONTENT, ledger)
    ledger.save()


if __name__ == "__main__":
    main(sys.argv[1:])
