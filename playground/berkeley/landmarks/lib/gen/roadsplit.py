# Car roads of the five ground modules -> the roads module's dark asphalt, kerbs and paint (see ../SLAB.md).
# Run after any regeneration of a ground module's data.js (grounds: export.py, grounds2/groundsw/groundsne/groundsse: make.py):
#     python roadsplit.py            (all five; idempotent: a previous 'road' layer is merged back first)
# For each module:
#   * 'road' layer: the part of its asphalt under an OSM way a car can use (primary .. service, incl. driveways and parking
#     aisles) and its asphalt surface parking (amenity=parking); remnants narrower than 1.2 m left beside them go with it.
#     The rest of the asphalt (footways, paths) stays the lighter 'asphalt' walk slab.
#   * KERBS: along the road layer's outline, except where it meets the roads carriageway, another module's road, a parking-lot
#     floor of landmarks/streets, a building, or the module's own area border; oriented with the road on the left (the
#     roads module's convention). Written to ../kerbs.js, read by ../slab.js (height field + kerb geometry).
#   * PAINT: continental crosswalks where an OSM crossing way runs over the road layer, and edge lines 0.35 m inside the kerbs
#     of the Hearst Mining Circle loop.
import json, math, os, re, base64, sys
import numpy as np
import shapely
from shapely.geometry import Polygon, LineString, MultiLineString, Point, box
from shapely.ops import unary_union, linemerge
HERE = os.path.dirname(os.path.abspath(__file__)); LM = os.path.normpath(os.path.join(HERE, '..', '..'))
LAT0, LON0 = 37.87206, -122.25782
MO = 111320 * math.cos(math.radians(LAT0))
def xz(lat, lon): return ((lon - LON0) * MO, -(lat - LAT0) * 110574)
MODULES = ['grounds', 'grounds2', 'groundsw', 'groundsne', 'groundsse']
AREAS = {'grounds': [(-305, -230, 185, 240)], 'grounds2': [(-262, -1e4, 132, -230), (-232, 240, 142, 1e4)],
         'groundsw': [(-1e4, -1e4, -305, 1e4), (-305, 240, -232, 1e4), (-305, -1e4, -262, -230)],
         'groundsne': [(185, -1e4, 1e4, 96), (132, -1e4, 185, -230)], 'groundsse': [(185, 96, 1e4, 1e4), (142, 240, 185, 1e4)]}
def area(m): return unary_union([box(*b) for b in AREAS[m]]).intersection(box(-900, -600, 900, 600))
CAR = ('motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'primary_link', 'secondary_link', 'tertiary_link', 'unclassified',
       'residential', 'living_street', 'service')
HALF = {'service': 3.4, 'unclassified': 4.5, 'residential': 4.5, 'living_street': 4.0, 'tertiary': 6.0, 'secondary': 7.0, 'primary': 7.5}

def polys(g):
    if g.is_empty: return []
    if g.geom_type == 'Polygon': return [g]
    return [p for p in getattr(g, 'geoms', []) if p.geom_type == 'Polygon' and not p.is_empty] + \
           [q for p in getattr(g, 'geoms', []) if p.geom_type == 'MultiPolygon' for q in p.geoms]
def clean(g): return unary_union([p.buffer(0) for p in polys(g) if p.area > 0.02]) if not g.is_empty else g

# ------------------------------------------------------------------ module SURF read/write (grounds: base64 Int16 cm; others: JSON)
def read_surf(m):
    src = open(os.path.join(LM, m, 'data.js'), encoding='utf8').read()
    mt = re.search(r'export const SURF = (\{.*?\});\n', src, re.S)
    S = json.loads(mt.group(1)); out = {}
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
    return src, mt, S, out
def to_geom(P):
    gs = []
    for R in P:
        try: gs.append(Polygon(R[0], R[1:]).buffer(0))
        except Exception: pass
    return unary_union(gs) if gs else Polygon()
def enc_b64(g, TILE=32):
    g = shapely.set_precision(g, 0.0); pieces = []
    x0, z0, x1, z1 = g.bounds
    for i in range(int(np.floor(x0 / TILE)), int(np.floor(x1 / TILE)) + 1):
        for j in range(int(np.floor(z0 / TILE)), int(np.floor(z1 / TILE)) + 1):
            pieces += [p for p in polys(g.intersection(box(i * TILE, j * TILE, (i + 1) * TILE, (j + 1) * TILE))) if p.area > 0.05]
    out = [len(pieces)]
    for p in pieces:
        rings = [p.exterior] + list(p.interiors); out.append(len(rings))
        for r in rings:
            c = np.asarray(r.coords)[:-1]; out.append(len(c)); out += list(np.round(c * 100).astype(int).ravel())
    return base64.b64encode(np.asarray(out, dtype=np.int16).tobytes()).decode()
def enc_json(g):
    out = []
    for p in polys(g):
        if p.area < 0.05: continue
        out.append([[[round(x, 2), round(z, 2)] for x, z in list(r.coords)[:-1]] for r in [p.exterior] + list(p.interiors)])
    return out

