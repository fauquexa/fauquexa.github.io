"""[roads r6] Railway platforms for roads_tile.py (QA B1: "station has no platforms"): one streaming pass over the pbf.

    python roads_platform.py PBF CACHEDIR     -> CACHEDIR/poi/platforms.pkl  {'ways': [(wid, tags, E[], N[])], 'pbf': name}

Kept: ways tagged railway=platform, or public_transport=platform that are not bus-only (bus=yes without train/tram/...
and highway=bus_stop are skipped). Open ways are platform edges/centrelines (width from 'width', else 3 m); closed ways
are platform areas. Coordinates LV95 metres (float32). Data (c) OpenStreetMap contributors, ODbL 1.0.
"""
import sys, os, pickle, time
import numpy as np
import osmium
from roads_osm import wgs2lv

KEEPT = ('railway', 'public_transport', 'name', 'ref', 'local_ref', 'width', 'height', 'area', 'surface', 'layer', 'level',
         'covered', 'train', 'tram', 'light_rail', 'subway', 'bus', 'highway', 'tunnel', 'bridge', 'location', 'indoor')


def is_platform(t):
    if t.get('railway') == 'platform': return True
    if t.get('public_transport') != 'platform': return False
    if t.get('highway') in ('bus_stop', 'platform'): return False
    if any(t.get(k) == 'yes' for k in ('train', 'tram', 'light_rail', 'subway')): return True
    return t.get('bus') != 'yes'


def main(pbf, cache):
    out = os.path.join(cache, 'poi'); os.makedirs(out, exist_ok=True)
    t0 = time.time(); ways = []
    fp = osmium.FileProcessor(pbf).with_locations().with_filter(osmium.filter.KeyFilter('railway', 'public_transport'))
    for o in fp:
        if not o.is_way(): continue
        t = dict(o.tags)
        if not is_platform(t): continue
        try: ll = [(n.lon, n.lat) for n in o.nodes]
        except osmium.InvalidLocationError: continue
        if len(ll) < 2: continue
        E, N = wgs2lv(np.array([p[0] for p in ll]), np.array([p[1] for p in ll]))
        closed = o.nodes[0].ref == o.nodes[-1].ref
        ways.append((o.id, {k: v for k, v in t.items() if k in KEEPT}, np.asarray(E, np.float64), np.asarray(N, np.float64), closed))
    fn = os.path.join(out, 'platforms.pkl')
    with open(fn + '.tmp', 'wb') as f: pickle.dump({'ways': ways, 'pbf': os.path.basename(pbf)}, f, protocol=5)
    os.replace(fn + '.tmp', fn)
    print('platform ways', len(ways), 'in', round(time.time() - t0, 1), 's ->', fn)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
