"""Forest + single trees for one or many 1 km LV95 tiles -> playground/switzerland/data/forest/tiles/EEEE-NNNN.bin

  python forest_tile.py 2645-1163 [2646-1163 ...]        any 1 km tile id (km of the SW corner, as swisstopo names tiles)
  python forest_tile.py --range E0 E1 N0 N1              a block of tiles (inclusive, km)
  python forest_tile.py --tiles-file list.txt            one id per line (e.g. every tile STAC lists for Switzerland)
  python forest_tile.py --list-ch tiles_ch.txt           write every 1 km tile id swissALTI3D covers (all of Switzerland, ~43k), then use --tiles-file
  options: --jobs 4 (parallel processes)  --force (redo done tiles)  --preview DIR (PNG with detected trees)

Idempotent and resumable: a tile whose .bin exists is skipped; manifest.json records n trees / bytes / seconds per tile;
index.json (read by forest.js) lists the tiles that exist. Nothing raw touches the disk: inputs are read over HTTP into memory.

Inputs (swisstopo OGD, "(c) swisstopo"; BAFU/WSL NFI OGD, "Source: BAFU/WSL, LFI"):
  swissSURFACE3D raster (DSM, 0.5 m)  -> only its 1 m overview, by HTTP range (about 3.6 MB instead of 14 MB per km2)
  swissALTI3D (DTM, 2 m)               -> ground; DSM - DTM = canopy height model (CHM)
  SWISSIMAGE DOP10 (2 m)               -> greenness (rejects rock/roof artefacts) and crown brightness (conifer vs broadleaf, shade)
  NFI forest mixture rate (20 m overview of the national 10 m raster, range-read) -> broadleaf share prior per stand

Algorithm per tile:
  1. CHM = DSM(1 m) - DTM; vegetation = CHM >= 2 m and not a planar roof and not grey rock/cliff artefact.
  2. Tree tops = local maxima of the smoothed CHM with a window that grows with height (crown allometry).
  3. Per top: height, crown radius (8 rays until the CHM drops below 55 % or rises into the next crown), ground height.
  4. Type: conifer / broadleaf / shrub from NFI mixture prior + crown pointiness + slenderness + brightness; low trees = shrubs/hedges.
  5. Canopy shell for far LOD: 65x65 grid (15.6 m) of ground + smoothed canopy envelope, and 128x128 (7.8 m) coverage + conifer share.

File (gzip of little-endian):  "FST4" u16 E_km u16 N_km u32 n u16 G u16 C f32 cell i32 gmin (dm)
  u16 counts[64] (trees per 125 m cell, row-major from the NW corner; trees are stored in that order)
  u8 x[n], u8 z[n] (0.5 m inside the 125 m cell, z southward)  i8 dg[n] (ground - bilinear grid ground, 0.2 m)  u8 h[n] (0.25 m)
  u8 b[n] = crown radius (0.5 m) << 4 | type << 2 | shade (0..3);  type 0 broadleaf, 1 conifer, 2 shrub/hedge
  u16 col[n] SWISSIMAGE colour at the crown, RGB565
  i16 ground[G*G] (dm - gmin, delta along each row)  u8 canopy[G*G] (0.25 m)  u8 cover[C*C]  u8 conifer[C/2*C/2]  u8 rgb[64*64*3] canopy photo colour   (row 0 = north)
"""
import sys, os, io, re, json, time, gzip, struct, hashlib
import numpy as np, requests
from PIL import Image
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from forest_cog import COG
import forest_bldg

OUT = os.path.normpath(os.path.join(HERE, '..', 'data', 'forest', 'tiles'))
STAC = 'https://data.geo.admin.ch/api/stac/v0.9/collections/'
MIX_URL = ('https://data.geo.admin.ch/ch.bafu.landesforstinventar-waldmischungsgrad/landesforstinventar-waldmischungsgrad/'
           'landesforstinventar-waldmischungsgrad_2056.tif')
G, C = 65, 128
CELL = 1000.0 / (G - 1)
_S = None; _MIX = None