# ------------------------------------------------------------------ shared inputs
osm = json.load(open(os.path.join(LM, '..', 'life', 'opus', 'refs', 'osm_ways.json'), encoding='utf8'))['elements']
ND = {e['id']: xz(e['lat'], e['lon']) for e in osm if e['type'] == 'node'}
WAYS = [e for e in osm if e['type'] == 'way']
def way_line(w):
    pts = [ND[n] for n in w['nodes'] if n in ND]
    return LineString(pts) if len(pts) > 1 else None
car_lines, cross_lines, loop_lines = [], [], []
for w in WAYS:
    t = w.get('tags', {}); h = t.get('highway'); g = way_line(w)
    if g is None: continue
    if h in CAR and t.get('area') != 'yes' and t.get('access') not in ('no',) and t.get('tunnel') not in ('yes',) and t.get('layer', '0') in ('0', '1') :
        half = float(t['width']) / 2 + 0.6 if re.match(r'^[0-9.]+$', t.get('width', '')) else HALF.get(h.replace('_link', ''), 3.4)
        if t.get('service') in ('driveway', 'alley'): half = min(half, 2.8)
        car_lines.append((g, half))
        if 'Hearst Mining Circle' in t.get('name', ''): loop_lines.append(g)
    if h == 'footway' and t.get('footway') == 'crossing': cross_lines.append(g)
CARB = unary_union([g.buffer(h, cap_style='flat') for g, h in car_lines] + [g.buffer(h * 0.9) for g, h in car_lines])
mis = json.load(open(os.path.join(LM, 'streets', 'opus', 'refs', 'osm_parking.json'), encoding='utf8'))['elements']
park = []
for e in mis:
    if e['type'] == 'way' and e.get('tags', {}).get('amenity') == 'parking' and e.get('tags', {}).get('parking', 'surface') == 'surface' and 'geometry' in e:
        pts = [xz(p['lat'], p['lon']) for p in e['geometry']]
        if len(pts) > 3: park.append(Polygon(pts).buffer(0))
PARK = unary_union(park) if park else Polygon()
cj = json.load(open(os.path.join(LM, 'roads', 'opus', 'carriageway.json')))
CW = unary_union([Polygon(p[0], p[1:]).buffer(0) for p in cj['polys']])
def streets_lots():
    src = open(os.path.join(LM, 'streets', 'data.js'), encoding='utf8').read()
    D = json.loads(src[src.index('{'):src.rindex('}') + 1]); gs = []
    for L_ in D.get('lots', []): gs += [Polygon([L_['v'][i] for i in t]).buffer(0) for t in L_['t']]
    return unary_union(gs) if gs else Polygon()
LOTS = streets_lots()
bl = json.load(open(os.path.join(LM, 'streets', 'opus', 'refs', 'osm_buildings.json'), encoding='utf8'))['elements']
bnd = {e['id']: xz(e['lat'], e['lon']) for e in bl if e['type'] == 'node'}
bg = []
for e in bl:
    if e['type'] == 'way' and 'building' in e.get('tags', {}) and e.get('tags', {}).get('layer', '0') not in ('-1', '-2'):
        pts = [bnd[n] for n in e.get('nodes', []) if n in bnd] or [xz(p['lat'], p['lon']) for p in e.get('geometry', [])]
        if len(pts) > 3: bg.append(Polygon(pts).buffer(0))
BLD = unary_union(bg)

