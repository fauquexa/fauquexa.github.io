"""Remove z-fighting from the baked building zones (output/zones/zone_*.glb).

Usage (from anywhere; numpy, scipy and shapely):
    python zfix.py --check [files...]      report coplanar overlaps, change nothing
    python zfix.py --stats [files...]      compare each file with its committed version (git HEAD)
    python zfix.py [files...]              fix the files in place (default: every ../zones/zone_*.glb)

Method (see ZFIX.md for the long version):
  1. Every triangle gets a plane: triangles are grouped by facing direction (same-facing only: all zone materials are
     single-sided, so opposite-facing coplanar faces never fight) and by plane offset, chaining offsets that are within
     TOL = 3 cm of each other.
  2. Inside a plane group, triangles whose 2D boxes overlap are clipped against each other exactly (Sutherland-Hodgman);
     a pair overlaps when the shared area is real (> 1 cm^2 and not a sliver thinner than ~3 mm) and the two surfaces are
     within TOL of each other over the whole shared area.
  3. Same material: a triangle covered by the union of other live coplanar triangles of its material (exact duplicates,
     doubled shells, small patches inside a bigger face) is deleted, smallest first, so the union never shrinks: no hole.
  4. Everything else: triangles are joined into faces (edge-connected, same material, same plane group); each overlapping
     pair of faces has a winner: by material role (lamp > metal/frame/trim/foliage > glass > walls/roofs/ground), then the
     smaller face, then a fixed order. Winners are pushed out along their own normal so that they end up at least
     STEP = 3 cm in front of every face they beat, faces handled from the bottom layer up (a frame on glass on a wall
     ends 6 cm out). A face moves rigidly; vertices it shares with something that does not move are duplicated.
  5. The primitives are rebuilt (unused vertices dropped, attributes carried over) and the GLB is written back with the
     same nodes, meshes, materials and accessor/bufferView layout.
"""
import json, struct, sys, os, glob, time
import numpy as np
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

TOL = 0.03           # surfaces closer than this over a shared area fight (and are what the check counts)
STEP = 0.02          # a winner ends at least this far in front of what it beats
WIDE = 0.15          # pairs up to this far apart are kept too, so a push never runs into what was in front
CHECK_TOL = 0.018    # after the fix, overlaps closer than this (STEP minus float noise) count as unresolved
MIN_AREA = 1e-4      # m^2: shared areas smaller than this are invisible
MIN_THICK = 0.0015   # m: shared area / perimeter below this is a sliver along a common edge (float noise)

# ---------------------------------------------------------------- material roles (higher = drawn on top)
def role(name):
    n = name.lower()
    if 'lamp' in n or 'glow' in n: return 3
    if 'roof' in n: return 0
    if any(k in n for k in ('bronze', 'steel', 'metal', 'gold', 'frame', 'trim', 'cal_blue', 'mullion')): return 2
    if n.startswith('foliage'): return 2
    if n.startswith('glass'): return 1
    return 0   # stone, concrete, stucco, brick, wood, shingle, roofs, paving, turf, water ...

# ---------------------------------------------------------------- GLB io
COMP = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}
NCOMP = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}

def read_glb(path):
    d = path if isinstance(path, bytes) else open(path, 'rb').read()
    assert d[:4] == b'glTF'
    l = struct.unpack('<I', d[12:16])[0]
    j = json.loads(d[20:20 + l]); off = 20 + l
    bl = struct.unpack('<I', d[off:off + 4])[0]
    return j, d[off + 8:off + 8 + bl]

def get_acc(j, b, i):
    a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]
    n = NCOMP[a['type']]; dt = COMP[a['componentType']]
    o = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    st = bv.get('byteStride'); isz = np.dtype(dt).itemsize * n
    if st and st != isz:
        arr = np.frombuffer(b, np.uint8, a['count'] * st, o).reshape(a['count'], st)[:, :isz].copy().view(dt)
    else:
        arr = np.frombuffer(b, dt, a['count'] * n, o).copy()
    return arr.reshape(a['count'], n) if n > 1 else arr

