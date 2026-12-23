"""Building footprint mask for one 1 km LV95 tile (used by forest_tile.py: no tree crown may stand on a house).

Two sources, unioned, read over HTTP into memory (nothing touches the disk):
  * AV cadastral survey, land cover "Gebaeude" (geodienste.ch WFS av_0, the freely available cantons; "(c) cantonal AV")
  * swisstopo base vector tiles z14, layer "building" (swissTLM3D, whole country; "(c) swisstopo")
Either may be missing for a tile (a canton without free AV, a network error): the other still applies.

  mask(E, N, sess) -> (house bool[1000,1000] row 0 = north, 1 m pixels, undilated; road bool (carriageway minus 0.5 m
                        each side); dict(av=n, vt=n, roads=n))
"""
import os
import math, re, time, threading
from collections import OrderedDict
import numpy as np
from PIL import Image, ImageDraw

AV_URL = ('https://geodienste.ch/db/av_0/deu?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=ms:LCSF'
          '&BBOX={e0},{n0},{e1},{n1},urn:ogc:def:crs:EPSG::2056&COUNT=30000')
VT_URL = 'https://vectortiles{s}.geo.admin.ch/tiles/ch.swisstopo.base.vt/v1.0.0/14/{x}/{y}.pbf'
_VT = OrderedDict(); _VTL = threading.Lock()
# carriageway widths (m) as the ground layer draws them; paths and tracks keep their trees
ROADW = {'motorway': 14, 'trunk': 11, 'primary': 8.5, 'secondary': 7, 'tertiary': 6, 'minor': 4.5, 'service': 3.5, 'rail': 4.2, 'transit': 3.5}


def _get(sess, url, tries=3):
    for k in range(tries):
        try:
            r = sess.get(url, timeout=90)
            if r.status_code == 404: return None
            r.raise_for_status(); return r.content
        except Exception:
            if k == tries - 1: return None
            time.sleep(2 + 3 * k)


def wgs_to_lv95(lon, lat):   # swisstopo approximate formulas (~1 m)
    p = (lat * 3600 - 169028.66) / 10000; l = (lon * 3600 - 26782.5) / 10000
    E = 2600072.37 + 211455.93 * l - 10938.51 * l * p - 0.36 * l * p * p - 44.54 * l ** 3
    N = 1200147.07 + 308807.95 * p + 3745.25 * l * l + 76.63 * p * p - 194.56 * l * l * p + 119.79 * p ** 3
    return E, N


def lv95_to_wgs(E, N):
    y = (E - 2600000) / 1e6; x = (N - 1200000) / 1e6
    lon = 2.6779094 + 4.728982 * y + 0.791484 * y * x + 0.1306 * y * x * x - 0.0436 * y ** 3
    lat = 16.9023892 + 3.238272 * x - 0.270978 * y * y - 0.002528 * x * x - 0.0447 * y * y * x - 0.0140 * x ** 3
    return lon * 100 / 36, lat * 100 / 36


# ---------- AV ----------
_POS = re.compile(rb'<gml:posList[^>]*>([^<]+)</gml:posList>')
_MEM = re.compile(rb'<wfs:member>(.*?)</wfs:member>', re.S)


def av_polys(E, N, sess):
    if os.environ.get('NO_GEODIENSTE'): return []   # the service refuses (403): leave it alone, the swisstopo vector tiles still give the houses
    raw = _get(sess, AV_URL.format(e0=E - 5, n0=N - 5, e1=E + 1005, n1=N + 1005))
    if not raw: return []
    out = []
    for m in _MEM.finditer(raw):
        body = m.group(1)
        if b'<ms:Art>Gebaeude</ms:Art>' not in body: continue
        for i, pl in enumerate(_POS.finditer(body)):           # first ring exterior, the rest holes
            v = np.array(pl.group(1).split(), float).reshape(-1, 2)
            out.append((v, i == 0))
    return out


# ---------- swisstopo vector tiles ----------
def _varint(b, p):
    r = s = 0
    while True:
        c = b[p]; p += 1; r |= (c & 0x7f) << s; s += 7
        if not c & 0x80: return r, p


def _skip(b, p, wt):
    if wt == 0: return _varint(b, p)[1]
    if wt == 1: return p + 8
    if wt == 2: n, p = _varint(b, p); return p + n
    if wt == 5: return p + 4
    raise ValueError('wire type')