def main():
    # ------------------------------------------------------------------ split
    ROADS, DATA = {}, {}
    for m in MODULES:
        src, mt, S, P = read_surf(m)
        if 'road' in P:   # idempotent: merge back
            P['asphalt'] = P.get('asphalt', []) + P['road']; del P['road']
        A = to_geom(P.get('asphalt', []))
        road = A.intersection(CARB.union(PARK))
        walk = A.difference(road)
        # walk remnants narrower than 1.2 m (slivers along the road edge) go with the road
        wide = walk.buffer(-0.6, join_style='mitre').buffer(0.6, join_style='mitre').intersection(walk)
        road = clean(road.union(walk.difference(wide)))
        walk = clean(wide)
        ROADS[m] = road; DATA[m] = (src, mt, S, P, walk)
        print(m, 'asphalt %.0f m2 -> road %.0f + walk %.0f' % (A.area, road.area, walk.area))

    # ------------------------------------------------------------------ kerbs, paint
    def enc_lines(lines):
        out = []
        for g in lines:
            c = np.round(np.asarray(g.coords) * 100).astype(np.int64)
            if len(c) < 2: continue
            out.append(len(c)); x, z = c[0]
            out += [x // 32768, x % 32768, z // 32768, z % 32768]
            d = np.diff(c, axis=0)
            if np.abs(d).max() > 32000: continue
            out += list(d.ravel())
        return base64.b64encode(np.asarray(out, dtype=np.int16).tobytes()).decode()
    def lines_of(g):
        if g.is_empty: return []
        if g.geom_type == 'LineString': return [g]
        if g.geom_type == 'MultiLineString': return list(g.geoms)
        return [q for p in getattr(g, 'geoms', []) for q in lines_of(p)]
    KERB, PAINT = {}, {}
    allroads = unary_union(list(ROADS.values()))
    for m in MODULES:
        road = ROADS[m]; A = area(m)
        others = unary_union([ROADS[o] for o in MODULES if o != m])
        rings = []
        for p in polys(shapely.geometry.polygon.orient(road, 1.0) if road.geom_type == 'Polygon' else road):
            p = shapely.geometry.polygon.orient(p, 1.0)            # exterior CCW, holes CW: the road is on the left of travel
            rings += [LineString(p.exterior.coords)] + [LineString(r.coords) for r in p.interiors]
        no = unary_union([CW.buffer(0.3), others.buffer(0.3), LOTS.buffer(0.3), BLD.buffer(0.3), A.boundary.buffer(0.3)])
        ks = []
        for r in rings:
            for piece in lines_of(r.difference(no)):
                if piece.length > 0.8: ks.append(piece.simplify(0.03))
        KERB[m] = ks
        # crosswalks: bars 0.5 m wide every 1.0 m across, 3 m long along the traffic, where a crossing way runs over the road
        bars = []
        for c in cross_lines:
            seg = c.intersection(road.buffer(-0.25))
            for s in lines_of(seg):
                if s.length < 2: continue
                L = s.length; n = int((L - 0.3) // 1.0)
                for k in range(n + 1):
                    q = s.interpolate(0.15 + 0.25 + k * (L - 0.8) / max(n, 1)); a = s.interpolate(max(0, s.project(q) - 0.25)); b = s.interpolate(min(L, s.project(q) + 0.25))
                    dx, dz = b.x - a.x, b.y - a.y; l = math.hypot(dx, dz) or 1; dx /= l; dz /= l
                    # bar: 0.5 m along the crossing, 3 m across it (= along the traffic)
                    tx, tz = -dz, dx
                    bars.append(Polygon([(q.x - dx * 0.25 - tx * 1.5, q.y - dz * 0.25 - tz * 1.5), (q.x + dx * 0.25 - tx * 1.5, q.y + dz * 0.25 - tz * 1.5),
                                         (q.x + dx * 0.25 + tx * 1.5, q.y + dz * 0.25 + tz * 1.5), (q.x - dx * 0.25 + tx * 1.5, q.y - dz * 0.25 + tz * 1.5)]))
        paint = unary_union(bars).intersection(road.buffer(-0.2)) if bars else Polygon()
        # edge lines of the Mining Circle loop (0.12 m wide, 0.35 m inside the kerbs)
        if loop_lines:
            zone = unary_union([g.buffer(7) for g in loop_lines]).intersection(road)
            el = []
            for k in ks:
                if not k.intersects(zone): continue
                off = k.intersection(zone.buffer(0.5))
                for s in lines_of(off):
                    if s.length < 3: continue
                    o = s.offset_curve(0.35)    # left of travel = into the road
                    if not o.is_empty: el.append(o.buffer(0.06, cap_style='flat'))
            if el: paint = paint.union(unary_union(el).intersection(road.buffer(-0.2)).difference(unary_union(bars).buffer(0.5) if bars else Polygon()))
        PAINT[m] = clean(paint) if not paint.is_empty else paint
        print(m, 'kerbs', len(ks), '%.0f m' % sum(k.length for k in ks), '| paint %.1f m2' % PAINT[m].area)

    # ------------------------------------------------------------------ write
    for m in MODULES:
        src, mt, S, P, walk = DATA[m]
        b64 = isinstance(next(iter(S.values())), str)
        S2 = dict(S)
        if b64:
            S2['asphalt'] = enc_b64(walk); S2['road'] = enc_b64(ROADS[m])
            if not PAINT[m].is_empty: S2['paint'] = enc_b64(PAINT[m])
            else: S2.pop('paint', None)
        else:
            S2['asphalt'] = enc_json(walk); S2['road'] = enc_json(ROADS[m]); S2['paint'] = enc_json(PAINT[m]) if not PAINT[m].is_empty else []
        S2.pop('road', None) if not ROADS[m].area else None
        js = 'export const SURF = ' + json.dumps(S2, separators=(',', ':')) + ';\n'
        src2 = src[:mt.start()] + js + src[mt.end():]
        open(os.path.join(LM, m, 'data.js'), 'w', encoding='utf8').write(src2)
    with open(os.path.join(LM, 'lib', 'kerbs.js'), 'w', encoding='utf8') as f:
        f.write('// generated by lib/gen/roadsplit.py - kerbs along the car roads the ground modules draw (roads module packing: per line\n'
                '// [n, xhi, xlo, zhi, zlo, dx, dz, ...] Int16 cm, the road on the left of travel); do not edit by hand\n')
        f.write('export const KERBS_GROUND = ' + json.dumps({m: enc_lines(KERB[m]) for m in MODULES}) + ';\n')
    print('wrote data.js x5 and lib/kerbs.js')


if __name__ == '__main__': main()
