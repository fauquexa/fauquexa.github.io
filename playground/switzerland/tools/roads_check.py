"""Clipping / continuity check for the roads layer: counts overlaps in built tiles.

    python roads_check.py DATA_DIR tile [tile ...]      (DATA_DIR = folder with r/, g/; e.g. playground/switzerland/data/roads)

Per tile, against building footprints (forest_bldg: AV cadastre + swisstopo base.vt, cached like roads_tile.py):
  road_in_bldg_m2   surface triangles (roads, paths, sidewalks) whose centroid lies inside a footprint (inset 0.15 m)
  furn_in_bldg      furniture / parked cars standing inside a footprint
  furn_overlap      pairs of furniture closer than their footprints allow (poles 0.5 m, car vs pole 1.8 m, car vs car 2.0 m)
  poles_on_road     signs, lamps, stop posts standing on the carriageway asphalt
  hidden_underpass  short (<= 80 m) tunnel/covered road edges in the graph with no road surface drawn on them
  dead_end_at_rail  road/path graph ends (degree 1, not a tile portal) within 4 m of a rail line
"""
import sys, os, json, struct, pickle
import numpy as np
import shapely
from shapely.geometry import Polygon, Point, LineString
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
CACHE = os.environ.get('SWISS_ROADS_CACHE') or os.path.join(os.environ.get('TEMP', '/tmp'), 'swiss_roads_cache')
SURF = {0, 1, 2, 3, 4, 5, 6, 7, 8, 15, 16, 21, 22, 24, 28, 29}
CAR, BOLLARD, SHELTER = 9, 11, 6


def footprints(tile):
    E, N = map(int, tile.split('-')); fn = os.path.join(CACHE, 'bld', tile + '.pkl')
    if os.path.exists(fn): rings = pickle.load(open(fn, 'rb'))
    else:
        import requests, forest_bldg
        s = requests.Session(); s.headers['User-Agent'] = 'swiss3d-roads/1.0'
        rings = [r for r, e in forest_bldg.av_polys(E * 1000, N * 1000, s) if e] + [r for r, e in forest_bldg.vt_polys(E * 1000, N * 1000, s) if e]
        os.makedirs(os.path.dirname(fn), exist_ok=True); pickle.dump(rings, open(fn, 'wb'))
    ps = [Polygon(np.asarray(r)[:, :2] - [E * 1000, N * 1000]).buffer(0) for r in rings if len(r) >= 4]
    ps = [p for p in ps if p.area > 4]
    return unary_union(ps) if ps else None


def read_bin(fn):
    b = open(fn, 'rb').read(); ver = struct.unpack_from('<I', b, 4)[0]; small = ver & 0x10000
    E, N, zb, zs, nv, ni, nf = struct.unpack_from('<iiffIII', b, 8); o = 8 + 28 + 12
    G = 33 if ver & 0x20000 else 9; o += G * G * 4
    VS = 14 if ver & 0x40000 else 12
    vt = np.frombuffer(b, dtype=[('x', '<u2'), ('y', '<u2'), ('z', '<u2'), ('pal', 'u1'), ('hw', 'u1'), ('ex', 'i1'), ('ey', 'i1'), ('u', '<u2')] + ([('lift', '<i2')] if VS == 14 else []), count=nv, offset=o)
    o += nv * VS
    idx = np.frombuffer(b, dtype='<u2' if small else '<u4', count=ni, offset=o).astype(np.int64); o += ni * (2 if small else 4)
    ft = np.frombuffer(b, dtype=[('k', 'u1'), ('v', 'u1'), ('x', '<u2'), ('y', '<u2'), ('z', '<u2'), ('yaw', 'u1'), ('e', 'u1')], count=nf, offset=o)
    return vt, idx.reshape(-1, 3), ft


