"""Aeroway layer for the whole country: runways, taxiways, aprons, helipads, hangars, aerodromes from OSM (Geofabrik pbf).

    python roads_aero.py --pbf switzerland-latest.osm.pbf [--out playground/switzerland/data/aero] [--cache DIR]

Outputs (OUT):
  aeroways.json   every aeroway feature in CH: {id, type, ref, name, icao, surface, paved, width, closed, geom: [[E, N], ...]}
                  (LV95 metres; closed ways are areas: apron, aerodrome, hangar, helipad area, runway area)
  runways.json    one record per runway way, for plane events: {id, ref, aerodrome, icao, surface, paved, width, length,
                  heading (deg, grid north, first->last threshold), thr: [[E, N, h], [E, N, h]] (h = swissALTI3D at the
                  threshold, m), names: [ref of each end, e.g. "05", "23"]}
  mask/E-N.png    1 m mask per 1 km tile with any aeroway surface (row 0 = north): 255 paved runway/taxiway/apron/helipad,
                  128 grass runway/taxiway (mowed short), 0 elsewhere. For the ground shader (fields must not cover it).
roads_tile.py draws the paved surfaces and their real markings from aeroways.json (generic for every airfield).
Sources: (c) OpenStreetMap contributors (ODbL); heights (c) swisstopo swissALTI3D (OGD).
"""
import sys, os, json, math
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
PAVED = {'asphalt', 'concrete', 'paved', 'concrete:plates', 'paving_stones', 'bitumen', 'tarmac', 'metal'}
WIDTH = {'runway': 30.0, 'taxiway': 12.0, 'helipad': 20.0}


def wgs_to_lv95(lon, lat):   # swisstopo approximate formulas (~1 m)
    p = (lat * 3600 - 169028.66) / 10000; l = (lon * 3600 - 26782.5) / 10000
    E = 2600072.37 + 211455.93 * l - 10938.51 * l * p - 0.36 * l * p * p - 44.54 * l ** 3
    N = 1200147.07 + 308807.95 * p + 3745.25 * l * l + 76.63 * p * p - 194.56 * l * l * p + 119.79 * p ** 3
    return E, N


def num(v):
    try: return float(str(v).replace('m', '').strip())
    except Exception: return None


def read(pbf):
    import osmium
    feats = []
    fp = osmium.FileProcessor(pbf).with_locations().with_filter(osmium.filter.KeyFilter('aeroway'))
    for o in fp:
        t = dict(o.tags); a = t.get('aeroway')
        if not a: continue
        if o.is_node():
            if a not in ('helipad', 'aerodrome', 'heliport'): continue
            E, N = wgs_to_lv95(o.location.lon, o.location.lat); geom = [[round(E, 2), round(N, 2)]]
        elif o.is_way():
            try: geom = [list(map(lambda v: round(v, 2), wgs_to_lv95(n.lon, n.lat))) for n in o.nodes]
            except Exception: continue
        else: continue
        surf = t.get('surface', '')
        paved = surf in PAVED if surf else (a in ('runway', 'taxiway', 'apron') and t.get('aeroway') != 'grass')
        feats.append({'id': f'{"n" if o.is_node() else "w"}{o.id}', 'type': a, 'ref': t.get('ref', ''), 'name': t.get('name', ''), 'icao': t.get('icao', ''),
                      'surface': surf, 'paved': bool(paved), 'width': num(t.get('width')) or WIDTH.get(a, 0.0),
                      'closed': len(geom) > 3 and geom[0] == geom[-1], 'geom': geom})
    return feats


