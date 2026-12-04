"""Pack road, park and water geometry from public OSM map exports."""

import argparse
from collections import defaultdict
import json
from math import ceil, dist
from pathlib import Path

ARTERIALS = {
    'motorway', 'trunk', 'primary', 'secondary',
    'motorway_link', 'trunk_link', 'primary_link', 'secondary_link',
}
STREETS = {
    'tertiary', 'residential', 'unclassified', 'living_street',
    'pedestrian', 'tertiary_link',
}
PATHS = {'footway', 'path', 'steps', 'cycleway', 'track', 'service'}
LINE_LABELS = {'arterials': 'arterial', 'streets': 'street', 'paths': 'street', 'water': 'river'}
AREA_LABELS = {'waterAreas': 'lake', 'parks': 'park'}
LAYERS = ('arterials', 'streets', 'paths', 'water', 'parks', 'waterAreas')


def street_name(tags):
    return tags.get('name:zh-Hans') or tags.get('name:zh') or tags.get('name')


def layer_for(tags):
    highway = tags.get('highway')
    waterway = tags.get('waterway')
    if highway in ARTERIALS:
        return 'arterials'
    if highway in STREETS:
        return 'streets'
    if highway in PATHS and tags.get('access') not in {'no', 'private'}:
        return 'paths'
    if tags.get('natural') == 'water' or waterway == 'riverbank':
        return 'waterAreas'
    if tags.get('leisure') in {'park', 'garden'}:
        return 'parks'
    if waterway in {'river', 'canal', 'stream', 'drain'} and tags.get('tunnel') not in {'yes', 'culvert'}:
        return 'water'
    return None


def label_points(line):
    lengths = [dist(a, b) for a, b in zip(line, line[1:])]
    total = sum(lengths)
    count = max(1, ceil(total / 0.0015))
    targets = iter((i + 0.5) * total / count for i in range(count))
    target = next(targets, None)
    progress = 0
    for start, end, length in zip(line, line[1:], lengths):
        while length and target is not None and progress + length >= target:
            proportion = (target - progress) / length
            yield tuple(round(a + proportion * (b - a), 5) for a, b in zip(start, end))
            target = next(targets, None)
        progress += length


def park_or_water_center(ring):
    axes = zip(*ring[:-1])
    return tuple(round((min(axis) + max(axis)) / 2, 5) for axis in map(tuple, axes))


def rounded_points(geometry):
    previous = None
    for lon, lat in geometry:
        point = round(lon, 5), round(lat, 5)
        if point != previous:
            yield point
            previous = point


def read_exports(exports):
    ways = {}
    stations = {}
    for export in exports:
        data = json.loads(Path(export['file']).read_text(encoding='utf-8'))
        nodes = {element['id']: element for element in data['elements'] if element['type'] == 'node'}
        for element in data['elements']:
            tags = element.get('tags', {})
            if element['type'] == 'node' and tags.get('railway') == 'station':
                name = street_name(tags)
                if name:
                    position = round(element['lon'], 5), round(element['lat'], 5)
                    stations[element['id']] = (name if name.endswith('站') else name+'站', position)
            if element['type'] != 'way' or element['id'] in ways:
                continue
            layer = layer_for(tags)
            if layer is None:
                continue
            if element.get('geometry'):
                geometry = ((point['lon'], point['lat']) for point in element['geometry'])
            else:
                geometry = ((nodes[node]['lon'], nodes[node]['lat']) for node in element['nodes'])
            line = list(rounded_points(geometry))
            if len(line) >= 2:
                ways[element['id']] = (layer, street_name(tags), line)
    return ways, stations


def pack_exports(exports):
    bounds = [export['bbox'] for export in exports]
    ways, stations = read_exports(exports)
    groups = defaultdict(list)
    labels = {}

    def add_label(name, category, coordinates):
        if not name or name.isdecimal():
            return
        lon, lat = coordinates
        if any(west <= lon <= east and south <= lat <= north for west, south, east, north in bounds):
            labels[(name, category, coordinates)] = dict(
                name=name, category=category, coordinates=coordinates
            )

    for layer, name, line in ways.values():
        if layer in AREA_LABELS:
            if len(line) < 4 or line[0] != line[-1]:
                continue
            add_label(name, AREA_LABELS[layer], park_or_water_center(line))
        elif name and layer in LINE_LABELS:
            for position in label_points(line):
                add_label(name, LINE_LABELS[layer], position)
        groups[layer].append(line)

    for name, position in stations.values():
        add_label(name, 'station', position)

    return {
        **{layer: groups[layer] for layer in LAYERS},
        'labels': list(labels.values()),
        'sources': [export['url'] for export in exports],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('manifest', type=Path, help='JSON array of OSM exports with file, bbox and url')
    parser.add_argument('--output', type=Path, default=Path(__file__).with_name('sh-autumn-neighborhoods.json'))
    args = parser.parse_args()
    exports = json.loads(args.manifest.read_text(encoding='utf-8'))
    data = pack_exports(exports)
    args.output.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f"{args.output} ({args.output.stat().st_size:,} bytes)")
    print({key:len(value) for key,value in data.items()})


if __name__ == '__main__':
    main()
