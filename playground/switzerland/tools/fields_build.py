"""Agricultural parcels for the ground shader: geodienste.ch "LWB Nutzungsflaechen" (MGDM 153.1, v3.0) via WFS,
one swisstopo 1 km tile at a time (LV95 id EEEE-NNNN = SW corner in km), written to playground/switzerland/data/fields/{E}_{N}.bin
and registered in data/fields/index.json ({id: [nPoly, nTree, bytes]}; [0,0,0] = processed, nothing there -> no file).
Idempotent and resumable: tiles already in the manifest are skipped unless --force. Nothing raw is kept on disk (the WFS
answer is parsed in memory). Works for any canton that publishes the MGDM freely on geodienste.ch.

Licence (canton BE): "Freie Nutzung. Quellenangabe ist Pflicht." -> credit "Nutzungsflaechen (c) Kanton Bern / geodienste.ch".
Other cantons publish the same model; set CANTON-agnostic bbox and it works where the canton is "frei erhaeltlich".

Format (little endian):
  b'LWB1', u32 nPoly, u32 nTree
  nPoly x { u8 cls, u8 seed, u16 nRings, nRings x { u16 n, n x (u16 x, u16 y) } }   x/y in dm from the tile SW corner (N up)
  nTree x { u16 x, u16 y }                                                         overlay tree points (codes 921/922/924)
Classes (cls): see CLASSES below; the shader in terrain.js uses the same ids.

usage: python fields_build.py 2645-1163 2646-1163 ...     tile ids
       python fields_build.py --list tiles.txt                one id per line
       python fields_build.py --bbox 2608 1140 2658 1180      every 1 km tile in a km box (convenience)
       add --force to redo tiles already in the manifest
"""
import sys, os, json, struct, zlib, urllib.request, concurrent.futures as cf
from shapely.geometry import shape, box, Polygon, MultiPolygon
from shapely.validation import make_valid

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'fields')
WFS = ('https://geodienste.ch/db/lwb_nutzungsflaechen_v3_0_0/deu?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature'
       '&TYPENAMES=ms:nutzungsflaechen&BBOX={},{},{},{},urn:ogc:def:crs:EPSG::2056&SRSNAME=urn:ogc:def:crs:EPSG::2056'
       '&OUTPUTFORMAT=application/json;%20subtype=geojson')
B = 1000
MAXC = B * 10

CLASSES = {1: 'hay', 2: 'hay_ext', 3: 'pasture', 4: 'alp', 5: 'maize', 6: 'cereal', 7: 'potato', 8: 'beet', 9: 'arable',
           10: 'veg', 11: 'orchard', 12: 'vine', 13: 'fallow', 14: 'litter', 15: 'hedge', 16: 'other'}


def classify(code, name):
    s = (name or '').lower()
    if 'waldweide' in s: return 3
    if s.startswith('wald') or code == 901: return 0
    if 'sömmerungsweide' in s or 'sömmerungsgebiet' in s and 'weide' in s: return 4
    if 'weide' in s and 'wiese' not in s: return 3
    if 'streue' in s: return 14
    if 'hecken' in s or 'gehölz' in s: return 15
    if 'reben' in s: return 12
    if 'obstanlage' in s or 'christbäume' in s or 'baumschul' in s: return 11
    if 'mais' in s: return 5
    if any(k in s for k in ('gerste', 'weizen', 'hafer', 'triticale', 'roggen', 'dinkel', 'emmer', 'einkorn', 'getreide', 'mischel', 'hirse')): return 6
    if 'kartoffel' in s: return 7
    if 'rüben' in s: return 8
    if any(k in s for k in ('gemüse', 'beeren', 'gewürz', 'medizinal', 'permakultur', 'hausgärten', 'zierpflanz', 'kräuter', 'blumen')): return 10
    if any(k in s for k in ('raps', 'sonnenblum', 'soja', 'erbsen', 'bohnen', 'lupin', 'lein', 'hanf', 'tabak', 'ackerfläche', 'acker')): return 9
    if any(k in s for k in ('brache', 'saum', 'ruderal', 'unproduktive')): return 13
    if ('extensiv' in s or 'wenig intensiv' in s or 'uferwiese' in s or 'heuwiese' in s or 'biodiversität' in s): return 2
    if 'wiese' in s or 'grünfläche' in s: return 1
    return 16