def main():
    a = sys.argv[1:]
    def opt(k, d=None):
        if k in a: i = a.index(k); v = a[i + 1]; del a[i:i + 2]; return v
        return d
    pbf = opt('--pbf'); out = opt('--out', os.path.normpath(os.path.join(HERE, '..', 'data', 'aero')))
    cache = opt('--cache', os.environ.get('SWISS_ROADS_CACHE') or os.path.join(os.environ.get('TEMP', '/tmp'), 'swiss_roads_cache'))
    os.makedirs(out, exist_ok=True)
    af = os.path.join(out, 'aeroways.json')
    if pbf: feats = read(pbf); json.dump({'source': '(c) OpenStreetMap contributors, ODbL', 'features': feats}, open(af, 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
    feats = json.load(open(af, encoding='utf-8'))['features']
    print(len(feats), 'aeroway features', {k: sum(f['type'] == k for f in feats) for k in ('runway', 'taxiway', 'apron', 'helipad', 'aerodrome', 'hangar')})
    # aerodrome areas for naming runways
    from shapely.geometry import Polygon, Point, LineString
    aeros = []
    for f in feats:
        if f['type'] == 'aerodrome' and f['closed']:
            try: aeros.append((Polygon(f['geom']).buffer(50), f))
            except Exception: pass
        elif f['type'] == 'aerodrome': aeros.append((Point(f['geom'][0]).buffer(1500), f))
    sys.path.insert(0, HERE)
    from roads_tile import DTM
    dtm = DTM(cache)
    rws = []
    for f in feats:
        if f['type'] != 'runway' or len(f['geom']) < 2 or f['closed']: continue
        g = np.array(f['geom']); ln = LineString(g)
        ad = next((af_ for poly, af_ in aeros if poly.contains(Point(g[len(g) // 2]))), None)
        h = dtm.sample(g[[0, -1], 0], g[[0, -1], 1])
        hd = (math.degrees(math.atan2(g[-1, 0] - g[0, 0], g[-1, 1] - g[0, 1])) + 360) % 360
        refs = f['ref'].split('/') if '/' in f['ref'] else [f"{round(hd / 10) % 36 or 36:02d}", f"{round(((hd + 180) % 360) / 10) % 36 or 36:02d}"]
        rws.append({'id': f['id'], 'ref': f['ref'], 'aerodrome': (ad or {}).get('name', ''), 'icao': (ad or {}).get('icao', ''), 'surface': f['surface'],
                    'paved': f['paved'], 'width': f['width'], 'length': round(ln.length, 1), 'heading': round(hd, 1),
                    'thr': [[round(float(g[0, 0]), 2), round(float(g[0, 1]), 2), round(float(h[0]), 2)], [round(float(g[-1, 0]), 2), round(float(g[-1, 1]), 2), round(float(h[1]), 2)]],
                    'names': refs})
    json.dump({'source': '(c) OpenStreetMap contributors, ODbL; heights (c) swisstopo', 'runways': rws}, open(os.path.join(out, 'runways.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
    dtm.cleanup()
    # masks
    from PIL import Image, ImageDraw
    md = os.path.join(out, 'mask'); os.makedirs(md, exist_ok=True)
    tiles = {}
    for f in feats:
        if f['type'] not in ('runway', 'taxiway', 'apron', 'helipad'): continue
        g = np.array(f['geom'])
        shp = (Polygon(g) if f['closed'] else (LineString(g).buffer(f['width'] / 2, cap_style=2) if len(g) > 1 else Point(g[0]).buffer(f['width'] / 2)))
        x0, y0, x1, y1 = shp.bounds
        for te in range(int(x0 // 1000), int(x1 // 1000) + 1):
            for tn in range(int(y0 // 1000), int(y1 // 1000) + 1):
                tiles.setdefault((te, tn), []).append((shp, 255 if f['paved'] else 128))
    for (te, tn), items in tiles.items():
        im = Image.new('L', (1000, 1000), 0); dr = ImageDraw.Draw(im)
        for shp, v in sorted(items, key=lambda q: q[1]):
            for p in (shp.geoms if hasattr(shp, 'geoms') else [shp]):
                if p.is_empty: continue
                xy = [(x - te * 1000, 1000 - (y - tn * 1000)) for x, y in np.asarray(p.exterior.coords)]
                dr.polygon(xy, fill=v)
        im.save(os.path.join(md, f'{te}-{tn}.png'), optimize=True)
    print(len(rws), 'runways,', len(tiles), 'mask tiles ->', out)
    for r in rws:
        if 'Interlaken' in r['aerodrome'] or r['icao'] == 'LSMI': print('LSMI', r)


if __name__ == '__main__':
    main()
