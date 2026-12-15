import numpy as np, time, sys, json
import common as C
LMAX = 12                      # 88000 / 4096 = 21.48 m
ROOT = 2*C.R
MINSZ = ROOT/2**LMAX
# refinement discs (x, z, radius, max cell size)
GG = C.ll2xz(37.8197, -122.4786); BB1 = C.ll2xz(37.7990, -122.3770); BB2 = C.ll2xz(37.8160, -122.3500); TI = C.ll2xz(37.8230, -122.3700)
DISCS = [(GG[0], GG[1], 3500, 90), (BB1[0], BB1[1], 2600, 100), (BB2[0], BB2[1], 2600, 100)]
K_TOL = float(sys.argv[1]) if len(sys.argv) > 1 else 0.0011
K_COAST = float(sys.argv[2]) if len(sys.argv) > 2 else 0.011
K_CAP = float(sys.argv[3]) if len(sys.argv) > 3 else 0.05

def samples(x0, z0, s, n=5):
    t = np.linspace(0, 1, n)
    gx = x0[:, None, None] + s[:, None, None]*t[None, None, :]*np.ones((1, n, 1))
    gz = z0[:, None, None] + s[:, None, None]*t[None, :, None]*np.ones((1, 1, n))
    return gx, gz   # (N, n, n): gz varies along axis 1

def need_split(level, i, j):
    s = np.full(len(i), ROOT/2**level)
    x0 = -C.R + i*s; z0 = -C.R + j*s
    if level >= LMAX: return np.zeros(len(i), bool)
    n = 5
    gx, gz = samples(x0, z0, s, n)
    h, sd, land = C.height(gx.ravel(), gz.ravel())
    h = h.reshape(gx.shape); sd = sd.reshape(gx.shape); land = land.reshape(gx.shape)
    # is the cell fully hidden under the existing terrain? then it never needs detail (kept coarse, later dropped)
    inside_all = (sd.reshape(len(i), -1) < -6).all(1)
    # bilinear from corners
    t = np.linspace(0, 1, n)
    c00 = h[:, 0, 0]; c10 = h[:, 0, -1]; c01 = h[:, -1, 0]; c11 = h[:, -1, -1]
    U = t[None, None, :]; V = t[None, :, None]
    bil = c00[:, None, None]*(1-U)*(1-V) + c10[:, None, None]*U*(1-V) + c01[:, None, None]*(1-U)*V + c11[:, None, None]*U*V
    err = np.abs(h - bil).reshape(len(i), -1).max(1)
    sm = np.maximum(sd.reshape(len(i), -1).min(1), 0)       # nearest distance to the existing footprint
    cx = x0 + s/2; cz = z0 + s/2
    dist = np.maximum(sm, 200) + 400
    tol = K_TOL*dist
    split = err > tol
    # size cap by distance, grading near the footprint
    cap = np.maximum(MINSZ, K_CAP*dist)
    split |= s > cap
    split |= s > np.maximum(MINSZ, 0.35*sm + 0.1)      # fine right at the seam
    # coastline cells
    water = ~land.reshape(len(i), -1)
    mixed = water.any(1) & ~water.all(1)
    inwin = (cx > -32000) & (cx < 9000) & (cz > -16000) & (cz < 22000)
    split |= mixed & inwin & (s > np.maximum(MINSZ, K_COAST*dist))
    # discs
    for (dx, dz, r, ms) in DISCS:
        d = np.hypot(cx-dx, cz-dz) - s*0.75
        split |= (d < r) & (s > np.where(mixed, ms, ms*3.2))
    # never refine what is hidden under the existing terrain below 86 m
    split &= ~(inside_all & (s <= 86))
    return split

def build():
    leaves = set(); splitsets = {l: set() for l in range(LMAX+1)}
    level = 0; ids = np.array([[0, 0]])
    t0 = time.time()
    while len(ids):
        sp = need_split(level, ids[:, 0], ids[:, 1])
        for (i, j), f in zip(ids.tolist(), sp.tolist()):
            if f: splitsets[level].add((i, j))
        nxt = ids[sp]
        ids = np.concatenate([nxt*2 + np.array([[a, b]]) for a in (0, 1) for b in (0, 1)]) if len(nxt) else np.zeros((0, 2), int)
        level += 1
        print('level', level, 'cells', len(ids), round(time.time()-t0, 1), flush=True)
    # balance 2:1
    for l in range(LMAX, 0, -1):
        n = 2**l
        for (i, j) in list(splitsets[l]):
            for di in (-1, 0, 1):
                for dj in (-1, 0, 1):
                    a, b = i+di, j+dj
                    if 0 <= a < n and 0 <= b < n:
                        splitsets[l-1].add((a//2, b//2))
    # ensure parents are split
    for l in range(LMAX, 0, -1):
        for (i, j) in splitsets[l]: splitsets[l-1].add((i//2, j//2))
    return splitsets

if __name__ == '__main__':
    ss = build()
    import pickle; pickle.dump(ss, open('splitsets.pkl', 'wb'))
    nleaf = sum(len(ss[l])*3 for l in range(LMAX))+1
    print('approx leaves', nleaf)