def sess():
    global _S
    if _S is None:
        _S = requests.Session(); _S.headers['User-Agent'] = 'swiss3d-forest/1.0'
    return _S


def bbox(tile):  # tiny lon/lat box around the tile centre (swisstopo approximate inverse formulas)
    E, N = [int(v) * 1000 + 500 for v in tile.split('-')]
    y, x = (E - 2600000) / 1e6, (N - 1200000) / 1e6
    l = 2.6779094 + 4.728982 * y + 0.791484 * y * x + 0.1306 * y * x * x - 0.0436 * y ** 3
    p = 16.9023892 + 3.238272 * x - 0.270978 * y * y - 0.002528 * x * x - 0.0447 * y * y * x - 0.0140 * x ** 3
    lon, lat = l * 100 / 36, p * 100 / 36
    return f'{lon - .0005},{lat - .0005},{lon + .0005},{lat + .0005}'


def newest(col, tile, suffix):
    for k in range(3):
        try:
            r = sess().get(f'{STAC}{col}/items', params={'bbox': bbox(tile), 'limit': 100}, timeout=60).json(); break
        except Exception:
            if k == 2: raise
            time.sleep(2 + 3 * k)
    best = None
    for f in r.get('features', []):
        if f['id'].split('_')[-1] == tile:
            for a in f['assets']:
                if a.endswith(suffix) and (best is None or f['id'] > best[0]): best = (f['id'], a)
    return None if best is None else f'https://data.geo.admin.ch/{col}/{best[0]}/{best[1]}'


def fetch_img(url):
    for k in range(3):
        try:
            r = sess().get(url, timeout=120); r.raise_for_status(); return Image.open(io.BytesIO(r.content))
        except Exception:
            if k == 2: raise
            time.sleep(2 + 3 * k)


def mixture(E, N):
    """broadleaf share 0..100 (NaN outside NFI forest) on the tile, 20 m -> 1 m grid"""
    global _MIX
    try:
        if _MIX is None: _MIX = COG(MIX_URL, sess())
        a, r = _MIX.read_lv95(E, N, E + 1000, N + 1000, 1)
        a = a.astype(np.float32); a[a < 0] = np.nan
        return ndi.zoom(np.nan_to_num(a, nan=-50), 1000 / a.shape[0], order=0, grid_mode=True, mode='nearest')
    except Exception as e:
        print('mixture unavailable', e, flush=True); return None


def up(a, f, order=1):
    return ndi.zoom(a, f, order=order, grid_mode=True, mode='nearest')


def hash01(*keys):
    h = np.uint32(2166136261)
    out = np.full(keys[0].shape, 2166136261, np.uint64)
    for k in keys: out = ((out ^ k.astype(np.uint64)) * np.uint64(16777619)) & np.uint64(0xffffffff)
    out ^= out >> np.uint64(13); out = (out * np.uint64(0x5bd1e995)) & np.uint64(0xffffffff); out ^= out >> np.uint64(15)
    return (out & np.uint64(0xffffff)).astype(np.float64) / 16777216.0


def old_trees(path):
    """(row, col) 1 m pixel of every tree in an existing tile file (to count trees in houses before a rerun)"""
    try:
        b = gzip.decompress(open(path, 'rb').read())
        n = struct.unpack('<I', b[8:12])[0]
        counts = np.frombuffer(b[24:152], '<u2'); qx = np.frombuffer(b[152:152 + n], 'u1'); qz = np.frombuffer(b[152 + n:152 + 2 * n], 'u1')
        cell = np.repeat(np.arange(64), counts)
        return np.clip(((cell >> 3) * 125 + qz * 0.5).astype(int), 0, 999), np.clip(((cell & 7) * 125 + qx * 0.5).astype(int), 0, 999)
    except Exception:
        return None


