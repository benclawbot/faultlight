#!/usr/bin/env python3
"""Build Faultlight's USGS catalogue and optional Natural Earth vector layers.

Requires Python 3.10+ and curl for downloads. No third-party modules or API keys.
Examples:
    python3 build_catalogue.py --check dist/data/catalog.json
    python3 build_catalogue.py --check ./data/events.json
    python3 build_catalogue.py --out ./new-data --maps
    python3 build_catalogue.py --out ./new-data --maps --cache ./private-cache

Do not commit raw responses or overwrite a released snapshot without reviewing changes.
"""
import argparse
import csv
import datetime as dt
import hashlib
import json
import re
import subprocess
import tempfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlencode

FDSN = "https://earthquake.usgs.gov/fdsnws/event/1/"
NE_REVISION = "ca96624a56bd078437bca8184e78163e5039ad19"
NE_URL = f"https://raw.githubusercontent.com/nvkelso/natural-earth-vector/{NE_REVISION}/geojson/"
MAPS = {
    "coastline": "110m_coastline",
    "countries": "110m_admin_0_countries",
    "land": "110m_land",
    "land50": "50m_land",
}
YEARS = range(1976, 2026)
DECADES = range(1976, 2026, 10)
FIELDS = ["epochMs", "longitude", "latitude", "depthKm", "mag", "id", "place"]
UTC = dt.timezone.utc
RELEASE_SHA256 = "7d3ba866aeabb9d5517889350740975767375853d84ee415feeab35237332d06"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def iso_time(value):
    return dt.datetime.fromtimestamp(value / 1000, UTC)


def compact_number(text):
    value = float(text)
    return int(value) if value.is_integer() else value


def queries(include_maps):
    def search(first, last):
        return {
            "starttime": f"{first}-01-01",
            "endtime": f"{last}-12-31T23:59:59.999",
            "minmagnitude": "5.5",
            "eventtype": "earthquake",
        }

    for year in YEARS:
        params = {"format": "csv", **search(year, year), "orderby": "time-asc"}
        yield f"year{year}.csv", FDSN + "query?" + urlencode(params)
    for year in DECADES:
        query = urlencode(search(year, year + 9))
        yield f"{year}-{year + 9}.count", FDSN + "count?" + query
    if include_maps:
        for name, slug in MAPS.items():
            yield f"{name}.geojson", NE_URL + f"ne_{slug}.geojson"


def retrieve(cache, include_maps):
    """Reuse a private cache. A new cache means a fresh acquisition day."""
    cache.mkdir(parents=True, exist_ok=True)
    stamp = cache / "acquired-utc.txt"
    today = dt.datetime.now(UTC).date().isoformat()
    if not stamp.exists():
        require(not any(cache.iterdir()), "Use a new, empty cache for fresh downloads.")
        stamp.write_text(today + "\n", encoding="ascii")
    acquired = dt.date.fromisoformat(stamp.read_text(encoding="ascii").strip()).isoformat()

    def get(request):
        name, url = request
        target = cache / name
        if target.is_file():
            return
        require(acquired == today, f"Partial cache from {acquired}; use new cache for a fresh snapshot")
        part = cache / (name + ".part")
        try:
            subprocess.run([
                "curl", "--fail", "-sSL", "--retry", "3", "--retry-delay", "3",
                "--max-time", "90", "--proto", "=https", "-o", str(part), url,
            ], check=True)
            if name.endswith(".csv"):
                require(part.read_bytes().startswith(b"time,latitude,longitude,depth,mag,"), name)
            elif name.endswith(".count"):
                require(int(part.read_text().strip()) > 0, name)
            else:
                require(json.loads(part.read_bytes())["type"] == "FeatureCollection", name)
            part.replace(target)
        finally:
            part.unlink(missing_ok=True)

    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(get, queries(include_maps)))
    return acquired


