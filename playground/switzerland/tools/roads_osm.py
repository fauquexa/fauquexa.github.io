"""Stage 1 of the roads pipeline: Geofabrik Switzerland .osm.pbf -> 10 km LV95 blocks of road/rail/furniture features.

One streaming pass over the whole country (no Overpass). Runs once per OSM snapshot; roads_tile.py calls it on demand.
    python roads_osm.py PBF CACHEDIR            (writes CACHEDIR/blocks/B_<E10>_<N10>.pkl + CACHEDIR/blocks/done.json)

Block file (pickle): {'ways': {wid: (tags, node_ids int64[], E_dm int32[], N_dm int32[])}, 'nodes': {nid: (tags, E_dm, N_dm)}}
  A way is written to every block its bbox (+100 m) touches; a node to every block within 100 m. Coordinates are LV95 in
  decimetres (swisstopo approximate formulas, ~1 m, the same ones geo.js uses so roads line up with the other layers).
Data (c) OpenStreetMap contributors, ODbL 1.0.
"""
import sys, os, time, json, pickle
import numpy as np
import osmium

WAY_KEYS = {'highway', 'railway', 'amenity', 'barrier', 'area:highway'}
KEEP = ('highway', 'railway', 'service', 'surface', 'tracktype', 'smoothness', 'width', 'est_width', 'lanes', 'oneway', 'junction',
        'bridge', 'tunnel', 'covered', 'layer', 'lit', 'sidewalk', 'sac_scale', 'trail_visibility', 'maxspeed', 'name', 'ref', 'rack',
        'gauge', 'usage', 'amenity', 'parking', 'barrier', 'area', 'footway', 'crossing', 'crossing_ref', 'crossing:markings', 'cycleway',
        'access', 'motor_vehicle', 'foot', 'bicycle', 'direction', 'traffic_signals:direction', 'information', 'tourism', 'public_transport',
        'bus', 'shelter', 'bench', 'capacity', 'electrified', 'embankment', 'cutting', 'priority_road', 'segregated', 'incline', 'lanes:forward',
        'lanes:backward', 'turn:lanes', 'placement', 'level', 'indoor', 'construction', 'disused', 'abandoned', 'operator', 'route')
NODE_HW = {'traffic_signals', 'stop', 'give_way', 'crossing', 'bus_stop', 'street_lamp', 'mini_roundabout', 'turning_circle', 'motorway_junction', 'milestone'}
NODE_RW = {'level_crossing', 'crossing', 'buffer_stop', 'switch', 'signal', 'station', 'halt', 'stop'}
M = 1000   # 100 m margin, in dm
BLK = 100000   # 10 km in dm


def wgs2lv(lon, lat):
    p = (lat * 3600 - 169028.66) / 10000; l = (lon * 3600 - 26782.5) / 10000
    E = 2600072.37 + 211455.93 * l - 10938.51 * l * p - 0.36 * l * p * p - 44.54 * l ** 3
    N = 1200147.07 + 308807.95 * p + 3745.25 * l * l + 76.63 * p * p - 194.56 * l * l * p + 119.79 * p ** 3
    return E, N


def keep_tags(t):
    return {k: v for k, v in t.items() if k in KEEP or k.startswith('sidewalk') or k.startswith('railway:') or k.startswith('maxspeed')
            or k.startswith('parking:') or k.startswith('turn:lanes')}


def main(pbf, cache):
    out = os.path.join(cache, 'blocks'); os.makedirs(out, exist_ok=True)
    done = os.path.join(out, 'done.json')
    if os.path.exists(done) and json.load(open(done)).get('pbf') == os.path.basename(pbf):
        print('blocks already built for', pbf); return
    t0 = time.time(); blocks = {}
    def blk(k):
        b = blocks.get(k)
        if b is None: b = blocks[k] = {'ways': {}, 'nodes': {}}
        return b
    nw = nn = 0
    fp = osmium.FileProcessor(pbf).with_locations().with_filter(osmium.filter.KeyFilter(*sorted(WAY_KEYS | {'information', 'public_transport'})))
    for o in fp:
        if o.is_way():
            t = dict(o.tags)
            if not (t.get('highway') or t.get('railway') in ('rail', 'narrow_gauge', 'rack', 'funicular', 'light_rail', 'tram', 'subway', 'monorail', 'miniature')
                    or (t.get('amenity') == 'parking') or t.get('barrier') in ('guard_rail', 'kerb') or t.get('area:highway')):
                continue
            if t.get('highway') in ('proposed', 'construction', 'abandoned', 'razed', 'platform', 'bus_stop', 'elevator', 'corridor', 'via_ferrata'):
                continue
            try:
                ids = np.fromiter((n.ref for n in o.nodes), dtype=np.int64)
                ll = [(n.lon, n.lat) for n in o.nodes]
            except osmium.InvalidLocationError:
                continue
            if len(ids) < 2: continue
            lon = np.array([p[0] for p in ll]); lat = np.array([p[1] for p in ll])
            E, N = wgs2lv(lon, lat)
            Ed = np.round(E * 10).astype(np.int32); Nd = np.round(N * 10).astype(np.int32)
            rec = (keep_tags(t), ids, Ed, Nd)
            for bx in range((int(Ed.min()) - M) // BLK, (int(Ed.max()) + M) // BLK + 1):
                for by in range((int(Nd.min()) - M) // BLK, (int(Nd.max()) + M) // BLK + 1):
                    blk((bx, by))['ways'][o.id] = rec
            nw += 1
        elif o.is_node():
            t = dict(o.tags)
            if not (t.get('highway') in NODE_HW or t.get('railway') in NODE_RW or t.get('information') == 'guidepost'
                    or (t.get('public_transport') == 'platform' and t.get('bus') == 'yes') or t.get('amenity') == 'bench'
                    or t.get('barrier') in ('bollard', 'gate', 'lift_gate', 'cattle_grid')):
                continue
            E, N = wgs2lv(o.location.lon, o.location.lat)
            Ed, Nd = int(round(E * 10)), int(round(N * 10))
            rec = (keep_tags(t), Ed, Nd)
            for bx in range((Ed - M) // BLK, (Ed + M) // BLK + 1):
                for by in range((Nd - M) // BLK, (Nd + M) // BLK + 1):
                    blk((bx, by))['nodes'][o.id] = rec
            nn += 1
    t1 = time.time()
    size = 0
    for (bx, by), b in blocks.items():
        fn = os.path.join(out, f'B_{bx}_{by}.pkl')
        with open(fn + '.tmp', 'wb') as f: pickle.dump(b, f, protocol=5)
        os.replace(fn + '.tmp', fn); size += os.path.getsize(fn)
    json.dump({'pbf': os.path.basename(pbf), 'ways': nw, 'nodes': nn, 'blocks': len(blocks), 'bytes': size,
               'sec_read': round(t1 - t0, 1), 'sec_total': round(time.time() - t0, 1)}, open(done, 'w'))
    print(json.load(open(done)))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
