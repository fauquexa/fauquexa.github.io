"""Place and peak labels for the Switzerland map, from swissNAMES3D (swisstopo, OGD, "(c) swisstopo").

Reads the country-wide swissNAMES3D release once and writes small JSON files for the browser:
  data/labels/major.json         labels visible from far (visibility radius > TILE_R): big peaks, towns, lakes, glaciers
  data/labels/t/EEE-NNN.json     everything else, per 10 km LV95 tile (EEE/NNN = SW corner in units of 10 km)
  data/labels/index.json         tile list, counts, class legend, attribution

Each row: [name, class, E, N, z, r, h]
  class  0 peak, 1 pass, 2 town, 3 hut, 4 glacier, 5 lake, 6 valley
  E, N   LV95 metres (integers); z = label anchor height (m, terrain or summit)
  r      visibility radius in metres (rank: bigger = more important, also the collision priority)
  h      official elevation shown in the label (peaks, passes, huts), else 0

Ranking is automatic: peaks by swisstopo class (Alpiner Gipfel > Hauptgipfel > Gipfel > Huegel) and official height,
towns by the swissNAMES3D population class (EINWOHNERKATEGORIE), lakes/glaciers/valleys by polygon area (shapefile).

Usage:
  python labels_build.py --csv swissnames3d_2026_2056.csv.zip --shp swissnames3d_2026_2056.shp.zip --out ../data/labels
        [--bbox E0 N0 E1 N1]   (default: Jungfrau pilot; pass --bbox all for the whole country)
Inputs: https://data.geo.admin.ch/ch.swisstopo.swissnames3d/swissnames3d_2026/swissnames3d_2026_2056.{csv,shp}.zip
"""
import argparse, csv, io, json, math, os, struct, sys, time, zipfile
from collections import defaultdict

PILOT = (2608000, 1140000, 2658000, 1180000)
TILE = 10000          # tile size (m)
TILE_R = 12000        # labels with r <= TILE_R go into tiles; the browser loads tiles within TILE_R of the camera
PEAK, PASS, TOWN, HUT, GLACIER, LAKE, VALLEY = range(7)
CLASSES = ['peak', 'pass', 'town', 'hut', 'glacier', 'lake', 'valley']

POP = {  # EINWOHNERKATEGORIE -> visibility radius (m) for an Ort
    "> 100'000": 150000, "50'000 bis 100'000": 100000, "10'000 bis 49'999": 55000, "2'000 bis 9'999": 30000,
    "1'000 bis 1'999": 16000, "100 bis 999": 8500, "50 bis 99": 5000, "20 bis 49": 3500, "< 20": 2200, 'k_W': 1500,
}
PEAK_CLS = {'Alpiner Gipfel': 3, 'Hauptgipfel': 2, 'Gipfel': 1, 'Haupthuegel': 1, 'Huegel': 0, 'Felskopf': 0}
HUT_WORDS = ('hütte', 'huette', 'cabane', 'capanna', 'chamanna', 'refuge', 'rifugio', 'biwak', 'bivouac', 'bivacco')


def peak_r(cls, h):
    if cls == 3: return 20000 + max(0, h - 2000) * 20        # Eiger 3967 m -> 59 km
    if cls == 2: return 5000 + max(0, h - 1500) * 7          # Schilthorn 2969 m -> 15 km
    if cls == 1: return 2800 + max(0, h - 1500) * 2.5        # Maennlichen 2342 m -> 4.9 km
    return 1800


def isolation(pk):
    """(E, N) rounded -> distance (m) to the nearest strictly higher summit; numpy on a 20 km grid of buckets."""
    import numpy as np
    P = np.array(pk, dtype=np.float64)
    if not len(P): return {}
    B = 20000.0; key = np.floor(P[:, :2] / B).astype(np.int64)
    buckets = defaultdict(list)
    for i, (a, b) in enumerate(key): buckets[(a, b)].append(i)
    out = {}
    for (a, b), ids in buckets.items():
        near = [j for da in (-1, 0, 1) for db in (-1, 0, 1) for j in buckets.get((a + da, b + db), [])]
        Q, C = P[ids], P[near]
        d2 = ((Q[:, None, :2] - C[None, :, :2]) ** 2).sum(-1)
        d2[C[None, :, 2] <= Q[:, None, 2]] = np.inf
        dm = np.sqrt(d2.min(1))
        for i, v in zip(ids, dm): out[(round(P[i, 0]), round(P[i, 1]))] = float(v) if np.isfinite(v) else 1e9
    return out


def read_csv(z, fn):
    with z.open(fn) as f:
        yield from csv.DictReader(io.TextIOWrapper(f, encoding='utf-8-sig'), delimiter=';')


