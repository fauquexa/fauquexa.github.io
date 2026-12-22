"""Buildings v2, country-scale entry point: one 1 km LV95 tile -> download -> analyse -> write -> delete raw -> manifest.

  python tile.py 2645-1163 [2646-1163 ...]     # tile IDs = SW corner in km
  python tile.py --list tiles.txt              # one ID per line
Idempotent/resumable: tiles already in the manifest with an existing output are skipped (--force to redo).
Nothing is place-specific: every source is queried by the tile's bbox.

Sources and access (per tile unless noted):
  SWISSIMAGE 10 cm, swissSURFACE3D 0.5 m, swissALTI3D 0.5 m  STAC per-tile assets (data.geo.admin.ch), newest vintage
  swissBUILDINGS3D 3.0 CityGML                               STAC per map sheet (~12 MB zip); sheets cached in cache/sheets and
                                                             shared by the ~20-50 tiles of a sheet (LRU, max SHEET_CACHE_GB)
  GWR                                                        api3 identify per tile (16 sub-boxes, paged). Country scale: use the
                                                             bulk CSV (public.madd.bfs.admin.ch/ch.zip) -> cache/gwr/<canton>.json
  AV (cadastral) land cover                                  geodienste.ch WFS GetFeature by bbox (canton-dependent licence)
  OSM                                                        local Geofabrik extract (osmlocal.py), filtered by bbox
"""
import os, sys, json, time, shutil, subprocess, requests
from lv import lv95_to_wgs

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.path.join(HERE, '_work'); CACHE = os.path.join(HERE, '_cache', 'sheets')
APP = os.path.normpath(os.path.join(HERE, '..', '..'))     # playground/switzerland
DST = os.path.join(APP, 'data', 'bldg'); os.makedirs(DST, exist_ok=True)
MANIFEST = os.path.join(DST, 'manifest.json')
STAC = 'https://data.geo.admin.ch/api/stac/v0.9'
SHEET_CACHE_GB = 1.0
UA = {'User-Agent': 'swiss-3d-map-prototype/0.1'}

def get(url, path, **kw):
    if os.path.exists(path) and os.path.getsize(path) > 0: return path
    for k in range(4):
        try:
            with requests.get(url, stream=True, timeout=120, headers=UA, **kw) as r:
                r.raise_for_status()
                with open(path + '.part', 'wb') as f:
                    for ch in r.iter_content(1 << 20): f.write(ch)
            os.replace(path + '.part', path); return path
        except Exception as e:
            print('  retry', url, e); time.sleep(3 * (k + 1))
    raise RuntimeError('download failed ' + url)

def stac_items(coll, bbox):
    out, u, p = [], f'{STAC}/collections/{coll}/items', {'bbox': ','.join(map(str, bbox)), 'limit': 100}
    while u:
        j = requests.get(u, params=p, timeout=60, headers=UA).json(); out += j['features']; p = None
        u = next((l['href'] for l in j['links'] if l['rel'] == 'next'), None)
    return out

def newest_asset(coll, bbox, tile, suffix):
    best = None
    for it in stac_items(coll, bbox):
        if tile not in it['id']: continue
        for k, a in it['assets'].items():
            if k.endswith(suffix) and (best is None or k > best[0]): best = (k, a['href'])
    return best[1] if best else None

def sheet_zips(bbox):
    """newest CityGML per map sheet intersecting the bbox, cached and shared between tiles"""
    sheets = {}
    for it in stac_items('ch.swisstopo.swissbuildings3d_3_0', bbox):
        parts = it['id'].split('_')
        if len(parts) < 5: continue                         # skip whole-country items
        year, sheet = parts[3], parts[4]
        for k, a in it['assets'].items():
            if k.endswith('.citygml.zip') and (sheet not in sheets or year > sheets[sheet][0]): sheets[sheet] = (year, a['href'])
    os.makedirs(CACHE, exist_ok=True)
    paths = []
    for sheet, (year, href) in sorted(sheets.items()):
        p = os.path.join(CACHE, f'{year}_{sheet}.citygml.zip'); get(href, p); os.utime(p); paths.append(p)
    # LRU trim
    fs = sorted((os.path.join(CACHE, f) for f in os.listdir(CACHE)), key=os.path.getmtime)
    while fs and sum(os.path.getsize(f) for f in fs) > SHEET_CACHE_GB * 2**30 and fs[0] not in paths: os.remove(fs.pop(0))
    return paths, sorted(sheets.items())

