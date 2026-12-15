"""Berkeley Lab (LBNL hill campus) base layer: terrain tile, roads/paths/parking, generic buildings, trees.

    python gen/build_lbnl.py --raw RAWDIR [--only terrain,site,buildings,trees] [--preview DIR]

RAWDIR (kept OUT of the repo) holds the two downloads this needs:
  dem.tif   USGS 3DEP elevation (float32 GeoTIFF, EPSG:4326, metres), fetched with
            https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage
              ?bbox=-122.2565,37.8676,-122.2365,37.8820&bboxSR=4326&imageSR=4326&size=1760,1600&format=tiff&pixelType=F32
              &interpolation=RSP_BilinearInterpolation&f=image
  osm.json  Overpass "out geom" of buildings, highways, natural, landuse, parking, waterway in the same box
            (see PLAN.md in the scratchpad / the query at the top of lbnl/README in this docstring's history)
Writes (all stamped zBaked, i.e. already on the map's 110574 m/deg north-south scale; no runtime rewrite):
  output/lbnl/terrain.glb   the terrain tile. Same 5.01 x 4.67 m lattice as terrain_clean.glb, the seam vertices ARE the
                            existing terrain's vertices (same x, z, y), so there is no crack; the DEM is blended onto the
                            existing heights over ~250 m (the old terrain differs from the DEM by up to +-30 m)
  output/lbnl/site.glb      roads, parking, paths, steps, streams draped on that terrain (materials of site_features.glb)
  output/zones/zone_lbnl.glb  generic buildings (zone-style meshes, one per material); .mc.glb = same bytes (not packed)
  output/lbnl/trees.glb     trunks and crowns in the existing tree styles (welded, primitive extras unweld=1)
  output/lbnl/lbnl.json     bounds, building list (names, positions, heights), stats
Everything outside the old terrain's bounding box only (the old zones/site/terrain are never touched).
"""
import sys, os, json, math, struct, time, hashlib
import numpy as np
from scipy import ndimage
from PIL import Image
import shapely
from shapely.geometry import Polygon, MultiPolygon, LineString, Point, box, MultiPoint
from shapely.ops import unary_union, linemerge, polygonize

HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import glbio

args = sys.argv[1:]
def opt(name, default=None):
    return args[args.index(name) + 1] if name in args else default
RAW = opt('--raw'); ONLY = (opt('--only') or 'terrain,site,buildings,trees').split(',')
PREVIEW = opt('--preview')
LBDIR = os.path.join(OUT, 'lbnl'); os.makedirs(LBDIR, exist_ok=True)

LAT0, LON0 = 37.87206, -122.25782
ML = 110574.0; MO = 111320.0 * math.cos(math.radians(LAT0))
def ll2xz(lat, lon): return (lon - LON0) * MO, -(lat - LAT0) * ML
def xz2ll(x, z): return LAT0 - z / ML, LON0 + x / MO

# ---------------------------------------------------------------------------------------------------------------------
# existing terrain lattice
# ---------------------------------------------------------------------------------------------------------------------
ej, eb = glbio.read_glb(os.path.join(OUT, 'terrain_clean.glb'))
_p = ej['meshes'][0]['primitives'][0]
EPOS = np.array(glbio.acc_view(ej, eb, _p['attributes']['POSITION']))
NC0, NR0 = 320, 200
EX = EPOS[:, 0].reshape(NR0, NC0); EY = EPOS[:, 1].reshape(NR0, NC0); EZ = EPOS[:, 2].reshape(NR0, NC0)
assert np.abs(EX - EX[0]).max() == 0 and np.abs(EZ.T - EZ[:, 0]).max() == 0
X0, DX = float(EX[0, 0]), float(EX[0, -1] - EX[0, 0]) / (NC0 - 1)
Z0, DZ = float(EZ[0, 0]), float(EZ[-1, 0] - EZ[0, 0]) / (NR0 - 1)
OLD_BBOX = (float(EX[0, 0]), float(EZ[0, 0]), float(EX[0, -1]), float(EZ[-1, 0]))   # xmin, zmin, xmax, zmax

# new window (lattice indices, inclusive nodes)
C_MIN = int(math.ceil((150 - X0) / DX)); C_MAX = NC0 - 1 + int(math.ceil((1620 - OLD_BBOX[2]) / DX))
R_MIN = int(math.floor((-1050 - Z0) / DZ)); R_MAX = NR0 - 1
NCOL = C_MAX - C_MIN + 1; NROW = R_MAX - R_MIN + 1
def node_x(c): return X0 + c * DX
def node_z(r): return Z0 + r * DZ
def is_old_cell(c, r): return 0 <= c <= NC0 - 2 and 0 <= r <= NR0 - 2      # cell with its corner (c, r) inside the old lattice
def is_old_node(c, r): return 0 <= c <= NC0 - 1 and 0 <= r <= NR0 - 1

# DEM -------------------------------------------------------------------------------------------------------------------
def load_dem():
    im = Image.open(os.path.join(RAW, 'dem.tif')); a = np.array(im).astype(np.float32)
    lon0, lat0, lon1, lat1 = -122.2565, 37.8676, -122.2365, 37.8820
    a = ndimage.gaussian_filter(a, 2.0)       # ~2 px (= 2 m) so the 5 m grid does not alias the 1 m surface
    return a, (lon0, lat0, lon1, lat1)
def dem_at(a, bb, x, z):
    lat, lon = xz2ll(x, z); H, W = a.shape
    u = (lon - bb[0]) / (bb[2] - bb[0]) * W - 0.5; v = (bb[3] - lat) / (bb[3] - bb[1]) * H - 0.5
    return ndimage.map_coordinates(a, [v, u], order=1, mode='nearest')

def build_height_grid():
    """HY[r - R_MIN, c - C_MIN] = y of every lattice node of the window (existing nodes: the existing y)."""
    a, bb = load_dem()
    cc, rr = np.meshgrid(np.arange(C_MIN, C_MAX + 1), np.arange(R_MIN, R_MAX + 1))
    xs = X0 + cc * DX; zs = Z0 + rr * DZ
    dem = dem_at(a, bb, xs, zs).astype(np.float64) - 50.0
    old = (cc >= 0) & (cc <= NC0 - 1) & (rr >= 0) & (rr <= NR0 - 1)
    # offset (old terrain minus DEM) on the seam nodes: smoothed along the seam, then spread to the new nodes by the nearest
    # seam node, held for 60 m and faded out by 250 m
    off = np.zeros(dem.shape); seam = np.zeros(dem.shape, bool)
    for r in range(R_MIN, R_MAX + 1):
        for c in (NC0 - 1,):
            seam[r - R_MIN, c - C_MIN] = True
    for c in range(C_MIN, NC0):
        seam[0 - R_MIN, c - C_MIN] = True
    old_y = np.full(dem.shape, np.nan)
    ii = np.where(old)
    old_y[ii] = EY[rr[ii], cc[ii]]
    raw_off = np.where(seam, old_y - dem, np.nan)
    # smooth along the seam: gaussian on the ordered seam (east edge top->bottom, then north edge west->east), sigma 5 nodes
    order = [(r, NC0 - 1) for r in range(R_MAX, 0, -1)] + [(0, c) for c in range(NC0 - 1, C_MIN - 1, -1)]
    seq = np.array([raw_off[r - R_MIN, c - C_MIN] for r, c in order])
    seq_s = ndimage.gaussian_filter1d(seq, 6, mode='nearest')
    raw = np.zeros(dem.shape)
    for (r, c), v, v0 in zip(order, seq_s, seq):
        off[r - R_MIN, c - C_MIN] = v; raw[r - R_MIN, c - C_MIN] = v0
    # nearest seam node for every node
    dist, (ir, ic) = ndimage.distance_transform_edt(~seam, return_indices=True)
    spread = off[ir, ic]
    dist_m0 = dist * 0.5 * (DX + abs(DZ))
    spread = spread + (raw[ir, ic] - spread) * np.clip(1 - dist_m0 / 35.0, 0, 1) ** 2     # the raw (unsmoothed) offset right at the seam, so the surface continues exactly
    dm = np.hypot(dist * DX * (1.0), 0) if False else dist * 0.5 * (DX + abs(DZ))
    w = np.clip(1 - np.clip((dm - 60) / 190.0, 0, 1), 0, 1); w = 0.5 - 0.5 * np.cos(np.pi * w)   # 1 inside 60 m, 0 beyond 250 m
    HY = dem + spread * w
    HY[old] = old_y[old]
    return HY.astype(np.float64), a, bb

