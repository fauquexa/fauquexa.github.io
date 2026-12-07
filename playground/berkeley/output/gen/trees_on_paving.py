"""Find trees whose TRUNK stands on paving (street, walk, plaza, bridge deck) and write the trunk-base list to remove.

    python -I output/gen/trees_on_paving.py [--src trees.glb] [--orig] [--write-js] [--json OUT] [--margin 0.3] [--frac 0.35]

Trees: output/trees.glb is rebuilt into single trees exactly as landmarks/trees/model.js splitTrees does (vertices welded at
1/40 m, connected pieces; bark pieces within 2.5 m of each other = one tree, based at its lowest piece; the base position is
the xz centre of that piece's bounding box, in the map's z scale). Trunk radius = half the xz extent of the lowest bark piece.
--orig reads the unbaked original (git rev ORIG_REV) and applies the runtime z scale; default is the current (baked) file, so
trees already removed by a landmark's clearTrees() are not counted.

Paving (polygons, map metres):
  street  roads/data.js SURF.asphalt (carriageways) + the 'road' layer of grounds* (the car roads they draw)
  walk    grounds* layers concrete asphalt brick pavers sett wood court courtg track, roads SURF.conc (and 'dg' is NOT paving)
  plaza   grounds* layer plaza
  bridge  creek/data.js BRIDGES (deck rectangle) + OSM ways with bridge=yes (buffered 1.5 m each side)
A tree is removed when its trunk disc (radius r + margin) lies at least FRAC on paving (the centre is then at or just beyond
the edge): the crown overhanging a path is NOT a reason, only the trunk. Order of categories: bridge, street, plaza, walk.
Output: output/gen/trees_on_paving.json (all removals with category) and, with --write-js, the KILL array in
landmarks/treeclear/model.js.
"""
import sys, os, json, re, base64, subprocess, math
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
import shapely
from shapely.geometry import Polygon, Point, LineString, box
from shapely.ops import unary_union
from shapely.strtree import STRtree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import glbio

HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.dirname(HERE); BERK = os.path.dirname(OUT)
LM = os.path.join(BERK, 'landmarks')
ORIG_REV = '06fed3e'
args = sys.argv[1:]
arg = lambda k, d=None: args[args.index(k) + 1] if k in args else d
MARGIN = float(arg('--margin', 0.3)); FRAC = float(arg('--frac', 0.35))
WELD = 40
LAT0, LON0 = 37.87206, -122.25782
MO = 111320 * math.cos(math.radians(LAT0))
def xz(lat, lon): return ((lon - LON0) * MO, -(lat - LAT0) * 110574)


# ------------------------------------------------------------------ trees
def load_trees(path, scale):
    j, b = glbio.read_glb(path)
    meshes = []
    for mi, pi, p in glbio.prim_list(j):
        mat = j['materials'][p['material']].get('name', '') if 'material' in p else ''
        if not re.search('foliage|bark|trunk', mat): continue
        pos = np.array(glbio.acc_view(j, b, p['attributes']['POSITION']), dtype=np.float32)
        if scale: glbio.scale_z(pos)
        idx = np.array(glbio.acc_view(j, b, p['indices'])).reshape(-1, 3).astype(np.int64)
        meshes.append((mat, pos, idx))
    return meshes


def split_trees(meshes):
    """-> list of trees {x, y, z, r, n_parts}. Same grouping as splitTrees (bark pieces only; crowns do not matter here)."""
    barks = []                                   # (x, z, ymin, xz extent) per bark piece
    for mat, pos, idx in meshes:
        if not re.search('bark|trunk', mat): continue
        P = pos.astype(np.float64)
        key = np.floor(P * WELD + 0.5).astype(np.int64)
        _, grp = np.unique(key, axis=0, return_inverse=True); grp = grp.ravel()
        T = grp[idx]                              # welded vertex ids per triangle
        nv = grp.max() + 1
        r = np.concatenate([T[:, 0], T[:, 0]]); c = np.concatenate([T[:, 1], T[:, 2]])
        g = coo_matrix((np.ones(len(r), np.int8), (r, c)), shape=(nv, nv))
        _, lab = connected_components(g, directed=False)
        tl = lab[T[:, 0]]                         # component per triangle
        vi = idx.ravel(); cl = np.repeat(tl, 3)
        X, Y, Z = P[vi, 0], P[vi, 1], P[vi, 2]
        ncomp = lab.max() + 1
        def agg(v, fn, init):
            o = np.full(ncomp, init); fn.at(o, cl, v); return o
        mnx, mxx = agg(X, np.minimum, 1e18), agg(X, np.maximum, -1e18)
        mny = agg(Y, np.minimum, 1e18)
        mnz, mxz = agg(Z, np.minimum, 1e18), agg(Z, np.maximum, -1e18)
        for c_ in np.unique(tl):
            barks.append(((mnx[c_] + mxx[c_]) / 2, (mnz[c_] + mxz[c_]) / 2, mny[c_], max(mxx[c_] - mnx[c_], mxz[c_] - mnz[c_]) / 2))
    B = np.array(barks)
    tree = cKDTree(B[:, :2])
    pairs = tree.query_pairs(2.5, output_type='ndarray')
    n = len(B)
    g = coo_matrix((np.ones(len(pairs), np.int8), (pairs[:, 0], pairs[:, 1])), shape=(n, n))
    _, lab = connected_components(g, directed=False)
    trees = []
    for k in range(lab.max() + 1):
        m = np.where(lab == k)[0]
        low = m[np.argmin(B[m, 2])]
        trees.append({'x': float(B[low, 0]), 'z': float(B[low, 1]), 'y': float(B[low, 2]), 'r': float(B[low, 3]), 'parts': int(len(m))})
    return trees