def rings_of(g):
    polys = [g] if isinstance(g, Polygon) else [p for p in getattr(g, 'geoms', []) if isinstance(p, Polygon)]
    for p in polys:
        if p.area < 4: continue
        yield [p.exterior] + list(p.interiors)


def block(E, N):
    url = WFS.format(E, N, E + B, N + B)
    for attempt in range(3):
        try:
            d = json.loads(urllib.request.urlopen(url, timeout=120).read()); break
        except Exception as e:
            if attempt == 2: print('FAIL', E, N, e); return E, N, None
    clip = box(E, N, E + B, N + B)
    polys, trees = [], []
    feats = sorted(d['features'], key=lambda f: (f['properties'].get('ist_ueberlagernd') or False, -(f['properties'].get('flaeche_m2') or 0)))
    for f in feats:
        p = f['properties']; code = p.get('lnf_code'); g = f.get('geometry')
        if not g: continue
        try: geom = make_valid(shape(g))
        except Exception: continue
        if code in (921, 922, 924):
            c = geom.centroid
            if clip.contains(c): trees.append((round((c.x - E) * 10), round((c.y - N) * 10)))
            continue
        cls = classify(code, p.get('nutzung'))
        if not cls: continue
        geom = geom.intersection(clip)
        if geom.is_empty: continue
        geom = geom.simplify(0.4, preserve_topology=True)
        seed = zlib.crc32(str(p.get('identifikator_be') or p.get('nutzungsidentifikator') or id(f)).encode()) & 255
        for rings in rings_of(geom):
            rr = []
            for r in rings:
                pts = [(min(MAXC, max(0, round((x - E) * 10))), min(MAXC, max(0, round((y - N) * 10)))) for x, y in r.coords[:-1]]
                if len(pts) >= 3: rr.append(pts)
            if rr: polys.append((cls, seed, rr))
    out = bytearray(b'LWB1') + struct.pack('<II', len(polys), len(trees))
    for cls, seed, rr in polys:
        out += struct.pack('<BBH', cls, seed, len(rr))
        for r in rr:
            out += struct.pack('<H', len(r)) + b''.join(struct.pack('<HH', *pt) for pt in r)
    for t in trees: out += struct.pack('<HH', *t)
    return E, N, (bytes(out), len(d['features']), len(polys), len(trees))


def main(argv):
    force = '--force' in argv; argv = [a for a in argv if a != '--force']
    if argv[:1] == ['--bbox']:
        e0, n0, e1, n1 = map(int, argv[1:5]); ids = [f'{e}-{n}' for e in range(e0, e1) for n in range(n0, n1)]
    elif argv[:1] == ['--list']:
        ids = [l.strip() for l in open(argv[1]) if l.strip()]
    else: ids = argv
    os.makedirs(OUT, exist_ok=True)
    ip = os.path.join(OUT, 'index.json')
    man = json.load(open(ip)) if os.path.exists(ip) else {}
    todo = [t for t in ids if force or t.replace('-', '_') not in man]
    print(len(ids), 'tiles,', len(todo), 'to do', flush=True)
    import time; t0 = time.time(); done = 0
    with cf.ThreadPoolExecutor(4) as ex:
        for E, N, r in ex.map(lambda t: block(int(t[:4]) * 1000, int(t[5:9]) * 1000), todo):
            name = f'{E // 1000}_{N // 1000}'
            if not r: continue                                  # failed: stays out of the manifest, retried next run
            data, nf, npoly, ntree = r
            if npoly or ntree: open(os.path.join(OUT, name + '.bin'), 'wb').write(data)
            man[name] = [npoly, ntree, len(data) if (npoly or ntree) else 0]
            done += 1
            if done % 50 == 0:
                json.dump(man, open(ip, 'w'), separators=(',', ':'))
                print(done, 'tiles', round((time.time() - t0) / done, 2), 's/tile', flush=True)
    json.dump(man, open(ip, 'w'), separators=(',', ':'))
    dt = time.time() - t0
    print(f'done {done} tiles in {dt:.0f} s ({dt / max(done, 1):.2f} s/tile, 4 threads); manifest {len(man)} tiles,',
          sum(v[2] for v in man.values()), 'bytes')


if __name__ == '__main__':
    main(sys.argv[1:])