HY = None
def H(x, z):
    """y of the terrain (old + new tile) at world x, z (arrays), following the mesh's own triangles (diagonal (r,c+1)-(r+1,c))."""
    x = np.asarray(x, float); z = np.asarray(z, float)
    fc = (x - X0) / DX - C_MIN; fr = (z - Z0) / DZ - R_MIN
    c = np.clip(np.floor(fc).astype(int), 0, NCOL - 2); r = np.clip(np.floor(fr).astype(int), 0, NROW - 2)
    u = np.clip(fc - c, 0, 1); w = np.clip(fr - r, 0, 1)
    hA = HY[r, c]; hB = HY[r + 1, c]; hC = HY[r, c + 1]; hD = HY[r + 1, c + 1]
    t1 = hA + u * (hC - hA) + w * (hB - hA)
    t2 = hD + (1 - u) * (hB - hD) + (1 - w) * (hC - hD)
    return np.where(u + w <= 1, t1, t2)

# ---------------------------------------------------------------------------------------------------------------------
# GLB writer (layout of the other campus GLBs: one node per mesh, POSITION + TEXCOORD_0 + uint32 index, one bufferView each)
# ---------------------------------------------------------------------------------------------------------------------
def material_defs():
    defs = {}
    for f in ('site_features.glb', 'zones/zone_m_ne.glb', 'trees.glb', 'props.glb', 'terrain_clean.glb'):
        j, _ = glbio.read_glb(os.path.join(OUT, f))
        for m in j['materials']:
            defs.setdefault(m['name'], m)
    return defs
MATDEFS = None

def write_glb(path, meshes, extras=None, weld=True, unweld_flag=False):
    """meshes: list of (name, material_name, pos (N,3) float, uv (N,2) float, idx (M,3) int). Vertices are welded (exact
    position + uv) unless weld=False. unweld_flag: primitive extras {unweld: 1} so the app expands it back to a triangle soup."""
    global MATDEFS
    if MATDEFS is None: MATDEFS = material_defs()
    binb = bytearray(); bvs = []; accs = []; jm = []; nodes = []; mats = []; matidx = {}
    def add_view(arr, target):
        while len(binb) % 4: binb.append(0)
        off = len(binb); binb.extend(arr.tobytes()); bvs.append({'buffer': 0, 'byteOffset': off, 'byteLength': arr.nbytes, 'target': target}); return len(bvs) - 1
    for (name, mat, pos, uv, idx) in meshes:
        if len(idx) == 0: continue
        pos = np.asarray(pos, np.float32); uv = np.asarray(uv, np.float32); idx = np.asarray(idx, np.int64).reshape(-1)
        if weld:
            key = np.ascontiguousarray(np.c_[np.round(pos.astype(np.float64) * 1000), np.round(uv.astype(np.float64) * 10000)]).astype(np.int64)
            _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
            inv = inv.reshape(-1)
            pos = pos[first]; uv = uv[first]; idx = inv[idx]
        if mat not in matidx:
            d = json.loads(json.dumps(MATDEFS[mat])); d['doubleSided'] = False; matidx[mat] = len(mats); mats.append(d)
        idx = idx.astype(np.uint32)
        vp = add_view(pos, 34962); vt = add_view(uv, 34962); vi = add_view(idx, 34963)
        accs.append({'bufferView': vp, 'componentType': 5126, 'count': len(pos), 'type': 'VEC3', 'min': pos.min(0).tolist(), 'max': pos.max(0).tolist()})
        accs.append({'bufferView': vt, 'componentType': 5126, 'count': len(uv), 'type': 'VEC2'})
        accs.append({'bufferView': vi, 'componentType': 5125, 'count': len(idx), 'type': 'SCALAR'})
        prim = {'attributes': {'POSITION': len(accs) - 3, 'TEXCOORD_0': len(accs) - 2}, 'indices': len(accs) - 1, 'material': matidx[mat], 'mode': 4}
        if unweld_flag: prim['extras'] = {'unweld': 1}
        jm.append({'name': name, 'primitives': [prim]}); nodes.append({'mesh': len(jm) - 1, 'name': name})
    j = {'asset': {'version': '2.0', 'generator': 'gen/build_lbnl.py', 'extras': {'zBaked': 1}},
         'scene': 0, 'scenes': [{'nodes': list(range(len(nodes))), 'extras': dict({'zBaked': 1}, **(extras or {}))}],
         'nodes': nodes, 'meshes': jm, 'materials': mats, 'accessors': accs, 'bufferViews': bvs, 'buffers': [{'byteLength': 0}]}
    glbio.write_glb(path, j, binb)
    return sum(len(a) for a in [m[4] for m in meshes]) // 3 if False else None

# ---------------------------------------------------------------------------------------------------------------------
# terrain
# ---------------------------------------------------------------------------------------------------------------------
def region_cells():
    """(c, r) of the lower-left node of every new cell: all cells of the window that are not inside the old lattice."""
    cs, rs = np.meshgrid(np.arange(C_MIN, C_MAX), np.arange(R_MIN, R_MAX))
    new = ~((cs >= 0) & (cs <= NC0 - 2) & (rs >= 0) & (rs <= NR0 - 2))
    return cs[new], rs[new]

