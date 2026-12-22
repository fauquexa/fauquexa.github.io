"""Offline per-tile building attribute extraction (Switzerland map, buildings v2).

python analyse.py 2645-1163 [--crops]

Inputs in ../raw (downloaded by fetch step, deleted after the tile is done):
  gml.zip   swissBUILDINGS3D 3.0 CityGML map sheet (roof faces, EGID, OBJEKTART)      (c) swisstopo, OGD
  img.tif   SWISSIMAGE 10 cm COG for the tile                                          (c) swisstopo, OGD
  dsm.xyz.zip swissSURFACE3D raster 0.5 m                                              (c) swisstopo, OGD
  lcsf.xml  cadastral survey (AV) land-cover surfaces, Art=Gebaeude, with GWR_EGID     geodienste.ch, canton BE
  gwr.json  federal building register records by EGID (api3.geo.admin.ch)              BFS GWR, OGD
  osm.json  OSM buildings and POIs (Overpass)                                          (c) OpenStreetMap contributors, ODbL
Output: <repo>/playground/switzerland/data/bldg/<tile>.bin  (+ debug json and crops in ../out)
"""
import sys, os, io, json, zipfile, math, struct, hashlib
import xml.etree.ElementTree as ET
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from shapely.geometry import Polygon, Point, MultiPoint
from shapely.ops import unary_union
from readimg import read_jpeg_cog, read_xyz_zip

TILE = sys.argv[1] if len(sys.argv) > 1 else '2645-1163'
TE, TN = (int(v) * 1000 for v in TILE.split('-'))
HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.environ.get('BLDG2_RAW') or os.path.join(HERE, '_raw'); OUT = os.path.join(HERE, '_out'); os.makedirs(OUT, exist_ok=True)
APP = os.path.normpath(os.path.join(HERE, '..', '..'))     # playground/switzerland
DST = os.path.join(APP, 'data', 'bldg'); os.makedirs(DST, exist_ok=True)

# ---------------- types and materials (shared with buildings2.js) ----------------
T = dict(CHALET=0, FARMHOUSE=1, BARN=2, APARTMENT=3, HOTEL_GRAND=4, HOTEL_CHALET=5, TOWNHOUSE=6, SHOP=7, CHURCH=8, INDUSTRIAL=9, HUT=10, STATION=11, SHED=12)
M = dict(CLAY=0, ETERNIT=1, METAL=2, SHINGLE=3, GRAVEL=4, GREEN=5, MEMBRANE=6, GLASS=7)
GBAUP = {8011: 1880, 8012: 1932, 8013: 1953, 8014: 1965, 8015: 1975, 8016: 1983, 8017: 1988, 8018: 1993, 8019: 1998, 8020: 2003, 8021: 2008, 8022: 2013, 8023: 2018}

NS = {'gml': 'http://www.opengis.net/gml', 'bldg': 'http://www.opengis.net/citygml/building/2.0', 'gen': 'http://www.opengis.net/citygml/generics/2.0'}
def q(t): p, n = t.split(':'); return '{%s}%s' % (NS[p], n)

# ---------------- 1. swissBUILDINGS3D CityGML ----------------
def parse_gml():
    out = []
    zips = [os.path.join(RAW, f) for f in sorted(os.listdir(RAW)) if f.startswith('gml') and f.endswith('.zip')]
    zips += [l.strip() for l in open(os.path.join(RAW, 'sheets.txt'))] if os.path.exists(os.path.join(RAW, 'sheets.txt')) else []
    seen = set()
    for zp in zips:
      z = zipfile.ZipFile(zp); f = z.open(z.namelist()[0])
      for ev, el in ET.iterparse(f, events=('end',)):
          if el.tag != q('bldg:Building'): continue
          b = {'id': el.get(q('gml:id'), '').replace('ID_', ''), 'roof': [], 'ground': [], 'egid': None, 'obj': ''}
          for a in el.iter():
              if a.tag in (q('gen:intAttribute'), q('gen:stringAttribute')):
                  nm = a.get('name'); v = a.find(q('gen:value'))
                  if nm == 'EGID' and v is not None: b['egid'] = int(v.text)
                  elif nm == 'OBJEKTART' and v is not None and not b['obj']: b['obj'] = v.text
          for kind, key in (('bldg:RoofSurface', 'roof'), ('bldg:GroundSurface', 'ground')):
              for s in el.iter(q(kind)):
                  for pl in s.iter(q('gml:posList')):
                      c = np.array(pl.text.split(), float).reshape(-1, 3)
                      if len(c) >= 4: b[key].append(c[:-1])
          el.clear()
          if not b['roof']: continue
          allp = np.concatenate(b['roof'])
          cx, cy = allp[:, 0].mean(), allp[:, 1].mean()
          if TE <= cx < TE + 1000 and TN <= cy < TN + 1000:
              b['cx'], b['cy'] = cx, cy
              if b['id'] not in seen: seen.add(b['id']); out.append(b)
    return out

