"""Where every generated file came from: sources, versions, licences, commands and checksums.

provenance.json lists every layer the run used and every file it wrote, with a checksum of each.
Each generated file also starts with a short header naming the layers it was made from.
"""

import hashlib
import json
from datetime import date
from pathlib import Path

from .settings import REPO


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as file:
        for block in iter(lambda: file.read(1 << 20), b""):
            digest.update(block)
    return f"sha256:{digest.hexdigest()}"


def write_json(path: Path, data: object) -> None:
    """Stable output: sorted keys, no spaces, so a rerun with the same inputs writes the same bytes."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n")


class Ledger:
    """Collects layers, commands and outputs during a run, then writes provenance.json."""

    def __init__(self, path: Path):
        self.path = path
        old = json.loads(path.read_text()) if path.exists() else {}
        self.layers: dict[str, dict] = old.get("layers", {})
        self.commands: dict[str, list[str]] = old.get("commands", {})
        self.outputs: dict[str, str] = old.get("outputs", {})

    def layer(self, name: str, *, source: str, url: str, version: str, licence: str, checksum: str, retrieved: str | None = None, note: str | None = None) -> None:
        entry = {"source": source, "url": url, "version": version, "licence": licence, "checksum": checksum,
                 "retrieved": retrieved or self.layers.get(name, {}).get("retrieved") or date.today().isoformat()}
        if note:
            entry["note"] = note
        self.layers[name] = entry

    def command(self, step: str, *lines: str) -> None:
        self.commands[step] = list(lines)

    def header(self, *layers: str) -> dict:
        missing = [name for name in layers if name not in self.layers]
        if missing:
            raise ValueError(f"No provenance recorded for {', '.join(missing)}")
        return {
            "about": "Made by pipeline/ (Cosmos). Do not edit by hand: run the pipeline again.",
            "provenance": "provenance.json",
            "layers": {name: self.layers[name]["version"] for name in layers},
        }

    def output(self, path: Path) -> None:
        self.outputs[str(path.relative_to(REPO))] = sha256_file(path)

    def forget_outputs_under(self, folder: Path) -> None:
        prefix = str(folder.relative_to(REPO)) + "/"
        self.outputs = {key: value for key, value in self.outputs.items() if not key.startswith(prefix)}

    def save(self) -> None:
        write_json(self.path, {
            "about": "Every layer this region's data was made from, and a checksum of every file made. Map data © OpenStreetMap contributors, under the ODbL 1.0.",
            "layers": self.layers,
            "commands": self.commands,
            "outputs": self.outputs,
        })