def build_terrain():
    cs, rs = region_cells()
    nid = -np.ones((NROW, NCOL), np.int64)
    used = np.zeros((NROW, NCOL), bool)
    for dc, dr in ((0, 0), (1, 0), (0, 1), (1, 1)):
        used[rs + dr - R_MIN, cs + dc - C_MIN] = True
    ys, xs = np.where(used); nid[ys, xs] = np.arange(len(ys))
    c = xs + C_MIN; r = ys + R_MIN
    px = X0 + c * DX; pz = Z0 + r * DZ
    # the seam nodes are the old terrain's own vertices: identical float32 x, z, y
    old = (c >= 0) & (c <= NC0 - 1) & (r >= 0) & (r <= NR0 - 1)
    px = px.astype(np.float32); pz = pz.astype(np.float32)
    px[old] = EX[r[old], c[old]]; pz[old] = EZ[r[old], c[old]]
    py = HY[ys, xs].astype(np.float32)
    py[old] = EY[r[old], c[old]]
    pos = np.c_[px, py, pz]
    uv = np.c_[px / 16.0, 1.0 - pz * 0.0629216].astype(np.float32)   # the old terrain's mapping (u = x/16, v = 1 - z/15.89)
    a = nid[rs - R_MIN, cs - C_MIN]; b = nid[rs + 1 - R_MIN, cs - C_MIN]; cc_ = nid[rs - R_MIN, cs + 1 - C_MIN]; d = nid[rs + 1 - R_MIN, cs + 1 - C_MIN]
    tris = np.concatenate([np.c_[a, b, cc_], np.c_[cc_, b, d]])
    write_glb(os.path.join(LBDIR, 'terrain.glb'), [('lbnl_terrain', 'terrain_game_grass', pos, uv, tris)], weld=False)
    print('terrain: %d verts, %d tris, y %.1f..%.1f' % (len(pos), len(tris), py.min(), py.max()))
    return pos, tris

# ---------------------------------------------------------------------------------------------------------------------
# OSM
# ---------------------------------------------------------------------------------------------------------------------
def load_osm():
    d = json.load(open(os.path.join(RAW, 'osm.json'), encoding='utf-8'))
    return d['elements']

def pts_xz(geom):
    return [ll2xz(p['lat'], p['lon']) for p in geom]

def element_polygons(e):
    """Polygons (shapely, in x/z) of a closed way or a multipolygon relation."""
    if e['type'] == 'way':
        g = e.get('geometry')
        if not g or len(g) < 4: return []
        p = pts_xz(g)
        if p[0] != p[-1]: return []
        poly = Polygon(p)
        if not poly.is_valid: poly = poly.buffer(0)
        return [x for x in ([poly] if poly.geom_type == 'Polygon' else list(getattr(poly, 'geoms', []))) if x.area > 0.5]
    if e['type'] == 'relation':
        outs, ins = [], []
        for m in e.get('members', []):
            if m.get('type') != 'way' or not m.get('geometry'): continue
            (ins if m.get('role') == 'inner' else outs).append(LineString(pts_xz(m['geometry'])))
        if not outs: return []
        res = list(polygonize(linemerge(outs)))
        if ins:
            holes = list(polygonize(linemerge(ins)))
            res = [r.difference(unary_union(holes)) if holes else r for r in res]
        out = []
        for r in res:
            out += [x for x in ([r] if r.geom_type == 'Polygon' else list(getattr(r, 'geoms', []))) if x.geom_type == 'Polygon' and x.area > 0.5]
        return out
    return []

def window_region():
    full = box(node_x(C_MIN), node_z(R_MIN), node_x(C_MAX), node_z(R_MAX))
    old = box(OLD_BBOX[0], OLD_BBOX[1], OLD_BBOX[2], OLD_BBOX[3])
    core = box(-3000, OLD_BBOX[1] + 3.0, OLD_BBOX[2] - 3.0, 3000)       # the old terrain minus a 3 m rim on its north and east sides
    return full.difference(core), full, old     # the new area, overlapping 3 m into the old terrain

# ---------------------------------------------------------------------------------------------------------------------
# draped polygons
# ---------------------------------------------------------------------------------------------------------------------
def tri_up(p, a, b, c):
    return ((p[b][1] - p[a][1]) * (p[c][0] - p[a][0]) - (p[b][0] - p[a][0]) * (p[c][1] - p[a][1])) > 0

def triangulate(poly, L=4.5):
    """Constrained Delaunay of a polygon (with holes) refined so that no edge is longer than L (conforming: shared midpoints).
    Returns (verts (N,2), tris (M,3)) with counter-clockwise-from-above (up-facing) triangles."""
    try:
        tris_g = shapely.constrained_delaunay_triangles(poly)
    except Exception:
        return np.zeros((0, 2)), np.zeros((0, 3), int)
    vid = {}; V = []; T = []
    for g in tris_g.geoms:
        c = list(g.exterior.coords)[:3]; t = []
        for p in c:
            k = (round(p[0], 4), round(p[1], 4))
            if k not in vid: vid[k] = len(V); V.append(k)
            t.append(vid[k])
        if len(set(t)) == 3: T.append(t)
    V = [list(v) for v in V]; T = [list(t) for t in T]
    for _ in range(8):
        mid = {}; n0 = len(V); split = False
        def midpoint(a, b):
            nonlocal split
            k = (a, b) if a < b else (b, a)
            m = mid.get(k)
            if m is None:
                pa, pb = V[a], V[b]
                if (pa[0] - pb[0]) ** 2 + (pa[1] - pb[1]) ** 2 > L * L:
                    V.append([(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2]); m = len(V) - 1; split = True
                else: m = -1
                mid[k] = m
            return m
        NT = []
        # decide every edge first (so both triangles sharing it agree), then rebuild
        for t in T:
            for i in range(3): midpoint(t[i], t[(i + 1) % 3])
        if not split: break
        for t in T:
            a, b, c = t
            mab = mid[(a, b) if a < b else (b, a)]; mbc = mid[(b, c) if b < c else (c, b)]; mca = mid[(c, a) if c < a else (a, c)]
            f = (mab >= 0) + 2 * (mbc >= 0) + 4 * (mca >= 0)
            if f == 0: NT.append(t)
            elif f == 7: NT += [[a, mab, mca], [mab, b, mbc], [mca, mbc, c], [mab, mbc, mca]]
            elif f == 1: NT += [[a, mab, c], [mab, b, c]]
            elif f == 2: NT += [[a, b, mbc], [a, mbc, c]]
            elif f == 4: NT += [[a, b, mca], [mca, b, c]]
            elif f == 3: NT += [[a, mab, c], [mab, b, mbc], [mab, mbc, c]]
            elif f == 6: NT += [[a, b, mbc], [a, mbc, mca], [mca, mbc, c]]
            elif f == 5: NT += [[a, mab, mca], [mab, b, c], [mab, c, mca]]
        T = NT
    V = np.array(V, float); T = np.array(T, int)
    if len(T):
        a, b, c = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
        s = (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0]) - (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1])
        T[s <= 0] = T[s <= 0][:, [0, 2, 1]]
    return V, T

def polys_of(g):
    if g.is_empty: return []
    if g.geom_type == 'Polygon': return [g]
    return [x for x in getattr(g, 'geoms', []) if x.geom_type == 'Polygon']

class Mesh:
    """Accumulates indexed triangles for one material."""
    def __init__(self): self.pos = []; self.uv = []; self.idx = []; self.n = 0
    def add(self, pos, uv, tris):
        if len(tris) == 0: return
        self.pos.append(np.asarray(pos, float)); self.uv.append(np.asarray(uv, float)); self.idx.append(np.asarray(tris) + self.n); self.n += len(pos)
    def arrays(self):
        if not self.pos: return np.zeros((0, 3)), np.zeros((0, 2)), np.zeros((0, 3), int)
        return np.concatenate(self.pos), np.concatenate(self.uv), np.concatenate(self.idx)
    @property
    def ntri(self): return sum(len(i) for i in self.idx)

