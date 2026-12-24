"""Generates the map tiles of whole 10 km cells: relief, forest, fields, roads. Resumable, see README.md.

  python region.py --out <folder> --work <folder> [--jobs 8] [--minutes 60] 266-121 [267-121 ...]     cell = LV95 / 10 km of the south-west corner
  python region.py ... --all            every cell of the country, middle first
Stops cleanly when <work>/STOP exists, after --minutes, with less than 15 GB disk or 5 GB memory left. Each finished cell gets a line in <work>/log.jsonl."""
import sys, os, io, json, time, gzip, struct, shutil, traceback
HERE = os.path.dirname(os.path.abspath(__file__)); GEN = os.path.join(HERE, 'gen'); GAME = os.path.normpath(os.path.join(HERE, '..', '..')); sys.path[:0] = [GEN, HERE]
for k in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'MKL_NUM_THREADS'): os.environ[k] = '1'
import numpy as np, requests, psutil
from PIL import Image
# towns first: Aarau and Olten, Zurich, Bern, Basel, Winterthur, Geneva, Lausanne, St. Gallen, Lugano
FIRST = '264-124 263-124 264-125 263-125 268-124 268-125 267-124 267-125 260-119 259-119 260-120 261-126 261-127 269-126 270-126 249-111 250-111 249-112 250-112 253-115 254-115 274-125 271-109 271-110'.split()
KINDS = ('relief', 'forest', 'fields', 'roads'); OUT = WORK = None

# ---- heights: one download per km tile, shared by relief, forest and roads (kept while the cell is being made)
def height(E, N):
    fn = os.path.join(WORK, 'dtm', f'{E}-{N}.npy')
    if not os.path.exists(fn):
        import relief_build as rb
        a = rb.dtm(E, N); a = np.zeros((0, 0), np.float32) if a is None else a; t = f'{fn}.{os.getpid()}.npy'; np.save(t, a)
        for k in range(6):   # Windows refuses the swap while another worker reads the same tile
            try: os.replace(t, fn); break
            except PermissionError:
                if os.path.exists(fn): os.remove(t); break
                time.sleep(.2 * (k + 1))
    for k in range(8):
        try: a = np.load(fn); break
        except PermissionError:
            if k == 7: raise
            time.sleep(.2 * (k + 1))
    return a if a.shape == (500, 500) else None

def setup(out, work):
    global OUT, WORK; OUT, WORK = out, work
    try: psutil.Process().nice(psutil.BELOW_NORMAL_PRIORITY_CLASS if os.name == 'nt' else 10)
    except Exception: pass
    import forest_tile as ft, roads_tile as rt, roads_kit as rk, relief_build as rb
    import forest_water as fw; fw.WATER = os.path.join(work, 'water.pkl')
    ft.OUT = os.path.join(out, 'forest', 'tiles'); fetch, new = ft.fetch_img, ft.newest
    ft.newest = lambda col, tile, suf: ('dtm:' + tile if height(*map(int, tile.split('-'))) is not None else None) if col.endswith('swissalti3d') else new(col, tile, suf)
    ft.fetch_img = lambda u: height(*map(int, u[4:].split('-'))) if u.startswith('dtm:') else fetch(u)
    rt.HERE = os.path.join(work, 'x'); rt.TLM_DECKS = os.path.join(work, 'tlmdecks.npy'); rt.ARCHES = os.path.join(work, 'bridges.pkl'); rt.BLD_CACHE = os.path.join(work, 'osm', 'bld'); rk.KIT = os.path.join(GAME, 'data', 'kit', 'street', 'kit.json')
    rt.DTM.grid = lambda self, E, N: height(E, N)

