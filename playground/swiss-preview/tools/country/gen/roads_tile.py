"""Roads, rails, paths and street furniture for any 1 km LV95 tile: the one entry point of the roads pipeline.

    python roads_tile.py 2646-1163 [2632-1170 ...]       one or more swisstopo 1 km tile ids (SW corner, km)
    python roads_tile.py 2640-1160:2650-1170              an inclusive range
    python roads_tile.py --tiles-file list.txt            one id per line
    options: --out DIR (default playground/switzerland/data/roads)  --cache DIR (OSM blocks + DTM cache)
             --pbf FILE (Geofabrik switzerland-latest.osm.pbf; stage 1 runs once if the blocks are missing)  --force

Idempotent and resumable: OUT/manifest.json records every finished tile (empty ones too) with its time and sizes, and a
re-run skips them (--force rebuilds). Raw DTM tiles are deleted after use (a small LRU keeps the neighbours of the current
tile). Nothing is hard-coded to a place: every rule below runs on OSM tags + swissALTI3D, so it works country-wide.

Sources: OpenStreetMap (c) OpenStreetMap contributors, ODbL 1.0, via the Geofabrik extract (stage 1: roads_osm.py).
         swissALTI3D 2 m (c) swisstopo, OGD, via the STAC API (heights, bridge decks, guard-rail slopes).

Outputs per tile (E-N = tile id):
  r/E-N.bin  render mesh + furniture instances (format below; roads.js reads it)
  g/E-N.json road graph for later traffic / pedestrians:
      {"tile":"E-N","origin":[E,N],"nodes":{id:[x,y,z,flags]}, "edges":[{id,a,b,cls,modes,oneway,lf,lb,speed,w,surf,flags,len,geom,name}]}
      x,y,z in metres from the tile SW corner (z absolute, m). Ids are OSM node ids; points where an edge leaves the tile are
      portal nodes "p<nodeA>_<nodeB>_<E|N><km>" computed identically by both tiles, so tiles stitch by id.
      node flags: 1 signals 2 stop 4 give_way 8 crossing(marked) 16 crossing(unmarked) 32 mini_roundabout 64 level_crossing
                  128 portal 256 bus_stop 512 junction(deg>=3)
      edge flags: 1 bridge 2 tunnel 4 lit 8 roundabout 16 sidewalk_left 32 sidewalk_right 64 link
      modes: c car, p pedestrian, b bicycle, r rail;  oneway: 1 a->b only, 0 both;  lf/lb lanes forward/backward
Binary r/E-N.bin (little endian):
  'SWR1' | u32 version | i32 E,N (m, SW corner) | f32 zbase | f32 zstep | u32 nv | u32 ni | u32 nf | u32 lod[3] (index counts
  for lod 0 = major, 1 = +minor, 2 = everything) | f32 grid[33*33] (DTM at a 31.25 m lattice: the client re-drapes every vertex
  onto the terrain mesh actually drawn, adding the bilinear (terrain - DTM) lattice difference)
  vertices nv x { u16 x, u16 y (dm from SW), u16 z ((h-zbase)/zstep), u8 pal, u8 hw (bits 0-6 half width in dm, 0 = never
                  widen; bit 7 = right-hand edge of a strip); pal bit 6 = rigid (underpass cut, deck, walls, rails eased onto
                  the deck: absolute height + the tile's median terrain offset, not draped per vertex; bit 7 unused)
Per-tile s/E-N.json: [stops] or {"stops": [...], "lids": [{"z": m, "ring": [[x, y], ...]}]}: lids = underpass cut outlines (tile-local)
  at a height above the drawn terrain there; the client clears the terrain's depth inside them (the swisstopo terrain mesh
  fills short underpasses at track level); holes: oriented boxes [x, y, angle (rad, ccw from +E), half length, half width] covering
  the cut between its walls: the ground must not draw (discard) inside them, nor place grass / trees there (roads.holes), i8 ex, i8 ey (unit perpendicular *127), u16 u (cm along, mod 655 m), i16 lift (cm above the DTM) } = 14 B
  indices ni x u32 (or u16 when nv < 65536: version bit 16)
  furniture nf x { u8 kind, u8 variant, u16 x, u16 y, u16 z, u8 yaw (256 = 2pi, 0 = facing +E, ccw), u8 extra }  = 10 B
"""
import sys, os, io, re, json, time, math, pickle, struct, hashlib, shutil
from collections import defaultdict
import numpy as np
import requests
from PIL import Image
import shapely
from shapely.geometry import LineString, Polygon, MultiPolygon, box, Point
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
BLD_CACHE = None
ARCHES = None   # work/bridges.pkl (bridges_osm.py): which bridges are arches
TLM_DECKS = None   # surveyed bridge heights (swissTLM3D), .npy from tlmdecks.py: E, N, height, direction, 1 = rail
AERO = None
SCRATCH_DEFAULT = os.environ.get('SWISS_ROADS_CACHE') or os.path.join(os.environ.get('TEMP', '/tmp'), 'swiss_roads_cache')
STAC = 'https://data.geo.admin.ch/api/stac/v0.9/collections/'
VERSION = 1
T = 1000.0
R8 = bool(os.environ.get('SWISS_ROADS_R8'))   # [roads r9] 1 = r8 behaviour (no foot-road junctions, strip clipping, foot fillets)

# ---------------------------------------------------------------- palette (roads.js has the colours; keep in sync)
P = dict(ASPH=0, ASPH_MAIN=1, PAVING=2, SETT=3, GRAVEL=4, DIRT=5, PATH=6, PATH_ALPINE=7, SIDEWALK=8, KERB=9, WHITE=10, YELLOW=11,
         BALLAST=12, RAIL=13, GUARD=14, CONCRETE=15, PARKING=16, STEPS=17, WHITE_DASH=18, YELLOW_ZEBRA=19, WHITE_DASH_SHORT=20,
         FOOTWAY=21, CYCLE=22, RACK=23, TRACK_RUT=24, BAYLINE=25, POST=26, PIER=27, PATH_FAINT=28,
         PAVERS=29, PARK_WHITE=30, PARK_BLUE=31, PARK_YELLOW=32, TEXT_STOP=33, TEXT_BUS=34, BUS_ZIGZAG=35,
         ARROW_T=36, ARROW_L=37, ARROW_R=38, ARROW_LT=39, ARROW_RT=40, ARROW_LR=41, EDGE=42, BERM=43,
         BR_CONC=44, BR_STEEL=45, BR_RAIL=46)   # bridges (BRIDGES archetypes): weathered concrete, painted steel, galvanised railing
# furniture kinds
K = dict(SIGNAL=1, STOP=2, GIVEWAY=3, LAMP=4, BUSSTOP=5, SHELTER=6, GUIDEPOST=7, LEVELX=8, CAR=9, BENCH=10, BOLLARD=11, PRIORITY=12,
         DELIN=13, SNOWPOLE=14, SIGN=15, POSTBOX=21, BIN=22, HYDRANT=27, ROBIDOG=28, SHELTER_RED=33, VOTE=34, LITTER=35)   # [roads r5] v2 codes: roads_kit.py   # 13+: street kit codes (SCRATCH/swiss/kit/STREET_CONTRACT.md)

# ---------------------------------------------------------------- classification
HW = {'motorway': 0, 'motorway_link': 0, 'trunk': 1, 'trunk_link': 1, 'primary': 1, 'primary_link': 1, 'secondary': 2, 'secondary_link': 2,
      'tertiary': 3, 'tertiary_link': 3, 'unclassified': 4, 'residential': 4, 'living_street': 4, 'road': 4, 'service': 5, 'track': 6,
      'path': 7, 'bridleway': 7, 'footway': 8, 'pedestrian': 8, 'cycleway': 9, 'steps': 10}
RW = {'rail': 11, 'narrow_gauge': 11, 'rack': 12, 'funicular': 12, 'light_rail': 13, 'tram': 13, 'subway': 13, 'monorail': 11, 'miniature': 13}
CLS_NAME = ['motorway', 'primary', 'secondary', 'tertiary', 'local', 'service', 'track', 'path', 'footway', 'cycleway', 'steps', 'rail', 'rack', 'tram']
SPEED = {0: 120, 1: 80, 2: 80, 3: 60, 4: 50, 5: 20, 6: 20, 7: 0, 8: 0, 9: 0, 10: 0, 11: 100, 12: 25, 13: 50}
SURF = {'asphalt': 'A', 'paved': 'A', 'chipseal': 'A', 'concrete': 'C', 'concrete:plates': 'C', 'concrete:lanes': 'C', 'paving_stones': 'P', 'paving_stones:30': 'P', 'bricks': 'P', 'metal': 'C', 'wood': 'C',
        'sett': 'S', 'cobblestone': 'S', 'unhewn_cobblestone': 'S', 'gravel': 'G', 'fine_gravel': 'G', 'compacted': 'G', 'pebblestone': 'G', 'unpaved': 'G',
        'ground': 'D', 'dirt': 'D', 'earth': 'D', 'mud': 'D', 'sand': 'D', 'woodchips': 'D', 'grass': 'R', 'grass_paver': 'R', 'rock': 'K', 'stone': 'K'}


def num(s):
    if not s: return None
    try:
        return float(str(s).split(';')[0].strip().replace(',', '.').split(' ')[0])
    except ValueError:
        return None


def yes(v): return v not in (None, '', 'no', '0', 'false')


