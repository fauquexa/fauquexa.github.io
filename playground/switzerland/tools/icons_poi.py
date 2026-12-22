"""Swiss icons kit placement (ICONS_CONTRACT v1.1): OSM features + farm rules -> data/icons/<E>-<N>.json per 1 km tile.

    python icons_poi.py extract --pbf FILE [--box E0,N0,E1,N1] [--cache DIR]   one pass over the Geofabrik pbf (3 filtered
                                                                                  reads, no node location index: low RAM)
    python icons_poi.py build 2645-1163 [2646-1163 ...] | 2644-1162:2648-1165 [--cache DIR] [--force]

Stage 1 (extract) writes CACHE/icons/osm.pkl: every icon-relevant OSM node / way / route relation inside the box, in LV95 m.
Stage 2 (build) places the parts for one tile from data the app already has: OSM (stage 1), building attributes
(data/bldg/<tile>.bin: GWR type -> farms, chalets, hotels), building footprints (CACHE/bld/<tile>.pkl, the rings roads_tile.py
uses), the road graph (data/roads/g/<tile>.json: no icon on a road or path) and the LWB parcels (data/fields/<E>_<N>.bin:
meadows / pastures). Heights and slopes are the app's: iconkit.js snaps every item to the terrain as drawn (lowest point
under the footprint) and drops items on slopes steeper than the part allows (per-item flag).
Wall-attached parts (firewood against chalet walls, balcony flags, Treichel, hydrant plates) are placed at runtime by
iconkit.js on the walls buildings2.js generates (the footprints here are a few dm off the drawn walls).

Output (tile-local metres from the SW corner, x east, y north):
  {"tile": "E-N", "v": 1, "pts": [[part, x, y, yaw, seed, flags], ...],   yaw: rad, ccw from +E, the part's +f direction
   "runs": [[part, seed, flags, [[x, y], ...]], ...],                       efence / bale_row / silage_tube / toblerone
   "slopes": [[seed, [[x, y], ...]], ...],                                  snow-bridge rows (OSM lines, iconkit.js orients them)
   "hyd": 0}
  flags: 1 = flat ground needed (slope <= 12 deg), 2 = may stand on steep ground, 4 = village core, 8 = OSM-mapped (exact)
Data (c) OpenStreetMap contributors, ODbL 1.0; GWR / swissBUILDINGS3D / LWB (c) swisstopo, BFS, Kanton Bern (geodienste.ch).
"""
import sys, os, json, math, time, pickle, struct, hashlib
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.normpath(os.path.join(HERE, '..'))
OUT = os.path.join(APP, 'data', 'icons')
CACHE_DEFAULT = os.environ.get('SWISS_ROADS_CACHE') or os.path.join(os.environ.get('TEMP', '/tmp'), 'swiss_roads_cache')
BOX_DEFAULT = (2630000, 1150000, 2662000, 1176000)    # Grindelwald, Lauterbrunnen, Interlaken east
VERSION = 1


def wgs2lv(lon, lat):
    p = (lat * 3600 - 169028.66) / 10000; l = (lon * 3600 - 26782.5) / 10000
    E = 2600072.37 + 211455.93 * l - 10938.51 * l * p - 0.36 * l * p * p - 44.54 * l ** 3
    N = 1200147.07 + 308807.95 * p + 3745.25 * l * l + 76.63 * p * p - 194.56 * l * l * p + 119.79 * p ** 3
    return E, N


# ---------------------------------------------------------------- stage 1: OSM extract
KEYS = ('amenity', 'tourism', 'man_made', 'natural', 'military', 'historic', 'barrier', 'shop', 'building', 'landuse',
        'avalanche_protection', 'summit:cross', 'summit_cross', 'route', 'emergency')
KEEPT = ('name', 'amenity', 'tourism', 'man_made', 'natural', 'military', 'historic', 'barrier', 'shop', 'building', 'landuse',
         'avalanche_protection', 'summit:cross', 'summit_cross', 'fence_type', 'recycling_type', 'backrest', 'ele', 'route',
         'ref', 'network', 'inscription', 'operator', 'bunker_type', 'crop', 'cross', 'location', 'crossing')


def node_kind(t):
    a, tu, mm, b = t.get('amenity'), t.get('tourism'), t.get('man_made'), t.get('barrier')
    if a in ('bench', 'recycling', 'townhall'): return True
    if tu in ('viewpoint', 'hotel', 'alpine_hut', 'wilderness_hut'): return True
    if mm in ('flagpole', 'cross', 'silo', 'summit_cross'): return True
    if t.get('natural') == 'peak': return True
    if t.get('summit:cross') or t.get('summit_cross'): return True
    if t.get('military') == 'bunker' or t.get('historic') in ('bunker', 'tank_trap') or b == 'tank_trap' or t.get('building') == 'bunker': return True
    if t.get('shop') == 'farm': return True
    return False


