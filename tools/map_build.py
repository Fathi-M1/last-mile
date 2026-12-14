"""Build ROM tiles and matching SVG layers offline from compact OSM extracts."""
import argparse
import json
import math
from collections import deque
from itertools import groupby
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
N = 64
M_LAT = 110645
M_LON = 111320 * math.cos(math.radians(14.55))
LINKS = ("Paseo de Roxas", "Senator Gil J. Puyat Avenue", "Kalayaan Overpass", "32nd Street")
FINISH = (14.5517684, 121.0477954)  # 5th Avenue at High Street, not an event address
HANDOFF = (14.5589393, 121.0282536)  # Paseo de Roxas (OSM way 119300654)


def transform(name, metres, anchor, x, y):
    # Geographic coordinates and SVG use integer metatile centres. Anchor
    # adjacent grids on the same street coordinate, even when their scales differ.
    dx, dy = metres / M_LON, metres / M_LAT
    lat, lon = anchor
    return dict(name=name, west=lon-x*dx, north=lat+y*dy, dx=dx, dy=dy)


def grids(finish):
    first = transform("Makati", 20, HANDOFF, 51, 20)
    crossing = transform("Kalayaan", 38.5, HANDOFF, 9, 25)
    next_stop = crossing["north"] - 35*crossing["dy"], crossing["west"] + 56*crossing["dx"]
    last = transform("BGC", 20, next_stop, 7, 10)
    first.update(start=cell((14.5567444, 121.0210734), first), end=(51, 20))
    crossing.update(start=(9, 25), end=(56, 35))
    last.update(start=(7, 10), end=cell(finish, last))
    return first, crossing, last


def project(lat, lon, grid):
    return ((lon - grid["west"]) / grid["dx"], (grid["north"] - lat) / grid["dy"])


def cell(point, grid):
    return tuple(round(v) for v in project(*point, grid))


def shortest(image, start, end):
    """Cardinal, road-only playthrough. Include both endpoints."""
    queue = deque([start])
    prev = {start: None}
    while queue:
        x, y = point = queue.popleft()
        if point == end:
            route = []
            while point is not None:
                route.append(point)
                point = prev[point]
            return route[::-1]
        for near in ((x+1, y), (x, y-1), (x, y+1), (x-1, y)):
            if (near not in prev and min(near) >= 5 and max(near) < N-5
                    and image.getpixel(near) in (1, 2, 6)):
                queue.append(near)
                prev[near] = point
    raise ValueError(f"No connected street route from {start} to {end}")


def clip(points, polygon):
    """Clip polygon or individual line segments to the SVG viewport."""
    for axis, edge, sign in [(0, 0, 1), (0, N, -1), (1, 0, 1), (1, N, -1)]:
        if not points:
            break
        out = []
        a = points[-1 if polygon else 0]
        for b in points:
            da = sign * (a[axis] - edge)
            db = sign * (b[axis] - edge)
            if (da < 0) != (db < 0):
                t = da / (da-db)
                out.append(tuple(i + (j-i)*t for i, j in zip(a, b)))
            if db >= 0:
                out.append(b)
            a = b
        points = out
    return points


def svg(points, polygon):
    """Quantize to integer cells; join adjacent segments, skip collapsed edges."""
    groups = [points] if polygon else zip(points, points[1:])
    path = ""
    last = None
    for group in groups:
        clipped = clip(group, polygon)
        coords = [f"{round(x)} {round(y)}" for x, y in clipped]
        coords = [c for c, _ in groupby(coords)]
        if len(set(coords)) < (3 if polygon else 2):
            continue
        if coords[0] == last:
            path += " " + coords[-1]
        else:
            path += "M" + " ".join(coords)
        last = coords[-1]
    return path + ("Z" if polygon and path else "")


def area(points):
    return abs(sum(x*b-y*a for (x, y), (a, b) in zip(points, points[1:] + points[:1]))) / 2


def rle(image):
    for value, run in groupby(image.tobytes()):
        count = sum(1 for _ in run)
        while count:
            n = min(255, count)
            yield n
            yield value
            count -= n
    yield 0


def asm(level, grid, image):
    # Bit 7 is a paint hint; the engine masks it off for physics and AI.
    marked = image.copy()
    for cell in grid["route"]:
        if image.getpixel(cell) in (1, 2):
            marked.putpixel(cell, image.getpixel(cell) | 128)
    data = [*grid["start"], *grid["end"], *rle(marked)]
    if len(data) > 16384:
        raise ValueError("Level overflows ROM bank")
    lines = [f'SECTION "DataLevel{level}", ROMX[$4000], BANK[{level}]']
    for i in range(0, len(data), 32):
        lines.append("    db " + ",".join(map(str, data[i:i+32])))
    return "\n".join(lines) + "\n"