def drape(mesh, poly, off, uvscale, uvoff=(0, 0), flip_v=True, L=4.5, yfun=None):
    for p in polys_of(poly):
        V, T = triangulate(p, L)
        if len(T) == 0: continue
        y = (yfun(V[:, 0], V[:, 1]) if yfun else H(V[:, 0], V[:, 1])) + off
        pos = np.c_[V[:, 0], y, V[:, 1]]
        uv = np.c_[V[:, 0] * uvscale + uvoff[0], (-V[:, 1] if flip_v else V[:, 1]) * uvscale + uvoff[1]]
        mesh.add(pos, uv, T)

HW = {'motorway': 12, 'trunk': 11, 'primary': 10, 'secondary': 9, 'tertiary': 7.6, 'unclassified': 6.2, 'residential': 6.4, 'living_street': 5.4, 'service': 4.6}
PATHW = {'footway': 2.0, 'path': 1.5, 'pedestrian': 3.0, 'cycleway': 2.4, 'track': 3.2, 'bridleway': 1.6, 'steps': 2.2, 'corridor': 1.8}

def gather_network(els, reg):
    roads, paths, steps, parking, water = [], [], [], [], []
    bridges = []
    for e in els:
        t = e.get('tags', {})
        if e['type'] == 'way' and e.get('geometry') and 'highway' in t:
            if t.get('tunnel') in ('yes', 'culvert', 'building_passage') or t['highway'] in ('proposed', 'construction', 'abandoned', 'platform', 'bus_stop', 'raceway', 'elevator'): continue
            if t.get('footway') in ('access_aisle', 'traffic_island'): continue
            line = LineString(pts_xz(e['geometry']))
            if line.length < 1: continue
            h = t['highway']; br = t.get('bridge') in ('yes', 'viaduct', 'boardwalk')
            if br:
                bridges.append((line, HW.get(h, PATHW.get(h, 2.0)))); continue
            if h in HW:
                w = HW[h]
                if h == 'service': w = 3.6 if t.get('service') in ('driveway', 'parking_aisle', 'alley') else 4.6
                roads.append(line.buffer(w / 2, cap_style='flat', join_style='round'))
            elif h == 'steps': steps.append(line.buffer(PATHW['steps'] / 2, cap_style='flat'))
            elif h in PATHW:
                paths.append(line.buffer(PATHW[h] / 2, cap_style='flat', join_style='round'))
        elif t.get('amenity') == 'parking' and 'building' not in t and t.get('parking') not in ('multi-storey', 'underground', 'rooftop'):
            parking += element_polygons(e)
        elif t.get('waterway') in ('stream', 'river', 'canal') and e['type'] == 'way' and e.get('geometry') and t.get('tunnel') != 'culvert':
            water.append(LineString(pts_xz(e['geometry'])).buffer(0.9, cap_style='flat'))
    def clip(parts):
        if not parts: return Polygon()
        return unary_union(parts).intersection(reg)
    road_u = clip(roads); park_u = clip(parking).difference(road_u.buffer(0.01)); path_u = clip(paths); step_u = clip(steps)
    path_u = path_u.difference(step_u.buffer(0.01))
    return {'road': road_u, 'park': park_u, 'path': path_u, 'step': step_u, 'water': clip(water), 'bridges': bridges}

def build_site():
    els = load_osm(); region, full, old = window_region(); reg = region
    N = gather_network(els, reg); road_u, park_u, path_u, step_u, water_u, bridges = N['road'], N['park'], N['path'], N['step'], N['water'], N['bridges']
    meshes = {'asphalt': Mesh(), 'path_light': Mesh(), 'light_concrete': Mesh(), 'creek_water': Mesh(), 'dark_concrete': Mesh()}
    drape(meshes['asphalt'], park_u, 0.14, 0.125, (0, 1.24), L=8.0)
    drape(meshes['asphalt'], road_u, 0.22, 0.125, (0, 1.24), L=6.5)
    drape(meshes['path_light'], path_u, 0.30, 1 / 5.95, L=6.0)
    drape(meshes['light_concrete'], step_u, 0.36, 1 / 6.0, L=3.0)
    drape(meshes['creek_water'], water_u, 0.07, 1 / 8.0, L=5.0)
    # bridges: straight deck between the two ends, 0.45 m thick slab (dark concrete) under a road/path surface
    for line, w in bridges:
        poly = line.buffer(w / 2, cap_style='flat').intersection(reg)
        if poly.is_empty: continue
        a, b = line.coords[0], line.coords[-1]
        ha, hb = float(H(a[0], a[1])), float(H(b[0], b[1]))
        d = np.array([b[0] - a[0], b[1] - a[1]]); dl = float(d @ d) or 1.0
        def yf(x, z, ha=ha, hb=hb, a=a, d=d, dl=dl):
            t = np.clip(((x - a[0]) * d[0] + (z - a[1]) * d[1]) / dl, 0, 1); return np.maximum(ha + t * (hb - ha), H(x, z) - 0.0)
        drape(meshes['dark_concrete'], poly, 0.0, 0.1, L=3.0, yfun=yf)
        drape(meshes['path_light' if w < 4 else 'asphalt'], poly, 0.12, 1 / 5.95 if w < 4 else 0.125, L=3.0, yfun=yf)
    out = []
    for m, M in meshes.items():
        p, uv, i = M.arrays(); out.append(('lbnl_site_' + m, m, p, uv, i)); print('site', m, len(p), 'verts', len(i), 'tris')
    write_glb(os.path.join(LBDIR, 'site.glb'), out, weld=False)
    return meshes


# ---------------------------------------------------------------------------------------------------------------------
# generic buildings
# ---------------------------------------------------------------------------------------------------------------------
def rng_for(key):
    return np.random.default_rng(int(hashlib.md5(str(key).encode()).hexdigest()[:12], 16))

def old_occupancy():
    """2 m cells holding a wall or roof triangle of the existing zone buildings."""
    cells = set()
    skip = ('foliage_', 'bark_', 'grass_glade', 'asphalt', 'plaza_paver', 'stadium_turf', 'lamp_glow', 'creek', 'terrain', 'tree_')
    for f in ('zone_m_nw', 'zone_m_ne', 'zone_m_sw', 'zone_m_se'):
        j, b = glbio.read_glb(os.path.join(OUT, 'zones', f + '.glb'))
        for mi, m in enumerate(j['meshes']):
            p = m['primitives'][0]
            if j['materials'][p['material']]['name'].startswith(skip): continue
            pos = np.array(glbio.acc_view(j, b, p['attributes']['POSITION'])); idx = np.array(glbio.acc_view(j, b, p['indices'])).reshape(-1, 3)
            c = pos[idx].mean(1)
            keep = c[:, 0] > 100
            k = np.unique(np.floor(c[keep][:, [0, 2]] / 2).astype(np.int64), axis=0)
            cells.update(map(tuple, k))
    return cells

def is_existing(poly, cells):
    minx, minz, maxx, maxz = poly.bounds
    xs = np.arange(minx + 1.5, maxx, 3.0); zs = np.arange(minz + 1.5, maxz, 3.0)
    pts = [Point(poly.representative_point())] + [Point(x, z) for x in xs for z in zs if poly.contains(Point(x, z))]
    hit = 0
    for p in pts:
        cx, cz = int(math.floor(p.x / 2)), int(math.floor(p.y / 2))
        if any((cx + a, cz + b) in cells for a in (-1, 0, 1) for b in (-1, 0, 1)): hit += 1
    return hit / max(1, len(pts)) >= 0.35

