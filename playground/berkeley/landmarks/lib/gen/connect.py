# Fills the gaps in the walk network of the five ground modules (the loose ends conncheck.py lists): every stretch of a
# paved OSM walk (footway, sidewalk, pedestrian, cycleway, a path with a paved surface; no crossings, steps, private or
# indoor ways) that runs 1.5 .. 60 m over nothing while touching the drawn network (or an entrance) at one end at least
# (at most 30 m when it touches only one end) is drawn: the OSM line buffered to its width (tag, else 2.0 m; sidewalks
# 2.0, pedestrian 4, cycleway 2.5), in the material of its surface tag, inside the module that owns the spot - never in a
# building, the roads carriageway, a parking-lot floor, a hand-built module's area (refs/fps.json) or the creek corridor.
# The new paving is cut out of the module's lawn/bed layers. Run after the modules' own generators and before roadsplit.py:
# Crossings (footway=crossing) that stop short of the kerb get their kerb ramp: a 2.5 m concrete strip over the gap (<= 10 m,
# both ends drawn), never on the carriageway or a road island.
#     python connect.py && python roadsplit.py
import json, math, os, re, sys, base64
import numpy as np
import shapely
from shapely.geometry import Polygon, LineString, Point, box
from shapely.ops import unary_union
from shapely.prepared import prep
HERE = os.path.dirname(os.path.abspath(__file__)); LM = os.path.normpath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, HERE)
from roadsplit import read_surf, to_geom, enc_b64, enc_json, polys, clean, AREAS, area, MODULES, xz, CW, LOTS, BLD   # noqa: E402  (shared inputs)
SOFT = {'lawn', 'turf', 'dirt', 'ground', 'pool', 'line', 'paint', 'water'}
MAT = {'asphalt': 'asphalt', 'concrete': 'concrete', 'paved': 'concrete', 'paving_stones': 'pavers', 'sett': 'pavers',
       'brick': 'brick', 'compacted': 'dg', 'fine_gravel': 'dg', 'wood': 'wood'}
UNPAVED = ('dirt', 'ground', 'grass', 'unpaved', 'gravel', 'earth', 'mud', 'sand', 'woodchips', 'pebblestone')

# hand-built modules' own areas and the creek corridor
F = json.load(open(os.path.join(LM, 'grounds', 'opus', 'refs', 'fps.json')))
mg = []
for k, v in F.items():
    if 'error' in v or k.startswith('grounds') or k in ('roads', 'streets', 'trees', 'tidyground', 'statues'): continue
    if v.get('footprint'): mg.append(Polygon(v['footprint']).buffer(0))
    for r in v.get('carveRegions', []):
        if 'site' in (r.get('layers') or []) or k in ('doe', 'campanile', 'esplanade', 'physics', 'bancroft', 'stacks'): mg.append(Polygon(r['poly']).buffer(0))
MODS = unary_union(mg)
# the grounds module's claimed corridors (grounds/opus/gen/manual.json "claim") are ground, not module area
man = json.load(open(os.path.join(LM, 'grounds', 'opus', 'gen', 'manual.json')))
CLAIM = unary_union([LineString(c['pts']).buffer(c['w'] / 2) for k, c in man.get('claim', {}).items() if not k.startswith('_')])
MODS = MODS.difference(CLAIM)
csrc = open(os.path.join(LM, 'creek', 'data.js'), encoding='utf8').read(); cp = []
for nm in ('SITE', 'HOLE'):
    m_ = re.search(r'export const ' + nm + r' = (\[.*?\]);\n', csrc, re.S)
    if m_: cp += [Polygon(p).buffer(0).buffer(0.5) for p in json.loads(m_.group(1))]
CREEK = unary_union(cp)
cjs = json.load(open(os.path.join(LM, 'roads', 'opus', 'carriageway.json')))
ISL = unary_union([Polygon(p).buffer(0) for p in cjs.get('islands', []) if len(p) > 2])     # road islands (roads draws them)
NOGO = unary_union([BLD.buffer(0.05, join_style='mitre'), CW, LOTS, MODS, CREEK, ISL.buffer(0.3)])

# current paving of all five modules + stairs
DATA, pav, stairs = {}, [], []
for m in MODULES:
    src, mt, S, P = read_surf(m)
    DATA[m] = (src, mt, S, P)
    for k, v in P.items():
        if k not in SOFT and k not in ('mulch', 'bed'): pav.append(to_geom(v))
    st = re.search(r'export const STAIRS = (\[.*?\]);\n', src, re.S)
    for s in (json.loads(st.group(1)) if st else []):
        if len(s['pts']) > 1: stairs.append(LineString(s['pts']).buffer(s.get('w', 2) / 2 + 0.3))