def mvt_buildings(buf):
    """rings (tile units) of layer 'building' (class != underground, tag None) and centre lines of roads/rails
    (layer 'transportation', tag = carriageway width in m): [(points, extent, tag)]"""
    out, p, L = [], 0, len(buf)
    while p < L:
        t, p = _varint(buf, p)
        if t >> 3 != 3 or t & 7 != 2: p = _skip(buf, p, t & 7); continue
        n, p = _varint(buf, p); end = p + n
        name = None; extent = 4096; keys = []; vals = []; feats = []
        q = p
        while q < end:
            t2, q = _varint(buf, q); f2, w2 = t2 >> 3, t2 & 7
            if f2 == 1: m, q = _varint(buf, q); name = buf[q:q + m].decode(); q += m
            elif f2 == 2: m, q = _varint(buf, q); feats.append((q, q + m)); q += m
            elif f2 == 3: m, q = _varint(buf, q); keys.append(buf[q:q + m].decode()); q += m
            elif f2 == 4:
                m, q = _varint(buf, q); e = q + m; v = None
                while q < e:
                    t4, q = _varint(buf, q)
                    if t4 >> 3 == 1: k, q = _varint(buf, q); v = buf[q:q + k].decode(errors='replace'); q += k
                    else: q = _skip(buf, q, t4 & 7)
                vals.append(v)
            elif f2 == 5: extent, q = _varint(buf, q)
            else: q = _skip(buf, q, w2)
        p = end
        if name not in ('building', 'transportation'): continue
        for a, b in feats:
            q = a; typ = 0; tags = []; geom = []
            while q < b:
                t3, q = _varint(buf, q); f3, w3 = t3 >> 3, t3 & 7
                if f3 in (2, 4):
                    m, q = _varint(buf, q); e = q + m; arr = []
                    while q < e: v, q = _varint(buf, q); arr.append(v)
                    if f3 == 2: tags = arr
                    else: geom = arr
                elif f3 == 3: typ, q = _varint(buf, q)
                else: q = _skip(buf, q, w3)
            props = {keys[tags[i]]: vals[tags[i + 1]] for i in range(0, len(tags) - 1, 2) if tags[i] < len(keys) and tags[i + 1] < len(vals)}
            if name == 'building' and (typ != 3 or props.get('class') == 'underground'): continue
            if name == 'transportation' and (typ != 2 or ROADW.get(props.get('class'), 0) < 3 or props.get('brunnel') == 'tunnel'): continue
            tag = None if name == 'building' else ROADW[props.get('class')]
            x = y = i = 0; cur = None
            while i < len(geom):
                c = geom[i]; i += 1; cid, cnt = c & 7, c >> 3
                if cid in (1, 2):
                    for _ in range(cnt):
                        dx, dy = geom[i], geom[i + 1]; i += 2
                        x += (dx >> 1) ^ -(dx & 1); y += (dy >> 1) ^ -(dy & 1)
                        if cid == 1:
                            cur = [(x, y)]; out.append((cur, extent, tag))
                        else: cur.append((x, y))
    return out


def vt_tile(x, y, sess):
    k = (x, y)
    with _VTL:
        if k in _VT: _VT.move_to_end(k); return _VT[k]
    raw = _get(sess, VT_URL.format(s=(x + y) % 5, x=x, y=y))
    rings = []
    if raw:
        try: rings = mvt_buildings(raw)
        except Exception: rings = []
    with _VTL:
        _VT[k] = rings
        while len(_VT) > 24: _VT.popitem(last=False)
    return rings


def vt_polys(E, N, sess, lines=False):
    Z = 1 << 14
    lo, la = zip(*[lv95_to_wgs(e, n) for e in (E - 5, E + 1005) for n in (N - 5, N + 1005)])
    tx = lambda lon: (lon + 180) / 360 * Z
    ty = lambda lat: (1 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2 * Z
    out = []
    for x in range(int(tx(min(lo))), int(tx(max(lo))) + 1):
        for y in range(int(ty(max(la))), int(ty(min(la))) + 1):
            for ring, ext, tag in vt_tile(x, y, sess):
                if (tag is not None) != lines or len(ring) < 2: continue
                r = np.array(ring, float)
                mx = (x + r[:, 0] / ext) / Z; my = (y + r[:, 1] / ext) / Z
                lon = mx * 360 - 180; lat = np.degrees(np.arctan(np.sinh(math.pi * (1 - 2 * my))))
                e, n = wgs_to_lv95(lon, lat)
                if e.max() < E - 5 or e.min() > E + 1005 or n.max() < N - 5 or n.min() > N + 1005: continue
                if lines: out.append((np.stack([e, n], 1), tag)); continue
                # exterior rings are clockwise in tile (y-down) units: positive shoelace area
                area = 0.5 * np.sum(r[:-1, 0] * r[1:, 1] - r[1:, 0] * r[:-1, 1])
                out.append((np.stack([e, n], 1), area > 0))
    return out


def mask(E, N, sess):
    img = Image.new('1', (1000, 1000), 0); dr = ImageDraw.Draw(img)
    stats = {}
    for name, fn in (('av', av_polys), ('vt', vt_polys)):
        try: polys = fn(E, N, sess)
        except Exception: polys = []
        stats[name] = sum(1 for _, ext in polys if ext)
        # exteriors first, then holes (courtyards) of the same source
        for want in (True, False):
            for v, ext in polys:
                if ext != want or len(v) < 3: continue
                pts = [(float(e - E), float(N + 1000 - n)) for e, n in v]
                dr.polygon(pts, fill=1 if ext else 0)
        if name == 'av':          # VT exteriors must not be cut by AV holes and vice versa: freeze AV result
            base = np.array(img, bool); img = Image.new('1', (1000, 1000), 0); dr = ImageDraw.Draw(img)
    house = base | np.array(img, bool)
    # roads and rails (carriageway): no trunk may stand on them
    img = Image.new('1', (1000, 1000), 0); dr = ImageDraw.Draw(img)
    try: lines = vt_polys(E, N, sess, lines=True)
    except Exception: lines = []
    for v, w in lines:
        dr.line([(float(e - E), float(N + 1000 - n)) for e, n in v], fill=1, width=max(1, int(round(w - 1.0))))
    stats['roads'] = len(lines)
    return house, np.array(img, bool), stats
