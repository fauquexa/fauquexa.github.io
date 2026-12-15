import numpy as np, json, math, os
from shapely.geometry import Polygon
import common as C
os.environ['PYTHONUTF8'] = '1'
rng = np.random.default_rng(7)
def bh(t):
    for k in ('height', 'building:height'):
        if k in t:
            try: return float(str(t[k]).split()[0].replace('m', ''))
            except Exception: pass
    if 'building:levels' in t:
        try: return float(str(t['building:levels']).split(';')[0])*3.6 + 2
        except Exception: pass
    return None
def obb(poly_xz):
    p = Polygon(poly_xz)
    if not p.is_valid or p.area < 30: p = p.buffer(0)
    if p.is_empty or p.area < 30: return None
    r = p.minimum_rotated_rectangle
    c = np.array(r.exterior.coords)[:4]
    e0 = c[1]-c[0]; e1 = c[2]-c[1]
    l0 = np.hypot(*e0); l1 = np.hypot(*e1)
    if l0 < 1 or l1 < 1: return None
    # use longer edge as local x
    if l0 >= l1: e = e0; a, b = l0, l1
    else: e = e1; a, b = l1, l0
    th = math.atan2(e[1], e[0])
    cx, cz = c[:, 0].mean(), c[:, 1].mean()
    return cx, cz, a, b, th, p.area
PAL_SF = [(224,218,208),(206,200,192),(184,186,190),(214,200,180),(192,178,164),(226,222,214),(200,190,176),(170,176,184)]
PAL_GLASS = [(120,142,164),(104,128,152),(150,166,182),(132,148,160),(176,184,190)]
PAL_BLOCK = [(176,150,128),(196,186,170),(160,146,136),(142,124,110),(206,204,198),(184,168,148),(150,152,140)]
def pack(c): return float(int(c[0]) + 256*int(c[1]) + 65536*int(c[2]))
recs = {'sf': [], 'eb': [], 'blk': []}
def load(n):
    return json.load(open(f'osm_{n}.json', encoding='utf8'))['elements']
seen = set()
# --- SF
cand = []
for n in ('sf_tall', 'sf_core'):
    for e in load(n):
        if e['id'] in seen or e['type'] != 'way' or 'geometry' not in e: continue
        seen.add(e['id'])
        h = bh(e.get('tags', {}))
        if h is None: h = 12.0 if n == 'sf_core' else None
        if h is None or h < 8: continue
        g = e['geometry']; lat = np.array([p['lat'] for p in g]); lon = np.array([p['lon'] for p in g])
        x, z = C.ll2xz(lat, lon)
        o = obb(np.stack([x, z], 1))
        if o is None: continue
        cand.append((h, o, e.get('tags', {}).get('name')))
print('sf candidates', len(cand))
SPECIAL = {'Salesforce Tower', 'Transamerica Pyramid'}
cand.sort(key=lambda t: -(t[0] + 0.0004*t[1][5]))
# keep: all >= 45 m, then fill with mid-rise by footprint*height priority up to budget
sel = [c for c in cand if c[0] >= 45]
rest = [c for c in cand if c[0] < 45 and c[1][5] > 450]
rest.sort(key=lambda t: -(t[0]*t[1][5]))
sel += rest[:max(0, 3000-len(sel))]
print('sf selected', len(sel), 'tall', sum(1 for c in sel if c[0] >= 45))
special_out = []
for h, (cx, cz, a, b, th, area), name in sel:
    if name in SPECIAL:
        special_out.append(dict(name=name, x=float(cx), z=float(cz), a=float(a), b=float(b), th=float(th), h=float(h), y=float(C.height(np.array([cx]), np.array([cz]))[0][0]))); continue
    gy = float(C.height(np.array([cx]), np.array([cz]))[0][0])
    base = gy - 4.0
    col = PAL_GLASS[rng.integers(len(PAL_GLASS))] if h > 90 else PAL_SF[rng.integers(len(PAL_SF))]
    glow = 0.35 + 0.65*rng.random()
    recs['sf'].append((cx, base, cz, th, a, h+4.0, b, pack(col), glow))
