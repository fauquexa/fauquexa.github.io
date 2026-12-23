"""Street kit v2 placement rules (SCRATCH/swiss/kit/STREET_CONTRACT.md v2, codes 15-35) for roads_tile.py.

build_kit_v2(tb) runs after TileBuilder.build_furniture / build_edge_posts. It adds
- instanced furniture records (tb.add_f): HYDRANT 27, ROBIDOG 28, BIN 22, POSTBOX 21, SIGN 15, SHELTER_RED 33, VOTE 34,
  LITTER 35, and re-types the existing LAMP / BUSSTOP / SIGNAL records (variant = lamp type, bus stop operator);
- runtime-text signs (tb.ts, written to the s-file 'ts'; drawn by textatlas.js): Ortstafeln (16), street-name plates (31),
  direction arms (29), advance signs (30), business arrows (32).
Points of interest: tools/roads_poi.py blocks (CACHE/poi). Municipality (BFS number, name, canton): swisstopo
api3 identify on ch.swisstopo.swissboundaries3d-gemeinde-flaeche.fill, cached per 250 m cell (CACHE/poi/bfs.json).
Built-up ("innerorts"): within 40 m of a building that has >= 5 buildings within 100 m (footprints of load_buildings).
"""
import os, json, math, pickle, hashlib, time
import numpy as np
import requests
from shapely.geometry import Point, LineString
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
KIT = os.path.normpath(os.path.join(HERE, '..', 'data', 'kit', 'street', 'kit.json'))
KC = dict(SIGN=15, TOWN=16, POSTBOX=21, BIN=22, HYDRANT=27, ROBIDOG=28, DIRSIGN=29, ADVANCE=30, STREETNAME=31, BIZARROW=32,
          SHELTER_RED=33, VOTE=34, LITTER=35)
# variants of the instanced codes (streetfurniture.js kitRecipe reads the same numbers)
LAMP_V = dict(led=0, village=1, box=2, wood=3, conc=4)
_BUS = None
_SIGNS = None


def sign_index():
    """sign_* part name -> variant (order of the kit.json parts = street_signs.SIGNS order, STREET_CONTRACT v2)"""
    global _SIGNS
    if _SIGNS is None:
        parts = json.load(open(KIT, encoding='utf-8'))['parts']
        _SIGNS = {n: i for i, n in enumerate([p for p in parts if p.startswith('sign_') and p != 'sign_post'])}
        _SIGNS['_ssv'] = {(parts[n].get('attach') or {}).get('plate', {}).get('ssv'): n for n in parts if n.startswith('sign_') and n != 'sign_post'}
    return _SIGNS


def hseed(*a):
    """stable 32-bit hash of the arguments -> [0, 1)"""
    return int.from_bytes(hashlib.blake2b(repr(a).encode(), digest_size=4).digest(), 'little') / 2 ** 32