# ---------------- 2. AV footprints ----------------
def parse_av():
    tree = ET.parse(os.path.join(RAW, 'lcsf.xml')); r = tree.getroot()
    g32 = 'http://www.opengis.net/gml/3.2'; ms = 'http://mapserver.gis.umn.edu/mapserver'
    out = []
    for f in r.iter('{%s}LCSF' % ms):
        art = f.findtext('{%s}Art' % ms) or ''
        pl = f.find('.//{%s}exterior//{%s}posList' % (g32, g32))
        c = np.array(pl.text.split(), float).reshape(-1, 2)
        eg = f.findtext('{%s}GWR_EGID' % ms)
        try: poly = Polygon(c).buffer(0)
        except Exception: continue
        out.append({'poly': poly, 'art': art, 'egid': int(eg) if eg and eg.strip().isdigit() else None})
    return out

# ---------------- helpers ----------------
def plane_fit(c):
    A = np.c_[c[:, 0], c[:, 1], np.ones(len(c))]
    s, *_ = np.linalg.lstsq(A, c[:, 2], rcond=None)
    return s   # z = a x + b y + c

def raster_mask(polys, x0, y0, res, w, h):
    """polys in LV95 2D -> boolean mask on a north-up grid (top-left x0, y0) at pixel centres."""
    im = Image.new('L', (w, h), 0); d = ImageDraw.Draw(im)
    for p in polys:
        d.polygon([((x - x0) / res - 0.5, (y0 - y) / res - 0.5) for x, y in p], fill=1)
    return np.asarray(im, bool)

