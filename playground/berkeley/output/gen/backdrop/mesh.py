import numpy as np, pickle, json, sys, struct
import common as C
import quad
ss = pickle.load(open('splitsets.pkl', 'rb'))
LMAX = quad.LMAX; ROOT = quad.ROOT
U = ROOT/2**(LMAX+1)    # half min cell = vertex lattice unit (10.74 m)
leaves = []
for l in range(LMAX):
    for (i, j) in ss[l]:
        for a in (0, 1):
            for b in (0, 1):
                c = (2*i+a, 2*j+b)
                if c not in ss[l+1]: leaves.append((l+1, c[0], c[1]))
print('leaves', len(leaves))
splitset = [set(ss[l]) for l in range(LMAX+1)]
verts = {}; vlist = []
def vid(ux, uz):
    k = (ux, uz)
    v = verts.get(k)
    if v is None:
        v = len(vlist); verts[k] = v; vlist.append(k)
    return v
tris = []
L = np.array(leaves)
# drop hidden leaves
s = ROOT/2**L[:, 0]; x0 = -C.R + L[:, 1]*s; z0 = -C.R + L[:, 2]*s
t = np.linspace(0, 1, 5)
gx = x0[:, None, None] + s[:, None, None]*t[None, None, :]*np.ones((1, 5, 1)); gz = z0[:, None, None] + s[:, None, None]*t[None, :, None]*np.ones((1, 1, 5))
sd = C.ex_sdist(gx.ravel(), gz.ravel()).reshape(len(L), -1)
hidden = (sd < -9).all(1)
print('hidden', hidden.sum())
for (l, i, j), hid in zip(leaves, hidden):
    if hid: continue
    step = 2**(LMAX+1-l)      # cell size in lattice units
    ux, uz = i*step, j*step
    n = 2**l
    def nb_split(di, dj):
        a, b = i+di, j+dj
        return 0 <= a < n and 0 <= b < n and (a, b) in splitset[l]
    # boundary points in order around the cell: (ux,uz) -> east -> south(+z) -> west -> north
    pts = [(ux, uz)]
    if nb_split(0, -1): pts.append((ux+step//2, uz))
    pts.append((ux+step, uz))
    if nb_split(1, 0): pts.append((ux+step, uz+step//2))
    pts.append((ux+step, uz+step))
    if nb_split(0, 1): pts.append((ux+step//2, uz+step))
    pts.append((ux, uz+step))
    if nb_split(-1, 0): pts.append((ux, uz+step//2))
    ids = [vid(*p) for p in pts]
    if len(pts) == 4:
        tris.append(('q', ids))
    else:
        c = vid(ux+step//2, uz+step//2)
        for k in range(len(ids)):
            tris.append(('t', (c, ids[k], ids[(k+1) % len(ids)])))
V = np.array(vlist, dtype=np.int64)
X = -C.R + V[:, 0]*U; Z = -C.R + V[:, 1]*U
H, _, land = C.height(X, Z)
print('verts', len(V))
idx = []
for kind, ids in tris:
    if kind == 't':
        idx.append(ids)
    else:
        a, b, c, d = ids      # a=(0,0) b=(1,0) c=(1,1) d=(0,1)
        if abs(H[a]-H[c]) <= abs(H[b]-H[d]): idx += [(a, b, c), (a, c, d)]
        else: idx += [(a, b, d), (b, c, d)]
idx = np.array(idx, dtype=np.int64)
# orient to face +y: normal.y > 0
p0 = np.stack([X[idx[:, 0]], H[idx[:, 0]], Z[idx[:, 0]]], 1); p1 = np.stack([X[idx[:, 1]], H[idx[:, 1]], Z[idx[:, 1]]], 1); p2 = np.stack([X[idx[:, 2]], H[idx[:, 2]], Z[idx[:, 2]]], 1)
ny = np.cross(p1-p0, p2-p0)[:, 1]
flip = ny < 0
idx[flip] = idx[flip][:, [0, 2, 1]]
print('tris', len(idx), 'flipped', flip.sum())
# drop unused verts
used = np.unique(idx); remap = -np.ones(len(V), np.int64); remap[used] = np.arange(len(used))
idx = remap[idx]; V = V[used]; X = X[used]; Z = Z[used]; H = H[used]
assert V[:, 0].max() < 65536 and V[:, 1].max() < 65536
yq = np.round((H+60)*25).astype(np.int64); assert yq.min() >= 0 and yq.max() < 65536, (yq.min(), yq.max())
vb = np.zeros((len(V), 3), np.uint16); vb[:, 0] = V[:, 0]; vb[:, 1] = yq; vb[:, 2] = V[:, 1]
import os
os.makedirs('out', exist_ok=True)
ib = idx.astype(np.uint16 if len(V) < 65536 else np.uint32)
open('out/terrain.bin', 'wb').write(vb.tobytes() + ib.tobytes())
meta = dict(verts=int(len(V)), tris=int(len(idx)), unit=U, x0=-C.R, z0=-C.R, yscale=1/25.0, yoff=-60.0, idx32=bool(len(V) >= 65536), root=ROOT)
json.dump(meta, open('out/terrain.json', 'w'))
print(meta, 'bytes', os.path.getsize('out/terrain.bin'))