def assemble(cache, acquired):
    rows = []
    annual = Counter()
    for year in YEARS:
        with (cache / f"year{year}.csv").open(encoding="utf-8", newline="") as csvfile:
            for row in csv.DictReader(csvfile):
                require(row["time"].endswith("Z") and row["type"] == "earthquake", row["id"])
                date = dt.datetime.fromisoformat(row["time"].replace("Z", "+00:00"))
                require(date.year == year, f"Out of range: {row['id']}")
                timestamp = round(date.timestamp() * 1000)
                numbers = [compact_number(row[k]) for k in ("longitude", "latitude", "depth", "mag")]
                rows.append([timestamp, *numbers, row["id"], row["place"]])
                annual[year] += 1
        require(0 < annual[year] < 20000, f"Empty or possibly truncated response for {year}")
    for first in DECADES:
        actual = sum(annual[y] for y in range(first, first + 10))
        expected = int((cache / f"{first}-{first + 9}.count").read_text().strip())
        require(actual == expected, f"{first}–{first + 9}: got {actual} rows, USGS counted {expected}")
    rows.sort(key=lambda item: (item[0], item[5]))
    return {
        "source": "USGS ComCat", "range": [1976, 2025], "minMagnitude": 5.5,
        "asOf": acquired, "schema": FIELDS, "events": rows,
    }


def validate(data):
    require(data["schema"] == FIELDS and data["source"] == "USGS ComCat", "Unexpected schema")
    require(data["range"] == [1976, 2025] and data["minMagnitude"] == 5.5, "Unexpected scope")
    dt.date.fromisoformat(data["asOf"])
    years, ids, fixes = set(), set(), set()
    previous = (0, "")
    for time, lon, lat, depth, mag, identifier, place in data["events"]:
        require(isinstance(time, int) and (time, identifier) > previous, "Out-of-order event")
        require(re.fullmatch("[A-Za-z0-9._-]+", identifier) and identifier not in ids, identifier)
        require(place and not re.search(r"[<>\x00-\x1f]", place), f"Invalid place: {identifier}")
        require(-180 <= lon <= 180 and -90 <= lat <= 90, f"Invalid coordinates: {identifier}")
        require(-100 < depth < 1000 and 5.5 <= mag <= 10, f"Invalid metric: {identifier}")
        fix = (time, lon, lat, depth, mag)
        require(fix not in fixes, f"Inspect possible duplicate: {identifier}")
        fixes.add(fix)
        years.add(iso_time(time).year)
        ids.add(identifier)
        previous = (time, identifier)
    require(years == set(YEARS), "Not all and only the requested years are represented")


def report(data):
    rows = data["events"]

    def describe(subset):
        shallow = sum(row[3] < 70 for row in subset)
        deep = sum(row[3] >= 300 for row in subset)
        largest = max(row[4] for row in subset)
        deepest = max(row[3] for row in subset)
        return {
            "total": len(subset), "shallow": shallow,
            "intermediate": len(subset) - shallow - deep, "deep": deep,
            "largestMag": largest, "largestIDs": [r[5] for r in subset if r[4] == largest],
            "deepestKm": deepest, "deepestIDs": [r[5] for r in subset if r[3] == deepest],
        }

    regions = {}
    for name, west, south, east, north in [
        ("Fiji–Tonga", 174, -27, -170, -12), ("Japan area", 130, 30, 148, 46),
        ("Central Andes", -80, -29, -60, -12), ("California area", -125, 32, -114, 42),
        ("South of 60°S", -180, -90, 180, -60), ("South of 70°S", -180, -90, 180, -70),
    ]:
        subset = [
            r for r in rows if south <= r[2] < north and
            (west <= r[1] < east if west < east else r[1] >= west or r[1] < east)
        ]
        regions[name] = {"bboxWSEN": [west, south, east, north], **describe(subset)}
    return {
        "asOf": data["asOf"], "world": describe(rows),
        "atLeastMagnitude": {str(m): sum(r[4] >= m for r in rows) for m in (5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9)},
        "negativeDepths": sum(r[3] < 0 for r in rows),
        "exact10km": sum(r[3] == 10 for r in rows), "exact33km": sum(r[3] == 33 for r in rows),
        "years": dict(sorted(Counter(iso_time(r[0]).year for r in rows).items())),
        "regions": regions,
    }


