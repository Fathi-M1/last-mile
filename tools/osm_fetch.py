"""Refresh OSM inputs manually; never imported by the offline build."""
import json
import math
import time
import zlib
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data/osm"
CACHE = OUT / "raw"
HEADERS = {"User-Agent": "LastMileShipmas/1.0 (Manila Game Boy map build)"}
SERVERS = ["https://overpass-api.de/api/interpreter",
           "https://overpass.kumi.systems/api/interpreter",
           "https://overpass.private.coffee/api/interpreter"]
BOUNDS = "14.537,121.017,14.569,121.058"
ROADS = {"motorway": 2, "trunk": 2, "primary": 2, "secondary": 2, "tertiary": 1,
         "unclassified": 1, "residential": 1, "living_street": 1, "pedestrian": 0}
NAMES = {"Ayala Avenue", "Paseo de Roxas", "Makati Avenue", "Senator Gil J. Puyat Avenue",
         "Kalayaan Overpass", "32nd Street", "5th Avenue", "Bonifacio High Street",
         "Ayala Triangle Gardens", "Manila Golf and Country Club", "Salcedo Park",
         "Track 30th", "Burgos Circle Park", "Greenbelt Park"}


def download(name, urls, params):
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / (name + ".json")
    if path.exists():
        return json.loads(path.read_bytes())
    for url in urls:
        try:
            print("Fetching", name, url, flush=True)
            r = requests.get(url, params=params, headers=HEADERS, timeout=(15, 100))
            r.raise_for_status()
            value = r.json()
            if not value or isinstance(value, dict) and (
                    "remark" in value or not value.get("elements")):
                raise ValueError(str(value)[:200])
            path.write_bytes(r.content)
            return value
        except (ValueError, requests.RequestException) as exc:
            print(str(exc)[:160], flush=True)
    raise RuntimeError(f"No usable {name} response")


def geocode():
    for i, q in enumerate(["Ayala Triangle Gardens, Makati", "Bonifacio High Street, Taguig"]):
        if i:
            time.sleep(1.1)
        place = download(f"place{i}", ["https://nominatim.openstreetmap.org/search"],
                         {"q": q, "format": "jsonv2", "limit": 1})[0]
        print(q, place["lat"], place["lon"])


def fetch():
    for name, selectors in [
        ("streets", ['[highway]']),
        ("land", ['[leisure~"^(park|garden|golf_course|pitch)$"]', '[natural~"^(water|wood|grassland)$"]',
                  '[landuse~"^(grass|forest|recreation_ground)$"]', '[waterway=riverbank]']),
        ("buildings", ['[building][name]']),
    ]:
        ways = "".join(f"way{sel}({BOUNDS});" for sel in selectors)
        download(name, SERVERS, {"data": f"[out:json][timeout:65];({ways});out tags geom;"})


def simplify(points, epsilon=4):
    """Douglas-Peucker on local 1e-5 degree units (roughly one metre)."""
    if len(points) < 3:
        return points
    x, y = points[0]
    dx, dy = points[-1][0] - x, points[-1][1] - y
    norm = dx*dx + dy*dy or 1
    best, split = epsilon, None
    for i, (a, b) in enumerate(points[1:-1], 1):
        t = max(0, min(1, ((a-x)*dx + (b-y)*dy) / norm))
        distance = math.hypot(a-x-t*dx, b-y-t*dy)
        if distance > best:
            best, split = distance, i
    if split is None:
        return [points[0], points[-1]]
    return simplify(points[:split+1], epsilon)[:-1] + simplify(points[split:], epsilon)


def compact():
    # Keep way IDs for direct inspection at openstreetmap.org/way/<id>.
    result = {
        "credit": "(c) OpenStreetMap contributors, ODbL 1.0 https://osm.org/copyright",
        "source": "Overpass + Nominatim", "bounds": BOUNDS, "timestamps": {},
        "places": [], "names": sorted(NAMES), "ways": [],
        "format": "[way ID,class,name index or -1,x,y,...]; lon=121+x/1e5, lat=14.5+y/1e5",
    }
    for i in range(2):
        place = json.loads((CACHE / f"place{i}.json").read_bytes())[0]
        result["places"].append([place[k] for k in ("name", "osm_type", "osm_id", "lat", "lon")])
    for layer in ("streets", "land", "buildings"):
        raw = json.loads((CACHE / f"{layer}.json").read_bytes())
        result["timestamps"][layer] = raw["osm3s"]["timestamp_osm_base"]
        for way in sorted(raw["elements"], key=lambda w: w["id"]):
            tags = way["tags"]
            name = tags.get("name")
            if layer == "streets":
                kind = ROADS.get(tags["highway"].removesuffix("_link"))
                if kind is None or tags.get("area") == "yes":
                    continue
            elif layer == "land":
                kind = 5 if tags.get("natural") == "water" or "waterway" in tags else 4
            else:
                kind = 3
            points = [(round((p["lon"]-121)*1e5), round((p["lat"]-14.5)*1e5))
                      for p in way["geometry"]]
            # Only the two detailed city grids and the crossing are needed.
            xs, ys = zip(*points)
            if not any(min(xs) <= east and max(xs) >= west and min(ys) <= north and max(ys) >= south
                       for west, south, east, north in ((1850,5100,3100,6270), (2500,4550,4810,6480),
                                                        (4360,4550,5570,5750))):
                continue
            if kind >= 3:
                if points[0] != points[-1]:
                    continue
                area = abs(sum(x*b-y*a for (x,y),(a,b) in zip(points, points[1:]))) / 2
                if area < 340 and name not in NAMES:
                    continue
            points = simplify(points)
            if kind >= 3:
                points.pop()  # closed implicitly
            if len(set(points)) < (3 if kind >= 3 else 2):
                continue
            index = result["names"].index(name) if name in NAMES else -1
            result["ways"].append([way["id"], kind, index, *(n for xy in points for n in xy)])
    data = json.dumps(result, separators=(",", ":")).encode("ascii")
    size = len(zlib.compress(data, 9, wbits=-15))
    print(len(result["ways"]), "ways,", size, "bytes deflated")
    OUT.mkdir(exist_ok=True, parents=True)
    (OUT / "manila.json").write_bytes(data)


if __name__ == "__main__":
    fetch()
    geocode()
    compact()