# ------------------------------------------------------------------ paving polygons
def rings_b64(b64):
    a = np.frombuffer(base64.b64decode(b64), dtype='<i2').astype(np.int64); k = 0; out = []
    def ring(k):
        n = a[k]; x = a[k + 1] * 32768 + a[k + 2]; z = a[k + 3] * 32768 + a[k + 4]; k += 5
        pts = [(x / 100, z / 100)]
        for _ in range(1, n):
            x += a[k]; z += a[k + 1]; k += 2; pts.append((x / 100, z / 100))
        return pts, k
    while k < len(a):
        nr = a[k]; k += 1; R = []
        for _ in range(nr):
            r, k = ring(k); R.append(r)
        out.append(R)
    return out


def rings_abs(b64):          # grounds/data.js: [n pieces] then per piece [nRings, per ring: count, x,z cm ...]
    a = np.frombuffer(base64.b64decode(b64), dtype='<i2').astype(np.int64); i = 0; n = a[i]; i += 1; P = []
    for _ in range(n):
        nr = a[i]; i += 1; R = []
        for _ in range(nr):
            c = a[i]; i += 1; R.append((a[i:i + 2 * c].reshape(-1, 2) / 100.0).tolist()); i += 2 * c
        if R: P.append(R)
    return P


def surf(m):
    s = open(os.path.join(LM, m, 'data.js'), encoding='utf8').read()
    return json.loads(re.search(r'export const SURF = (\{.*?\});\n', s, re.S).group(1))


def geom(P):
    gs = []
    for R in P:
        try: gs.append(Polygon(R[0], R[1:]).buffer(0))
        except Exception: pass
    return unary_union(gs) if gs else Polygon()


def layer(S, k, abs_=False):
    v = S.get(k)
    if not v: return Polygon()
    if isinstance(v, str): return geom(rings_abs(v) if abs_ else rings_b64(v))
    return geom(v)


def paving():
    cat = {'street': [], 'walk': [], 'plaza': [], 'bridge': []}
    rs = surf('roads')
    cat['street'].append(layer(rs, 'asphalt')); cat['walk'].append(layer(rs, 'conc'))
    for m in ['grounds', 'grounds2', 'groundsw', 'groundsne', 'groundsse']:
        S = surf(m)
        A = m == 'grounds'
        cat['street'].append(layer(S, 'road', A))
        cat['plaza'].append(layer(S, 'plaza', A))
        for k in ('concrete', 'asphalt', 'brick', 'pavers', 'sett', 'wood', 'court', 'courtg', 'track'):
            cat['walk'].append(layer(S, k, A))
    # bridges: creek module rectangles + OSM bridge ways
    cs = open(os.path.join(LM, 'creek', 'data.js'), encoding='utf8').read()
    BR = json.loads(re.search(r'export const BRIDGES = (\[.*?\]);\n', cs, re.S).group(1))
    for b in BR:
        ux, uz = b['ux'], b['uz']; vx, vz = -uz, ux; hl, hw = b['hl'] + 0.5, b['w'] / 2 + 0.3
        cx, cz = b['x'], b['z']
        cat['bridge'].append(Polygon([(cx - ux * hl - vx * hw, cz - uz * hl - vz * hw), (cx + ux * hl - vx * hw, cz + uz * hl - vz * hw),
                                      (cx + ux * hl + vx * hw, cz + uz * hl + vz * hw), (cx - ux * hl + vx * hw, cz - uz * hl + vz * hw)]))
    osm = json.load(open(os.path.join(BERK, 'life', 'opus', 'refs', 'osm_ways.json'), encoding='utf8'))['elements']
    ND = {e['id']: xz(e['lat'], e['lon']) for e in osm if e['type'] == 'node'}
    nbr = 0
    for e in osm:
        if e['type'] == 'way' and e.get('tags', {}).get('bridge') in ('yes', 'viaduct', 'movable', 'boardwalk'):
            pts = [ND[n] for n in e['nodes'] if n in ND]
            if len(pts) > 1:
                w = float(re.sub('[^0-9.]', '', e['tags'].get('width', '') or '') or 0) / 2 or 1.5
                cat['bridge'].append(LineString(pts).buffer(max(w, 1.5), cap_style='flat')); nbr += 1
    print('osm bridge ways:', nbr, '| creek bridges:', len(BR))
    return {k: unary_union([g for g in v if not g.is_empty]) for k, v in cat.items()}


