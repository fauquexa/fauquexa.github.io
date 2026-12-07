# Walk-network connectivity check over the five ground modules: every OSM walk (footway, path, pedestrian, steps, cycleway,
# crossings, sidewalks) is sampled every 0.5 m; a "loose end" is where the drawn paving along it stops while the way goes on
# for 3 m or more over nothing: no paving of any ground module, no roads carriageway, no parking-lot floor (streets), no
# stair, no building (an entrance). Ends that run into a hand-built module's own area (refs/fps.json: footprints and the
# regions where it carves the site layer; the creek corridor) are listed apart, since that module may draw the walk itself.
# Ways off the ground (layer or level other than 0, bridges' upper decks, tunnels, indoor) are not checked.
#     python conncheck.py [out.json]
import json, math, os, re, sys, base64
import numpy as np
from shapely.geometry import Polygon, LineString, Point, box
from shapely.ops import unary_union
from shapely.strtree import STRtree
HERE = os.path.dirname(os.path.abspath(__file__)); LM = os.path.normpath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, HERE)
LAT0, LON0 = 37.87206, -122.25782
MO = 111320 * math.cos(math.radians(LAT0))
def xz(lat, lon): return ((lon - LON0) * MO, -(lat - LAT0) * 110574)
MODULES = ['grounds', 'grounds2', 'groundsw', 'groundsne', 'groundsse']
SOFT = {'lawn', 'turf', 'dirt', 'ground', 'pool', 'line', 'paint', 'bed', 'mulch', 'water'}

DD = os.environ.get('CONN_DATA')     # optional folder of <module>.js copies (e.g. a backup, for a before/after count)
def read(m):
    src = open(os.path.join(DD, m + '.js') if DD else os.path.join(LM, m, 'data.js'), encoding='utf8').read()
    S = json.loads(re.search(r'export const SURF = (\{.*?\});\n', src, re.S).group(1)); out = {}
    for k, v in S.items():
        if isinstance(v, str):
            a = np.frombuffer(base64.b64decode(v), dtype='<i2').astype(np.int64); i = 0; n = a[i]; i += 1; P = []
            for _ in range(n):
                nr = a[i]; i += 1; R = []
                for _ in range(nr):
                    c = a[i]; i += 1; R.append((a[i:i + 2 * c].reshape(-1, 2) / 100.0).tolist()); i += 2 * c
                if R: P.append(R)
            out[k] = P
        else: out[k] = v
    st = re.search(r'export const STAIRS = (\[.*?\]);\n', src, re.S)
    return out, (json.loads(st.group(1)) if st else [])
pav, stairs = [], []
for m in MODULES:
    S, ST = read(m)
    for k, P in S.items():
        if k in SOFT: continue
        for R in P:
            try: pav.append(Polygon(R[0], R[1:]).buffer(0))
            except Exception: pass
    for s in ST:
        if len(s['pts']) > 1: stairs.append(LineString(s['pts']).buffer(s.get('w', 2) / 2 + 0.3))
cj = json.load(open(os.path.join(LM, 'roads', 'opus', 'carriageway.json')))
pav += [Polygon(p[0], p[1:]).buffer(0) for p in cj['polys']]
src = open(os.path.join(LM, 'streets', 'data.js'), encoding='utf8').read()
D = json.loads(src[src.index('{'):src.rindex('}') + 1])
for L_ in D.get('lots', []): pav += [Polygon([L_['v'][i] for i in t]).buffer(0) for t in L_['t']]
PAV = unary_union(pav).buffer(0.6)
STR = unary_union(stairs) if stairs else Polygon()
bl = json.load(open(os.path.join(LM, 'streets', 'opus', 'refs', 'osm_buildings.json'), encoding='utf8'))['elements']
bnd = {e['id']: xz(e['lat'], e['lon']) for e in bl if e['type'] == 'node'}
bg = []
for e in bl:
    if e['type'] == 'way' and 'building' in e.get('tags', {}):
        pts = [bnd[n] for n in e.get('nodes', []) if n in bnd] or [xz(p['lat'], p['lon']) for p in e.get('geometry', [])]
        if len(pts) > 3: bg.append(Polygon(pts).buffer(0))