def check(data, tile):
    out = dict(road_in_bldg_m2=0.0, furn_in_bldg=0, furn_overlap=0, poles_on_road=0, hidden_underpass=0, dead_end_at_rail=0)
    rf = os.path.join(data, 'r', tile + '.bin'); gf = os.path.join(data, 'g', tile + '.json')
    bld = footprints(tile); bin_ = shapely.prepared.prep(bld.buffer(-0.15)) if bld is not None else None
    asph = None
    if os.path.exists(rf):
        vt, tri, ft = read_bin(rf)
        x, y = vt['x'] / 10.0, vt['y'] / 10.0; pal = vt['pal']; lift = vt['lift'] / 100.0 if 'lift' in vt.dtype.names else np.zeros(len(vt))
        t = tri[np.isin(pal[tri[:, 0]], list(SURF)) & (np.abs(lift[tri]).max(1) < 0.2)]
        cx, cy = x[t].mean(1), y[t].mean(1)
        ar = 0.5 * np.abs((x[t[:, 1]] - x[t[:, 0]]) * (y[t[:, 2]] - y[t[:, 0]]) - (x[t[:, 2]] - x[t[:, 0]]) * (y[t[:, 1]] - y[t[:, 0]]))
        if bin_ is not None:
            inside = np.array([bin_.contains(Point(a, b)) for a, b in zip(cx, cy)], bool) if len(cx) else np.zeros(0, bool)
            out['road_in_bldg_m2'] = round(float(ar[inside].sum()), 1)
        ta = t[np.isin(pal[t[:, 0]], [0, 1])]
        tris = [Polygon(np.stack([x[k], y[k]], 1)) for k in ta]
        tree = shapely.STRtree(tris) if tris else None
        fx, fy, fk = ft['x'] / 10.0, ft['y'] / 10.0, ft['k']
        for i in range(len(ft)):
            p = Point(fx[i], fy[i])
            if bld is not None and bld.contains(p): out['furn_in_bldg'] += 1
            if fk[i] not in (CAR, BOLLARD) and tree is not None and len(tree.query(p, predicate='within')): out['poles_on_road'] += 1
            for j in range(i):
                d = np.hypot(fx[i] - fx[j], fy[i] - fy[j])
                c = (fk[i] == CAR) + (fk[j] == CAR)
                if d < (0.5 if c == 0 else 1.8 if c == 1 else 2.0): out['furn_overlap'] += 1
        drawn = unary_union([Polygon(np.stack([x[k], y[k]], 1)).buffer(0.05) for k in t]) if len(t) else None
    else:
        drawn = None
    if os.path.exists(gf):
        g = json.load(open(gf)); deg = {}
        for e in g['edges']:
            for n in (e['a'], e['b']): deg[n] = deg.get(n, 0) + 1
        rails = [LineString([q[:2] for q in e['geom']]) for e in g['edges'] if 'r' in e['modes'] and len(e['geom']) > 1]
        rail = unary_union(rails) if rails else None
        for e in g['edges']:
            if 'r' in e['modes'] or len(e['geom']) < 2: continue
            ln = LineString([q[:2] for q in e['geom']])
            if e['flags'] & 2 and e['len'] <= 80 and e['cls'] not in ('footway', 'steps', 'path', 'cycleway'):
                mid = ln.interpolate(0.5, normalized=True)
                if drawn is None or not drawn.contains(mid): out['hidden_underpass'] += 1
            if rail is None: continue
            for n, q in ((e['a'], e['geom'][0]), (e['b'], e['geom'][-1])):
                if deg.get(n, 0) == 1 and not str(n).startswith('p') and rail.distance(Point(q[0], q[1])) < 4.0: out['dead_end_at_rail'] += 1
    return out


if __name__ == '__main__':
    data, tiles = sys.argv[1], sys.argv[2:]
    tot = {}
    for t in tiles:
        r = check(data, t); print(t, r, flush=True)
        for k, v in r.items(): tot[k] = round(tot.get(k, 0) + v, 1)
    print('TOTAL', tot)