def rgb2hsv(c):
    c = np.asarray(c, np.float64) / 255.0
    mx, mn = c.max(-1), c.min(-1); d = mx - mn
    h = np.zeros_like(mx); nz = d > 1e-6
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    i = nz & (mx == r); h[i] = ((g - b)[i] / d[i]) % 6
    i = nz & (mx == g) & (mx != r); h[i] = (b - r)[i] / d[i] + 2
    i = nz & (mx == b) & (mx != r) & (mx != g); h[i] = (r - g)[i] / d[i] + 4
    return np.stack([h * 60.0, np.where(mx > 1e-6, d / np.maximum(mx, 1e-6), 0), mx], -1)


def hsv2rgb(hsv):
    h, s, v = hsv[..., 0] / 60.0 % 6, hsv[..., 1], hsv[..., 2]
    c = v * s; x = c * (1 - np.abs(h % 2 - 1)); m = v - c
    k = np.floor(h).astype(int)
    r = np.choose(k, [c, x, 0 * c, 0 * c, x, c]); g = np.choose(k, [x, c, c, x, 0 * c, 0 * c]); b = np.choose(k, [0 * c, 0 * c, x, c, c, x])
    return np.stack([r + m, g + m, b + m], -1) * 255.0


# plausible foliage seen from above, by type (sRGB HSV): hue range, min/max saturation, min/max value
FOLIAGE = {0: (70, 125, 0.30, 0.70, 0.12, 0.44),     # broadleaf: yellow-green .. green
           1: (85, 150, 0.25, 0.60, 0.07, 0.30),     # conifer: much darker (never above ~ sRGB 70/95/60), bluer
           2: (70, 125, 0.28, 0.68, 0.12, 0.42)}     # shrub / hedge
DEFAULT = {0: (88, 0.48, 0.28), 1: (112, 0.42, 0.17), 2: (85, 0.45, 0.27)}


def foliage(rgb, typ):
    """clamp photo samples to plausible foliage; samples that are not foliage at all (grey roof, brown soil, pink
    flowerbed, shadow) take the tile's typical colour of that tree type, keeping their own brightness"""
    hsv = rgb2hsv(rgb); out = hsv.copy()
    for t, (h0, h1, s0, s1, v0, v1) in FOLIAGE.items():
        m = typ == t
        if not m.any(): continue
        h, s, v = hsv[m, 0], hsv[m, 1], hsv[m, 2]
        ok = (s > 0.12) & (h > h0 - 18) & (h < h1 + 15) & (v > 0.04)
        dh, ds, dv = DEFAULT[t]
        if ok.sum() >= 12: dh, ds = np.median(h[ok]), np.median(s[ok])
        h2 = np.where(ok, np.clip(h, h0, h1), dh); s2 = np.where(ok, np.clip(s, s0, s1), np.clip(ds, s0, s1))
        v2 = np.clip(np.where(ok, v, 0.5 * v + 0.5 * dv), v0, v1)
        out[m] = np.stack([h2, s2, v2], -1)
    return hsv2rgb(out)