# --- East Bay towers
for e in load('eb_tall'):
    if e['type'] != 'way' or 'geometry' not in e: continue
    h = bh(e.get('tags', {}))
    if h is None or h < 20: continue
    g = e['geometry']; lat = np.array([p['lat'] for p in g]); lon = np.array([p['lon'] for p in g])
    x, z = C.ll2xz(lat, lon); o = obb(np.stack([x, z], 1))
    if o is None: continue
    cx, cz, a, b, th, area = o
    if abs(cx) < 2000 and abs(cz) < 1500 and C.ex_sdist(np.array([cx]), np.array([cz]))[0] < 20: continue
    gy = float(C.height(np.array([cx]), np.array([cz]))[0][0])
    col = PAL_GLASS[rng.integers(len(PAL_GLASS))] if h > 70 else PAL_SF[rng.integers(len(PAL_SF))]
    recs['eb'].append((cx, gy-3.0, cz, th, a, h+3.0, b, pack(col), 0.3 + 0.7*rng.random()))
print('eb', len(recs['eb']))
# --- procedural blocks around the campus (East Bay flats)
dens = np.load('dens.npy').astype(np.float32); cls = np.load('cls.npy'); N = dens.shape[0]; S = 2*C.R/N
CX, CZ = 0.0, -150.0
step = 78.0
gx = np.arange(-4200, 4200, step); gz = np.arange(-4200, 4200, step)
X, Z = np.meshgrid(gx, gz)
X = X + rng.uniform(-0.35, 0.35, X.shape)*step; Z = Z + rng.uniform(-0.35, 0.35, Z.shape)*step
X = X.ravel(); Z = Z.ravel()
rr = np.hypot(X-CX, Z-CZ)
m = (rr < 4200)
X, Z = X[m], Z[m]
ti = ((X+C.R)/S).astype(int); tj = ((Z+C.R)/S).astype(int)
d = dens[tj, ti]; cl = cls[tj, ti]
sd = C.ex_sdist(X, Z)
keep = (d > 0.28) & np.isin(cl, (21, 22, 23, 24)) & (sd > 25)
H, _, land = C.height(X[keep], Z[keep])
Xk, Zk, dk, Hk, lk = X[keep], Z[keep], d[keep], H, land
# slope filter
H2 = C.height(Xk+40, Zk)[0]; H3 = C.height(Xk, Zk+40)[0]
slope = np.hypot(H2-Hk, H3-Hk)/40
ok = lk & (Hk > -49.0) & (slope < 0.25)
Xk, Zk, dk, Hk = Xk[ok], Zk[ok], dk[ok], Hk[ok]
print('blocks', len(Xk))
# thin out with distance so the count stays within budget
dist = np.hypot(Xk-CX, Zk-CZ)
prob = np.clip(1.25 - dist/4600, 0.25, 1.0)
sel = rng.random(len(Xk)) < prob
Xk, Zk, dk, Hk = Xk[sel], Zk[sel], dk[sel], Hk[sel]
print('blocks kept', len(Xk))
for x, z, dd, h0 in zip(Xk, Zk, dk, Hk):
    w = 36 + 26*rng.random()*(0.6+dd); l = 30 + 22*rng.random()*(0.6+dd)
    hh = 6 + 9*dd + 6*rng.random()
    th = (-0.20 if rng.random() < 0.8 else 1.37) + rng.normal(0, 0.03)
    col = PAL_BLOCK[rng.integers(len(PAL_BLOCK))]
    recs['blk'].append((x, h0-2.0, z, th, w, hh+2.0, l, pack(col), 0.2 + 0.8*rng.random()))
# --- write
buf = bytearray(); groups = []
for name in ('sf', 'eb', 'blk'):
    r = np.array(recs[name], np.float32).reshape(-1, 9)
    A = np.ascontiguousarray(r[:, [0, 1, 2, 3]]); B = np.ascontiguousarray(r[:, [4, 5, 6, 7]]); G = np.clip(r[:, 8]*255, 0, 255).astype(np.uint8)
    off = len(buf)
    buf += A.tobytes(); buf += B.tobytes(); buf += G.tobytes()
    buf += b'\0'*((4-len(buf) % 4) % 4)
    groups.append(dict(name=name, count=len(r), off=off))
open('out/city.bin', 'wb').write(buf)
json.dump(dict(groups=groups, special=special_out), open('out/city.json', 'w'))
print(groups, len(buf)//1024, 'KB', special_out)