# ------------------------------------------------------------------ municipality lookup (cached)
class BFS:
    def __init__(self, cache):
        self.fn = os.path.join(cache, 'poi', 'bfs.json')
        self.d = self._read()
        self.dirty = False

    def _read(self):   # written by several processes: a damaged file must never stop the tiles, it is only a cache
        for _ in range(5):
            try:
                with open(self.fn, encoding='utf-8') as f: return json.load(f)
            except FileNotFoundError: return {}
            except (OSError, ValueError): time.sleep(0.2)
        return {}

    def at(self, E, N):
        k = f'{int(E // 250)}_{int(N // 250)}'
        if k not in self.d:
            cx, cy = (int(E // 250) + 0.5) * 250, (int(N // 250) + 0.5) * 250
            r = None
            try:
                u = ('https://api3.geo.admin.ch/rest/services/api/MapServer/identify?geometryType=esriGeometryPoint'
                     f'&geometry={cx},{cy}&imageDisplay=100,100,96&mapExtent={cx - 50},{cy - 50},{cx + 50},{cy + 50}&tolerance=0'
                     '&layers=all:ch.swisstopo.swissboundaries3d-gemeinde-flaeche.fill&sr=2056&returnGeometry=false')
                res = requests.get(u, timeout=20, headers={'User-Agent': 'swiss3d-roads/1.0'}).json().get('results', [])
                res = [x['attributes'] for x in res if x.get('attributes', {}).get('objektart_lookup') == 'politische_gemeinde' or True]
                cur = [a for a in res if a.get('is_current_jahr')] or sorted(res, key=lambda a: -int(a.get('jahr') or 0))
                if cur: r = [int(cur[0]['gde_nr']), cur[0]['gemname'], cur[0].get('kanton', '')]
            except Exception as e:
                print('bfs lookup', k, e)
                return None
            self.d[k] = r; self.dirty = True
        return self.d[k]

    def save(self):
        if self.dirty:
            self.d = {**self._read(), **self.d}; tmp = f'{self.fn}.{os.getpid()}.tmp'
            try:
                with open(tmp, 'w', encoding='utf-8') as f: json.dump(self.d, f, ensure_ascii=False)
                os.replace(tmp, self.fn); self.dirty = False
            except OSError: pass   # another process is reading it: the next tile saves


def load_poi(tb, cache):
    bx, by = int(tb.E0 // 10000), int(tb.N0 // 10000)
    fn = os.path.join(cache, 'poi', f'P_{bx}_{by}.pkl')
    if not os.path.exists(fn): return []
    return [(t, E - tb.E0, N - tb.N0, k) for t, E, N, k in pickle.load(open(fn, 'rb'))]


# ------------------------------------------------------------------ geometry helpers
def way_frame(p, s):
    """point, unit tangent and left normal at arc length s along polyline p"""
    d = np.diff(p, axis=0); L = np.linalg.norm(d, axis=1); cs = np.concatenate([[0], np.cumsum(L)])
    s = min(max(s, 0.0), cs[-1]); i = int(np.clip(np.searchsorted(cs, s) - 1, 0, len(d) - 1))
    f = (s - cs[i]) / max(L[i], 1e-9); t = d[i] / max(L[i], 1e-9)
    return p[i] + d[i] * f, t, np.array([-t[1], t[0]])


def away_dir(p, at_start):
    """unit direction leaving the node along the way (first ~8 m)"""
    q = p if at_start else p[::-1]
    acc = 0.0
    for j in range(1, len(q)):
        acc += float(np.linalg.norm(q[j] - q[j - 1]))
        if acc >= 8.0 or j == len(q) - 1:
            d = q[j] - q[0]; return d / max(np.linalg.norm(d), 1e-9)
    return np.array([1.0, 0.0])


class KitV2:
    def __init__(self, tb, cache):
        self.tb = tb; self.cache = cache
        self.poi = load_poi(tb, cache)
        self.bfs = BFS(cache)
        self.SI = sign_index()
        tb.ts = []
        # built-up: buildings with >= 5 neighbours within 100 m
        B = getattr(tb, 'bld_pts', None)
        if B is not None and len(B):
            kd = cKDTree(B); cnt = np.array([len(x) for x in kd.query_ball_point(B, 100.0)])
            self.cl = B[cnt >= 5]
        else: self.cl = np.zeros((0, 2))
        self.kcl = cKDTree(self.cl) if len(self.cl) else None
        # [r6, Alain] village core for town-only furniture (Robidogs, bench bins): >= 25 buildings within 150 m (alp hut groups, hamlets like Bort
        # and farm clusters, which pass the built-up test above, do not)
        if B is not None and len(B):
            cv = np.array([len(x) for x in kd.query_ball_point(B, 150.0)]); V = B[cv >= 25]
            self.kvil = cKDTree(V) if len(V) else None
        else: self.kvil = None
        self.kb = cKDTree(B) if B is not None and len(B) else None
        pl = [(t, x, y) for t, x, y, _ in self.poi if t.get('place') in ('city', 'town', 'village', 'hamlet') and t.get('name')]
        self.places = pl
        # far destinations: towns / villages of the 5 x 5 surrounding POI blocks (tile-local metres)
        far = {}
        bx, by = int(tb.E0 // 10000), int(tb.N0 // 10000)
        for i in range(bx - 2, bx + 3):
            for j in range(by - 2, by + 3):
                fn = os.path.join(cache, 'poi', f'P_{i}_{j}.pkl')
                if not os.path.exists(fn): continue
                for t, E, N, k in pickle.load(open(fn, 'rb')):
                    if t.get('place') in ('city', 'town', 'village') and t.get('name'): far[t['name']] = (t['name'], t['place'], E - tb.E0, N - tb.N0)
        self.far = list(far.values())
        self.town_near = any(t.get('place') in ('town', 'city') and math.hypot(x - 500, y - 500) < 4000 for t, x, y in pl)

    # ---------------------------------------------------------- predicates
    def dist_cluster(self, x, y):
        if self.kcl is None: return 1e9
        return float(self.kcl.query([x, y])[0])

    def builtup(self, x, y): return self.dist_cluster(x, y) < 40.0

    def dist_village(self, x, y): return float(self.kvil.query([x, y])[0]) if self.kvil is not None else 1e9

    def bld_within(self, x, y, r):
        return self.kb is not None and len(self.kb.query_ball_point([x, y], r)) > 0

    def muni(self, x, y):
        return self.bfs.at(self.tb.E0 + x, self.tb.N0 + y)

    def free(self, x, y, r=0.0):
        tb = self.tb
        if tb.taken is not None and tb.taken.buffer(r).contains(Point(x, y)) if r else (tb.taken is not None and tb.taken.contains(Point(x, y))): return False
        return True

    def motor(self, wid): c = self.tb.cls[wid]; return c['ty'] <= 5 and not c['fl'] & 2 and c['ty'] != 0

    # ---------------------------------------------------------- runs everything
    def run(self):
        tb = self.tb; st = tb.stats
        self.bus_labels()
        self.retype()
        self.hydrants(); self.robidogs(); self.bins(); self.postboxes()
        self.signs_rules(); self.town_signs(); self.street_names(); self.direction_signs(); self.business_arrows(); self.vote_sign()
        self.clear_of_buildings()   # [roads r6, QA M6]
        self.bfs.save()
        st['kit_ts'] = len(tb.ts)
        for k, v in KC.items(): st['kit_' + k.lower()] = sum(1 for f in tb.furn if f[0] == v)

    # ---------------------------------------------------------- bus stop plates: real names, lines, destinations, operator
    def bus_labels(self):
        """per stop (tb.stops): name (stop / stop_area), 'line' + 'dest' from the route=bus relations serving the stop node
        (tools/roads_bus.py), 'pa' = PostAuto plate (yellow header) else the blue-top variant with the operator name"""
        global _BUS
        tb = self.tb
        if not tb.stops: return
        if '_BUS' not in globals() or _BUS is None:
            fn = os.path.join(self.cache, 'poi', 'bus_routes.pkl')
            _BUS = pickle.load(open(fn, 'rb')) if os.path.exists(fn) else {'node': {}, 'way': {}, 'area': {}}
        # platforms mapped as separate nodes next to the stop position: take the routes of any served node within 25 m
        served = []
        for nid, (tags, x, y) in tb.nodes.items():
            if nid in _BUS['node']: served.append((x, y, nid))
        for st in tb.stops:
            nid = st.get('nid')
            routes = list(_BUS['node'].get(nid, []))
            if not routes:
                near = sorted((math.hypot(x - st['x'], y - st['y']), n) for x, y, n in served)
                for d, n in near[:3]:
                    if d < 25 and _BUS['node'].get(n): routes = list(_BUS['node'][n]); break
            if not st.get('name'):
                st['name'] = _BUS['area'].get(('n', nid), '')
            seen = []
            for ref, to, op, net, nm in routes:
                k = (ref.strip(), to.strip())
                if k[0] and k not in seen: seen.append(k)
            seen.sort(key=lambda k: (len(k[0]), k[0]))
            refs = []
            for r_, _ in seen:
                if r_ not in refs: refs.append(r_)
            if len(refs) == 1: st['line'], st['dest'] = seen[0][0], seen[0][1]      # one line (a loop: its first 'to')
            elif len(refs) == 2 and len(seen) == 2: st['line'], st['dest'] = refs[0], f"{seen[0][1]}  {refs[1]} {seen[1][1]}".strip()
            elif refs: st['line'], st['dest'] = 'Linie ' + ', '.join(refs[:4]), ''
            ops = ' '.join(f'{op} {net}' for _, _, op, net, _ in routes) + ' ' + (st.get('op') or '')
            st['pa'] = (not ops.strip()) or 'postauto' in ops.lower().replace(' ', '')
            if not st['pa']:
                st['op'] = next((op for _, _, op, _, _ in routes if op), st.get('op') or '') or next((net for _, _, _, net, _ in routes if net), '')
            st.pop('nid', None)

    # ---------------------------------------------------------- lamps, bus stops, signals (existing records)
    def retype(self):
        tb = self.tb; out = []
        for (k, v, x, y, z, yaw, ex) in tb.furn:
            if k == 4:   # LAMP: type from the road and the place
                b = tb.nearest_road(x, y, kinds=(1, 2, 3, 4, 5, 8), R=25.0)
                ty = tb.cls[b[1]]['ty'] if b else 4; s_ = tb.cls[b[1]]['s'] if b else 'A'
                if not self.builtup(x, y): v = LAMP_V['conc'] if hseed('lc', round(x), round(y)) < 0.3 else LAMP_V['wood']
                elif ty <= 2: v = LAMP_V['led']
                else: v = LAMP_V['box'] if (s_ == 'S' or hseed('lb', round(x), round(y)) < 0.25) else LAMP_V['village']
            if k == 5:   # BUSSTOP: PostAuto plate (0) or another operator (1, blue)
                stp = min(tb.stops, key=lambda s: math.hypot(s['x'] - x, s['y'] - y), default=None)
                v = 0 if (stp or {}).get('pa', True) else 1
            if k == 6 and not self.builtup(x, y) and z < 900 and hseed('sh', round(x), round(y)) < 0.4: k = KC['SHELTER_RED']
            out.append((k, v, x, y, z, yaw, ex))
        tb.furn[:] = out

    # ---------------------------------------------------------- 13 hydrants
    def hydrant_variant(self, x, y):
        h = hseed('hy', round(x), round(y))
        a, b = (0.40, 0.75) if self.town_near else (0.70, 0.90)
        return 0 if h < a else 1 if h < b else 2       # 0 classic, 1 dark, 2 blue

    def hydrants(self):
        tb = self.tb; mapped = []
        for t, x, y, _ in self.poi:
            if t.get('emergency') == 'fire_hydrant' and tb.inside(x, y):
                yaw = tb.yaw_to_road(x, y); tb.add_f(KC['HYDRANT'], x, y, yaw, variant=self.hydrant_variant(x, y)); mapped.append((x, y))
        km = cKDTree(np.array(mapped)) if mapped else None
        side_flip = 0
        for wid, c in tb.cls.items():
            if not (1 <= c['ty'] <= 5) or c['fl'] & 3 or c['svc'] in ('parking_aisle', 'driveway'): continue
            for q in tb.clip_line(tb.ways[wid][2]):
                L = float(np.sum(np.linalg.norm(np.diff(q, axis=0), axis=1)))
                s = 20.0 + 60.0 * hseed('hs', wid)
                while s < L - 5:
                    P0, t_, n_ = way_frame(q, s)
                    step = 80.0 + 20.0 * hseed('hy', wid, round(s))
                    if self.builtup(*P0) and self.bld_within(*P0, 40.0) and not (km is not None and km.query(P0)[0] < 60):
                        side_flip ^= 1; ok = False
                        for sd in ((1, -1) if side_flip else (-1, 1)):
                            off = c['w'] / 2 + (2.3 if c['fl'] & (16 if sd > 0 else 32) else 0.5)
                            pt = P0 + n_ * sd * off
                            if tb.taken is not None and tb.taken.contains(Point(*pt)): continue
                            if any(math.hypot(f[2] - pt[0], f[3] - pt[1]) < 3.0 for f in tb.furn): continue
                            k0 = len(tb.furn); tb.add_f(KC['HYDRANT'], pt[0], pt[1], math.atan2(-n_[1] * sd, -n_[0] * sd), variant=self.hydrant_variant(*pt))
                            if len(tb.furn) > k0: ok = True; break
                        if not ok: step = 10.0
                    s += step

    # ---------------------------------------------------------- 14 robidogs
    def robidogs(self):
        tb = self.tb; placed = []
        for t, x, y, _ in self.poi:
            if (t.get('vending') == 'excrement_bags' or t.get('waste') == 'dog_excrement') and tb.inside(x, y):
                tb.add_f(KC['ROBIDOG'], x, y, tb.yaw_to_road(x, y, kinds=(4, 5, 6, 7, 8, 9)), variant=0); placed.append((x, y))
        motor_nodes = {n for n, lst in tb.node_ways.items() if any(self.motor(w) for w, _ in lst)}
        for wid, c in sorted(tb.cls.items()):
            if c['ty'] not in (6, 7, 8) or c['fl'] & 3: continue
            ids = tb.ways[wid][1].tolist(); p = tb.ways[wid][2]
            trail_start = ids[0] in motor_nodes or ids[-1] in motor_nodes
            for q in tb.clip_line(p):
                L = float(np.sum(np.linalg.norm(np.diff(q, axis=0), axis=1)))
                if L < 8: continue
                acc = 75.0 * hseed('rd', wid)
                s = 4.0 if trail_start else 0.0
                first = trail_start
                while s < L - 2:
                    P0, t_, n_ = way_frame(q, s)
                    d = self.dist_village(*P0)
                    # [r6, Alain] generated Robidogs only in settlements and their immediate vicinity (<= 150 m of the built-up cluster)
                    sp = 150.0 if d < 40 else (300.0 if d <= 100 else 1e9)
                    if (first and d <= 100) or acc >= sp:
                        # 1.0 m off the path edge, on the side away from the nearest road
                        best = None
                        for sd in (1, -1):
                            pt = P0 + n_ * sd * (c['w'] / 2 + 1.0)
                            if tb.taken is not None and tb.taken.contains(Point(*pt)): continue
                            r = tb.nearest_road(pt[0], pt[1], R=15.0)
                            sc = r[0] if r else 99.0
                            if best is None or sc > best[0]: best = (sc, pt, sd)
                        if best and not any(math.hypot(best[1][0] - a, best[1][1] - b) < 50 for a, b in placed):
                            pt, sd = best[1], best[2]
                            k0 = len(tb.furn); tb.add_f(KC['ROBIDOG'], pt[0], pt[1], math.atan2(-n_[1] * sd, -n_[0] * sd))
                            if len(tb.furn) > k0: placed.append((pt[0], pt[1])); acc = 0.0; first = False
                    s += 5.0; acc += 5.0

    # ---------------------------------------------------------- 15 bins
    def bins(self):
        tb = self.tb
        def bin_v(x, y): return (1 if hseed('bs', round(x), round(y)) < 0.3 else 0) if self.builtup(x, y) else 2   # 0 steel, 1 slim, 2 green
        for t, x, y, _ in self.poi:
            if t.get('amenity') == 'waste_basket' and tb.inside(x, y):
                tb.add_f(KC['BIN'], x, y, tb.yaw_to_road(x, y, kinds=(1, 2, 3, 4, 5, 8)), variant=bin_v(x, y))
        for st in list(tb.stops):
            yaw = st['yaw']; d = np.array([math.cos(yaw), math.sin(yaw)]); r = np.array([d[1], -d[0]])
            pt = np.array([st['x'], st['y']]) + r * 1.4 - d * 0.6
            tb.add_f(KC['BIN'], pt[0], pt[1], yaw, variant=1 if self.builtup(*pt) else 2)
        for (k, v, x, y, z, yaw, ex) in list(tb.furn):
            if k == 10 and hseed('bb', round(x), round(y)) < 0.5 and self.dist_village(x, y) <= 100:   # [r6, Alain] bench bins in / near villages only
                d = np.array([math.cos(yaw), math.sin(yaw)]); r = np.array([d[1], -d[0]])
                pt = np.array([x, y]) + r * 1.25
                tb.add_f(KC['BIN'], pt[0], pt[1], yaw, variant=bin_v(*pt))

    def postboxes(self):
        tb = self.tb
        po = [(x, y) for t, x, y, _ in self.poi if t.get('amenity') == 'post_office' or t.get('railway') in ('station',)]
        for t, x, y, _ in self.poi:
            if t.get('amenity') == 'post_box' and tb.inside(x, y):
                tall = t.get('post_box:type') == 'pillar' or any(math.hypot(x - a, y - b) < 50 for a, b in po)
                tb.add_f(KC['POSTBOX'], x, y, tb.yaw_to_road(x, y, kinds=(1, 2, 3, 4, 5, 8)), variant=1 if tall else 0)

    # ---------------------------------------------------------- 15 signs (rules 6-9 + mapped traffic_sign)
    def place_sign(self, name, at, d, hw, extra_off=0.7, both=False):
        """sign plate `name` on a post on the right of traffic moving along d, at node point `at`"""
        tb = self.tb; v = self.SI.get(name)
        if v is None: return
        for sd in ((-1, 1) if both else (-1,)):
            r = np.array([d[1], -d[0]]) * (-sd)
            pt = at + r * (hw + extra_off)
            fd = -d if sd < 0 else d
            ex = 0 if self.builtup(*pt) else 1                 # bit 0: ausserorts (lower plate)
            tb.add_f(KC['SIGN'], pt[0], pt[1], math.atan2(fd[1], fd[0]), variant=v, extra=ex)

    def signs_rules(self):
        tb = self.tb; ms = {}
        def spd(wid):
            v = tb.ways[wid][0].get('maxspeed', '')
            try: return int(v)
            except ValueError: return 'z30' if 'zone' in v and '30' in v else None
        # mapped traffic_sign nodes (CH:<ssv> codes) on a post at the node
        ssv = self.SI['_ssv']
        for t, x, y, kk in self.poi:
            if kk != 'n' or not tb.inside(x, y): continue
            ts = t.get('traffic_sign', '')
            if not ts.startswith('CH:'): continue
            code = ts[3:].split(';')[0].split('[')[0]
            nm = ssv.get(code)
            if nm: tb.add_f(KC['SIGN'], x, y, tb.yaw_to_road(x, y) + math.pi, variant=self.SI[nm], extra=0 if self.builtup(x, y) else 1)
        for nid, lst in tb.node_ways.items():
            mw = [(w, i) for w, i in lst if self.motor(w)]
            if len(mw) < 1: continue
            P0 = tb.node_pos[nid]
            if not tb.inside(*P0): continue
            # 6: maxspeed changes between two ways meeting end to end
            if len(mw) == 2 and tb.cnt[nid] == 2:
                (w1, i1), (w2, i2) = mw
                s1, s2 = spd(w1), spd(w2)
                if s1 != s2 and s1 is not None and s2 is not None:
                    for (wa, ia), (wb, ib), sb in (((w1, i1), (w2, i2), s2), ((w2, i2), (w1, i1), s1)):
                        pa = tb.ways[wa][2]; d = -away_dir(pa, ia == 0)       # travelling from wa into wb
                        nm = 'sign_zone30' if sb == 'z30' else f'sign_speed{sb}'
                        if nm in self.SI and not (sb == 50 and self.builtup(*P0)): self.place_sign(nm, P0, d, tb.cls[wa]['w'] / 2)
            # 8: one-way entry / exit
            for w, i in mw:
                c = tb.cls[w]
                if not c['ow'] or tb.cnt[nid] < 3: continue
                ids = tb.ways[w][1]; p = tb.ways[w][2]
                start = (i == 0) != c['rev']
                end = (i == len(ids) - 1) != c['rev']
                if i not in (0, len(ids) - 1): continue
                dl = away_dir(p, i == 0)                                    # into the way from the node
                at = P0 + dl * 4.0
                if start: self.place_sign('sign_oneway', at, dl, c['w'] / 2, 0.5)
                elif end: self.place_sign('sign_noentry', at, dl, c['w'] / 2, 0.5, both=True)
            # 7: main road 3.03 after junctions with minor roads (primary / secondary, innerorts, <= 1 per 300 m)
            if tb.cnt[nid] >= 3 and self.builtup(*P0):
                for w, i in mw:
                    c = tb.cls[w]
                    if c['ty'] > 2 or not any(tb.cls[w2]['ty'] >= 4 for w2, _ in mw if w2 != w): continue
                    p = tb.ways[w][2]; dl = away_dir(p, i == 0)
                    at = P0 + dl * 20.0
                    if any(f[0] == KC['SIGN'] and f[1] == self.SI.get('sign_mainroad') and math.hypot(f[2] - at[0], f[3] - at[1]) < 300 for f in tb.furn): continue
                    self.place_sign('sign_mainroad', at, dl, c['w'] / 2)
        # 9: parking entrances (amenity=parking areas: sign at the nearest point of a motor road, right side)
        for wid, (tags, ids, p) in tb.ways.items():
            if tags.get('amenity') != 'parking' or len(p) < 4: continue
            cx, cy = p.mean(0)
            if not tb.inside(cx, cy): continue
            area = 0.5 * abs(np.dot(p[:-1, 0], p[1:, 1]) - np.dot(p[1:, 0], p[:-1, 1]))
            if area < 300: continue
            b = tb.nearest_road(cx, cy, kinds=(1, 2, 3, 4), R=60.0)
            if not b: continue
            ln = b[2]; s = ln.project(Point(cx, cy)); q = ln.interpolate(s); q2 = ln.interpolate(min(s + 1, ln.length)); q1 = ln.interpolate(max(s - 1, 0))
            d = np.array([q2.x - q1.x, q2.y - q1.y]); d /= max(np.linalg.norm(d), 1e-9)
            if (cx - q.x) * d[1] - (cy - q.y) * d[0] < 0: d = -d                # parking on the right of d
            self.place_sign('sign_parking', np.array([q.x, q.y]) - d * 8.0, d, tb.cls[b[1]]['w'] / 2)

    # ---------------------------------------------------------- 16 Ortstafeln + 17 litter signs
    def place_name(self, x, y):
        best = None
        for t, px, py in self.places:
            if t.get('place') not in ('city', 'town', 'village'): continue
            d = math.hypot(px - x, py - y)
            if d < 4000 and (best is None or d < best[0]): best = (d, t['name'])
        if best: return best[1]
        m = self.muni(x, y)
        return m[1] if m else None

    def town_signs(self):
        tb = self.tb; done = []
        for wid, c in sorted(tb.cls.items()):
            if not (1 <= c['ty'] <= 4) or c['fl'] & 3: continue
            for q in tb.clip_line(tb.ways[wid][2]):
                L = float(np.sum(np.linalg.norm(np.diff(q, axis=0), axis=1)))
                if L < 60: continue
                ss = np.arange(0.0, L, 5.0)
                inn = np.array([self.builtup(*way_frame(q, s)[0]) for s in ss])
                for i in range(1, len(ss)):
                    if inn[i] == inn[i - 1]: continue
                    # a real boundary: >= 120 m of the new state ahead and of the old behind (within this way)
                    if not (np.all(inn[i:i + 24] == inn[i]) and np.all(inn[max(0, i - 24):i] == inn[i - 1])): continue
                    s = ss[i]; P0, t_, n_ = way_frame(q, s)
                    d = t_ if inn[i] else -t_          # direction of traffic ENTERING the built-up area
                    if any(math.hypot(P0[0] - a, P0[1] - b) < 150 for a, b in done): continue
                    name = self.place_name(*P0)
                    if not name: continue
                    r = np.array([d[1], -d[0]]); pt = P0 + r * (c['w'] / 2 + 1.0)
                    if tb.taken is not None and tb.taken.contains(Point(*pt)): continue
                    m = self.muni(*P0); main = c['ty'] <= 3
                    tb.ts.append({'k': KC['TOWN'], 'x': round(float(pt[0]), 2), 'y': round(float(pt[1]), 2), 'yaw': round(math.atan2(-d[1], -d[0]), 4),
                                  'p': [{'part': 'ortstafel_main' if main else 'ortstafel_minor', 'dy': 0,
                                         'face': {'fam': 'ortstafel', 'kind': 'main' if main else 'minor', 'name': name, 'canton': (m[2] if (m and main) else None)}}]})
                    done.append((P0[0], P0[1]))
                    # litter sign past the exit (1 in 4 exits, tertiary and below, open land)
                    if c['ty'] >= 3 and hseed('lit', wid, round(s)) < 0.25:
                        de = -d; s2 = s + (40.0 + 60.0 * hseed('lt2', wid)) * (1 if (de @ t_) > 0 else -1)
                        if 0 < s2 < L:
                            P2, t2, n2 = way_frame(q, s2); dd = t2 if (t2 @ de) > 0 else -t2
                            r2 = np.array([dd[1], -dd[0]]); pt2 = P2 + r2 * (c['w'] / 2 + 2.0)
                            if not self.bld_within(*pt2, 50.0):
                                tb.add_f(KC['LITTER'], pt2[0], pt2[1], math.atan2(-dd[1], -dd[0]) + 0.26)

    # ---------------------------------------------------------- 31 street-name plates
    def street_names(self):
        tb = self.tb; n = 0
        lamps = [(f[2], f[3]) for f in tb.furn if f[0] == 4]
        kl = cKDTree(np.array(lamps)) if lamps else None
        for nid, lst in tb.node_ways.items():
            if tb.cnt[nid] < 3: continue
            P0 = tb.node_pos[nid]
            if not tb.inside(*P0) or not self.builtup(*P0): continue
            mw = [(w, i) for w, i in lst if 1 <= tb.cls[w]['ty'] <= 5 and not tb.cls[w]['fl'] & 3]
            names = {tb.ways[w][0].get('name') for w, _ in mw if tb.ways[w][0].get('name')}
            if len(names) < 2: continue
            main = min(mw, key=lambda wi: (tb.cls[wi[0]]['ty'], -tb.cls[wi[0]]['w']))[0]
            mname = tb.ways[main][0].get('name'); hwm = max(tb.cls[w]['w'] for w, _ in mw) / 2
            m = self.muni(*P0); bfs = m[0] if m else 0
            seen = set()
            for w, i in mw:
                nm = tb.ways[w][0].get('name')
                if not nm or nm == mname or nm in seen: continue
                ids = tb.ways[w][1]
                if i not in (0, len(ids) - 1): continue
                seen.add(nm)
                dw = away_dir(tb.ways[w][2], i == 0); r = np.array([dw[1], -dw[0]])
                pt = P0 + dw * (hwm + 1.2) + r * (tb.cls[w]['w'] / 2 + 0.7)
                if tb.bld_pad is not None and tb.bld_pad.contains(Point(*pt)): pt = P0 + dw * (hwm + 1.2) - r * (tb.cls[w]['w'] / 2 + 0.7)
                if tb.taken is not None and tb.taken.contains(Point(*pt)): continue
                if tb.bld_pad is not None and tb.bld_pad.contains(Point(*pt)): continue
                face = {'fam': 'streetname', 'name': nm, 'bfs': bfs}
                yaw = math.atan2(dw[1], dw[0])
                if kl is not None and kl.query(pt)[0] < 6.0:          # on a lamp (lamp_village attach.signs: 2.9 m)
                    j = kl.query(pt)[1]; lx, ly = lamps[j]
                    tb.ts.append({'k': KC['STREETNAME'], 'x': round(lx, 2), 'y': round(ly, 2), 'yaw': round(yaw, 4),
                                  'p': [{'part': 'streetname_blue', 'dy': 2.9, 'df': 0.024, 'face': face}]})
                else:
                    tb.ts.append({'k': KC['STREETNAME'], 'x': round(float(pt[0]), 2), 'y': round(float(pt[1]), 2), 'yaw': round(yaw, 4),
                                  'p': [{'part': 'sign_post', 'dy': 0, 'H': 2.6}, {'part': 'streetname_blue', 'dy': 2.45, 'face': face}]})
                n += 1
        tb.stats['streetnames'] = n

    # ---------------------------------------------------------- 29 / 30 direction + advance signs
    def destinations(self, nid, nxt, ty0, here):
        """first 1-2 named places reached leaving node nid along way w (graph walk over motor roads in the OSM block,
        staying on the same or a higher class where possible; cost = length / class weight)"""
        import heapq
        tb = self.tb; blk = tb.block
        wt = {1: 1.0, 2: 1.1, 3: 1.3, 4: 2.0}
        if not hasattr(self, '_G'):
            G = {}
            for wid, (tags, ids, Ed, Nd) in blk['ways'].items():
                hw_ = tags.get('highway', '')
                t = {'primary': 1, 'primary_link': 1, 'trunk': 1, 'secondary': 2, 'secondary_link': 2, 'tertiary': 3, 'tertiary_link': 3,
                     'unclassified': 4}.get(hw_)
                if t is None: continue
                xy = np.stack([Ed / 10.0 - tb.E0, Nd / 10.0 - tb.N0], 1); ids = ids.tolist()
                for k in range(len(ids) - 1):
                    L = float(np.hypot(*(xy[k + 1] - xy[k])))
                    G.setdefault(ids[k], []).append((ids[k + 1], L, t)); G.setdefault(ids[k + 1], []).append((ids[k], L, t))
                    self._pos = getattr(self, '_pos', {}); self._pos[ids[k]] = xy[k]; self._pos[ids[k + 1]] = xy[k + 1]
            self._G = G
            pts = [(t['name'], x, y, t.get('place')) for t, x, y in self.places if t.get('place') in ('city', 'town', 'village')]
            self._pl = pts; self._kp = cKDTree(np.array([[x, y] for _, x, y, _ in pts])) if pts else None
        if self._kp is None: return []
        h = [(0.0, int(nxt), nid)]; seen = {nid}; found = []; P0 = tb.node_pos[nid]; far_d, far_p = 0.0, None
        while h and len(found) < 2:
            cst, u, frm = heapq.heappop(h)
            if u in seen: continue
            seen.add(u)
            if cst > 25000: break
            pu = self._pos.get(u)
            if pu is not None:
                for j in self._kp.query_ball_point(pu, 350.0):
                    nm = self._pl[j][0]
                    if nm != here and nm not in found: found.append(nm)
            for v, L, t in self._G.get(u, []):
                if v in seen: continue
                pen = 1.0 if t <= ty0 else 1.6
                heapq.heappush(h, (cst + L / wt[t] * pen, v, u))
            if pu is not None:
                dd = float(np.hypot(*(pu - P0)))
                if dd > far_d: far_d, far_p = dd, pu
        if len(found) < 2 and far_p is not None and far_d > 150:
            # [r5] beyond the OSM block: the towns / villages lying in the direction the walk went (+-30 deg), towns first
            v = (far_p - P0) / far_d; cand = []
            for nm, kind, x, y in self.far:
                w_ = np.array([x, y]) - P0; dw = float(np.hypot(*w_))
                if dw < 1500 or dw > 30000 or nm == here or nm in found: continue
                if float(w_ @ v) / dw < math.cos(math.radians(30)): continue
                cand.append((0 if kind in ('town', 'city') else 1, dw, nm))
            cand.sort()
            vill = [c for c in cand if c[0] == 1][:1]; towns = [c for c in cand if c[0] == 0][:1]
            for c in sorted(vill + towns, key=lambda c: c[1]):
                if len(found) < 2: found.append(c[2])
        return found[:2]

    def direction_signs(self):
        tb = self.tb; n = 0
        stations = [(x, y) for t, x, y, _ in self.poi if t.get('railway') == 'station']
        for nid, lst in tb.node_ways.items():
            mw = [(w, i) for w, i in lst if 1 <= tb.cls[w]['ty'] <= 3 and not tb.cls[w]['fl'] & 2]
            if tb.cnt[nid] < 3 or len(mw) < 2: continue
            if not any(i in (0, len(tb.ways[w][1]) - 1) for w, i in mw) and len(mw) < 3: continue
            P0 = tb.node_pos[nid]
            if not tb.inside(*P0): continue
            here = self.place_name(*P0) if self.builtup(*P0) else None
            exits = []
            for w, i in mw:
                p = tb.ways[w][2]; ids = tb.ways[w][1]
                dirs = []
                if i < len(ids) - 1: dirs.append((away_dir(p[i:], True), 1, int(ids[i + 1])))
                if i > 0: dirs.append((away_dir(p[:i + 1], False), -1, int(ids[i - 1])))
                for dv, sg, nxt in dirs:
                    c = tb.cls[w]
                    if c['ow'] and ((sg < 0) != c['rev']): continue        # cannot leave against a one-way
                    dest = self.destinations(nid, nxt, c['ty'], here)
                    if any(math.hypot(sx - P0[0], sy - P0[1]) < 1500 and np.dot(dv, (np.array([sx, sy]) - P0) / max(math.hypot(sx - P0[0], sy - P0[1]), 1)) > 0.7 for sx, sy in stations):
                        dest = dest + ['Bahnhof']
                    exits.append((w, dv, dest))
            if sum(1 for e in exits if e[2]) < 2: continue
            for w, dv_in, _ in exits:          # one post per approach (traffic arriving along -dv_in)
                c = tb.cls[w]; d = -dv_in
                arms = []
                for w2, dv, dest in exits:
                    if w2 == w and np.dot(dv, dv_in) > 0.9 or not dest: continue
                    ang = math.degrees(math.atan2(d[0] * dv[1] - d[1] * dv[0], d @ dv))     # + = left
                    if abs(ang) > 150: continue
                    arms.append((ang, dest, w2))
                if not arms: continue
                arms.sort(key=lambda a: (abs(a[0]) > 30, a[0] < 0, a[0]))   # straight, left, right
                inn = self.builtup(*P0)
                pt = P0 - d * 12.0 + np.array([d[1], -d[0]]) * (c['w'] / 2 + 1.0)
                if tb.taken is not None and tb.taken.contains(Point(*pt)): continue
                plates = []; h = 2.1 if inn else 1.5
                for ang, dest, w2 in arms[:4][::-1]:
                    lines = [x for x in dest if x != 'Bahnhof'][:2]
                    pic = None
                    if not lines and 'Bahnhof' in dest: lines = ['Bahnhof']; pic = ['train']
                    if not lines: continue
                    ref = tb.ways[w2][0].get('ref', '')
                    if ref.isdigit() and tb.cls[w2]['ty'] <= 2: pic = (pic or []) + [['main', ref]]
                    scheme = 'blue' if tb.cls[w2]['ty'] <= 2 else 'white'
                    right = ang < -30 if abs(ang) > 30 else True
                    nl = len(lines); H = (1.786 + (nl - 1) * 1.45) * 0.20 * (0.85 if tb.cls[w2]['ty'] <= 2 else 0.72)   # [r7] arms drawn at village size (textatlas SC)
                    part = f'wegweiser_{scheme}_{"R" if right else "L"}{min(nl, 2)}'
                    plates.append({'part': part, 'dy': round(h + H / 2, 3), 'face': {'fam': 'wegweiser', 'scheme': scheme, 'dir': 'R' if right else 'L', 'lines': lines, **({'pictos': pic} if pic else {})}})
                    h += H + 0.05
                if not plates: continue
                tb.ts.append({'k': KC['DIRSIGN'], 'x': round(float(pt[0]), 2), 'y': round(float(pt[1]), 2), 'yaw': round(math.atan2(-d[1], -d[0]), 4),
                              'p': [{'part': 'sign_post', 'dy': 0, 'H': round(h + 0.3, 2)}] + plates})
                n += 1
                # advance sign on main / secondary approaches
                if c['ty'] <= 2 and len(arms) >= 2:
                    p = tb.ways[w][2]; ids = tb.ways[w][1]
                    back = 50.0 if inn else 120.0
                    i0 = [i for ww, i in mw if ww == w][0]
                    q = p[i0::-1] if np.dot(away_dir(p[:i0 + 1], False) if i0 > 0 else -dv_in, dv_in) > 0.5 and i0 > 0 else p[i0:]
                    Lq = float(np.sum(np.linalg.norm(np.diff(q, axis=0), axis=1)))
                    if Lq > back + 5:
                        P2, t2, _ = way_frame(q, back); dd = -t2
                        pt2 = P2 + np.array([dd[1], -dd[0]]) * (c['w'] / 2 + 1.5)
                        if tb.inside(*pt2) and not (tb.taken is not None and tb.taken.contains(Point(*pt2))):
                            aa = [{'angle': -a, 'lines': dest[:2], 'field': None} for a, dest, _ in arms[:3]]
                            tb.ts.append({'k': KC['ADVANCE'], 'x': round(float(pt2[0]), 2), 'y': round(float(pt2[1]), 2), 'yaw': round(math.atan2(-dd[1], -dd[0]), 4),
                                          'p': [{'part': 'advance_blue' if c['ty'] <= 2 else 'advance_white', 'dy': 0, 'face': {'fam': 'advance', 'scheme': 'blue' if c['ty'] <= 2 else 'white', 'arms': aa}}]})
        tb.stats['dirsigns'] = n

    # ---------------------------------------------------------- [roads r6, QA M6] plates clear of houses
    def clear_of_buildings(self):
        """a sign's plates (radius R around the post: direction arms 1.6 m, advance signs 1.3 m, others 0.9 m) must stay clear of
        building footprints + 1.5 m (balconies, eaves): the post is pushed away from the nearest building by what is missing
        (at most 3 m, never onto the carriageway), else the sign is dropped. ("Lütschen" hidden behind a balcony beam)"""
        tb = self.tb
        if tb.bld_in is None or not tb.ts: return
        from shapely.ops import nearest_points
        B = tb.bld_in; keep = []
        for it in tb.ts:
            R = 1.6 if it.get('k') == KC['DIRSIGN'] else 1.3 if it.get('k') == KC['ADVANCE'] else 0.9
            need = R + 1.5; p = Point(it['x'], it['y']); d = B.distance(p)
            if d >= need: keep.append(it); continue
            q = nearest_points(B, p)[0]; v = np.array([p.x - q.x, p.y - q.y]); L = float(np.hypot(*v))
            ok = False
            if L > 1e-3 and need - d <= 3.0:
                np_ = np.array([p.x, p.y]) + v / L * (need - d + 0.1)
                if B.distance(Point(*np_)) >= need and not (tb.taken is not None and tb.taken.contains(Point(*np_))) and tb.inside(*np_):
                    it['x'], it['y'] = round(float(np_[0]), 2), round(float(np_[1]), 2); ok = True; tb.stats['sign_moved_off_bldg'] += 1
            if ok: keep.append(it)
            else: tb.stats['sign_dropped_bldg'] += 1
        tb.ts[:] = keep

    # ---------------------------------------------------------- 32 business arrows
    def business_arrows(self):
        tb = self.tb; n = 0
        biz = [(t, x, y) for t, x, y, _ in self.poi if t.get('name') and (t.get('shop') or t.get('craft') or t.get('office') or t.get('tourism') in ('hotel', 'guest_house', 'hostel')
                                                                        or t.get('landuse') == 'industrial' or t.get('industrial'))]
        if not biz: return
        kb = cKDTree(np.array([[x, y] for _, x, y in biz]))
        for nid, lst in tb.node_ways.items():
            if tb.cnt[nid] < 3: continue
            P0 = tb.node_pos[nid]
            if not tb.inside(*P0): continue
            mains = [(w, i) for w, i in lst if 1 <= tb.cls[w]['ty'] <= 3]
            acc = [(w, i) for w, i in lst if tb.cls[w]['ty'] in (4, 5) and i in (0, len(tb.ways[w][1]) - 1) and not tb.cls[w]['fl'] & 3]
            if not mains or not acc: continue
            for w, i in acc:
                # walk the access network (classes 4-5) up to 1.5 km, collect named businesses within 40 m of it
                import heapq
                h = [(0.0, nid)]; seen = set(); found = {}
                first = tb.ways[w][1][1] if i == 0 else tb.ways[w][1][-2]
                h = [(float(np.linalg.norm(tb.node_pos.get(first, P0) - P0)), int(first))]; seen.add(nid)
                while h:
                    cst, u = heapq.heappop(h)
                    if u in seen or cst > 1500: continue
                    seen.add(u); pu = tb.node_pos.get(u)
                    if pu is None: continue
                    for j in kb.query_ball_point(pu, 40.0):
                        nm = biz[j][0]['name']
                        if nm not in found or found[nm][0] > cst: found[nm] = (cst, biz[j][0])
                    for w2, k2 in tb.node_ways.get(u, []):
                        if tb.cls[w2]['ty'] not in (4, 5): continue
                        ids2 = tb.ways[w2][1]
                        for kk in (k2 - 1, k2 + 1):
                            if 0 <= kk < len(ids2):
                                v = int(ids2[kk]); pv = tb.node_pos.get(v)
                                if pv is not None and v not in seen: heapq.heappush(h, (cst + float(np.linalg.norm(pv - pu)), v))
                if not found: continue
                items = sorted(found.items(), key=lambda kv: kv[1][0])[:4]
                dw = away_dir(tb.ways[w][2], i == 0)
                for wm, im in mains:
                    pm = tb.ways[wm][2]; ids = tb.ways[wm][1]
                    for dv_in, ok in ((away_dir(pm[im:], True), im < len(ids) - 1), (away_dir(pm[:im + 1], False), im > 0)):
                        if not ok: continue
                        d = -dv_in                                   # traffic approaching the mouth
                        side = d[0] * dw[1] - d[1] * dw[0]           # > 0: access to the left
                        if side > 0: continue                        # post only for the approach that turns right into it
                        r = np.array([d[1], -d[0]]); hwm = tb.cls[wm]['w'] / 2
                        pt = P0 - d * 6.0 + r * (hwm + 1.0)
                        if tb.taken is not None and tb.taken.contains(Point(*pt)): continue
                        if tb.bld_pad is not None and tb.bld_pad.contains(Point(*pt)): continue
                        if any(t_['k'] == KC['BIZARROW'] and math.hypot(t_['x'] - pt[0], t_['y'] - pt[1]) < 8 for t_ in tb.ts): continue
                        plates = []; hh = 2.3 + 0.26 * (len(items) - 1)
                        for nm, (cst, t) in items:
                            sch = 'brown' if t.get('tourism') else 'white'
                            plates.append({'part': f'business_{sch}_R', 'dy': round(hh, 3), 'face': {'fam': 'business', 'scheme': sch, 'dir': 'R', 'name': nm}})
                            hh -= 0.26
                        tb.ts.append({'k': KC['BIZARROW'], 'x': round(float(pt[0]), 2), 'y': round(float(pt[1]), 2), 'yaw': round(math.atan2(-d[1], -d[0]), 4),
                                      'p': [{'part': 'sign_post', 'dy': 0, 'H': round(2.3 + 0.26 * (len(items) - 1) + 0.4, 2)}] + plates})
                        n += 1
        tb.stats['bizarrows'] = n

    # ---------------------------------------------------------- 16 vote sign (event)
    def vote_sign(self):
        tb = self.tb
        cand = []
        for key in ('townhall', 'school', 'community_centre'):
            cand += [(x, y) for t, x, y, _ in self.poi if t.get('amenity') == key and tb.inside(x, y)]
            if cand: break
        for x, y in cand[:1]:
            m = self.muni(x, y)
            if not m or m[0] % 5 != 0: continue      # 1 municipality in 5 (hash(bfs) = bfs number, stable)
            rx, ry, yaw, hw = tb.road_edge(x, y)
            if rx is None: continue
            tb.add_f(KC['VOTE'], rx, ry, yaw, variant=0)


def build_kit_v2(tb, cache):
    if os.environ.get('SWISS_ROADS_NOKIT'): return
    KitV2(tb, cache).run()
