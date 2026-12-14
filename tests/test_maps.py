import json
import re
import sys
import zlib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import map_build as mb


def unpack(section):
    data = bytes(map(int, re.findall(r"\d+", section.split("\n", 1)[1])))
    assert len(data) <= 0x4000 and data[-1] == 0
    tiles = []
    for count, value in zip(data[4:-1:2], data[5:-1:2], strict=True):
        assert count and (value <= 8 or value in (129,130))
        tiles.extend([value] * count)
    assert len(tiles) == 64*64
    return list(data[:4]), tiles


def test_maps():
    src = (mb.ROOT / "data/osm/manila.json").read_bytes()
    assert len(zlib.compress(src, 9, wbits=-15)) < 75000
    folder = mb.ROOT / "build/map-tests"
    mb.build(out=folder)
    text = (folder / "levels.asm").read_text("ascii")
    data = (folder / "maps.json").read_bytes()
    assert data.isascii() and len(data) <= 45000
    maps = json.loads(data)
    assert len(maps) == 3
    previous = None
    for level, (grid, section) in enumerate(zip(maps, text.split("SECTION ")[1:], strict=True), 1):
        assert section.startswith(f'"DataLevel{level}", ROMX[$4000], BANK[{level}]')
        header, tiles = unpack(section)
        assert header == grid["start"] + grid["end"]
        route = grid["route"]
        assert route[0] == grid["start"] and route[-1] == grid["end"]
        assert all(5 <= n <= 58 for p in route for n in p)
        assert all(abs(x-a)+abs(y-b) == 1 for (x, y), (a, b) in zip(route, route[1:]))
        traversed = [tiles[64*y+x] for x, y in route]
        assert traversed[-1] == 8 and tiles.count(8) == 1
        assert set(traversed[:-1]) <= {129, 130, 6, 7}
        assert traversed.count(7) == tiles.count(7) == 3
        assert {0, 1, 2, 3, 4, 6} <= set(tiles)
        if level == 1:
            x, y = grid["start"]
            assert all(tiles[64*y+x+i] & 127 in (1, 2) for i in range(5))
        assert len(grid["paths"]) == 7
        assert all(0 <= int(v) <= 64 for d in grid["paths"] for v in re.findall(r"-?\d+", d))
        assert grid["dx"] > 0 and grid["dy"] > 0
        x, y = grid["start"]
        if previous:
            assert abs(grid["west"] + x*grid["dx"] - previous[0]) < 1e-10
            assert abs(grid["north"] - y*grid["dy"] - previous[1]) < 1e-10
        x, y = grid["end"]
        previous = grid["west"] + x*grid["dx"], grid["north"] - y*grid["dy"]
    mb.build(out=folder)
    assert (folder / "maps.json").read_bytes() == data
    assert (folder / "levels.asm").read_bytes() == text.encode("ascii")