PAV = unary_union(pav + [CW, LOTS])
COVER = prep(PAV.buffer(0.6).union(unary_union(stairs) if stairs else Polygon()))
INB = prep(BLD.buffer(0.8))
MAPB = box(-800, -500, 790, 425)

osm = json.load(open(os.path.join(LM, '..', 'life', 'opus', 'refs', 'osm_ways.json'), encoding='utf8'))['elements']
ND = {e['id']: xz(e['lat'], e['lon']) for e in osm if e['type'] == 'node'}
add = {m: {} for m in MODULES}
filled = []
for w in osm:
    if w['type'] != 'way': continue
    t = w.get('tags', {}); h = t.get('highway')
    if h not in ('footway', 'path', 'pedestrian', 'cycleway') or t.get('area') == 'yes' or t.get('indoor') == 'yes' or t.get('tunnel') \
            or t.get('layer', '0') != '0' or t.get('level', '0') != '0' or t.get('access') in ('private', 'no') or t.get('bridge'): continue
    XING = t.get('footway') == 'crossing' or t.get('cycleway') == 'crossing'
    surf = t.get('surface')
    if not XING and (surf in UNPAVED or (h == 'path' and surf not in MAT)): continue
    pts = [ND[n] for n in w['nodes'] if n in ND]
    if len(pts) < 2: continue
    L = LineString(pts)
    if not L.intersects(MAPB): continue
    wd = float(t['width']) if re.match(r'^[0-9.]+$', t.get('width', '')) else {'pedestrian': 4.0, 'cycleway': 2.5}.get(h, 2.0)
    wd = min(max(wd, 1.5), 6.0)
    n = max(2, int(L.length / 0.5) + 1); step = L.length / (n - 1)
    S = [L.interpolate(i * step) for i in range(n)]
    cov = [COVER.contains(p) or INB.contains(p) for p in S]
    i = 0
    while i < n:
        if cov[i]: i += 1; continue
        j = i
        while j < n and not cov[j]: j += 1
        run = (j - i) * step; left = i > 0; right = j < n
        if XING:     # a crossing that stops short of the kerb: its kerb ramp, 2.5 m wide, across the strip (both ends drawn, <= 10 m)
            ok = left and right and 1.5 <= run <= 10
        else: ok = (left or right) and 1.5 <= run <= (60 if (left and right) else 30)
        if ok:
            a, b = max(0, i - 1) * step, min(n - 1, j) * step
            seg = shapely.ops.substring(L, a, b)
            g = (seg.buffer(1.25, cap_style='flat') if XING else seg.buffer(wd / 2, cap_style='round', join_style='round', quad_segs=6)).difference(NOGO)
            mat = 'concrete' if XING else MAT.get(surf, 'concrete')
            for m in MODULES:
                gm = g.intersection(area(m))
                if gm.area > 0.5:
                    add[m].setdefault(mat, []).append(gm); filled.append((w['id'], m, round(run, 1), [round(S[i].x, 1), round(S[i].y, 1)]))
        i = j
print('filled stretches', len(filled))
for m in MODULES:
    src, mt, S, P = DATA[m]
    if not add[m]: continue
    b64 = isinstance(next(iter(S.values())), str)
    S2 = dict(S); new_all = Polygon()
    for mat, gs in add[m].items():
        new = unary_union(gs).difference(PAV)        # never over existing paving
        new = clean(new)
        if new.is_empty: continue
        new_all = new_all.union(new)
        cur = to_geom(P.get(mat, []))
        merged = clean(cur.union(new))
        S2[mat] = enc_b64(merged) if b64 else enc_json(merged)
        print(m, mat, '+%.0f m2' % new.area)
    for k in ('lawn', 'mulch', 'bed', 'ground', 'turf', 'dirt'):
        if k in P and not new_all.is_empty:
            cur = to_geom(P[k]); cut = clean(cur.difference(new_all))
            S2[k] = enc_b64(cut) if b64 else enc_json(cut)
    js = 'export const SURF = ' + json.dumps(S2, separators=(',', ':')) + ';\n'
    open(os.path.join(LM, m, 'data.js'), 'w', encoding='utf8').write(src[:mt.start()] + js + src[mt.end():])
json.dump(filled, open(os.path.join(HERE, 'connect_last.json'), 'w'))
