"""Re-validate the small structures already stored in data/bldg/<tile>.bin with shedrules.py (no imagery needed: the
median colour is in the file). Downloads only swissSURFACE3D + swissALTI3D 0.5 m, AV land cover and GWR per tile.
python refilter_sheds.py [tiles...]   (default: every tile in the manifest). Rewrites only the shed section."""
import os, sys, json, struct, time, shutil
from collections import Counter
import tile as T
import shedrules
from readimg import read_xyz_zip
from shedrules import parse_av_file

def split_bin(b):
    n = struct.unpack_from('<I', b, 8)[0]; o = 12
    for k in range(n):
        o += 8 + 2 + 2 + 3 + 3 + 2; n01, n23, n4 = b[o], b[o + 1], b[o + 2]; o += 3
        o += (n01 & 15) * 4 + (n01 >> 4) * 6 + (n23 & 15) * 5 + (n23 >> 4) * 3 + n4 * 5
    recs_end = o
    ns = struct.unpack_from('<H', b, o)[0] if o + 2 <= len(b) else 0; o += 2
    sheds = [b[o + 14 * k: o + 14 * (k + 1)] for k in range(ns)]
    return n, recs_end, sheds

def rec_points(b, n, TE, TN):
    o, pts = 12, []
    for k in range(n):
        x, y = struct.unpack_from('<HH', b, o + 4); pts.append((TE + x / 50, TN + y / 50))
        o += 8 + 2 + 2 + 3 + 3 + 2; n01, n23, n4 = b[o], b[o + 1], b[o + 2]; o += 3
        o += (n01 & 15) * 4 + (n01 >> 4) * 6 + (n23 & 15) * 5 + (n23 >> 4) * 3 + n4 * 5
    return pts

def run(tile):
    path = os.path.join(T.DST, tile + '.bin'); b = open(path, 'rb').read()
    TE, TN = (int(v) * 1000 for v in tile.split('-'))
    n, recs_end, sheds = split_bin(b)
    raw = os.path.join(T.WORK, tile + '_shed'); os.makedirs(raw, exist_ok=True); t0 = time.time()
    a = T.lv95_to_wgs(TE + 200, TN + 200); c = T.lv95_to_wgs(TE + 800, TN + 800); bbox = (a[0], a[1], c[0], c[1])
    dsm = T.newest_asset('ch.swisstopo.swisssurface3d-raster', bbox, tile, '_0.5_2056_5728.xyz.zip')
    dtm = T.newest_asset('ch.swisstopo.swissalti3d', bbox, tile, '_0.5_2056_5728.xyz.zip')
    T.get(dsm, os.path.join(raw, 'dsm.xyz.zip')); T.get(dtm, os.path.join(raw, 'dtm.xyz.zip'))
    T.fetch_av(TE, TN, os.path.join(raw, 'lcsf.xml')); T.fetch_gwr(TE, TN, os.path.join(raw, 'gwr.json'))
    DSM, gt = read_xyz_zip(os.path.join(raw, 'dsm.xyz.zip')); DTM, _ = read_xyz_zip(os.path.join(raw, 'dtm.xyz.zip'))
    AVALL = parse_av_file(os.path.join(raw, 'lcsf.xml'))
    gw = json.load(open(os.path.join(raw, 'gwr.json'), encoding='utf-8'))
    gpts = [(float(v['gkode']), float(v['gkodn'])) for v in gw.values() if v.get('gkode') and v.get('gkodn')]
    ctx = shedrules.Context(DSM, DTM, gt, AVALL, rec_points(b, n, TE, TN), gpts)
    dets = []
    for s in sheds:
        x, y, z = struct.unpack_from('<HHH', s, 0); l, w = s[6] / 255 * 25.5, s[7] / 255 * 25.5
        dets.append(dict(E=TE + x / 50, N=TN + y / 50, l=l, w=w, col=(s[10], s[11], s[12]), av=False, raw=s))
    keep, why = shedrules.validate(dets, ctx)
    out = b[:recs_end] + struct.pack('<H', len(keep)) + b''.join(d['raw'] for d in keep)
    open(path + '.tmp', 'wb').write(out); os.replace(path + '.tmp', path)
    man = json.load(open(T.MANIFEST)); e = man.get(tile, {})
    e['sheds_validated'] = dict(before=len(sheds), after=len(keep), why=dict(why), when=time.strftime('%Y-%m-%d %H:%M')); e['bytes'] = len(out)
    man[tile] = e; json.dump(man, open(T.MANIFEST, 'w'), indent=1)
    shutil.rmtree(raw, ignore_errors=True)
    print(tile, 'sheds', len(sheds), '->', len(keep), dict(why), f'{time.time() - t0:.0f} s', flush=True)
    return len(sheds), len(keep), why

if __name__ == '__main__':
    tiles = sys.argv[1:] or sorted(json.load(open(T.MANIFEST)))
    tb = ta = 0; W = Counter()
    for t in tiles:
        try: x, y, why = run(t); tb += x; ta += y; W.update(why)
        except Exception as ex: print(t, 'FAILED', ex, flush=True)
    print('TOTAL sheds', tb, '->', ta, dict(W))