WALLS = [('light_concrete', 3), ('precast_warm', 2), ('cream_stucco', 2), ('tan_stucco', 1), ('steel_white', 2), ('brutalist_concrete', 1), ('berkeley_concrete', 2)]
ROOFS = [('flat_gravel_roof', 3), ('metal_roof_gray', 2), ('flat_dark_roof', 2)]
GLASS = [('glass_blue', 3), ('glass_dark', 2), ('glass_teal', 2), ('glass_warm', 1)]
HOUSE_WALLS = [('cream_stucco', 3), ('tan_stucco', 2), ('wood_cedar', 2), ('redwood_shingle', 1), ('warm_limestone', 1)]
HOUSE_ROOFS = [('redwood_shingle', 2), ('slate_roof', 2), ('terracotta_tile', 2), ('terracotta_dark', 1)]
def pick(r, table):
    names = [n for n, w in table]; w = np.array([w for n, w in table], float); return names[int(r.choice(len(names), p=w / w.sum()))]

def est_height(t, area, r, house):
    def num(s):
        try: return float(str(s).replace('m', '').replace(',', '.').split(';')[0].strip())
        except Exception: return None
    if 'height' in t and num(t['height']): return max(2.5, num(t['height']))
    if 'building:levels' in t and num(t['building:levels']): return max(3.0, num(t['building:levels']) * 3.3 + 0.8)
    b = t.get('building', 'yes')
    if b in ('garage', 'garages', 'carport', 'shed', 'hut', 'cabin', 'kiosk', 'service'): return 2.9 + r.random() * 0.5
    if house or b in ('house', 'detached', 'residential', 'semidetached_house', 'bungalow'): return 5.6 + r.random() * 2.0
    if b in ('apartments', 'dormitory'): return 10.5 + r.random() * 3.5
    if b == 'storage_tank' or t.get('man_made') == 'storage_tank': return 8.0
    if area < 40: return 3.2
    if area < 150: return 4.6 + r.random() * 1.2
    if area < 450: return 7.4 + r.random() * 2.2
    if area < 1100: return 10.8 + r.random() * 2.5
    if area < 2300: return 13.5 + r.random() * 3.0
    return 16.5 + r.random() * 3.5

def sample_edge(p, q, step=5.0):
    n = max(1, int(math.ceil(math.hypot(q[0] - p[0], q[1] - p[1]) / step)))
    return [(p[0] + (q[0] - p[0]) * i / n, p[1] + (q[1] - p[1]) * i / n) for i in range(n + 1)]

def orient_ring(coords, positive):
    c = list(coords)[:-1] if coords[0] == coords[-1] else list(coords)
    a2 = sum(c[i][0] * c[(i + 1) % len(c)][1] - c[(i + 1) % len(c)][0] * c[i][1] for i in range(len(c)))
    return c if (a2 > 0) == positive else c[::-1]

def add_quad(M, a, b, c, d, uva, uvb, uvc, uvd):
    """quad a,b,c,d (counter-clockwise seen from the front) as two triangles"""
    M.add([a, b, c, d], [uva, uvb, uvc, uvd], [[0, 1, 2], [0, 2, 3]])

def wall_strip(M, p, q, yb_p, yb_q, yt, out, off, u0, scale=10.6, yoff=0.0):
    """Quad on the edge p->q (outward normal `out`), from yb to yt, pushed out by off. Bottom/top given per end."""
    px, pz = p[0] + out[0] * off, p[1] + out[1] * off; qx, qz = q[0] + out[0] * off, q[1] + out[1] * off
    L = math.hypot(q[0] - p[0], q[1] - p[1])
    pb = (px, yb_p, pz); qb = (qx, yb_q, qz); qt = (qx, yt, qz); pt = (px, yt, pz)
    M.add([pb, qb, qt, pt], [(u0 / scale, yb_p / scale), ((u0 + L) / scale, yb_q / scale), ((u0 + L) / scale, yt / scale), (u0 / scale, yt / scale)], [[0, 2, 1], [0, 3, 2]])

def box_mesh(M, cx, cz, y0, y1, hx, hz, ang, uvs=0.1):
    ca, sa = math.cos(ang), math.sin(ang)
    def P(dx, dz): return (cx + dx * ca - dz * sa, cz + dx * sa + dz * ca)
    c = [P(-hx, -hz), P(hx, -hz), P(hx, hz), P(-hx, hz)]
    V = []
    for (x, z) in c: V.append((x, y0, z))
    for (x, z) in c: V.append((x, y1, z))
    uv = [(v[0] * uvs, v[2] * uvs) for v in V]
    tris = []
    for i in range(4):
        j = (i + 1) % 4
        tris += [[i, j + 4, j], [i, i + 4, j + 4]] if False else [[i, i + 4, j + 4], [i, j + 4, j]]
    tris += [[4, 6, 5], [4, 7, 6]]
    # make sure each triangle faces outward
    Vn = np.array(V); cen = Vn.mean(0); fixed = []
    for t in tris:
        a, b, cc = Vn[t[0]], Vn[t[1]], Vn[t[2]]; n = np.cross(b - a, cc - a)
        fixed.append(t if np.dot(n, (a + b + cc) / 3 - cen) >= 0 else [t[0], t[2], t[1]])
    M.add(V, uv, fixed)