def way_kind(t):
    mm, b = t.get('man_made'), t.get('barrier')
    if mm in ('snow_fence', 'avalanche_protection', 'snow_net', 'silo') or b in ('avalanche_protection', 'snow_fence', 'tank_trap'): return True
    if t.get('avalanche_protection'): return True
    if t.get('historic') in ('tank_trap', 'bunker') or t.get('military') == 'bunker': return True
    if b == 'fence' and t.get('fence_type') == 'electric': return True
    if t.get('building') in ('farm', 'barn', 'farm_auxiliary', 'bunker', 'silo', 'hotel', 'cowshed', 'stable'): return True
    if t.get('tourism') in ('hotel', 'alpine_hut', 'wilderness_hut') or t.get('amenity') in ('recycling', 'townhall') or t.get('shop') == 'farm': return True
    if t.get('landuse') in ('farmyard', 'meadow', 'farmland'): return True
    return False


def extract(pbf, cache, box):
    import osmium
    e0, n0, e1, n1 = box
    inb = lambda E, N, m=0: e0 - m <= E <= e1 + m and n0 - m <= N <= n1 + m
    t0 = time.time(); nodes, ways, rels = [], {}, []
    # pass 1: tagged nodes (have locations), tagged ways (node refs), bicycle route relations (member way ids)
    for o in osmium.FileProcessor(pbf).with_filter(osmium.filter.KeyFilter(*KEYS)):
        t = dict(o.tags)
        if o.is_node():
            if not node_kind(t): continue
            E, N = wgs2lv(o.location.lon, o.location.lat)
            if inb(E, N): nodes.append(({k: v for k, v in t.items() if k in KEEPT}, round(E, 2), round(N, 2), o.id))
        elif o.is_way():
            if way_kind(t): ways[o.id] = ({k: v for k, v in t.items() if k in KEEPT}, [n.ref for n in o.nodes])
        elif o.is_relation():
            if t.get('route') in ('bicycle', 'mtb'):
                rels.append(({k: v for k, v in t.items() if k in KEEPT}, [m.ref for m in o.members if m.type == 'w'], o.id))
    print('pass 1', len(nodes), 'nodes', len(ways), 'ways', len(rels), 'routes', round(time.time() - t0), 's')
    # pass 2: the member ways of the routes (node refs + highway tags)
    want = set(w for _, ws, _ in rels for w in ws) - set(ways)
    rways = {}
    if want:
        for o in osmium.FileProcessor(pbf).with_filter(osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(osmium.filter.IdFilter(want)):
            rways[o.id] = ({'highway': o.tags.get('highway', '')}, [n.ref for n in o.nodes])
    print('pass 2', len(rways), 'route ways', round(time.time() - t0), 's')
    # pass 3: coordinates of every referenced node
    need = set(n for _, ns in ways.values() for n in ns) | set(n for _, ns in rways.values() for n in ns)
    loc = {}
    for o in osmium.FileProcessor(pbf).with_filter(osmium.filter.EntityFilter(osmium.osm.NODE)).with_filter(osmium.filter.IdFilter(need)):
        loc[o.id] = wgs2lv(o.location.lon, o.location.lat)
    print('pass 3', len(loc), 'node locations', round(time.time() - t0), 's')

    def geom(ns):
        g = [loc[n] for n in ns if n in loc]
        return [(round(E, 2), round(N, 2)) for E, N in g]
    W = []
    for wid, (t, ns) in ways.items():
        g = geom(ns)
        if len(g) < 2 or not any(inb(E, N, 200) for E, N in g): continue
        W.append((t, g, wid, ns[0] == ns[-1]))
    R = []
    for t, ws, rid in rels:
        segs = []
        for w in ws:
            if w not in rways: continue
            g = geom(rways[w][1])
            if len(g) >= 2 and any(inb(E, N, 200) for E, N in g): segs.append((w, g, rways[w][1][0], rways[w][1][-1]))
        if segs: R.append((t, segs, rid))
    os.makedirs(os.path.join(cache, 'icons'), exist_ok=True)
    fn = os.path.join(cache, 'icons', 'osm.pkl')
    pickle.dump({'pbf': os.path.basename(pbf), 'box': box, 'nodes': nodes, 'ways': W, 'routes': R}, open(fn + '.tmp', 'wb')); os.replace(fn + '.tmp', fn)
    from collections import Counter
    c = Counter()
    for t, *_ in nodes:
        for k in ('amenity', 'tourism', 'man_made', 'natural', 'military', 'historic', 'barrier', 'shop', 'summit:cross'):
            if k in t: c[f'n {k}={t[k]}'] += 1
    for t, *_ in W:
        for k in ('man_made', 'barrier', 'building', 'landuse', 'tourism', 'amenity', 'avalanche_protection', 'historic'):
            if k in t: c[f'w {k}={t[k]}'] += 1
    print(json.dumps(dict(c.most_common(60)), indent=0))
    print('wrote', fn, len(nodes), 'nodes', len(W), 'ways', len(R), 'routes', round(time.time() - t0), 's')


if __name__ == '__main__':
    a = sys.argv[1:]
    def opt(k, d=None):
        if k in a: i = a.index(k); v = a[i + 1]; del a[i:i + 2]; return v
        return d
    cache = opt('--cache', CACHE_DEFAULT)
    if a and a[0] == 'extract':
        box = tuple(float(v) for v in opt('--box', ','.join(map(str, BOX_DEFAULT))).split(','))
        extract(opt('--pbf'), cache, box)
    elif a and a[0] == 'build':
        force = '--force' in a; a = [x for x in a if x != '--force']
        import icons_build
        icons_build.main(a[1:], cache, force)
    else:
        print(__doc__)