def relief(E, N):
    from scipy import ndimage as ndi; from relief_webp import write
    c = height(E, N)
    if c is None: return 0
    P = 500; m = 20; M = np.pad(c, m, mode='edge')                 # 40 m of the neighbours is enough for the 33 px filter
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if not (dx or dy): continue
            t = height(E + dx, N + dy)
            if t is None: continue
            r = slice(0, m) if dy > 0 else slice(m + P, None) if dy < 0 else slice(m, m + P); q = slice(0, m) if dx < 0 else slice(m + P, None) if dx > 0 else slice(m, m + P)
            sr = slice(P - m, P) if dy > 0 else slice(0, m) if dy < 0 else slice(None); sq = slice(P - m, P) if dx < 0 else slice(0, m) if dx > 0 else slice(None)
            M[r, q] = t[sr, sq]
    M = np.where(np.isfinite(M) & (M > -100), M, np.nanmedian(c)); gy, gx = np.gradient(M, 2.0); l = np.sqrt(gx * gx + gy * gy + 1)
    cv = np.tanh(2.5 * (M - ndi.uniform_filter(M, 5)) / 4 + 1.5 * (M - ndi.uniform_filter(M, 33)) / 32); s = slice(m, m + P)
    a = np.clip(np.round(np.stack([-gx / l, -gy / l, cv], -1)[s, s] * 127 + 128), 0, 255).astype(np.uint8); d = os.path.join(OUT, 'relief'); write(a, d, f'{E}-{N}')
    return sum(os.path.getsize(os.path.join(d, l, f'{E}-{N}.webp')) for l in ('', 'l1', 'l2'))