BLD = unary_union(bg).buffer(0.8)
F = json.load(open(os.path.join(LM, 'grounds', 'opus', 'refs', 'fps.json')))
mods = []
for k, v in F.items():
    if 'error' in v or k.startswith('grounds') or k in ('roads', 'streets', 'trees', 'tidyground', 'statues'): continue
    gs = []
    if v.get('footprint'): gs.append(Polygon(v['footprint']).buffer(0))
    for r in v.get('carveRegions', []):
        if 'site' in (r.get('layers') or []) or k in ('doe', 'campanile', 'esplanade', 'physics', 'bancroft', 'stacks'): gs.append(Polygon(r['poly']).buffer(0))
    if gs: mods.append((k, unary_union(gs)))
# the Strawberry Creek corridor (creek/data.js SITE + HOLE): the ground modules leave it to the creek module and the old site
csrc = open(os.path.join(LM, 'creek', 'data.js'), encoding='utf8').read(); cp = []
for nm in ('SITE', 'HOLE'):
    m_ = re.search(r'export const ' + nm + r' = (\[.*?\]);\n', csrc, re.S)
    if m_: cp += [Polygon(p).buffer(0).buffer(0.5) for p in json.loads(m_.group(1))]
if cp: mods.append(('creek', unary_union(cp)))
MAPB = box(-800, -500, 790, 425)

osm = json.load(open(os.path.join(LM, '..', 'life', 'opus', 'refs', 'osm_ways.json'), encoding='utf8'))['elements']
ND = {e['id']: xz(e['lat'], e['lon']) for e in osm if e['type'] == 'node'}
WALK = ('footway', 'path', 'pedestrian', 'steps', 'cycleway')
from shapely.prepared import prep
pP, pS, pB = prep(PAV), prep(STR), prep(BLD)
pM = [(k, prep(g)) for k, g in mods]
ends = []
for w in osm:
    if w['type'] != 'way': continue
    t = w.get('tags', {})
    if t.get('highway') not in WALK or t.get('area') == 'yes' or t.get('indoor') == 'yes' or t.get('tunnel') or t.get('layer', '0') not in ('0',) or t.get('level', '0') not in ('0',) or t.get('access') in ('private', 'no'): continue
    pts = [ND[n] for n in w['nodes'] if n in ND]
    if len(pts) < 2: continue
    L = LineString(pts)
    if not L.intersects(MAPB): continue
    n = max(2, int(L.length / 0.5) + 1)
    S = [L.interpolate(i / (n - 1), normalized=True) for i in range(n)]
    cov = [pP.contains(p) or pS.contains(p) for p in S]
    ins = [pB.contains(p) for p in S]
    # loose ends: a covered sample followed (either way along the line) by >= 6 uncovered samples (3 m) not in a building
    for dirn in (1, -1):
        idx = range(n) if dirn == 1 else range(n - 1, -1, -1)
        idx = list(idx)
        for a in range(len(idx) - 6):
            i = idx[a]
            if not cov[i]: continue
            nxt = [idx[a + j] for j in range(1, 7)]
            if any(cov[j] or ins[j] for j in nxt): continue
            if not MAPB.contains(S[nxt[-1]]): continue
            p = S[nxt[2]]
            inmod = [k for k, g in pM if g.contains(p)]
            # length of the uncovered run
            run = 0
            for j in idx[a + 1:]:
                if cov[j] or ins[j]: break
                run += 1
            ends.append(dict(way=w['id'], hw=t.get('highway'), fw=t.get('footway'), at=[round(S[i].x, 1), round(S[i].y, 1)], gap=round(run * L.length / (n - 1), 1), mod=inmod[0] if inmod else None))
# one end per (way, place)
seen, out = set(), []
for e in ends:
    key = (e['way'], round(e['at'][0] / 3), round(e['at'][1] / 3))
    if key in seen: continue
    seen.add(key); out.append(e)
own = [e for e in out if not e['mod']]; mod = [e for e in out if e['mod']]
print('loose walk ends: %d in the ground modules\' own areas, %d running into a hand-built module\'s area' % (len(own), len(mod)))
for e in sorted(own, key=lambda e: -e['gap'])[:80]: print('  ', e)
print('-- into module areas')
for e in sorted(mod, key=lambda e: (e['mod'], -e['gap'])): print('  ', e)
if len(sys.argv) > 1: json.dump(out, open(sys.argv[1], 'w'), indent=0)
