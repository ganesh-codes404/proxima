"""A small reader for PMTiles version 3 files, enough to check the overlay the pipeline writes.

The official `pmtiles` tool writes the file. This reader is written separately from the specification
(https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md), so it checks the tool's output rather
than sharing its mistakes. Tile numbers follow the same Hilbert curve as the JavaScript library the app uses.
"""

import gzip
import struct
from dataclasses import dataclass
from pathlib import Path

COMPRESSION = {1: None, 2: "gzip"}
TILE_TYPES = {1: "mvt", 2: "png", 3: "jpeg", 4: "webp", 5: "avif"}


def zxy_to_id(z: int, x: int, y: int) -> int:
    """The tile's number: every tile of the lower zooms, then its place along a Hilbert curve."""
    n = 1 << z
    if not (0 <= x < n and 0 <= y < n):
        raise ValueError(f"{z}/{x}/{y} is not a tile")
    number = (n * n - 1) // 3
    s = n >> 1
    while s:
        rx, ry = int(x & s > 0), int(y & s > 0)
        number += s * s * ((3 * rx) ^ ry)
        if not ry:
            if rx:
                x, y = s - 1 - x, s - 1 - y
            x, y = y, x
        s >>= 1
    return number


def id_to_zxy(number: int) -> tuple[int, int, int]:
    z = 0
    while number >= ((1 << (2 * (z + 1))) - 1) // 3:
        z += 1
    t = number - ((1 << (2 * z)) - 1) // 3
    x = y = 0
    s = 1
    while s < 1 << z:
        rx = 1 & (t // 2)
        ry = 1 & (t ^ rx)
        if not ry:
            if rx:
                x, y = s - 1 - x, s - 1 - y
            x, y = y, x
        x, y = x + s * rx, y + s * ry
        t //= 4
        s <<= 1
    return z, x, y


@dataclass(frozen=True)
class Entry:
    tile: int
    offset: int
    length: int
    run: int  # 0 for a pointer to a leaf directory


def varints(data: bytes):
    value = shift = 0
    for byte in data:
        value |= (byte & 0x7F) << shift
        if byte & 0x80:
            shift += 7
        else:
            yield value
            value = shift = 0


def directory(data: bytes) -> list[Entry]:
    numbers = varints(data)
    count = next(numbers)
    tiles, last = [], 0
    for _ in range(count):
        last += next(numbers)
        tiles.append(last)
    runs = [next(numbers) for _ in range(count)]
    lengths = [next(numbers) for _ in range(count)]
    entries: list[Entry] = []
    for i in range(count):
        raw = next(numbers)
        offset = entries[-1].offset + entries[-1].length if raw == 0 and i > 0 else raw - 1
        entries.append(Entry(tiles[i], offset, lengths[i], runs[i]))
    return entries


class Archive:
    def __init__(self, path: Path):
        self.data = path.read_bytes()
        if self.data[:7] != b"PMTiles" or self.data[7] != 3:
            raise ValueError(f"{path.name} is not a version 3 PMTiles file")
        fields = struct.unpack_from("<11Q4B2B4iB2i", self.data, 8)
        (self.root_offset, self.root_length, self.meta_offset, self.meta_length, self.leaf_offset, self.leaf_length,
         self.tiles_offset, self.tiles_length, self.addressed, self.entries, self.contents) = fields[:11]
        clustered, internal, tile_compression, tile_type, self.min_zoom, self.max_zoom = fields[11:17]
        west, south, east, north = (value / 1e7 for value in fields[17:21])
        self.bounds = {"west": west, "south": south, "east": east, "north": north}
        self.center = (fields[21], fields[23] / 1e7, fields[22] / 1e7)  # zoom, lat, lon
        self.clustered = clustered == 1
        self.internal = COMPRESSION[internal]
        self.tile_compression = COMPRESSION[tile_compression]
        self.tile_type = TILE_TYPES.get(tile_type)

    def _unpack(self, offset: int, length: int) -> bytes:
        raw = self.data[offset:offset + length]
        return gzip.decompress(raw) if self.internal == "gzip" else raw

    def metadata(self) -> dict:
        import json

        return json.loads(self._unpack(self.meta_offset, self.meta_length))

    def tiles(self) -> dict[tuple[int, int, int], bytes]:
        """Every tile, by zoom, column and row (row 0 at the top, as web maps count)."""
        found: dict[tuple[int, int, int], bytes] = {}

        def walk(entries: list[Entry]) -> None:
            for entry in entries:
                if entry.run == 0:
                    walk(directory(self._unpack(self.leaf_offset + entry.offset, entry.length)))
                    continue
                start = self.tiles_offset + entry.offset
                body = self.data[start:start + entry.length]
                for number in range(entry.tile, entry.tile + entry.run):
                    found[id_to_zxy(number)] = body

        walk(directory(self._unpack(self.root_offset, self.root_length)))
        return found