_blk = {}
def job(a):
    kind, E, N = a; t0 = time.time(); tile = f'{E}-{N}'
    try:
        if kind == 'relief': n = relief(E, N)
        elif kind == 'forest':
            import forest_tile as ft
            r = ft.process(tile); f = os.path.join(ft.OUT, tile + '.bin'); n = os.path.getsize(f) if r and os.path.exists(f) else 0
        elif kind == 'fields':
            import fields_build as fb
            r = fb.block(E * 1000, N * 1000)[2]
            if r is None: raise RuntimeError('no answer')
            n = len(r[0]) if r[2] or r[3] else 0
            if n: open(os.path.join(OUT, 'fields', f'{E}_{N}.bin'), 'wb').write(r[0])
        else:
            import pickle, roads_tile as rt
            bk = (E // 10, N // 10)
            if bk not in _blk: _blk.clear(); fn = os.path.join(WORK, 'osm', 'blocks', f'B_{bk[0]}_{bk[1]}.pkl'); _blk[bk] = pickle.load(open(fn, 'rb')) if os.path.exists(fn) else {'ways': {}, 'nodes': {}}
            d = rt.DTM(os.path.join(WORK, 'osm')); rs, gs = rt.TileBuilder(tile, _blk[bk], d).run().write(os.path.join(OUT, 'roads')); n = (rs or 0) + (gs or 0)
        return a, n, time.time() - t0, None
    except Exception as e: return a, 0, time.time() - t0, traceback.format_exc()[-400:]

def stop(t1):
    if os.path.exists(os.path.join(WORK, 'STOP')): return 'STOP file'
    if time.time() > t1: return 'time is up'
    if shutil.disk_usage(OUT).free < 15e9: return 'less than 15 GB disk free'

def main():
    import argparse; from concurrent.futures import ProcessPoolExecutor, as_completed
    p = argparse.ArgumentParser(); p.add_argument('cells', nargs='*'); p.add_argument('--out', required=True); p.add_argument('--work', required=True); p.add_argument('--jobs', type=int, default=8); p.add_argument('--minutes', type=float, default=1e9); p.add_argument('--all', action='store_true'); p.add_argument('--kinds', default=','.join(KINDS)); o = p.parse_args()
    out, work = map(os.path.abspath, (o.out, o.work)); setup(out, work); kinds = o.kinds.split(','); t1 = time.time() + 60 * o.minutes
    for d in ('relief/l1', 'relief/l2', 'forest/tiles', 'fields', 'roads/r', 'roads/g', 'roads/s'): os.makedirs(os.path.join(out, d), exist_ok=True)
    os.makedirs(os.path.join(work, 'dtm'), exist_ok=True); os.makedirs(os.path.join(work, 'x'), exist_ok=True); dn = os.path.join(work, 'done.json'); done = json.load(open(dn)) if os.path.exists(dn) else {}
    cells = o.cells
    if o.all: cells = [f'{e}-{n}' for e in range(248, 284) for n in range(107, 130)]; cells.sort(key=lambda c: (c not in FIRST, FIRST.index(c) if c in FIRST else 0, (int(c[:3]) - 264) ** 2 + (int(c[4:]) - 119) ** 2))
    todo = lambda c: [(k, x, y) for k in kinds for y in range(10 * int(c[4:]), 10 * int(c[4:]) + 10) for x in range(10 * int(c[:3]), 10 * int(c[:3]) + 10) if f'{k}:{x}-{y}' not in done]
    ring = lambda c: [(10 * int(c[:3]) + i, 10 * int(c[4:]) + j) for i in range(-1, 11) for j in range(-1, 11)]
    pre = ProcessPoolExecutor(2, initializer=setup, initargs=(out, work))      # heights of the next cell, while this one is being computed
    for ci, cell in enumerate(cells):
        e, n = map(int, cell.split('-')); T = [(10 * e + i, 10 * n + j) for j in range(10) for i in range(10)]; J = [(k, *t) for k in kinds for t in T if f'{k}:{t[0]}-{t[1]}' not in done]
        if not J: continue
        why = stop(t1)
        if why: print(why); break
        t0 = time.time(); net0 = psutil.net_io_counters().bytes_recv; S = {k: [0, 0, 0.] for k in kinds}; bad = []
        with ProcessPoolExecutor(o.jobs, initializer=setup, initargs=(out, work)) as ex:
            H = list(ex.map(height_ok, ring(cell), chunksize=2)); nxt = next((c for c in cells[ci + 1:] if todo(c)), None); PF = [pre.submit(height_ok, t) for t in ring(nxt)] if nxt else []; has = {(a, b) for a, b, v in H if v}; J = [j for j in J if j[1:] in has or j[0] == 'x']; F = []
            for t in T:
                if t not in has:
                    for k in kinds: done[f'{k}:{t[0]}-{t[1]}'] = 0
            for j in J: F.append(ex.submit(job, j))
            for f in as_completed(F):
                (k, a, b), sz, s, err = f.result()
                if err: bad.append([k, f'{a}-{b}', err])
                else: done[f'{k}:{a}-{b}'] = sz; S[k][0] += 1; S[k][1] += sz; S[k][2] += s
                w = stop(t1) or ('less than 5 GB memory free' if psutil.virtual_memory().available < 5e9 else None)
                if w:
                    for q in F: q.cancel()
                    print(w); bad.append(['stopped', w, '']); break
        json.dump(done, open(dn + '.tmp', 'w'), separators=(',', ':')); os.replace(dn + '.tmp', dn)
        L = dict(cell=cell, tiles=len(has & set(T)), seconds=round(time.time() - t0), MB_loaded=round((psutil.net_io_counters().bytes_recv - net0) / 1e6), out={k: dict(n=v[0], MB=round(v[1] / 1e6, 2), cpu_s=round(v[2])) for k, v in S.items()}, failed=bad)
        open(os.path.join(work, 'log.jsonl'), 'a').write(json.dumps(L) + '\n'); print(json.dumps({**L, 'failed': [b[:2] for b in bad]}), flush=True)
        if not bad:                                                             # heights no longer needed
            keep = {f'{a}-{b}.npy' for a, b in ring(nxt)} if nxt else set()
            for f in os.listdir(os.path.join(work, 'dtm')):
                if f not in keep and f.count('.') == 1:
                    try: os.remove(os.path.join(work, 'dtm', f))
                    except OSError: pass
        if any(b[0] == 'stopped' for b in bad): break
    pre.shutdown(wait=True, cancel_futures=True)

def height_ok(t): return (*t, height(*t) is not None)

if __name__ == '__main__': main()