def fetch_gwr(E, N, path):
    if os.path.exists(path): return
    out = {}
    U = 'https://api3.geo.admin.ch/rest/services/ech/MapServer/identify'
    for i in range(4):
        for j in range(4):
            bb = f'{E + i * 250},{N + j * 250},{E + (i + 1) * 250},{N + (j + 1) * 250}'; off = 0
            while True:
                r = requests.get(U, params=dict(geometryType='esriGeometryEnvelope', geometry=bb, sr=2056, layers='all:ch.bfs.gebaeude_wohnungs_register', tolerance=0,
                                                returnGeometry='false', limit=50, offset=off), timeout=60, headers=UA)
                res = r.json().get('results', [])
                for f in res: a = f.get('attributes', {}); out[str(a.get('egid'))] = a
                if len(res) < 50: break
                off += 50
    json.dump(out, open(path, 'w'))

def fetch_av(E, N, path):
    if os.path.exists(path): return
    u = ('https://geodienste.ch/db/av_0/deu?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=ms:LCSF'
         f'&BBOX={E - 50},{N - 50},{E + 1050},{N + 1050},urn:ogc:def:crs:EPSG::2056&COUNT=20000')
    get(u, path)

def fetch_osm(E, N, path):
    """OSM building/POI tags from the local Geofabrik extract (osmlocal.py; no Overpass)."""
    if os.path.exists(path): return
    import osmlocal
    a = lv95_to_wgs(E, N); b = lv95_to_wgs(E + 1000, N + 1000)
    json.dump(osmlocal.query(min(a[0], b[0]), min(a[1], b[1]), max(a[0], b[0]), max(a[1], b[1])), open(path, 'w'))

def run(tile, force=False):
    man = json.load(open(MANIFEST)) if os.path.exists(MANIFEST) else {}
    if not force and tile in man and os.path.exists(os.path.join(DST, tile + '.bin')): print(tile, 'done, skip'); return man[tile]
    E, N = (int(v) * 1000 for v in tile.split('-'))
    a = lv95_to_wgs(E + 200, N + 200); b = lv95_to_wgs(E + 800, N + 800); bbox = (a[0], a[1], b[0], b[1])
    raw = os.path.join(WORK, tile); os.makedirs(raw, exist_ok=True)
    t0 = time.time()
    img = newest_asset('ch.swisstopo.swissimage-dop10', bbox, tile, '_0.1_2056.tif')
    dsm = newest_asset('ch.swisstopo.swisssurface3d-raster', bbox, tile, '_0.5_2056_5728.xyz.zip')
    dtm = newest_asset('ch.swisstopo.swissalti3d', bbox, tile, '_0.5_2056_5728.xyz.zip')
    if not (img and dsm and dtm): print(tile, 'missing raster', img, dsm, dtm); return None
    get(img, os.path.join(raw, 'img.tif')); get(dsm, os.path.join(raw, 'dsm.xyz.zip')); get(dtm, os.path.join(raw, 'dtm.xyz.zip'))
    zips, sheets = sheet_zips(bbox)
    open(os.path.join(raw, 'sheets.txt'), 'w').write('\n'.join(zips))
    fetch_gwr(E, N, os.path.join(raw, 'gwr.json')); fetch_av(E, N, os.path.join(raw, 'lcsf.xml')); fetch_osm(E, N, os.path.join(raw, 'osm.json'))
    t1 = time.time()
    env = dict(os.environ, BLDG2_RAW=raw)
    p = subprocess.run([sys.executable, os.path.join(HERE, 'analyse.py'), tile], env=env, capture_output=True, text=True, cwd=HERE)
    print(p.stdout[-800:], p.stderr[-1500:])
    if p.returncode: return None
    t2 = time.time()
    out = os.path.join(DST, tile + '.bin')
    stats = {l.split(' ')[0]: l for l in p.stdout.splitlines()}
    entry = dict(file=f'{tile}.bin', bytes=os.path.getsize(out), sources=dict(swissimage=img.rsplit('/', 1)[-1], dsm=dsm.rsplit('/', 1)[-1], dtm=dtm.rsplit('/', 1)[-1], sheets=[f'{y}_{s}' for s, (y, _) in sheets]),
                 download_s=round(t1 - t0, 1), process_s=round(t2 - t1, 1), summary=[l for l in p.stdout.splitlines() if l.startswith(('bytes', 'types', 'with', 'chimneys'))],
                 made=time.strftime('%Y-%m-%d %H:%M'))
    shutil.rmtree(raw, ignore_errors=True)                       # raw inputs are deleted after each tile
    man = json.load(open(MANIFEST)) if os.path.exists(MANIFEST) else {}
    man[tile] = entry; json.dump(man, open(MANIFEST, 'w'), indent=1)
    print(tile, 'ok', entry['bytes'], 'B', entry['download_s'], 's download', entry['process_s'], 's process')
    return entry

if __name__ == '__main__':
    args = sys.argv[1:]; force = '--force' in args; args = [a for a in args if a != '--force']
    if args and args[0] == '--list': args = [l.strip() for l in open(args[1]) if l.strip()]
    for t in args: run(t, force)