def process(tile, preview=None):
    E, N = [int(v) * 1000 for v in tile.split('-')]
    dsm_u = newest('ch.swisstopo.swisssurface3d-raster', tile, '_0.5_2056_5728.tif')
    dtm_u = newest('ch.swisstopo.swissalti3d', tile, '_2_2056_5728.tif')
    img_u = newest('ch.swisstopo.swissimage-dop10', tile, '_2_2056.tif')
    if not (dsm_u and dtm_u): return None
    dsm_c = COG(dsm_u, sess())
    dsm, _ = dsm_c.read_lv95(E, N, E + 1000, N + 1000, 1)                       # 1 m, row 0 = north
    dtm = np.array(fetch_img(dtm_u), dtype=np.float32)
    dsm = dsm.astype(np.float32); bad = (dsm < -100) | ~np.isfinite(dsm)
    g1 = up(dtm, 2.0)[:1000, :1000]
    dsm[bad] = g1[bad]
    chm = np.clip(dsm - g1, 0, 60)
    if img_u: rgb = up(np.array(fetch_img(img_u).convert('RGB'), dtype=np.float32), (2, 2, 1))[:1000, :1000]
    else: rgb = np.full((1000, 1000, 3), 90, np.float32)
    rgb5 = ndi.uniform_filter(rgb, (5, 5, 1))
    sm_rgb = rgb5.sum(axis=2) + 1
    exg = (2 * rgb5[..., 1] - rgb5[..., 0] - rgb5[..., 2]) / sm_rgb               # chromatic excess green
    lum = rgb5.mean(axis=2)
    # --- building footprints (AV cadastre + swissTLM3D vector tiles) and road/rail carriageways ---
    # no trunk inside a house dilated by 1 m or on a road; a crown may overhang an eave a little (< 30 % of its disc,
    # shrunk below 10 %), as real garden trees do
    house, road, hstat = forest_bldg.mask(E, N, sess())
    house_d = ndi.distance_transform_edt(~house) <= 1.0 if house.any() else house
    old = old_trees(os.path.join(OUT, tile + '.bin'))
    house_before = int(house[old].sum()) if old is not None else -1
    # --- vegetation mask ---
    lap = np.abs(ndi.laplace(dsm)); lap_s = ndi.uniform_filter(np.minimum(lap, 3.0), 3)
    roof = (lap_s < 0.35) & (chm > 2)          # planar = roof / wall / bridge (photo colour is unreliable here: the DOP leans)
    roof = ndi.binary_opening(roof, iterations=1)
    # a raised blob that is largely planar, or flat, rectilinear and not green, is a building (with its eaves, walls and
    # chimneys) that neither map knows (new, or a shed): drop all of it
    lab, nl = ndi.label(chm >= 2.0)
    if nl:
        ids = np.arange(1, nl + 1)
        area = ndi.sum(np.ones_like(chm), lab, ids)
        rf = ndi.sum(roof.astype(np.float32), lab, ids) / np.maximum(area, 1)
        gr = ndi.mean(exg, lab, ids)
        sd = ndi.standard_deviation(chm, lab, ids)
        # rectilinearity: best fill of a rotated bounding box over 0..84 deg (a rectangle ~1, a round crown <= 0.79)
        small = np.concatenate([[False], (area >= 12) & (area < 4000)])[lab]
        fill = np.zeros(nl)
        if small.any():
            yy, xx = np.nonzero(small); ll = lab[yy, xx]
            for a in np.radians(np.arange(0, 90, 6)):
                u = xx * np.cos(a) + yy * np.sin(a); v = -xx * np.sin(a) + yy * np.cos(a)
                w = ndi.maximum(u, ll, ids) - ndi.minimum(u, ll, ids) + 1; h_ = ndi.maximum(v, ll, ids) - ndi.minimum(v, ll, ids) + 1
                fill = np.maximum(fill, np.nan_to_num(area / np.maximum(w * h_, 1)))
        flatrect = (fill > 0.82) & (gr < 0.05) & (sd < 2.5) & (area >= 12) & (area < 4000)
        bad = np.concatenate([[False], ((rf > 0.15) & (area < 20000)) | flatrect])
        flat_px = np.concatenate([[False], flatrect])[lab]
        roof = ndi.binary_dilation(roof & bad[lab], iterations=4) | roof | flat_px
        n_flat = int(flatrect.sum())
    else: n_flat = 0
    roof = ndi.binary_dilation(roof, iterations=1) | house
    gy, gx = np.gradient(g1); slope = np.degrees(np.arctan(np.hypot(gx, gy)))
    rock = ((slope > 45) & (exg < 0.04)) | ((g1 > 1900) & (exg < 0.0)) | ((lum > 165) & (exg < 0.03))
    veg = (chm >= 2.0) & ~roof & ~rock
    veg = ndi.binary_opening(veg, iterations=1) | (veg & (chm >= 6))
    # --- tree tops ---
    cv = np.where(veg, chm, 0).astype(np.float32)
    rnd = hash01(np.arange(1000)[:, None] + np.zeros((1, 1000), int), np.arange(1000)[None, :] + np.zeros((1000, 1), int) + 7919)
    sm = ndi.gaussian_filter(cv, 1.0) + rnd.astype(np.float32) * 1e-3
    rad = np.clip(np.round(1 + 0.08 * sm), 1, 4).astype(np.int8)
    top = np.zeros_like(veg)
    for r in range(1, 5):
        yy, xx = np.mgrid[-r:r + 1, -r:r + 1]
        mx = ndi.maximum_filter(sm, footprint=(xx * xx + yy * yy) <= r * r + 0.5)
        top |= (rad == r) & (sm >= mx)
    top &= (sm >= 2.3) & veg & ~house_d & ~road
    zz, xx = np.nonzero(top)
    n = len(zz); n_over = 0
    if n:
        h = ndi.maximum_filter(chm, 3)[zz, xx] * 1.03
        ground = g1[zz, xx]
        # crown radius: 8 rays
        ang = np.arange(8) * np.pi / 4; rs = np.arange(1, 9)
        py = np.clip(zz[:, None, None] + np.round(np.sin(ang)[None, :, None] * rs[None, None, :]).astype(int), 0, 999)
        px = np.clip(xx[:, None, None] + np.round(np.cos(ang)[None, :, None] * rs[None, None, :]).astype(int), 0, 999)
        prof = sm[py, px]                                                          # (n, 8, 8)
        ht = sm[zz, xx][:, None, None]
        rising = np.concatenate([np.zeros_like(prof[..., :1], bool), prof[..., 1:] > prof[..., :-1] + 0.3], axis=2)
        stop = (prof < 0.55 * ht) | rising
        first = np.where(stop.any(axis=2), stop.argmax(axis=2), 8)                 # index of first stop
        crown = np.clip(np.median(first, axis=1) + 0.5, 0.8, 8.0)
        # crown disc over a roof: drop above 30 %, shrink until below 10 %
        if house.any():
            a8 = np.arange(8) * np.pi / 4; fr = np.array([0.35, 0.7, 1.0])
            def over(rad):
                yy_ = np.clip(np.round(zz[:, None, None] + np.sin(a8)[None, :, None] * fr[None, None, :] * rad[:, None, None]).astype(int), 0, 999)
                xx_ = np.clip(np.round(xx[:, None, None] + np.cos(a8)[None, :, None] * fr[None, None, :] * rad[:, None, None]).astype(int), 0, 999)
                return house[yy_, xx_].mean(axis=(1, 2))
            ov = over(crown)
            for f_ in (0.85, 0.7, 0.55, 0.4):
                m_ = (ov >= 0.1) & (ov <= 0.3)
                if not m_.any(): break
                c2 = np.maximum(crown * f_, 0.8); o2 = over(c2)
                crown = np.where(m_ & (o2 < ov), c2, crown); ov = np.where(m_ & (o2 < ov), o2, ov)
            keep = ov <= 0.3
            n_over = int((~keep).sum())
            zz, xx, h, ground, crown, prof = zz[keep], xx[keep], h[keep], ground[keep], crown[keep], prof[keep]
            ht = sm[zz, xx][:, None, None]; n = len(zz)
        else: n_over = 0
        ring = prof[:, :, 1].mean(axis=1) if prof.shape[2] > 1 else ht[:, 0, 0]
        point = (sm[zz, xx] - prof[:, :, 2].mean(axis=1)) / np.maximum(sm[zz, xx], 1)   # conifers: pointed tops
        slender = h / np.maximum(crown, 0.8)
        tl = lum[zz, xx]; tg = exg[zz, xx]
        def zs(v): s = v.std(); return (v - v.mean()) / s if s > 1e-6 else v * 0
        score = zs(point) + 0.6 * zs(slender) - 0.8 * zs(tl) - 0.4 * zs(tg)
        mix = mixture(E, N)
        prior_alt = np.clip(0.12 + (ground - 900) / 1000 * 0.8, 0.08, 0.92)
        if mix is not None:
            m = mix[zz, xx]; prior = np.where(m >= 0, 1 - m / 100, prior_alt)
        else: prior = prior_alt
        prior = np.clip(prior, 0.03, 0.97)
        logit = np.log(prior / (1 - prior)) + 1.3 * score
        p = 1 / (1 + np.exp(-logit))
        u = hash01(xx + E // 1000 * 7, zz + N // 1000 * 13)
        typ = (u < p).astype(np.uint8)
        shrub = (h < 5.0) & ~((typ == 1) & (p > 0.75) & (ground > 1400))
        typ[shrub] = 2
        crown = np.where(typ == 1, np.minimum(crown, 0.9 + h * 0.16), crown)          # conifer crowns stay narrow
        shade = np.clip((np.argsort(np.argsort(tl + 30 * tg)) * 4) // max(n, 1), 0, 3).astype(np.uint8)
        xm = np.clip(xx + 0.5 + (u * 7.0 % 1.0 - 0.5) * 0.6, 0, 999.9); zm = np.clip(zz + 0.5 + (u * 13.0 % 1.0 - 0.5) * 0.6, 0, 999.9)
        cx_, cz_ = (xm // 125).astype(int), (zm // 125).astype(int)
        QX = np.clip(np.round((xm - cx_ * 125) * 2), 0, 249).astype(np.uint8); QZ = np.clip(np.round((zm - cz_ * 125) * 2), 0, 249).astype(np.uint8)
        cell = cz_ * 8 + cx_
        o = np.lexsort((QX, QZ, cell))
        QX, QZ, cell, ground, xm, zm = QX[o], QZ[o], cell[o], ground[o], xm[o], zm[o]
        H = np.clip(np.round(h[o] * 4), 0, 255).astype(np.uint8)
        B = (np.clip(np.round(crown[o] * 2), 1, 15).astype(np.uint8) << 4) | (typ[o] << 2) | shade[o]
        T = typ[o]
        # SWISSIMAGE colour of the sunlit crown top: the greenest pixel within 2 m of the top (the DOP leans tall
        # crowns by metres, so the exact top pixel is often the crown's shadow, a roof or the road), clamped to foliage
        c3 = foliage(ndi.uniform_filter(rgb, (4, 4, 1))[zz[o], xx[o]], T)          # low-passed photo (4 m) at the crown
        COL = ((np.clip(c3[:, 0], 0, 255).astype(np.uint16) >> 3) << 11) | ((np.clip(c3[:, 1], 0, 255).astype(np.uint16) >> 2) << 5) | (np.clip(c3[:, 2], 0, 255).astype(np.uint16) >> 3)
        COL = COL.astype('<u2')
        counts = np.bincount(cell, minlength=64).astype('<u2')
    else:
        COL = np.zeros(0, '<u2'); QX = QZ = H = B = T = np.zeros(0, np.uint8); counts = np.zeros(64, '<u2'); typ = T; xm = zm = ground = np.zeros(0)
    # --- canopy shell + coverage ---
    env = ndi.gaussian_filter(ndi.maximum_filter(cv, 7), 3.0)
    vy = np.clip(np.arange(G) * CELL, 0, 999.0)
    gi = np.clip(np.round(vy).astype(int), 0, 999)
    canopy = np.clip(np.round(env[np.ix_(gi, gi)] * 4), 0, 255).astype(np.uint8)
    gnd = ndi.map_coordinates(g1, np.meshgrid(np.clip(vy - 0.5, 0, 999), np.clip(vy - 0.5, 0, 999), indexing='ij'), order=1, mode='nearest')
    gnd = np.clip(np.round(gnd * 10), 0, 65535).astype('<u2')
    canopy_px = (veg & (chm >= 3.0)).astype(np.float32)
    cov_f = ndi.uniform_filter(canopy_px, 9)
    ci = np.clip(np.round((np.arange(C) + 0.5) * 1000 / C - 0.5).astype(int), 0, 999)
    cover = np.clip(np.round(cov_f[np.ix_(ci, ci)] * 255), 0, 255).astype(np.uint8)
    conmap = np.zeros((C, C), np.float32); wsum = np.zeros((C, C), np.float32)
    if n:
        cx = np.clip((xm * C / 1000).astype(int), 0, C - 1); cz = np.clip((zm * C / 1000).astype(int), 0, C - 1)
        np.add.at(conmap, (cz, cx), (T == 1).astype(np.float32) * H); np.add.at(wsum, (cz, cx), H.astype(np.float32) + 0)
        conmap = ndi.gaussian_filter(conmap, 1.5); wsum = ndi.gaussian_filter(wsum, 1.5)
    con = np.where(wsum > 1e-3, conmap / np.maximum(wsum, 1e-3), 0.5)
    conifer = np.clip(np.round(con * 255), 0, 255).astype(np.uint8)
    # --- write ---
    gmin = int(gnd.min())
    gi16 = gnd.astype(np.int32) - gmin
    gdec = gi16 / 10.0 + gmin / 10.0                                                # what the decoder reconstructs
    gl = ndi.map_coordinates(gdec, [zm / CELL, xm / CELL], order=1, mode='nearest') if len(xm) else np.zeros(0)
    DG = np.clip(np.round((ground - gl) / 0.2), -127, 127).astype(np.int8)
    gdel = np.diff(gi16, axis=1, prepend=0).astype('<i2')                           # row-wise deltas compress well
    buf = io.BytesIO()
    buf.write(b'FST4' + struct.pack('<HHIHHfi', E // 1000, N // 1000, len(QX), G, C, CELL, gmin))
    buf.write(counts.tobytes())
    for a_ in (QX, QZ, DG, H, B, COL): buf.write(np.ascontiguousarray(a_).tobytes())
    buf.write(gdel.tobytes()); buf.write(canopy.tobytes()); buf.write(cover.tobytes()); buf.write(conifer[::2, ::2].copy().tobytes())
    # canopy colour 64x64 (15.6 m): mean SWISSIMAGE colour of canopy pixels per cell (photo-true far forest)
    cm = (veg & (chm >= 3.0)); ci_ = np.minimum((np.arange(1000) * 64) // 1000, 63)
    cell_id = (ci_[:, None] * 64 + ci_[None, :])[cm]
    cnt = np.bincount(cell_id, minlength=4096).astype(np.float32)
    ccol = np.stack([np.bincount(cell_id, rgb[..., k][cm], minlength=4096) for k in range(3)], 1) / np.maximum(cnt, 1)[:, None]
    fall = ccol[cnt > 0].mean(axis=0) if (cnt > 0).any() else np.array([45, 62, 40])
    ccol[cnt == 0] = fall
    con64 = ndi.zoom(con, 64 / C, order=1).reshape(-1)                              # same foliage clamp as the single trees
    ccol = foliage(ccol, np.where(con64 > 0.5, 1, 0).astype(np.uint8))
    buf.write(np.clip(np.round(ccol), 0, 255).astype(np.uint8).tobytes())
    raw = buf.getvalue()
    import forest_water as fw   # no trunk in open water (shorelines: water_osm.py)
    if fw.WATER and os.path.exists(fw.WATER): raw = fw.clean(raw)[0] or raw
    data = gzip.compress(raw, 9)
    tmp = os.path.join(OUT, tile + '.tmp')
    with open(tmp, 'wb') as f: f.write(data)
    os.replace(tmp, os.path.join(OUT, tile + '.bin'))     # atomic: a half-written tile is never mistaken for done
    if preview:
        pv = np.clip(rgb, 0, 255).astype(np.uint8).copy()
        pv[roof] = (pv[roof] * 0.4 + np.array([255, 0, 255]) * 0.6).astype(np.uint8)
        pv[rock & (chm >= 2)] = (pv[rock & (chm >= 2)] * 0.4 + np.array([0, 200, 255]) * 0.6).astype(np.uint8)
        col = {0: (255, 230, 0), 1: (255, 40, 0), 2: (0, 255, 255)}
        for x, z, t in zip(xm.astype(int), zm.astype(int), T): pv[max(z - 1, 0):z + 2, max(x - 1, 0):x + 2] = col[int(t)]
        Image.fromarray(pv).save(os.path.join(preview, f'chm_{tile}.png'))
    return dict(n=int(len(QX)), conifer=int((T == 1).sum()), broadleaf=int((T == 0).sum()), shrub=int((T == 2).sum()),
                bytes=len(data), cover=round(float(cover.mean()) / 255, 3), house_before=house_before,
                house_after=int(house[np.clip(zm.astype(int), 0, 999), np.clip(xm.astype(int), 0, 999)].sum()) if len(xm) else 0,
                av=hstat.get('av', 0), vt=hstat.get('vt', 0), roads=hstat.get('roads', 0), flat=n_flat, over=n_over)


def _work(args):
    tile, preview = args
    t0 = time.time()
    try:
        r = process(tile, preview)
    except Exception as e:
        return tile, dict(error=repr(e)[:200])
    if r is None:
        return tile, dict(missing=True, secs=round(time.time() - t0, 1))
    r['secs'] = round(time.time() - t0, 1)
    return tile, r


def list_ch(path):
    url, ids = f'{STAC}ch.swisstopo.swissalti3d/items?limit=100', set()
    while url:
        j = sess().get(url, timeout=120).json()
        for f in j.get('features', []):
            t = f['id'].split('_')[-1]
            if re.fullmatch(r'\d{4}-\d{4}', t): ids.add(t)
        url = next((l['href'] for l in j.get('links', []) if l.get('rel') == 'next'), None)
        print(len(ids), end='\r', flush=True)
    with open(path, 'w') as f: f.write('\n'.join(sorted(ids)) + '\n')
    print(len(ids), 'tiles ->', path)


def write_index(man):
    idx = {t: m['n'] for t, m in man.items() if 'n' in m}
    with open(os.path.join(OUT, 'index.tmp'), 'w') as f: json.dump({'v': 2, 'tiles': idx}, f, separators=(',', ':'))
    os.replace(os.path.join(OUT, 'index.tmp'), os.path.join(OUT, 'index.json'))


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    args = sys.argv[1:]; tiles = []
    if '--list-ch' in args: list_ch(args[args.index('--list-ch') + 1]); sys.exit()
    if '--range' in args:
        i = args.index('--range'); e0, e1, n0, n1 = map(int, args[i + 1:i + 5])
        tiles += [f'{E}-{N}' for N in range(n1, n0 - 1, -1) for E in range(e0, e1 + 1)]
    if '--tiles-file' in args: tiles += [l.strip() for l in open(args[args.index('--tiles-file') + 1]) if l.strip()]
    tiles += [a for a in args if re.fullmatch(r'\d{4}-\d{4}', a)]
    jobs = int(args[args.index('--jobs') + 1]) if '--jobs' in args else 1
    preview = args[args.index('--preview') + 1] if '--preview' in args else None
    force = '--force' in args
    MAN = os.path.join(OUT, 'manifest.json')
    try: man = json.load(open(MAN))
    except Exception: man = {}
    todo = [t for t in dict.fromkeys(tiles) if force or not (os.path.exists(os.path.join(OUT, t + '.bin')) or man.get(t, {}).get('missing'))]
    print(f'{len(tiles)} tiles, {len(todo)} to do, {jobs} jobs', flush=True)
    t_start = time.time(); done = 0

    def record(t, r):
        global done
        man[t] = r; done += 1
        print(t, json.dumps(r), f'[{done}/{len(todo)} {time.time() - t_start:.0f}s]', flush=True)
        if done % 10 == 0 or done == len(todo):
            with open(MAN + '.tmp', 'w') as f: json.dump(man, f, indent=0)
            os.replace(MAN + '.tmp', MAN); write_index(man)
    if jobs > 1:
        from concurrent.futures import ProcessPoolExecutor
        with ProcessPoolExecutor(jobs) as ex:
            for t, r in ex.map(_work, [(t, preview) for t in todo]): record(t, r)
    else:
        for t in todo: record(*_work((t, preview)))
    with open(MAN + '.tmp', 'w') as f: json.dump(man, f, indent=0)
    os.replace(MAN + '.tmp', MAN); write_index(man)