def classify(t):
    """-> dict with type, width, surface code, lanes, oneway, flags ... or None (not drawn / not in the graph)."""
    if t.get('area') == 'yes' and t.get('highway') not in ('pedestrian', 'footway', 'service'): return None
    if 'highway' in t:
        h = t['highway']
        if h not in HW: return None
        ty = HW[h]
    elif t.get('railway') in RW:
        ty = RW[t['railway']]
        if t.get('railway') == 'rail' and (yes(t.get('railway:rack')) or yes(t.get('rack'))): ty = 12
        if t.get('usage') in ('industrial', 'military', 'tourism') and t.get('service') in ('yard', 'siding', 'spur'): pass
    else:
        return None
    s = SURF.get(t.get('surface', ''))
    tt = t.get('tracktype')
    if s is None:
        if ty == 6: s = {'grade1': 'A', 'grade2': 'G', 'grade3': 'G', 'grade4': 'R', 'grade5': 'R'}.get(tt, 'G')
        elif ty == 7: s = 'D'
        elif ty == 8 and t.get('highway') == 'pedestrian': s = 'P'   # Swiss pedestrian zones: mostly pavers / setts
        elif ty in (8, 9): s = 'A'
        elif ty == 10: s = 'C'
        elif ty >= 11: s = 'B'
        else: s = 'A'
    ow = t.get('oneway') in ('yes', '1', 'true', '-1') or t.get('junction') in ('roundabout', 'circular') or (h_is(t, 'motorway') and t.get('oneway') != 'no')
    rev = t.get('oneway') == '-1'
    lanes = num(t.get('lanes'))
    lanes = int(lanes) if lanes and lanes < 12 else 0
    w = num(t.get('width')) if ty < 11 else None
    if w is None or not (0.4 <= w <= 30):
        h = t.get('highway', '')
        if ty == 0: w = (lanes or 2) * 3.75 + 3.0 if ow else (lanes or 4) * 3.75 + 4.0
        elif ty <= 3:
            base = {1: 3.5, 2: 3.25, 3: 3.1}[ty]
            w = (lanes or (1 if ow else 2)) * base + (1.0 if ty == 1 else 0.6)
            if ow and not lanes: w = max(4.0, base + 1.0)
        elif ty == 4: w = {'living_street': 4.5, 'unclassified': 4.2}.get(h, 5.2) if not ow else 3.8
        elif ty == 5: w = {'parking_aisle': 5.0, 'driveway': 3.0, 'alley': 3.2, 'drive-through': 3.2}.get(t.get('service'), 3.6)
        elif ty == 6: w = {'grade1': 3.2, 'grade2': 3.0, 'grade3': 2.8, 'grade4': 2.6, 'grade5': 2.4}.get(tt, 2.8)
        elif ty == 7: w = 1.6 if h == 'bridleway' else 1.0
        elif ty == 8: w = 5.0 if h == 'pedestrian' else (1.8 if t.get('footway') == 'sidewalk' else 1.5)
        elif ty == 9: w = 2.2
        elif ty == 10: w = 1.6
        elif ty >= 11:
            g = num(t.get('gauge'))
            g = g / 1000.0 if g and g > 300 else 1.435
            w = g + 1.9 if ty != 13 else g + 0.4
        if h.endswith('_link'): w = min(w, 5.0 if ow else 7.0)
    if ty == 7:
        sac = t.get('sac_scale', '')
        if sac in ('demanding_mountain_hiking', 'alpine_hiking', 'demanding_alpine_hiking', 'difficult_alpine_hiking') and s == 'D': s = 'K'
    if not lanes and ty <= 4: lanes = 1 if ow else (2 if w >= 5.0 else 1)
    lf = lb = 0
    if ty <= 5:
        if ow: lf, lb = lanes, 0
        else:
            lf = int(num(t.get('lanes:forward')) or max(1, lanes // 2)); lb = int(num(t.get('lanes:backward')) or max(1, lanes - lf))
        if rev: lf, lb = lb, lf
    fl = 0
    if yes(t.get('bridge')) and t.get('bridge') not in ('abandoned',): fl |= 1
    if yes(t.get('tunnel')) or t.get('covered') == 'yes' or t.get('indoor') == 'yes': fl |= 2
    if t.get('tunnel') == 'avalanche_protector' or t.get('tunnel') == 'building_passage' and False: fl &= ~2
    if t.get('lit') in ('yes', '24/7', 'automatic', 'limited'): fl |= 4
    if t.get('junction') in ('roundabout', 'circular'): fl |= 8
    sw, sb, sl, sr = t.get('sidewalk', ''), t.get('sidewalk:both', ''), t.get('sidewalk:left', ''), t.get('sidewalk:right', '')
    if sw in ('both', 'yes') or sb == 'yes': fl |= 48
    if sw == 'left' or sl == 'yes': fl |= 16
    if sw == 'right' or sr == 'yes': fl |= 32
    if t.get('highway', '').endswith('_link'): fl |= 64
    modes = ''
    acc_car = t.get('motor_vehicle', t.get('access', 'yes')) not in ('no', 'private') or ty <= 4
    if ty <= 5 or (ty == 6 and acc_car and t.get('motor_vehicle') not in ('no',)): modes += 'c'
    if ty >= 3 and ty <= 10 and t.get('foot') != 'no' or (ty in (1, 2) and (fl & 48 or t.get('foot') in ('yes', 'designated'))): modes += 'p'
    if (1 <= ty <= 6 or ty == 9 or t.get('bicycle') in ('yes', 'designated')) and t.get('bicycle') != 'no' and ty < 11: modes += 'b'
    if ty >= 11: modes = 'r'
    speed = num(t.get('maxspeed')) or SPEED.get(ty, 0)
    return dict(ty=ty, w=float(w), s=s, ow=bool(ow), rev=rev, lanes=lanes, lf=lf, lb=lb, fl=fl, modes=modes, speed=int(speed),
                sac=t.get('sac_scale', ''), name=t.get('name') or t.get('ref') or '', gauge=t.get('gauge'),
                layer=int(num(t.get('layer')) or 0), bp=t.get('tunnel') == 'building_passage', hw=t.get('highway', ''), svc=t.get('service', ''), faint=t.get('trail_visibility') in ('bad', 'horrible', 'no'),
                elec=t.get('electrified') in ('contact_line', 'yes', 'rail'))


def h_is(t, v): return t.get('highway') == v


# ---------------------------------------------------------------- DTM (swissALTI3D 2 m, STAC)
class DTM:
    def __init__(self, cache):
        self.dir = os.path.join(cache, f'dtm_{os.getpid()}'); os.makedirs(self.dir, exist_ok=True)   # per process (parallel runs)
        self.mem = {}; self.order = []

    def _url(self, E, N):
        lon, lat = lv2wgs(E * 1000 + 500, N * 1000 + 500)
        bb = f'{lon - .0005},{lat - .0005},{lon + .0005},{lat + .0005}'
        for att in range(4):
            try:
                r = requests.get(STAC + 'ch.swisstopo.swissalti3d/items', params={'bbox': bb, 'limit': 100}, timeout=60).json()
                break
            except Exception:
                time.sleep(3 * (att + 1))
        else:
            return None
        best = None
        for f in r.get('features', []):
            if f['id'].endswith(f'{E}-{N}'):
                for a in f['assets']:
                    if a.endswith('_2_2056_5728.tif') and (best is None or f['id'] > best[0]): best = (f['id'], a)
        return None if best is None else f'https://data.geo.admin.ch/ch.swisstopo.swissalti3d/{best[0]}/{best[1]}'

    def grid(self, E, N):
        """500x500 float32 heights of tile (E, N) km, row 0 = north; None outside coverage."""
        k = (E, N)
        if k in self.mem: return self.mem[k]
        fn = os.path.join(self.dir, f'{E}-{N}.npy')
        if os.path.exists(fn): a = np.load(fn)
        else:
            u = self._url(E, N); a = None
            if u:
                for att in range(4):
                    try:
                        a = np.array(Image.open(io.BytesIO(requests.get(u, timeout=120).content)), dtype=np.float32); break
                    except Exception:
                        time.sleep(3 * (att + 1))
            if a is None or a.shape != (500, 500): a = np.zeros((0, 0), np.float32)
            np.save(fn, a)
        a = a if a.size else None
        self.mem[k] = a; self.order.append(k)
        while len(self.order) > 12:   # small LRU (the current tile + neighbours)
            old = self.order.pop(0); self.mem.pop(old, None)
            try: os.remove(os.path.join(self.dir, f'{old[0]}-{old[1]}.npy'))
            except OSError: pass
        return a

    def sample(self, E, N):
        """bilinear heights at absolute LV95 arrays E, N (m). NaN where no data."""
        E = np.asarray(E, np.float64); N = np.asarray(N, np.float64); out = np.full(E.shape, np.nan)
        # pixel centres at E0 + 1 + 2i ; clamp within the owning tile so every sample uses exactly one DTM tile
        te = np.floor(E / 1000).astype(int); tn = np.floor(N / 1000).astype(int)
        for (a, b) in set(zip(te.ravel().tolist(), tn.ravel().tolist())):
            g = self.grid(a, b)
            if g is None: continue
            m = (te == a) & (tn == b)
            fx = np.clip((E[m] - a * 1000 - 1) / 2, 0, 499); fy = np.clip((b * 1000 + 1000 - N[m] - 1) / 2, 0, 499)
            x0 = np.minimum(fx.astype(int), 498); y0 = np.minimum(fy.astype(int), 498); dx = fx - x0; dy = fy - y0
            out[m] = (g[y0, x0] * (1 - dx) * (1 - dy) + g[y0, x0 + 1] * dx * (1 - dy) + g[y0 + 1, x0] * (1 - dx) * dy + g[y0 + 1, x0 + 1] * dx * dy)
        return out

    def cleanup(self):
        shutil.rmtree(self.dir, ignore_errors=True)


def lv2wgs(E, N):
    y = (E - 2600000) / 1e6; x = (N - 1200000) / 1e6
    l = 2.6779094 + 4.728982 * y + 0.791484 * y * x + 0.1306 * y * x * x - 0.0436 * y ** 3
    p = 16.9023892 + 3.238272 * x - 0.270978 * y * y - 0.002528 * x * x - 0.0447 * y * y * x - 0.0140 * x ** 3
    return l * 100 / 36, p * 100 / 36


# ---------------------------------------------------------------- geometry helpers
def rng(seed):
    return np.random.default_rng(int(hashlib.md5(str(seed).encode()).hexdigest()[:8], 16))


def polyline_len(p):
    return float(np.sum(np.hypot(np.diff(p[:, 0]), np.diff(p[:, 1])))) if len(p) > 1 else 0.0


def resample(p, step):
    """densify polyline p (n,2|3) so no segment exceeds step; keeps the original vertices."""
    out = [p[0]]
    for i in range(1, len(p)):
        a, b = p[i - 1], p[i]; d = math.hypot(b[0] - a[0], b[1] - a[1]); k = max(1, int(math.ceil(d / step)))
        for j in range(1, k + 1): out.append(a + (b - a) * (j / k))
    return np.array(out)


def simplify3(q, z, txy=0.12, tz=0.06, maxlen=7.0):   # dense enough that the drawn terrain cannot bulge between vertices (drape < 0.3 m)
    """indices of a 3D Douglas-Peucker simplification of polyline q (n,2) with heights z: a vertex is kept when the
    xy distance to the chord exceeds txy or the height differs from the chord's linear height by more than tz. Strips are
    densified to 3 m first so they follow the DTM; this drops the samples the terrain does not need (flat valleys)."""
    n = len(q)
    if n <= 2: return np.arange(n)
    keep = np.zeros(n, bool); keep[0] = keep[-1] = True; st = [(0, n - 1)]
    s = cumlen(q)
    while st:
        a, b = st.pop()
        if b - a < 2: continue
        d = q[b] - q[a]; L = math.hypot(*d) or 1e-9
        idx = np.arange(a + 1, b)
        exy = np.abs((q[idx, 0] - q[a, 0]) * d[1] - (q[idx, 1] - q[a, 1]) * d[0]) / L / txy
        t = (s[idx] - s[a]) / max(s[b] - s[a], 1e-9)
        ez = np.abs(z[idx] - (z[a] + (z[b] - z[a]) * t)) / tz
        e = np.maximum(exy, ez)
        i = int(np.argmax(e))
        if e[i] > 1 or s[b] - s[a] > maxlen:
            m = idx[i] if e[i] > 1 else idx[len(idx) // 2]
            keep[m] = True; st.append((a, m)); st.append((m, b))
    return np.nonzero(keep)[0]


def cumlen(p):
    return np.concatenate([[0.0], np.cumsum(np.hypot(np.diff(p[:, 0]), np.diff(p[:, 1])))])


def normals(p):
    """unit left normals at the vertices of polyline p (averaged tangents, miter-scaled up to 2x)."""
    d = np.diff(p[:, :2], axis=0); L = np.hypot(d[:, 0], d[:, 1])[:, None]; L[L == 0] = 1; d = d / L
    t = np.vstack([d[:1], d[:-1] + d[1:], d[-1:]]) if len(d) > 1 else np.vstack([d, d])
    tl = np.hypot(t[:, 0], t[:, 1])[:, None]; tl[tl == 0] = 1; t = t / tl
    n = np.stack([-t[:, 1], t[:, 0]], 1)
    # miter scale relative to the segment normal
    if len(d) > 1:
        seg_n = np.stack([-d[:, 1], d[:, 0]], 1)
        dots = np.ones(len(p))
        dots[1:-1] = np.clip(np.sum(n[1:-1] * seg_n[:-1], 1), 0.5, 1)
        n = n / dots[:, None]
    return n


def substring(p, s0, s1):
    """part of polyline p between arc lengths s0..s1 (p (n,k))."""
    c = cumlen(p)
    if s1 - s0 < 1e-6: return None
    def at(s):
        i = int(np.clip(np.searchsorted(c, s) - 1, 0, len(p) - 2)); f = (s - c[i]) / max(c[i + 1] - c[i], 1e-9)
        return p[i] + (p[i + 1] - p[i]) * f
    inner = [p[i] for i in range(len(p)) if s0 < c[i] < s1]
    return np.array([at(s0)] + inner + [at(s1)])


# ---------------------------------------------------------------- mesh accumulator
class Mesh:
    def __init__(self, tile_e, tile_n):
        self.E0, self.N0 = tile_e, tile_n
        self.v = []          # rows: x, y, z, pal, flags, ex, ey, hw, vside, u
        self.tri = [[], [], []]   # per lod: flat index lists
        self.key = {}
        self.struct = False; self.ground = None   # structure mode (bridges): flag 2, u = height above the DTM

    def vert(self, x, y, z, pal, ex=0.0, ey=0.0, hw=0.0, vs=0.0, u=0.0, share=True):
        fl = 0
        if self.struct:
            fl = 2; share = False
            if self.ground is not None and pal in (44, 45, 46): u = float(min(600.0, max(0.0, z - self.ground(x, y))))
        if share:
            k = (int(round(x * 50)), int(round(y * 50)), int(round(z * 50)), pal, int(round(ex * 100)), int(round(ey * 100)), int(round(vs * 10)))
            i = self.key.get(k)
            if i is not None: return i
        self.v.append((x, y, z, pal, fl, ex, ey, hw, vs, u)); i = len(self.v) - 1
        if share: self.key[k] = i
        return i

    def tris(self, lod, idx): self.tri[lod].extend(idx)


def strip(mesh, lod, pts, z, hw, pal, widen=True, u0=0.0, zl=None, zr=None, extra_z=0.0):
    """ribbon along polyline pts (n,2) with centre heights z (n,), half width hw. zl/zr: per-side heights (optional)."""
    if len(pts) < 2: return
    u = cumlen(pts) + u0
    if len(pts) > 2:
        zz = np.asarray(z) if zl is None else np.maximum(np.abs(np.asarray(zl) - np.asarray(z)), np.abs(np.asarray(zr) - np.asarray(z))) * 0 + np.asarray(z)
        k = simplify3(pts, zz)
        if zl is not None:   # also keep the samples where the edges need them
            k = np.union1d(np.union1d(k, simplify3(pts, np.asarray(zl))), simplify3(pts, np.asarray(zr)))
        pts, z, u = pts[k], np.asarray(z)[k], u[k]
        if zl is not None: zl, zr = np.asarray(zl)[k], np.asarray(zr)[k]
    n = normals(pts)
    L, R = [], []
    for i in range(len(pts)):
        ex, ey = n[i]
        lx, ly = pts[i, 0] + ex * hw, pts[i, 1] + ey * hw; rx, ry = pts[i, 0] - ex * hw, pts[i, 1] - ey * hw
        hl = (zl[i] if zl is not None else z[i]) + extra_z; hr = (zr[i] if zr is not None else z[i]) + extra_z
        L.append(mesh.vert(lx, ly, hl, pal, ex, ey, hw if widen else 0, 1, u[i], share=False))
        R.append(mesh.vert(rx, ry, hr, pal, -ex, -ey, hw if widen else 0, -1, u[i], share=False))
    idx = []
    for i in range(len(pts) - 1):
        idx += [L[i], R[i], R[i + 1], L[i], R[i + 1], L[i + 1]]
    mesh.tris(lod, idx)


def wall(mesh, lod, pts, z0, z1, pal):
    """vertical double-sided band along polyline pts with bottom heights z0 (n,) and top z1 (n,)."""
    if len(pts) < 2: return
    if len(pts) > 2:
        k = np.union1d(simplify3(pts, np.asarray(z0)), simplify3(pts, np.asarray(z1)))
        pts, z0, z1 = pts[k], np.asarray(z0)[k], np.asarray(z1)[k]
    n = normals(pts)
    B = [mesh.vert(pts[i, 0], pts[i, 1], z0[i], pal, n[i, 0] * 1e-3, n[i, 1] * 1e-3, 0, 0, 0, share=False) for i in range(len(pts))]
    Tt = [mesh.vert(pts[i, 0], pts[i, 1], z1[i], pal, n[i, 0] * 1e-3, n[i, 1] * 1e-3, 0, 1, 0, share=False) for i in range(len(pts))]
    idx = []
    for i in range(len(pts) - 1):
        idx += [B[i], B[i + 1], Tt[i + 1], B[i], Tt[i + 1], Tt[i]]
    mesh.tris(lod, idx)


def quad(mesh, lod, a, b, c, d, pal):
    """flat quad a-b-c-d (x, y, z) with its own vertices (crisp faces)."""
    v = [mesh.vert(p[0], p[1], p[2], pal, share=False) for p in (a, b, c, d)]
    mesh.tris(lod, [v[0], v[1], v[2], v[0], v[2], v[3]])


def box_inst(mesh, lod, cx, cy, z, hx, hy, h, ang, pal):
    """small upright box (posts, piers): 4 sides + top."""
    c, s = math.cos(ang), math.sin(ang)
    corners = [(cx + c * a - s * b, cy + s * a + c * b) for a, b in ((-hx, -hy), (hx, -hy), (hx, hy), (-hx, hy))]
    bot = [mesh.vert(x, y, z, pal, share=False) for x, y in corners]
    top = [mesh.vert(x, y, z + h, pal, share=False) for x, y in corners]
    idx = []
    for i in range(4):
        j = (i + 1) % 4; idx += [bot[i], bot[j], top[j], bot[i], top[j], top[i]]
    idx += [top[0], top[1], top[2], top[0], top[2], top[3]]
    mesh.tris(lod, idx)


def _r(v):
    v = np.asarray(v, float)
    if v.ndim == 0: return round(float(v), 3)
    if v.ndim == 1: return [round(float(x), 2) for x in v]
    return [[round(float(x), 2) for x in r] for r in v]


class Kit:
    """bridge parts (BRIDGES.md asset spec): recorded here by the placement rules, built by the client (bridgekit.js:
    placeholder meshes now, Blender glTF parts later). Tile-local metres, z = absolute height (LV95 / LN02)."""
    def __init__(self, arch): self.arch = arch; self.parts = []
    def add(self, k, **kw):
        if k == 'abut':   # kit contract: 'out' (face normal into the opening) on the LEFT of a -> b
            d = np.asarray(kw['b'], float) - np.asarray(kw['a'], float); o = np.asarray(kw['out'], float)
            if d[0] * o[1] - d[1] * o[0] < 0:
                kw['a'], kw['b'], kw['za'], kw['zb'], kw['ga'], kw['gb'] = kw['b'], kw['a'], kw['zb'], kw['za'], kw['gb'], kw['ga']
        self.parts.append({'k': k, **{a: (v if isinstance(v, str) else _r(v)) for a, v in kw.items()}})
    def out(self): return {'a': self.arch, 'p': self.parts}


def _polys(g):
    out = []
    for p in (g.geoms if hasattr(g, 'geoms') else [g]):
        if p.geom_type == 'Polygon' and p.area > 0.01: out.append(p)
        elif hasattr(p, 'geoms'): out += _polys(p)
    return out


def poly_tris(geom, grid=6.0, seg=3.0):
    """triangulate (Multi)Polygon -> list of (3,2) arrays. Ribbons (roads) are triangulated across their width after the
    boundary is densified to `seg`; only the parts wider than ~9 m (junction mouths, lots, squares) are cut by a grid so
    their triangles stay small enough to follow the DTM."""
    out = []
    if geom.is_empty: return out
    for g in _polys(geom):
        if g.area < 0.05: continue
        pieces = [g]
        if g.area > 120:
            core = g.buffer(-4.5, quad_segs=2)
            if not core.is_empty:
                W = core.buffer(5.5, quad_segs=2).intersection(g)
                minx, miny, maxx, maxy = W.bounds
                cells = [box(x, y, x + grid, y + grid) for x in np.arange(math.floor(minx / grid) * grid, maxx, grid)
                         for y in np.arange(math.floor(miny / grid) * grid, maxy, grid)]
                pieces = _polys(g.difference(W))
                for p in shapely.intersection(W, cells):
                    if not p.is_empty: pieces += _polys(p)
        for p in pieces:
            p = shapely.segmentize(p, seg)
            try:
                tri = shapely.constrained_delaunay_triangles(p)
            except Exception:
                continue
            for t in tri.geoms:
                out.append(np.asarray(t.exterior.coords)[:3])
    return out


def add_poly(mesh, lod, geom, pal, zfun, lift=0.0, dirfun=None):
    tris = poly_tris(geom)
    if not tris: return
    allp = np.concatenate(tris)
    z = zfun(allp[:, 0], allp[:, 1]) + lift
    dr = dirfun(allp) if dirfun is not None else None
    idx = []
    for i in range(len(allp)):
        if dr is None: idx.append(mesh.vert(allp[i, 0], allp[i, 1], z[i], pal))
        elif dr.shape[1] == 2: idx.append(mesh.vert(allp[i, 0], allp[i, 1], z[i], pal, dr[i, 0], dr[i, 1]))
        else: idx.append(mesh.vert(allp[i, 0], allp[i, 1], z[i], pal, dr[i, 0], dr[i, 1], 0, 0, dr[i, 2] + 300.0))
    # make CCW from above (x east, y north)
    for t in range(0, len(idx), 3):
        a, b, c = allp[t], allp[t + 1], allp[t + 2]
        cr = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(cr) < 1e-6: continue
        if cr > 0: mesh.tris(lod, [idx[t], idx[t + 1], idx[t + 2]])
        else: mesh.tris(lod, [idx[t], idx[t + 2], idx[t + 1]])


_PLATFORMS = None


# ---------------------------------------------------------------- the tile builder
class TileBuilder:
    def __init__(self, tile, block, dtm):
        self.tile = tile; self.E, self.N = [int(v) for v in tile.split('-')]
        self.E0, self.N0 = self.E * 1000, self.N * 1000
        self.dtm = dtm; self.block = block
        self.box = box(0, 0, T, T)
        self.mesh = Mesh(self.E0, self.N0)
        self.furn = []; self.stops = []; self.foot_src = []
        self.stats = defaultdict(float)

    # heights in tile-local metres
    def zg(self, x, y, clamp=True):
        x = np.asarray(x, np.float64); y = np.asarray(y, np.float64)
        if clamp: x = np.clip(x, 0.01, T - 0.01); y = np.clip(y, 0.01, T - 0.01)
        z = self.dtm.sample(x + self.E0, y + self.N0)
        if np.isnan(z).any(): z = np.where(np.isnan(z), np.nanmean(z) if np.isfinite(z).any() else 0.0, z)
        return z

    def inside(self, x, y, m=0.0): return -m <= x <= T + m and -m <= y <= T + m

    def run(self):
        M = 120.0
        ways = {}
        for wid, (tags, ids, Ed, Nd) in self.block['ways'].items():
            x = Ed / 10.0 - self.E0; y = Nd / 10.0 - self.N0
            if x.max() < -M or x.min() > T + M or y.max() < -M or y.min() > T + M: continue
            ways[wid] = (tags, ids, np.stack([x, y], 1))
        nodes = {}
        for nid, (tags, Ed, Nd) in self.block['nodes'].items():
            x = Ed / 10.0 - self.E0; y = Nd / 10.0 - self.N0
            if self.inside(x, y, M): nodes[nid] = (tags, x, y)
        self.ways, self.nodes = ways, nodes
        cls = {}
        for wid, (tags, ids, p) in ways.items():
            c = classify(tags)
            if c: cls[wid] = c
        self.cls = cls
        self.load_buildings()   # [roads r9] early: the foot-road junction connectors must not cross a house
        self.snap_ends()   # [r6, Alain] ways that essentially touch are joined
        self.extend_trim()   # [r7, Alain] dangling ends reach the road; overshooting ends are cut back to it
        self.bridge_foot_gaps()   # [r7, Alain] OSM gaps between two dangling footway / steps ends are closed
        self.foot_road_junctions()   # [roads r9, Robidog stairs] foot / steps ends just beside a road they do not share a node with
        self.fork_bend()   # [r6, Alain] wheel tracks branch with a vehicle's turning radius
        self.survey_bridges()   # bridges the map lacks or draws too short
        self.node_pos = {}
        cnt = defaultdict(int)
        for wid in cls:
            ids, p = ways[wid][1], ways[wid][2]
            for i, n in enumerate(ids.tolist()):
                cnt[n] += 1; self.node_pos[n] = p[i]
            # a closed way's first/last node is the same: don't count twice
            if ids[0] == ids[-1]: cnt[int(ids[0])] -= 1
        self.cnt = cnt
        self.node_ways = defaultdict(list)
        for wid in cls:
            for i, n in enumerate(ways[wid][1].tolist()): self.node_ways[n].append((wid, i))
        self.deck = self.bridge_decks()
        self.mark_underpasses(); self._raise_on = True
        self.build_graph()
        self.pavements()   # [roads r9] footways along a road = raised pavements
        self.build_surfaces()
        self.build_aero()
        self.build_strips()
        self.build_platforms()   # [roads r6, QA B1]
        self.build_bridges()
        self.build_markings()
        self.build_furniture()
        self.build_parking()
        self.build_guardrails()
        self.build_edge_posts()
        import roads_kit                     # [roads r5] street kit v2 codes 15-35 (STREET_CONTRACT v2)
        roads_kit.build_kit_v2(self, os.path.dirname(BLD_CACHE) if BLD_CACHE else SCRATCH_DEFAULT)
        self.furn_on_platforms()   # [roads r6, QA B1]
        self.bridge_approaches()   # [roads r9, c37]
        self.clear_carriageway()
        return self

    def stand_over_water(self, kinds):
        """lamps, bins and posts mapped on a bridge stood in the river below it: over open water an item goes onto the deck it
        belongs to (extra bit 7: the client keeps that height), and away where there is none."""
        import forest_water as fw
        if not fw.WATER or not os.path.exists(fw.WATER): return
        geoms, tr = fw._tree(); i = tr.query(shapely.box(self.E0, self.N0, self.E0 + T, self.N0 + T))
        if not len(i): return
        W = unary_union([g for g in shapely.intersection(geoms[i], shapely.box(self.E0 - 5, self.N0 - 5, self.E0 + T + 5, self.N0 + T + 5))]); shapely.prepare(W)
        D = []
        for key, dk in self.deck.items():
            if isinstance(key, tuple) and len(key) == 3 and key[0] == 1 and key[1] == 'way' and key[2] in self.cls and len(self.ways[key[2]][2]) > 1: D.append((LineString(self.ways[key[2]][2]), self.cls[key[2]]['w'] / 2, key[2], dk))
        keep = []; n_u = n_d = 0
        for f in self.furn:
            k, v, x, y, z, yaw, ex = f
            if k in kinds and not ex & 128 and W.contains(Point(self.E0 + x, self.N0 + y)):
                P_ = Point(x, y); b = min(((ln.distance(P_) - hw, j) for j, (ln, hw, _, _) in enumerate(D)), default=(9, 0))
                if b[0] > 1.5: n_d += 1; continue
                _, hw, w, dk = D[b[1]]; Pc, sc, ha, hb = dk; L_ = LineString(Pc); t = L_.project(P_); q = L_.interpolate(t); z = ha + (hb - ha) * t / max(sc[-1], 1e-6)
                dz_ = self.deck_dz(w, dk)
                if dz_ is not None: z += float(np.interp(t, *dz_))
                r = np.array([x - q.x, y - q.y]); L = float(np.hypot(*r))
                if L > hw - 0.2 and L > 1e-3: x, y = q.x + r[0] / L * (hw - 0.2), q.y + r[1] / L * (hw - 0.2)
                if not self.inside(x, y): n_d += 1; continue
                z = float(z); ex |= 128; n_u += 1
            keep.append((k, v, x, y, z, yaw, ex))
        self.furn = keep; self.stats['furn_on_bridge'] = n_u; self.stats['furn_drop_water'] = n_d

    def clear_carriageway(self):
        """nothing with a post stands on a lane. The rules above place each item beside its own way; where the map draws every
        direction, turning lane or slip road as a way of its own, that is the middle of the next one. Checked last, against
        all lanes together: moved to the nearest edge (kerb or traffic island) + 0.6 m, dropped if none is near."""
        from shapely.ops import nearest_points
        g = [LineString(self.ways[w][2]).buffer(c['w'] / 2 - 0.05, cap_style=2, quad_segs=2) for w, c in self.cls.items() if c['ty'] <= 5 and not c['fl'] & 3 and len(self.ways[w][2]) > 1]   # not the decks: what stands below a bridge stays
        g += [q.buffer(-0.05) for q in [*getattr(self, 'road_union_src', []), *getattr(self, 'drive_src', [])]]   # not the squares, pavements and parking areas
        if not g: return
        U = unary_union(g); shapely.prepare(U); B = U.boundary; n_m = n_d = 0
        def fix(x, y, reach):
            P_ = Point(x, y)
            if not U.contains(P_): return x, y, 0
            e = nearest_points(B, P_)[0]; v = np.array([e.x - x, e.y - y]); L = float(np.hypot(*v))
            if L > reach: return None
            v = v / L if L > 1e-3 else np.array([1.0, 0.0])
            for o in (0.6, 0.35):
                q = Point(e.x + v[0] * o, e.y + v[1] * o)
                if self.inside(q.x, q.y) and not U.contains(q) and not (self.bld_pad is not None and self.bld_pad.contains(q)) and not (getattr(self, 'rail_pad', None) and self.rail_pad.contains(q)): return q.x, q.y, 1
            return None
        KS = {K[k] for k in ('SIGNAL', 'STOP', 'GIVEWAY', 'LAMP', 'BUSSTOP', 'GUIDEPOST', 'LEVELX', 'BENCH', 'PRIORITY', 'DELIN', 'SNOWPOLE', 'SIGN', 'POSTBOX', 'BIN', 'HYDRANT', 'ROBIDOG', 'VOTE', 'LITTER')}
        keep = []; at = set()
        for f in self.furn:
            k, v, x, y, z, yaw, ex = f
            if k in KS and not ex & 128:
                q = fix(x, y, 8.0 if k == K['SIGNAL'] else 5.0)
                if q is None: n_d += 1; continue
                if q[2]:
                    x, y = float(q[0]), float(q[1]); c = (k, round(x), round(y))
                    if c in at: n_d += 1; continue
                    at.add(c)
                    if k == K['BUSSTOP'] and self.stops:   # its name plate goes with it
                        st = min(self.stops, key=lambda s_: math.hypot(s_['x'] - f[2], s_['y'] - f[3]))
                        if math.hypot(st['x'] - f[2], st['y'] - f[3]) < 0.5: st['x'], st['y'] = round(x, 2), round(y, 2)
                    z = float(self.zg(np.array([x]), np.array([y]))[0]); n_m += 1
            keep.append((k, v, x, y, z, yaw, ex))
        self.furn = keep; self.stand_over_water(KS)
        for name in ('ts', 'gp_ts'):
            out = []
            for t in getattr(self, name, []):
                q = fix(t['x'], t['y'], 6.0)
                if q is None: n_d += 1; continue
                if q[2]: t = {**t, 'x': round(float(q[0]), 2), 'y': round(float(q[1]), 2)}; n_m += 1
                out.append(t)
            if hasattr(self, name): setattr(self, name, out)
        self.stats['post_off_lane'] = n_m; self.stats['post_dropped_lane'] = n_d

    def bridge_approaches(self, L=8.0):
        """[roads r9, Alain c37 "a car must be able to drive over"] the ground surfaces that meet a bridge end are ramped onto
        the deck: within L m of the end (and the approach's width + 1 m) every non-structure vertex is moved toward the deck
        end height (the deck-end vs abutment-ground difference, smoothstep along the approach, cross slope kept), so the
        centreline meets the deck without a step. (A flat-across ramp with a rigid last 2.5 m was tried: it floated as a slab.)"""
        if R8: return
        ends = []
        for key, dk in self.deck.items():
            if not (isinstance(key, tuple) and len(key) == 3 and key[0] == 1 and key[1] == 'way'): continue
            P_, s_, ha, hb = dk; dz_ = self.deck_dz(key[2], dk)
            if dz_ is not None: ha += float(dz_[1][0]); hb += float(dz_[1][-1])
            hw = self.cls[key[2]]['w'] / 2
            for E_, h_, nb in ((P_[0], ha, P_[min(1, len(P_) - 1)]), (P_[-1], hb, P_[max(len(P_) - 2, 0)])):
                d = E_ - nb; Ld = float(np.hypot(*d))
                if Ld < 1e-3: continue
                ends.append((np.asarray(E_, float), d / Ld, float(h_), hw))
        if not ends or not self.mesh.v: return
        V = self.mesh.v; XY = np.array([(r[0], r[1]) for r in V]); FL = np.array([r[4] for r in V]); PL = np.array([r[3] for r in V])
        skip = np.isin(PL, [12, 13, 14, 23, 26, 27, 43, 44, 45, 46]) | (FL != 0)
        if not hasattr(self, 'zones_hard'): self.zones_hard = []
        seen = set(); n = 0
        # every vertex belongs to one bridge end only, the one it is closest to: with several decks side by side (a carriageway,
        # tram tracks and two footways) the ends used to add up and piled the asphalt into metre-high mounds
        bw = np.full(len(V), -1.0); bz = np.zeros(len(V)); Z0 = np.array([r[2] for r in V])
        for E_, o, h_, hw in ends:
            k = (round(E_[0], 1), round(E_[1], 1))
            if k in seen: continue
            seen.add(k)
            rel = XY - E_; al = rel @ o; lat = np.abs(rel[:, 0] * -o[1] + rel[:, 1] * o[0])
            m = (~skip) & (al > -0.3) & (al < L) & (lat < hw + 1.0)
            if not m.any(): continue
            idx = np.nonzero(m)[0]
            u = np.linspace(0, L, 9); zu = self.zg(E_[0] + o[0] * u, E_[1] + o[1] * u)   # ground along the approach's centreline
            dz = h_ - float(np.median(zu))
            if abs(dz) > 4 or np.abs(h_ - zu).max() < 0.03: continue   # (> 4 m: the viaduct goes on where the map has no bridge)
            t = np.clip(al[idx] / L, 0, 1); w = 1 - t * t * (3 - 2 * t); zc = np.interp(np.clip(al[idx], 0, L), u, zu)
            # the approach keeps its cross slope (a flat-across ramp floated on its low side), but not the drop of a quay wall beside it
            tz = h_ + np.clip(Z0[idx] - zc, -0.6, 0.6); pr = w - 0.05 * lat[idx] / (hw + 1.0); g = (pr > bw[idx]) & (Z0[idx] - zc > -1.5); I_ = idx[g]
            bw[I_] = pr[g]; bz[I_] = Z0[I_] * (1 - w[g]) + tz[g] * w[g]
        for i in np.nonzero(bw > -1)[0]: r = V[i]; V[i] = (r[0], r[1], float(bz[i]), *r[3:]); n += 1
        self.stats['bridge_approach_v'] = n

    # ------------------------------------------------ [roads r6, QA B1] railway platforms (CACHE/poi/platforms.pkl, roads_platform.py)
    def build_platforms(self):
        """OSM railway=platform areas (open ways: buffered by width, else 3 m) as a paved slab 0.35 m above the rail head of
        the nearest track (rail head = track bed + 0.14, as linear() draws the rails), following its grade; a concrete
        face down to the ground all round, a light edge band and a yellow safety line 0.9 m in along the track side.
        Platforms more than 12 m from any track sit on the ground (+0.15 m)."""
        self.platforms = []
        fn = os.path.join(os.path.dirname(BLD_CACHE) if BLD_CACHE else SCRATCH_DEFAULT, 'poi', 'platforms.pkl')
        if not os.path.exists(fn): return
        global _PLATFORMS
        if _PLATFORMS is None: _PLATFORMS = pickle.load(open(fn, 'rb'))['ways']
        M = 60.0
        rails = [(w, LineString(self.ways[w][2])) for w, c in self.cls.items() if c['ty'] >= 11 and not c['fl'] & 2 and len(self.ways[w][2]) > 1]
        for wid, t, E, N, closed in _PLATFORMS:
            x = E - self.E0; y = N - self.N0
            if x.max() < -M or x.min() > T + M or y.max() < -M or y.min() > T + M: continue
            if t.get('tunnel') in ('yes', 'building_passage') or t.get('indoor') == 'yes' or (num(t.get('layer')) or 0) < 0 or t.get('location') == 'underground': continue
            pts = np.stack([x, y], 1)
            if closed and len(pts) >= 4: g = Polygon(pts).buffer(0)
            else: g = LineString(pts).buffer(max(1.0, min(8.0, (num(t.get('width')) or 3.0) / 2)), cap_style='flat', join_style='mitre')
            if g.is_empty or g.area < 8: continue
            near = sorted(((ln.distance(g), w, ln) for w, ln in rails), key=lambda r: r[0])
            if near and near[0][0] < 12.0:
                _, rw, rl = near[0]
                # rail profile over the platform's extent along that track: linear fit of the rail head + 0.35 m
                gp = g.buffer(15.0)
                ss = np.array([d for d in np.arange(0.0, rl.length, 2.0) if gp.contains(rl.interpolate(d))])
                if len(ss) < 2: ss = np.array([rl.project(g.centroid)] * 2) + np.array([-1.0, 1.0])
                q = np.array([[rl.interpolate(d).x, rl.interpolate(d).y] for d in ss])
                zr = self.way_z(rw, q) + 0.14 + 0.35
                A = np.vstack([ss, np.ones_like(ss)]).T; k, b = np.linalg.lstsq(A, zr, rcond=None)[0]
                zfun = lambda X, Y, rl=rl, k=k, b=b: np.array([k * rl.project(Point(a_, c_)) + b for a_, c_ in zip(np.atleast_1d(X), np.atleast_1d(Y))])
                track = rl
            else:
                zc = float(np.median(self.zg(*np.asarray(g.exterior.coords if g.geom_type == 'Polygon' else g.convex_hull.exterior.coords).T)))
                zfun = lambda X, Y, zc=zc: np.full(len(np.atleast_1d(X)), zc + 0.15); track = None
            # where the ground (DTM) rises above that level (the polygon reaching onto a bank or a ramp) follow the ground: a
            # slab under the terrain would just be hidden
            # (a real bank only: small bumps of the ground lift the whole slab evenly, it stays a plane)
            x0_, y0_, x1_, y1_ = g.bounds; st_ = max(1.0, math.sqrt((x1_ - x0_) * (y1_ - y0_) / 1500)); gx, gy = np.meshgrid(np.arange(x0_, x1_, st_), np.arange(y0_, y1_, st_)); in_ = shapely.contains_xy(g, gx, gy); gx, gy = gx[in_], gy[in_]
            if len(gx) > 3:
                ov = self.zg(gx, gy) + 0.03 - zfun(gx, gy); off = float(np.clip(np.percentile(ov[ov < 0.45], 97) if (ov < 0.45).any() else 0, 0, 0.3)) if track is not None else 0.0
                zfun = (lambda X, Y, zf=zfun, off=off: zf(X, Y) + off)
            lim_ = 0.25 if track is not None else 0.0; zfun = (lambda X, Y, zf=zfun, lim_=lim_: (lambda z_, g_: np.where(g_ > z_ + lim_, g_, z_))(zf(X, Y), self.zg(np.atleast_1d(X), np.atleast_1d(Y)) + 0.03))
            gi = g.intersection(self.box)
            if self.bld_in is not None: gi = gi.difference(self.bld_in)
            if getattr(self, 'taken', None) is not None: gi = gi.difference(self.taken)
            gi = shapely.simplify(gi, 0.05)
            if gi.is_empty or gi.area < 5: continue
            add_poly(self.mesh, 1, gi, P['PAVING'], zfun)
            self.platforms.append((gi, zfun)); self.stats['platform_m2'] += gi.area; self.stats['platforms'] += 1
            for pg in _polys(gi):
                for ring in [pg.exterior, *pg.interiors]:
                    q = resample(np.asarray(ring.coords)[:, :2], 2.0)
                    zt = zfun(q[:, 0], q[:, 1]); zb = np.minimum(self.zg(q[:, 0], q[:, 1]), zt) - 0.3
                    wall(self.mesh, 2, q, zb, zt, P['CONCRETE'])
                    if track is None: continue
                    # track side: the boundary pieces within 3.5 m of the track get the edge band and the safety line
                    d = np.array([track.distance(Point(*p_)) for p_ in q]); side = d < 3.5
                    for a_, b_ in self.runs(side, min_len=3):
                        e = q[a_:b_ + 1]
                        if len(e) < 2: continue
                        nn = normals(e); c_ = e.mean(0)
                        inward = 1.0 if pg.contains(Point(*(c_ + nn[len(nn) // 2] * 0.6))) else -1.0
                        band = e + nn * inward * 0.2; line = e + nn * inward * 0.9
                        strip(self.mesh, 1, band, zfun(band[:, 0], band[:, 1]) + 0.005, 0.2, P['CONCRETE'], widen=False)
                        strip(self.mesh, 1, line, zfun(line[:, 0], line[:, 1]) + 0.01, 0.05, P['YELLOW'], widen=False)

    def furn_on_platforms(self):
        """furniture standing on a platform: z = slab top, extra bit 7 = the client keeps that height (+ the local terrain
        correction) instead of the drawn ground under it"""
        if not getattr(self, 'platforms', None): return
        for i, f in enumerate(self.furn):
            k, v, x, y, z, yaw, e = f
            for g, zf in self.platforms:
                if g.contains(Point(x, y)):
                    self.furn[i] = (k, v, x, y, float(zf(np.array([x]), np.array([y]))[0]), yaw, e | 128); self.stats['furn_on_platform'] += 1; break

    # ------------------------------------------------ bridges / tunnels: deck heights by chaining ways end to end
    def bridge_decks(self):
        deck = {}
        for flag in (1, 2):
            ws = [w for w, c in self.cls.items() if c['fl'] & flag and len(self.ways[w][1]) >= 2]
            ends = defaultdict(list)
            for w in ws:
                ids = self.ways[w][1]; ends[int(ids[0])].append(w); ends[int(ids[-1])].append(w)
            seen = set()
            for w in ws:
                if w in seen: continue
                # grow a chain both ways through nodes shared by exactly two bridge ways
                chain = [w]; seen.add(w)
                for direction in (0, 1):
                    cur = w
                    while True:
                        ids = self.ways[cur][1]; endn = int(ids[-1] if direction else ids[0])
                        nxt = [o for o in ends[endn] if o not in seen]
                        if len(ends[endn]) != 2 or not nxt: break
                        cur = nxt[0]; seen.add(cur)
                        if direction: chain.append(cur)
                        else: chain.insert(0, cur)
                # chain polyline in order
                pts = []; segs = []
                for i, cw in enumerate(chain):
                    ids, p = self.ways[cw][1], self.ways[cw][2]
                    if pts:
                        last = pts[-1][1]
                        if int(ids[0]) != last and int(ids[-1]) == last: ids, p = ids[::-1], p[::-1]
                        elif int(ids[0]) != last and len(pts) == len(self.ways[chain[0]][1]) and int(ids[-1]) != last:
                            # first way might be reversed
                            pts.reverse()
                            last = pts[-1][1]
                            if int(ids[-1]) == last: ids, p = ids[::-1], p[::-1]
                    for k in range(len(ids)):
                        if pts and k == 0 and pts[-1][1] == int(ids[0]): continue
                        pts.append((p[k], int(ids[k])))
                P = np.array([q[0] for q in pts]); s = cumlen(P); Ltot = s[-1]
                if Ltot < 1: continue
                # end heights: DTM a few metres beyond each end along the approach (abutment), else at the end node
                ha, hb = self.zg(np.array([P[0, 0]]), np.array([P[0, 1]]), clamp=False)[0], self.zg(np.array([P[-1, 0]]), np.array([P[-1, 1]]), clamp=False)[0]
                for k, (_, nid) in enumerate(pts):
                    deck[(flag, nid)] = ha + (hb - ha) * s[k] / Ltot
                for cw in chain: deck[(flag, 'way', cw)] = (P, s, ha, hb)
        return deck

    def survey_bridges(self):
        """OSM lacks many small bridges and often draws them too short: the track then dives into the gully or dips before the
        deck. Where the survey (swissTLM3D) has a deck along a rail or road and the ground lies well below it, that stretch
        becomes a bridge way of its own, joined to the rest by new nodes; next to a mapped bridge the two are chained as one."""
        if not self.tlm_near(): return
        A = self._ta; tree = self._tk; mapped = [LineString(self.ways[w][2]) for w, c in self.cls.items() if c['fl'] & 1 and len(self.ways[w][2]) >= 2]; near = shapely.STRtree(mapped) if mapped else None
        for wid in list(self.cls):
            c = self.cls[wid]; rail = c['ty'] >= 11
            if c['fl'] & 3 or (not rail and c['ty'] > 5): continue
            tags, ids, p = self.ways[wid]
            if len(p) < 2 or ids[0] == ids[-1]: continue
            s = cumlen(p); Lt = float(s[-1])
            if Lt < 6: continue
            n = int(Lt / 2) + 1; u = np.linspace(0, Lt, n + 1); Q = np.column_stack([np.interp(u, s, p[:, 0]), np.interp(u, s, p[:, 1])]); T_ = np.gradient(Q, axis=0); an = np.arctan2(T_[:, 1], T_[:, 0])
            d, j = tree.query(Q, k=min(8, len(A)), distance_upper_bound=2.6 if rail else 2.2); d = d.reshape(n + 1, -1); j = j.reshape(n + 1, -1)
            if not np.isfinite(d).any(): continue
            B = A[np.where(np.isfinite(d), j, 0)]; ok = np.isfinite(d) & (B[..., 4] == float(rail)) & (np.abs(np.cos(B[..., 3] - an[:, None])) > .9)
            if not ok.any(): continue
            on = ok.any(1); up = np.where(ok, B[..., 2], -1e9).max(1) - self.zg(Q[:, 0], Q[:, 1], clamp=False); runs = []; i = 0
            while i <= n:
                if not on[i]: i += 1; continue
                k = i
                while k < n and on[k + 1:k + 4].any(): k += 1
                lo, hi = max(0., u[i] - 2), min(Lt, u[k] + 2); m = up[i:k + 1][on[i:k + 1]]
                if m.max() > .8 and m.max() < 120 and hi - lo >= 5: runs.append([0. if lo < 4 else lo, Lt if hi > Lt - 4 else hi])
                i = k + 1
            if near is not None:   # the deck of a mapped bridge right beside this way is not this way's
                runs = [r for r in runs if not any(mapped[g].distance(Point(*[np.interp((r[0] + r[1]) / 2, s, p[:, a]) for a in (0, 1)])) < 2.0 for g in near.query(Point(*[np.interp((r[0] + r[1]) / 2, s, p[:, a]) for a in (0, 1)]).buffer(2.5)))]
            if not runs: continue
            cuts = sorted({v for r in runs for v in r} | {0., Lt}); nid = {v: -(int(wid) * 1000 + round(v)) for v in cuts}; nid[0.] = int(ids[0]); nid[Lt] = int(ids[-1]); made = 0
            for a, b in zip(cuts[:-1], cuts[1:]):
                q = (s > a + .05) & (s < b - .05); P = np.vstack([[np.interp(a, s, p[:, 0]), np.interp(a, s, p[:, 1])], p[q], [np.interp(b, s, p[:, 0]), np.interp(b, s, p[:, 1])]]); I = np.array([nid[a], *np.asarray(ids)[q].tolist(), nid[b]], dtype=np.int64)
                br = any(r[0] <= a + .01 and b <= r[1] + .01 for r in runs); w = wid if not made else 10 ** 14 + int(wid) * 100 + made; made += 1; k = dict(c); t = tags
                if br:
                    k['fl'] = c['fl'] | 1; t = {**tags, 'bridge': 'yes', 'layer': '1'}
                    if 'gfl' in k: k['gfl'] |= 1
                    self.stats['bridge_from_survey'] += 1; self.stats['bridge_from_survey_m'] += round(b - a)
                self.ways[w] = (t, I, P); self.cls[w] = k

    def tlm_near(self):
        global _TLM
        if not hasattr(self, '_tk'):
            self._tk = None
            if TLM_DECKS and os.path.exists(TLM_DECKS):
                from scipy.spatial import cKDTree
                if '_TLM' not in globals(): _TLM = np.load(TLM_DECKS)
                A = _TLM; o = np.array([self.E0, self.N0]); m = (np.abs(A[:, :2] - o - 500) < 1600).all(1); self._ta = A[m]; self._tk = cKDTree(A[m][:, :2] - o) if m.any() else None
        return self._tk is not None

    def deck_dz(self, wid, d):
        """[trains on their bridges] the straight line between the ground at both ends can be metres off on a long viaduct: how far
        the surveyed deck (swissTLM3D) lies above it, (s, dz) along the chain, or None where there is no survey line."""
        if not hasattr(self, '_dz'): self._dz = {}
        P, s, ha, hb = d; key = id(P)
        if key in self._dz: return self._dz[key]
        self._dz[key] = None; Lt = float(s[-1])
        if Lt < 8: return None
        if not self.tlm_near(): return None
        n = max(2, int(Lt / 3) + 1); u = np.linspace(0, Lt, n); Q = np.column_stack([np.interp(u, s, P[:, 0]), np.interp(u, s, P[:, 1])]); T_ = np.gradient(Q, axis=0); a = np.arctan2(T_[:, 1], T_[:, 0])
        rail = float(self.cls[wid]['ty'] >= 11); dist, j = self._tk.query(Q, k=min(16, len(self._ta))); dist = dist.reshape(n, -1); j = j.reshape(n, -1); A = self._ta[j]; lin = ha + (hb - ha) * u / Lt
        reach = 14 if 7 <= self.cls[wid]['ty'] <= 10 else 7   # the pavement of a wide bridge is a way of its own, a carriageway away from the surveyed line
        ok = (dist < reach) & (A[..., 4] == rail) & (np.abs(np.cos(A[..., 3] - a[:, None])) > .85) & (np.abs(A[..., 2] - lin[:, None]) < 30)
        cost = np.where(ok, dist, 99.); b = cost.argmin(1); g = cost[np.arange(n), b] < 99
        if g.sum() < 3 or g.mean() < .3: return None
        from scipy.ndimage import median_filter, gaussian_filter1d
        y = A[np.arange(n), b, 2] - lin; y = np.interp(u, u[g], median_filter(y[g], 5, mode='nearest')); w = np.flatnonzero(g)
        for lo, e in ((u, w[0]), (Lt - u, n - 1 - w[-1])):
            end = 0 if lo is u else -1
            if e * 3 > 15 or abs(y[end]) < 1.2: y = y * np.clip(lo / min(14., Lt / 3), 0, 1)      # meets the ground at the abutment
        y = gaussian_filter1d(y, 1.5, mode='nearest'); self._dz[key] = (u, y); self.stats['bridge_surveyed'] += 1
        return self._dz[key]

    def way_z(self, wid, pts, raw=False):
        """heights for points pts (n,2) on way wid: deck interpolation on bridges/tunnels, DTM elsewhere."""
        c = self.cls[wid]
        for flag in (1, 2):
            if c['fl'] & flag:
                d = self.deck.get((flag, 'way', wid))
                if d is None: break
                P, s, ha, hb = d
                # project each point to the chain polyline (nearest vertex param, refined on the segment)
                L = LineString(P)
                prm = np.array([L.project(Point(x, y)) for x, y in pts[:, :2]])
                z = ha + (hb - ha) * prm / max(s[-1], 1e-6); dz = self.deck_dz(wid, d) if flag == 1 else None
                if dz is not None: z = z + np.interp(prm, *dz)
                if flag == 1 and not raw and getattr(self, '_raise_on', False): z = self.deck_level(wid, pts, z)
                up = self.deck_raise(wid) if flag == 1 and not raw else None
                if up is not None: l_ = LineString(self.ways[wid][2]); z = z + np.interp([l_.project(Point(x, y)) for x, y in pts[:, :2]], *up)
                return z
        z = self.zg(pts[:, 0], pts[:, 1])
        if 11 <= c['ty'] and not c['fl'] & 3 and self.tlm_near():   # rails that already leave the bank a few metres before the mapped bridge begins
            d, j = self._tk.query(np.asarray(pts)[:, :2], k=1, distance_upper_bound=2.6); g = np.isfinite(d); A = self._ta[np.where(g, j, 0)]; up = A[:, 2] - z
            z = np.where(g & (A[:, 4] > 0) & (up > .3) & (up < 9), A[:, 2], z)
        return z

    def deck_depth(self, wid, crosses, z_of):
        c = self.cls[wid]; dk = self.deck.get((1, 'way', wid)); p = self.ways[wid][2]; Lc = float(dk[1][-1]) if dk else polyline_len(p)
        rail = c['ty'] >= 11; foot = c['ty'] >= 7 and not rail; over_road = any(cx['ty'] <= 10 for _, cx, _, _ in crosses)
        kind = ('A' if over_road and Lc <= 25 else 'B') if rail else ('D' if crosses else 'C')
        if rail: return kind, Lc, (1.15 if kind == 'A' else 0.45), 0.45, 0.30, 1.0
        if foot: return kind, Lc, 0.45, 0.30, 0.15, 1.1
        D = float(np.clip(0.5 + Lc / 25.0, 0.6, 1.8))
        if kind == 'D': D = max(D, 0.9)
        if Lc > 120:   # long spans need a deep girder
            q_ = resample(p, 10.0); hi_ = float(np.percentile(z_of(q_) - self.zg(q_[:, 0], q_[:, 1], clamp=False), 80)); D = max(D, min(3.6, hi_ * 1.9 / 28))
        return kind, Lc, D, 0.5, 0.25, 1.0

    def deck_ways(self):
        """all bridge ways as (id, class, line) and a search tree"""
        if not hasattr(self, '_dw'):
            self._dw = [(w, c, LineString(np.asarray(self.ways[w][2])[:, :2])) for w, c in self.cls.items() if c['fl'] & 1 and not c['fl'] & 2 and len(self.ways[w][2]) > 1]
            self._dt = shapely.STRtree([g for _, _, g in self._dw]) if self._dw else None
        return self._dw, self._dt

    def deck_raise(self, wid, own=False):
        """clearance over the lower ways: the deck rises on short 6 % ramps inside the bridge (never dig the way down). (s, dz) along
        the way, or None. Known to everything that asks for the height of the way: surface, furniture, cars and people; ways side
        by side on one bridge rise together."""
        if not getattr(self, '_raise_on', False) or wid in self.under_ways_(): return None
        if not hasattr(self, '_ro'): self._ro, self._ra = {}, {}
        C = self._ro if own else self._ra
        if wid in C: return C[wid]
        C[wid] = None; p = self.ways[wid][2]; q = resample(np.asarray(p)[:, :2], 2.0); sq = cumlen(q)
        if own:
            crosses = self.bridge_crossings(wid, p)
            if not crosses: return None
            z = z0 = self.way_z(wid, q, raw=True); D = self.deck_depth(wid, crosses, lambda a: self.way_z(wid, a, raw=True))[2]
            for sc, cx, sa, pt in crosses:
                wl = cx['w'] / 2
                need = 4.5 if cx['ty'] <= 1 else (4.2 if cx['ty'] <= 5 else (5.0 if cx['ty'] >= 11 else (3.0 if cx['ty'] == 6 else 2.5)))
                short = float(self.zg(np.array([pt[0]]), np.array([pt[1]]))[0]) + need + D - float(np.interp(sc, sq, z))
                if short > 0.05: z = z + short * np.clip(1.0 - (np.abs(sq - sc) - (wl + 1.5) / sa) / (short / 0.06), 0.0, 1.0); self.stats['bridge_raised_m'] += round(short, 2)
            dz = z - z0
        else:
            up = self.deck_raise(wid, True); dz = np.zeros(len(q)) if up is None else np.interp(sq, *up)
            for v, cv, l in self.side_ways(wid):
                u2 = self.deck_raise(v, True)
                if u2 is None: continue
                P_ = [Point(x, y) for x, y in q]; d = np.array([l.distance(a) for a in P_]); t = np.array([l.project(a) for a in P_])
                dz = np.maximum(dz, np.where((d < 14) & (t > 0.01) & (t < l.length - 0.01), np.interp(t, *u2), 0))
        if dz.max() > 0.03: C[wid] = (sq, dz)
        return C[wid]

    def under_ways_(self): return set().union(*[U['ways'] for U in self.underplans]) if getattr(self, 'underplans', None) else set()

    def side_ways(self, wid):
        """the ways that lie beside bridge way wid on the same bridge (parallel, close, chained through each other)"""
        if not hasattr(self, '_sw'): self._sw = {}
        if wid in self._sw: return self._sw[wid]
        W, tree = self.deck_ways(); me = next((x for x in W if x[0] == wid), None); out = []
        if me is None: self._sw[wid] = out; return out
        todo = [me]; seen = {wid}
        while todo and len(out) < 24:
            w0, c0, l0 = todo.pop()
            for j in tree.query(l0.buffer(c0['w'] / 2 + 8)):
                w1, c1, l1 = W[j]
                if w1 in seen or l0.length < 3 or l1.length < 3: continue
                b = l0.buffer(c0['w'] / 2 + c1['w'] / 2 + 4.6, cap_style=2).intersection(l1)
                if b.length < 0.35 * min(l0.length, l1.length) or b.length < 3: continue
                m = b.centroid; t0, t1 = l0.project(m), l1.project(m); u = [np.subtract(l.interpolate(min(t + 2, l.length)).coords[0], l.interpolate(max(t - 2, 0)).coords[0]) for l, t in ((l0, t0), (l1, t1))]
                if abs(float(u[0] @ u[1])) < .88 * np.linalg.norm(u[0]) * np.linalg.norm(u[1]): continue
                if abs(float(self.way_z(w1, np.array(l1.interpolate(t1).coords), raw=True)[0]) - float(self.way_z(w0, np.array(l0.interpolate(t0).coords), raw=True)[0])) > 1.6: continue
                seen.add(w1); out.append((w1, c1, l1)); todo.append(W[j])
        self._sw[wid] = out; return out

    def deck_across(self, wid, q, z):
        """the whole bridge seen from way wid at the points q: lo, hi = its edges (metres along the left normal), lead = this way is the
        widest there (it carries the structure), gap[side] = distance to the next way's surface, znb[side], ty[side], id[side]"""
        N = normals(q); N = N / np.maximum(np.linalg.norm(N, axis=1), 1e-6)[:, None]; hw = self.cls[wid]['w'] / 2; S_ = self.side_ways(wid); k = len(q)
        self.edge_z = {1: np.array(z, float), -1: np.array(z, float), 0: np.array(z, float)}; lo, hi, lead = np.full(k, -hw), np.full(k, hw), np.ones(k, bool); gap = {s: np.full(k, np.nan) for s in (1, -1)}; znb = {s: np.array(z, float) for s in (1, -1)}; tyn = {s: np.full(k, -1) for s in (1, -1)}; idn = {s: np.zeros(k) for s in (1, -1)}
        if not S_: return lo, hi, lead, gap, znb, tyn, idn
        for i in range(k):
            cut = LineString([q[i] - N[i] * 28, q[i] + N[i] * 28]); L_ = []
            for w1, c1, l1 in S_:
                x = l1.intersection(cut)
                for g in ([x] if x.geom_type == 'Point' else [a for a in getattr(x, 'geoms', []) if a.geom_type == 'Point']):
                    L_.append((float((np.array([g.x, g.y]) - q[i]) @ N[i]), c1['w'] / 2, w1, c1, (g.x, g.y)))
            grown = True
            while grown:
                grown = False
                for a in list(L_):
                    o, h1, w1, c1, P_ = a
                    if o - h1 < hi[i] + 4.6 and o + h1 > lo[i] - 4.6:
                        L_.remove(a); grown = True; sd = 1 if o > 0 else -1; e = abs(o) - h1 - hw
                        if not e >= gap[sd][i]: gap[sd][i] = e; tyn[sd][i] = c1['ty']; idn[sd][i] = w1; znb[sd][i] = float(self.way_z(w1, np.array([P_]))[0])
                        z1_ = float(self.way_z(w1, np.array([P_]))[0]); self.edge_z[0][i] = min(self.edge_z[0][i], z1_)   # the slab lies under the lowest of them, the outer edges at the height of the outermost
                        if o - h1 < lo[i]: self.edge_z[-1][i] = z1_
                        if o + h1 > hi[i]: self.edge_z[1][i] = z1_
                        lo[i] = min(lo[i], o - h1); hi[i] = max(hi[i], o + h1)
                        if (c1['ty'] < 11, h1, w1) > (self.cls[wid]['ty'] < 11, hw, wid): lead[i] = False
        return lo, hi, lead, gap, znb, tyn, idn

    def deck_level(self, wid, pts, z):
        """lanes, rails and pavements of one bridge share one surface: that of its widest way (small differences only; a pavement
        lies a finger higher so that overlapping strips do not flicker)"""
        if not hasattr(self, '_dl'): self._dl = {}
        if wid not in self._dl:
            S_ = [(w1, c1, l1) for w1, c1, l1 in self.side_ways(wid)]; key = lambda w, c: (c['ty'] < 11, c['w'], w); me = key(wid, self.cls[wid]); self._dl[wid] = sorted([x for x in S_ if key(x[0], x[1]) > me], key=lambda x: key(x[0], x[1]))   # the widest last: it decides
        z = np.array(z, float); foot = 0.012 if 7 <= self.cls[wid]['ty'] <= 10 else 0.0
        for w1, c1, l1 in self._dl[wid]:
            P_ = [Point(x, y) for x, y in np.asarray(pts)[:, :2]]; t = np.array([l1.project(a) for a in P_]); d = np.array([l1.distance(a) for a in P_]); ok = (t > 0.02) & (t < l1.length - 0.02) & (d < 24)
            if not ok.any(): continue
            z1 = self.way_z(w1, np.array([l1.interpolate(a).coords[0] for a in t]), raw=True); ok &= np.abs(z1 - z) < 1.5; f = np.clip(np.minimum(t, l1.length - t) / 6.0, 0, 1); z = np.where(ok, z + (z1 + foot - z) * f, z)
        return z

    def arch_at(self, x, y):
        """(stone, length) of the mapped arch bridge over this point, or None"""
        global _ARCH
        if '_ARCH' not in globals():
            _ARCH = None
            if ARCHES and os.path.exists(ARCHES): import pickle; A = pickle.load(open(ARCHES, 'rb')); G = [shapely.from_wkb(a[0]) for a in A]; _ARCH = (A, G, shapely.STRtree(G))
        if _ARCH is None: return None
        P_ = Point(self.E0 + x, self.N0 + y); h = [j for j in _ARCH[2].query(P_) if _ARCH[1][j].contains(P_)]
        return (_ARCH[0][h[0]][1], _ARCH[0][h[0]][2]) if h else None

    # ------------------------------------------------ graph
    def build_graph(self):
        TAGF = {}
        for nid, (tags, x, y) in self.nodes.items():
            f = 0; h = tags.get('highway'); cr = tags.get('crossing', ''); cm = tags.get('crossing:markings', '')
            if h == 'traffic_signals' or cr == 'traffic_signals': f |= 1
            if h == 'stop': f |= 2
            if h == 'give_way': f |= 4
            if h == 'crossing' or tags.get('railway') == 'crossing':
                f |= 16 if (cr in ('unmarked', 'no', 'informal') or cm == 'no') else 8
            if h == 'mini_roundabout': f |= 32
            if tags.get('railway') == 'level_crossing': f |= 64
            if h == 'bus_stop': f |= 256
            if f: TAGF[nid] = f
        self.tagf = TAGF
        nodes, edges = {}, []
        for wid, c in self.cls.items():
            tags, ids, p = self.ways[wid]
            ids = ids.tolist()
            cut = [0] + [i for i in range(1, len(ids) - 1) if self.cnt[ids[i]] >= 2 or ids[i] in TAGF] + [len(ids) - 1]
            for k in range(len(cut) - 1):
                i0, i1 = cut[k], cut[k + 1]
                seg = np.column_stack([p[i0:i1 + 1], np.zeros(i1 - i0 + 1)]); sid = ids[i0:i1 + 1]
                if seg[:, 0].max() < 0 or seg[:, 0].min() > T or seg[:, 1].max() < 0 or seg[:, 1].min() > T: continue
                for piece, a, b in self.clip_edge(seg, sid):
                    if len(piece) < 2: continue
                    if c['fl'] & 1:   # a deck is arched: its height must be known between the few points of the map too
                        L_ = LineString(piece[:, :2])
                        if L_.length > 16:
                            t_ = np.unique(np.concatenate([np.linspace(0, L_.length, int(L_.length / 10) + 1), np.concatenate([[0], np.cumsum(np.hypot(*np.diff(piece[:, :2], axis=0).T))])]).round(2)); q_ = np.array([L_.interpolate(t).coords[0] for t in t_]); q_[0] = piece[0, :2]; q_[-1] = piece[-1, :2]
                            piece = np.column_stack([q_, np.zeros(len(q_))])
                    piece[:, 2] = self.way_z(wid, piece[:, :2])
                    for nid, q in ((a, piece[0]), (b, piece[-1])):
                        if nid not in nodes:
                            f = TAGF.get(nid, 0) if isinstance(nid, int) else 128
                            if isinstance(nid, int) and self.cnt[nid] >= 3: f |= 512
                            nodes[nid] = [round(float(q[0]), 2), round(float(q[1]), 2), round(float(q[2]), 2), f]
                    L = polyline_len(piece)
                    edges.append({'id': f'w{wid}:{a}-{b}', 'a': a, 'b': b, 'cls': CLS_NAME[c['ty']], 'modes': c['modes'],
                                  'oneway': 1 if c['ow'] else 0, 'lf': c['lf'], 'lb': c['lb'], 'speed': c['speed'], 'w': round(c['w'], 1),
                                  'surf': c['s'], 'flags': c.get('gfl', c['fl']), 'len': round(L, 1),
                                  'geom': [[round(float(q[0]), 1), round(float(q[1]), 1), round(float(q[2]), 1)] for q in piece], 'name': c['name'],
                                  **({'sac': c['sac']} if c['sac'] else {})})
        # also furniture-only nodes in the tile on no way (bus stops beside the road etc. are in r/*.bin instead)
        self.graph = {'tile': self.tile, 'origin': [self.E0, self.N0], 'nodes': {str(k): v for k, v in nodes.items()}, 'edges': edges,
                      'src': 'OpenStreetMap contributors (ODbL); heights swissALTI3D (c) swisstopo'}

    def clip_edge(self, seg, sid):
        """clip polyline seg (n,3) to the tile square. Yields (piece (m,3), node_a, node_b); new ends get portal ids."""
        out = []; cur = []; a = None
        def portal(i, side, val):
            n1, n2 = sid[i], sid[i + 1]
            lo, hi = min(n1, n2), max(n1, n2)
            return f'p{lo}_{hi}_{side}{val}'
        x0, y0, x1, y1 = 0.0, 0.0, T, T
        for i in range(len(seg)):
            P0 = seg[i]
            ins = x0 <= P0[0] <= x1 and y0 <= P0[1] <= y1
            if i > 0:
                Pp = seg[i - 1]; insp = x0 <= Pp[0] <= x1 and y0 <= Pp[1] <= y1
                # crossings of segment Pp->P0 with the 4 boundary lines, sorted by t
                cr = []
                for axis, val, side, km in ((0, x0, 'E', self.E), (0, x1, 'E', self.E + 1), (1, y0, 'N', self.N), (1, y1, 'N', self.N + 1)):
                    d0, d1 = Pp[axis] - val, P0[axis] - val
                    if d0 * d1 < 0:
                        t = d0 / (d0 - d1); q = Pp + (P0 - Pp) * t
                        o = 1 - axis
                        if (y0 if o else x0) - 1e-6 <= q[o] <= (y1 if o else x1) + 1e-6: cr.append((t, q, side, km))
                cr.sort(key=lambda r: r[0])
                state = insp
                for t, q, side, km in cr:
                    pid = portal(i - 1, side, km)
                    if state:   # leaving
                        cur.append(q); out.append((np.array(cur), a, pid)); cur = []; a = None
                    else:       # entering
                        cur = [q]; a = pid
                    state = not state
            if ins:
                if not cur: a = sid[i]
                cur.append(P0)
        if cur and len(cur) >= 2: out.append((np.array(cur), a, sid[-1]))
        return out

    # ------------------------------------------------ surfaces (unioned polygons for motor roads, lots, squares, sidewalks)
    def ground_pieces(self, wid):
        """way polyline clipped to the tile + margin, in ground (non-bridge, non-tunnel) state."""
        c = self.cls[wid]
        if c['fl'] & 3: return []
        return [self.ways[wid][2]]

    def build_surfaces(self):
        clipbox = box(-40, -40, T + 40, T + 40)
        groups = defaultdict(list)   # (priority, pal, lod) -> polygons
        side_walks = []
        self.road_union_src = []; self.drive_src = []; self.stone_src = []; self.asph_src = []; self.asph_cls = []
        for wid, c in self.cls.items():
            ty = c['ty']
            if ty > 5 and not (ty == 8 and c['hw'] == 'pedestrian') and not (ty == 6 and c['s'] == 'A'): continue
            if c['fl'] & 3: continue
            p = self.ways[wid][2]
            ln = LineString(p)
            if not ln.intersects(clipbox): continue
            tags = self.ways[wid][0]
            if ty == 8 and tags.get('area') == 'yes' and len(p) >= 4 and (p[0] == p[-1]).all():
                g = Polygon(p).buffer(0)
            else:
                g = self.surface_shape(wid, ln, c)
            s = c['s']
            pal = {'A': P['ASPH_MAIN'] if ty <= 2 else P['ASPH'], 'C': P['PAVING'], 'S': P['SETT'], 'P': P['PAVERS'], 'G': P['GRAVEL'], 'D': P['DIRT'], 'R': P['GRAVEL'], 'K': P['GRAVEL']}.get(s, P['ASPH'])
            if ty == 8: pal = P['PAVING'] if s in 'AC' else pal
            if pal in (P['SETT'], P['PAVERS']): self.stone_src.append(ln)
            if pal in (P['ASPH'], P['ASPH_MAIN']): self.asph_src.append(ln); self.asph_cls.append((ty <= 3 and not R8, c['w'] / 2))   # [roads r9] main-road detail
            lod = 0 if ty <= 3 else 1
            pri = 10 if s == 'A' and ty <= 6 else 8   # [r8] asphalt farm tracks join the carriageway union too
            # [r8, Alain "the streets are not one joined surface"] every asphalt carriageway (main, side, service, roundabout,
            # turning circle) goes into ONE group: one union per tile with junction fillets, one material, one LOD (a main /
            # side split made two polygons with a seam and no fillet between them, and the side streets popped in later)
            if pri == 10: pal = P['ASPH']; lod = 0
            groups[(pri, pal, lod)].append(g)
            if s == 'A' and ty <= 5: self.road_union_src.append(g)
            # sidewalks drawn from the road's tags (only where not mapped as separate footways)
            if ty <= 4 and c['fl'] & 48 and not tags.get('sidewalk', '').startswith('separate'):
                for side, bit in ((1, 16), (-1, 32)):
                    if c['fl'] & bit and tags.get('sidewalk:' + ('left' if side > 0 else 'right')) != 'separate':
                        try:
                            sw = ln.buffer(side * (c['w'] / 2 + 1.9), single_sided=True, quad_segs=2)
                            side_walks.append(sw)
                        except Exception:
                            pass
        # parking lots and pedestrian squares (areas)
        self.lots = []
        for wid, (tags, ids, p) in self.ways.items():
            if tags.get('amenity') == 'parking' and len(p) >= 4 and ids[0] == ids[-1] and tags.get('parking', 'surface') in ('surface', 'lane', 'street_side', ''):
                if tags.get('layer') and (num(tags.get('layer')) or 0) != 0: continue
                g = Polygon(p).buffer(0)
                if g.area < 30 or not g.intersects(clipbox): continue
                s = SURF.get(tags.get('surface', ''), 'A')
                pal = P['PARKING'] if s == 'A' else (P['GRAVEL'] if s in 'GDK' else P['PAVING'] if s == 'C' else P['GRAVEL'])
                groups[(6, pal, 1)].append(g)
                self.lots.append((wid, g, tags))
            if tags.get('area:highway') and len(p) >= 4 and ids[0] == ids[-1]:
                g = Polygon(p).buffer(0)
                if g.is_valid and g.area > 5: groups[(9, P['ASPH'] if tags['area:highway'] not in ('footway', 'pedestrian') else P['PAVING'], 1)].append(g)
        taken = None
        road_all = unary_union(self.road_union_src) if self.road_union_src else None
        kz = [g for g in (getattr(self, 'pave_zone', None), unary_union(side_walks) if side_walks else None) if g is not None and not g.is_empty]
        kzone = unary_union(kz).buffer(0.5) if kz and not R8 else None
        if kzone is not None: shapely.prepare(kzone)
        self.road_area = road_all
        for key in sorted(groups.keys(), key=lambda k: -k[0]):
            pri, pal, lod = key
            g = unary_union(groups[key])
            if pri == 10: g = g.buffer(3.0, quad_segs=4).buffer(-3.0, quad_segs=4)   # junction fillets (r = 3 m: kerb radius of Swiss side-street mouths)
            elif pri in (8, 9) and not g.is_empty: g = g.buffer(1.0, quad_segs=3).buffer(-1.0, quad_segs=3)
            if taken is not None: g = g.difference(taken)
            taken = g if taken is None else taken.union(g)
            g = g.intersection(self.box)
            if self.bld_in is not None and not g.is_empty:      # roads stop at the facade: never through a house
                a0 = g.area; g = g.difference(self.bld_in); self.stats['surf_cut_bldg_m2'] += a0 - g.area
            dfun = self.stone_dir if pal in (P['SETT'], P['PAVERS']) else (self.asph_frame if pal in (P['ASPH'], P['ASPH_MAIN']) else None)
            add_poly(self.mesh, lod, g, pal, self.zg, lift=0.0, dirfun=dfun)
            if pri == 10 and not g.is_empty and g.boundary is not None:   # crisp, slightly darker asphalt edge (kerb shadow / edge seam)
                edge = g.boundary.difference(self.box.exterior.buffer(0.05))
                for ls in (edge.geoms if hasattr(edge, 'geoms') else [edge]):
                    if ls.geom_type != 'LineString' or ls.length < 1.0: continue
                    q = resample(np.asarray(ls.coords)[:, :2], 3.0)
                    strip(self.mesh, 1, q, self.zg(q[:, 0], q[:, 1]), 0.09, P['EDGE'], widen=False)
                    # [roads r6, Alain c18/c26 "3D Randstein"] in built-up areas (< 20 m from a house) a granite kerbstone along the
                    # asphalt edge: 16 cm wide, 5 cm proud, with its face toward the carriageway
                    if self.bld_pad is not None and self.bld_pad.distance(ls.interpolate(0.5, normalized=True)) < 20.0 and len(q) >= 2:
                        nq = normals(q); mid = q[len(q) // 2] + nq[len(q) // 2] * 0.3
                        out = -1.0 if g.contains(Point(*mid)) else 1.0
                        kq = q + nq * out * 0.08
                        # [roads r9] 13 cm proud where a pavement / tagged sidewalk lies behind it (5 cm elsewhere)
                        kh = 0.05 if kzone is None else np.where(shapely.contains_xy(kzone, *(q + nq * out * 1.0).T) | shapely.contains_xy(kzone, *(q + nq * out * 1.8).T), 0.13, 0.05)
                        zk = self.zg(kq[:, 0], kq[:, 1]) + kh
                        strip(self.mesh, 1, kq, zk, 0.08, P['KERB'], widen=False)
                        wall(self.mesh, 2, q, zk - kh - 0.02, zk, P['KERB'])
                        self.stats['kerb_m'] += ls.length
            self.stats['area_' + str(pal)] += g.area
            if pal in (P['ASPH'], P['ASPH_MAIN']) and not g.is_empty: self.drive_src.append(g)   # what is really asphalted, junction areas included
        self.taken = taken
        self.carriage = self.taken.buffer(-0.3) if taken is not None else None
        if self.carriage is not None: shapely.prepare(self.carriage)
        # sidewalks: raised 12 cm with kerb faces toward the carriageway
        if side_walks:
            sw = unary_union(side_walks)
            if taken is not None: sw = sw.difference(taken.buffer(0.01))
            sw = sw.intersection(self.box)
            if self.bld_in is not None: sw = sw.difference(self.bld_in)
            sw = shapely.simplify(sw, 0.05)
            add_poly(self.mesh, 1, sw, P['SIDEWALK'], self.zg, lift=0.12)
            self.stats['sidewalk_m2'] = sw.area
            # kerb faces: sidewalk boundary segments touching the road area
            if road_all is not None:
                near = road_all.buffer(0.15)
                for g in (sw.geoms if hasattr(sw, 'geoms') else [sw]):
                    if g.geom_type != 'Polygon': continue
                    for ring in [g.exterior, *g.interiors]:
                        b = ring.intersection(near)
                        for ls in (b.geoms if hasattr(b, 'geoms') else [b]):
                            if ls.geom_type != 'LineString' or ls.length < 0.3: continue
                            q = resample(np.asarray(ls.coords)[:, :2], 3.0)
                            z = self.zg(q[:, 0], q[:, 1])
                            wall(self.mesh, 2, q, z - 0.02, z + 0.12, P['KERB'])
        self.build_bus_stations(taken, road_all)

    # ------------------------------------------------ [roads r6] bus stations: >= 3 lettered platforms of one stop name
    def bus_groups(self):
        """[roads r6] platforms named '<base> A', '<base> B' ... (or local_ref) of the same base name, single-linkage within
        80 m; a group of >= 3 distinct bays is a bus station. -> list of [(nid, x, y, ref)]"""
        if hasattr(self, '_bus_groups'): return self._bus_groups
        by = defaultdict(list)
        for nid, (t, x, y) in self.nodes.items():
            if not (t.get('highway') == 'bus_stop' or (t.get('public_transport') == 'platform' and t.get('bus') == 'yes')): continue
            if t.get('public_transport') == 'stop_position' and t.get('highway') != 'bus_stop': continue
            nm = re.sub(r'[^a-z0-9]+', ' ', t.get('name', '').lower()).strip()
            if not nm: continue
            m = re.match(r'^(.*\S)\s+([a-z]|\d{1,2})$', nm)
            base, ref = (m.group(1), m.group(2)) if m else (nm, '')
            if t.get('local_ref'): ref = t['local_ref'].lower()
            if ref: by[base].append((nid, float(x), float(y), ref))
        groups = []
        for base, L in by.items():
            rem = L[:]
            while rem:
                g = [rem.pop()]; grow = True
                while grow:
                    grow = False
                    for q in rem[:]:
                        if any(math.hypot(q[1] - r[1], q[2] - r[2]) < 80 for r in g): g.append(q); rem.remove(q); grow = True
                if len({r[3] for r in g}) >= 3: groups.append(sorted(g, key=lambda r: r[3]))
        self._bus_groups = groups
        self._bus_grouped = {r[0] for g in groups for r in g}
        return groups

    def build_bus_stations(self, taken, road_all):
        """[roads r6, Alain: real bus terminals are paved] per bus station: the faces enclosed by the service / minor road
        centrelines that hold >= 2 of its bays (the island inside a bus loop) + a 6 x 16 m apron behind every bay; drawn as
        a raised (16 cm) paved platform with kerb faces toward the carriageway. Shelters: furniture step (bus_shelters)."""
        from shapely.ops import polygonize
        self.bus_areas = []
        for g in self.bus_groups():
            xs = [r[1] for r in g]; ys = [r[2] for r in g]
            if max(xs) < -20 or min(xs) > T + 20 or max(ys) < -20 or min(ys) > T + 20: continue
            bb = box(min(xs) - 60, min(ys) - 60, max(xs) + 60, max(ys) + 60)
            lines = [LineString(self.ways[w][2]) for w, c in self.cls.items() if 3 <= c['ty'] <= 5 and not c['fl'] & 3 and len(self.ways[w][2]) > 1]
            lines = [l for l in lines if l.intersects(bb)]
            parts = []
            if lines:
                faces = list(polygonize(unary_union(lines)))
                for f in faces:
                    if f.area > 6000 or f.area < 50: continue
                    fb = f.buffer(2.0)
                    if sum(fb.contains(Point(r[1], r[2])) for r in g) >= 2: parts.append(f); self.stats['bus_island_m2'] += f.area
            for nid, x, y, ref in g:
                if self.nearest_road(x, y, R=15.0) is None: continue
                rx, ry, yaw, hw = self.road_edge(x, y)
                f_ = np.array([math.cos(yaw), math.sin(yaw)]); t_ = np.array([-f_[1], f_[0]])
                c0 = np.array([rx, ry]) + f_ * 0.9          # road edge
                c1 = c0 - f_ * 6.0                         # 6 m behind it
                parts.append(Polygon([c0 - t_ * 8, c0 + t_ * 8, c1 + t_ * 8, c1 - t_ * 8]))
            if not parts: continue
            A = unary_union(parts)
            if taken is not None: A = A.difference(taken.buffer(0.01))
            if getattr(self, 'rail_pad', None) is not None and not isinstance(self.rail_pad, int): A = A.difference(self.rail_pad)
            A = A.intersection(self.box)
            if self.bld_in is not None: A = A.difference(self.bld_in)
            A = shapely.simplify(A, 0.05)
            if A.is_empty or A.area < 20: continue
            add_poly(self.mesh, 1, A, P['PAVING'], self.zg, lift=0.16)
            self.bus_areas.append(A); self.stats['bus_station_m2'] += A.area; self.stats['bus_stations'] += 1
            if road_all is not None:
                near = road_all.buffer(0.15)
                for gg in _polys(A):
                    for ring in [gg.exterior, *gg.interiors]:
                        b = ring.intersection(near)
                        for ls in (b.geoms if hasattr(b, 'geoms') else [b]):
                            if ls.geom_type != 'LineString' or ls.length < 0.3: continue
                            q = resample(np.asarray(ls.coords)[:, :2], 3.0)
                            z = self.zg(q[:, 0], q[:, 1])
                            wall(self.mesh, 2, q, z - 0.02, z + 0.16, P['KERB'])

    def bus_shelters(self):
        """[roads r6] one shelter per 2 bays of a bus station when OSM maps fewer (shelter=yes on a bay counts; amenity=shelter
        nodes within 30 m count): added behind every other bay that has none, in letter order."""
        for g in self.bus_groups():
            nids = {r[0] for r in g}
            mine = [st for st in self.stops if st.get('nid') in nids]
            if not mine: continue
            cx = np.mean([st['x'] for st in mine]); cy = np.mean([st['y'] for st in mine])
            have = sum(1 for st in mine if st['shelter'])
            have += sum(1 for t, x, y in self.nodes.values() if t.get('amenity') == 'shelter' and math.hypot(x - cx, y - cy) < 30)
            need = (len(mine) + 1) // 2 - have
            for k, st in enumerate(sorted(mine, key=lambda s: s.get('lref') or s['name'])):
                if need <= 0: break
                if st['shelter'] or k % 2: continue
                yaw = st['yaw'] - math.pi / 2
                n0 = len(self.furn)
                self.add_f(K['SHELTER'], st['x'] - math.cos(yaw) * 1.6, st['y'] - math.sin(yaw) * 1.6, yaw)
                if len(self.furn) > n0: need -= 1; st['shelter'] = True; self.stats['bus_shelter_added'] += 1

    def is_surface(self, wid):
        c = self.cls.get(wid)
        if c is None or c['fl'] & 3: return False
        ty = c['ty']
        return ty <= 5 or (ty == 8 and c['hw'] == 'pedestrian') or (ty == 6 and c['s'] == 'A')

    def surface_shape(self, wid, ln, c):
        """[roads r4, Alain RED] road area of a surface way. Where it ends in a narrower strip way only (a service road
        that carries on as a footway / path / track), no round end cap: the asphalt tapers to the next way's width over
        3-8 m along it (smoothstep), like a real road narrowing into a path."""
        hw = c['w'] / 2
        ids = self.ways[wid][1].tolist(); p = self.ways[wid][2]
        if ids[0] == ids[-1]: return ln.buffer(hw, quad_segs=4, cap_style='round', join_style='round')
        parts = [ln.buffer(hw, quad_segs=4, cap_style='flat', join_style='round')]
        for k, nid in ((0, ids[0]), (-1, ids[-1])):
            E = p[k]; taper = None
            others = [(w2, i) for w2, i in self.node_ways.get(nid, []) if w2 != wid]
            # [roads r9] a square end at bridge mouths was tried: the gravel then read as a raised slab at the deck; the round cap
            # under the deck is hidden by it, so caps stay
            if others and not any(self.is_surface(w2) for w2, _ in others):
                cand = []
                for w2, i in others:
                    q2 = self.ways[w2][2]
                    if i == 0: q2 = q2
                    elif i == len(q2) - 1: q2 = q2[::-1]
                    else: continue
                    if self.cls[w2]['ty'] >= 11 or len(q2) < 2: continue
                    cand.append((self.cls[w2]['w'], q2))
                if cand:
                    w2, q2 = max(cand, key=lambda t: t[0]); h2 = max(w2 / 2, 0.5)
                    L2 = polyline_len(q2)
                    if h2 < hw - 0.2 and L2 > 1.0:
                        L = float(np.clip(2.0 * (hw - h2) + 2.0, 3.0, 8.0)); L = min(L, L2)
                        qq = resample(substring(q2, 0, L), 0.5)
                        if len(qq) >= 2:
                            t = np.clip(cumlen(qq) / L, 0, 1); hh = hw + (h2 - hw) * t * t * (3 - 2 * t)
                            nn = normals(qq)
                            ring = np.vstack([qq + nn * hh[:, None], (qq - nn * hh[:, None])[::-1]])
                            tp = Polygon(ring).buffer(0)
                            if tp.is_valid and not tp.is_empty: taper = tp; self.stats['tapers'] += 1
            parts.append(taper if taper is not None else Point(*E).buffer(hw, quad_segs=4))
        return unary_union(parts)

    def asph_frame(self, pts):
        """street frame for asphalt vertices: unit direction of the nearest centreline and the signed offset from it
        (m, + = left), so the shader can paint wheel tracks, the oil stripe and edge dirt per lane."""
        segs, dirs, orig, mn, hws = [], [], [], [], []
        for ln, (main, hw) in zip(self.asph_src, self.asph_cls):
            c = np.asarray(ln.coords)
            for i in range(len(c) - 1):
                d = c[i + 1] - c[i]; L = math.hypot(*d)
                if L > 0.05: segs.append(LineString(c[i:i + 2])); dirs.append(d / L); orig.append(c[i]); mn.append(int(np.clip(round((hw - 3.0) / 0.5), 0, 7)) if main else -1); hws.append(hw)
        out = np.zeros((len(pts), 3)); out[:, 0] = 1
        if not segs: return out
        dirs = np.array(dirs); orig = np.array(orig); mn = np.array(mn); hws = np.array(hws)
        P_ = shapely.points(pts); j = np.zeros(len(pts), int); best = np.full(len(pts), np.inf)
        # [roads r9] the street a vertex belongs to = the one whose EDGE is nearest (inside it: most negative), not the nearest
        # centreline: a side street or a parallel lane must not claim the main road's edge vertices (mixed triangles
        # interpolated u across 300 / 400 and wiped the main-road detail)
        for sel in (mn >= 0, mn < 0):
            if not sel.any(): continue
            ids_ = np.nonzero(sel)[0]; tr = shapely.STRtree([segs[k] for k in ids_])
            ii_, jj_ = tr.query_nearest(P_, return_distance=False, all_matches=False)
            dd_ = shapely.distance(P_[ii_], np.array([segs[k] for k in ids_[jj_]], dtype=object)) - hws[ids_[jj_]] - (0.25 if sel is not None and mn[ids_[0]] >= 0 else 0.0)
            upd = dd_ < best[ii_]; best[ii_[upd]] = dd_[upd]; j[ii_[upd]] = ids_[jj_[upd]]
        ii = np.arange(len(pts))
        d = dirs[j]; rel = pts[ii] - orig[j]
        off = d[:, 0] * rel[:, 1] - d[:, 1] * rel[:, 0]
        # [roads r9] u = 300 + offset on side streets; main roads (primary .. tertiary) u = 380 + 32 j + offset (|offset| <= 15),
        # half width = 3 + 0.5 j: the shader draws gullies at the edge, manholes, patch repairs and crack seals only there
        out[ii, 0:2] = d; out[ii, 2] = np.where(mn[j] >= 0, 80.0 + 32.0 * np.maximum(mn[j], 0) + np.clip(off, -15, 15), np.clip(off, -30, 30))
        return out

    def stone_dir(self, pts):
        """unit direction of the nearest paved-with-stones street centreline at each point (for the sett/paver pattern)."""
        segs, dirs = [], []
        for ln in self.stone_src:
            c = np.asarray(ln.coords)
            for i in range(len(c) - 1):
                d = c[i + 1] - c[i]; L = math.hypot(*d)
                if L > 0.05: segs.append(LineString(c[i:i + 2])); dirs.append(d / L)
        out = np.zeros((len(pts), 2)); out[:, 0] = 1
        if not segs: return out
        tree = shapely.STRtree(segs); dirs = np.array(dirs)
        _, j = tree.query_nearest(shapely.points(pts), return_distance=False, all_matches=False)
        out[_, :] = dirs[j]
        return out

    # ------------------------------------------------ strips: tracks, paths, footways, cycleways, steps, rails (ground)
    def build_strips(self):
        for wid, c in self.cls.items():
            ty = c['ty']
            if c['fl'] & 3: continue
            if ty <= 5 or (ty == 8 and c['hw'] == 'pedestrian') or (ty == 6 and c['s'] == 'A'): continue
            p = self.ways[wid][2]
            for q0 in self.clip_line(p):
                pieces = [q0]
                if ty < 11 and self.bld_in is not None and LineString(q0).intersects(self.bld_in):   # paths stop at the facade
                    d = LineString(q0).difference(self.bld_in)
                    pieces = [np.asarray(g.coords)[:, :2] for g in (d.geoms if hasattr(d, 'geoms') else [d]) if g.geom_type == 'LineString' and g.length > 0.5]
                    self.stats['path_cut_bldg_m'] += LineString(q0).length - sum(polyline_len(x) for x in pieces)
                if ty < 11 and not R8 and self.carriage is not None:
                    # [roads r9, Alain "one joined surface, no overlaps"] tracks, paths, footways and steps stop at the asphalt
                    # edge (0.3 m inside it, under the kerb seam) instead of running on over / under the carriageway
                    cut = []
                    for x in pieces:
                        d = LineString(x).difference(self.carriage)
                        cut += [np.asarray(g.coords)[:, :2] for g in (d.geoms if hasattr(d, 'geoms') else [d]) if g.geom_type == 'LineString' and g.length > 0.4]
                    self.stats['strip_clip_m'] += sum(polyline_len(x) for x in pieces) - sum(polyline_len(x) for x in cut)
                    pieces = cut
                for q in pieces:
                    q = resample(q, 2.0 if self.under else 3.0)
                    z = self.zg(q[:, 0], q[:, 1])
                    z, _ = self.over_z(wid, q, z)
                    self.linear(wid, c, q, z)
        self.foot_fillets()
        self.build_underdecks()

    def foot_fillets(self, r=1.0):
        """[roads r9, Alain "street types must connect smoothly", Robidog stairs] the paved foot ways (footway / cycleway /
        steps ribbons) and the road surfaces are closed together with radius r: the corner where a footway meets the
        carriageway gets a fillet, and a grass sliver narrower than 2 r between a footway and a parallel road is paved (the
        footway then reads as the road's pavement). Pieces are drawn in the adjacent footway's own palette, at ground level."""
        if R8 or not self.foot_src or self.taken is None: return
        polys, pals = [], []
        for pal, q, hw in self.foot_src:
            try: polys.append(LineString(q).buffer(hw, cap_style='flat', join_style='round', quad_segs=2)); pals.append(pal)
            except Exception: pass
        if not polys: return
        foot = unary_union(polys); road = self.taken
        both = unary_union([foot, road])
        fill = both.buffer(r, quad_segs=3).buffer(-r, quad_segs=3).difference(both.buffer(0.005))
        if self.bld_in is not None: fill = fill.difference(self.bld_in.buffer(0.3))
        tree = shapely.STRtree(polys); area = 0.0
        for g in _polys(fill.intersection(self.box)):
            if g.area < 0.05 or g.area > 60 or g.distance(foot) > 0.05: continue
            bq = np.asarray(g.exterior.coords)[:, :2]; zb_ = self.zg(bq[:, 0], bq[:, 1])
            if float(zb_.max() - zb_.min()) > 0.25 + 0.12 * math.sqrt(g.area): self.stats['sliver_skip_steep'] += 1; continue   # a bank, not a sliver
            j = tree.query_nearest(g.centroid)
            pal = pals[int(j[0])] if len(j) else P['FOOTWAY']
            up = self.pave_zone is not None and g.distance(self.pave_zone) < 0.3 and g.boundary.intersection(road.buffer(0.05)).length > 3.0
            add_poly(self.mesh, 2, g, P['SIDEWALK'] if up else pal, self.zg, lift=0.12 if up else 0.0); area += g.area
        self.stats['sliver_fill_m2'] = round(area, 1)

    # ------------------------------------------------ aeroways (data/aero/aeroways.json from roads_aero.py): paved only;
    # grass strips stay ground (the ground reads data/aero/mask). Markings only on paved runways with a designation (ref):
    # side stripes, 30/20 m centreline dashes, threshold "piano keys" (ICAO Annex 14 proportions); taxiway yellow centreline.
    def build_aero(self):
        global AERO
        if AERO is None:
            fn = os.path.normpath(os.path.join(HERE, '..', 'data', 'aero', 'aeroways.json'))
            AERO = json.load(open(fn))['features'] if os.path.exists(fn) else []
        bx = (self.E0 - 50, self.N0 - 50, self.E0 + T + 50, self.N0 + T + 50)
        for f in AERO:
            if not f['paved'] or f['type'] not in ('runway', 'taxiway', 'apron', 'helipad'): continue
            g = np.array(f['geom'], np.float64)
            if g[:, 0].max() < bx[0] or g[:, 0].min() > bx[2] or g[:, 1].max() < bx[1] or g[:, 1].min() > bx[3]: continue
            g = g - [self.E0, self.N0]
            if f['type'] == 'helipad' and self.bld_in is not None and self.bld_in.contains(Point(*g.mean(0))): continue   # roof pads
            pal = P['CONCRETE'] if 'concrete' in f['surface'] else P['ASPH_MAIN'] if f['type'] == 'runway' else P['ASPH']
            if f['closed']: shp = Polygon(g).buffer(0)
            elif len(g) == 1: shp = Point(g[0]).buffer(max(f['width'], 10) / 2, quad_segs=6)
            else: shp = LineString(g).buffer(f['width'] / 2, cap_style=2, join_style=2)
            shp = shp.intersection(self.box)
            if shp.is_empty: continue
            add_poly(self.mesh, 0, shp, pal, self.zg, lift=0.0)
            self.stats['aero_m2'] += shp.area
            if f['type'] == 'helipad': self.helipad_h(shp); continue
            if f['closed'] or len(g) < 2: continue
            if f['type'] == 'taxiway':
                for q in self.clip_line(resample(g, 4.0)):
                    strip(self.mesh, 1, q, self.zg(q[:, 0], q[:, 1]), 0.075, P['YELLOW'], widen=False)
                continue
            if not f['ref']: continue
            w = f['width']; L = polyline_len(g); n = normals(resample(g, 4.0))
            q = resample(g, 4.0)
            for side in (1, -1):                       # side stripes
                o = q + n * side * (w / 2 - 0.9)
                for oo in self.clip_line(o): strip(self.mesh, 1, oo, self.zg(oo[:, 0], oo[:, 1]), 0.45, P['WHITE'], widen=False)
            sl = 6.0 + 30.0 + 12.0                     # centreline dashes beyond the thresholds
            t = sl
            while t + 30 < L - sl:
                dq = substring(g, t, t + 30)
                for oo in (self.clip_line(resample(dq, 4.0)) if dq is not None else []): strip(self.mesh, 1, oo, self.zg(oo[:, 0], oo[:, 1]), 0.45, P['WHITE'], widen=False)
                t += 50
            nb = max(2, int(w // 7.5)) * 2 if w >= 18 else 4   # threshold piano keys (8 for 30 m)
            for end in (0, 1):
                gg = g if end == 0 else g[::-1]
                bars = substring(gg, 6.0, 36.0)
                if bars is None: continue
                bars = resample(bars, 4.0); nn = normals(bars)
                for k in range(nb):
                    off = (k - (nb - 1) / 2) * (w - 6) / max(nb - 1, 1)
                    o = bars + nn * off
                    for oo in self.clip_line(o): strip(self.mesh, 1, oo, self.zg(oo[:, 0], oo[:, 1]), 0.9, P['WHITE'], widen=False)
                self.designator(gg, f['ref'], end)
            self.stats['runway_marked'] += 1

    # runway designator: two 9 m digits 12 m beyond the threshold bars, read by the pilot landing over that end (segment font)
    SEG = {'0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg'}
    def designator(self, gg, ref, end):
        import re
        toks = [t for t in re.split(r'[/\-]', ref or '') if re.match(r'^\d{1,2}[LRC]?$', t.strip())]
        if len(toks) != 2: return
        d = gg[min(len(gg) - 1, 3)] - gg[0]; d = d / max(np.linalg.norm(d), 1e-6)
        hdg = (math.degrees(math.atan2(d[0], d[1])) + 360) % 360          # grid heading of the landing direction
        num = lambda t: int(re.match(r'\d+', t.strip()).group()) * 10
        t = min(toks, key=lambda t: min(abs(num(t) - hdg), 360 - abs(num(t) - hdg)))
        digits = re.match(r'\d+', t.strip()).group().zfill(2)
        base = substring(gg, 48.0, 48.1)
        if base is None: return
        o = base[0]; right = np.array([d[1], -d[0]])
        W, H, sw = 3.0, 9.0, 0.45
        seg = {'a': ((0, H), (W, H)), 'b': ((W, H), (W, H / 2)), 'c': ((W, H / 2), (W, 0)), 'd': ((0, 0), (W, 0)),
               'e': ((0, 0), (0, H / 2)), 'f': ((0, H / 2), (0, H)), 'g': ((0, H / 2), (W, H / 2))}
        for k, ch in enumerate(digits):
            x0 = -3.75 + k * 4.5
            for sname in self.SEG.get(ch, ''):
                (x1, y1), (x2, y2) = seg[sname]
                pts = np.array([o + right * (x0 + x1) + d * y1, o + right * (x0 + x2) + d * y2])
                for oo in self.clip_line(pts): strip(self.mesh, 1, oo, self.zg(oo[:, 0], oo[:, 1]), sw, P['WHITE'], widen=False)
        self.stats['designators'] += 1

    def helipad_h(self, shp):
        """white H (3 x 1.8 m, 0.4 m strokes) on a paved helipad, aligned with the pad's long axis (north if round)."""
        c = shp.centroid; mr = shp.minimum_rotated_rectangle
        xy = np.asarray(mr.exterior.coords)[:4] if mr.geom_type == 'Polygon' else None
        ax = np.array([0.0, 1.0])
        if xy is not None:
            e1, e2 = xy[1] - xy[0], xy[2] - xy[1]
            e = e1 if np.linalg.norm(e1) >= np.linalg.norm(e2) else e2
            if abs(np.linalg.norm(e1) - np.linalg.norm(e2)) > 1.0: ax = e / max(np.linalg.norm(e), 1e-6)
        rt = np.array([ax[1], -ax[0]]); o = np.array([c.x, c.y])
        for a, b in (((-0.9, -1.5), (-0.9, 1.5)), ((0.9, -1.5), (0.9, 1.5)), ((-0.9, 0), (0.9, 0))):
            pts = np.array([o + rt * a[0] + ax * a[1], o + rt * b[0] + ax * b[1]])
            for oo in self.clip_line(pts): strip(self.mesh, 2, oo, self.zg(oo[:, 0], oo[:, 1]), 0.2, P['WHITE'], widen=False)
        self.stats['helipad_h'] += 1

    # ------------------------------------------------ underpasses: short tunnels / covered ways (a road under a rail bridge)
    def mark_underpasses(self):
        """OSM maps the road under a rail or road bridge as a short tunnel=yes / covered=yes way (layer -1); the rail above is
        often not tagged bridge. swissALTI3D is bare earth, so the DTM already has the cut the road runs through: draw such
        ways (<= 80 m, not building passages) as ordinary ground roads, and lift every higher way that crosses them onto a
        deck (over_z) with side walls and abutments (build_underdecks). Long tunnels stay hidden (portals end the road)."""
        self.under = {}; self.underplans = []; self.zones = []; self.lids = []; self.decks = []; self.bridges = []
        for w, c in self.cls.items():
            if not c['fl'] & 2 or c['ty'] > 10 or c.get('bp'): continue
            d = self.deck.get((2, 'way', w)); L = d[1][-1] if d else polyline_len(self.ways[w][2])
            if L > 80: continue
            # evidence in the bare-earth DTM: the way runs in a cut, >= 1.5 m below the mean ground 10 m either side
            # (a pedestrian subway deep under the tracks has no cut and stays hidden)
            ln = LineString(self.ways[w][2]); m = ln.interpolate(0.5, normalized=True)
            a1, a2 = ln.interpolate(max(ln.project(m) - 1, 0)), ln.interpolate(min(ln.project(m) + 1, ln.length))
            dv = np.array([a2.x - a1.x, a2.y - a1.y]); dv /= max(np.linalg.norm(dv), 1e-6); nv = np.array([-dv[1], dv[0]]) * (c['w'] / 2 + 10)
            zz = self.zg(np.array([m.x, m.x + nv[0], m.x - nv[0]]), np.array([m.y, m.y + nv[1], m.y - nv[1]]), clamp=False)
            if not ((zz[1] + zz[2]) / 2 - zz[0] > 1.5): self.stats['tunnel_kept_hidden'] += 1; continue
            c['gfl'] = c['fl']; c['fl'] &= ~2; c['under'] = True
            self.under[w] = LineString(self.ways[w][2])
        self.stats['underpass'] = len(self.under)
        self.underplans = [U for U in (self.plan_underpass(w) for w in self.under) if U is not None]

    # ---- underpass structures: one planar deck per underpass (rail level), straight retaining walls along the cut with a
    # cap, and a backfill slab from the wall top back to where the bare-earth DTM reaches it (hides the DTM's cut slope)
    def ext_line(self, w, reach=45.0):
        """the underpass way's centreline continued along the straightest connected road at both ends (cut approaches)."""
        ids, p = self.ways[w][1].tolist(), self.ways[w][2]
        def cont(nid, d_in):
            best = None
            for w2, i in self.node_ways.get(nid, []):
                if w2 == w or self.cls[w2]['ty'] > 10: continue
                q = self.ways[w2][2]
                if i == 0: q2 = q
                elif i == len(q) - 1: q2 = q[::-1]
                else: continue
                if len(q2) < 2: continue
                d = q2[1] - q2[0]; d = d / max(np.linalg.norm(d), 1e-6)
                c = float(d @ d_in)
                if c > 0.64 and (best is None or c > best[0]): best = (c, q2)
            if best is None: return None
            q2 = best[1]; return substring(q2, 0, min(reach, polyline_len(q2)))
        d0 = p[0] - p[1]; d0 /= max(np.linalg.norm(d0), 1e-6); d1 = p[-1] - p[-2]; d1 /= max(np.linalg.norm(d1), 1e-6)
        a = cont(ids[0], d0); b = cont(ids[-1], d1)
        q = p
        if a is not None and len(a) > 1: q = np.vstack([a[::-1][:-1], q])
        if b is not None and len(b) > 1: q = np.vstack([q, b[1:]])
        return q

    def plan_underpass(self, w):
        """deck plane, footprint and walls for underpass way w; None if nothing crosses it."""
        cu = self.cls[w]; ul = self.under[w]; hw = cu['w'] / 2
        q = resample(self.ext_line(w), 1.0); line = LineString(q)
        cross = []; mine = set(self.ways[w][1].tolist())
        for x, cx in self.cls.items():
            if x == w or cx.get('under') or cx['fl'] & 2: continue
            if mine & set(self.ways[x][1].tolist()): continue          # connected to the underpass road: not above it
            if not (cx['ty'] >= 11 or cx['layer'] > cu['layer']): continue
            lx = LineString(self.ways[x][2])
            if not lx.intersects(ul): continue
            it = lx.intersection(ul)
            for pt in ([it] if it.geom_type == 'Point' else [g for g in getattr(it, 'geoms', []) if g.geom_type == 'Point']):
                sx = lx.project(pt); a1, a2 = lx.interpolate(max(sx - 1, 0)), lx.interpolate(min(sx + 1, lx.length))
                da = np.array([a2.x - a1.x, a2.y - a1.y]); da /= max(np.linalg.norm(da), 1e-6)
                # rail / road level on both sides, outside the cut: median bare-earth height 9-22 m along the way
                zs = []
                for sg in (-1, 1):
                    dd = np.arange(14.0, 34.1, 1.0) * sg      # [roads r4] was 9-22 m: inside the road's cut slopes (deck ~1 m below the track)
                    # [roads r4] along the straight continuation (a way split at the deck has no 'other side'; clamping to its
                    # end sampled the cut floor)
                    zs.append((float(np.median(self.zg(pt.x + da[0] * dd, pt.y + da[1] * dd))), 24.0 * sg))
                g_ = (zs[1][0] - zs[0][0]) / 48.0
                zc = (zs[0][0] + zs[1][0]) / 2
                g_ = max(-0.04, min(0.04, g_))
                cross.append(dict(w=x, pt=np.array([pt.x, pt.y]), da=da, zc=zc, g=g_, hw=cx['w'] / 2, rail=cx['ty'] >= 11, bridge=bool(cx['fl'] & 1),
                                  elec=cx['elec'], std=(num(cx['gauge']) or 1435) >= 1400))
        if not cross: return None
        da = cross[0]['da']
        for c in cross[1:]:
            if c['da'] @ da < 0: c['da'] = -c['da']; c['g'] = -c['g']
        C = np.mean([c['pt'] for c in cross], 0); zc = float(np.mean([c['zc'] for c in cross])); g_ = float(np.mean([c['g'] for c in cross]))
        # road frame at the deck
        tc = line.project(Point(*C)); a1, a2 = line.interpolate(max(tc - 2, 0)), line.interpolate(min(tc + 2, line.length))
        dr = np.array([a2.x - a1.x, a2.y - a1.y]); dr /= max(np.linalg.norm(dr), 1e-6); nr = np.array([-dr[1], dr[0]])
        sn = max(abs(float(da @ nr)), 0.4)
        if da @ nr < 0: da = -da; g_ = -g_
        ow = hw + 0.9                                      # abutment face: 0.9 m shoulder / sidewalk beside the carriageway
        # corridor along the road covered by the deck (every crossing way +- its half width + 0.6 m)
        ts = []
        for c in cross:
            t = float((c['pt'] - C) @ dr); e = (c['hw'] + 0.6) / sn
            ts += [t - e, t + e]
        t0, t1 = min(ts), max(ts)
        # the covered way itself is the opening OSM knows (several tracks and platforms): the deck spans all of it
        tw = [float((pt - C) @ dr) for pt in self.ways[w][2][[0, -1]]]
        if max(tw) - min(tw) <= 40: t0, t1 = min(t0, min(tw)), max(t1, max(tw))
        ob = ow + 1.1                                      # the deck bears on the 1.1 m abutment
        corners = []
        for t, o in ((t0, -ob), (t1, -ob), (t1, ob), (t0, ob)):
            P0 = C + dr * t; lam = o / float(da @ nr); corners.append(P0 + da * lam)
        foot = Polygon(corners)
        # clearance (BRIDGES.md A): soffit >= 4.2 m over motor roads, 3.0 over tracks, 2.5 over foot / cycle ways; if the
        # data say less, the rail plane goes up (and eases out at 3 %), the road is never dug down
        DD = 1.3 if any(c['std'] for c in cross if c['rail']) else 1.15
        need = 4.2 if cu['ty'] <= 5 else (3.0 if cu['ty'] == 6 else 2.5)
        tt = np.linspace(t0, t1, 9); rp = C + dr[None, :] * tt[:, None]
        zr = float(self.zg(rp[:, 0], rp[:, 1]).max())
        short = need - (zc - DD - zr)
        if short > 0: zc += short; self.stats['underpass_raised_m'] += round(short, 2)
        U = {}
        plane = lambda x, y: U['zc'] + g_ * ((np.asarray(x) - C[0]) * da[0] + (np.asarray(y) - C[1]) * da[1])
        ways = set()
        for x, cx in self.cls.items():
            if x == w or cx.get('under') or cx['fl'] & 2: continue
            lx = LineString(self.ways[x][2])
            if cx['ty'] >= 11 and lx.distance(foot) < 12: ways.add(x)
            elif any(c['w'] == x for c in cross): ways.add(x)
        U.update(w=w, q=q, line=line, hw=hw, ow=ow, ob=ob, C=C, dr=dr, nr=nr, da=da, t0=t0, t1=t1, tc=tc, foot=foot, corners=corners,
                 plane=plane, zc=zc, ways=ways, sn=sn, DD=DD, zr=zr, elec=any(c['elec'] for c in cross if c['rail']), rail=any(c['rail'] for c in cross))
        return U

    def over_z(self, wid, q, z):
        """heights of way wid along q (n,2) carried over every underpass deck: the deck plane, easing back onto the ground
        at 3 % away from the deck (rails stay level across the cut, then follow their embankment)."""
        mask = np.zeros(len(q), bool)
        if not self.underplans or len(q) < 2: return z, mask
        z = np.asarray(z, np.float64).copy()
        for U in self.underplans:
            if wid not in U['ways']: continue
            dout = np.array([U['foot'].distance(Point(x, y)) for x, y in q])
            m = dout < 25
            if not m.any(): continue
            zp = U['plane'](q[:, 0], q[:, 1]) - 0.03 * dout
            up = m & (zp > z)
            z = np.where(up, zp, z); mask |= up
            if up.sum() >= 2: self.zones.append(LineString(q[up]).buffer(self.cls[wid]['w'] / 2 + 0.6, quad_segs=2))
            # [roads r4] near the deck the DTM under the track holds the road's cut: a draped rail vertex there got drawn fill +
            # a 1-3 m lift (spikes). Within 14 m of the deck the track is rigid outright.
            nr_ = dout < 14
            if nr_.sum() >= 2:
                if not hasattr(self, 'zones_hard'): self.zones_hard = []
                self.zones_hard.append(LineString(q[nr_]).buffer(self.cls[wid]['w'] / 2 + 0.6, quad_segs=2))
        return z, mask

    def build_underdecks(self):
        """BRIDGES.md A (rail over road): the terrain stays; a concrete slab deck with edge beams and railings on two
        abutments beside the road, in-line wing walls, catenary portals on electrified lines. Terrain hole: only the
        opening under the deck (+ 2 m), where the drawn mesh fills it."""
        for U in self.underplans:
            self.rail_frame(U)
            self.stats['underdeck'] += 1

    def P_(self, U, t, o):
        """point at road parameter t (along dr from C) and perpendicular offset o from the road centreline."""
        return U['C'] + U['dr'] * t + U['nr'] * o

    def rail_frame(self, U):
        M = self.mesh; C, dr, nr, da = U['C'], U['dr'], U['nr'], U['da']
        ow, ob, DD, pl = U['ow'], U['ob'], U['DD'], U['plane']
        t0, t1 = U['t0'], U['t1']; k = float(da @ dr) / float(da @ nr)       # skew: the deck edge moves k m along the road per m across
        sn = U['sn']; zp = lambda P: float(pl(P[0], P[1])); zg1 = lambda P: float(self.zg(np.array([P[0]]), np.array([P[1]]))[0])
        BT = 0.30; EB = 0.45                                                   # edge beam: top above the ballast, width
        def edge(t, o): return self.P_(U, t + k * o, o)
        kit = Kit('A')
        # ---- retaining walls (Alain: flush with the terrain, a brace so the earth does not fall onto the street): along
        # the road wherever the bare-earth ground beside it stands higher than the road in a steep step (that step IS the
        # wall in swissALTI3D). Wall face where the step reaches the ground behind, top = that ground (+ a 5 cm cap), height = ground
        # minus road at each point, ending where that reaches ~0. Under the deck the wall is the abutment (top = soffit).
        hw = U['hw']; q = U['q']; nq = normals(q); tq = (q - C) @ dr; nS = len(q)
        rz = self.zg(q[:, 0], q[:, 1])
        offs = np.arange(0.0, 5.01, 0.25)
        W, TOP, ON, WB = {}, {}, {}, {}
        roadbuf = unary_union([LineString(self.ways[x][2]).buffer(cx['w'] / 2 + 0.2, quad_segs=2) for x, cx in self.cls.items()
                               if cx['ty'] <= 10 and not cx['fl'] & 2 and x != U['w'] and len(self.ways[x][2]) > 1
                               and LineString(self.ways[x][2]).distance(Point(*C)) < 90] or [Point(-1e6, -1e6).buffer(1)])
        shapely.prepare(roadbuf)
        for side in (1, -1):
            # the DTM shows a retaining wall as a steep ramp (2 m cells): face at the middle of the ramp, top = the ground
            # at its upper edge; behind the wall the earth (berm, terrain material) sits at the top up to where the DTM
            # reaches it, so the terrain meets the cap flush
            prof = np.stack([self.zg(*(q + nq * side * (hw + 0.3 + o)).T) for o in offs], 1)
            k_top = np.argmax(prof >= prof.max(1)[:, None] - 0.15, axis=1)
            top = prof[np.arange(nS), k_top]
            k_mid = np.argmax(prof >= (rz + 0.5 * (top - rz))[:, None], axis=1)
            w = np.clip(hw + 0.3 + offs[k_mid], hw + 0.6, hw + 3.5)
            w = np.array([np.median(w[max(i - 2, 0):i + 3]) for i in range(nS)])
            top = np.array([top[max(i - 1, 0):i + 2].mean() for i in range(nS)])
            wb = np.maximum(hw + 0.3 + offs[k_top] + 0.3, w + 0.8)
            wb = np.array([wb[max(i - 2, 0):i + 3].max() for i in range(nS)])
            ta, tb = t0 + k * side * ow, t1 + k * side * ow
            under = (tq >= ta - 0.3) & (tq <= tb + 0.3)
            # [roads r5, Alain: "the road gets wider, then narrow again"] retaining walls run parallel to the carriageway at
            # the abutment line (hw + 0.9: a 0.9 m concrete footway strip with a kerb), never where the DTM step happens to be
            # (that put the faces 0.6-3.5 m out and the floor between them ballooned). The cut envelope behind the wall
            # follows from the wall top, so the DTM step position is not needed.
            w[:] = ow; wb = np.maximum(wb, w + 0.8)
            w[under] = ow; wb[under] = ow + 0.3
            # wing walls only: retaining walls next to the deck, 1.3 x the height at the deck edge (3-8 m) beyond it; past
            # their ends the terrain slopes down to the road on its own (grassed embankment)
            ia, ib = int(np.argmin(np.abs(tq - ta))), int(np.argmin(np.abs(tq - tb)))
            La = float(np.clip((top[ia] - rz[ia]) / 0.62 + 1.0, 3.0, 14.0)); Lb = float(np.clip((top[ib] - rz[ib]) / 0.62 + 1.0, 3.0, 14.0))   # [roads r4] was 1.3 x h, 3-8 m
            on = ((top - rz >= 0.3) & (tq >= ta - La) & (tq <= tb + Lb)) | under
            # never on another road (a junction or a bend the extended centreline does not follow)
            Wp = q + nq * side * (w + 0.225)[:, None]
            on &= ~shapely.contains_xy(roadbuf, Wp[:, 0], Wp[:, 1]) | under
            for _ in range(2): on = on | (np.roll(on, 1) & np.roll(on, -1))      # close 1-sample gaps
            keep = np.zeros(nS, bool)                                            # only the run that holds the abutment
            for r0, r1 in self.runs_bool(on):
                if under[r0:r1].any(): keep[r0:r1] = True
            on = keep
            # past the wall ends: a grassed cut slope from the road edge up to the terrain (the drawn mesh there still holds
            # the step / the old fill), while the ground stands >= 0.5 m above the road, at most 15 m on
            sl_ = np.zeros(nS, bool)
            if on.any():
                iw = np.nonzero(on)[0]; Wp2 = q + nq * side * (hw + 0.8)
                free = (top - rz >= 0.5) & ~shapely.contains_xy(roadbuf, Wp2[:, 0], Wp2[:, 1])
                for i0, step in ((iw[0] - 1, -1), (iw[-1] + 1, 1)):
                    i = i0
                    while 0 <= i < nS and free[i] and abs(tq[i] - tq[i0 - step]) <= 15.0: sl_[i] = True; i += step
            W[side], TOP[side], ON[side], WB[side], U['under_' + str(side)] = w, top, on, wb, under
            U['slope_' + str(side)] = sl_
        # ---- [roads r4 2026-12-17] authored ground = a Swiss cut-slope ENVELOPE. From every toe along the road (the road
        # edge, or a wall's top just behind its body) the ground may rise at most at S_CUT (~32 deg) with a rounded toe; the
        # result is soft-min'ed with the bare-earth DTM (rounded crest). It covers the whole DTM canyon along q, so no steep
        # DTM face is left standing beside the road; past a wall end the earth falls away as a cone (min over the toes).
        TW = 0.5; S_CUT = 0.62; LT = 1.5; KS = 1.2
        def cutprof(d):
            d = np.maximum(d, 0.0); return np.where(d < LT, S_CUT * d * d / (2 * LT), S_CUT * (d - LT / 2))
        def smin(a_, b_, k_):
            h_ = np.maximum(k_ - np.abs(a_ - b_), 0.0) / k_; return np.minimum(a_, b_) - h_ * h_ * k_ / 4
        FE, TOE = {}, {}
        def make_toes():
            for sd in (1, -1):
                wall = ON[sd]; fe = np.where(wall, W[sd], hw + 0.3)
                FE[sd] = fe
                TOE[sd] = (q + nq * sd * (fe + np.where(wall, TW, 0.0))[:, None], np.where(wall, np.maximum(TOP[sd], rz + 0.2), rz + 0.02))
        def H_at(pts):
            pts = np.asarray(pts, np.float64).reshape(-1, 2); n_ = len(pts)
            ii = np.empty(n_, int)
            for j0 in range(0, n_, 2048):
                ii[j0:j0 + 2048] = np.argmin(((pts[j0:j0 + 2048, None, :] - q[None, :, :]) ** 2).sum(-1), 1)
            o_ = ((pts - q[ii]) * nq[ii]).sum(-1); sdv = np.where(o_ >= 0, 1, -1); a_ = np.abs(o_)
            dtm = self.zg(pts[:, 0], pts[:, 1])
            E_ = np.full(n_, 1e9)
            for sd in (1, -1):
                Pt, zt = TOE[sd]
                for j0 in range(0, n_, 2048):
                    m_ = np.nonzero(sdv[j0:j0 + 2048] == sd)[0] + j0
                    if not len(m_): continue
                    dd = np.sqrt(((pts[m_][:, None, :] - Pt[None, :, :]) ** 2).sum(-1))
                    E_[m_] = (zt[None, :] + cutprof(dd)).min(1)
            Hc = smin(dtm, E_, KS)
            if RAILU is not None:
                # [roads r5, goal 1a "sky hole beside the deck"] the cut never digs under the track bed: beside the deck the rail
                # embankment stays at track level (ballast underside, easing out like the rails, 3 %) and falls away at the
                # cut slope from 1.2 m beyond the rail edge; the abutment / wing walls retain it
                dr_ = shapely.distance(RAILU, shapely.points(pts))
                df_ = shapely.distance(U['foot'], shapely.points(pts))
                Er = pl(pts[:, 0], pts[:, 1]) - 0.03 * df_ - 0.6 - S_CUT * np.maximum(dr_ - RAILHW - 1.2, 0.0)
                Er = np.where(df_ <= 0.0, np.minimum(Er, pl(pts[:, 0], pts[:, 1]) - DD - 0.25), Er)   # under the deck: below the soffit (no berm through the slab)
                Hc = np.maximum(Hc, np.minimum(Er, E_ + 30.0))
            fe = np.where(sdv > 0, FE[1][ii], FE[-1][ii]); wall = np.where(sdv > 0, ON[1][ii], ON[-1][ii])
            inner = a_ <= fe + np.where(wall, TW, 0.0)
            floor = np.minimum(dtm, rz[ii] + 0.12) - 0.04
            return np.where(inner, floor, Hc), dtm, a_, fe, wall, inner
        rl_ = [LineString(self.ways[x][2]) for x in U['ways'] if self.cls[x]['ty'] >= 11 and len(self.ways[x][2]) > 1]
        rl_ = [g.intersection(Point(*C).buffer(45.0)) for g in rl_]; rl_ = [g for g in rl_ if not g.is_empty]
        RAILU = unary_union(rl_) if rl_ else None
        RAILHW = max([self.cls[x]['w'] / 2 for x in U['ways'] if self.cls[x]['ty'] >= 11] or [1.5])
        make_toes()
        # wall tops follow the earth behind them (a wing wall steps down where the cone past its end lowers the ground)
        for sd in (1, -1):
            wi = np.nonzero(ON[sd] & ~U['under_' + str(sd)])[0]
            if len(wi):
                Hb = H_at(q[wi] + nq[wi] * sd * (W[sd][wi] + TW + 0.4)[:, None])[0]
                TOP[sd][wi] = np.maximum(np.minimum(TOP[sd][wi], Hb + 0.05), rz[wi] + 0.2)
        make_toes()
        # how far out the cut reaches on each side (where the DTM stands > 5 cm above the envelope), 0.5 m steps to 30 m
        AS = np.arange(0.0, 30.01, 0.5); EXT, DEP = {}, {}
        for sd in (1, -1):
            Hh, dtm_, a_, fe_, wall_, inner_ = H_at((q[:, None, :] + nq[:, None, :] * sd * AS[None, :, None]).reshape(-1, 2))
            dz = (dtm_ - Hh).reshape(nS, -1); dz[inner_.reshape(nS, -1)] = 0.0
            cut = dz > 0.05
            EXT[sd] = np.where(cut.any(1), AS[np.where(cut, np.arange(len(AS))[None, :], 0).max(1)], 0.0)
            DEP[sd] = dz.max(1)
        und = U['under_1'] | U['under_-1']
        need = und | ON[1] | ON[-1] | (np.maximum(DEP[1], DEP[-1]) > 0.2)
        for _ in range(3): need = need | (np.roll(need, 1) & np.roll(need, -1))
        keep_ = np.zeros(nS, bool)
        for r0_, r1_ in self.runs_bool(need):
            if und[r0_:r1_].any(): keep_[r0_:r1_] = True
        need = keep_
        LAT = {}
        for sd in (1, -1):
            base = np.where(ON[sd], W[sd] + TW + 0.3, hw + 0.3)
            lat_ = np.maximum(base, np.where(EXT[sd] > 0, EXT[sd] + 1.0, 0.0))
            # [roads r5, backlog YELLOW] running max over +-6 m: neighbouring hole boxes get about the same width, so the
            # clip / berm edge does not step in and out box by box (the zig-zag on the grass beside the abutment)
            lat_ = np.array([lat_[max(i - 6, 0):i + 7].max() for i in range(nS)])
            LAT[sd] = np.where(U['under_' + str(sd)], ow + 0.35, lat_)
        if os.environ.get("ROADS_DEBUG"):
            print("NEED", "".join("n" if x else "." for x in need)); print("EXT+", [round(float(v), 1) for v in EXT[1][need]]); print("EXT-", [round(float(v), 1) for v in EXT[-1][need]])
        chunks = []
        for r0_, r1_ in self.runs_bool(need):
            cuts = [r0_] + [i for i in range(r0_ + 1, r1_) if und[i] != und[i - 1]] + [r1_]
            for r0, r1 in zip(cuts, cuts[1:]):
                n_ = max(1, int(round((r1 - r0) / 11.0)))
                ed = np.linspace(r0, r1 - 1, n_ + 1).round().astype(int)
                for c0, c1 in zip(ed, ed[1:]):
                    if c1 - c0 >= 1: chunks.append((int(c0), int(c1), r0_, r1_))
        ob = max(float(np.max(W[s_][U['under_' + str(s_)]])) if U['under_' + str(s_)].any() else ow for s_ in (1, -1)) + 1.0
        kit = Kit('A')
        # deck: one segment along the rails, ends over the abutments (parallel to the road); running surface = ballast bed
        tm = (t0 + t1) / 2; A, B = edge(tm, -ob), edge(tm, ob)
        hwD = (t1 - t0) * sn / 2 - EB
        kit.add('deck', style='conc', pts=[[*A, zp(A)], [*B, zp(B)]], hw=hwD, d=DD, eb=EB, bt=BT, e0=dr, e1=dr)
        oo = np.linspace(-ob, ob, 5)
        for t, sg in ((t0, 1.0), (t1, -1.0)):
            rl = np.array([edge(t + sg * EB / 2 / sn, o) for o in oo])
            kit.add('railing', pts=[[*P_, zp(P_) + BT] for P_ in rl], h=1.0)
        for side in (1, -1):
            w, top, on, under = W[side], TOP[side], ON[side], U['under_' + str(side)]
            # abutment under the deck: face on the wall line, seat = soffit
            iu = np.where(under)[0]
            if len(iu) >= 2:
                i_a, i_b = iu[0], iu[-1]; wa = ow
                Fa, Fb = q[i_a] + nq[i_a] * side * wa, q[i_b] + nq[i_b] * side * wa
                kit.add('abut', a=Fa, b=Fb, za=zp(edge(tq[i_a] - k * side * wa, side * wa)) - DD, zb=zp(edge(tq[i_b] - k * side * wa, side * wa)) - DD,
                        ga=rz[i_a], gb=rz[i_b], out=-side * nq[(i_a + i_b) // 2], t=1.1)
            wb = WB[side]
            for r0, r1 in self.runs_bool(on & ~under):
                r0 = max(r0 - 1, 0) if r0 > 0 and under[r0 - 1] else r0
                r1 = min(r1 + 1, nS) if r1 < nS and under[min(r1, nS - 1)] else r1
                if r1 - r0 < 2: continue
                sl = slice(r0, r1); zt = np.maximum(top[sl], rz[sl] + 0.2)
                kit.add('wall', pts=q[sl] + nq[sl] * side * (w[sl, None] + 0.25), top=zt + 0.05, g=rz[sl], t=0.5)
        # ---- [roads r4] terrain hole boxes: per chunk the bounding box (in its chord frame) of the floor, walls and cut
        boxes = []
        for c0, c1, ra, rb in chunks:
            dv = q[c1] - q[c0]; dv = dv / max(float(np.linalg.norm(dv)), 1e-6); nv = np.array([-dv[1], dv[0]])
            ii_ = np.arange(c0, c1 + 1)
            pts = np.vstack([q[ii_] + nq[ii_] * (sd * LAT[sd][ii_])[:, None] for sd in (1, -1)] + [q[ii_]])
            A_ = (pts - q[c0]) @ dv; B_ = (pts - q[c0]) @ nv
            pa = 0.6 if c0 > ra else 0.0; pb = 0.6 if c1 < rb - 1 else 0.0     # overlap at inner joins only
            a0_, a1_ = float(A_.min()) - pa, float(A_.max()) + pb; b0_, b1_ = float(B_.min()), float(B_.max())
            Cb = q[c0] + dv * (a0_ + a1_) / 2 + nv * (b0_ + b1_) / 2
            boxes.append((Cb, dv, nv, (a1_ - a0_) / 2, (b1_ - b0_) / 2))
        # near-road strips (floor, wall body, the first 1.5 m of earth behind it: lateral nodes exactly at the wall face and
        # back, so no slanted cell stands in front of a wall); the rest of each box is a grid on the clip lattice (below)
        M.struct = True
        # [roads r4, Alain: "the road balloons out to the walls"] the carriageway keeps its OSM width; between it and a wall
        # face runs a raised concrete shoulder / footway strip (kerb 12 cm), where there is no wall a grass verge. Node layout
        # per side (same count in every row): 3 asphalt to hw | kerb top at hw | shoulder end at fe | wall back | 3 earth.
        KH = 0.12
        for (c0, c1, ra, rb) in chunks:
            rows = []; rwall = []
            for i in range(max(c0 - 1, 0), min(c1 + 2, nS)):
                row = []; wl = {}
                for sd_ in (-1, 1):
                    wall = bool(ON[sd_][i]); fe = float(FE[sd_][i]); a0 = fe + (TW if wall else 0.0); wl[sd_] = wall
                    aa_ = np.concatenate([np.linspace(0, hw, 3), [hw + 1e-3, fe, a0 + 1e-3], np.linspace(a0 + 0.25, a0 + 1.5, 3)])
                    pts_ = q[i] + nq[i] * (sd_ * aa_)[:, None]
                    zz = H_at(pts_)[0]
                    if wall: zz[3:5] += KH
                    part = [(pts_[k_], float(zz[k_]), k_) for k_ in range(len(aa_))]
                    row = part[::-1] if sd_ < 0 else row + part[1:]
                rows.append(row); rwall.append(wl)
            for r_ in range(len(rows) - 1):
                A_, B_ = rows[r_], rows[r_ + 1]
                for k_ in range(len(A_) - 1):
                    qd = [A_[k_], A_[k_ + 1], B_[k_ + 1], B_[k_]]
                    seg = min(A_[k_][2], A_[k_ + 1][2]); sdq = -1 if k_ < (len(A_) - 1) // 2 else 1
                    both = rwall[r_][sdq] and rwall[r_ + 1][sdq]; anyw = rwall[r_][sdq] or rwall[r_ + 1][sdq]
                    if seg <= 1: pal = P['ASPH']
                    elif seg == 2: pal = P['KERB'] if anyw else P['BERM']
                    elif seg == 3: pal = P['SIDEWALK'] if both else P['BERM']
                    elif seg == 4: pal = P['CONCRETE'] if anyw else P['BERM']        # wall body top (inside the wall)
                    else: pal = P['BERM']
                    vv = [M.vert(v[0][0], v[0][1], v[1], pal) for v in qd]
                    M.tris(0, [vv[0], vv[1], vv[2], vv[0], vv[2], vv[3]])
        M.struct = False
        # [roads r5, goal 1a] rail-fill boxes: along the tracks beyond each abutment (16 m), so the embankment under the track
        # bed is authored (berm at track level from H_at's rail fill) wherever the drawn terrain dips into the road cut there;
        # without them the cut's far side showed sky under the rails beside the deck
        if RAILU is not None:
            nd = np.array([-da[1], da[0]]); lam0 = ob / max(abs(float(da @ nr)), 0.4); hwr = (t1 - t0) * sn / 2 + 4.0
            for sg_ in (1, -1):
                chunks.append((0, 0, 0, 0)); boxes.append((C + da * sg_ * (lam0 + 7.5), da, nd, 8.0, hwr))
        for (c0, c1, ra, rb), (Cb, dv, nv, hl, hwb) in zip(chunks, boxes):
            # CLIP heightfield on the box grid (0.5 m, plus a 0.3 m margin) = the envelope; eroded (3x3 min) so the bilinear
            # clip never leaves a sliver of old terrain in front of a wall face. The same lattice, un-eroded, is drawn as the
            # berm (terrain material) wherever it lies outside the floor / wall body band the strips already cover.
            nA = max(2, int(math.ceil((hl + 0.3) * 2 / 0.5))); nB = max(2, int(math.ceil((hwb + 0.3) * 2 / 0.5)))
            aa = np.linspace(-hl - 0.3, hl + 0.3, nA + 1); bb = np.linspace(-hwb - 0.3, hwb + 0.3, nB + 1)
            GA, GB = np.meshgrid(aa, bb, indexing='ij')
            gp = (Cb + GA[..., None] * dv + GB[..., None] * nv).reshape(-1, 2)
            Hh, dtm_, a_, fe_, wall_, inner_ = H_at(gp)
            Z = Hh.reshape(nA + 1, nB + 1)
            Zp = np.pad(Z, 1, mode='edge'); Ze = np.min([Zp[1 + di:nA + 2 + di, 1 + dj:nB + 2 + dj] for di in (-1, 0, 1) for dj in (-1, 0, 1)], 0)
            band = (a_ <= fe_ + np.where(wall_, TW, 0.0) + 1.5).reshape(nA + 1, nB + 1)       # strips cover this
            inn = inner_.reshape(nA + 1, nB + 1)
            M.struct = True; vid = {}
            def gv(i_, j_):
                k_ = (i_, j_)
                if k_ not in vid: vid[k_] = M.vert(float(gp[i_ * (nB + 1) + j_][0]), float(gp[i_ * (nB + 1) + j_][1]), float(Z[i_, j_]), P['BERM'])
                return vid[k_]
            for i_ in range(nA):
                for j_ in range(nB):
                    if inn[i_, j_] or inn[i_ + 1, j_] or inn[i_, j_ + 1] or inn[i_ + 1, j_ + 1]: continue
                    if band[i_, j_] and band[i_ + 1, j_] and band[i_, j_ + 1] and band[i_ + 1, j_ + 1]: continue
                    v0, v1, v2, v3 = gv(i_, j_), gv(i_ + 1, j_), gv(i_ + 1, j_ + 1), gv(i_, j_ + 1)
                    M.tris(0, [v0, v1, v2, v0, v2, v3])
            M.struct = False
            ring = [Cb + dv * a_ * hl + nv * b_ * hwb for a_, b_ in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            if not hasattr(self, 'clipgrids'): self.clipgrids = []
            self.clipgrids.append((Cb, dv, nv, hl, hwb, nA, nB, Ze))
            zb = float(np.floor(Ze.min()))
            clip = dict(n=[nA, nB], g=[round(hl + 0.3, 3), round(hwb + 0.3, 3)], b=zb, h=[int(round((v - zb) * 100)) for v in Ze.reshape(-1)])
            self.lids.append(dict(z=round(U['zc'], 2), ring=[[round(x, 2), round(y, 2)] for x, y in ring], poly=Polygon(ring), clip=clip,
                                  holes=[[round(float(Cb[0]), 2), round(float(Cb[1]), 2), round(math.atan2(dv[1], dv[0]), 4), round(hl, 2), round(hwb, 2)]]))
        self.stats['underpass_holes'] += len(boxes)
        # catenary portals on both sides of the bridge (electrified lines): two masts and a cross beam over the tracks
        if U['elec']:
            for o in (-(ob + 2.2), ob + 2.2):
                A0, B0 = edge(t0 - 1.0 / sn, o), edge(t1 + 1.0 / sn, o)
                zt = max(zp(A0), zp(B0))
                for Pm in (A0, B0): kit.add('mast', c=Pm, g=zg1(Pm), z1=zt + 7.3, ax=da)
                kit.add('beam', a=[*A0, zt + 6.9], b=[*B0, zt + 6.9], w=0.18, h=0.32)
        self.bridges.append(kit.out())
        Cd = self.P_(U, (t0 + t1) / 2, 0.0); zc = zp(Cd)
        self.decks.append([round(float(Cd[0]), 2), round(float(Cd[1]), 2), round(math.atan2(da[1], da[0]), 4), round(ob / float(da @ nr), 2),
                           round((t1 - t0) * sn / 2 + 0.1, 2), round(zc - DD - 0.1, 2), round(zc + BT, 2)])

    @staticmethod
    def runs_bool(ok):
        out = []; i = 0
        while i < len(ok):
            if not ok[i]: i += 1; continue
            j = i
            while j < len(ok) and ok[j]: j += 1
            out.append((i, j)); i = j
        return out

    def slab(self, inner, outer, z, pal, zo=None):
        M = self.mesh; L = [M.vert(x, y, zz, pal, share=False) for (x, y), zz in zip(inner, z)]
        R = [M.vert(x, y, zz, pal, share=False) for (x, y), zz in zip(outer, z if zo is None else zo)]
        idx = []
        for i in range(len(L) - 1): idx += [L[i], R[i], R[i + 1], L[i], R[i + 1], L[i + 1]]
        M.tris(0, idx)

    def clip_line(self, p, m=0.0):
        ln = LineString(p).intersection(box(-m, -m, T + m, T + m))
        out = []
        for g in (ln.geoms if hasattr(ln, 'geoms') else [ln]):
            if g.geom_type == 'LineString' and g.length > 0.2: out.append(np.asarray(g.coords)[:, :2])
        return out

    def bridge_foot_gaps(self, G=40.0, ANG=70.0):
        """[r7, Alain "the stairs by the Robidog end in the meadow ... the data is faulty, figure it out"] two dead ends of
        footways / steps / paths (same level) facing each other within G m (each end's direction within ANG deg of the gap,
        no motor road crossed) are joined by a generated footway carrying the first way's surface."""
        lvl = lambda t: (t.get('bridge', 'no') not in ('no', ''), t.get('tunnel', 'no') not in ('no', ''), t.get('layer', '0'))
        occ = defaultdict(int)
        for w in self.cls:
            for n in self.ways[w][1].tolist(): occ[n] += 1
        ends = []
        for w, c in self.cls.items():
            if not (7 <= c['ty'] <= 10): continue
            tags, ids, p = self.ways[w]
            if len(ids) < 2: continue
            for e, e2 in ((0, 1), (len(ids) - 1, len(ids) - 2)):
                if occ[int(ids[e])] == 1 and self.inside(*p[e], 40.0):
                    d = p[e] - p[e2]; L = np.hypot(*d)
                    if L > 1e-3: ends.append((w, int(ids[e]), p[e], d / L, lvl(tags)))
        roads = [LineString(self.ways[w][2]) for w, c in self.cls.items() if c['ty'] <= 3 and len(self.ways[w][2]) > 1]   # [r8] a gap may cross a side / service street (a crossing), never a main road
        used = set(); n_g = 0; cosA = math.cos(math.radians(ANG))
        pairs = []
        for i, a in enumerate(ends):
            for j in range(i + 1, len(ends)):
                b = ends[j]
                if a[0] == b[0] or a[4] != b[4]: continue
                v = b[2] - a[2]; D = float(np.hypot(*v))
                if D < 0.5 or D > G: continue
                u = v / D
                if a[3] @ u < cosA or b[3] @ (-u) < cosA: continue
                pairs.append((D, i, j))
        for D, i, j in sorted(pairs):
            if i in used or j in used: continue
            a, b = ends[i], ends[j]; seg = LineString([a[2], b[2]])
            if any(seg.crosses(r) for r in roads): continue
            used |= {i, j}
            t0 = self.ways[a[0]][0]; tags = {'highway': 'footway', 'surface': t0.get('surface') or self.ways[b[0]][0].get('surface') or 'asphalt', '_gap': 'yes'}
            wid = -(7 * 10**8) - n_g
            self.ways[wid] = (tags, np.array([a[1], b[1]], dtype=np.int64), np.array([a[2], b[2]]))
            c = classify(tags)
            if c: self.cls[wid] = c; n_g += 1
        # dangling footway / steps ends that stop short of a motor road (<= 15 m, nothing in between) get a short connector
        # footway to the nearest point of the road (a node is inserted there)
        occ = defaultdict(int)
        for w in self.cls:
            for n in self.ways[w][1].tolist(): occ[n] += 1
        RW = [w for w, c in self.cls.items() if c['ty'] <= 5 and len(self.ways[w][2]) > 1]
        n_c = 0
        for w, nid, P, d, lv in ends:
            if occ[nid] != 1: continue
            best = None
            for w2 in RW:
                if lvl(self.ways[w2][0]) != lv: continue
                p2 = self.ways[w2][2]
                if p2[:, 0].max() < P[0] - 15 or p2[:, 0].min() > P[0] + 15 or p2[:, 1].max() < P[1] - 15 or p2[:, 1].min() > P[1] + 15: continue
                for k in range(len(p2) - 1):
                    a_, b_ = p2[k], p2[k + 1]; ab = b_ - a_; L2 = float(ab @ ab)
                    t = 0.0 if L2 < 1e-9 else min(1.0, max(0.0, float((P - a_) @ ab) / L2)); Q = a_ + ab * t; D = float(np.hypot(*(Q - P)))
                    if D <= 15 and (best is None or D < best[0]): best = (D, w2, k, t, Q)
            if best is None or best[0] < 0.3: continue
            D, w2, k, t, Q = best; seg = LineString([P, Q])
            if any(seg.crosses(LineString(self.ways[w3][2])) for w3 in RW if w3 != w2): continue
            t2, ids2, p2 = self.ways[w2]; nn = -(8 * 10**8) - n_c
            self.ways[w2] = (t2, np.insert(ids2, k + 1, nn), np.insert(p2, k + 1, Q, axis=0))
            tags = {'highway': 'footway', 'surface': self.ways[w][0].get('surface') or 'asphalt', '_gap': 'yes'}
            wid = -(9 * 10**8) - n_c
            self.ways[wid] = (tags, np.array([nid, nn], dtype=np.int64), np.array([P, Q])); c = classify(tags)
            if c: self.cls[wid] = c; occ[nid] += 1; n_c += 1
        self.stats['foot_gaps_closed'] = n_g + n_c

    def foot_road_junctions(self, R=3.5):
        """[roads r9, Alain "Robidog stairs end beside the road"] every end node of a footway / path / steps / cycleway (also
        one that continues as another foot way) whose distance to the EDGE of a road it shares no node with is <= R m gets a
        junction: a node is inserted on the road at the nearest point and a short connector way (the foot way's own surface)
        joins them, unless one of the foot ways at that node already reaches that road within 2 R, the connector crosses
        another road / a house, or the road is on another level. Generic: OSM often maps the stair foot or the path end a few
        metres short of a service road. Old behaviour: env SWISS_ROADS_R8=1 (skips every [roads r9] topology / surface rule)."""
        if R8: return
        lvl = lambda t: (t.get('bridge', 'no') not in ('no', ''), t.get('tunnel', 'no') not in ('no', ''), t.get('layer', '0'))
        RW = [w for w, c in self.cls.items() if c['ty'] <= 6 and (c['ty'] <= 5 or c['s'] == 'A') and len(self.ways[w][2]) > 1]
        if not RW: return
        nways = defaultdict(set)
        for w in self.cls:
            for n in self.ways[w][1].tolist(): nways[n].add(w)
        rlines = {w: LineString(self.ways[w][2]) for w in RW}
        n_c = 0; done_nodes = set(); cand = []
        for w, c in list(self.cls.items()):
            if not (7 <= c['ty'] <= 10) or c['fl'] & 3: continue
            tags, ids, p = self.ways[w]
            if len(ids) < 2: continue
            for e in (0, len(ids) - 1):
                nid = int(ids[e]); Pn = p[e]
                if nid in done_nodes or not self.inside(*Pn, 5.0): continue
                if any(self.cls.get(x, {}).get('ty', 99) <= 6 for x in nways[nid]): continue   # already on a road
                best = None
                for w2 in RW:
                    if lvl(self.ways[w2][0]) != lvl(tags): continue
                    p2 = self.ways[w2][2]; hw2 = self.cls[w2]['w'] / 2
                    if p2[:, 0].max() < Pn[0] - R - hw2 or p2[:, 0].min() > Pn[0] + R + hw2 or p2[:, 1].max() < Pn[1] - R - hw2 or p2[:, 1].min() > Pn[1] + R + hw2: continue
                    for k in range(len(p2) - 1):
                        a_, b_ = p2[k], p2[k + 1]; ab = b_ - a_; L2 = float(ab @ ab)
                        t = 0.0 if L2 < 1e-9 else min(1.0, max(0.0, float((Pn - a_) @ ab) / L2)); Q = a_ + ab * t
                        D = float(np.hypot(*(Q - Pn)))
                        if D - hw2 <= R and (best is None or D - hw2 < best[0]): best = (D - hw2, w2, k, t, Q, D)
                if best is None or best[5] < 0.3: continue
                ed, w2, k, t, Q, D = best
                # one of the foot ways at this node already reaches that road nearby: it is connected, nothing to add
                ids2set = set(self.ways[w2][1].tolist())
                if any(ids2set & set(self.ways[x][1].tolist()) and rlines[w2].distance(LineString(self.ways[x][2])) < 0.01
                       and min(float(np.hypot(*(self.node_xy(x, n) - Pn))) for n in ids2set & set(self.ways[x][1].tolist())) < 2 * R
                       for x in nways[nid] if x in self.ways): continue
                seg = LineString([Pn, Q])
                if any(seg.crosses(rlines[w3]) for w3 in RW if w3 != w2): continue
                if self.bld_in is not None and seg.intersects(self.bld_in): continue
                zz = self.zg(np.array([Pn[0], Q[0]]), np.array([Pn[1], Q[1]]))
                if abs(float(zz[0] - zz[1])) > 0.25 * max(D, 1.0) + 0.2: continue   # a bank / wall between them: no connector
                cand.append((ed, w, nid, Pn.copy(), w2, Q.copy()))
        # a node whose foot ways already run along that road (a pavement beside it within R of its edge, <= 8 m from the
        # node) is connected through them: no connector there, nor at another candidate within 8 m of it (a stair top)
        along = []
        for ed, w, nid, Pn, w2, Q in cand:
            hw2 = self.cls[w2]['w'] / 2
            for x in nways[nid]:
                if x == w or x not in self.cls or not (7 <= self.cls[x]['ty'] <= 10): continue
                q = self.ways[x][2]; dn = np.hypot(*(q - Pn).T); qn = q[(dn > 1.0) & (dn < 8.0)]
                if len(qn) and any(rlines[w2].distance(Point(*v)) - hw2 <= R for v in qn): along.append(Pn); break
        used = []
        for ed, w, nid, Pn, w2, Q in sorted(cand, key=lambda r: r[0]):
            if any(float(np.hypot(*(Pn - u))) < 8.0 for u in along): continue
            if nid in done_nodes or any(float(np.hypot(*(Q - u))) < 6.0 or float(np.hypot(*(Pn - u))) < 6.0 for u in used): continue
            tags, c = self.ways[w][0], self.cls[w]
            p2 = self.ways[w2][2]; ab_d = np.hypot(*(p2[1:] - Q).T) + np.hypot(*(p2[:-1] - Q).T) - np.hypot(*(p2[1:] - p2[:-1]).T); k = int(np.argmin(ab_d))
            ab = p2[k + 1] - p2[k]; L2 = float(ab @ ab); t = 0.0 if L2 < 1e-9 else min(1.0, max(0.0, float((Q - p2[k]) @ ab) / L2))
            if True:
                used.append(Q)
                t2, ids2, p2 = self.ways[w2]
                Lk = float(np.hypot(*(p2[k + 1] - p2[k])))
                if t * Lk < 0.5: nn = int(ids2[k]); Q = p2[k]
                elif (1 - t) * Lk < 0.5: nn = int(ids2[k + 1]); Q = p2[k + 1]
                else:
                    nn = -(6 * 10**8) - n_c
                    self.ways[w2] = (t2, np.insert(ids2, k + 1, nn), np.insert(p2, k + 1, Q, axis=0)); rlines[w2] = LineString(self.ways[w2][2])
                tg = {'highway': 'footway' if c['ty'] != 7 else 'path', '_gap': 'yes'}
                if tags.get('surface'): tg['surface'] = tags['surface']
                elif c['s'] in 'AC': tg['surface'] = 'asphalt'
                wid = -(6 * 10**8) - 500000 - n_c
                self.ways[wid] = (tg, np.array([nid, nn], dtype=np.int64), np.array([Pn, Q]))
                cc = classify(tg)
                if cc: self.cls[wid] = cc; nways[nid].add(wid); nways[nn].add(wid); n_c += 1; done_nodes.add(nid)
        self.stats['foot_road_junctions'] = n_c

    def pavements(self, gap=1.0, cos_par=0.8):
        """[roads r9, Alain/Fable "pavements #a29e95, the walk and the kerb slightly higher than the road"] paved footway /
        cycleway segments (ground level) that run parallel (< ~37 deg) to an asphalt road within gap m of its edge are
        pavements: self.pave[wid] = per-vertex 0..1 (smoothed along the way), self.pave_zone = their area (kerbs there are
        12-15 cm; the walk is raised 12 cm with faces at both edges, drawn in the SIDEWALK colour)."""
        self.pave = {}; self.pave_zone = None
        if R8: return
        R = [(LineString(self.ways[w][2]), self.cls[w]['w'] / 2) for w, c in self.cls.items()
             if (c['ty'] <= 5 or (c['ty'] == 6 and c['s'] == 'A')) and c['s'] == 'A' and not c['fl'] & 3 and len(self.ways[w][2]) > 1]
        if not R: return
        tree = shapely.STRtree([r[0] for r in R]); zone = []
        for w, c in self.cls.items():
            if c['ty'] not in (8, 9) or c['fl'] & 3 or c['s'] not in 'ACPS' or c['hw'] == 'pedestrian': continue
            p = self.ways[w][2]
            if len(p) < 2: continue
            q = resample(p, 1.5); hf = c['w'] / 2
            d = np.gradient(q, axis=0); d /= np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-6)[:, None]
            ii, jj = tree.query_nearest(shapely.points(q), return_distance=False, all_matches=False)
            on = np.zeros(len(q))
            for i, j in zip(ii, jj):
                ln, hw = R[j]; pt = Point(*q[i]); sd = ln.project(pt)
                if ln.distance(pt) - hw - hf > gap: continue
                rp = ln.interpolate(sd); dv = np.array([pt.x - rp.x, pt.y - rp.y]); dv /= max(np.hypot(*dv), 1e-6)
                ze = self.zg(np.array([rp.x + dv[0] * hw, q[i][0]]), np.array([rp.y + dv[1] * hw, q[i][1]]))
                if abs(float(ze[1] - ze[0])) > 0.35: continue          # on a bank above / below the road: not its pavement
                a_, b_ = ln.interpolate(max(sd - 1, 0)), ln.interpolate(min(sd + 1, ln.length))
                t = np.array([b_.x - a_.x, b_.y - a_.y]); t /= max(np.hypot(*t), 1e-6)
                if abs(float(t @ d[i])) >= cos_par: on[i] = 1.0
            if on.sum() < 3: continue
            k = np.ones(5) / 5.0; sm = np.convolve(np.pad(on, 2, mode='edge'), k, mode='valid')   # ~3 m ramps
            sm = np.where(sm > 0.95, 1.0, sm)
            self.pave[w] = (q, sm)
            for a0, a1 in self.runs_bool(sm > 0.5):
                if a1 - a0 >= 2: zone.append(LineString(q[a0:a1]).buffer(hf + 0.3, cap_style='flat'))
        if zone: self.pave_zone = unary_union(zone); shapely.prepare(self.pave_zone)
        self.stats['pavement_ways'] = len(self.pave)

    def node_xy(self, w, n):
        ids = self.ways[w][1]; i = int(np.nonzero(ids == n)[0][0]); return self.ways[w][2][i]

    def extend_trim(self, EXT=8.0, TRIM=8.0):
        """[r7, Alain "streets not connected", c42, Robidog stairs] for every dead end (same-level ways only, rails excluded):
        (a) overshoot: if the last TRIM m of the way cross another way, the way is cut at that crossing (shared node);
        (b) dangling: else a ray EXT m on along the end direction that hits another way extends the way to the hit."""
        lvl = lambda t: (t.get('bridge', 'no') not in ('no', ''), t.get('tunnel', 'no') not in ('no', ''), t.get('layer', '0'))
        W = [w for w, c in self.cls.items() if c['ty'] < 11 and len(self.ways[w][1]) >= 2]
        occ = defaultdict(int)
        for w in self.cls:
            for n in self.ways[w][1].tolist(): occ[n] += 1
        def cross(a, b, c, d):   # segment ab x cd -> (t on ab, u on cd) or None
            r = b - a; q = d - c; den = r[0] * q[1] - r[1] * q[0]
            if abs(den) < 1e-9: return None
            ac = c - a; t = (ac[0] * q[1] - ac[1] * q[0]) / den; u = (ac[0] * r[1] - ac[1] * r[0]) / den
            return (t, u) if 0 <= t <= 1 and 0 <= u <= 1 else None
        def hits(a, b, w, tags):   # first crossing of segment a->b with another same-level way: (t, w2, k, u)
            best = None; lo = np.minimum(a, b) - 1; hi = np.maximum(a, b) + 1
            for w2 in W:
                if w2 == w or lvl(self.ways[w2][0]) != lvl(tags): continue
                p2 = self.ways[w2][2]
                if p2[:, 0].max() < lo[0] or p2[:, 0].min() > hi[0] or p2[:, 1].max() < lo[1] or p2[:, 1].min() > hi[1]: continue
                for k in range(len(p2) - 1):
                    r = cross(a, b, p2[k], p2[k + 1])
                    if r and r[0] > 1e-3 and (best is None or r[0] < best[0]): best = (r[0], w2, k, r[1])
            return best
        nid_new = -2 * 10**9; n_ext = n_trim = 0
        for w in W:
            for e in (0, -1):
                tags, ids, p = self.ways[w]
                ie = 0 if e == 0 else len(ids) - 1
                if occ[int(ids[ie])] != 1 or not self.inside(*p[ie], 5.0): continue
                q = p if e == 0 else p[::-1]; qi = ids if e == 0 else ids[::-1]
                # (a) overshoot: walk the last TRIM m from the end
                acc = 0.0; done = False
                for k in range(len(q) - 1):
                    a, b = q[k], q[k + 1]; L = float(np.hypot(*(b - a)))
                    if acc > TRIM: break
                    h = hits(a, b, w, tags)
                    if h:
                        t, w2, k2, u = h; P = a + (b - a) * t
                        if acc + t * L < 0.3: break           # already at the other way
                        if acc + t * L <= TRIM and len(q) - (k + 1) >= 1:
                            t2, ids2, p2 = self.ways[w2]
                            nn = nid_new; nid_new -= 1
                            self.ways[w2] = (t2, np.insert(ids2, k2 + 1, nn), np.insert(p2, k2 + 1, P, axis=0))
                            Q = np.vstack([P[None, :], q[k + 1:]]); QI = np.r_[nn, qi[k + 1:]]
                            if e != 0: Q = Q[::-1]; QI = QI[::-1]
                            self.ways[w] = (tags, QI.astype(np.int64), Q); occ[nn] += 2; n_trim += 1; done = True
                        break
                    acc += L
                if done: continue
                # (b) dangling: ray along the end direction
                d = q[0] - q[1]; Ld = float(np.hypot(*d))
                if Ld < 1e-3: continue
                d = d / Ld; h = hits(q[0], q[0] + d * EXT, w, tags)
                if not h: continue
                t, w2, k2, u = h; P = q[0] + d * EXT * t
                t2, ids2, p2 = self.ways[w2]; nn = nid_new; nid_new -= 1
                self.ways[w2] = (t2, np.insert(ids2, k2 + 1, nn), np.insert(p2, k2 + 1, P, axis=0))
                Q = np.vstack([P[None, :], q]); QI = np.r_[nn, qi]
                if e != 0: Q = Q[::-1]; QI = QI[::-1]
                self.ways[w] = (tags, QI.astype(np.int64), Q); occ[nn] += 2; n_ext += 1
        self.stats['ends_extended'] = n_ext; self.stats['ends_trimmed'] = n_trim

    def snap_ends(self, R=5.0):
        """[r6, Alain "streets are not properly connected"] a way end that stops within R m of another way (OSM did not join
        them) is moved onto that way and a shared node is inserted there, so the junction builder makes one continuous,
        filleted surface. Same level only (bridge / tunnel / layer must match); rails and areas are left alone."""
        from scipy.spatial import cKDTree
        lvl = lambda t: (t.get('bridge', 'no') not in ('no', ''), t.get('tunnel', 'no') not in ('no', ''), t.get('layer', '0'))
        W = [w for w, c in self.cls.items() if c['ty'] < 11 and len(self.ways[w][1]) >= 2]
        occ = defaultdict(int)
        for w in self.cls:
            for n in self.ways[w][1].tolist(): occ[n] += 1
        samp, own = [], []
        for w in W:
            p = self.ways[w][2]
            for k in range(len(p) - 1):
                L = float(np.hypot(*(p[k + 1] - p[k]))); m = max(1, int(L / 2.0))
                for i in range(m + 1): samp.append(p[k] + (p[k + 1] - p[k]) * (i / m)); own.append((w, k))
        if not samp: return
        kd = cKDTree(np.array(samp)); nid_new = -1; n_snap = 0
        for w in W:
            tags, ids, p = self.ways[w]
            for e in (0, len(ids) - 1):
                if occ[int(ids[e])] != 1 or not self.inside(*p[e], 5.0): continue
                best = None
                for j in kd.query_ball_point(p[e], R + 1.5):
                    w2, k = own[j]
                    if w2 == w or lvl(self.ways[w2][0]) != lvl(tags): continue
                    a, b = self.ways[w2][2][k], self.ways[w2][2][k + 1]; ab = b - a; L2 = float(ab @ ab)
                    t = 0.0 if L2 < 1e-9 else min(1.0, max(0.0, float((p[e] - a) @ ab) / L2)); P = a + ab * t
                    d = float(np.hypot(*(P - p[e])))
                    if d <= R and (best is None or d < best[0]): best = (d, w2, k, t, P)
                if best is None or best[0] < 0.05: continue
                d, w2, k, t, P = best
                t2, ids2, p2 = self.ways[w2]
                Lk = float(np.hypot(*(p2[k + 1] - p2[k])))
                if t * Lk < 0.5: nn = int(ids2[k]); P = p2[k]
                elif (1 - t) * Lk < 0.5: nn = int(ids2[k + 1]); P = p2[k + 1]
                else:
                    nn = nid_new; nid_new -= 1
                    ids2 = np.insert(ids2, k + 1, nn); p2 = np.insert(p2, k + 1, P, axis=0); self.ways[w2] = (t2, ids2, p2)
                    own_fix = True
                ids = ids.copy(); p = p.copy(); ids[e] = nn; p[e] = P; self.ways[w] = (tags, ids, p); occ[nn] += 1; n_snap += 1
                # the sample index of w2 is stale after an insert: rebuild it lazily (rare: a few per tile)
                if 'own_fix' in locals():
                    del own_fix
                    samp, own = [], []
                    for w3 in W:
                        q = self.ways[w3][2]
                        for kk in range(len(q) - 1):
                            L = float(np.hypot(*(q[kk + 1] - q[kk]))); m = max(1, int(L / 2.0))
                            for i in range(m + 1): samp.append(q[kk] + (q[kk + 1] - q[kk]) * (i / m)); own.append((w3, kk))
                    kd = cKDTree(np.array(samp))
        self.stats['snapped_ends'] = n_snap

    def fork_bend(self, S=12.0, maxang=65.0):
        """[r6, Alain c10] where a farm track leaves another track / road at a shallow angle, its first S m are bent so it departs
        along the bisector of the two directions and swings out gradually (a vehicle's turning radius), instead of the rut pair
        snapping sideways at the junction node. The junction node itself does not move."""
        ends = defaultdict(list)   # node -> [(way, end index)]
        for w, c in self.cls.items():
            if c['ty'] > 6: continue
            ids = self.ways[w][1]
            for i in range(len(ids)): ends[int(ids[i])].append((w, i))
        n_b = 0
        for w, c in list(self.cls.items()):
            if c['ty'] != 6: continue
            tags, ids, p = self.ways[w]
            for e in (0, len(ids) - 1):
                nn = int(ids[0 if e == 0 else -1]); others = [(w2, i) for w2, i in ends.get(nn, []) if w2 != w]
                if not others: continue
                q = p if e == 0 else p[::-1]
                d1 = q[min(1, len(q) - 1)] - q[0]; L1 = np.hypot(*d1)
                if L1 < 1e-3: continue
                d1 = d1 / L1; best = None
                for w2, i in others:
                    p2 = self.ways[w2][2]
                    for j in (i - 1, i + 1):
                        if 0 <= j < len(p2):
                            d2 = p2[j] - p2[i]; L2 = np.hypot(*d2)
                            if L2 < 1e-3: continue
                            d2 = d2 / L2; ang = math.degrees(math.acos(max(-1.0, min(1.0, float(d1 @ d2)))))
                            if ang < maxang and (best is None or ang < best[0]): best = (ang, d2)
                if best is None: continue
                tb = d1 + best[1]; tb = tb / max(np.hypot(*tb), 1e-6)
                # resample the first S m at 1.5 m and pull them toward the departure line J + tb*s (full at the node, none at S)
                seg = np.hypot(*np.diff(q, axis=0).T); cs = np.r_[0, np.cumsum(seg)]
                if cs[-1] < 4.0: continue
                S_ = min(S, cs[-1] * 0.6); k = int(np.searchsorted(cs, S_))
                sN = np.r_[np.arange(0.0, S_, 1.5), cs[k:] if k < len(cs) else []]
                xs = np.interp(sN, cs, q[:, 0]); ys = np.interp(sN, cs, q[:, 1]); Q = np.stack([xs, ys], 1)
                f = np.clip(sN / S_, 0, 1); f = f * f * (3 - 2 * f)
                line = q[0] + tb[None, :] * sN[:, None]
                Q = np.where((sN < S_)[:, None], line * (1 - f[:, None]) + Q * f[:, None], Q)
                # ids: keep the junction id, fresh ids for the new samples, keep original ids beyond S
                idq = ids if e == 0 else ids[::-1]
                newids = [int(idq[0])] + [-(10**9) - n_b * 100 - t for t in range(1, int((sN < S_).sum()))] + [int(x) for x in idq[k:]]
                newids = np.array(newids[:len(Q)], dtype=np.int64)
                if e != 0: Q = Q[::-1]; newids = newids[::-1]
                self.ways[w] = (tags, newids, Q); ids, p = newids, Q; n_b += 1
        self.stats['fork_bends'] = n_b

    def in_village(self, x, y):
        """village core: a building with >= 25 others within 150 m, within 60 m (same test as roads_kit's town-only furniture)"""
        if not hasattr(self, '_kvil'):
            from scipy.spatial import cKDTree
            B = getattr(self, 'bld_pts', None); self._kvil = None
            if B is not None and len(B):
                kd = cKDTree(B); cv = np.array([len(i) for i in kd.query_ball_point(B, 150.0)]); V = B[cv >= 25]
                if len(V): self._kvil = cKDTree(V)
        return self._kvil is not None and self._kvil.query([x, y])[0] <= 60.0

    def linear(self, wid, c, q, z, deck=False):
        ty, hw = c['ty'], c['w'] / 2
        if ty == 6:
            if c['s'] in ('R', 'D') or (c['s'] == 'G' and c['hw'] == 'track' and self.ways[wid][0].get('tracktype') in ('grade3', 'grade4', 'grade5')):
                # two wheel ruts with grass between: the Swiss farm track look
                n = normals(q)
                for side in (1, -1):
                    o = q + n * (side * 0.75)
                    zz = self.zg(o[:, 0], o[:, 1]) if not deck else z
                    strip(self.mesh, 1, o, zz, 0.32, P['TRACK_RUT'], widen=True)
                self.stats['track_m'] += polyline_len(q)
            else:
                n = normals(q); zl = self.zg(*(q + n * hw).T) if not deck else None; zr = self.zg(*(q - n * hw).T) if not deck else None
                strip(self.mesh, 1, q, z, hw, P['GRAVEL'] if c['s'] != 'C' else P['PAVING'], zl=zl, zr=zr)
                self.stats['track_m'] += polyline_len(q)
        elif ty == 7:
            pal = P['PATH_ALPINE'] if c['s'] == 'K' else (P['PATH_FAINT'] if c['faint'] else P['PATH'])
            if c['s'] in ('A', 'C'): pal = P['FOOTWAY']
            if c['s'] == 'G': pal = P['GRAVEL']
            strip(self.mesh, 2, q, z, max(hw, 0.35), pal)
            self.stats['path_m'] += polyline_len(q)
        elif ty in (8, 9, 10):
            pal = {8: P['FOOTWAY'], 9: P['CYCLE'], 10: P['STEPS']}[ty]
            if c['s'] in ('G', 'D', 'K', 'R'): pal = P['GRAVEL'] if c['s'] == 'G' else P['PATH']
            if c['s'] == 'P': pal = P['PAVERS']
            if c['s'] == 'S': pal = P['SETT']
            # [r6, Alain c28] a footway / cycleway / steps with no surface tag outside a village is a worn path (trample), not
            # concrete or striped steps
            if not self.ways[wid][0].get('surface') and c['hw'] != 'pedestrian' and not self.in_village(*q.mean(axis=0)): pal = P['PATH']
            pv = self.pave.get(wid) if not deck and ty in (8, 9) and pal not in (P['PATH'], P['GRAVEL']) else None
            if pv is not None:
                # [roads r9] raised pavement: +12 cm where it runs along the road (ramps at its ends), SIDEWALK colour, faces
                pq, sm = pv; sd = np.array([LineString(pq).project(Point(x, y)) for x, y in q]); cs = cumlen(pq)
                lf = 0.12 * np.interp(sd, cs, sm)
                if lf.max() > 0.02:
                    pal = P['SIDEWALK']; z = z + lf
                    nq = normals(q)
                    for sg in (1, -1):
                        e_ = q + nq * (sg * hw); ze = self.zg(e_[:, 0], e_[:, 1])
                        for a0, a1 in self.runs_bool(lf > 0.02):
                            if a1 - a0 >= 2: wall(self.mesh, 2, e_[a0:a1], ze[a0:a1] - 0.03, ze[a0:a1] + lf[a0:a1], P['SIDEWALK'])
                    self.stats['pavement_m'] += float(polyline_len(q))
            strip(self.mesh, 2, q, z, hw, pal)
            if not deck and pal not in (P['PATH'], P['GRAVEL']): self.foot_src.append((pal if pal != P['STEPS'] else P['FOOTWAY'], q, hw))   # [roads r9] foot_fillets
            self.stats['foot_m'] += polyline_len(q)
        elif ty >= 11:
            g = num(c['gauge']); g = g / 1000.0 if g and g > 300 else 1.435
            u0 = 0.0
            if ty != 13:
                n = normals(q)
                strip(self.mesh, 0, q, z, hw, P['BALLAST'], widen=True, u0=u0)
            for side in (1, -1):
                o = q + normals(q) * (side * g / 2)
                strip(self.mesh, 0 if ty != 13 else 1, o, z + (0.14 if ty != 13 else 0.02), 0.045, P['RAIL'], widen=False)
            if ty == 12:
                strip(self.mesh, 1, q, z + 0.16, 0.06, P['RACK'], widen=False)
            self.stats['rail_m'] += polyline_len(q)

    # ------------------------------------------------ bridges (BRIDGES.md): an object over the lower way, terrain as drawn
    def bridge_crossings(self, wid, p):
        """lower ways crossing bridge way wid: (s along p, class, |sin angle|)."""
        lb = LineString(p); mine = set(self.ways[wid][1].tolist()); out = []
        for x, cx in self.cls.items():
            if x == wid or cx['fl'] & 3 or len(self.ways[x][2]) < 2: continue
            lx = LineString(self.ways[x][2])
            if not lb.intersects(lx) or mine & set(self.ways[x][1].tolist()): continue
            it = lb.intersection(lx)
            for pt in ([it] if it.geom_type == 'Point' else [g for g in getattr(it, 'geoms', []) if g.geom_type == 'Point']):
                sx = lx.project(pt); a1, a2 = lx.interpolate(max(sx - 1, 0)), lx.interpolate(min(sx + 1, lx.length))
                sb = lb.project(pt); b1, b2 = lb.interpolate(max(sb - 1, 0)), lb.interpolate(min(sb + 1, lb.length))
                u = np.array([a2.x - a1.x, a2.y - a1.y]); v = np.array([b2.x - b1.x, b2.y - b1.y])
                sa = abs(float(u[0] * v[1] - u[1] * v[0])) / max(np.linalg.norm(u) * np.linalg.norm(v), 1e-6)
                out.append((float(sb), cx, max(sa, 0.25), np.array([pt.x, pt.y])))
        return out

    def build_bridges(self):
        M = self.mesh
        under_ways = set().union(*[U['ways'] for U in self.underplans]) if self.underplans else set()
        for wid, c in self.cls.items():
            if not c['fl'] & 1 or c['fl'] & 2: continue
            p = self.ways[wid][2]; ty, hw = c['ty'], c['w'] / 2
            pieces = self.clip_line(p)
            if wid in under_ways:          # over an underpass: carried by its frame deck (rail_frame) there; what goes on beyond it is a bridge like any other
                foot_ = shapely.unary_union([U['foot'] for U in self.underplans if wid in U['ways']]).buffer(0.3); inside, pieces = [], []
                for q in self.clip_line(p):
                    ln = LineString(np.asarray(q)[:, :2]); d_ = ln.difference(foot_); D_ = [g for g in getattr(d_, 'geoms', [d_]) if g.length >= 12]
                    if not D_: inside.append(q); continue
                    pieces += [np.array(g.coords) for g in D_]; i_ = ln.difference(shapely.unary_union(D_).buffer(0.01)); inside += [np.array(g.coords) for g in getattr(i_, 'geoms', [i_]) if g.length > .5]
                if pieces: self.stats['bridge_beyond_underpass'] += 1
                for q in inside:
                    q = resample(q, 2.0); z, _ = self.over_z(wid, q, self.way_z(wid, q)); self.linear(wid, c, q, z, deck=True)
                if not pieces: continue
            crosses = self.bridge_crossings(wid, p); rail = ty >= 11
            kind, Lc, D, EB, BT, RH = self.deck_depth(wid, crosses, lambda a: self.way_z(wid, a, raw=True))
            M.struct = True; kit = Kit(kind)
            for q0 in pieces:
                q = resample(q0, 2.0)
                z = self.way_z(wid, q); zg = self.zg(q[:, 0], q[:, 1])
                sq = np.array([LineString(p).project(Point(x, y)) for x, y in q])   # along the whole way (crossings)
                n = normals(q)
                # running surface
                if ty <= 5 or (ty == 6 and c['s'] == 'A'):
                    strip(M, 0, q, z, hw, P['ASPH_MAIN'] if ty <= 2 else P['ASPH'], widen=False)
                else:
                    self.linear(wid, c, q, z, deck=True)
                    if not rail: strip(M, 1 if ty == 6 else 2, q, z - 0.03, hw, P['CONCRETE'], widen=False)
                high = (z - zg) > 1.2
                lo_, hi_, lead_, gap_, znb_, tyn_, idn_ = self.deck_across(wid, q, z); ez_ = self.edge_z
                for side in (1, -1):   # the strip between two ways of one bridge is paved, not a trench
                    g_ = gap_[side]
                    for r0, r1 in self.runs_bool(np.nan_to_num(g_, nan=-1) > 0.05):
                        if r1 - r0 < 2 or wid > idn_[side][(r0 + r1) // 2]: continue
                        t_ = int(tyn_[side][(r0 + r1) // 2]); w_ = float(np.median(g_[r0:r1])) / 2 + 0.05; zl, zr = (znb_[side], z) if side > 0 else (z, znb_[side])
                        pal_ = P['FOOTWAY'] if 7 <= t_ <= 10 or 7 <= ty <= 10 else P['ASPH'] if t_ <= 6 or ty <= 6 else P['CONCRETE']
                        strip(M, 0, q[r0:r1] + n[r0:r1] * side * (hw + w_ - 0.05), (z[r0:r1] + znb_[side][r0:r1]) / 2, w_, pal_, widen=False, zl=zl[r0:r1], zr=zr[r0:r1], extra_z=-0.01); self.stats['bridge_fill_m'] += round(float(sq[r1 - 1] - sq[r0]))
                for a_, b_ in [(i0 + r0, i0 + r1 - 1) for i0, i1 in self.runs(high) for r0, r1 in self.runs_bool(lead_[i0:i1 + 1])]:
                    if b_ - a_ < 1: continue
                    mid = (lo_[a_:b_ + 1] + hi_[a_:b_ + 1]) / 2; nn = n[a_:b_ + 1]; qq, zz, ss = q[a_:b_ + 1] + nn * mid[:, None], ez_[0][a_:b_ + 1], sq[a_:b_ + 1]; up_s = {d_: ez_[d_][a_:b_ + 1] - zz for d_ in (1, -1)}; top_ = max(0.0, float(np.median(np.maximum(up_s[1], up_s[-1]))))   # the axis of the whole bridge
                    wide = float(np.median(hi_[a_:b_ + 1] - lo_[a_:b_ + 1])) / 2; W = wide + (0.15 if rail else 0.0)                         # deck edge (inner face of the edge beam)
                    if wide > hw + .1: self.stats['bridge_joined'] += 1
                    lay = zg[a_:b_ + 1]; zmx = float((zz - lay).max()); arch = self.arch_at(*qq[len(qq) // 2]) if ty else None; arch = arch if arch and zmx > 1.8 and (arch[0] or zmx < 25) and (zmx < 90) else None; mat = {'m': 'stone'} if arch and arch[0] else {}
                    P3 = lambda off, dz: np.column_stack([qq + nn * off, zz + dz])
                    if kind == 'B' and not arch:
                        # steel plate girders under the track, deck plate with steel walkway edges
                        g = num(c['gauge']); g = g / 1000.0 if g and g > 300 else 1.435
                        Dg = float(np.clip(Lc / 14.0, 1.0, 2.2))
                        kit.add('deck', style='steel', pts=P3(0.0, 0.0), hw=W + 0.3, d=0.5, eb=0.06, bt=0.15)
                        for side in (1, -1):
                            kit.add('girder', pts=P3(side * max(g / 2 + 0.25, wide * .55), -0.45), d=Dg)
                            kit.add('railing', pts=P3(side * (W + 0.25), 0.15 + up_s[side]), h=RH)
                        DS = 0.5 + Dg; WE = W + 0.3; TOP = 0.15
                    else:
                        kit.add('deck', style='conc', pts=P3(0.0, 0.0), hw=W, d=0.5 if arch else D, eb=EB, bt=BT + top_, **mat)
                        scr = np.zeros(len(qq), bool)
                        for sc, cx, sa, pt in crosses:
                            if cx['ty'] >= 11 and cx.get('elec'): scr |= np.abs(ss - sc) < (cx['w'] / 2 + 3.0) / sa
                        for side in (1, -1):
                            rl = P3(side * (W + EB / 2), BT + up_s[side])
                            for r0, r1 in self.runs_bool(~scr):
                                if r1 - r0 >= 2: kit.add('railing', pts=rl[r0:r1], h=RH)
                            for r0, r1 in self.runs_bool(scr):
                                if r1 - r0 >= 2: kit.add('screen', pts=rl[r0:r1], h=2.0)
                        DS = D + 0.12; WE = W + EB; TOP = BT
                    # abutments and short wing walls at both run ends
                    for e, sg in ((0, -1), (len(qq) - 1, 1)):
                        t = (qq[min(e + 1, len(qq) - 1)] - qq[max(e - 1, 0)]); t = t / max(np.linalg.norm(t), 1e-6) * sg   # outward
                        Pe = qq[e]; ze = zz[e]; nE = np.array([-t[1], t[0]])
                        Fa, Fb = Pe + nE * (WE + 0.25), Pe - nE * (WE + 0.25)
                        kit.add('abut', a=Fa, b=Fb, za=ze - DS, zb=ze - DS, ga=float(self.zg(np.array([Fa[0]]), np.array([Fa[1]]))[0]),
                                gb=float(self.zg(np.array([Fb[0]]), np.array([Fb[1]]))[0]), out=-t, t=1.0, **mat)
                        for side in (1, -1):
                            L_w = float(np.clip((ze - DS - float(self.zg(np.array([Pe[0]]), np.array([Pe[1]]))[0])) * 0.9, 1.5, 5.0))
                            wl_ = np.array([Pe + nE * side * (WE - 0.2) + t * d for d in np.linspace(0.0, L_w, 4)])
                            gw = self.zg(wl_[:, 0], wl_[:, 1]); fr = np.linspace(0, 1, 4)
                            top = np.maximum(ze + TOP + (gw[-1] + 0.3 - ze - TOP) * fr, gw + 0.3)
                            kit.add('wing', pts=wl_, top=top, g=gw, t=0.4, **mat)
                    # piers: spans <= 25 m where the deck is > 3 m up, kept >= 1.2 m clear of every lower way
                    Lr = ss[-1] - ss[0]
                    if arch:   # masonry: walls with round openings from abutment to abutment, solid piers
                        hgt = float(np.percentile(zz - lay, 85)); one = not arch[0] and Lr < 70; want = float(np.clip(hgt * 3.2, 5.0, 20.0 if rail else 30.0)); n0 = 1 if one or Lr < want * 1.35 else max(1, round(Lr / want))
                        hit = lambda k: sum(any(abs(ss[0] + j * Lr / k - sc) < (cx['w'] / 2 + 1.6) / sa for sc, cx, sa, pt in crosses) for j in range(1, k)); nsp = min((k for k in (n0, n0 + 1, n0 - 1, n0 + 2) if k >= 1), key=lambda k: (hit(k), abs(k - n0)))
                        tp = float(np.clip(Lr / nsp * .13, 0.9, 3.6)); kit.add('arch', pts=P3(0.0, -0.45), hw=W + EB - 0.1, g=self.zg(qq[:, 0], qq[:, 1]), sp=np.array([[j * Lr / nsp + (tp / 2 if j else 0.6), (j + 1) * Lr / nsp - (tp / 2 if j < nsp - 1 else 0.6)] for j in range(nsp)]), **mat); self.stats['bridge_arches'] += nsp
                    elif Lr > 26 and (zz - zg[a_:b_ + 1]).max() > 3.0:
                        up_ = float(np.percentile(zz - zg[a_:b_ + 1], 80)); span = float(np.clip(up_ * (1.3 if rail else 1.9), 25.0, 60.0 if rail else 110.0))   # the higher the bridge, the wider its spans
                        nsp = int(math.ceil(Lr / span)); cand = [ss[0] + j * Lr / nsp for j in range(1, nsp)]
                        cs = sorted((sc, (cx['w'] / 2 + 1.2) / sa + 0.6) for sc, cx, sa, pt in crosses)
                        for (s1, r1), (s2, r2) in zip(cs, cs[1:]):
                            if s2 - s1 > r1 + r2 + 1.0 and (s2 - r2) - (s1 + r1) < 14: cand.append((s1 + r1 + s2 - r2) / 2)   # median pier
                        piers = []
                        for sp in sorted(cand):
                            for sc, rr in cs:
                                if abs(sp - sc) < rr: sp = sc + (rr if sp >= sc else -rr)
                            if ss[0] + 4 < sp < ss[-1] - 4 and all(abs(sp - o) > 6 for o in piers) and all(abs(sp - sc) >= rr - 1e-6 for sc, rr in cs): piers.append(sp)
                        for sp in piers:
                            if self.bld_pad is not None:   # not through a house: beside it, or none
                                free = next((sp + o for o in (0, 3, -3, 6, -6, 9, -9) if ss[0] + 3 < sp + o < ss[-1] - 3 and all(abs(sp + o - sc) >= rr - 1e-6 for sc, rr in cs) and not self.bld_pad.intersects(Point(np.interp(sp + o, ss, qq[:, 0]), np.interp(sp + o, ss, qq[:, 1])).buffer(min(WE, 2.5)))), None)
                                if free is None: self.stats['pier_in_house'] += 1; continue
                                sp = free
                            Pp = np.array([np.interp(sp, ss, qq[:, 0]), np.interp(sp, ss, qq[:, 1])]); zp_ = float(np.interp(sp, ss, zz))
                            i = int(np.clip(np.searchsorted(ss, sp), 1, len(ss) - 1)); t = qq[i] - qq[i - 1]; t = t / max(np.linalg.norm(t), 1e-6)
                            kit.add('pier', c=Pp, ax=t, w=WE * (0.75 if kind != 'B' else 0.6), t=0.8 if kind != 'B' else 1.4,
                                    g=float(self.zg(np.array([Pp[0]]), np.array([Pp[1]]))[0]), z1=zp_ - DS)
                            self.stats['bridge_piers'] += 1
                    # deck shadow boxes (<= 30 m pieces) where something can be under the deck
                    if (zz - zg[a_:b_ + 1]).max() > 2.5:
                        npc = int(math.ceil(Lr / 30.0)) or 1
                        for j in range(npc):
                            s0_, s1_ = ss[0] + Lr * j / npc, ss[0] + Lr * (j + 1) / npc
                            A0 = np.array([np.interp(s0_, ss, qq[:, 0]), np.interp(s0_, ss, qq[:, 1])]); A1 = np.array([np.interp(s1_, ss, qq[:, 0]), np.interp(s1_, ss, qq[:, 1])])
                            Cm = (A0 + A1) / 2; dv = A1 - A0; zm = float(np.interp((s0_ + s1_) / 2, ss, zz))
                            self.decks.append([round(float(Cm[0]), 2), round(float(Cm[1]), 2), round(math.atan2(dv[1], dv[0]), 4), round(float(np.linalg.norm(dv)) / 2, 2),
                                               round(WE, 2), round(zm - DS, 2), round(zm + BT, 2)])
                self.stats['bridge_m'] += polyline_len(q)
            M.struct = False
            if kit.parts: self.bridges.append(kit.out())
            self.stats['bridges'] += 1

    @staticmethod
    def runs(mask, min_len=2, gap=1):
        out = []; i = 0; n = len(mask)
        while i < n:
            if mask[i]:
                j = i
                while j + 1 < n and (mask[j + 1] or (j + 2 < n and mask[j + 2] and gap)): j += 1
                if j - i + 1 >= min_len: out.append((i, j))
                i = j + 1
            else: i += 1
        return out

    # ------------------------------------------------ markings
    def edges_by_way(self):
        """graph edges of motor roads in ground state, as (wid, polyline (n,2), node ids a,b) in tile coords (+margin)."""
        res = []
        for wid, c in self.cls.items():
            if c['ty'] > 5: continue
            tags, ids, p = self.ways[wid]; ids = ids.tolist()
            cut = [0] + [i for i in range(1, len(ids) - 1) if self.cnt[ids[i]] >= 2] + [len(ids) - 1]
            for k in range(len(cut) - 1):
                i0, i1 = cut[k], cut[k + 1]
                res.append((wid, p[i0:i1 + 1], ids[i0], ids[i1]))
        return res

    def build_markings(self):
        for wid, pl, a, b in self.edges_by_way():
            c = self.cls[wid]; ty = c['ty']
            if c['s'] != 'A' or c['fl'] & 2: continue
            L = polyline_len(pl)
            ta = (9.0 if self.cnt[a] >= 3 else 0.0) + (3.0 if a in self.tagf else 0); tb = (9.0 if self.cnt[b] >= 3 else 0.0) + (3.0 if b in self.tagf else 0)
            # [roads r4] no marking runs into a type change (road -> path / other surface): stop 4 m before it
            def tchange(nid):
                o_ = [self.cls[w2] for w2, _ in self.node_ways.get(nid, []) if w2 != wid and w2 in self.cls]
                return self.cnt[nid] == 2 and any(x['ty'] != ty or x['s'] != c['s'] for x in o_)
            if tchange(a): ta = max(ta, 4.0)
            if tchange(b): tb = max(tb, 4.0)
            if L - ta - tb < 4: continue
            q = substring(pl, ta, L - tb)
            if q is None: continue
            for qq in self.clip_line(q):
                qq = resample(qq, 4.0)
                z = self.way_z(wid, qq)
                n = normals(qq)
                hw = c['w'] / 2
                two_way = not c['ow']
                if ty == 0:
                    lanes = max(1, c['lanes'] or 2)
                    lw = (c['w'] - 3.0) / lanes
                    for side in (1, -1):   # edge lines
                        o = qq + n * (side * (hw - (0.5 if side > 0 else 2.6)))
                        strip(self.mesh, 2, o, z, 0.1, P['WHITE'], widen=False)
                    for k in range(1, lanes):
                        o = qq + n * (hw - 0.5 - k * lw)
                        strip(self.mesh, 2, o, z, 0.08, P['WHITE_DASH'], widen=False)
                    continue
                if two_way and ty <= 3 or (R8 and ty == 4 and c['lanes'] >= 2 and self.ways[wid][0].get('lanes')):   # [roads r9, Alain] side streets: no markings
                    # SN 640 850 style: dashed guide line (Leitlinie), solid safety line (Sicherheitslinie) where the
                    # curve radius drops under ~90 m (no overtaking sight); runs shorter than 20 m stay dashed
                    sl = cumlen(qq); hd = np.unwrap(np.arctan2(np.diff(qq[:, 1]), np.diff(qq[:, 0])))
                    hv = np.concatenate([[hd[0]], hd]) if len(hd) else np.zeros(len(qq))
                    solid = np.zeros(len(qq), bool)
                    for i in range(len(qq)):
                        j0 = np.searchsorted(sl, sl[i] - 12); j1 = min(np.searchsorted(sl, sl[i] + 12), len(qq) - 1)
                        if sl[j1] - sl[j0] > 6 and abs(hv[j1] - hv[j0]) / (sl[j1] - sl[j0]) > 1 / 90: solid[i] = True
                    cuts = [0] + [i for i in range(1, len(qq)) if solid[i] != solid[i - 1]] + [len(qq) - 1]
                    for a0, a1 in zip(cuts[:-1], cuts[1:]):
                        if a1 - a0 < 1: continue
                        run_solid = solid[a0] and sl[a1] - sl[a0] >= 20
                        strip(self.mesh, 2, qq[a0:a1 + 1], z[a0:a1 + 1], 0.07, P['WHITE'] if run_solid else P['WHITE_DASH'], widen=False, u0=sl[a0])
                elif c['ow'] and c['lanes'] >= 2 and ty <= 3:
                    lw = c['w'] / c['lanes']
                    for k in range(1, c['lanes']):
                        o = qq + n * (hw - k * lw); strip(self.mesh, 2, o, z, 0.07, P['WHITE_DASH'], widen=False)
                if (ty <= 3 if not R8 else ty <= 2) and c['w'] >= 6.0:   # [roads r9] edge lines on every main road >= 6 m
                    for side in (1, -1):
                        o = qq + n * (side * (hw - 0.35)); strip(self.mesh, 2, o, z, 0.06, P['WHITE'], widen=False)
                self.parking_lanes(wid, c, qq, z, n, hw)
                self.stats['marking_m'] += polyline_len(qq)
            self.turn_arrows(wid, c, pl, a, b)

    def parking_lanes(self, wid, c, qq, z, n, hw):
        """on-street parking bays from parking:{left,right,both}(:orientation) or the older parking:lane:* tags.
        Colour per Swiss practice: blue = disc zone, yellow = reserved/private, white = free or paid."""
        t = self.ways[wid][0]
        for side, key in ((1, 'left'), (-1, 'right')):
            v = t.get(f'parking:{key}') or t.get('parking:both') or t.get(f'parking:lane:{key}') or t.get('parking:lane:both')
            if v not in ('lane', 'parallel', 'diagonal', 'perpendicular', 'marked', 'yes'): continue
            ori = t.get(f'parking:{key}:orientation') or t.get('parking:both:orientation') or (v if v in ('parallel', 'diagonal', 'perpendicular') else 'parallel')
            alltags = ' '.join(f'{k}={x}' for k, x in t.items() if k.startswith('parking'))
            pal = P['PARK_BLUE'] if ('disc' in alltags or 'blue' in alltags) else P['PARK_YELLOW'] if any(w in alltags for w in ('private', 'residents', 'customers', 'delivery')) else P['PARK_WHITE']
            depth = 2.0 if ori == 'parallel' else 4.8
            o = qq + n * (side * (hw - depth / 2 - 0.1))
            strip(self.mesh, 2, o, z, depth / 2, pal, widen=False, u0=0.0 if ori == 'parallel' else 0.0)
            self.stats['parking_lane_m'] += polyline_len(qq)

    def turn_arrows(self, wid, c, pl, a, b):
        """painted lane arrows from turn:lanes(:forward/:backward), 14 m before the junction the lane leads to."""
        t = self.ways[wid][0]
        if c['ty'] > 4 or c['s'] != 'A': return
        L = polyline_len(pl)
        for key, toward_b in (('turn:lanes', True), ('turn:lanes:forward', True), ('turn:lanes:backward', False)):
            v = t.get(key)
            if not v or (key == 'turn:lanes' and not c['ow']): continue
            if c['rev'] and key == 'turn:lanes': toward_b = False
            end = b if toward_b else a
            if self.cnt.get(end, 0) < 3 or L < 22: continue
            lanes = v.split('|'); nl = len(lanes)
            s0 = L - 16 if toward_b else 16
            q = substring(pl, max(s0 - 2.5, 0), min(s0 + 2.5, L))
            if q is None: continue
            if not toward_b: q = q[::-1]
            n = normals(q); hw = c['w'] / 2
            # lanes of this direction: the whole width if one-way, else the right half
            x0, x1 = (-hw, hw) if c['ow'] else (-hw, 0.0)
            lw = (x1 - x0) / nl
            for k, lt in enumerate(lanes):    # OSM lists lanes left to right; our offsets: +n = left
                lt = lt or 'through'; off = x1 - (k + 0.5) * lw
                lft, rgt, thr = 'left' in lt, 'right' in lt, ('through' in lt or lt == 'none')
                pal = (P['ARROW_LR'] if lft and rgt else P['ARROW_LT'] if lft and thr else P['ARROW_RT'] if rgt and thr
                       else P['ARROW_L'] if lft else P['ARROW_R'] if rgt else P['ARROW_T'])
                o = q + n * off
                if not all(self.inside(*p) for p in o): continue
                strip(self.mesh, 2, o, self.way_z(wid, o), min(0.75, lw / 2 - 0.2), pal, widen=False)
                self.stats['arrows'] += 1

    # ------------------------------------------------ building footprints (obstacles): AV cadastre + swisstopo base.vt
    def load_buildings(self):
        """self.bld_in: footprints inset 0.15 m (roads/paths are cut by it); self.bld_pad: grown 0.4 m (no furniture inside).
        Sources via forest_bldg (geodienste AV 'Gebaeude' where the canton is free, swissTLM3D vector tiles everywhere);
        raw rings cached per tile in BLD_CACHE. None when no footprints could be read."""
        self.bld_in = self.bld_pad = None
        if os.environ.get('SWISS_ROADS_NOBLD'): return
        fn = os.path.join(BLD_CACHE, f'{self.tile}.pkl') if BLD_CACHE else None
        rings = None
        if fn and os.path.exists(fn): rings = pickle.load(open(fn, 'rb'))
        if rings is None:
            try:
                import forest_bldg
                sess = requests.Session(); sess.headers['User-Agent'] = 'swiss3d-roads/1.0'
                rings = [r for r, ext in forest_bldg.av_polys(self.E0, self.N0, sess) if ext] + [r for r, ext in forest_bldg.vt_polys(self.E0, self.N0, sess) if ext]
            except Exception as e:
                print('buildings', self.tile, e); rings = []
            if fn: os.makedirs(BLD_CACHE, exist_ok=True); pickle.dump(rings, open(fn, 'wb'))
        polys = []
        for r in rings:
            if len(r) < 4: continue
            g = Polygon(np.asarray(r)[:, :2] - [self.E0, self.N0]).buffer(0)
            if g.area > 4: polys.append(g)
        if not polys: return
        self.bld_pts = np.array([[g.centroid.x, g.centroid.y] for g in polys])   # [roads r5] street kit v2: built-up test (roads_kit.py)
        u = unary_union(polys)
        self.bld_in = u.buffer(-0.15, quad_segs=1); self.bld_pad = u.buffer(0.4, quad_segs=1)
        shapely.prepare(self.bld_in); shapely.prepare(self.bld_pad)
        self.stats['bldg'] = len(polys)

    # ------------------------------------------------ furniture
    # min spacing to any earlier item (m): cars are 4.5 x 1.8, poles ~0.3
    def add_f(self, kind, x, y, yaw, variant=0, extra=0, z=None):
        if not self.inside(x, y): return
        car = kind == K['CAR']
        if self.bld_pad is not None and self.bld_pad.contains(Point(x, y)):
            self.stats['furn_drop_bldg'] += 1; return
        if getattr(self, 'rail_pad', 0) == 0:     # track beds (ballast + 0.4 m) and underpass decks: nothing stands there
            g = [LineString(self.ways[w][2]).buffer(c['w'] / 2 + 0.4, quad_segs=2) for w, c in self.cls.items() if c['ty'] >= 11 and not c['fl'] & 2 and len(self.ways[w][2]) > 1]
            g += [U['foot'] for U in getattr(self, 'underplans', [])]
            self.rail_pad = unary_union(g) if g else None
            if self.rail_pad is not None: shapely.prepare(self.rail_pad)
        if self.rail_pad is not None and self.rail_pad.contains(Point(x, y)):
            self.stats['furn_drop_rail'] += 1; return
        # poles never stand in the carriageway: push them out to the edge + 0.5 m
        if kind in (K['SIGNAL'], K['STOP'], K['GIVEWAY'], K['LAMP'], K['BUSSTOP'], K['LEVELX'], K['GUIDEPOST'], K['PRIORITY'], K['SHELTER']) and getattr(self, 'carriage', None) is not None and self.carriage.contains(Point(x, y)):
            from shapely.ops import nearest_points
            e = nearest_points(self.carriage.boundary, Point(x, y))[0]
            v = np.array([e.x - x, e.y - y]); L = np.linalg.norm(v)
            if L < 3.0:
                x, y = e.x + v[0] / max(L, 1e-6) * 0.5, e.y + v[1] / max(L, 1e-6) * 0.5; z = None; self.stats['furn_moved_off_road'] += 1
        for k, _, fx, fy, _, _, _ in self.furn:
            dmin = 2.6 if (car and k == K['CAR']) else 2.2 if (car or k == K['CAR']) else 0.7
            if car and k == K['CAR']: continue          # parking rows are laid out without overlap
            if abs(fx - x) < dmin and abs(fy - y) < dmin and math.hypot(fx - x, fy - y) < dmin:
                self.stats['furn_drop_overlap'] += 1; return
        if z is None: z = float(self.zg(np.array([x]), np.array([y]))[0])
        self.furn.append((kind, variant, x, y, z, yaw, extra))

    def road_dir_at(self, nid):
        """[(wid, unit dir of travel toward node, half width, cls)] for every motor-road approach of node nid."""
        out = []
        for wid, i in self.node_ways.get(nid, []):
            c = self.cls[wid]
            if c['ty'] > 6: continue
            p = self.ways[wid][2]
            for j, sign in ((i - 1, 1), (i + 1, -1)):
                if 0 <= j < len(p):
                    d = p[i] - p[j]; L = math.hypot(*d)
                    if L < 1e-3: continue
                    # one-way: only the approach in the way's direction (forward = from i-1)
                    if c['ow'] and ((sign < 0) != c['rev']): continue
                    out.append((wid, d / L, c['w'] / 2, c, sign))
        return out

    def build_furniture(self):
        tf = self.tagf
        lamp_nodes = 0
        for nid, (tags, x, y) in self.nodes.items():
            if not self.inside(x, y): continue
            h = tags.get('highway'); f = tf.get(nid, 0)
            on_road = nid in self.node_ways
            if f & 1:   # traffic signals: one pole per approach, right-hand side, set back 2 m
                dirn = tags.get('traffic_signals:direction', tags.get('direction', ''))
                for wid, d, hw, c, sign in self.road_dir_at(nid):
                    if dirn == 'forward' and sign < 0: continue
                    if dirn == 'backward' and sign > 0: continue
                    r = np.array([d[1], -d[0]])
                    px, py = np.array([x, y]) - d * 2.0 + r * (hw + 0.6)
                    self.add_f(K['SIGNAL'], px, py, math.atan2(-d[1], -d[0]), variant=1 if c['ty'] <= 2 else 0)
                    sx = np.array([x, y]) - d * 3.0
                    self.stop_bar(wid, sx, d, hw, P['WHITE'])
            if f & 6:   # stop / give way
                apps = self.sign_approaches(nid, tags)
                for wid, d, hw, c in apps:
                    r = np.array([d[1], -d[0]])
                    px, py = np.array([x, y]) + r * (hw + 0.7)
                    self.add_f(K['STOP'] if f & 2 else K['GIVEWAY'], px, py, math.atan2(-d[1], -d[0]))
                    self.stop_bar(wid, np.array([x, y]) + d * 0.5, d, hw, P['WHITE'] if f & 2 else P['WHITE_DASH_SHORT'])
                    if f & 2 and c['s'] == 'A': self.road_text(wid, np.array([x, y]) - d * 2.2, d, hw, P['TEXT_STOP'], 4)
            if f & 8:   # marked crossing: Swiss yellow zebra across the motor road through the node
                for wid, i in self.node_ways.get(nid, []):
                    c = self.cls[wid]
                    if c['ty'] > 5 or c['s'] != 'A': continue
                    p = self.ways[wid][2]
                    j0, j1 = max(i - 1, 0), min(i + 1, len(p) - 1)
                    d = p[j1] - p[j0]; L = math.hypot(*d)
                    if L < 1e-3: continue
                    d = d / L; n = np.array([-d[1], d[0]]); hw = c['w'] / 2
                    q = np.array([[x, y]]) + np.outer(np.linspace(-hw + 0.2, hw - 0.2, max(2, int(c['w'] / 1.5) + 1)), n)
                    q = resample(q, 1.0)
                    z = self.way_z(wid, q)
                    strip(self.mesh, 1, q, z, 2.0, P['YELLOW_ZEBRA'], widen=False)
                    self.stats['zebra'] += 1
                    break
            if f & 64:   # level crossing: St Andrew's crosses on the right of each approach
                for wid, d, hw, c, sign in self.road_dir_at(nid):
                    r = np.array([d[1], -d[0]])
                    px, py = np.array([x, y]) - d * 4.0 + r * (hw + 0.8)
                    self.add_f(K['LEVELX'], px, py, math.atan2(-d[1], -d[0]))
            if h == 'street_lamp':
                yaw = self.yaw_to_road(x, y)
                self.add_f(K['LAMP'], x, y, yaw); lamp_nodes += 1
            if h == 'bus_stop' or (tags.get('public_transport') == 'platform' and tags.get('bus') == 'yes'):
                # [roads r5, Alain "so many bus stops"] one plate per real platform: OSM platform / bus_stop nodes only (never
                # stop_position), snapped to the kerb of the nearest motor road (+0.9 m); nodes > 15 m from any road are skipped
                # (logged); the same name (or local_ref) within 25 m on the same side of the road is one plate
                if tags.get('public_transport') == 'stop_position' and h != 'bus_stop': continue
                if self._generic_stop(nid, x, y, tags.get('name', '')): self.stats['busstop_generic_skipped'] += 1; continue
                if self.nearest_road(x, y, R=15.0) is None:
                    self.stats['busstop_far_skipped'] += 1; print('bus stop > 15 m from a road, skipped:', nid, tags.get('name', '')); continue
                rx, ry, yaw, hw = self.road_edge(x, y)
                nm_ = tags.get('local_ref') or tags.get('name', '')
                if any(st_['name'] == tags.get('name', '') and (not tags.get('local_ref') or st_.get('lref') == tags.get('local_ref')) and math.hypot(st_['x'] - rx, st_['y'] - ry) < 25
                       and math.cos(st_['yaw'] - math.pi / 2 - yaw) > 0 for st_ in self.stops): continue
                if rx is not None:
                    n0 = len(self.furn); self.add_f(K['BUSSTOP'], rx, ry, yaw + math.pi / 2)   # [roads r5, Alain] kit -s (bent top, name plate) toward the road: plate across the road, readable both ways; timetable faces +s
                    if len(self.furn) > n0: rx, ry = self.furn[-1][2], self.furn[-1][3]   # where the post really stands
                    else: continue
                    self.stops.append({'x': round(float(rx), 2), 'y': round(float(ry), 2), 'yaw': round(float(yaw + math.pi / 2), 3), 'name': tags.get('name', ''), 'op': tags.get('operator', ''), 'shelter': tags.get('shelter') == 'yes', 'nid': int(nid), **({'lref': tags['local_ref']} if tags.get('local_ref') else {})})   # no ground marking in CH
                    # [roads r5] the waiting area: an 8 x 1.8 m paved platform along the kerb under the plate (no stop in a meadow)
                    nb_ = self.nearest_road(rx, ry) if nid not in getattr(self, '_bus_grouped', ()) else None   # [roads r6] bus stations: paved island instead
                    if nb_:
                        t_ = np.array([-math.sin(yaw), math.cos(yaw)]); f_ = np.array([math.cos(yaw), math.sin(yaw)])
                        qp_ = np.array([rx, ry]) + f_ * 0.25 + np.outer(np.linspace(-4.0, 4.0, 9), t_)
                        strip(self.mesh, 1, qp_, self.way_z(nb_[1], qp_), 0.95, P['PAVING'], widen=False, extra_z=0.1)
                        self.stats['bus_platform'] += 1
                    if tags.get('shelter') == 'yes':
                        bx, by = rx - math.cos(yaw) * 1.6, ry - math.sin(yaw) * 1.6
                        self.add_f(K['SHELTER'], bx, by, yaw)
            if tags.get('information') == 'guidepost':
                self.add_f(K['GUIDEPOST'], x, y, self.yaw_to_road(x, y, kinds=(6, 7, 8, 9, 10, 4, 5)), variant=int(rng(nid).integers(0, 4)))
            if tags.get('amenity') == 'bench':
                self.add_f(K['BENCH'], x, y, self.bench_yaw(x, y), variant=1 if tags.get('backrest') != 'no' else 0)
            if tags.get('barrier') == 'bollard':
                self.add_f(K['BOLLARD'], x, y, 0)
        self.hiking_posts()   # [roads r6, Alain c6]
        self.track_pads()     # [trample, Alain] farm tracks never just stop in a meadow
        self.place_guideposts()   # [r6, Alain] signposts on open ground beside the path, never against a facade
        # lit roads without mapped lamps: one lamp every ~32 m on alternating sides (stylised, from lit=yes)
        if lamp_nodes < 8:
            for wid, c in self.cls.items():
                if not c['fl'] & 4 or c['fl'] & 3 or c['ty'] > 5 and c['ty'] != 8: continue
                for q in self.clip_line(self.ways[wid][2]):
                    L = polyline_len(q)
                    if L < 10: continue
                    s = cumlen(q); n = normals(q)
                    k = 0
                    for t in np.arange(6.0 + (wid % 7), L, 32.0):
                        i = int(np.clip(np.searchsorted(s, t) - 1, 0, len(q) - 2)); f = (t - s[i]) / max(s[i + 1] - s[i], 1e-6)
                        cpt = q[i] + (q[i + 1] - q[i]) * f; side = 1 if (k % 2 == 0 or c['ty'] >= 4) else -1
                        off = c['w'] / 2 + (2.3 if c['fl'] & (16 if side > 0 else 32) else 0.7)
                        pt = cpt + n[i] * side * off
                        if self.taken is not None and self.taken.contains(Point(*pt)): k += 1; continue
                        self.add_f(K['LAMP'], pt[0], pt[1], math.atan2(-n[i, 1] * side, -n[i, 0] * side)); k += 1
        self.bus_shelters()   # [roads r6]
        self.stats['furn'] = len(self.furn)

    def place_guideposts(self, clear=1.5):
        """[r6, Alain] every yellow hiking signpost (mapped or generated) stands on open ground beside its path, >= 1.5 m from
        buildings, on the side of the path away from them, its plates facing the path (readable from it, fingers along it).
        Too close: slide along the path up to 8 m to the first clear spot; none: keep the best one found."""
        if self.bld_in is None: return
        n_mv = 0
        for i, f in enumerate(self.furn):
            k, v, x, y, z, yaw, ex = f
            if k != K['GUIDEPOST']: continue
            b = self.nearest_road(x, y, kinds=(6, 7, 8, 9, 10, 4, 5), R=15.0)
            if not b: continue
            ln = b[2]; s0 = ln.project(Point(x, y)); hw = self.cls[b[1]]['w'] / 2
            best = None
            for ds in (0, 2, -2, 4, -4, 6, -6, 8, -8):
                s_ = min(max(s0 + ds, 0.0), ln.length); P = ln.interpolate(s_); P2 = ln.interpolate(min(s_ + 0.5, ln.length)); P1 = ln.interpolate(max(s_ - 0.5, 0.0))
                t = np.array([P2.x - P1.x, P2.y - P1.y]); t /= max(np.hypot(*t), 1e-6); nrm = np.array([-t[1], t[0]])
                for side in (1, -1):
                    q = np.array([P.x, P.y]) + nrm * side * (hw + 0.6)
                    if getattr(self, 'carriage', None) is not None and self.carriage.contains(Point(*q)): continue
                    d = self.bld_in.distance(Point(*q))
                    sc = min(d, 6.0) - 0.05 * abs(ds)
                    if best is None or sc > best[0]: best = (sc, q, np.array([P.x, P.y]))
                if best and best[0] >= clear and (abs(ds) == 0 or best[0] >= clear): break
            if best is None: continue
            q, P = best[1], best[2]
            if math.hypot(q[0] - x, q[1] - y) > 0.3 or self.bld_in.distance(Point(x, y)) < clear:
                x, y = float(q[0]), float(q[1]); n_mv += 1
            yaw = math.atan2(P[1] - y, P[0] - x)   # face the path
            self.furn[i] = (k, v, x, y, float(self.zg(np.array([x]), np.array([y]))[0]), yaw, ex)
            # [r7, Alain] one yellow arrow per path branch, pointing along it: the nearest junction (<= 15 m) gives the branch
            # directions, else the two directions along the path. Emitted as a runtime sign (s-file 'ts', textatlas.js:
            # post + hike_arrow plates turned by dyaw); the instanced record is dropped below.
            jn = None
            for nid in set(int(n) for n in self.ways[b[1]][1].tolist()):
                if self.cnt.get(nid, 0) >= 2 and nid in self.node_pos:
                    dd = math.hypot(self.node_pos[nid][0] - P[0], self.node_pos[nid][1] - P[1])
                    if dd <= 15 and (jn is None or dd < jn[0]): jn = (dd, nid)
            angs = []
            if jn:
                J = self.node_pos[jn[1]]
                for w2, ii in self.node_ways.get(jn[1], []):
                    if w2 not in self.cls or self.cls[w2]['ty'] >= 11: continue
                    p2 = self.ways[w2][2]
                    for jj in (ii - 1, ii + 1):
                        if 0 <= jj < len(p2):
                            dv = p2[jj] - J
                            if np.hypot(*dv) > 0.1: angs.append(math.atan2(dv[1], dv[0]))
            if len(angs) < 2:
                tg = np.array([ln.interpolate(min(s0 + 1, ln.length)).x - ln.interpolate(max(s0 - 1, 0)).x, ln.interpolate(min(s0 + 1, ln.length)).y - ln.interpolate(max(s0 - 1, 0)).y])
                a0 = math.atan2(tg[1], tg[0]); angs = [a0, a0 + math.pi]
            uniq = []
            for a in angs:
                if all(abs((a - u + math.pi) % (2 * math.pi) - math.pi) > 0.35 for u in uniq): uniq.append(a)
            uniq = uniq[:4]
            pl = [{'part': 'sign_post', 'dy': 0, 'H': 2.45}] + [{'part': 'hike_arrow', 'dy': round(2.25 - 0.19 * j, 3), 'dyaw': round(a - yaw, 4)} for j, a in enumerate(uniq)]
            if not hasattr(self, 'gp_ts'): self.gp_ts = []
            self.gp_ts.append({'k': K['GUIDEPOST'], 'x': round(x, 2), 'y': round(y, 2), 'yaw': round(yaw, 4), 'p': pl})
            self.furn[i] = None
        self.furn = [f for f in self.furn if f is not None]
        self.stats['guidepost_moved'] = n_mv
        # [r7, Alain] road signs, too: >= 1.5 m clear of buildings, pushed out along the facade normal (away from the house,
        # never into the carriageway); if that fails within 2 m, the sign is dropped
        SIGNK = {K[n] for n in ('STOP', 'GIVEWAY', 'PRIORITY', 'SIGN', 'SIGNAL', 'LEVELX') if n in K}
        from shapely.ops import nearest_points
        keep = []; n_sm = n_sd = 0
        for f in self.furn:
            k, v, x, y, z, yaw, ex = f
            if k in SIGNK:
                d = self.bld_in.distance(Point(x, y))
                if d < clear:
                    e = nearest_points(self.bld_in, Point(x, y))[0]; vv = np.array([x - e.x, y - e.y]); L = np.hypot(*vv)
                    ok = False
                    if L > 1e-3:
                        for push in (0.5, 1.0, 1.5, 2.0):
                            q = np.array([x, y]) + vv / L * (clear - d + push - 0.5)
                            if self.bld_in.distance(Point(*q)) >= clear and not (getattr(self, 'carriage', None) is not None and self.carriage.contains(Point(*q))):
                                x, y = float(q[0]), float(q[1]); z = float(self.zg(np.array([x]), np.array([y]))[0]); ok = True; n_sm += 1; break
                    if not ok: n_sd += 1; continue
            keep.append((k, v, x, y, z, yaw, ex))
        self.furn = keep; self.stats['sign_moved_bldg'] = n_sm; self.stats['sign_dropped_bldg2'] = n_sd

    def track_pads(self):
        """[trample, Alain] a farm track whose end meets no other way ends in a small dirt parking / turning pad: centre 2.5 m
        past the end, heading along the track (tile-local x, y, dx, dy). The runtime wears it into the ground (roads.js mask)."""
        self.pk = []
        for wid, c in self.cls.items():
            if c['ty'] != 6: continue
            ids = self.ways[wid][1].tolist(); p = self.ways[wid][2]
            if len(ids) < 2 or ids[0] == ids[-1]: continue
            for i, j in ((0, 1), (len(ids) - 1, len(ids) - 2)):
                if self.cnt[ids[i]] != 1: continue
                x, y = float(p[i][0]), float(p[i][1]); dx, dy = x - float(p[j][0]), y - float(p[j][1]); L = max(math.hypot(dx, dy), 1e-3)
                cx, cy = x + dx / L * 2.5, y + dy / L * 2.5
                if self.inside(cx, cy): self.pk.append([round(cx, 1), round(cy, 1), round(dx / L, 3), round(dy / L, 3)])
        self.stats['track_pads'] = len(self.pk)

    def hiking_posts(self):
        """[roads r6, Alain c6 "path signs for hikers"] Swiss Wanderwege carry a yellow signpost at junctions: at every node where
        >= 3 trail ways meet (at least one path, no road above class 'service'), outside built-up areas, with no mapped
        guidepost within 120 m, one post 1.3 m into the widest gap between the ways, one arrow per way (max 4)."""
        gp = [(f[2], f[3]) for f in self.furn if f[0] == K['GUIDEPOST']]
        n0 = 0
        for nid, n in self.cnt.items():
            if n < 2: continue                     # a T junction counts 2 (the through way once): directions decide below
            ws = self.node_ways.get(nid, [])
            tys = [self.cls[w]['ty'] for w, _ in ws]
            if not any(t == 7 for t in tys) or any(t <= 4 or t >= 11 for t in tys): continue
            p = self.node_pos.get(nid)
            if p is None or not self.inside(*p): continue
            if any(math.hypot(gx - p[0], gy - p[1]) < 120 for gx, gy in gp): continue
            if self.bld_pad is not None and self.bld_pad.distance(Point(*p)) < 40: continue
            angs = []
            for w, i in ws:
                q = self.ways[w][2]
                for j in (i - 1, i + 1):
                    if 0 <= j < len(q): angs.append(math.atan2(q[j][1] - p[1], q[j][0] - p[0]))
            if len(angs) < 3: continue
            angs.sort(); gaps = [(angs[(k + 1) % len(angs)] - angs[k]) % (2 * math.pi) for k in range(len(angs))]
            k = int(np.argmax(gaps)); a = angs[k] + gaps[k] / 2
            x, y = p[0] + 1.3 * math.cos(a), p[1] + 1.3 * math.sin(a)
            nf = len(self.furn); self.add_f(K['GUIDEPOST'], x, y, a + math.pi, variant=min(4, len(angs)))
            if len(self.furn) > nf: gp.append((x, y)); n0 += 1
        self.stats['hiking_posts'] = n0

    def stop_bar(self, wid, at, d, hw, pal):
        r = np.array([d[1], -d[0]])
        q = np.array([at + r * 0.15, at + r * (hw - 0.2)])
        if not self.inside(*q[0]): return
        z = self.way_z(wid, q)
        strip(self.mesh, 1, q, z, 0.25, pal, widen=False)

    def road_text(self, wid, at, d, hw, pal, nchar):
        """text painted across the right-hand lane (glyphs drawn by the shader), read by drivers travelling along d."""
        r = np.array([d[1], -d[0]])
        lane = min(hw, 3.6)
        q = np.array([at + r * 0.25, at + r * (lane - 0.25)])
        if not all(self.inside(*p) for p in q): return
        strip(self.mesh, 2, q, self.way_z(wid, q), 1.3, pal, widen=False)

    def bus_marking(self, rx, ry, yaw):
        """yellow zigzag bay (12 m) along the kerb in front of a bus stop, with BUS written in the middle."""
        b = self.nearest_road(rx, ry)
        if not b: return
        d0, wid, ln = b; c = self.cls[wid]
        if c['s'] != 'A' or c['ty'] > 4: return
        sp = ln.project(Point(rx, ry)); hw = c['w'] / 2
        q = substring(np.asarray(ln.coords), max(sp - 7, 0), min(sp + 7, ln.length))
        if q is None or polyline_len(q) < 6: return
        q = resample(q, 2.0); n = normals(q)
        side = 1 if ((rx - q[len(q) // 2, 0]) * n[len(q) // 2, 0] + (ry - q[len(q) // 2, 1]) * n[len(q) // 2, 1]) > 0 else -1
        o = q + n * side * (hw - 1.05)
        if not all(self.inside(*p) for p in o): return
        z = self.way_z(wid, o)
        strip(self.mesh, 2, o, z, 0.95, P['BUS_ZIGZAG'], widen=False)
        self.stats['bus_bays'] += 1

    def sign_approaches(self, nid, tags):
        dirn = tags.get('direction', '')
        res = []
        if self.cnt.get(nid, 0) >= 3:   # sign mapped on the junction node: the lower-class approaches get it
            apps = self.road_dir_at(nid)
            if not apps: return []
            best = min(a[3]['ty'] for a in apps)
            return [(w, d, hw, c) for w, d, hw, c, s in apps if c['ty'] > best] or [(w, d, hw, c) for w, d, hw, c, s in apps]
        for wid, i in self.node_ways.get(nid, []):
            c = self.cls[wid]
            if c['ty'] > 6: continue
            ids, p = self.ways[wid][1].tolist(), self.ways[wid][2]
            if dirn in ('forward', 'backward'):
                j = i - 1 if dirn == 'forward' else i + 1
                if 0 <= j < len(p):
                    d = p[i] - p[j]; L = math.hypot(*d)
                    if L > 1e-3: res.append((wid, d / L, c['w'] / 2, c))
                continue
            # no direction: traffic faces the sign when heading to the nearer junction
            best = None
            for step in (1, -1):
                acc = 0.0; j = i
                while 0 <= j + step < len(p):
                    acc += math.hypot(*(p[j + step] - p[j])); j += step
                    if self.cnt[ids[j]] >= 2:
                        if best is None or acc < best[0]: best = (acc, step)
                        break
                    if acc > 60: break
            if best:
                j = i - best[1]
                if 0 <= j < len(p):
                    d = p[i] - p[j]; L = math.hypot(*d)
                    if L > 1e-3: res.append((wid, d / L, c['w'] / 2, c))
        return res

    def _generic_stop(self, nid, x, y, name):
        # [roads r5] a stop named like the terminal ("Grindelwald, Bahnhof") within 25 m of its lettered bays (".. Bahnhof A")
        # is the umbrella node, not a platform: no plate of its own
        if not hasattr(self, '_bus_nodes'):
            self._bus_nodes = [(nid_, x_, y_, re.sub(r'[^a-z0-9]+', ' ', t_.get('name', '').lower()).strip()) for nid_, (t_, x_, y_) in self.nodes.items()
                               if t_.get('highway') == 'bus_stop' or (t_.get('public_transport') == 'platform' and t_.get('bus') == 'yes')]
        k = re.sub(r'[^a-z0-9]+', ' ', name.lower()).strip()
        return bool(k) and any(n_ != nid and m_ != k and m_.startswith(k + ' ') and math.hypot(x_ - x, y_ - y) < 25 for n_, x_, y_, m_ in self._bus_nodes)

    def nearest_road(self, x, y, kinds=(0, 1, 2, 3, 4, 5), R=30.0):
        best = None
        pt = Point(x, y)
        for wid, c in self.cls.items():
            if c['ty'] not in kinds or c['fl'] & 2: continue
            p = self.ways[wid][2]
            if p[:, 0].max() < x - R or p[:, 0].min() > x + R or p[:, 1].max() < y - R or p[:, 1].min() > y + R: continue
            ln = LineString(p); d = ln.distance(pt)
            if d < R and (best is None or d < best[0]): best = (d, wid, ln)
        return best

    def bench_yaw(self, x, y, kinds=(4, 5, 6, 7, 8, 9)):
        """[roads r9, Alain "benches face the view with their back to the path"] the kit bench's sitter looks along +f (kit.json:
        bounds f -0.35 (backrest) .. +0.22, note 'sitter looks along +f'); yaw = +f. The r7 rule pointed +f AT the path (sitter
        looking at the path, back to the view). Now: +f away from the nearest path / road; only where that faces straight
        into a slope (ground 12 m ahead > 2.5 m above the seat, no view) the bench faces across the path instead.
        Old rule: env SWISS_ROADS_R8=1."""
        a = self.yaw_to_road(x, y, kinds=kinds)
        if R8: return a
        b = a + math.pi
        zf = lambda ang: float(self.zg(np.array([x + 12 * math.cos(ang)]), np.array([y + 12 * math.sin(ang)]))[0])
        z0 = float(self.zg(np.array([x]), np.array([y]))[0])
        if zf(b) - z0 > 2.5 and zf(a) < zf(b): self.stats['bench_face_path'] += 1; return a
        return b

    def yaw_to_road(self, x, y, kinds=(0, 1, 2, 3, 4, 5)):
        b = self.nearest_road(x, y, kinds)
        if not b: return 0.0
        q = b[2].interpolate(b[2].project(Point(x, y)))
        if b[0] < 0.05: return 0.0
        return math.atan2(q.y - y, q.x - x)

    def road_edge(self, x, y):
        """(x, y, yaw facing the road, hw) of the nearest motor-road edge point to (x, y)."""
        b = self.nearest_road(x, y)
        if not b: return x, y, 0.0, 0
        d, wid, ln = b; hw = self.cls[wid]['w'] / 2
        s = ln.project(Point(x, y)); q = ln.interpolate(s); q2 = ln.interpolate(min(s + 1, ln.length)); q1 = ln.interpolate(max(s - 1, 0))
        t = np.array([q2.x - q1.x, q2.y - q1.y]); t /= max(np.hypot(*t), 1e-6); n = np.array([-t[1], t[0]])
        side = np.sign((x - q.x) * n[0] + (y - q.y) * n[1]) or -1   # mapped side, default right
        if d < 0.5: side = -1
        pt = np.array([q.x, q.y]) + n * side * (hw + 0.9)
        return pt[0], pt[1], math.atan2(-n[1] * side, -n[0] * side), hw

    # ------------------------------------------------ parking: bay lines + parked cars (deterministic per lot)
    def build_parking(self):
        ncar = 0
        road_in = None
        if self.lots and self.road_area is not None:
            road_in = self.road_area.buffer(-0.5); shapely.prepare(road_in)
        for wid, g, tags in self.lots:
            gi = g.intersection(self.box)
            if gi.is_empty or gi.area < 30: continue
            mrr = g.minimum_rotated_rectangle
            c = np.asarray(mrr.exterior.coords)[:4]
            e1, e2 = c[1] - c[0], c[2] - c[1]
            ax = e1 if np.hypot(*e1) >= np.hypot(*e2) else e2
            ax = ax / np.hypot(*ax); ay = np.array([-ax[1], ax[0]])
            # lot frame
            pts = np.asarray(g.exterior.coords)
            u = pts @ ax; v = pts @ ay
            r = rng(wid); fill = 0.35 + 0.5 * r.random()
            cap = num(tags.get('capacity'))
            inner = g.buffer(-0.4); shapely.prepare(inner)
            row_period = 16.0   # bay 5 + aisle 6 + bay 5
            bays = []
            for v0 in np.arange(v.min() + 0.3, v.max() - 4.8, row_period):
                for vv, facing in ((v0, 1), (v0 + 11.0, -1)):
                    if vv + 5.0 > v.max() + 0.01: continue
                    for u0 in np.arange(u.min() + 0.3, u.max() - 2.4, 2.5):
                        cc = ax * (u0 + 1.25) + ay * (vv + 2.5)
                        bay = Polygon([ax * u0 + ay * vv, ax * (u0 + 2.5) + ay * vv, ax * (u0 + 2.5) + ay * (vv + 5), ax * u0 + ay * (vv + 5)])
                        if inner.contains(bay) and (road_in is None or not road_in.intersects(bay)):
                            bays.append((cc, u0, vv, facing))
            if cap: bays = bays[:int(cap)]
            for cc, u0, vv, facing in bays:
                # bay separator line
                a = ax * u0 + ay * vv; b = a + ay * 5.0
                q = resample(np.array([a, b]), 2.5)
                if self.inside(*a) and self.inside(*b):
                    strip(self.mesh, 2, q, self.zg(q[:, 0], q[:, 1]), 0.06, P['BAYLINE'], widen=False)
                if r.random() < fill and self.inside(*cc):
                    yaw = math.atan2(ay[1] * facing, ay[0] * facing)
                    self.add_f(K['CAR'], cc[0], cc[1], yaw, variant=int(r.integers(0, 5)) | (int(r.integers(0, 16)) << 3)); ncar += 1
        self.stats['parked_cars'] = ncar
        self.stats['lots'] = len(self.lots)

    # ------------------------------------------------ guard rails: OSM barrier=guard_rail + steep drops beside motor roads
    def build_guardrails(self):
        n_m = 0.0
        for wid, (tags, ids, p) in self.ways.items():
            if tags.get('barrier') != 'guard_rail': continue
            for q in self.clip_line(p):
                q = resample(q, 2.5); z = self.zg(q[:, 0], q[:, 1])
                self.rail_geom(q, z); n_m += polyline_len(q)
        osm_rails = n_m
        for wid, c in self.cls.items():
            if c['ty'] > 4 or c['fl'] & 3: continue   # through roads only; farm/service roads rarely have rails
            for q in self.clip_line(self.ways[wid][2], m=0):
                q = resample(q, 3.0)
                if len(q) < 4: continue
                n = normals(q); hw = c['w'] / 2
                zc = self.zg(q[:, 0], q[:, 1])
                for side, bit in ((1, 16), (-1, 32)):
                    if c['fl'] & bit: continue
                    o1 = q + n * side * (hw + 4.0); o2 = q + n * side * (hw + 8.0)
                    drop = zc - np.minimum(self.zg(o1[:, 0], o1[:, 1]), self.zg(o2[:, 0], o2[:, 1]) + 1.0)
                    steep = drop > (2.6 if c['ty'] <= 3 else 4.2)   # ~33 deg beside main roads, ~46 deg beside local roads
                    for a, b in self.runs(steep, min_len=4):
                        qq = q[a:b + 1] + n[a:b + 1] * side * (hw + 0.45)
                        if self.taken is not None and self.taken.buffer(-0.2).intersects(LineString(qq)):
                            # keep only the part outside other roads (junction mouths)
                            seg = LineString(qq).difference(self.taken.buffer(0.3))
                            parts = [np.asarray(s.coords) for s in (seg.geoms if hasattr(seg, 'geoms') else [seg]) if s.geom_type == 'LineString' and s.length > 6]
                        else:
                            parts = [qq]
                        for pp in parts:
                            pp = resample(pp, 2.5)
                            self.rail_geom(pp, self.zg(pp[:, 0], pp[:, 1])); n_m += polyline_len(pp)
        n_m += self.median_rails()
        self.stats['guardrail_m'] = n_m; self.stats['guardrail_osm_m'] = osm_rails

    def median_rails(self):
        """two carriageways of a motorway side by side: a double guard rail down the middle, drawn once (from the one that heads north or east)"""
        S = []
        for wid, c in self.cls.items():
            if c['ty'] != 0 or not c['ow'] or c['fl'] & (2 | 64): continue
            q = resample(self.ways[wid][2], 5.0)
            if len(q) > 2: S.append((wid, c, q, normals(q)))
        if len(S) < 2: return 0.0
        A = np.vstack([q for _, _, q, _ in S]); N_ = np.vstack([n for *_, n in S]); W_ = np.concatenate([np.full(len(q), c['w'] / 2) for _, c, q, _ in S]); from scipy.spatial import cKDTree
        tree = cKDTree(A); tot = 0.0
        for wid, c, q, n in S:
            if c['fl'] & 1: continue
            P = np.full((len(q), 2), np.nan)
            for i in range(len(q)):
                if not (n[i, 0] < -1e-6 or (abs(n[i, 0]) <= 1e-6 and n[i, 1] > 0)): continue          # left normal points west: heading north
                J = [j for j in tree.query_ball_point(q[i], 24.0) if N_[j] @ n[i] < -.9]
                if not J: continue
                J = np.array(J); v = A[J] - q[i]; al = np.abs(v @ np.array([n[i, 1], -n[i, 0]])); la = v @ n[i]; ok = (al < 4) & (la > 4)
                if not ok.any(): continue
                k = J[ok][np.argmin(la[ok])]; d = float((A[k] - q[i]) @ n[i]); gap = d - c['w'] / 2 - W_[k]
                if gap < 9: P[i] = q[i] + n[i] * (c['w'] / 2 + gap / 2)
            for a, b in self.runs(np.isfinite(P[:, 0]), min_len=5, gap=0):
                m = P[a:b + 1]; m = np.column_stack([np.convolve(np.pad(m[:, k], 2, mode='edge'), np.ones(5) / 5, mode='valid') for k in (0, 1)])
                for g in self.clip_line(m, m=0):
                    g = resample(g, 4.0)
                    if len(g) < 3: continue
                    nn = normals(g); z = self.zg(g[:, 0], g[:, 1])
                    for sd in (.28, -.28): self.rail_geom(g + nn * sd, z)
                    tot += polyline_len(g)
        self.stats['median_m'] = tot; return tot

    def rail_geom(self, q, z):
        if not hasattr(self, 'rail_lines'): self.rail_lines = []
        self.rail_lines.append(LineString(q))
        wall(self.mesh, 1, q, z + 0.42, z + 0.72, P['GUARD'])
        s = cumlen(q); nxt = 0.0; n = normals(q)
        for i in range(len(q)):
            if s[i] >= nxt:
                box_inst(self.mesh, 2, q[i, 0], q[i, 1], z[i] - 0.1, 0.05, 0.05, 0.82, math.atan2(n[i, 1], n[i, 0]), P['POST'])
                nxt = s[i] + 2.5

    # ------------------------------------------------ delineators and snow poles (STREET_CONTRACT rules 1-2)
    # primary .. local roads outside built-up areas (no building within ~35 m), not lit, not on bridges / in tunnels, not
    # where a guard rail runs: a delineator on both sides, opposite each other, every min(50, max(10, R/4)) m (VSS 40 822),
    # 0.5 m outside the asphalt, facing the traffic on its side. Above 1000 m (DTM) each gets a snow pole behind it
    # (variant 1), and above 1500 m a lone snow pole stands halfway between (DELIN / SNOWPOLE codes 13 / 14).
    def build_edge_posts(self):
        if self.bld_pad is not None:
            bu = self.bld_pad.simplify(1.0).buffer(35.0, quad_segs=2); shapely.prepare(bu)
        else: bu = None
        rl = unary_union(getattr(self, 'rail_lines', [])).buffer(2.0) if getattr(self, 'rail_lines', None) else None
        if rl is not None: shapely.prepare(rl)
        n_d = n_s = 0
        for wid, c in self.cls.items():
            if not (1 <= c['ty'] <= 4) or c['fl'] & 7: continue
            for q in self.clip_line(self.ways[wid][2], m=0):
                q = resample(q, 2.0)
                if len(q) < 4: continue
                s_ = cumlen(q); L = s_[-1]; n = normals(q); hw = c['w'] / 2
                d = np.gradient(q, axis=0); d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6)
                ang = np.unwrap(np.arctan2(d[:, 1], d[:, 0])); curv = np.abs(np.gradient(ang) / 2.0)          # 1/R
                R = 1.0 / np.maximum(np.convolve(curv, np.ones(9) / 9, mode='same'), 1e-4)
                zc = self.zg(q[:, 0], q[:, 1])
                t = 5.0 + (wid % 11)
                while t < L - 2:
                    i = int(np.clip(np.searchsorted(s_, t), 0, len(q) - 1)); step = float(min(50.0, max(10.0, R[i] / 4)))
                    cpt = q[i]
                    if bu is not None and bu.contains(Point(*cpt)): t += step; continue
                    for side in (1, -1):
                        pt = cpt + n[i] * side * (hw + 0.5)
                        if self.taken is not None and self.taken.contains(Point(*pt)): continue
                        if rl is not None and rl.contains(Point(*pt)): continue
                        # right edge (side -1, n = left normal) faces the oncoming traffic (-d); the left edge faces +d
                        fd = -d[i] if side < 0 else d[i]
                        snow = 1 if zc[i] > 1000 else 0
                        k0 = len(self.furn); self.add_f(K['DELIN'], pt[0], pt[1], math.atan2(fd[1], fd[0]), variant=snow)
                        n_d += len(self.furn) > k0
                        if zc[i] > 1500 and t + step / 2 < L - 2:
                            j = int(np.clip(np.searchsorted(s_, t + step / 2), 0, len(q) - 1)); pj = q[j] + n[j] * side * (hw + 0.65)
                            if not (self.taken is not None and self.taken.contains(Point(*pj))):
                                k0 = len(self.furn); self.add_f(K['SNOWPOLE'], pj[0], pj[1], math.atan2(fd[1], fd[0]), variant=30 if zc[j] > 1600 else 25)
                                n_s += len(self.furn) > k0
                    t += step
        self.stats['delineators'] = n_d; self.stats['snowpoles'] = n_s

    # ------------------------------------------------ write
    def write(self, out):
        os.makedirs(os.path.join(out, 'r'), exist_ok=True); os.makedirs(os.path.join(out, 'g'), exist_ok=True)
        rf = os.path.join(out, 'r', self.tile + '.bin'); gf = os.path.join(out, 'g', self.tile + '.json')
        V = self.mesh.v
        # other ways crossing an underpass box (paths on the embankments) lie on the authored ground, not on the DTM above it
        dks = [(np.array(d_[:2]), math.cos(d_[2]), math.sin(d_[2]), d_[3] + 1.0, d_[4] + 1.0) for d_ in getattr(self, 'decks', [])]
        for Cb, dv, nv, hl, hwb, nA, nB, Z in getattr(self, 'clipgrids', []):
            for vi, row in enumerate(V):
                x, y, z, pal, fl = row[0], row[1], row[2], row[3], row[4]
                if fl: continue
                if any(abs((x - c[0]) * ca + (y - c[1]) * sa) <= L_ and abs(-(x - c[0]) * sa + (y - c[1]) * ca) <= W_ for c, ca, sa, L_, W_ in dks): continue   # on / at a deck
                d = np.array([x - Cb[0], y - Cb[1]]); a = float(d @ dv); b = float(d @ nv)
                if abs(a) > hl or abs(b) > hwb: continue
                fa = (a + hl + 0.3) / (2 * (hl + 0.3)) * nA; fb = (b + hwb + 0.3) / (2 * (hwb + 0.3)) * nB
                ia, ib = min(int(fa), nA - 1), min(int(fb), nB - 1); ta, tb = fa - ia, fb - ib
                h = (Z[ia, ib] * (1 - ta) + Z[ia + 1, ib] * ta) * (1 - tb) + (Z[ia, ib + 1] * (1 - ta) + Z[ia + 1, ib + 1] * ta) * tb
                if z > h + 0.12: V[vi] = (x, y, float(h + 0.12)) + tuple(row[3:]); self.stats['clip_lowered'] += 1
        if not V and not self.furn:
            for f in (rf, gf):
                if os.path.exists(f): os.remove(f)
            if self.graph['edges']:
                json.dump(self.graph, open(gf, 'w'), separators=(',', ':'))
                return 0, os.path.getsize(gf)
            return 0, 0
        # keep only geometry inside the tile (+0.5 m for strip ends / walls)
        lod_idx = []
        for L in range(3): lod_idx.append(np.array(self.mesh.tri[L], dtype=np.int64).reshape(-1, 3) if self.mesh.tri[L] else np.zeros((0, 3), np.int64))
        Va = np.array(V, dtype=np.float64) if V else np.zeros((0, 10))
        used = np.zeros(len(Va), bool)
        for t in lod_idx: used[t.ravel()] = True
        remap = -np.ones(len(Va), np.int64); remap[used] = np.arange(used.sum()); Va = Va[used]
        lod_idx = [remap[t] for t in lod_idx]
        zs = [f[4] for f in self.furn]
        allz = np.concatenate([Va[:, 2], np.array(zs)]) if len(zs) else Va[:, 2]
        zbase = float(np.floor(allz.min() - 2)) if len(allz) else 0.0
        zstep = 0.02 if (allz.max() - zbase) < 1300 else 0.05
        grid = self.zg(*np.meshgrid(np.linspace(0, T, 33), np.linspace(0, T, 33))).astype(np.float32).ravel()   # 31.25 m lattice, row = north index
        nv = len(Va); idx = np.concatenate(lod_idx).astype(np.uint32).ravel()
        counts = np.cumsum([t.size for t in lod_idx]).tolist()
        small = nv < 65536
        buf = io.BytesIO()
        buf.write(b'SWR1'); buf.write(struct.pack('<I', VERSION | (0x10000 if small else 0) | 0x20000 | 0x40000))   # bit 17: 33x33 lattice, bit 18: i16 lift per vertex
        buf.write(struct.pack('<iiffIII', self.E0, self.N0, zbase, zstep, nv, len(idx), len(self.furn)))
        buf.write(struct.pack('<III', *counts)); buf.write(grid.tobytes())
        vt = np.zeros(nv, dtype=[('x', '<u2'), ('y', '<u2'), ('z', '<u2'), ('pal', 'u1'), ('hw', 'u1'), ('ex', 'i1'), ('ey', 'i1'), ('u', '<u2'), ('lift', '<i2')])
        vt['x'] = np.clip(np.round(Va[:, 0] * 10), 0, 65535); vt['y'] = np.clip(np.round(Va[:, 1] * 10), 0, 65535)
        vt['z'] = np.clip(np.round((Va[:, 2] - zbase) / zstep), 0, 65535)
        vt['pal'] = Va[:, 3]; vt['ex'] = np.clip(np.round(Va[:, 5] * 127), -127, 127); vt['ey'] = np.clip(np.round(Va[:, 6] * 127), -127, 127)
        vt['hw'] = np.clip(np.round(Va[:, 7] / 0.1), 0, 127).astype(np.uint8) | np.where(Va[:, 8] < 0, 128, 0).astype(np.uint8)
        vt['u'] = np.round(Va[:, 9] * 100) % 65536
        # height above the DTM at the vertex (0 for draped surfaces; kerbs, rails, walls, bridge decks > 0): the client
        # re-drapes each vertex as drawn-terrain height + lift
        vt['lift'] = np.clip(np.round((Va[:, 2] - self.zg(Va[:, 0], Va[:, 1])) * 100), -32767, 32767)
        vt['pal'] = vt['pal'] | np.where(Va[:, 4].astype(int) & 2, 128, 0).astype(np.uint8)    # structure: as built + local offset
        self.stats['struct_v'] = int((Va[:, 4].astype(int) & 2).astype(bool).sum())
        lids = getattr(self, 'lids', [])
        if lids or getattr(self, 'zones', None) or getattr(self, 'zones_hard', None):
            # inside a lid everything is rigid (the drawn terrain there is not the cut); rails eased onto a deck: where raised
            rig = np.zeros(len(Va), bool)
            if lids:
                LZ = unary_union([l['poly'] for l in lids]); rig |= shapely.contains_xy(LZ, Va[:, 0], Va[:, 1])
            if getattr(self, 'zones', None):
                Z = unary_union(self.zones); rig |= shapely.contains_xy(Z, Va[:, 0], Va[:, 1]) & (np.abs(vt['lift']) > 40)
            if getattr(self, 'zones_hard', None):
                rig |= shapely.contains_xy(unary_union(self.zones_hard), Va[:, 0], Va[:, 1])
            vt['pal'] = vt['pal'] | np.where(rig, 64, 0).astype(np.uint8)
            self.stats['rigid_v'] = int(rig.sum())
        buf.write(vt.tobytes())
        buf.write(idx.astype('<u2' if small else '<u4').tobytes())
        ft = np.zeros(len(self.furn), dtype=[('k', 'u1'), ('v', 'u1'), ('x', '<u2'), ('y', '<u2'), ('z', '<u2'), ('yaw', 'u1'), ('e', 'u1')])
        for i, (k, v, x, y, z, yaw, e) in enumerate(self.furn):
            ft[i] = (k, v & 255, int(np.clip(round(x * 10), 0, 65535)), int(np.clip(round(y * 10), 0, 65535)), int(np.clip(round((z - zbase) / zstep), 0, 65535)),
                     int(round(yaw / (2 * math.pi) * 256)) % 256, e & 255)
        buf.write(ft.tobytes())
        with open(rf + '.tmp', 'wb') as f: f.write(buf.getvalue())
        os.replace(rf + '.tmp', rf)
        for st in self.stops: st['z'] = round(float(self.zg(np.array([st['x']]), np.array([st['y']]))[0]), 2)
        self.graph['stops'] = self.stops   # bus stops (sign positions at the kerb, tile-local m, yaw, name, operator)
        with open(gf + '.tmp', 'w', encoding='utf-8') as f: json.dump(self.graph, f, separators=(',', ':'))
        os.replace(gf + '.tmp', gf)
        sf = os.path.join(out, 's', self.tile + '.json')
        lids = [{'z': l['z'], 'ring': l['ring'], 'holes': l['holes'], **({'clip': l['clip']} if 'clip' in l else {})} for l in getattr(self, 'lids', [])]
        # keep-clear corridors for trees / meadow objects (not terrain holes): rail beds (+1 m each side) and through roads
        # (+1.5 m) as segments [x0, y0, x1, y1, half width]
        corr = []
        for wid, c in self.cls.items():
            # [roads r6, Alain c37 "tree clipping through the bridge"] bridges keep their corridor too (+2.5 m: parapets, the
            # crowns of trees standing beside the deck); tracks (ty 6) on bridges as well
            # [r6, Alain standing rule] a tree whose trunk OR crown touches infrastructure goes: the corridor adds a typical
            # crown radius (bridges 6 m, roads / rails 3.5 m, tracks 3 m); paths and footways keep trunks off the tread (+0.8 m)
            if c['fl'] & 2: continue
            hwc = c['w'] / 2 + (6.0 if c['fl'] & 1 else 3.5 if (c['ty'] >= 11 or c['ty'] <= 5) else 3.0 if c['ty'] == 6 else 0.8)
            for q in self.clip_line(self.ways[wid][2], m=0):
                q = resample(q, 20.0)
                for i in range(len(q) - 1): corr.append([round(float(q[i, 0]), 1), round(float(q[i, 1]), 1), round(float(q[i + 1, 0]), 1), round(float(q[i + 1, 1]), 1), round(hwc, 1)])
        decks = getattr(self, 'decks', []); bridges = getattr(self, 'bridges', [])
        ts = getattr(self, 'ts', []) + getattr(self, 'gp_ts', [])   # [roads r5] runtime-text signs (street kit v2, textatlas.js); [r7] hiking guideposts
        pk = getattr(self, 'pk', [])
        if self.stops or lids or decks or bridges or corr or ts or pk:   # per-tile file: sign labels, underpass openings, deck boxes, bridge parts
            os.makedirs(os.path.dirname(sf), exist_ok=True)
            json.dump({'stops': self.stops, 'lids': lids, 'decks': decks, 'bridges': bridges, 'corr': corr, 'ts': ts, 'pk': pk} if (lids or decks or bridges or corr or ts or pk) else self.stops, open(sf, 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
        elif os.path.exists(sf): os.remove(sf)
        self.stats['verts'] = nv; self.stats['tris'] = len(idx) // 3
        return os.path.getsize(rf), os.path.getsize(gf)


# ---------------------------------------------------------------- driver
def parse_tiles(specs):
    tiles = []
    for s in specs:
        if ':' in s:
            a, b = s.split(':'); (e0, n0), (e1, n1) = [tuple(map(int, t.split('-'))) for t in (a, b)]
            tiles += [f'{e}-{n}' for e in range(e0, e1 + 1) for n in range(n0, n1 + 1)]
        else:
            tiles.append(s)
    return tiles


def update_manifest(out, tile, entry):
    """merge one finished tile into OUT/manifest.json and OUT/index.json under a mkdir lock (safe for parallel runs)."""
    mf, lk = os.path.join(out, 'manifest.json'), os.path.join(out, '.lock')
    for _ in range(600):
        try: os.mkdir(lk); break
        except FileExistsError: time.sleep(0.05)
    try:
        man = json.load(open(mf)) if os.path.exists(mf) else {'tiles': {}}
        man['tiles'][tile] = entry
        with open(mf + '.tmp', 'w') as f: json.dump(man, f, separators=(',', ':'))
        os.replace(mf + '.tmp', mf)
        idx = {'tiles': sorted(k for k, v in man['tiles'].items() if v['r']), 'graph': sorted(k for k, v in man['tiles'].items() if v['g']),
               'format': 'SWR1', 'attribution': '© OpenStreetMap contributors (ODbL) · © swisstopo'}
        with open(os.path.join(out, 'index.json') + '.tmp', 'w') as f: json.dump(idx, f, separators=(',', ':'))
        os.replace(os.path.join(out, 'index.json') + '.tmp', os.path.join(out, 'index.json'))
        return man
    finally:
        os.rmdir(lk)


def main():
    a = sys.argv[1:]
    def opt(name, default=None):
        if name in a:
            i = a.index(name); v = a[i + 1]; del a[i:i + 2]; return v
        return default
    out = opt('--out', os.path.normpath(os.path.join(HERE, '..', 'data', 'roads')))
    cache = opt('--cache', SCRATCH_DEFAULT); pbf = opt('--pbf'); tf = opt('--tiles-file')
    force = '--force' in a; a = [x for x in a if x != '--force']
    tiles = parse_tiles(a) + ([l.strip() for l in open(tf) if l.strip()] if tf else [])
    os.makedirs(out, exist_ok=True)
    blocks_dir = os.path.join(cache, 'blocks')
    if not os.path.exists(os.path.join(blocks_dir, 'done.json')):
        if not pbf: sys.exit('no OSM blocks in the cache: pass --pbf switzerland-latest.osm.pbf (Geofabrik) once')
        import roads_osm
        roads_osm.main(pbf, cache)
    osm_src = json.load(open(os.path.join(blocks_dir, 'done.json')))['pbf']
    mf = os.path.join(out, 'manifest.json')
    man = json.load(open(mf)) if os.path.exists(mf) else {'tiles': {}}
    global BLD_CACHE; BLD_CACHE = os.path.join(cache, 'bld')
    dtm = DTM(cache); blk_cache = {}
    for tile in tiles:
        if tile in man['tiles'] and not force: continue
        t0 = time.time()
        E, N = [int(v) for v in tile.split('-')]
        bk = (E * 10000 // 100000, N * 10000 // 100000)
        if bk not in blk_cache:
            fn = os.path.join(blocks_dir, f'B_{bk[0]}_{bk[1]}.pkl')
            blk_cache.clear()
            blk_cache[bk] = pickle.load(open(fn, 'rb')) if os.path.exists(fn) else {'ways': {}, 'nodes': {}}
        tb = TileBuilder(tile, blk_cache[bk], dtm).run()
        rs, gs = tb.write(out)
        st = {k: (round(v, 1) if isinstance(v, float) else v) for k, v in tb.stats.items()}
        entry = {'r': rs, 'g': gs, 'sec': round(time.time() - t0, 2), 'osm': osm_src, **{k: st[k] for k in ('verts', 'tris', 'furn', 'parked_cars', 'guardrail_m', 'zebra', 'underpass', 'underdeck', 'tunnel_kept_hidden', 'bldg', 'surf_cut_bldg_m2', 'path_cut_bldg_m', 'furn_drop_bldg', 'furn_drop_overlap', 'furn_moved_off_road', 'furn_drop_rail', 'rigid_v', 'struct_v', 'bridges', 'underpass_raised_m', 'delineators', 'snowpoles', 'platforms', 'platform_m2', 'furn_on_platform', 'bus_stations', 'bus_station_m2', 'bus_shelter_added', 'sign_moved_off_bldg', 'sign_dropped_bldg', 'kit_ts', 'hiking_posts', 'kerb_m', 'snapped_ends', 'fork_bends', 'track_pads', 'guidepost_moved', 'ends_extended', 'ends_trimmed', 'sign_moved_bldg', 'sign_dropped_bldg2', 'foot_gaps_closed', 'foot_road_junctions', 'sliver_fill_m2', 'strip_clip_m', 'pavement_ways', 'pavement_m', 'bench_face_path', 'bridge_approach_v') if k in st}}
        man = update_manifest(out, tile, entry)
        print(tile, entry, flush=True)
    dtm.cleanup()


if __name__ == '__main__':
    sys.path.insert(0, HERE)
    main()