def ply_areas(shp_zip, want, bbox):
    """UUID -> polygon area (m^2) for PLY objects in `want` (OBJEKTART set) intersecting bbox. Pure struct + numpy."""
    import numpy as np
    z = zipfile.ZipFile(shp_zip)
    dbf = z.open('swissNAMES3D_PLY.dbf'); hdr = dbf.read(32)
    n, hl, rl = struct.unpack('<IHH', hdr[4:12]); fd = dbf.read(hl - 32)
    fields, off = [], 1
    for i in range(0, len(fd) - 1, 32):
        if fd[i] == 0x0D: break
        name = fd[i:i + 11].split(b'\0')[0].decode(); ln = fd[i + 16]
        fields.append((name, off, ln)); off += ln
    F = {k: (o, l) for k, o, l in fields}
    shp = z.open('swissNAMES3D_PLY.shp'); shp.read(100)
    out = {}
    for _ in range(n):
        rec = dbf.read(rl)
        rh = shp.read(8); clen = struct.unpack('>i', rh[4:8])[0] * 2; body = shp.read(clen)
        o, l = F['OBJEKTART']; art = rec[o:o + l].decode('utf-8', 'replace').strip()
        if art not in want: continue
        st = struct.unpack('<i', body[:4])[0]
        if st == 0: continue
        x0, y0, x1, y1 = struct.unpack('<4d', body[4:36])
        if bbox and (x1 < bbox[0] or x0 > bbox[2] or y1 < bbox[1] or y0 > bbox[3]): continue
        npart, npt = struct.unpack('<2i', body[36:44])
        parts = list(struct.unpack(f'<{npart}i', body[44:44 + 4 * npart])) + [npt]
        P = np.frombuffer(body, dtype='<f8', count=2 * npt, offset=44 + 4 * npart).reshape(-1, 2)
        a = 0.0
        for i in range(npart):
            q = P[parts[i]:parts[i + 1]]
            x, y = q[:, 0] - x0, q[:, 1] - y0
            a += 0.5 * float(np.dot(x[:-1], y[1:]) - np.dot(x[1:], y[:-1]))
        o, l = F['UUID']; out[rec[o:o + l].decode().strip()] = abs(a)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--csv', required=True); ap.add_argument('--shp', required=True)
    ap.add_argument('--out', default=os.path.join(os.path.dirname(__file__), '..', 'data', 'labels'))
    ap.add_argument('--bbox', nargs='+', default=None, help='E0 N0 E1 N1, or "all"')
    a = ap.parse_args()
    bbox = PILOT if not a.bbox else (None if a.bbox[0] == 'all' else tuple(float(v) for v in a.bbox))
    inb = (lambda E, N: True) if bbox is None else (lambda E, N: bbox[0] <= E < bbox[2] and bbox[1] <= N < bbox[3])
    t0 = time.time()
    z = zipfile.ZipFile(a.csv)

    # group rows by object UUID: an object can carry several names (Namenspaar, Endonym/Exonym)
    objs = {}
    allpk = []   # every summit in the country (E, N, h), for isolation (distance to the nearest higher summit)
    def add(d, src):
        E, N = float(d['E']), float(d['N'])
        if d['OBJEKTART'] in PEAK_CLS and d['STATUS'] == 'offiziell':
            allpk.append((E, N, float(d['HOEHE'] or d['Z'] or 0)))
        if not inb(E, N): return
        if d['STATUS'] not in ('offiziell', 'k_W') or d['NAMEN_TYP'] == 'Exonym': return
        o = objs.get(d['UUID'])
        if o is None: objs[d['UUID']] = dict(d, src=src, names=[d['NAME']])
        elif d['NAME'] not in o['names']: o['names'].append(d['NAME'])

    KEEP_PKT = set(PEAK_CLS) | {'Pass', 'Strassenpass', 'Ort', 'Ortsteil', 'Quartier', 'Quartierteil', 'Gebaeude', 'Offenes Gebaeude'}
    for d in read_csv(z, 'swissNAMES3D_PKT.csv'):
        if d['OBJEKTART'] in KEEP_PKT: add(d, 'pkt')
    KEEP_PLY = {'See', 'Gletscher', 'Tal', 'Haupttal'}
    for d in read_csv(z, 'swissNAMES3D_PLY.csv'):
        if d['OBJEKTART'] in KEEP_PLY: add(d, 'ply')
    t1 = time.time()
    area = ply_areas(a.shp, KEEP_PLY, bbox)
    t2 = time.time()

    iso = isolation(allpk)
    rows = []
    for u, d in objs.items():
        art, name = d['OBJEKTART'], ' / '.join(d['names'])
        E, N, Z = round(float(d['E'])), round(float(d['N'])), float(d['Z'] or 0)
        h = round(float(d['HOEHE'])) if d.get('HOEHE') else 0
        ewk = d.get('EINWOHNERKATEGORIE') or 'k_W'
        if art in PEAK_CLS:
            if not h: h = round(Z)
            # fame ~ class x height x isolation: a side summit 1-2 km from a higher one (Trugberg next to the Moench)
            # ranks below a free-standing one of the same class and height
            k = min(1.0, iso.get((round(float(d['E'])), round(float(d['N']))), 1e9) / 6000) ** 0.5
            k = (0.9 + 0.1 * k) if PEAK_CLS[art] == 3 else (0.6 + 0.4 * k)
            rows.append([name, PEAK, E, N, h, peak_r(PEAK_CLS[art], h) * k, h])
        elif art in ('Pass', 'Strassenpass'):
            if not h: h = round(Z)
            r = 14000 if art == 'Strassenpass' else 2500 + max(0, h - 1500) * 4
            rows.append([name, PASS, E, N, round(Z), r, h])
        elif art in ('Ort', 'Ortsteil', 'Quartier', 'Quartierteil'):
            r = POP.get(ewk, 1500)
            if art != 'Ort':
                if art == 'Quartierteil' and ewk in ('k_W', '< 20', '20 bis 49', '50 bis 99'): continue
                r *= 0.6 if art != 'Quartierteil' else 0.4
            rows.append([name, TOWN, E, N, round(Z), round(r), 0])
        elif art in ('Gebaeude', 'Offenes Gebaeude'):
            use, low = d.get('GEBAEUDENUTZUNG') or '', name.lower()
            if any(w in low for w in HUT_WORDS) or use == 'Schutzhuette': r = 4000 if 'SAC' in name or 'CAS' in name else 2600
            elif use == 'Gasthof abgelegen': r = 2000
            else: continue
            rows.append([name, HUT, E, N, round(Z), r, round(Z)])
        elif art in KEEP_PLY:
            A = area.get(u, 0); s = math.sqrt(A)
            if art == 'See': cls, r = LAKE, 2500 + s * 6
            elif art == 'Gletscher': cls, r = GLACIER, 2000 + s * 5
            else: cls, r = VALLEY, min(25000, 1500 + s * 0.9) * (1 if art == 'Haupttal' else 0.6)
            rows.append([name, cls, E, N, round(Z), round(min(r, 80000)), 0])

    # de-duplicate: the same name within 400 m (e.g. "Kleine Scheidegg" Ort + Pass, a hut's Gebaeude + Offenes Gebaeude):
    # keep the more informative class (peak/pass over town over hut) and the larger radius
    pref = {PEAK: 0, PASS: 1, GLACIER: 2, LAKE: 2, TOWN: 3, VALLEY: 4, HUT: 5}
    rows.sort(key=lambda r: (pref[r[1]], -r[5]))
    byname, kept = defaultdict(list), []
    for r in rows:
        dup = next((k for k in byname[r[0]] if abs(k[2] - r[2]) < 400 and abs(k[3] - r[3]) < 400), None)
        if dup: dup[5] = max(dup[5], r[5]); continue
        byname[r[0]].append(r); kept.append(r)
    for r in kept: r[5] = int(round(r[5]))

    os.makedirs(os.path.join(a.out, 't'), exist_ok=True)
    major = sorted([r for r in kept if r[5] > TILE_R], key=lambda r: -r[5])
    tiles = defaultdict(list)
    for r in kept:
        if r[5] <= TILE_R: tiles[f'{r[2] // TILE}-{r[3] // TILE}'].append(r)
    dump = lambda p, o: json.dump(o, open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    dump(os.path.join(a.out, 'major.json'), major)
    for k, v in tiles.items():
        v.sort(key=lambda r: -r[5]); dump(os.path.join(a.out, 't', f'{k}.json'), v)
    cnt = defaultdict(int)
    for r in kept: cnt[CLASSES[r[1]]] += 1
    dump(os.path.join(a.out, 'index.json'), {
        'v': 1, 'source': 'swissNAMES3D 2026, (c) swisstopo', 'tile': TILE, 'tileR': TILE_R,
        'fields': ['name', 'class', 'E', 'N', 'z', 'r', 'h'], 'classes': CLASSES,
        'bbox': bbox, 'tiles': {k: len(v) for k, v in sorted(tiles.items())}, 'major': len(major), 'counts': cnt})
    size = sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(a.out) for f in fs)
    print(f'{len(kept)} labels ({dict(cnt)}), {len(major)} major, {len(tiles)} tiles, {size / 1e6:.2f} MB; '
          f'csv {t1 - t0:.1f}s, shp {t2 - t1:.1f}s, total {time.time() - t0:.1f}s')


if __name__ == '__main__':
    main()
