"""Per-pixel relief maps from swissALTI3D 2 m (look-lock agent), one PNG per swisstopo 1 km tile.

  python relief_build.py E0 N0 E1 N1 [E0 N0 E1 N1 ...]     km boxes (inclusive SW corners), e.g. 2644 1162 2648 1165

Output data/relief/EEEE-NNNN.png, 500 x 500 RGB (row 0 = north, 2 m pixels), and data/relief/index.json:
  R, G  surface normal x (east) and z (south) in the map's local frame, 128 = 0 (n.y = sqrt(1 - x^2 - z^2))
  B     signed curvature, 128 = flat, > 128 convex (ridges, crests), < 128 concave (gullies, hollows):
        blend of a 4 m and a 32 m difference-of-means, scaled so typical alpine relief uses the range.
The terrain shader samples it per pixel instead of the mesh's interpolated vertex normals (crisp, ragged relief).
Source: swissALTI3D 2 m via the swisstopo STAC API (OGD, (c) swisstopo); the 1.2 MB COGs are read into memory
and never written to disk. Neighbour tiles are loaded so normals and curvature have no seams at km edges.
"""
import sys, os, io, json, time
import numpy as np
import requests
from PIL import Image
from scipy import ndimage as ndi
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, '..', 'data', 'relief'))
STAC = 'https://data.geo.admin.ch/api/stac/v0.9/collections/'
S = requests.Session(); S.headers['User-Agent'] = 'swiss3d-relief/1.0'


def bbox(E, N):
    E, N = E * 1000 + 500, N * 1000 + 500
    y, x = (E - 2600000) / 1e6, (N - 1200000) / 1e6
    l = 2.6779094 + 4.728982 * y + 0.791484 * y * x + 0.1306 * y * x * x - 0.0436 * y ** 3
    p = 16.9023892 + 3.238272 * x - 0.270978 * y * y - 0.002528 * x * x - 0.0447 * y * y * x - 0.0140 * x ** 3
    lon, lat = l * 100 / 36, p * 100 / 36
    return f'{lon - .0005},{lat - .0005},{lon + .0005},{lat + .0005}'


def dtm(E, N):
    tile = f'{E}-{N}'
    for k in range(4):
        try:
            r = S.get(f'{STAC}ch.swisstopo.swissalti3d/items', params={'bbox': bbox(E, N), 'limit': 100}, timeout=60).json()
            best = None
            for f in r.get('features', []):
                if f['id'].split('_')[-1] == tile:
                    for a in f['assets']:
                        if a.endswith('_2_2056_5728.tif') and (best is None or f['id'] > best[0]): best = (f['id'], a)
            if not best: return None
            b = S.get(f'https://data.geo.admin.ch/ch.swisstopo.swissalti3d/{best[0]}/{best[1]}', timeout=120); b.raise_for_status()
            return np.array(Image.open(io.BytesIO(b.content)), dtype=np.float32)
        except Exception as e:
            if k == 3: print('fail', tile, e); return None
            time.sleep(2 + 3 * k)


def build(tiles):
    os.makedirs(OUT, exist_ok=True)
    need = sorted({(E + dx, N + dy) for E, N in tiles for dx in (-1, 0, 1) for dy in (-1, 0, 1)})
    H = {}
    with ThreadPoolExecutor(6) as ex:
        for k, h in zip(need, ex.map(lambda t: dtm(*t), need)): H[k] = h
    print('loaded', sum(v is not None for v in H.values()), 'of', len(need), flush=True)
    done = []
    for E, N in tiles:
        if H.get((E, N)) is None: continue
        # 3x3 mosaic (row 0 = north), missing neighbours by edge replication
        c = H[(E, N)]; P = c.shape[0]
        M = np.zeros((3 * P, 3 * P), np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                t = H.get((E + dx, N + dy))
                r0, c0 = (1 - dy) * P, (1 + dx) * P
                if t is None or t.shape != c.shape:
                    t = np.pad(c, P, mode='edge')[r0:r0 + P, c0:c0 + P]
                M[r0:r0 + P, c0:c0 + P] = t
        M = np.where(np.isfinite(M) & (M > -100), M, np.nanmedian(c))
        cell = 2.0
        gy, gx = np.gradient(M, cell)          # gx = dh/dE (columns east), gy = dh/drow (rows south)
        nx, nz, ny = -gx, -gy, np.ones_like(M)  # local frame: x = east, z = south (z = -N)
        l = np.sqrt(nx * nx + ny * ny + nz * nz); nx /= l; nz /= l
        # curvature: difference of means at 4 m and 32 m (positive = convex), normalised by radius
        c4 = (M - ndi.uniform_filter(M, 5)) / 4.0
        c32 = (M - ndi.uniform_filter(M, 33)) / 32.0
        curv = np.tanh(2.5 * c4 + 1.5 * c32)
        s = slice(P, 2 * P)
        img = np.stack([nx[s, s] * 127 + 128, nz[s, s] * 127 + 128, curv[s, s] * 127 + 128], -1)
        Image.fromarray(np.clip(np.round(img), 0, 255).astype(np.uint8), 'RGB').save(os.path.join(OUT, f'{E}-{N}.png'), optimize=True)
        done.append(f'{E}-{N}')
    idx_p = os.path.join(OUT, 'index.json')
    idx = set(json.load(open(idx_p))) if os.path.exists(idx_p) else set()
    idx |= set(done)
    json.dump(sorted(idx), open(idx_p, 'w'))
    print('wrote', len(done), 'tiles; index', len(idx), flush=True)


if __name__ == '__main__':
    a = [int(v) for v in sys.argv[1:]]
    tiles = sorted({(E, N) for i in range(0, len(a), 4) for E in range(a[i], a[i + 2] + 1) for N in range(a[i + 1], a[i + 3] + 1)})
    print(len(tiles), 'tiles', flush=True)
    build(tiles)
