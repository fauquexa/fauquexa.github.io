"""No tree stands in open water. The tree survey sees crowns from above; a crown over the water, a moored boat or a jetty became a
trunk in the lake. Works on finished tiles (FST4), against the shorelines from water_osm.py.

  python forest_water.py WATER.pkl TILES [--write] [--jobs 6] [--min 1]      count, or rewrite the tiles that lose at least --min trees"""
import os, sys, gzip, struct, pickle, time
import numpy as np, shapely

WATER = None; _T = None; EDGE = 1.0     # EDGE: m of bank that stay free as well


def _tree():
    global _T
    if _T is None:
        g = shapely.from_wkb(pickle.load(open(WATER, 'rb'))); _T = (g, shapely.STRtree(g))
    return _T


def clean(raw):
    """raw: unpacked FST4 bytes -> (new bytes or None, trees dropped + cells of the far canopy cleared)"""
    _, Ek, Nk, n, G, C, cell, gmin = struct.unpack('<4sHHIHHfi', raw[:24])
    if raw[:4] != b'FST4' or not n: return None, 0
    geoms, tr = _tree(); X0, Y1 = Ek * 1000, Nk * 1000 + 1000
    i = tr.query(shapely.box(X0 - 2, Y1 - 1002, X0 + 1002, Y1 + 2))
    if not len(i): return None, 0
    W = shapely.union_all(shapely.intersection(shapely.buffer(geoms[i], EDGE, quad_segs=2), shapely.box(X0 - 5, Y1 - 1005, X0 + 1005, Y1 + 5)))
    if W.is_empty: return None, 0
    shapely.prepare(W); cnt = np.frombuffer(raw[24:152], '<u2').astype(int); o = 152; A = []
    for _k in range(5): A.append(np.frombuffer(raw[o:o + n], 'u1')); o += n
    col = np.frombuffer(raw[o:o + 2 * n], '<u2'); o += 2 * n
    c = np.repeat(np.arange(64), cnt); x = X0 + (c & 7) * 125 + A[0] * .5; y = Y1 - (c >> 3) * 125 - A[1] * .5
    wet = shapely.contains_xy(W, x, y); nd = int(wet.sum())
    k = ~wet; g_ = raw[o:o + 2 * G * G]; o += 2 * G * G
    can = np.frombuffer(raw[o:o + G * G], 'u1').reshape(G, G).copy(); o += G * G
    cov = np.frombuffer(raw[o:o + C * C], 'u1').reshape(C, C).copy(); o += C * C
    u = np.arange(G) * cell; gx, gy = np.meshgrid(X0 + u, Y1 - u); m = shapely.contains_xy(W, gx, gy); nc = int((can[m] > 8).sum()); can[m] = 0
    u = (np.arange(C) + .5) * 1000 / C; gx, gy = np.meshgrid(X0 + u, Y1 - u); m = shapely.contains_xy(W, gx, gy); nc += int((cov[m] > 90).sum()); cov[m] = 0
    if not nd and not nc: return None, 0
    out = raw[:8] + struct.pack('<I', int(k.sum())) + raw[12:24] + np.bincount(c[k], minlength=64).astype('<u2').tobytes()
    return out + b''.join(a[k].tobytes() for a in A) + col[k].tobytes() + g_ + can.tobytes() + cov.tobytes() + raw[o:], nd + nc


def _init(w): global WATER; WATER = w


def _job(a):
    fn, write, mn = a
    try: raw = gzip.decompress(open(fn, 'rb').read())
    except Exception as e: return fn, -1, 0
    n = struct.unpack('<I', raw[8:12])[0]; b, nd = clean(raw)
    if b and write and nd >= mn:
        t = fn + '.w'; open(t, 'wb').write(gzip.compress(b, 9)); os.replace(t, fn)
    return fn, nd, n


if __name__ == '__main__':
    from concurrent.futures import ProcessPoolExecutor
    a = sys.argv; w, d = a[1], a[2]; arg = lambda k, v: int(a[a.index(k) + 1]) if k in a else v
    F = sorted(os.path.join(d, f) for f in os.listdir(d) if f.endswith('.bin')); t = time.time()
    with ProcessPoolExecutor(arg('--jobs', 6), initializer=_init, initargs=(w,)) as ex: R = list(ex.map(_job, [(f, '--write' in a, arg('--min', 1)) for f in F], chunksize=16))
    D = np.array([r[1] for r in R]); print(len(R), 'tiles,', int((D > 0).sum()), 'with trees in water,', int(D[D > 0].sum()), 'trees of', sum(r[2] for r in R), '; >=3:', int((D >= 3).sum()), '>=10:', int((D >= 10).sum()), 'bytes>=3:', sum(os.path.getsize(r[0]) for r in R if r[1] >= 3), 'damaged', int((D < 0).sum()), round(time.time() - t), 's')