def build_buildings():
    els = load_osm(); region, full, old = window_region(); newonly = full.difference(old)
    cells = old_occupancy(); print('old occupancy cells', len(cells))
    mats = {}
    def MM(name):
        if name not in mats: mats[name] = Mesh()
        return mats[name]
    info = []; nskip_old = 0; nbuild = 0
    for e in els:
        t = e.get('tags', {})
        if 'building' not in t or t.get('building') in ('no',): continue
        if t.get('location') == 'underground' or t.get('layer') in ('-1', '-2') and t.get('building') != 'yes': continue
        polys = element_polygons(e)
        for pi, poly in enumerate(polys):
            if poly.area < 10: continue
            if not newonly.contains(poly.centroid) or not poly.intersects(full): continue
            if is_existing(poly, cells): nskip_old += 1; continue
            key = '%s_%s_%d' % (e['type'], e['id'], pi); r = rng_for(key)
            b = t.get('building', 'yes')
            house = b in ('house', 'detached', 'residential', 'semidetached_house', 'bungalow') or (b == 'yes' and poly.area < 220 and 'name' not in t and 'building:levels' not in t and poly.centroid.y < -930)
            poly = poly.simplify(0.15, preserve_topology=True)
            if poly.is_empty or poly.geom_type != 'Polygon': continue
            ext = orient_ring(poly.exterior.coords, True)
            holes = [orient_ring(h.coords, False) for h in poly.interiors if Polygon(h).area > 4]
            # ground under the footprint
            gp = []
            for ring in [ext] + holes:
                for i in range(len(ring)): gp += sample_edge(ring[i], ring[(i + 1) % len(ring)], 5.0)
            gp = np.array(gp); hg = H(gp[:, 0], gp[:, 1])
            inner = [(poly.representative_point().x, poly.representative_point().y)]
            floor0 = float(0.5 * (hg.mean() + np.median(hg)))
            hmax = float(hg.max())
            h = est_height(t, poly.area, r, house)
            canopy = b == 'roof'
            if canopy: h = 3.0
            y1 = max(floor0 + h, hmax + (2.4 if not canopy else 2.7))
            name = t.get('name') or ''
            is_als = 'Advanced Light Source' in name
            round_ = len(ext) >= 14 and poly.area > 150 and not holes
            if round_:
                cx, cz = poly.centroid.x, poly.centroid.y
                rr = np.array([math.hypot(x - cx, z - cz) for x, z in ext]); round_ = rr.std() / rr.mean() < 0.06
            tank = t.get('man_made') == 'storage_tank'
            wallm = pick(r, HOUSE_WALLS if house else WALLS); roofm = pick(r, HOUSE_ROOFS if house else ROOFS); glassm = pick(r, GLASS)
            if tank: wallm, roofm = 'light_concrete', 'metal_roof_gray'
            if is_als: wallm = 'light_concrete'; h = 14.0; y1 = max(floor0 + h, hmax + 6)
            top_wall = y1 + (0.0 if canopy else (0.45 if not house else 0.0))
            W = MM(wallm); G = MM(glassm); Rm = MM(roofm)
            # --- walls
            for ring in [ext] + holes:
                u = 0.0
                for i in range(len(ring)):
                    p = ring[i]; q = ring[(i + 1) % len(ring)]
                    dx, dz = q[0] - p[0], q[1] - p[1]; L = math.hypot(dx, dz)
                    if L < 0.05: continue
                    out = (dz / L, -dx / L)
                    pts = sample_edge(p, q, 6.0); ys = H(np.array([a[0] for a in pts]), np.array([a[1] for a in pts])) - 0.6
                    uu = u
                    for k in range(len(pts) - 1):
                        seg = math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1])
                        if canopy:
                            wall_strip(W, pts[k], pts[k + 1], y1 - 0.3, y1 - 0.3, top_wall, out, 0.0, uu)
                        else:
                            wall_strip(W, pts[k], pts[k + 1], float(ys[k]), float(ys[k + 1]), top_wall, out, 0.0, uu)
                        uu += seg
                    # windows
                    hmax_e = float(H(np.array([a[0] for a in pts]), np.array([a[1] for a in pts])).max())
                    if not canopy and not house and L >= 3.6 and not tank and not is_als:
                        nfl = 0; k = 0
                        while True:
                            ylo = floor0 + 0.9 + k * 3.5; yhi = ylo + 1.8
                            if yhi > y1 - 0.5: break
                            if ylo >= hmax_e + 0.25:
                                # bays of at most 16 m with 1.0 m piers, 0.9 m margins
                                a0 = 0.9; a1 = L - 0.9; s = a0
                                while s < a1 - 1.2:
                                    e_ = min(a1, s + 16.0)
                                    P0 = (p[0] + dx / L * s, p[1] + dz / L * s); P1 = (p[0] + dx / L * e_, p[1] + dz / L * e_)
                                    wall_strip(G, P0, P1, ylo, ylo, yhi, out, 0.05, 0.0, scale=7.5)
                                    s = e_ + 1.0
                            k += 1
                    u += L
            # --- roof
            if True:
                for rp in polys_of(poly):
                    V, T = triangulate(rp, 1e9)
                    if len(T): Rm.add(np.c_[V[:, 0], np.full(len(V), y1), V[:, 1]], np.c_[V[:, 0] / 10.0, V[:, 1] / 10.0], T)
            # --- ALS dome
            if is_als:
                cx, cz = poly.centroid.x, poly.centroid.y; R = min(math.hypot(x - cx, z - cz) for x, z in ext) - 0.5
                hc = min(16.0, R * 0.55); Rs = (R * R + hc * hc) / (2 * hc); th0 = math.asin(min(1.0, R / Rs)); NR_ = 9; NS = 28
                D = MM('steel_white'); rings = []
                for i in range(NR_ + 1):
                    th = th0 * (1 - i / NR_); rad = Rs * math.sin(th); yy = y1 + Rs * math.cos(th) - Rs * math.cos(th0)
                    rings.append((rad, yy))
                V = []; uvv = []; tr = []
                for i, (rad, yy) in enumerate(rings):
                    for s in range(NS):
                        a = 2 * math.pi * s / NS; V.append((cx + rad * math.cos(a), yy, cz + rad * math.sin(a))); uvv.append(((cx + rad * math.cos(a)) / 10, (cz + rad * math.sin(a)) / 10))
                for i in range(NR_):
                    for s in range(NS):
                        a = i * NS + s; b2 = i * NS + (s + 1) % NS; c2 = (i + 1) * NS + s; d2 = (i + 1) * NS + (s + 1) % NS
                        tr += [[a, c2, b2], [b2, c2, d2]] if False else [[a, b2, c2], [b2, d2, c2]]
                Vn = np.array(V); cen = np.array([cx, y1 - 5, cz]); fixed = []
                for tt in tr:
                    aa, bb_, cc_ = Vn[tt[0]], Vn[tt[1]], Vn[tt[2]]; n = np.cross(bb_ - aa, cc_ - aa)
                    fixed.append(tt if np.dot(n, (aa + bb_ + cc_) / 3 - cen) >= 0 else [tt[0], tt[2], tt[1]])
                D.add(V, uvv, fixed)
                # cap the drum top with the dome base ring (it closes: the dome starts at y1)
            # --- gable roofs for houses
            if house and not canopy:
                mrr = poly.minimum_rotated_rectangle
                if mrr.geom_type == 'Polygon' and poly.area / mrr.area > 0.8:
                    cc = list(mrr.exterior.coords)[:4]
                    e0 = math.hypot(cc[1][0] - cc[0][0], cc[1][1] - cc[0][1]); e1 = math.hypot(cc[2][0] - cc[1][0], cc[2][1] - cc[1][1])
                    if min(e0, e1) > 3.0:
                        # ridge along the long side
                        if e0 >= e1: A0, A1, B1, B0 = cc[0], cc[1], cc[2], cc[3]      # long edge A0-A1 (and B0-B1 opposite), short edges A1-B1 / B0-A0
                        else: A0, A1, B1, B0 = cc[1], cc[2], cc[3], cc[0]
                        sh = min(e0, e1); rh = min(2.6, sh * 0.32)
                        R0 = ((A0[0] + B0[0]) / 2, (A0[1] + B0[1]) / 2); R1 = ((A1[0] + B1[0]) / 2, (A1[1] + B1[1]) / 2)
                        yR = y1 + rh; Hm = MM(roofm)
                        def tri_face(a3, b3, c3, up_hint, M_):
                            n = np.cross(np.subtract(b3, a3), np.subtract(c3, a3))
                            if np.dot(n, up_hint) < 0: b3, c3 = c3, b3
                            M_.add([a3, b3, c3], [(a3[0] / 4, a3[2] / 4), (b3[0] / 4, b3[2] / 4), (c3[0] / 4, c3[2] / 4)], [[0, 1, 2]])
                        P = lambda p_, y: (p_[0], y, p_[1])
                        cx_, cz_ = poly.centroid.x, poly.centroid.y
                        # explicit quads per slope
                        for (Q0, Q1, S0, S1, hx_) in ((A0, A1, R0, R1, A0), (B0, B1, R0, R1, B0)):
                            nx, nz = hx_[0] - R0[0], hx_[1] - R0[1]; ln = math.hypot(nx, nz) or 1
                            hint = (nx / ln, 1.2, nz / ln)
                            tri_face(P(Q0, y1), P(Q1, y1), P(S1, yR), hint, Hm); tri_face(P(Q0, y1), P(S1, yR), P(S0, yR), hint, Hm)
                        # gable ends
                        for (a_, b_, r_) in ((A0, B0, R0), (A1, B1, R1)):
                            hint = (a_[0] - (cc[0][0] + cc[2][0]) / 2, 0.0, a_[1] - (cc[0][1] + cc[2][1]) / 2)
                            tri_face(P(a_, y1), P(b_, y1), P(r_, yR), hint, W)
            # --- roof clutter
            elif not canopy and not house and poly.area > 450 and not tank and not is_als:
                nb = 1 + int(poly.area > 1500) + int(poly.area > 3000)
                from shapely.geometry import Point as _P
                for kk in range(nb):
                    for _try in range(20):
                        px = poly.bounds[0] + r.random() * (poly.bounds[2] - poly.bounds[0]); pz = poly.bounds[1] + r.random() * (poly.bounds[3] - poly.bounds[1])
                        bx = box(px - 3, pz - 2.5, px + 3, pz + 2.5)
                        if poly.buffer(-1.0).contains(bx): break
                    else: continue
                    box_mesh(MM('steel_gray'), px, pz, y1, y1 + 1.6 + r.random() * 1.4, 2.6 + r.random() * 1.0, 2.0 + r.random() * 0.8, 0.0)
            # info
            nbuild += 1
            if name or poly.area > 600:
                info.append({'id': key, 'name': name or None, 'x': round(poly.centroid.x, 1), 'z': round(poly.centroid.y, 1), 'ground_y': round(floor0, 1), 'y': round(y1 + 0.5, 1), 'height_m': round(y1 - floor0, 1), 'area_m2': round(poly.area, 1)})
    out = []
    for m, M in mats.items():
        p, uv, i = M.arrays(); out.append(('zone_lbnl_' + m, m, p, uv, i))
    ntri = sum(len(o[4]) for o in out)
    write_glb(os.path.join(OUT, 'zones', 'zone_lbnl.glb'), out, weld=True)
    import shutil; shutil.copyfile(os.path.join(OUT, 'zones', 'zone_lbnl.glb'), os.path.join(OUT, 'zones', 'zone_lbnl.mc.glb'))
    print('buildings built %d, skipped (already in the old zones) %d, %d triangles' % (nbuild, nskip_old, ntri))
    return info