def features(source, grid):
    # Land first, then foot plazas and streets so bridges remain traversable.
    for _, kind, index, *xy in sorted(source["ways"], key=lambda w: (4, 5, 3, 0, 1, 2).index(w[1])):
        points = [project(14.5+y/1e5, 121+x/1e5, grid) for x, y in zip(xy[::2], xy[1::2])]
        if any(max(axis) < -1 or min(axis) > N for axis in zip(*points)):
            continue
        name = source["names"][index] if index >= 0 else None
        yield kind, name, points


def line(image, points, kind, radius):
    """Cell/segment distance, with enough coverage to connect diagonal streets."""
    for (x, y), (u, v) in zip(points, points[1:]):
        dx, dy = u-x, v-y
        length2 = dx*dx + dy*dy or 1
        for j in range(max(0, math.ceil(min(y, v)-radius)), min(N, math.floor(max(y, v)+radius)+1)):
            for i in range(max(0, math.ceil(min(x, u)-radius)), min(N, math.floor(max(x, u)+radius)+1)):
                t = max(0, min(1, ((i-x)*dx + (j-y)*dy)/length2))
                if (i-x-t*dx)**2 + (j-y-t*dy)**2 <= radius**2:
                    image.putpixel((i, j), kind)


def raster(source, level, grid):
    # Sample polygons at tile centres; at native resolution Pillow would
    # expand even tiny building footprints to fill entire city blocks.
    pixels = Image.new("L", (N*8, N*8))
    draw = ImageDraw.Draw(pixels)
    paths = [[] for _ in range(7)]
    corridor = Image.new("L", (N, N))
    landmarks = {p[0]: cell((float(p[3]), float(p[4])), grid) for p in source["places"]}
    streets = {name: [] for name in LINKS[1:]}
    image = None
    for kind, name, pts in features(source, grid):
        polygon = kind >= 3
        # Omit tiny footprints from the inset only, never from collisions.
        if kind != 3 or area(pts) >= 2.5:
            path = svg(pts, polygon)
            if path:
                paths[kind].append(path)
        if polygon:
            draw.polygon([(round(x*8)+4, round(y*8)+4) for x, y in pts], fill=kind)
            if name and name not in landmarks:
                landmarks[name] = tuple(round((min(a)+max(a))/2) for a in zip(*pts))
        else:
            if image is None:
                image = pixels.resize((N, N), Image.Resampling.NEAREST)
            radius = (0.6, 0.65, 0.95)[kind]
            if level == 2:
                radius *= 0.82
            line(image, pts, kind, radius)
            if level == 2 and name in LINKS:
                line(corridor, pts, kind, radius)
                if name in streets:
                    streets[name].extend((round(x), round(y)) for x, y in pts if 2 <= x < N-2 and 2 <= y < N-2)

    labels = []
    for name in (("Ayala Triangle Gardens", "Greenbelt Park", "Salcedo Park"),
                 ("Manila Golf and Country Club",),
                 ("Bonifacio High Street", "Burgos Circle Park", "Track 30th"))[level-1]:
        x, y = landmarks[name]
        if 0 <= x < N and 0 <= y < N:
            labels.append([x, y, name])
            paths[6].append(f"M{x} {y-1}L{x+1} {y} {x} {y+1} {x-1} {y}Z")
            image.putpixel((x, y), 6)
    if level == 2:
        for name, points in streets.items():
            labels.append([*sorted(points)[len(points)//2], name])
    start, end = grid["start"], grid["end"]
    if min(*start, *end) < 5 or max(*start, *end) >= N-5:
        raise ValueError("Finish outside playable grid margin")
    roads = corridor if level == 2 else image
    if roads.getpixel(start) not in (1, 2):
        raise ValueError(f"Level {level}: spawn {start} not on a road")
    if roads.getpixel(end) not in (1, 2):
        raise ValueError(f"Level {level}: finish {end} not on a road")
    route = shortest(roads, start, end)
    for i in (1, 2, 3):
        image.putpixel(route[i*len(route)//4], 7)
    image.putpixel(end, 8)
    grid.update(labels=labels, paths=["".join(dict.fromkeys(p)) for p in paths], route=route)
    return image


def build(finish=FINISH, out=ROOT / "build"):
    source = json.loads((ROOT / "data/osm/manila.json").read_bytes())
    maps = grids(finish)
    text = ""
    print("L2:", " -> ".join(LINKS))
    for level, grid in enumerate(maps, 1):
        image = raster(source, level, grid)
        section = asm(level, grid, image)
        text += section
        print(grid["name"], grid["start"], grid["end"], len(grid["route"])-1, "moves,",
              section.count(",")+section.count("    db ")-2, "ROM bytes")
    data = json.dumps(maps, separators=(",", ":")).encode("ascii")
    if len(data) > 45000:
        raise ValueError(f"Web map exceeds 45 KB: {len(data)} bytes")
    print(len(data), "bytes maps.json")
    out.mkdir(parents=True, exist_ok=True)
    (out / "levels.asm").write_bytes(text.encode("ascii"))
    (out / "maps.json").write_bytes(data)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--finish", nargs=2, type=float, default=FINISH, metavar=("LAT", "LON"))
    build(parser.parse_args().finish)