def rgb2hsv(c):
    c = np.asarray(c, float) / 255; r, g, b = c[..., 0], c[..., 1], c[..., 2]
    mx = c.max(-1); mn = c.min(-1); d = mx - mn + 1e-9
    h = np.where(mx == r, (g - b) / d % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    s = np.where(mx > 0, (mx - mn) / (mx + 1e-9), 0)
    return h, s, mx

def q8(v, lo, hi): return int(max(0, min(255, round((v - lo) / (hi - lo) * 255))))
def s8(v, unit): return int(max(-127, min(127, round(v / unit))))

# ---------------- main ----------------
def main():
    crops = '--crops' in sys.argv
    print('parse gml'); B = parse_gml(); print(len(B), 'buildings in tile')
    AVALL = parse_av(); AV = [a for a in AVALL if a['art'] == 'Gebaeude']; print(len(AV), 'AV footprints')
    gwr = json.load(open(os.path.join(RAW, 'gwr.json'), encoding='utf-8'))
    osm = json.load(open(os.path.join(RAW, 'osm.json'), encoding='utf-8'))['elements']
    from lv import wgs_to_lv95
    osm_b, osm_p = [], []
    for e in osm:
        c = e.get('center') or ({'lon': e['lon'], 'lat': e['lat']} if 'lon' in e else None)
        if not c: continue
        E, N = wgs_to_lv95(c['lon'], c['lat'])
        (osm_b if 'building' in e.get('tags', {}) and e['type'] != 'node' else osm_p).append((Point(E, N), e['tags']))
    print('read imagery'); IMG, igt = read_jpeg_cog(os.path.join(RAW, 'img.tif'))
    print('read dsm'); DSM, dgt = read_xyz_zip(os.path.join(RAW, 'dsm.xyz.zip'))
    LUM = IMG.astype(np.float32) @ np.array([0.299, 0.587, 0.114], np.float32)

    recs, dbg = [], []; OUTL = []; MATCHED = set()
    av_by_egid = {}
    for a in AV:
        if a['egid']: av_by_egid.setdefault(a['egid'], []).append(a)
    for b in B:
        roofs = b['roof']
        outline = unary_union([Polygon(r[:, :2]).buffer(0.01) for r in roofs if len(r) >= 3]).buffer(-0.01)
        A = outline.area
        if A < 4: continue
        b['cx'], b['cy'] = outline.centroid.x, outline.centroid.y
        zmin = min(r[:, 2].min() for r in roofs)
        ground = min((g[:, 2].min() for g in b['ground']), default=zmin - 3)
        ridge = max(r[:, 2].max() for r in roofs)
        # ---- AV footprint and overhang ----
        cand = av_by_egid.get(b['egid'], []) if b['egid'] else []
        if not cand: cand = [a for a in AV if a['poly'].intersects(outline)]
        fp = None
        if cand:
            fp = max(cand, key=lambda a: a['poly'].intersection(outline).area)['poly']
            if fp.intersection(outline).area < 0.4 * min(fp.area, A): fp = None
        # main axis: longest edge of the outline's min rotated rectangle
        rr = np.array(outline.minimum_rotated_rectangle.exterior.coords)[:4]
        e1, e2 = rr[1] - rr[0], rr[2] - rr[1]
        ax = e1 if np.linalg.norm(e1) >= np.linalg.norm(e2) else e2
        ax = ax / (np.linalg.norm(ax) + 1e-9)
        # ridge direction from the steepest big face: ridge is perpendicular to its downslope direction
        faces = []
        for r in roofs:
            if len(r) < 3: continue
            a_, b_, c_ = plane_fit(r)
            fa = Polygon(r[:, :2]).buffer(0).area
            faces.append(dict(r=r, a=a_, b=b_, c=c_, area=fa, slope=math.degrees(math.atan(math.hypot(a_, b_)))))
        big = max(faces, key=lambda f: f['area'])
        pitched = [f for f in faces if f['slope'] > 8]
        if pitched:
            f0 = max(pitched, key=lambda f: f['area']); dn = np.array([-f0['a'], -f0['b']]); dn /= np.linalg.norm(dn)
            ridge_dir = np.array([-dn[1], dn[0]])
        else: ridge_dir = ax
        flatfrac = sum(f['area'] for f in faces if f['slope'] < 6) / max(1e-6, sum(f['area'] for f in faces))
        ov_e = ov_g = None
        if fp is not None and fp.area > 4:
            fpp = max(fp.geoms, key=lambda g: g.area) if fp.geom_type == 'MultiPolygon' else fp
            fc = np.array(fpp.exterior.coords)
            de, dg = [], []
            for p0, p1 in zip(fc[:-1], fc[1:]):
                L = np.linalg.norm(p1 - p0)
                if L < 2.0: continue
                m = (p0 + p1) / 2; t = (p1 - p0) / L; nrm = np.array([t[1], -t[0]])
                if not fp.contains(Point(*(m - 0.3 * nrm))): nrm = -nrm   # outward
                d = None
                for s in np.arange(0, 3.01, 0.1):
                    if not outline.contains(Point(*(m + (s + 0.05) * nrm))): d = s; break
                if d is None: continue
                (dg if abs(np.dot(t, ridge_dir)) < 0.5 else de).append((d, L))
            wmean = lambda v: sum(d * L for d, L in v) / sum(L for _, L in v) if v else None
            ov_e, ov_g = wmean(de), wmean(dg)
        # ---- DSM bumps (chimneys, dormers, roof units, trees) ----
        minx, miny, maxx, maxy = outline.bounds
        dx0 = int((minx - dgt[0]) / 0.5) - 2; dy0 = int((dgt[1] - maxy) / 0.5) - 2
        dx1 = int((maxx - dgt[0]) / 0.5) + 3; dy1 = int((dgt[1] - miny) / 0.5) + 3
        dx0, dy0 = max(dx0, 0), max(dy0, 0); dx1, dy1 = min(dx1, DSM.shape[1]), min(dy1, DSM.shape[0])
        w, h = dx1 - dx0, dy1 - dy0
        chims, dorms, units, trees = [], [], [], 0
        if w > 2 and h > 2:
            X0, Y0 = dgt[0] + dx0 * 0.5, dgt[1] - dy0 * 0.5
            xs = X0 + (np.arange(w) + 0.5) * 0.5; ys = Y0 - (np.arange(h) + 0.5) * 0.5
            XX, YY = np.meshgrid(xs, ys)
            roofz = np.full((h, w), np.nan); fid = np.full((h, w), -1)
            for i, f in enumerate(faces):
                m = raster_mask([f['r'][:, :2]], X0, Y0, 0.5, w, h)
                m = ndimage.binary_erosion(m, iterations=1) if m.sum() > 12 else m
                z = f['a'] * XX + f['b'] * YY + f['c']
                upd = m & ~(roofz >= z)
                roofz[upd] = z[upd]; fid[upd] = i
            res = DSM[dy0:dy1, dx0:dx1] - roofz
            bump = (res > 0.45) & np.isfinite(res)
            lab, n = ndimage.label(bump, np.ones((3, 3)))
            for k in range(1, n + 1):
                mm = lab == k; npx = mm.sum(); area = npx * 0.25
                hh = float(np.nanmax(res[mm])); cxk = float(XX[mm].mean()); cyk = float(YY[mm].mean())
                # greenness under the bump in the photo -> a tree over the roof
                ci = int((cxk - igt[0]) / 0.1); cj = int((igt[1] - cyk) / 0.1)
                patch = IMG[max(cj - 6, 0):cj + 7, max(ci - 6, 0):ci + 7].astype(float)
                if patch.size and (patch[..., 1] - (patch[..., 0] + patch[..., 2]) / 2).mean() > 10 and area > 1.5: trees += 1; continue
                f = faces[np.bincount(fid[mm][fid[mm] >= 0]).argmax()] if (fid[mm] >= 0).any() else big
                if hh > 6: continue
                if outline.exterior.distance(Point(cxk, cyk)) < 0.7 if outline.geom_type == 'Polygon' else False: continue
                if f['slope'] > 10:
                    if area <= 2.0 and hh >= 0.75: chims.append((cxk, cyk, hh, area))
                    elif 2.0 < area <= 30 and hh >= 0.7 and Polygon(f['r'][:, :2]).exterior.distance(Point(cxk, cyk)) > 1.0:
                        dn = np.array([-f['a'], -f['b']]); dn /= np.linalg.norm(dn) + 1e-9
                        pts = np.c_[XX[mm] - cxk, YY[mm] - cyk]
                        across = np.ptp(pts @ np.array([-dn[1], dn[0]])) + 0.5; along = np.ptp(pts @ dn) + 0.5
                        dorms.append((cxk, cyk, hh, across, along, math.atan2(dn[1], dn[0])))
                else:
                    if area <= 1.5 and hh >= 0.7: chims.append((cxk, cyk, hh, area))
                    elif area <= 30 and hh >= 0.6:
                        pts = np.c_[XX[mm], YY[mm]]
                        units.append((cxk, cyk, hh, np.ptp(pts[:, 0]) + 0.5, np.ptp(pts[:, 1]) + 0.5))
        # ---- photo: colour, material, solar, skylights ----
        ix0 = int((minx - igt[0]) / 0.1); iy0 = int((igt[1] - maxy) / 0.1)
        ix1 = int((maxx - igt[0]) / 0.1) + 1; iy1 = int((igt[1] - miny) / 0.1) + 1
        ix0, iy0 = max(ix0, 0), max(iy0, 0); ix1, iy1 = min(ix1, IMG.shape[1]), min(iy1, IMG.shape[0])
        iw, ih = ix1 - ix0, iy1 - iy0
        PX0, PY0 = igt[0] + ix0 * 0.1, igt[1] - iy0 * 0.1
        crop = IMG[iy0:iy1, ix0:ix1]; lum = LUM[iy0:iy1, ix0:ix1]
        # mask out bumps (upsampled) so chimneys/dormers/trees do not colour the roof
        bumpmask = np.zeros((ih, iw), bool)
        for (cx_, cy_, *_r) in chims + dorms + units:
            ci, cj = int((cx_ - PX0) / 0.1), int((PY0 - cy_) / 0.1); bumpmask[max(cj - 10, 0):cj + 11, max(ci - 10, 0):ci + 11] = True
        fstats = []; solar = []; sky = []
        gy, gx = np.gradient(ndimage.gaussian_filter(lum, 0.7))
        h_, s_, v_ = rgb2hsv(crop); hp = lum - ndimage.uniform_filter(lum, 5)
        for f in faces:
            m = raster_mask([f['r'][:, :2]], PX0, PY0, 0.1, iw, ih)
            m = ndimage.binary_erosion(m, iterations=3) & ~bumpmask
            if m.sum() < 60: continue
            px = crop[m]; L = lum[m]
            lo, hi = np.percentile(L, [35, 92]); sel = (L >= lo) & (L <= hi)
            col = np.median(px[sel], 0) if sel.sum() > 20 else np.median(px, 0)
            # stripe anisotropy: standing seams run downslope, tile courses along the eave
            dn = np.array([-f['a'], -f['b']]); nn = np.linalg.norm(dn)
            if nn > 0.05:
                dn /= nn; gimg_x, gimg_y = gx[m], -gy[m]               # image y is south
                g_along = (gimg_x * dn[0] + gimg_y * dn[1]); g_across = (gimg_x * -dn[1] + gimg_y * dn[0])
                aniso = float(np.median(np.abs(g_across)) / (np.median(np.abs(g_along)) + 1e-6))
            else: aniso = 1.0
            tex = float(np.std(hp[m]))
            fstats.append(dict(col=col, lum=float(np.median(L)), area=m.sum() * 0.01, slope=f['slope'], aniso=aniso, tex=tex))
            # dark rectangles: solar arrays (large) and skylights (small)
            dark = m & (v_ < 0.36) & (crop[..., 2].astype(int) >= crop[..., 0].astype(int) - 6) & (lum < 0.6 * np.median(L))
            dark = ndimage.binary_opening(dark, iterations=2)
            lab, n = ndimage.label(dark)
            for k in range(1, n + 1):
                mm = lab == k; npx = mm.sum(); area = npx * 0.01
                if area < 0.35 or area > 0.75 * m.sum() * 0.01: continue
                jj, ii = np.nonzero(mm); P = np.c_[PX0 + (ii + 0.5) * 0.1, PY0 - (jj + 0.5) * 0.1]
                rect = MultiPoint(P[:: max(1, len(P) // 400)]).minimum_rotated_rectangle
                if rect.area <= 0 or area / rect.area < 0.62: continue
                rc = np.array(rect.exterior.coords)[:4]; a1, a2 = rc[1] - rc[0], rc[2] - rc[1]
                la, lb = np.linalg.norm(a1), np.linalg.norm(a2)
                ang = math.atan2(a1[1], a1[0]) if la >= lb else math.atan2(a2[1], a2[0])
                cxr, cyr = rect.centroid.x, rect.centroid.y
                near = any(math.hypot(cxr - c[0], cyr - c[1]) < 1.6 for c in chims + dorms)
                edge = outline.boundary.distance(rect)
                blu = float(crop[mm][:, 2].mean() - crop[mm][:, 0].mean())
                if area >= 2.5 and edge > 0.4 and blu > -2: solar.append((cxr, cyr, max(la, lb), min(la, lb), ang))
                elif area <= 2.2 and not near and min(la, lb) > 0.45: sky.append((cxr, cyr, max(la, lb), min(la, lb), ang))
        if not fstats: continue
        tot = sum(s['area'] for s in fstats)
        main_f = max([s for s in fstats if s['area'] > 0.2 * tot] or fstats, key=lambda s: s['lum'])
        col = main_f['col']; hh_, ss_, vv_ = (float(x) for x in rgb2hsv(col))
        aniso = sum(s['aniso'] * s['area'] for s in fstats) / tot; tex = sum(s['tex'] * s['area'] for s in fstats) / tot
        if flatfrac > 0.6:
            if 55 < hh_ < 170 and ss_ > 0.16 and col[1] > col[0]: mat = M['GREEN']
            elif tex > 9 and vv_ > 0.3: mat = M['GRAVEL']
            else: mat = M['MEMBRANE']
        else:
            if aniso > 1.45 and tex < 14: mat = M['METAL']
            elif (hh_ < 32 or hh_ > 340) and ss_ > 0.28: mat = M['CLAY']
            elif 12 < hh_ < 50 and ss_ > 0.14 and vv_ < 0.55 and tex > 6: mat = M['SHINGLE']
            elif ss_ < 0.16: mat = M['ETERNIT']
            else: mat = M['CLAY'] if hh_ < 45 else M['METAL']
        if solar and sum(s[2] * s[3] for s in solar) > 0.85 * tot: solar = []
        # ---- GWR / OSM ----
        g = gwr.get(str(b['egid'])) if b['egid'] else None
        year = 0; floors = 0; dw = 0; gk = 0; gkat = 0; energy = 0; name = ''
        if g:
            year = g.get('gbauj') or GBAUP.get(g.get('gbaup'), 0) or 0
            floors = g.get('gastw') or 0; dw = g.get('ganzwhg') or 0; gk = g.get('gklas') or 0; gkat = g.get('gkat') or 0
            energy = g.get('genh1') or 0; name = (g.get('gbez') or '')
        poly_for_osm = (fp or outline).buffer(1.0)
        otags = {}
        for p, t in osm_b:
            if poly_for_osm.contains(p): otags.update(t)
        shop = any(poly_for_osm.contains(p) and (('shop' in t) or t.get('amenity') in ('restaurant', 'cafe', 'bank', 'pharmacy', 'pub', 'fast_food', 'post_office')) for p, t in osm_p)
        hotelpoi = any(poly_for_osm.contains(p) and t.get('tourism') in ('hotel', 'guest_house') for p, t in osm_p)
        # ---- type ----
        eaveH = zmin - ground; Hh = ridge - ground
        if not floors: floors = max(1, round(eaveH / 2.8))
        ob = b['obj'] or ''; ot = otags.get('building', ''); nm = name.lower()
        alpine = ground > 900
        if gk == 1272 or ot == 'church' or 'Sakral' in ob or otags.get('amenity') == 'place_of_worship': typ = T['CHURCH']
        elif gk == 1241 or ot == 'train_station' or ('bahnhof' in nm and 'hotel' not in nm): typ = T['STATION']
        elif gk in (1211, 1212) or ot == 'hotel' or otags.get('tourism') in ('hotel', 'guest_house') or hotelpoi or 'hotel' in nm:
            typ = T['HOTEL_GRAND'] if (year and year < 1935 and A > 350) or floors >= 6 else T['HOTEL_CHALET']
            if ground > 1600 and A < 500: typ = T['HUT']
        elif gk in (1271, 1276, 1277, 1278) or ot in ('barn', 'farm_auxiliary', 'stable', 'cowshed') or 'Offenes' in ob or 'scheune' in nm or 'stall' in nm:
            typ = T['FARMHOUSE'] if dw or 'bed' in nm else (T['SHED'] if A < 25 else T['BARN'])
        elif gk in (1242, 1274) or ot in ('garage', 'garages', 'shed', 'roof', 'carport', 'hut') or 'unterstand' in nm:
            typ = T['SHED'] if A < 90 else T['INDUSTRIAL']
        elif gk in (1251, 1252, 1265) or ot in ('warehouse', 'industrial', 'service') or (flatfrac > 0.7 and A > 500): typ = T['INDUSTRIAL']
        elif gk in (1220, 1230, 1231) or shop or ot in ('retail', 'commercial'):
            typ = T['SHOP']
        elif gk in (1110, 1121, 1122, 1130) or ot in ('residential', 'house', 'apartments', 'detached'):
            if year and year < 1900 and (gkat == 1030 or A > 150): typ = T['FARMHOUSE']
            elif gk == 1122 and year >= 1960 and (A > 170 or floors >= 4): typ = T['APARTMENT'] if alpine else T['TOWNHOUSE']
            elif not alpine and (A > 200 or floors >= 4): typ = T['TOWNHOUSE']
            else: typ = T['CHALET']
        elif gk in (1261, 1262, 1263, 1264): typ = T['TOWNHOUSE']
        else:
            if A < 30: typ = T['SHED']
            elif A < 170 and eaveH < 6 and not dw: typ = T['BARN']
            elif flatfrac > 0.7: typ = T['INDUSTRIAL']
            else: typ = T['CHALET']
        flags = (1 if shop else 0) | (2 if energy in (7540, 7541, 7542, 7543, 7530) else 0) | (4 if trees else 0) | (8 if flatfrac > 0.6 else 0)
        # ---- record ----
        rec = dict(id=b['id'], egid=b['egid'] or 0, x=b['cx'] - TE, y=b['cy'] - TN, typ=typ, year=int(year), floors=int(floors), dw=int(dw), flags=flags,
                   mat=mat, col=[int(c) for c in col], ov_e=ov_e, ov_g=ov_g, chim=chims[:6], dorm=dorms[:6], sol=solar[:4], sky=sky[:6], unit=units[:6],
                   bx0=minx, by1=maxy, A=round(A, 1), H=round(Hh, 1), eave=round(eaveH, 1), gk=gk, name=name, osm=ot, aniso=round(aniso, 2), tex=round(tex, 1), hsv=[round(hh_), round(ss_, 2), round(vv_, 2)], obj=ob)
        recs.append(rec); OUTL.append(outline)
        if fp is not None: MATCHED.add(id(fp))
        if crops:
            Image.fromarray(np.ascontiguousarray(crop)).save(os.path.join(OUT, 'crop_%s.jpg' % b['id'][:8]), quality=90)
    print(len(recs), 'records')
    sheds = small_structures(DSM, dgt, IMG, igt, OUTL, AV, AVALL, MATCHED)
    print(len(sheds), 'small structures (not in swissBUILDINGS3D)')
    # ---- binary ----
    buf = bytearray(struct.pack('<4sHHI', b'SB2A', TE // 1000, TN // 1000, len(recs)))
    for r in recs:
        cx, cy = r['x'], r['y']
        loc = lambda E, N: (s8(E - TE - cx, 0.25), s8(N - TN - cy, 0.25))
        ov = lambda v, d: d if v is None else q8(v, 0, 3.0)
        lists = [r['chim'], r['dorm'], r['sol'], r['sky'], r['unit']]
        n = [min(len(l), 7) for l in lists]
        buf += struct.pack('<IHHBBHBBB3BBBBB', r['egid'], int(round(cx * 50)), int(round(cy * 50)), r['typ'], r['mat'], r['year'], min(r['floors'], 255), min(r['dw'], 255), r['flags'],
                           *r['col'], ov(r['ov_e'], 255), ov(r['ov_g'], 255), n[0] | (n[1] << 4), n[2] | (n[3] << 4))
        buf += struct.pack('<B', n[4])
        for c in r['chim'][:7]: buf += struct.pack('<bbBB', *loc(c[0], c[1]), q8(c[2], 0, 6), q8(math.sqrt(c[3]), 0, 2))
        for d in r['dorm'][:7]: buf += struct.pack('<bbBBBB', *loc(d[0], d[1]), q8(d[2], 0, 6), q8(d[3], 0, 12), q8(d[4], 0, 12), int(round((d[5] % (2 * math.pi)) / (2 * math.pi) * 256)) % 256)
        for s in r['sol'][:7]: buf += struct.pack('<bbBBB', *loc(s[0], s[1]), q8(s[2], 0, 25), q8(s[3], 0, 25), int(round((s[4] % math.pi) / math.pi * 256)) % 256)
        for s in r['sky'][:7]: buf += struct.pack('<bbB', *loc(s[0], s[1]), int(round((s[4] % math.pi) / math.pi * 256)) % 256)
        for u in r['unit'][:7]: buf += struct.pack('<bbBBB', *loc(u[0], u[1]), q8(u[2], 0, 6), q8(u[3], 0, 12), q8(u[4], 0, 12))
    buf += struct.pack('<H', len(sheds))
    for z in sheds:
        buf += struct.pack('<HHHBBBBBBBB', int(round(z['x'] * 50)), int(round(z['y'] * 50)), int(round(z['z'] * 10)), q8(z['l'], 0, 25.5), q8(z['w'], 0, 25.5), int(round((z['ang'] % math.pi) / math.pi * 256)) % 256,
                           q8(z['h'], 0, 12.75), *z['col'], z['form'])
    open(os.path.join(DST, TILE + '.bin'), 'wb').write(buf)
    json.dump(sheds, open(os.path.join(OUT, TILE + '_sheds.json'), 'w'), indent=0)
    json.dump(recs, open(os.path.join(OUT, TILE + '_debug.json'), 'w'), default=lambda o: float(o) if isinstance(o, np.floating) else int(o), indent=0)
    from collections import Counter
    inv = {v: k for k, v in T.items()}; invm = {v: k for k, v in M.items()}
    print('bytes', len(buf), 'per building', round(len(buf) / max(1, len(recs)), 1))
    print('types', Counter(inv[r['typ']] for r in recs))
    print('materials', Counter(invm[r['mat']] for r in recs))
    print('with EGID', sum(1 for r in recs if r['egid']), 'GWR year', sum(1 for r in recs if r['year']), 'AV overhang', sum(1 for r in recs if r['ov_e'] is not None or r['ov_g'] is not None))
    print('chimneys', sum(len(r['chim']) for r in recs), 'dormers', sum(len(r['dorm']) for r in recs), 'solar', sum(len(r['sol']) for r in recs), 'skylights', sum(len(r['sky']) for r in recs), 'units', sum(len(r['unit']) for r in recs))
    ovs = [r['ov_e'] for r in recs if r['ov_e'] is not None]; ovg = [r['ov_g'] for r in recs if r['ov_g'] is not None]
    if ovs: print('overhang eave median', np.median(ovs), 'gable', np.median(ovg) if ovg else None)

def small_structures(DSM, dgt, IMG, igt, OUTL, AV, AVALL, MATCHED):
    """Sheds, garages, huts, carports that swissBUILDINGS3D leaves out: nDSM = swissSURFACE3D - swissALTI3D blobs
    1.5-6 m high, compact and planar, not green (trees), not on roads/parking/rail (vehicles); plus cadastral (AV)
    building polygons with no LOD2 match."""
    DTM, tgt = read_xyz_zip(os.path.join(RAW, 'dtm.xyz.zip'))
    nd = DSM - DTM
    H, W = nd.shape
    def _rings(geoms, d):   # buffered outlines -> exterior rings (a buffer can split into a MultiPolygon)
        out = []
        for o in geoms:
            for g in (o.geoms if o.geom_type == 'MultiPolygon' else [o]):
                b = g.buffer(d)
                for q in (b.geoms if b.geom_type == 'MultiPolygon' else [b]):
                    if q.geom_type == 'Polygon' and not q.is_empty: out.append(np.array(q.exterior.coords))
        return out
    excl = raster_mask(_rings(OUTL, 1.2), dgt[0], dgt[1], 0.5, W, H)
    paved = [a['poly'] for a in AVALL if a['art'] in ('Strasse_Weg', 'Trottoir', 'uebrige_befestigte', 'Bahn', 'Verkehrsinsel', 'Flugplatz')]
    pv = []
    for p in paved:
        for g in (p.geoms if p.geom_type == 'MultiPolygon' else [p]): pv.append(np.array(g.exterior.coords))
    excl |= raster_mask(pv, dgt[0], dgt[1], 0.5, W, H)
    small = IMG.reshape(H, 5, W, 5, 3).mean((1, 3))
    green = (small[..., 1] - (small[..., 0] + small[..., 2]) / 2) > 6
    m = (nd > 1.5) & (nd < 6) & ~excl & ~green & np.isfinite(nd)
    m = ndimage.binary_opening(m, iterations=1)
    lab, n = ndimage.label(m)
    out = []
    xs = dgt[0] + (np.arange(W) + 0.5) * 0.5; ys = dgt[1] - (np.arange(H) + 0.5) * 0.5
    def add(poly, mm, src):
        hh = nd[mm]; col = np.median(small[mm], 0)
        rect = poly.minimum_rotated_rectangle
        rc = np.array(rect.exterior.coords)[:4]; a1, a2 = rc[1] - rc[0], rc[2] - rc[1]
        la, lb = np.linalg.norm(a1), np.linalg.norm(a2)
        ang = math.atan2(*(a1 if la >= lb else a2)[::-1])
        # gable if the centre line (along the long axis) stands clearly above the long edges
        jj, ii = np.nonzero(mm); P = np.c_[xs[ii] - rect.centroid.x, ys[jj] - rect.centroid.y]
        across = np.abs(P @ np.array([-math.sin(ang), math.cos(ang)]))
        wmin = min(la, lb)
        cen = hh[across < wmin * 0.2]; edg = hh[across > wmin * 0.3]
        form = 0 if len(cen) and len(edg) and np.median(cen) - np.median(edg) > 0.35 else 1
        out.append(dict(x=rect.centroid.x - TE, y=rect.centroid.y - TN, l=max(la, lb), w=wmin, ang=ang, h=float(np.percentile(hh, 90)), z=float(np.nanmedian(DTM[mm])), col=[int(c) for c in col], form=form, src=src))
    for k in range(1, n + 1):
        mm = lab == k; npx = int(mm.sum()); area = npx * 0.25
        if area < 6 or area > 90: continue
        jj, ii = np.nonzero(mm)
        poly = MultiPoint(np.c_[xs[ii], ys[jj]]).convex_hull.buffer(0.25)
        rect = poly.minimum_rotated_rectangle
        if area / rect.area < 0.6 or np.std(nd[mm]) > 0.9: continue
        if any(o.intersects(poly) for o in OUTL): continue
        add(poly, mm, 'ndsm')
    for a in AV:
        if id(a['poly']) in MATCHED or a['poly'].area < 4 or a['poly'].area > 150: continue
        if any(o.intersects(a['poly'].buffer(-0.3)) for o in OUTL): continue
        g = a['poly'] if a['poly'].geom_type == 'Polygon' else max(a['poly'].geoms, key=lambda q: q.area)
        mm = raster_mask([np.array(g.exterior.coords)], dgt[0], dgt[1], 0.5, W, H) & np.isfinite(nd)
        if mm.sum() < 4 or np.percentile(nd[mm], 90) < 1.5: continue
        if any(Point(z['x'] + TE, z['y'] + TN).within(g.buffer(1)) for z in out): continue
        add(g, mm, 'av')
    out = [z for z in out if 0 <= z['x'] < 1000 and 0 <= z['y'] < 1000]
    # validate against the cadastre, land cover, slope, canopy, colour and access (shedrules.py; playtest Mettenberg boxes)
    import shedrules
    gw = json.load(open(os.path.join(RAW, 'gwr.json'), encoding='utf-8'))
    gpts = [(float(a['gkode']), float(a['gkodn'])) for a in gw.values() if a.get('gkode') and a.get('gkodn')]
    ctx = shedrules.Context(DSM, DTM, dgt, AVALL, [(o.centroid.x, o.centroid.y) for o in OUTL], gpts)
    keep, why = shedrules.validate([dict(z, E=z['x'] + TE, N=z['y'] + TN, av=z['src'] == 'av') for z in out], ctx)
    print('small structures validated', len(out), '->', len(keep), dict(why))
    return keep

if __name__ == '__main__':
    main()