# ---------------------------------------------------------------------------------------------------------------------
# trees
# ---------------------------------------------------------------------------------------------------------------------
def value_noise(seed, x, z, cell):
    """smooth 2D value noise in [0,1] (bilinear with smoothstep on a random lattice)"""
    r = np.random.default_rng(seed); G = r.random((512, 512))
    fx = x / cell; fz = z / cell; ix = np.floor(fx).astype(int); iz = np.floor(fz).astype(int); ux = fx - ix; uz = fz - iz
    ux = ux * ux * (3 - 2 * ux); uz = uz * uz * (3 - 2 * uz)
    g = lambda a, b: G[(iz + b) % 512, (ix + a) % 512]
    return (g(0, 0) * (1 - ux) + g(1, 0) * ux) * (1 - uz) + (g(0, 1) * (1 - ux) + g(1, 1) * ux) * uz

def tree_parts(kind, h, R, rng, x, y, z):
    """-> list of (material, vertices (n,3), triangles (m,3)) for one tree standing at (x, y, z)."""
    out = []
    def prism(n, y0, y1, r0, r1, cap_top=True):
        V = []; a0 = rng.random() * 6.283
        for i in range(n): V.append((x + r0 * math.cos(a0 + 6.283 * i / n), y + y0, z + r0 * math.sin(a0 + 6.283 * i / n)))
        for i in range(n): V.append((x + r1 * math.cos(a0 + 6.283 * i / n), y + y1, z + r1 * math.sin(a0 + 6.283 * i / n)))
        T = []
        for i in range(n):
            j = (i + 1) % n; T += [[i, j + n, j], [i, i + n, j + n]]
        if cap_top:
            V.append((x, y + y1, z)); T += [[n + i, 2 * n, n + (i + 1) % n] for i in range(n)]
        V = np.array(V); T = np.array(T); return V, fix_out(V, T, np.array([x, y + (y0 + y1) / 2, z]))
    def fix_out(V, T, cen):
        a, b, c = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]; n = np.cross(b - a, c - a); d = ((a + b + c) / 3 - cen)
        flip = (n * d).sum(1) < 0; T = T.copy(); T[flip] = T[flip][:, [0, 2, 1]]; return T
    if kind in ('oak', 'bright', 'eucalyptus'):
        tm, cm = {'oak': ('tree_trunk', 'foliage_oak'), 'bright': ('tree_trunk', 'foliage_bright'), 'eucalyptus': ('bark_pale', 'foliage_eucalyptus')}[kind]
        tr = 0.30 + 0.014 * h
        V, T = prism(4, -0.2, h * (0.52 if kind != 'eucalyptus' else 0.62), tr, tr * 0.62); out.append((tm, V, T))
        # crown: apex bottom, 3 rings of 6, apex top
        y0 = h * (0.34 if kind != 'eucalyptus' else 0.40)
        prof = [(0.0, 0.0), (0.18, 0.80), (0.42, 1.0), (0.72, 0.62), (1.0, 0.0)] if kind != 'eucalyptus' else [(0.0, 0.0), (0.16, 0.62), (0.45, 1.0), (0.78, 0.6), (1.0, 0.0)]
        V = []; ph = rng.random() * 6.283
        hh = h - y0
        V.append((x, y + y0, z))
        for (ty, rf) in prof[1:4]:
            for i in range(6):
                a = ph + 6.283 * i / 6 + (rng.random() - 0.5) * 0.35; rr = R * rf * (0.82 + rng.random() * 0.36)
                V.append((x + rr * math.cos(a), y + y0 + hh * ty * (0.94 + rng.random() * 0.12), z + rr * math.sin(a)))
        V.append((x, y + h, z)); V = np.array(V); T = []
        for i in range(6): T.append([0, 1 + (i + 1) % 6, 1 + i])
        for b in range(2):
            for i in range(6):
                j = (i + 1) % 6; a0 = 1 + b * 6 + i; a1 = 1 + b * 6 + j; c0 = 1 + (b + 1) * 6 + i; c1 = 1 + (b + 1) * 6 + j
                T += [[a0, a1, c1], [a0, c1, c0]]
        for i in range(6): T.append([13 + 0 - 0 + 0, 13 + 0, 13 + 0]) if False else T.append([13, 1 + 12 + i, 1 + 12 + (i + 1) % 6])
        T = np.array(T); out.append((cm, V, fix_out(V, T, np.array([x, y + y0 + hh * 0.5, z]))))
    else:   # redwood: bark + two stacked cones with a base
        V, T = prism(6, -0.2, h * 0.34, 0.32 + 0.012 * h, 0.2, cap_top=False); out.append(('bark_redwood', V, T))
        n = 7; ph = rng.random() * 6.283; V = []; T = []
        def ring(yy, rr):
            return [(x + rr * (0.88 + rng.random() * 0.24) * math.cos(ph + 6.283 * i / n), y + yy, z + rr * (0.88 + rng.random() * 0.24) * math.sin(ph + 6.283 * i / n)) for i in range(n)]
        V += ring(h * 0.10, R); V.append((x, y + h * 0.58, z))            # cone 1: ring 0..6, apex 7
        V += ring(h * 0.36, R * 0.66); V.append((x, y + h, z))            # cone 2: ring 8..14, apex 15
        for i in range(n):
            T.append([i, (i + 1) % n, 7]); T.append([8 + i, 8 + (i + 1) % n, 15])
        V.append((x, y + h * 0.10, z)); c = len(V) - 1
        for i in range(n): T.append([c, (i + 1) % n, i])
        V = np.array(V); T = np.array(T); out.append(('foliage_redwood', V, fix_out(V, T, np.array([x, y + h * 0.5, z]))))
    return out