def main():
    src = arg('--src')
    orig = '--orig' in args
    if orig:
        tmp = os.environ.get('TEMP', '.') + '/trees_original.glb'
        if not os.path.exists(tmp):
            top = subprocess.check_output(['git', 'rev-parse', '--show-toplevel'], cwd=HERE).decode().strip()
            open(tmp, 'wb').write(subprocess.check_output(['git', 'show', f'{ORIG_REV}:playground/berkeley/output/trees.glb'], cwd=top))
        src = tmp
    src = src or os.path.join(OUT, 'trees.glb')
    trees = split_trees(load_trees(src, orig))
    print('trees:', len(trees), 'from', src)
    P = paving()
    for k, g in P.items(): print(f'  {k}: area {g.area:.0f} m2')
    prep = {k: shapely.prepared.prep(g) for k, g in P.items()}
    res = []; counts = {k: 0 for k in P}
    for t in trees:
        r = max(t['r'], 0.1) + MARGIN
        disk = Point(t['x'], t['z']).buffer(r, 16)
        for k in ('bridge', 'street', 'plaza', 'walk'):
            if not prep[k].intersects(disk): continue
            f = disk.intersection(P[k]).area / disk.area
            if f >= FRAC:
                counts[k] += 1; res.append({'x': round(t['x'], 2), 'z': round(t['z'], 2), 'r': round(t['r'], 2), 'cat': k, 'frac': round(f, 2)}); break
    print('removed:', len(res), counts)
    for k in counts:
        print(k, [(d['x'], d['z']) for d in res if d['cat'] == k][:6])
    if arg('--plot'):
        import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
        x0, z0, x1, z1 = map(float, arg('--plot').split(',')); fig, ax = plt.subplots(figsize=(12, 12 * (z1 - z0) / (x1 - x0)))
        col = {'street': '#555', 'walk': '#bbb', 'plaza': '#dc8', 'bridge': '#8ad'}
        for k, g in P.items():
            for q in getattr(g.intersection(box(x0, z0, x1, z1)), 'geoms', [g.intersection(box(x0, z0, x1, z1))]):
                if q.geom_type == 'Polygon' and not q.is_empty:
                    ax.fill(*q.exterior.xy, color=col[k], alpha=.6, lw=0)
                    for h in q.interiors: ax.fill(*h.xy, color='white', lw=0)
        dead = {(d['x'], d['z']) for d in res}
        for t in trees:
            if x0 <= t['x'] <= x1 and z0 <= t['z'] <= z1:
                ax.add_patch(plt.Circle((t['x'], t['z']), max(t['r'], .2), color='r' if (round(t['x'], 2), round(t['z'], 2)) in dead else 'g', alpha=.9))
        ax.set_xlim(x0, x1); ax.set_ylim(z1, z0); ax.set_aspect('equal'); fig.savefig(arg('--plot-out'), dpi=80)
    out = arg('--json', os.path.join(HERE, 'trees_on_paving.json'))
    json.dump({'checked': len(trees), 'counts': counts, 'margin': MARGIN, 'frac': FRAC, 'trees': res}, open(out, 'w'), indent=0)
    if '--write-js' in args:
        p = os.path.join(LM, 'treeclear', 'model.js')
        s = open(p, encoding='utf8').read()
        body = ''.join(f'  [{d["x"]}, {d["z"]}],\n' for d in sorted(res, key=lambda d: (d['x'], d['z'])))
        s = re.sub(r'export const KILL = \[.*?\n\];', 'export const KILL = [\n' + body + '];', s, flags=re.S)
        open(p, 'w', encoding='utf8').write(s); print('wrote', p)


main()