def write_glb(path, j, chunks):
    """chunks: {accessor index: np array}. Each accessor owns one bufferView (checked on load); rewritten in place."""
    out = bytearray()
    order = sorted(chunks, key=lambda ai: j['accessors'][ai]['bufferView'])
    for ai in order:
        arr = np.ascontiguousarray(chunks[ai]); a = j['accessors'][ai]; bv = j['bufferViews'][a['bufferView']]
        while len(out) % 4: out.append(0)
        bv['byteOffset'] = len(out); bv['byteLength'] = arr.nbytes; bv.pop('byteStride', None)
        a['byteOffset'] = 0; a['count'] = int(arr.shape[0])
        a['componentType'] = {np.dtype(np.float32): 5126, np.dtype(np.uint32): 5125, np.dtype(np.uint16): 5123}[arr.dtype]
        if 'min' in a or 'max' in a or a['type'] == 'SCALAR' or 'POSITION' in a.get('_role', ''):
            mn = arr.min(0) if arr.size else np.zeros(1); mx = arr.max(0) if arr.size else np.zeros(1)
            a['min'] = np.atleast_1d(mn).tolist(); a['max'] = np.atleast_1d(mx).tolist()
            if arr.dtype != np.float32:
                a['min'] = [int(v) for v in a['min']]; a['max'] = [int(v) for v in a['max']]
            else:
                a['min'] = [float(v) for v in a['min']]; a['max'] = [float(v) for v in a['max']]
        a.pop('_role', None)
        out += arr.tobytes()
    while len(out) % 4: out.append(0)
    j['buffers'][0]['byteLength'] = len(out)
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * ((4 - len(js) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(out)
    tmp = path + '.tmp'
    with open(tmp, 'wb') as f:
        f.write(b'glTF' + struct.pack('<II', 2, total))
        f.write(struct.pack('<I', len(js)) + b'JSON' + js)
        f.write(struct.pack('<I', len(out)) + b'BIN\x00' + bytes(out))
    os.replace(tmp, path)

def load_zone(path):
    j, b = read_glb(path)
    used = {}
    for a in j['accessors']:
        used[a['bufferView']] = used.get(a['bufferView'], 0) + 1
    assert max(used.values()) == 1, 'accessors share bufferViews; not supported'
    for n in j['nodes']:
        assert not any(k in n for k in ('translation', 'rotation', 'scale', 'matrix')), 'node transforms not supported'
    prims = []
    for mi, m in enumerate(j['meshes']):
        for pi, p in enumerate(m['primitives']):
            assert p.get('mode', 4) == 4
            attrs = {k: get_acc(j, b, ai) for k, ai in p['attributes'].items()}
            nv = len(attrs['POSITION'])
            idx = get_acc(j, b, p['indices']).astype(np.int64) if 'indices' in p else np.arange(nv)
            mat = j['materials'][p['material']]['name'] if 'material' in p else m.get('name', '?')
            prims.append(dict(mesh=mi, prim=pi, p=p, mat=mat, attrs=attrs, idx=idx.reshape(-1, 3)))
    return j, b, prims

# ---------------------------------------------------------------- geometry
def tri_arrays(prims):
    V = np.concatenate([pr['attrs']['POSITION'].astype(np.float64)[pr['idx']] for pr in prims])  # (T,3,3)
    U = np.concatenate([pr['attrs']['TEXCOORD_0'].astype(np.float64)[pr['idx']] if 'TEXCOORD_0' in pr['attrs']
                        else np.zeros((len(pr['idx']), 3, 2)) for pr in prims])
    tp = np.concatenate([np.full(len(pr['idx']), k) for k, pr in enumerate(prims)])
    return V, U, tp

def bary(T2, p):
    a, b, c = T2[:, 0], T2[:, 1], T2[:, 2]
    v0, v1, v2 = b - a, c - a, p - a
    den = v0[:, 0] * v1[:, 1] - v1[:, 0] * v0[:, 1]
    den = np.where(np.abs(den) < 1e-30, 1e-30, den)
    l1 = (v2[:, 0] * v1[:, 1] - v1[:, 0] * v2[:, 1]) / den
    l2 = (v0[:, 0] * v2[:, 1] - v2[:, 0] * v0[:, 1]) / den
    return np.stack([1 - l1 - l2, l1, l2], 1)

def planes(V):
    cr = np.cross(V[:, 1] - V[:, 0], V[:, 2] - V[:, 0])
    ln = np.linalg.norm(cr, axis=1)
    area = 0.5 * ln
    n = cr / np.maximum(ln, 1e-30)[:, None]
    return n, area

def plane_groups(n, C, ok, chain=None):
    """group ids (-1 for degenerate): same facing direction (within ~0.7 deg, chained) and plane offset chained at TOL"""
    T = len(n); gid = -np.ones(T, np.int64)
    idx = np.nonzero(ok)[0]
    q = np.round(n[idx] / 0.004).astype(np.int64)
    uq, inv = np.unique(q, axis=0, return_inverse=True)
    inv = inv.ravel()
    rep = uq * 0.004; rep /= np.linalg.norm(rep, axis=1)[:, None]
    pairs = cKDTree(rep).query_pairs(0.012, output_type='ndarray')
    ncomp, lab = connected_components(coo_matrix((np.ones(len(pairs)), (pairs[:, 0], pairs[:, 1])), shape=(len(uq),) * 2), directed=False) if len(pairs) else (len(uq), np.arange(len(uq)))
    ncl = lab[inv]                                    # normal cluster per valid triangle
    N = np.zeros((ncomp, 3)); np.add.at(N, ncl, n[idx])
    N /= np.maximum(np.linalg.norm(N, axis=1), 1e-30)[:, None]
    d = np.einsum('ij,ij->i', C[idx], N[ncl])
    o = np.lexsort((d, ncl))
    brk = np.ones(len(o), bool)
    brk[1:] = (ncl[o][1:] != ncl[o][:-1]) | (np.diff(d[o]) > (chain or TOL))
    g = np.cumsum(brk) - 1
    gid[idx[o]] = g
    GN = np.zeros((g[-1] + 1, 3)); GN[g] = N[ncl[o]]
    return gid, GN

def basis(N):
    a = np.where(np.abs(N[:, 1:2]) < 0.9, np.array([[0, 1, 0]]), np.array([[1, 0, 0]]))
    u = np.cross(a, N); u /= np.linalg.norm(u, axis=1)[:, None]
    v = np.cross(N, u)
    return u, v

def candidate_pairs(P2, gid, valid):
    """pairs (i<j irrelevant) of triangles in the same plane group whose 2D boxes overlap"""
    idx = np.nonzero(valid)[0]
    lo = P2[idx].min(1); hi = P2[idx].max(1); g = gid[idx].astype(np.float64)
    SPAN, OFF, e = 1e4, 5e3, 1e-3
    klo = g * SPAN + lo[:, 0] + OFF - e; khi = g * SPAN + hi[:, 0] + OFF + e
    o = np.argsort(klo, kind='stable'); slo = klo[o]
    end = np.searchsorted(slo, khi[o], side='right')
    start = np.arange(len(o)) + 1
    cnt = np.maximum(end - start, 0)
    out_i, out_j = [], []
    # chunk to bound memory
    cs = np.cumsum(cnt); CH = 3_000_000; s0 = 0
    while s0 < len(o):
        s1 = np.searchsorted(cs, (cs[s0 - 1] if s0 else 0) + CH, side='right'); s1 = max(s1, s0 + 1)
        c = cnt[s0:s1]; tot = c.sum()
        if tot:
            I = np.repeat(np.arange(s0, s1), c)
            J = np.arange(tot) - np.repeat(np.cumsum(c) - c, c) + I + 1
            a, bq = o[I], o[J]
            keep = (lo[a, 1] <= hi[bq, 1] + e) & (lo[bq, 1] <= hi[a, 1] + e) & (gid[idx[a]] == gid[idx[bq]])
            out_i.append(idx[a[keep]]); out_j.append(idx[bq[keep]])
        s0 = s1
    if not out_i: return np.zeros(0, np.int64), np.zeros(0, np.int64)
    return np.concatenate(out_i), np.concatenate(out_j)

def clip_tri_tri(A, B):
    """A, B: (K,3,2) CCW triangles. Returns polygons (K,7,2), counts (K,) of A clipped by B."""
    K = len(A); M = 8
    P = np.zeros((K, M, 2)); P[:, :3] = A; cnt = np.full(K, 3)
    rows = np.arange(K)
    for e in range(3):
        a = B[:, e]; b = B[:, (e + 1) % 3]; ed = b - a
        Q = np.zeros_like(P); qc = np.zeros(K, np.int64)
        side = ed[:, None, 0] * (P[:, :, 1] - a[:, None, 1]) - ed[:, None, 1] * (P[:, :, 0] - a[:, None, 0])
        for i in range(M - 1):
            act = i < cnt
            if not act.any(): break
            nx = np.where(i + 1 < cnt, i + 1, 0)
            sc = side[:, i]; sn = side[rows, nx]
            cur = P[:, i]; nxt = P[rows, nx]
            ins_c = sc >= 0; ins_n = sn >= 0
            m1 = act & ins_c
            r = rows[m1]; Q[r, qc[r]] = cur[r]; qc[r] += 1
            m2 = act & (ins_c != ins_n)
            r = rows[m2]
            t = (sc[r] / (sc[r] - sn[r]))[:, None]
            Q[r, qc[r]] = cur[r] + (nxt[r] - cur[r]) * t; qc[r] += 1
        P, cnt = Q, qc
    return P, cnt

def poly_measure(P, cnt):
    K, M, _ = P.shape
    nx = np.arange(M)[None, :] + 1
    nx = np.where(nx < cnt[:, None], nx, 0)
    Pn = np.take_along_axis(P, nx[:, :, None].repeat(2, 2), 1)
    valid = np.arange(M)[None, :] < cnt[:, None]
    cr = (P[:, :, 0] * Pn[:, :, 1] - P[:, :, 1] * Pn[:, :, 0]) * valid
    area = 0.5 * cr.sum(1)
    per = (np.linalg.norm(Pn - P, axis=2) * valid).sum(1)
    return area, per, valid

def heights(P, valid, n_t, d_t, u, v, N):
    """height along N of the plane (n_t, d_t) above each 2D point of P (in basis u, v)"""
    X = P[:, :, 0:1] * u[:, None, :] + P[:, :, 1:2] * v[:, None, :]
    num = d_t[:, None] - np.einsum('kmj,kj->km', X, n_t)
    den = np.einsum('kj,kj->k', n_t, N)[:, None]
    return num / den

def analyse(prims):
    V, U, tp = tri_arrays(prims)
    n, area = planes(V)
    uvcr = np.cross(np.pad(U[:, 1] - U[:, 0], ((0, 0), (0, 1))), np.pad(U[:, 2] - U[:, 0], ((0, 0), (0, 1))))[:, 2]
    uvscale = np.sqrt(np.abs(0.5 * uvcr) / np.maximum(area, 1e-30))     # uv units per metre
    C = V.mean(1)
    ok = area > 1e-7
    gid, GN = plane_groups(n, C, ok, WIDE)
    gidT, _ = plane_groups(n, C, ok, 0.005)          # tight planes, for faces
    gN = np.zeros((len(V), 3)); gN[ok] = GN[gid[ok]]
    u, v = basis(np.where(ok[:, None], gN, np.array([[0., 1., 0.]])))
    P2 = np.stack([np.einsum('tkj,tj->tk', V, u), np.einsum('tkj,tj->tk', V, v)], -1)   # (T,3,2) CCW
    i, j = candidate_pairs(P2, gid, ok)
    # exact overlap of every candidate pair, in chunks
    res = dict(i=[], j=[], area=[], gmin=[], gmax=[], cin=[], uvsame=[], close=[], cross=[])
    d_t = np.einsum('ij,ij->i', n, V[:, 0])
    CH = 150_000
    for s in range(0, len(i), CH):
        a, b = i[s:s + CH], j[s:s + CH]
        P, cnt = clip_tri_tri(P2[a], P2[b])
        ar, per, valid = poly_measure(P, cnt)
        good = (cnt >= 3) & (ar > MIN_AREA) & (ar > MIN_THICK * per)
        a, b, P, valid, ar = a[good], b[good], P[good], valid[good], ar[good]
        N = gN[a]; ua, va = u[a], v[a]
        hb = heights(P, valid, n[b], d_t[b], ua, va, N); ha = heights(P, valid, n[a], d_t[a], ua, va, N)
        gap = hb - ha                                   # >0: b in front of a
        big = 1e9
        gmin = np.where(valid, gap, big).min(1); gmax = np.where(valid, gap, -big).max(1)
        close = (np.maximum(np.abs(gmin), np.abs(gmax)) < TOL)
        cross = (gmin < 0) & (gmax > 0) & ~close        # surfaces crossing at a shallow angle: not fixable by an offset
        keep = (np.minimum(np.abs(gmin), np.abs(gmax)) < WIDE) | cross
        # the brief's own test: centroid of one triangle strictly inside the other, near its plane
        cin = (centroid_inside(P2, C, n, d_t, a, b) | centroid_inside(P2, C, n, d_t, b, a)) & close
        # same texture at the same place? (then two same-material surfaces give identical pixels)
        pc = (P * valid[:, :, None]).sum(1) / valid.sum(1)[:, None]
        sc = np.maximum(uvscale[a], 1e-3)
        uvsame = np.ones(len(a), bool)
        for q in (pc, P[:, 0], P[:, 1], P[:, 2]):          # centroid and three corners of the shared area
            uva = np.einsum('kc,kcj->kj', bary(P2[a], q), U[a]); uvb = np.einsum('kc,kcj->kj', bary(P2[b], q), U[b])
            uvsame &= np.linalg.norm(uva - uvb, axis=1) / sc < 0.01
        for k, val in (('i', a), ('j', b), ('area', ar), ('gmin', gmin), ('gmax', gmax), ('cin', cin), ('uvsame', uvsame), ('close', close), ('cross', cross)):
            res[k].append(val[keep])
    res = {k: (np.concatenate(vv) if vv else np.zeros(0)) for k, vv in res.items()}
    res['i'] = res['i'].astype(np.int64); res['j'] = res['j'].astype(np.int64); res['cin'] = res['cin'].astype(bool); res['uvsame'] = res['uvsame'].astype(bool); res['close'] = res['close'].astype(bool); res['cross'] = res['cross'].astype(bool)
    return dict(V=V, U=U, tp=tp, n=n, area=area, ok=ok, gid=gid, gidT=gidT, gN=gN, pairs=res)

def centroid_inside(P2, C, n, d_t, a, b, eps=1e-3):
    c = P2[a].mean(1); T = P2[b]
    s = []
    for e in range(3):
        p0 = T[:, e]; p1 = T[:, (e + 1) % 3]; ed = p1 - p0
        L = np.linalg.norm(ed, axis=1) + 1e-30
        s.append((ed[:, 0] * (c[:, 1] - p0[:, 1]) - ed[:, 1] * (c[:, 0] - p0[:, 0])) / L)
    inside = (s[0] > eps) & (s[1] > eps) & (s[2] > eps)
    dist = np.abs(np.einsum('ij,ij->i', n[b], C[a]) - d_t[b])
    return inside & (dist < TOL)

# ---------------------------------------------------------------- fix
def fix(prims, A, log):
    from shapely.geometry import Polygon
    from shapely.ops import unary_union
    V, tp, area, ok, gid, gN = A['V'], A['tp'], A['area'], A['ok'], A['gid'], A['gN']
    T = len(V); pr = A['pairs']
    mats = np.array([prims[k]['mat'] for k in tp])
    matid = np.unique(mats, return_inverse=True)[1]
    alive = ok.copy()                 # degenerate triangles are dropped too (invisible)
    ndeg = int((~ok).sum())
    # --- 1. same-material redundancy
    same = (matid[pr['i']] == matid[pr['j']]) & pr['close']
    si, sj, sa = pr['i'][same], pr['j'][same], pr['area'][same]
    I = np.concatenate([si, sj]); J = np.concatenate([sj, si]); AR = np.concatenate([sa, sa])
    o = np.argsort(I, kind='stable'); I, J, AR = I[o], J[o], AR[o]
    starts = np.searchsorted(I, np.arange(T)); ends = np.searchsorted(I, np.arange(T), side='right')
    cov = np.zeros(T); np.add.at(cov, I, AR)
    cand = np.nonzero(cov >= 0.995 * area)[0]
    cand = cand[np.lexsort((cand, area[cand]))]          # smallest first
    u, v = basis(np.where(ok[:, None], gN, np.array([[0., 1., 0.]])))
    def poly2(t, uu, vv):
        return Polygon([(float(p @ uu), float(p @ vv)) for p in V[t]])
    ndel = 0
    for t in cand:
        if not alive[t]: continue
        nb = J[starts[t]:ends[t]]; nb = nb[alive[nb]]
        if not len(nb): continue
        if (AR[starts[t]:ends[t]][alive[J[starts[t]:ends[t]]]]).sum() < 0.995 * area[t]: continue
        uu, vv = u[t], v[t]
        pt = poly2(t, uu, vv)
        rest = pt.difference(unary_union([poly2(k, uu, vv).buffer(1e-3) for k in nb])).area
        if rest <= 2e-5:                                  # nothing left uncovered (a few mm^2 of float noise at most)
            alive[t] = False; ndel += 1
    # --- 2. faces: edge-connected live triangles of one material in one plane group
    key = np.round(V / 0.001).astype(np.int64)
    flat = key.reshape(-1, 3)
    _, vid = np.unique(flat, axis=0, return_inverse=True); vid = vid.reshape(T, 3)
    live = np.nonzero(alive)[0]
    e = np.concatenate([np.stack([vid[live, k], vid[live, (k + 1) % 3]], 1) for k in range(3)])
    e.sort(1); et = np.tile(live, 3)
    ek = np.stack([e[:, 0], e[:, 1], A['gidT'][et], matid[et]], 1)
    o = np.lexsort(ek.T[::-1]); ek, et = ek[o], et[o]
    same_e = np.all(ek[1:] == ek[:-1], axis=1)
    ra, rb = et[:-1][same_e], et[1:][same_e]
    nf, face = connected_components(coo_matrix((np.ones(len(ra)), (ra, rb)), shape=(T, T)), directed=False)
    farea = np.bincount(face, weights=np.where(alive, area, 0), minlength=nf)
    fN = np.zeros((nf, 3)); np.add.at(fN, face[live], (A['n'] * area[:, None])[live])
    fN /= np.maximum(np.linalg.norm(fN, axis=1), 1e-30)[:, None]
    frole = np.zeros(nf, np.int64); fmat = np.zeros(nf, np.int64)
    frole[face[live]] = [role(m) for m in mats[live]]; fmat[face[live]] = matid[live]
    rank = np.empty(nf, np.int64)
    rank[np.lexsort((np.arange(nf), fmat, -farea, frole))] = np.arange(nf)
    # --- 3. constraints between overlapping faces
    twin = (matid[pr['i']] == matid[pr['j']]) & pr['uvsame']     # same material, same texel: identical pixels, no flicker
    m = alive[pr['i']] & alive[pr['j']] & ~twin & ~pr['cross']
    fi, fj = face[pr['i'][m]], face[pr['j'][m]]
    gmin, gmax, close = pr['gmin'][m], pr['gmax'][m], pr['close'][m]      # gap = height(j) - height(i)
    selfov = fi == fj
    nself = int(selfov.sum())
    fi, fj, gmin, gmax, close = fi[~selfov], fj[~selfov], gmin[~selfov], gmax[~selfov], close[~selfov]
    # close pairs: the higher-ranked face must lead by STEP everywhere on the shared area
    # other pairs (one side everywhere, not all within TOL): whichever is in front stays at least STEP in front
    sep = ~close
    jw = np.where(sep, gmin > 0, rank[fj] > rank[fi])
    W = np.where(jw, fj, fi); L = np.where(jw, fi, fj)
    g = np.where(jw, gmin, -gmax)                   # worst-case lead of the winner over the loser
    need = STEP - g
    # one edge per (loser, winner): the largest need; 'geo' when some pair of the two faces is separated (geometry order)
    ek = L.astype(np.int64) * nf + W
    o = np.lexsort((-need, ek)); ek, need, sep = ek[o], need[o], sep[o]
    first = np.ones(len(ek), bool); first[1:] = ek[1:] != ek[:-1]
    geo = np.maximum.reduceat(sep.astype(np.int64), np.nonzero(first)[0]).astype(bool) if len(ek) else sep
    ek, need = ek[first], need[first]
    L, W = ek // nf, ek % nf
    # longest path, bottom layer first (Kahn); on a cycle the lowest-ranked waiting face goes first
    import heapq
    o = np.argsort(L, kind='stable'); L, W, need, geo = L[o], W[o], need[o], geo[o]
    out_s = np.searchsorted(L, np.arange(nf)); out_e = np.searchsorted(L, np.arange(nf), side='right')
    indeg = np.bincount(W, minlength=nf)
    indeg_geo = np.bincount(W[geo], minlength=nf)
    push = np.zeros(nf); done = np.zeros(nf, bool)
    nodes = np.unique(np.concatenate([L, W]))
    ready = [(int(rank[f]), int(f)) for f in nodes if indeg[f] == 0]; heapq.heapify(ready)
    waiting = [(int(rank[f]), int(f)) for f in nodes if indeg[f] > 0]
    ncycle = 0; Wp = W.tolist(); Np = need.tolist(); pushl = [0.0] * nf
    while True:
        if ready: _, f = heapq.heappop(ready)
        else:
            # a cycle (tilted or stepped surfaces): release a face that waits only on priority edges, so that what is in
            # front now stays in front; the priority overlaps given up here are counted as unresolved
            waiting = [x for x in waiting if not done[x[1]]]
            if not waiting: break
            soft = [x for x in waiting if indeg_geo[x[1]] == 0]
            f = min(soft or waiting)[1]; ncycle += 1
        if done[f]: continue
        done[f] = True
        pf = pushl[f]
        for k in range(out_s[f], out_e[f]):
            w = Wp[k]
            if done[w]: continue
            v = pf + Np[k]
            if v > pushl[w]: pushl[w] = v
            indeg[w] -= 1
            if geo[k]: indeg_geo[w] -= 1
            if indeg[w] == 0: heapq.heappush(ready, (int(rank[w]), w))
    push = np.maximum(np.array(pushl), 0.0)
    nself += ncycle
    npushf = int((push > 0).sum())
    off = np.zeros((T, 3)); off[live] = (push[face] [:, None] * fN[face])[live]
    log(f'    deleted {ndel} redundant same-material triangles, {ndeg} degenerate; pushed {npushf} faces '
        f'({int((np.linalg.norm(off, axis=1) > 0).sum())} triangles, max {push.max() * 100:.1f} cm); '
        f'{nself} overlaps inside one face or in a cycle (unfixable by offset)')
    return alive, off

def rebuild(j, prims, tp, alive, off):
    chunks = {}
    T0 = 0
    for k, pr in enumerate(prims):
        nt = len(pr['idx']); al = alive[T0:T0 + nt]; of = off[T0:T0 + nt]; T0 += nt
        idx = pr['idx'][al]; of = of[al]
        # one vertex per (old vertex, offset); offsets are quantised to 0.01 mm for keying
        uo, oinv = np.unique(np.round(of / 1e-5).astype(np.int64), axis=0, return_inverse=True)
        oinv = oinv.ravel()
        corner_v = idx.ravel(); corner_o = np.repeat(oinv, 3)
        ck = corner_v.astype(np.int64) * (len(uo) + 1) + corner_o
        uk, cinv = np.unique(ck, return_inverse=True)
        src_v = uk // (len(uo) + 1); src_o = uk % (len(uo) + 1)
        newidx = cinv.reshape(-1, 3)
        p = pr['p']
        for name, ai in p['attributes'].items():
            arr = pr['attrs'][name][src_v].copy()
            if name == 'POSITION':
                ofs = uo[src_o].astype(np.float64) * 1e-5
                arr = (arr.astype(np.float64) + ofs).astype(np.float32)
                j['accessors'][ai]['_role'] = 'POSITION'
            chunks[ai] = arr
        nv = len(src_v)
        ia = j['accessors'][p['indices']]
        dt = np.uint16 if (ia['componentType'] == 5123 and nv < 65536) else np.uint32
        chunks[p['indices']] = newidx.ravel().astype(dt)
    return chunks

# ---------------------------------------------------------------- report
def summary(A):
    pr = A['pairs']; tp = A['tp']; cl = pr['close']
    tris = np.unique(np.concatenate([pr['i'][cl], pr['j'][cl]]))
    cin = pr['cin']
    tris_c = np.unique(np.concatenate([pr['i'][cin], pr['j'][cin]]))
    return int(cl.sum()), len(tris), int(cin.sum()), len(tris_c)

def unresolved(A, prims):
    """overlapping pairs still closer than CHECK_TOL, except same-material pairs showing the same texel (identical pixels)"""
    pr = A['pairs']
    mats = np.array([prims[k]['mat'] for k in A['tp']])
    twin = (mats[pr['i']] == mats[pr['j']]) & pr['uvsame']
    worst = np.minimum(np.abs(pr['gmin']), np.abs(pr['gmax']))
    crossing = (pr['gmin'] < 0) & (pr['gmax'] > 0)
    bad = ((worst < CHECK_TOL) | crossing) & ~twin & ~pr['cross']
    return bad, twin

def stats(A, prims):
    pr = A['pairs']
    mats = np.array([prims[k]['mat'] for k in A['tp']])
    twin = (mats[pr['i']] == mats[pr['j']]) & pr['uvsame']
    vis = pr['close'] & ~twin
    worst = np.minimum(np.abs(pr['gmin']), np.abs(pr['gmax']))
    fight = vis & (worst < CHECK_TOL)
    tv = len(np.unique(np.concatenate([pr['i'][fight], pr['j'][fight]])))
    cin = pr['cin']; tc = len(np.unique(np.concatenate([pr['i'][cin], pr['j'][cin]])))
    cinf = cin & fight; tcf = len(np.unique(np.concatenate([pr['i'][cinf], pr['j'][cinf]])))
    return dict(tris=len(A['V']), fight=int(fight.sum()), fight_tris=tv, cin=int(cin.sum()), cin_tris=tc,
                cin_fight_tris=tcf, twins=int((twin & pr['close']).sum()))

def stats_main(files):
    import subprocess
    here = os.path.dirname(os.path.abspath(__file__))
    root = subprocess.run(['git', 'rev-parse', '--show-toplevel'], cwd=here, capture_output=True, text=True).stdout.strip()
    print('zone | tris before/after | fighting pairs (tris) before -> after | centroid-test tris before -> after '
          '(of which fighting) | same-texel twin pairs after | size MB before -> after')
    for f in files:
        rel = os.path.relpath(os.path.abspath(f), root).replace(os.sep, '/')
        orig = subprocess.run(['git', 'show', 'HEAD:' + rel], cwd=root, capture_output=True).stdout
        j0, b0, p0 = load_zone(orig); s0 = stats(analyse(p0), p0); del j0, b0, p0
        j1, b1, p1 = load_zone(f); s1 = stats(analyse(p1), p1)
        print(f"{os.path.basename(f)[:-4]} | {s0['tris']}/{s1['tris']} | {s0['fight']} ({s0['fight_tris']}) -> "
              f"{s1['fight']} ({s1['fight_tris']}) | {s0['cin_tris']} ({s0['cin_fight_tris']}) -> {s1['cin_tris']} "
              f"({s1['cin_fight_tris']}) | {s1['twins']} | {len(orig) / 1e6:.2f} -> {os.path.getsize(f) / 1e6:.2f}", flush=True)

def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    check = '--check' in sys.argv
    here = os.path.dirname(os.path.abspath(__file__))
    files = args or sorted(glob.glob(os.path.join(here, '..', 'zones', 'zone_*.glb')))
    if '--stats' in sys.argv:
        return stats_main(files)
    tot = np.zeros(6, np.int64)
    for f in files:
        t0 = time.time()
        sz0 = os.path.getsize(f)
        j, b, prims = load_zone(f)
        A = analyse(prims)
        np_, nt, nc, ntc = summary(A)
        name = os.path.basename(f)
        mats = [prims[k]['mat'] for k in A['tp']]
        print(f'{name}: {len(A["V"])} tris, {np_} overlapping coplanar pairs ({nt} tris); centroid test: {nc} pairs ({ntc} tris)', flush=True)
        if check:
            bad, twin = unresolved(A, prims)
            print(f'    same material + same texel (no visible flicker): {int(twin.sum())} pairs; '
                  f'crossing at a shallow angle (not coplanar): {int(A["pairs"]["cross"].sum())} pairs')
            if bad.any():
                from collections import Counter
                pr = A['pairs']
                c = Counter(tuple(sorted((mats[a], mats[bq]))) for a, bq in zip(pr['i'][bad], pr['j'][bad]))
                print(f'    closer than {CHECK_TOL * 100:.1f} cm: {int(bad.sum())} pairs; by material: {c.most_common(8)}')
            else:
                print(f'    closer than {CHECK_TOL * 100:.1f} cm: 0 pairs')
            continue
        alive, off = fix(prims, A, lambda s: print(s, flush=True))
        chunks = rebuild(j, prims, A['tp'], alive, off)
        write_glb(f, j, chunks)
        j2, b2, prims2 = load_zone(f)
        A2 = analyse(prims2)
        bad, twin = unresolved(A2, prims2)
        np2, nt2, nc2, ntc2 = summary(A2)
        cin2 = int((A2['pairs']['cin'] & bad).sum())
        sz1 = os.path.getsize(f)
        print(f'    after: {len(A2["V"])} tris; {int(bad.sum())} pairs closer than {CHECK_TOL * 100:.1f} cm; '
              f'(centroid test {cin2}); {int(twin.sum())} same-material same-texel pairs left; size {sz0 / 1e6:.2f} -> {sz1 / 1e6:.2f} MB ({(sz1 / sz0 - 1) * 100:+.1f} %); '
              f'{time.time() - t0:.0f} s', flush=True)

if __name__ == '__main__':
    main()