def build_trees():
    els = load_osm(); region, full, old = window_region(); reg = full.difference(old)
    N = gather_network(els, region)
    blds = []; wood = []; open_ = []
    for e in els:
        t = e.get('tags', {})
        if 'building' in t:
            for p in element_polygons(e):
                if p.intersects(full): blds.append(p.buffer(3.0))
        elif t.get('natural') in ('wood',) or t.get('landuse') == 'forest':
            wood += element_polygons(e)
        elif t.get('natural') in ('grassland',) or t.get('landuse') in ('grass', 'meadow', 'recreation_ground') or t.get('leisure') in ('pitch', 'garden', 'park', 'playground'):
            open_ += element_polygons(e)
    excl = unary_union(blds + [N['road'].buffer(1.5), N['park'].buffer(2.0), N['path'].buffer(1.0), N['step'].buffer(1.0), N['water'].buffer(1.0)])
    wood_u = unary_union(wood) if wood else Polygon(); open_u = unary_union(open_) if open_ else Polygon()
    minx, minz, maxx, maxz = reg.bounds
    r = np.random.default_rng(20261214)
    sp = 9.0
    gx, gz = np.meshgrid(np.arange(minx + 2, maxx - 2, sp), np.arange(minz + 2, maxz - 2, sp))
    gx = (gx + (r.random(gx.shape) - 0.5) * sp * 0.9).ravel(); gz = (gz + (r.random(gz.shape) - 0.5) * sp * 0.9).ravel()
    inr = shapely.contains_xy(reg, gx, gz); gx, gz = gx[inr], gz[inr]
    ok = ~shapely.contains_xy(excl, gx, gz); gx, gz = gx[ok], gz[ok]
    y = H(gx, gz)
    # slope
    sl = np.hypot(H(gx + 4, gz) - H(gx - 4, gz), H(gx, gz + 4) - H(gx, gz - 4)) / 8.0
    n1 = value_noise(11, gx, gz, 170.0); n2 = value_noise(12, gx, gz, 60.0); n3 = value_noise(13, gx, gz, 25.0)
    nn = 0.55 * n1 + 0.3 * n2 + 0.15 * n3
    p = np.clip((nn - 0.44) / 0.14, 0, 1) * 0.9 + np.clip((sl - 0.35) / 0.3, 0, 1) * 0.35
    p = np.where(shapely.contains_xy(wood_u, gx, gz), np.maximum(p, 0.8), p)
    p = np.where(shapely.contains_xy(open_u, gx, gz), p * 0.12, p)
    # lawns and clearings near buildings thin out a bit, yards keep some trees
    near_b = shapely.contains_xy(unary_union([b.buffer(18) for b in blds]) if blds else Polygon(), gx, gz)
    p = np.where(near_b, p * 0.55 + 0.05, p)
    keep = r.random(len(gx)) < np.clip(p, 0, 0.95) * 0.42
    gx, gz, y, nn, sl = gx[keep], gz[keep], y[keep], nn[keep], sl[keep]
    print('trees:', len(gx))
    meshes = {}
    def MM(m):
        if m not in meshes: meshes[m] = Mesh()
        return meshes[m]
    cnt = {}
    for i in range(len(gx)):
        rr = np.random.default_rng(i * 7919 + 13); q = rr.random()
        e_ = float(y[i]) + 50
        # redwood and eucalyptus on the cool upper/steep slopes, oaks on the open ground, small ornamentals near buildings
        pr = 0.20 + 0.20 * min(1, sl[i] / 0.5)
        if q < pr: kind = 'redwood'
        elif q < pr + 0.16: kind = 'eucalyptus'
        elif q < pr + 0.16 + 0.44: kind = 'oak'
        else: kind = 'bright'
        if kind == 'redwood': h = 13 + rr.random() * 13; R = 2.4 + h * 0.085
        elif kind == 'eucalyptus': h = 16 + rr.random() * 12; R = 2.4 + h * 0.07
        elif kind == 'oak': h = 8 + rr.random() * 6; R = 3.2 + h * 0.20
        else: h = 5 + rr.random() * 3.5; R = 2.2 + h * 0.2
        cnt[kind] = cnt.get(kind, 0) + 1
        for mat, V, T in tree_parts(kind, h, R, rr, float(gx[i]), float(y[i]), float(gz[i])):
            uv = np.c_[V[:, 0] / 7.0 + V[:, 2] / 13.0, V[:, 1] / 7.0]
            MM(mat).add(V, uv, T)
    out = []; ntri = 0
    for m, M in meshes.items():
        pp, uv, ii = M.arrays(); out.append(('lbnl_trees_' + m, m, pp, uv, ii)); ntri += len(ii)
    write_glb(os.path.join(LBDIR, 'trees.glb'), out, weld=True, unweld_flag=True)
    print('trees', cnt, ntri, 'tris')
    return len(gx)

if __name__ == '__main__':
    t0 = time.time()
    HY, DEMA, DEMBB = build_height_grid()
    np.save(os.path.join(RAW, 'HY.npy'), HY)
    print('lattice: cols %d..%d rows %d..%d  (%d x %d), dx=%.4f dz=%.4f, old bbox %s' % (C_MIN, C_MAX, R_MIN, R_MAX, NCOL, NROW, DX, DZ, OLD_BBOX))
    if 'terrain' in ONLY: build_terrain()
    if 'site' in ONLY: build_site()
    if 'trees' in ONLY: build_trees()
    if 'buildings' in ONLY:
        BINFO = build_buildings()
        json.dump({'bounds_xz': {'xmin': round(node_x(C_MIN), 1), 'xmax': round(node_x(C_MAX), 1), 'zmin': round(node_z(R_MIN), 1), 'zmax': round(OLD_BBOX[3], 1)},
                   'old_bbox_xz': [round(v, 1) for v in OLD_BBOX], 'buildings': BINFO}, open(os.path.join(LBDIR, 'lbnl.json'), 'w'), separators=(',', ':'))
    print('done %.1fs' % (time.time() - t0))