def map_layer(cache, name):
    def round_points(coords, digits):
        if isinstance(coords[0], (int, float)):
            lon, lat = coords
            require(-180 <= lon <= 180 and -90 <= lat <= 90, "Invalid Natural Earth position")
            return [round(lon, digits), round(lat, digits)]
        return [round_points(child, digits) for child in coords]

    source = json.loads((cache / (name + ".geojson")).read_bytes())
    out = {"type": "FeatureCollection", "features": []}
    for feature in source["features"]:
        props, geo = feature["properties"], feature["geometry"]
        kind = geo["type"]
        # Preserve the tiny northeastern PRK triangle that degenerates at 3 decimals.
        digits = 6 if name == "countries" and props["ADM0_A3"] == "PRK" else 3
        points = round_points(geo["coordinates"], digits)
        polygons = [points] if kind == "Polygon" else points if kind == "MultiPolygon" else []
        for polygon in polygons:
            for ring in polygon:
                require(ring[0] == ring[-1] and len(set(map(tuple, ring))) >= 3, "Invalid polygon")
        tags = {"name": props["NAME_EN"], "code": props["ADM0_A3"]} if name == "countries" else {}
        out["features"].append({
            "type": "Feature", "properties": tags, "geometry": {"type": kind, "coordinates": points},
        })
    return out


def write_json(path, obj, pretty=False):
    text = json.dumps(obj, ensure_ascii=False, allow_nan=False,
                      indent=2 if pretty else None, separators=None if pretty else (",", ":"))
    path.write_text(text + "\n", encoding="utf-8")


def read_release(path):
    """Read the manifest plus shards, a site export, or the compact original file."""
    raw = json.loads(path.read_bytes())
    if "events" not in raw:
        paths = raw["shards"]
        require(isinstance(paths, list) and 0 < len(paths) <= 100, "Invalid shard count")
        raw["events"] = []
        for i, name in enumerate(paths, 1):
            require(name == f"events-{i:02}.json", f"Unexpected shard name: {name}")
            rows = json.loads((path.parent / name).read_bytes())
            require(isinstance(rows, list) and rows, f"Empty shard: {name}")
            raw["events"].extend(rows)
    if "eventCount" in raw:
        require(raw["eventCount"] == len(raw["events"]), "Manifest count does not match events")
    keys = ["source", "range", "minMagnitude", "asOf", "schema", "events"]
    data = {key: raw[key] for key in keys}
    validate(data)
    canonical = json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":")) + "\n"
    digest = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
    require(digest == RELEASE_SHA256, "Not the published 2026-12-11 snapshot")
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", type=Path, help="Validate original release locally, no downloads")
    mode.add_argument("--out", type=Path, help="New output directory for a fresh build")
    parser.add_argument("--cache", type=Path, help="Optional private response cache")
    parser.add_argument("--maps", action="store_true", help="Include Natural Earth layers")
    args = parser.parse_args()
    if args.check:
        data = read_release(args.check)
        print(json.dumps(report(data), ensure_ascii=False, indent=2))
        return
    require(not args.out.exists(), "Choose a new directory; do not overwrite a released snapshot")
    with tempfile.TemporaryDirectory() as temp:
        cache = args.cache or Path(temp)
        data = assemble(cache, retrieve(cache, args.maps))
        validate(data)
        layers = {name: map_layer(cache, name) for name in MAPS} if args.maps else {}
        args.out.mkdir(parents=True)
        write_json(args.out / "events.json", data)
        write_json(args.out / "summary.json", report(data), pretty=True)
        for name, layer in layers.items():
            write_json(args.out / (name + ".geojson"), layer)
        print(len(data["events"]), "events validated for", data["asOf"])
        print("sha256", hashlib.sha256((args.out / "events.json").read_bytes()).hexdigest())


if __name__ == "__main__":
    main()
