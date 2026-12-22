"""Swiss street furniture kit (STREET_CONTRACT v1, STYLE.md): road edge (delineators, guardrails, snow poles, guard
stones, bollards, kerbs), bus stops and shelters, lamps, signals and SSV signs, hiking signposts, fountains, fences,
gates, cattle grid, flagpole, benches, bins. Every part at LOD0/1/2, AO baked into COLOR_0 (kitlib STYLE constants),
UVs in metres (box projection) except sign faces, which map into tex/signs_atlas.png (drawn here, official colours).

Run (one Blender process at a time, about 30 s):
  blender.exe --background --factory-startup --python build_street_kit.py -- [out_dir]
out_dir default: playground/switzerland/data/kit/street.

Frames (Blender -> glTF (X, Y, Z) = (x, z, -y)):
  point: x = f (the face looks along +f, toward the traffic it addresses), y = s (+ left looking along +f), z = h.
         The carriageway is on the -s side. Same as streetfurniture.js (+x = face direction, y up).
  run:   x = a along the run, y = s (+ left), z = h. The traffic side is +s.
"""
import json
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kitlib as K  # noqa: E402
import method_pass as MP  # noqa: E402
from street_signs import SIGNS, DYN  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(argv[0]) if argv else os.path.normpath(os.path.join(HERE, '..', '..', 'data', 'kit', 'street'))

# ===================================================================== palette (new slots; merged into palette.json)
NEW_SLOTS = {
    'street.white': 0xe8e8e2, 'street.black': 0x1e1e1f, 'street.reflector': 0xf4f4ee, 'street.orange': 0xdc6a1e,
    'street.yellow': 0xf2c21b, 'street.anthracite': 0x3b3e41, 'street.green': 0x2f5a3c, 'street.red': 0xb8141c,
    'street.brass': 0xb08d3c, 'glass.clear': 0xb9c7cc, 'lamp.glow': 0xfff1cc, 'signal.red': 0xd01810,
    'signal.amber': 0xf0a000, 'signal.green': 0x10c060, 'water': 0x3a525a, 'mirror': 0xc6ced2,
    'street.steel': 0xb4b8ba, 'street.grey': 0x8a8e90, 'street.lightgrey': 0xc2c5c4, 'street.blue': 0x1f50b4,
    'street.postyellow': 0xfbc900, 'street.robigreen': 0x4fae45, 'street.busred': 0xc0282d,
}
OLD_SLOTS = {'roads.46': 0x9aa0a3, 'roads.44': 0xa29e95, 'stone.plinth': 0x999487, 'wood.mid': 0x684c34,
             'wood.grey': 0x7a726a, 'roof.eternit': 0x606062, 'iron': 0x1f1f21}
PALETTE = {**OLD_SLOTS, **NEW_SLOTS}
# glTF material -> (palette slot, metallic, roughness, detail texture, tile m)
MATDEF = {
    'galv':   ('roads.46', 0.6, 0.45, 'galv', 1.0),
    'paint':  ('street.anthracite', 0.3, 0.55, 'paint', 1.0),
    'white':  ('street.white', 0.0, 0.5, 'paint', 1.0),
    'black':  ('street.black', 0.0, 0.5, 'paint', 1.0),
    'refl':   ('street.reflector', 0.0, 0.3, None, 1.0),
    'orange': ('street.orange', 0.0, 0.5, 'paint', 1.0),
    'yellow': ('street.yellow', 0.0, 0.5, 'paint', 1.0),
    'green':  ('street.green', 0.1, 0.55, 'paint', 1.0),
    'red':    ('street.red', 0.0, 0.5, 'paint', 1.0),
    'brass':  ('street.brass', 0.7, 0.4, 'paint', 1.0),
    'iron':   ('iron', 0.4, 0.55, 'paint', 1.0),
    'wood':   ('wood.mid', 0.0, 0.85, 'wood', 1.0),
    'stone':  ('stone.plinth', 0.0, 0.9, 'stone', 2.0),
    'conc':   ('roads.44', 0.0, 0.92, 'conc', 2.0),
    'roof':   ('roof.eternit', 0.0, 0.85, 'paint', 1.0),
    'glass':  ('glass.clear', 0.0, 0.05, None, 1.0),
    'lamp':   ('lamp.glow', 0.0, 0.3, None, 1.0),
    'lens_r': ('signal.red', 0.0, 0.2, None, 1.0),
    'lens_y': ('signal.amber', 0.0, 0.2, None, 1.0),
    'lens_g': ('signal.green', 0.0, 0.2, None, 1.0),
    'water':  ('water', 0.0, 0.1, None, 1.0),
    'mirror': ('mirror', 0.9, 0.08, None, 1.0),
    'face':   ('atlas', 0.0, 0.45, None, 1.0),
    'steel':  ('street.steel', 0.85, 0.32, 'paint', 1.0),
    'grey':   ('street.grey', 0.15, 0.5, 'paint', 1.0),
    'lgrey':  ('street.lightgrey', 0.2, 0.5, 'paint', 1.0),
    'blue':   ('street.blue', 0.05, 0.35, 'paint', 1.0),
    'pyellow': ('street.postyellow', 0.0, 0.4, 'paint', 1.0),
    'rgreen': ('street.robigreen', 0.0, 0.5, 'paint', 1.0),
    'bred':   ('street.busred', 0.1, 0.5, 'paint', 1.0),
}


def lin(hexc):
    return tuple(((hexc >> s & 255) / 255.0) ** 2.2 for s in (16, 8, 0))


K.set_materials({n: ((*(lin(PALETTE[d[0]]) if d[0] in PALETTE else (0.8, 0.8, 0.8)), 1.0), d[1], d[2]) for n, d in MATDEF.items()})


# ===================================================================== accumulator with optional explicit (atlas) UVs
class SAcc(K.Acc):
    def __init__(self):
        super().__init__(); self.uv = []

    def face(self, idx, mat, smooth=False, uv=None):
        super().face(idx, mat, smooth); self.uv.append(uv)

    def extend(self, other):
        super().extend(other); self.uv += list(getattr(other, 'uv', [None] * len(other.f)))


def _newell(pts):
    nx = ny = nz = 0.0
    for i in range(len(pts)):
        x0, y0, z0 = pts[i]; x1, y1, z1 = pts[(i + 1) % len(pts)]
        nx += (y0 - y1) * (z0 + z1); ny += (z0 - z1) * (x0 + x1); nz += (x0 - x1) * (y0 + y1)
    return nx, ny, nz


def poly(acc, pts, mat, nrm=None, uv=None, smooth=False):
    """polygon (f, s, h); wound so its normal points along nrm (if given); uv: explicit per-corner UVs"""
    pts = [tuple(float(c) for c in p) for p in pts]
    if nrm is not None:
        n = _newell(pts)
        if n[0] * nrm[0] + n[1] * nrm[1] + n[2] * nrm[2] < 0:
            pts = pts[::-1]; uv = uv[::-1] if uv else uv
    acc.face([acc.vert(p) for p in pts], mat, smooth, uv)


def bx(acc, x0, x1, y0, y1, z0, z1, mat, skip=''):
    """axis box; skip: subset of '-x +x -y +y -z +z' faces to omit"""
    sk = set(skip.split())
    F = {'-x': ([(x0, y0, z0), (x0, y1, z0), (x0, y1, z1), (x0, y0, z1)], (-1, 0, 0)),
         '+x': ([(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)], (1, 0, 0)),
         '-y': ([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], (0, -1, 0)),
         '+y': ([(x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)], (0, 1, 0)),
         '-z': ([(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)], (0, 0, -1)),
         '+z': ([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], (0, 0, 1))}
    for k, (pts, n) in F.items():
        if k not in sk:
            poly(acc, pts, mat, n)


def cbox(acc, x0, x1, y0, y1, z0, z1, mat, c=K.BEVEL_SMALL, lod=0):
    """chamfered box at LOD0, plain box (no bottom) otherwise"""
    if lod == 0 and c > 0:
        K.box(acc, (x0, y0, z0), (x1, y1, z1), mat, c)
    else:
        bx(acc, x0, x1, y0, y1, z0, z1, mat, skip='-z')


def cyl(acc, x, y, r0, r1, h0, h1, n, mat, top=True, bottom=False, smooth=True, rings=None, mats=None, phase=None):
    """vertical (tapered) cylinder; rings: extra heights; mats: material per segment"""
    hs = [h0] + list(rings or []) + [h1]
    ph = math.pi / n if phase is None else phase
    R = lambda h: r0 + (r1 - r0) * (h - h0) / max(h1 - h0, 1e-9)
    ids = [[acc.vert((x + R(h) * math.cos(ph + 2 * math.pi * k / n), y + R(h) * math.sin(ph + 2 * math.pi * k / n), h)) for k in range(n)] for h in hs]
    for j in range(len(hs) - 1):
        m = mats[j] if mats else mat
        for k in range(n):
            k2 = (k + 1) % n
            acc.face([ids[j][k], ids[j][k2], ids[j + 1][k2], ids[j + 1][k]], m, smooth)
    if top:
        acc.face(ids[-1], mats[-1] if mats else mat)
    if bottom:
        acc.face(ids[0][::-1], mats[0] if mats else mat)


def lathe(acc, prof, n, mat, axis='h', centre=(0, 0, 0), mats=None, smooth=True, close_top=False, close_bot=False):
    """surface of revolution; prof [(r, t)] from one end to the other; axis 'h' (vertical) or 'f' (horizontal, +f)"""
    cx, cy, cz = centre
    ids = []
    for r, t in prof:
        ring = []
        for k in range(n):
            a = 2 * math.pi * k / n
            if axis == 'h':
                ring.append(acc.vert((cx + r * math.cos(a), cy + r * math.sin(a), cz + t)))
            else:
                ring.append(acc.vert((cx + t, cy + r * math.cos(a), cz + r * math.sin(a))))
        ids.append(ring)
    for j in range(len(prof) - 1):
        m = mats[j] if mats else mat
        for k in range(n):
            k2 = (k + 1) % n
            q = [ids[j][k], ids[j][k2], ids[j + 1][k2], ids[j + 1][k]]
            # orient outward: away from the axis (or along the profile normal when the ring radius is 0)
            pts = [acc.v[i] for i in q]; nn = _newell(pts)
            c = [sum(p[i] for p in pts) / 4 for i in range(3)]
            if axis == 'h':
                out = (c[0] - cx, c[1] - cy, 0.0)
            else:
                out = (0.0, c[1] - cy, c[2] - cz)
            (r0, t0), (r1, t1) = prof[j], prof[j + 1]
            # radial component sign from the profile normal (dt, -dr) for a profile running in +t
            rad = (t1 - t0); ax_c = -(r1 - r0)
            if abs(rad) < 1e-9 and abs(ax_c) < 1e-9:
                continue
            if rad < -1e-9 or (abs(rad) < 1e-9 and ax_c < 0):
                rad, ax_c = -rad, -ax_c
            exp = [out[i] * rad for i in range(3)]
            if axis == 'h':
                exp[2] += ax_c
            else:
                exp[0] += ax_c
            if nn[0] * exp[0] + nn[1] * exp[1] + nn[2] * exp[2] < 0:
                q = q[::-1]
            acc.face(q, m, smooth)
    if close_bot:
        poly(acc, [acc.v[i] for i in ids[0]], mats[0] if mats else mat, (0, 0, -1) if axis == 'h' else (-1, 0, 0))
    if close_top:
        poly(acc, [acc.v[i] for i in ids[-1]], mats[-1] if mats else mat, (0, 0, 1) if axis == 'h' else (1, 0, 0))


def _hull(acc, pts, mat):
    """kitlib.hull with de-duplicated delete lists (bmesh can list a vertex as both interior and unused)"""
    import bmesh
    bm = bmesh.new()
    for p in pts:
        bm.verts.new(p)
    r = bmesh.ops.convex_hull(bm, input=bm.verts[:], use_existing_faces=False)
    dead = list({id(g): g for g in r['geom_interior'] + r['geom_unused']}.values())
    if dead:
        bmesh.ops.delete(bm, geom=dead, context='VERTS')
    bmesh.ops.dissolve_limit(bm, angle_limit=0.001, verts=bm.verts[:], edges=bm.edges[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.verts.index_update()
    o = len(acc.v)
    for v in bm.verts:
        acc.v.append(tuple(v.co))
    for f in bm.faces:
        acc.face([o + v.index for v in f.verts], mat)
    bm.free()


K.hull = _hull   # this process only (box / obox use it too)


def tube(acc, path, r, n, mat, caps=False):
    K.tube(acc, path, r, n, mat, caps=caps)


def sweep(acc, prof, path_fn, rings, mat, nfn):
    """open profile prof [(u, v)] swept; path_fn(u, v, t) -> (x, y, z); nfn(u, v, t, du, dv) -> expected normal"""
    ids = [[acc.vert(path_fn(u, v, t)) for (u, v) in prof] for t in rings]
    for k in range(len(rings) - 1):
        for i in range(len(prof) - 1):
            q = [ids[k][i], ids[k][i + 1], ids[k + 1][i + 1], ids[k + 1][i]]
            pts = [acc.v[j] for j in q]; nn = _newell(pts)
            (u0, v0), (u1, v1) = prof[i], prof[i + 1]
            e = nfn((u0 + u1) / 2, (v0 + v1) / 2, (rings[k] + rings[k + 1]) / 2, u1 - u0, v1 - v0)
            if nn[0] * e[0] + nn[1] * e[1] + nn[2] * e[2] < 0:
                q = q[::-1]
            acc.face(q, mat[i] if isinstance(mat, list) else mat)


def ngon(n, r, cx=0.0, cy=0.0, phase=None):
    ph = math.pi / n if phase is None else phase
    return [(cx + r * math.cos(ph + 2 * math.pi * k / n), cy + r * math.sin(ph + 2 * math.pi * k / n)) for k in range(n)]


# ===================================================================== sign atlas (street_atlas.py, system Python; v up, row 0 = bottom)
ATLAS_N = 2048
CELLS = {}          # name -> (x0, y0, w, h) px
FACE = {}           # name -> (W, H) metres of the cell
LAYOUT = {}         # signface layout rules (SIGN_LAYOUT.md), copied into kit.json


def load_atlas(outdir):
    """run street_atlas.py with the system Python (numpy + fontTools) -> tex/signs_atlas.png + tex/atlas.json"""
    import subprocess
    gen = os.path.join(HERE, 'street_atlas.py')
    py = os.environ.get('SIGN_PYTHON', 'python')
    if os.environ.get('SIGN_SKIP_ATLAS') != '1':
        r = subprocess.run([py, '-I', gen, outdir], capture_output=True, text=True)
        print(r.stdout[-2000:], r.stderr[-4000:], flush=True)
        if r.returncode:
            raise SystemExit('street_atlas.py failed')
    J = json.load(open(os.path.join(outdir, 'tex', 'atlas.json'), encoding='utf-8'))
    global ATLAS_N
    ATLAS_N = J['size']; CELLS.clear(); FACE.clear(); LAYOUT.clear()
    CELLS.update({k: tuple(v) for k, v in J['cells'].items()}); FACE.update({k: tuple(v) for k, v in J['face'].items()})
    LAYOUT.update(J.get('layout', {}))
    return J


def face_uv(name, x, y, flip=False):
    """plate-local (x = s seen from the front, y = h; centre origin) in metres -> atlas UV (v up)"""
    W, H = FACE[name]; x0, y0, w, h = CELLS[name]
    u = (x + W / 2) / W
    if flip:
        u = 1 - u
    v = (y + H / 2) / H
    return ((x0 + u * w) / ATLAS_N, (y0 + v * h) / ATLAS_N)


# ===================================================================== grey detail textures (STYLE.md: palette x tex / texMean)
def make_textures(outdir, N=256):
    os.makedirs(outdir, exist_ok=True)
    rng = np.random.default_rng(13)
    yy, xx = np.mgrid[0:N, 0:N]
    means = {}

    def save(name, g):
        img = np.clip(np.repeat(g[..., None], 3, -1), 0, 1)
        means[name] = round(K.tex_mean(img), 4)
        K._save(os.path.join(outdir, name + '.png'), img)

    gp = rng.uniform(0, N, (70, 2)); best = np.full((N, N), 1e9); gc = np.zeros((N, N), int)
    for i, (px_, py_) in enumerate(gp):
        dx = np.minimum(np.abs(xx - px_), N - np.abs(xx - px_)); dy = np.minimum(np.abs(yy - py_), N - np.abs(yy - py_))
        d = dx * dx + dy * dy; m = d < best; best[m] = d[m]; gc[m] = i
    save('galv_detail', 0.70 + rng.uniform(-0.035, 0.035, 70)[gc] + 0.04 * K._noise(N, 1.4, rng))
    pa = 0.86 + 0.012 * K._noise(N, 0.6, rng, ax=1.0, ay=12.0) + 0.01 * K._noise(N, 1.3, rng)
    pa -= 0.06 * np.clip(K._noise(N, 1.0, rng) - 2.3, 0, 1)
    save('paint_detail', pa)
    grain = K._noise(N, 1.1, rng, ax=1.0, ay=14.0); fib = K._noise(N, 0.45, rng, ax=1.0, ay=22.0)
    save('wood_detail', 0.60 + 0.07 * grain + 0.03 * fib + 0.035 * K._noise(N, 1.6, rng, ax=1.0, ay=5.0))
    st = 0.62 + 0.05 * K._noise(N, 0.15, rng) + 0.04 * K._noise(N, 1.1, rng) + 0.03 * np.clip(K._noise(N, 0.05, rng) - 1.5, 0, 1)
    save('stone_detail', st)
    cc = 0.62 + 0.035 * K._noise(N, 1.3, rng) + 0.015 * K._noise(N, 0.5, rng)
    cc -= 0.03 * np.clip(K._noise(N, 0.9, rng, ax=1.0, ay=10.0) - 0.6, 0, None)
    save('conc_detail', cc)
    return means


# ===================================================================== parts (each returns {node: SAcc} for a LOD)
NS = {0: 8, 1: 5, 2: 3}     # sides of round poles per LOD


def pole(acc, lod, r0, r1, h1, mat='galv', h0=0.0, x=0.0, y=0.0, cap=True, rings=None, mats=None):
    n = NS[lod] if r0 < 0.09 else {0: 10, 1: 6, 2: 3}[lod]
    cyl(acc, x, y, r0, r1, h0, h1, n, mat, top=not cap or lod == 2, rings=rings if lod < 2 else None,
        mats=mats if lod < 2 or not mats else [mats[0]])
    if cap and lod < 2:   # pole cap: low dome
        lathe(acc, [(r1 * 1.08, h1), (r1 * 0.8, h1 + r1 * 0.5), (0.0001, h1 + r1 * 0.75)], n, mat, centre=(x, y, 0), close_bot=False)


# ---------------------------------------------------------------- 1. road edge
def delineator(lod):
    A = SAcc()
    sec = [(-0.06, 0.05), (-0.025, -0.05), (0.025, -0.05), (0.06, 0.05)]   # (f, s), road on -s
    top = lambda s: 0.975 + 0.25 * s      # top slopes down toward the road
    if lod == 2:
        sec = [(-0.06, 0.05), (0.0, -0.05), (0.06, 0.05)]
    bands = [lambda s: 0.0, lambda s: 0.72 + 0.25 * s, (lambda s: top(s) - 0.03) if lod == 0 else None, top]
    bands = [b for b in bands if b]
    mats = ['white', 'black', 'white'] if lod == 0 else ['white', 'black']
    n = len(sec)
    ids = [[A.vert((f, s, b(s))) for f, s in sec] for b in bands]
    for j in range(len(bands) - 1):
        for i in range(n):
            i2 = (i + 1) % n
            q = [ids[j][i], ids[j][i2], ids[j + 1][i2], ids[j + 1][i]]
            (f0, s0), (f1, s1) = sec[i], sec[i2]
            poly(A, [A.v[k] for k in q], mats[j], (s1 - s0, -(f1 - f0), 0))
    poly(A, [A.v[k] for k in ids[-1]], mats[-1], (0, -0.24, 1))
    if lod < 2:
        # front (+f) slanted face: white rectangular reflector 4 x 18 cm
        (f0, s0), (f1, s1) = sec[2], sec[3]
        nf = np.array([s1 - s0, -(f1 - f0)]); nf /= np.linalg.norm(nf); tf = np.array([f1 - f0, s1 - s0]); tf /= np.linalg.norm(tf)
        c = (np.array(sec[2]) + np.array(sec[3])) / 2 + nf * 0.003
        hc = 0.835 + 0.25 * c[1]
        pts = [(c[0] + tf[0] * u, c[1] + tf[1] * u, hc + v) for u, v in ((-0.02, -0.09), (0.02, -0.09), (0.02, 0.09), (-0.02, 0.09))]
        poly(A, [(p[0], p[1], p[2] + 0.25 * (p[1] - c[1])) for p in pts], 'refl', (nf[0], nf[1], 0))
        # back (-f) slanted face: two round reflectors 6 cm, one above the other
        (f0, s0), (f1, s1) = sec[0], sec[1]
        nb = np.array([s1 - s0, -(f1 - f0)]); nb /= np.linalg.norm(nb); tb = np.array([f1 - f0, s1 - s0]); tb /= np.linalg.norm(tb)
        c = (np.array(sec[0]) + np.array(sec[1])) / 2 + nb * 0.003
        for dh in (0.045, -0.045):
            hc = 0.835 + 0.25 * c[1] + dh
            pts = [(c[0] + tb[0] * x, c[1] + tb[1] * x, hc + y + 0.25 * tb[1] * x) for x, y in ngon(8 if lod == 0 else 4, 0.03)]
            poly(A, pts, 'refl', (nb[0], nb[1], 0))
    return {'main': A}


def delineator_rail(lod):
    """reflector cap on a guardrail post top (h = 0 at the post top, 0.74 m)"""
    A = SAcc()
    cbox(A, -0.05, 0.05, -0.03, 0.03, -0.05, 0.18, 'white', 0.008, lod)
    cbox(A, -0.052, 0.052, -0.032, 0.032, 0.08, 0.20, 'black', 0.0, 1)
    if lod < 2:
        poly(A, [(0.053, -0.015, 0.10), (0.053, 0.015, 0.10), (0.053, 0.015, 0.18), (0.053, -0.015, 0.18)], 'refl', (1, 0, 0))
        for dz in (0.115, 0.165):
            poly(A, [(-0.053, y, dz + z) for y, z in ngon(6 if lod == 0 else 4, 0.018)], 'refl', (-1, 0, 0))
    return {'main': A}


def snow_pole(lod):
    A = SAcc(); H = 2.5
    n = {0: 6, 1: 4, 2: 3}[lod]
    if lod < 2:
        cyl(A, 0, 0, 0.02, 0.02, 0, H, n, 'orange', rings=[H - 0.42, H - 0.34, H - 0.25], mats=['orange', 'refl', 'orange', 'black'])
    else:
        cyl(A, 0, 0, 0.02, 0.02, 0, H, n, 'orange', rings=[H - 0.25], mats=['orange', 'black'], top=False)
    return {'main': A}


WB = [(0.205, 0.44), (0.27, 0.47), (0.278, 0.52), (0.24, 0.575), (0.24, 0.615), (0.278, 0.67), (0.27, 0.72), (0.205, 0.75)]


def rail_profile(lod):
    return WB if lod == 0 else ([WB[0], WB[2], WB[3], WB[5], WB[7]] if lod == 1 else [(0.25, 0.44), (0.25, 0.75)])


def rail_sweep(A, prof, rings, sfn=lambda a: 0.0, hfn=lambda a: 0.0, mat='galv'):
    """W-beam profile (s, h) swept along a; sfn / hfn: lateral / vertical offsets along a. Faces the traffic (+s)."""
    sweep(A, prof, lambda u, v, t: (t, u + sfn(t), v + hfn(t)), rings, mat, lambda u, v, t, du, dv: (0, dv, -du))


def g_post(A, lod, a0=0.0, h1=0.74):
    if lod == 2:
        poly(A, [(a0, 0.03, 0), (a0 + 0.1, 0.03, 0), (a0 + 0.1, 0.03, h1), (a0, 0.03, h1)], 'galv', (0, 1, 0))
        return
    # Sigma post: open C section toward -s, 0.10 along a, 0.055 deep
    bx(A, a0, a0 + 0.10, 0.0, 0.055, 0.0, h1, 'galv', skip='-z')
    if lod == 0:   # spacer block
        bx(A, a0 + 0.01, a0 + 0.09, 0.055, 0.205, 0.44, 0.75, 'galv', skip='-z -y')


def guardrail(lod):
    A = SAcc(); L = 2.0
    rings = [0, 0.5, 1.0, 1.5, 2.0] if lod == 0 else ([0, 1.0, 2.0] if lod == 1 else [0, 2.0])
    rail_sweep(A, rail_profile(lod), rings)
    g_post(A, lod)
    return {'main': A}


def guardrail_end(lod):
    """4 m sloped end (Absenkung): the rail ramps from 0.75 m down into the ground and flares away from the road"""
    A = SAcc()
    rings = [i * 0.5 for i in range(9)] if lod == 0 else ([0, 1, 2, 3, 4] if lod == 1 else [0, 2, 4])
    hfn = lambda a: -0.74 * (1 - a / 4.0) ** 1.0
    sfn = lambda a: -0.6 * (1 - a / 4.0) ** 2
    rail_sweep(A, rail_profile(lod), rings, sfn, hfn)
    if lod < 2:   # one short post at a = 2.0
        bx(A, 1.95, 2.05, sfn(2.0), sfn(2.0) + 0.055, 0.0, 0.74 + hfn(2.0) + 0.3, 'galv', skip='-z')
    return {'main': A}


def guardrail_cap(lod):
    """rounded end piece: the rail curls 90 deg away from the road (radius 0.3 m) at a = 0, run continues in +a"""
    A = SAcc(); R = 0.3; prof = rail_profile(lod)
    nseg = {0: 5, 1: 3, 2: 1}[lod]
    ths = [math.pi / 2 * k / nseg for k in range(nseg + 1)]
    # centre of the bend at (a = 0, s = s0 - R) where s0 = rail back plane; the rail runs from a = 0 (theta = 0) around
    s0 = 0.205
    def pf(u, v, th):
        r = R + (u - s0)
        return (-r * math.sin(th), s0 - R + r * math.cos(th), v)
    sweep(A, prof, pf, ths, 'galv', lambda u, v, t, du, dv: (-math.sin(t) * dv, math.cos(t) * dv, -du))
    return {'main': A}


def guardrail_wood(lod):
    """Holzleitschranke: half-round timber on a steel back rail, square timber posts, 2 m module"""
    A = SAcc(); L = 2.0
    n = {0: 6, 1: 3, 2: 1}[lod]
    R = 0.11; c_s, c_h = 0.20, 0.60
    prof = [(c_s + R * math.cos(math.pi / 2 - math.pi * k / n), c_h + R * math.sin(math.pi / 2 - math.pi * k / n)) for k in range(n + 1)]
    prof = prof[::-1]   # bottom -> top through the front (+s)
    rings = [0, 1.0, 2.0] if lod < 2 else [0, 2.0]
    sweep(A, prof, lambda u, v, t: (t, u, v), rings, 'wood', lambda u, v, t, du, dv: (0, u - c_s, v - c_h))
    if lod < 2:
        sweep(A, [(0.19, c_h - R), (0.19, c_h + R)], lambda u, v, t: (t, u, v), [0, 2.0], 'galv', lambda *a: (0, -1, 0))
        cbox(A, -0.08, 0.08, 0.0, 0.16, 0.0, 0.70, 'wood', K.BEVEL_SMALL, lod)
        if lod == 0:
            poly(A, [(-0.08, 0.0, 0.70), (0.08, 0.0, 0.70), (0.08, 0.16, 0.76), (-0.08, 0.16, 0.76)], 'wood', (0, -0.3, 1))
    else:
        poly(A, [(-0.08, 0.08, 0), (0.08, 0.08, 0), (0.08, 0.08, 0.72), (-0.08, 0.08, 0.72)], 'wood', (0, 1, 0))
    return {'main': A}


def wehrstein(lod):
    A = SAcc()
    if lod == 2:
        bx(A, -0.15, 0.15, -0.125, 0.125, 0, 0.65, 'stone', skip='-z'); return {'main': A}
    pts = [(x, y, 0) for x in (-0.15, 0.15) for y in (-0.125, 0.125)]
    pts += [(x * 0.97, y * 0.97, 0.48) for x in (-0.15, 0.15) for y in (-0.125, 0.125)]
    K.hull(A, pts, 'stone')
    top = [(x * 0.97, y * 0.97, 0.48) for x in (-0.15, 0.15) for y in (-0.125, 0.125)]
    if lod == 0:
        top += [(x * 0.80, y * 0.75, 0.62) for x in (-0.15, 0.15) for y in (-0.125, 0.125)] + [(x * 0.4, y * 0.3, 0.655) for x in (-0.15, 0.15) for y in (-0.125, 0.125)]
    else:
        top += [(x * 0.7, y * 0.6, 0.65) for x in (-0.15, 0.15) for y in (-0.125, 0.125)]
    K.hull(A, top, 'white')
    return {'main': A}


def bollard_steel(lod):
    A = SAcc()
    cyl(A, 0, 0, 0.06, 0.06, 0, 0.9, {0: 10, 1: 6, 2: 3}[lod], 'paint', rings=[0.72, 0.80] if lod < 2 else None,
        mats=['paint', 'refl', 'paint'] if lod < 2 else None)
    if lod == 0:
        lathe(A, [(0.062, 0.9), (0.045, 0.93), (0.0001, 0.945)], 10, 'paint')
    return {'main': A}


def bollard_stone(lod):
    A = SAcc()
    if lod == 2:
        bx(A, -0.125, 0.125, -0.125, 0.125, 0, 0.6, 'stone', skip='-z'); return {'main': A}
    pts = [(x, y, 0) for x in (-0.125, 0.125) for y in (-0.125, 0.125)] + [(x, y, 0.52) for x in (-0.125, 0.125) for y in (-0.125, 0.125)]
    pts += [(x * 0.55, y * 0.55, 0.6) for x in (-0.125, 0.125) for y in (-0.125, 0.125)]
    K.hull(A, pts, 'stone')
    return {'main': A}


def sign_disc(A, lod, name, R, f0, h0, s0=0.0, flip=False, back=True, thick=0.02):
    """round sign plate in the s-h plane at f = f0 (front face +f)"""
    n = {0: 20, 1: 12, 2: 8}[lod]
    o = [(math.cos(2 * math.pi * k / n + math.pi / 2) * R, math.sin(2 * math.pi * k / n + math.pi / 2) * R) for k in range(n)]
    plate(A, lod, name, o, f0, h0, s0, thick=thick, back=back)


def plate(A, lod, name, outline, f0, h0, s0=0.0, thick=0.025, back=True, back_name=None, back_mat='galv', rim_mat='galv', face_scale=1.0):
    """flat plate: outline [(x, y)] as seen from the front (x = right = +s), front face at f0 (atlas name),
    back face at f0 - thick (galvanised grey, or atlas back_name mirrored), folded rim between (LOD0/1)"""
    front = [(f0, s0 + x, h0 + y) for x, y in outline]
    uvf = [face_uv(name, x / face_scale, y / face_scale) for x, y in outline]
    poly(A, front, 'face', (1, 0, 0), uv=uvf)
    fb = f0 - (thick if lod < 2 else 0.004)
    if back:
        bk = [(fb, s0 + x, h0 + y) for x, y in outline]
        if back_name:
            poly(A, bk, 'face', (-1, 0, 0), uv=[face_uv(back_name, -x / face_scale, y / face_scale) for x, y in outline])
        else:
            poly(A, bk, back_mat, (-1, 0, 0))
    if lod < 2 and thick > 0.005:
        n = len(outline); cx = sum(p[0] for p in outline) / n; cy = sum(p[1] for p in outline) / n
        for i in range(n):
            (x0, y0), (x1, y1) = outline[i], outline[(i + 1) % n]
            q = [(f0, s0 + x0, h0 + y0), (f0, s0 + x1, h0 + y1), (fb, s0 + x1, h0 + y1), (fb, s0 + x0, h0 + y0)]
            mx, my = (x0 + x1) / 2 - cx, (y0 + y1) / 2 - cy
            poly(A, q, rim_mat, (0, mx, my))


def clamps(A, lod, hs, f_back, r=0.03, W=0.4):
    """rails on the plate back and clamps around the pole (pole axis at f = 0, s = 0)"""
    if lod > 0:
        return
    for h in hs:
        bx(A, r + 0.004, f_back, -W / 2, W / 2, h - 0.018, h + 0.018, 'galv', skip='+x')
        bx(A, -r - 0.012, r + 0.004, -r - 0.012, r + 0.012, h - 0.025, h + 0.025, 'galv')


def sign_post(lod):
    A = SAcc(); pole(A, lod, 0.03, 0.03, 2.9); return {'main': A}


def ortstafel(kind):
    def build(lod):
        A = SAcc()
        for y in (-0.30, 0.30):
            pole(A, lod, 0.03, 0.03, 2.35, x=0.0, y=y)
        plate(A, lod, kind, [(-0.5, -0.3), (0.5, -0.3), (0.5, 0.3), (-0.5, 0.3)], F_PLATE, 2.0, back_name=kind)
        if lod == 0:
            for y in (-0.30, 0.30):
                for h in (1.82, 2.18):
                    bx(A, -0.042, F_PLATE - 0.025, y - 0.042, y + 0.042, h - 0.025, h + 0.025, 'galv')
            for h in (1.82, 2.18):
                bx(A, 0.034, F_PLATE - 0.025, -0.48, 0.48, h - 0.018, h + 0.018, 'galv', skip='+x')
        return {'main': A}
    return build


def island_post(lod):
    A = SAcc(); W = 0.25; H = 0.85
    for (nrm, pts) in (((1, 0), [(W / 2, -W / 2), (W / 2, W / 2)]), ((-1, 0), [(-W / 2, W / 2), (-W / 2, -W / 2)]),
                       ((0, 1), [(W / 2, W / 2), (-W / 2, W / 2)]), ((0, -1), [(-W / 2, -W / 2), (W / 2, -W / 2)])):
        (f0, s0), (f1, s1) = pts
        q = [(f0, s0, 0), (f1, s1, 0), (f1, s1, H), (f0, s0, H)]
        x0 = -W / 2; uv = [face_uv('stripes', -W / 2, -H / 2), face_uv('stripes', W / 2, -H / 2), face_uv('stripes', W / 2, H / 2), face_uv('stripes', -W / 2, H / 2)]
        poly(A, q, 'face', (nrm[0], nrm[1], 0), uv=uv)
    poly(A, [(-W / 2, -W / 2, H), (W / 2, -W / 2, H), (W / 2, W / 2, H), (-W / 2, W / 2, H)], 'white', (0, 0, 1))
    if lod < 2:
        cyl(A, 0, 0, 0.025, 0.025, H, H + 0.08, 4, 'galv', top=False)
    o = ngon({0: 20, 1: 12, 2: 8}[lod], 0.20, phase=math.pi / 2)
    FACE_SCALE = 0.20 / 0.30
    plate(A, lod, 'keepright', o, 0.035, H + 0.28, thick=0.02, face_scale=FACE_SCALE)
    return {'main': A}


def kerb_granite(lod):
    A = SAcc()
    prof = [(0.0, 0.0), (0.0, 0.105), (-0.015, 0.12), (-0.15, 0.12)] if lod == 0 else [(0.0, 0.0), (0.0, 0.12), (-0.15, 0.12)]
    sweep(A, prof, lambda u, v, t: (t, u, v), [0, 1.0], 'stone', lambda u, v, t, du, dv: (0, dv, -du))
    return {'main': A}


# ---------------------------------------------------------------- 2. bus stops
def shelter_glass(lod):
    """modern shelter: f along the road (-1.6..1.6), open toward the road (s = 0), back wall at s = 1.5"""
    A = SAcc(); L = 1.6; D = 1.5; H = 2.4
    c = K.BEVEL_SMALL if lod == 0 else 0
    if lod == 2:   # silhouette: roof slab, back and side quads
        bx(A, -L - 0.15, L + 0.15, -0.1, D + 0.08, H, H + 0.12, 'paint', skip='-z -y -x +x')
        poly(A, [(-L, D, 0), (L, D, 0), (L, D, H), (-L, D, H)], 'glass', (0, -1, 0))
        poly(A, [(L, 0.1, 0), (L, D, 0), (L, D, H), (L, 0.1, H)], 'glass', (1, 0, 0))
        poly(A, [(-L, 0.1, 0), (-L, D, 0), (-L, D, H), (-L, 0.1, H)], 'glass', (-1, 0, 0))
        poly(A, [(-L - 0.15, -0.1, H + 0.12), (L + 0.15, -0.1, H + 0.12), (L + 0.15, -0.1, H), (-L - 0.15, -0.1, H)], 'paint', (0, -1, 0))
        return {'main': A}
    for f in (-L + 0.04, L - 0.04):
        for s in (0.1, D - 0.04):
            cbox(A, f - 0.04, f + 0.04, s - 0.04, s + 0.04, 0, H, 'paint', c * 0.5, lod)
    cbox(A, -L - 0.15, L + 0.15, -0.1, D + 0.08, H, H + 0.12, 'paint', c, lod)
    # glass back and sides (single quads, double-sided), rails top / bottom
    poly(A, [(-L + 0.08, D - 0.04, 0.12), (L - 0.08, D - 0.04, 0.12), (L - 0.08, D - 0.04, H - 0.05), (-L + 0.08, D - 0.04, H - 0.05)], 'glass', (0, -1, 0))
    for f in (-L + 0.04, L - 0.04):
        poly(A, [(f, 0.14, 0.12), (f, D - 0.08, 0.12), (f, D - 0.08, H - 0.05), (f, 0.14, H - 0.05)], 'glass', (1 if f > 0 else -1, 0, 0))
    bx(A, -L + 0.04, L - 0.04, D - 0.06, D - 0.02, 0.06, 0.12, 'paint', skip='-z')
    if lod == 0:
        for f in (-L + 0.04, L - 0.04):
            bx(A, f - 0.02, f + 0.02, 0.14, D - 0.08, 0.06, 0.12, 'paint', skip='-z')
    # bench on the back wall
    bx(A, -1.0, 1.0, D - 0.42, D - 0.06, 0.44, 0.48, 'wood', skip='-z' if lod else '')
    if lod == 0:
        for f in (-0.8, 0.8):
            bx(A, f - 0.02, f + 0.02, D - 0.40, D - 0.06, 0.0, 0.44, 'paint', skip='-z')
        # timetable on the inner side of the right side panel
        pts = [(L - 0.05, 0.6, 1.0), (L - 0.05, 1.05, 1.0), (L - 0.05, 1.05, 1.62), (L - 0.05, 0.6, 1.62)]
        uv = [face_uv('timetable', x, y) for x, y in ((0.225, -0.31), (-0.225, -0.31), (-0.225, 0.31), (0.225, 0.31))]
        poly(A, pts, 'face', (-1, 0, 0), uv=uv)
        # yellow fascia stripe along the roof front (generic stop colour)
        poly(A, [(-L - 0.151, -0.101, H + 0.03), (L + 0.151, -0.101, H + 0.03), (L + 0.151, -0.101, H + 0.09), (-L - 0.151, -0.101, H + 0.09)], 'yellow', (0, -1, 0))
    return {'main': A}


def shelter_wood(lod):
    """rural timber shelter: mono-pitch roof falling to the back, boarded back and side walls, bench"""
    A = SAcc(); L = 1.6; D = 1.7; Hf, Hb = 2.75, 2.25
    hroof = lambda s: Hf + (Hb - Hf) * (s / D)
    if lod == 2:
        poly(A, [(-L, D, 0), (L, D, 0), (L, D, Hb), (-L, D, Hb)], 'wood', (0, -1, 0))
        for f in (-L, L):
            poly(A, [(f, 0, 0), (f, D, 0), (f, D, Hb), (f, 0, Hf)], 'wood', (1 if f > 0 else -1, 0, 0))
        poly(A, [(-L - 0.3, -0.35, Hf + 0.15), (L + 0.3, -0.35, Hf + 0.15), (L + 0.3, D + 0.3, Hb - 0.05), (-L - 0.3, D + 0.3, Hb - 0.05)], 'roof', (0, 0.3, 1))
        return {'main': A}
    c = K.BEVEL_SMALL if lod == 0 else 0
    for f in (-L + 0.07, L - 0.07):
        for s in (0.07, D - 0.07):
            cbox(A, f - 0.07, f + 0.07, s - 0.07, s + 0.07, 0, hroof(s) - 0.02, 'wood', c, lod)
    # boarded walls: back full height, sides from the back to 0.5 m from the front
    poly(A, [(-L + 0.07, D - 0.04, 0.1), (L - 0.07, D - 0.04, 0.1), (L - 0.07, D - 0.04, Hb - 0.05), (-L + 0.07, D - 0.04, Hb - 0.05)], 'wood', (0, -1, 0))
    poly(A, [(-L + 0.07, D, 0.1), (L - 0.07, D, 0.1), (L - 0.07, D, Hb - 0.05), (-L + 0.07, D, Hb - 0.05)], 'wood', (0, 1, 0))
    for f in (-L + 0.04, L - 0.04):
        pts = [(f, 0.5, 0.1), (f, D - 0.07, 0.1), (f, D - 0.07, hroof(D - 0.07) - 0.05), (f, 0.5, hroof(0.5) - 0.05)]
        poly(A, pts, 'wood', (1 if f > 0 else -1, 0, 0)); poly(A, [(f - math.copysign(0.03, f), p[1], p[2]) for p in pts], 'wood', (-1 if f > 0 else 1, 0, 0))
    # roof: Eternit slab with timber fascia
    t = 0.08
    pts = [(-L - 0.3, -0.35, hroof(-0.35)), (L + 0.3, -0.35, hroof(-0.35)), (L + 0.3, D + 0.3, hroof(D + 0.3)), (-L - 0.3, D + 0.3, hroof(D + 0.3))]
    K.hull(A, pts + [(x, y, z - t) for x, y, z in pts], 'roof')
    if lod == 0:   # fascia board, plate beam, bench
        poly(A, [(-L - 0.3, -0.351, hroof(-0.35) - t - 0.14), (L + 0.3, -0.351, hroof(-0.35) - t - 0.14), (L + 0.3, -0.351, hroof(-0.35) + 0.002), (-L - 0.3, -0.351, hroof(-0.35) + 0.002)], 'wood', (0, -1, 0))
        bx(A, -L, L, 0.0, 0.14, Hf - 0.2, Hf - 0.06, 'wood', skip='')
    bx(A, -1.2, 1.2, D - 0.45, D - 0.06, 0.44, 0.49, 'wood', skip='-z')
    if lod == 0:
        for f in (-1.0, 1.0):
            bx(A, f - 0.04, f + 0.04, D - 0.4, D - 0.1, 0.0, 0.44, 'wood', skip='-z')
    return {'main': A}


# ---------------------------------------------------------------- 3. lighting
def rural_head(A, lod, H, mat_arm='galv'):
    """curved steel arm out over the road (-s) and an enamel dish shade (green outside, white inside)"""
    n = {0: 12, 1: 8, 2: 4}[lod]
    if lod < 2:
        tube(A, [(0, -0.08, H - 0.55), (0, -0.45, H - 0.22), (0, -0.85, H - 0.08), (0, -1.15, H - 0.10), (0, -1.22, H - 0.22)]
             if lod == 0 else [(0, -0.08, H - 0.55), (0, -0.7, H - 0.12), (0, -1.22, H - 0.22)], 0.022, 6 if lod == 0 else 4, mat_arm)
        if lod == 0:
            tube(A, [(0, -0.08, H - 1.0), (0, -0.55, H - 0.25)], 0.014, 4, mat_arm)
    else:
        poly(A, [(0, -0.05, H - 0.5), (0, -1.2, H - 0.18), (0, -1.2, H - 0.24), (0, -0.05, H - 0.56)], mat_arm, (1, 0, 0))
    c = (0, -1.22, 0)
    outer = [(0.03, H - 0.22), (0.07, H - 0.25), (0.225, H - 0.40)]
    lathe(A, outer if lod < 2 else [outer[0], outer[2]], n, 'green', centre=c, close_top=True)
    if lod < 2:
        inner = [(0.215, H - 0.402), (0.06, H - 0.27)]
        lathe(A, inner, n, 'white', centre=c, close_top=False)
        # flip inner faces to point down / inward
        cnt = n * (len(inner) - 1)
        A.f[-cnt:] = [(tuple(reversed(i)), m, s) for i, m, s in A.f[-cnt:]]
        lathe(A, [(0.05, H - 0.36), (0.0001, H - 0.42)], 6 if lod == 0 else 4, 'lamp', centre=c)
    else:
        poly(A, [(x, -1.22 + y, H - 0.41) for x, y in ngon(4, 0.2)], 'lamp', (0, 0, -1))


def lamp_wood(lod):
    A = SAcc(); H = 7.5
    n = {0: 8, 1: 5, 2: 3}[lod]
    cyl(A, 0, 0, 0.11, 0.08, 0, H, n, 'wood', top=lod == 2)
    if lod < 2:
        lathe(A, [(0.085, H), (0.0001, H + 0.08)], n, 'roof')   # tar-paper / tin cap
        if lod == 0:
            cbox(A, -0.06, 0.06, -0.12, -0.07, H - 1.1, H - 0.45, 'galv', 0.005, 0)   # arm mounting plate
    rural_head(A, lod, H - 0.3)
    return {'main': A}


def lamp_conc(lod):
    A = SAcc(); H = 7.0
    if lod == 2:
        bx(A, -0.09, 0.09, -0.09, 0.09, 0, H, 'conc', skip='-z')
    else:
        K.hull(A, [(x, y, 0) for x in (-0.10, 0.10) for y in (-0.10, 0.10)] + [(x, y, H) for x in (-0.06, 0.06) for y in (-0.06, 0.06)], 'conc')
        if lod == 0:
            cbox(A, -0.07, 0.07, -0.12, -0.06, H - 0.95, H - 0.35, 'galv', 0.005, 0)
    rural_head(A, lod, H)
    return {'main': A}


def lamp_span(lod):
    """pendant luminaire on a span wire; origin = the hook on the wire"""
    A = SAcc(); n = {0: 12, 1: 8, 2: 4}[lod]
    if lod < 2:
        cyl(A, 0, 0, 0.012, 0.012, -0.30, 0.0, 4, 'iron', top=False)
    else:
        poly(A, [(0, -0.012, -0.30), (0, 0.012, -0.30), (0, 0.012, 0.0), (0, -0.012, 0.0)], 'iron', (1, 0, 0))
    prof = [(0.04, -0.30), (0.09, -0.34), (0.22, -0.50), (0.25, -0.56)] if lod == 0 else [(0.04, -0.30), (0.25, -0.56)]
    lathe(A, prof, n, 'paint', close_top=False)
    lathe(A, [(0.25, -0.56), (0.20, -0.62), (0.0001, -0.66)] if lod == 0 else [(0.25, -0.56), (0.0001, -0.64)], n, 'lamp')
    if lod < 2:
        lathe(A, [(0.0001, -0.29), (0.04, -0.30)], n, 'paint')
    return {'main': A}


def span_wire(lod):
    """run frame: wall anchor at a = 0, cable to a = L (default 10 m, scale), sag 0.25 m"""
    A = SAcc(); L = 10.0; nseg = {0: 10, 1: 4, 2: 2}[lod]
    pts = [(L * i / nseg, 0.0, -0.25 * (1 - (2 * i / nseg - 1) ** 2)) for i in range(nseg + 1)]
    if lod < 2:
        tube(A, pts, 0.008, 3, 'iron')
        for a in (0.0, L):
            bx(A, a - 0.01 if a == 0 else a - 0.01, a + 0.01, -0.06, 0.06, -0.06, 0.06, 'galv')
    else:
        for i in range(nseg):
            (a0, _, h0), (a1, _, h1) = pts[i], pts[i + 1]
            poly(A, [(a0, 0, h0 - 0.01), (a1, 0, h1 - 0.01), (a1, 0, h1 + 0.01), (a0, 0, h0 + 0.01)], 'iron', (0, 1, 0))
    return {'main': A}


# ---------------------------------------------------------------- 4. traffic control
def crossing_box(lod):
    A = SAcc(); hb = 2.55
    pole(A, lod, 0.038, 0.038, hb + 0.80, 'galv')
    W, H, T = 0.55, 0.75, 0.14
    if lod < 2:
        bx(A, -T / 2, T / 2, -W / 2, W / 2, hb, hb + H, 'paint', skip='+x -x')
    o = [(-0.25, -0.35), (0.25, -0.35), (0.25, 0.35), (-0.25, 0.35)]
    for sgn in (1, -1):
        pts = [(sgn * (T / 2 + 0.002), x, hb + H / 2 + y) for x, y in o]
        uv = [face_uv('crossing', x * sgn, y) for x, y in o]
        poly(A, pts, 'face', (sgn, 0, 0), uv=uv)
    return {'main': A}


def mirror(lod):
    A = SAcc(); hc = 2.6; R = 0.30
    pole(A, lod, 0.038, 0.038, hc + 0.05, 'galv')
    n = {0: 16, 1: 8, 2: 6}[lod]
    c = (0.10, 0, hc)
    if lod < 2:
        lathe(A, [(R, 0.0), (R * 0.62, 0.035), (0.0001, 0.055)], n, 'mirror', axis='f', centre=c)
        # frame ring: red / white blocks (atlas strip), facing +f, plus outer band
        ro = R + 0.045
        for k in range(n):
            a0, a1 = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
            p = lambda r, a, df=0.0: (c[0] + df, r * math.cos(a), hc + r * math.sin(a))
            u0, u1 = (k % 2) * 0.1 - 0.15, (k % 2) * 0.1 - 0.15 + 0.04
            poly(A, [p(R, a0, 0.003), p(R, a1, 0.003), p(ro, a1, 0.003), p(ro, a0, 0.003)], 'red' if k % 2 == 0 else 'white', (1, 0, 0))
            if lod == 0:
                poly(A, [p(ro, a0, 0.003), p(ro, a1, 0.003), p(ro, a1, -0.05), p(ro, a0, -0.05)], 'red' if k % 2 == 0 else 'white', (0, math.cos((a0 + a1) / 2), math.sin((a0 + a1) / 2)))
        poly(A, [(c[0] - 0.05, ro * math.cos(2 * math.pi * k / n), hc + ro * math.sin(2 * math.pi * k / n)) for k in range(n)], 'paint', (-1, 0, 0))
        bx(A, 0.03, c[0] - 0.05, -0.04, 0.04, hc - 0.05, hc + 0.05, 'galv')
    else:
        ro = R + 0.045
        poly(A, [(c[0] + 0.05, R * math.cos(2 * math.pi * k / n), hc + R * math.sin(2 * math.pi * k / n)) for k in range(n)], 'mirror', (1, 0, 0))
        poly(A, [(c[0] - 0.05, ro * math.cos(2 * math.pi * k / n), hc + R * math.sin(2 * math.pi * k / n)) for k in range(n)], 'paint', (-1, 0, 0))
    return {'main': A}


# ---------------------------------------------------------------- 5. very Swiss extras
def hike_post(lod):
    A = SAcc(); H = 2.70
    pole(A, lod, 0.038, 0.038, H, 'galv', cap=False)
    lathe(A, [(0.042, H), (0.03, H + 0.03), (0.0001, H + 0.04)] if lod == 0 else [(0.042, H), (0.0001, H + 0.04)], NS[lod], 'white')
    o = [(-0.2, -0.06), (0.2, -0.06), (0.2, 0.06), (-0.2, 0.06)]
    plate(A, lod, 'hike_loc', o, 0.012 + 0.04, 2.58, back_name='hike_loc', thick=0.024, rim_mat='white')
    if lod == 0:
        bx(A, 0.03, 0.03 + 0.008, -0.03, 0.03, 2.53, 2.63, 'galv')
    return {'main': A}


def hike_arrow(kind):
    def build(lod):
        A = SAcc()
        f0, f1, tip, hh = 0.045, 0.645, 0.10, 0.075
        out = [(f0, -hh), (f1 - tip, -hh), (f1, 0.0), (f1 - tip, hh), (f0, hh)]   # (f, h)
        L = f1 - f0
        # +s face: seen from +s the arrow points to the viewer's LEFT -> cell '_L'; -s face -> cell '_R'
        T = 0.012
        def uvp(side, f, h):
            x = (f - (f0 + f1) / 2) * (-1 if side == 'L' else 1)
            return face_uv(f'{kind}_{side}', x, h)
        poly(A, [(f, T, h) for f, h in out], 'face', (0, 1, 0), uv=[uvp('L', f, h) for f, h in out])
        poly(A, [(f, -T, h) for f, h in out], 'face', (0, -1, 0), uv=[uvp('R', f, h) for f, h in out])
        if lod < 2:
            n = len(out)
            for i in range(n):
                (fa, ha), (fb, hb) = out[i], out[(i + 1) % n]
                poly(A, [(fa, T, ha), (fb, T, hb), (fb, -T, hb), (fa, -T, ha)], 'yellow', ((fa + fb) / 2 - 0.3, 0, (ha + hb) / 2))
        if lod == 0:
            for hc in (-0.045, 0.045):
                bx(A, 0.02, f0, -0.02, 0.02, hc - 0.012, hc + 0.012, 'galv')
        return {'main': A}
    return build


def trough_sweep(A, prof, hx, hy, mat):
    """profile (u inward, v up) swept around a rectangle |x| <= hx, |y| <= hy (mitred corners)"""
    corners = [(1, 1), (-1, 1), (-1, -1), (1, -1)]
    rings = [[A.vert((sx * (hx - u), sy * (hy - u), v)) for u, v in prof] for sx, sy in corners]
    for k in range(4):
        r0, r1 = rings[k], rings[(k + 1) % 4]
        (sx0, sy0), (sx1, sy1) = corners[k], corners[(k + 1) % 4]
        win = (-(sx0 + sx1) / 2, -(sy0 + sy1) / 2)    # inward normal of this wall
        for i in range(len(prof) - 1):
            (u0, v0), (u1, v1) = prof[i], prof[i + 1]
            n2 = (-(v1 - v0), (u1 - u0))        # (u, v) normal: outward = -u for an upward outside face
            e = (n2[0] * win[0], n2[0] * win[1], n2[1])
            poly(A, [A.v[j] for j in (r0[i], r0[i + 1], r1[i + 1], r1[i])], mat, e)


def fountain_stone(lod):
    A = SAcc(); hx, hy, H = 1.1, 0.45, 0.75
    if lod == 2:
        bx(A, -hx, hx, -hy, hy, 0, H, 'stone', skip='-z +z'); poly(A, [(-hx, -hy, 0.62), (hx, -hy, 0.62), (hx, hy, 0.62), (-hx, hy, 0.62)], 'water', (0, 0, 1))
        bx(A, -hx - 0.36, -hx - 0.04, -0.16, 0.16, 0, 1.75, 'stone', skip='-z')
        return {'main': A}
    c = 0.03 if lod == 0 else 0.0
    prof = [(0.0, 0.0), (0.0, H - c), (c, H), (0.12 - c, H), (0.12, H - c), (0.12, 0.6)] if lod == 0 else [(0.0, 0.0), (0.0, H), (0.12, H), (0.12, 0.6)]
    trough_sweep(A, prof, hx, hy, 'stone')
    poly(A, [(-hx + 0.12, -hy + 0.12, 0.62), (hx - 0.12, -hy + 0.12, 0.62), (hx - 0.12, hy - 0.12, 0.62), (-hx + 0.12, hy - 0.12, 0.62)], 'water', (0, 0, 1))
    # Brunnenstock at the -f end, spouts toward +f
    cx = -hx - 0.20
    cbox(A, cx - 0.16, cx + 0.16, -0.16, 0.16, 0.0, 1.45, 'stone', K.BEVEL_STRUCT if lod == 0 else 0, lod)
    cbox(A, cx - 0.21, cx + 0.21, -0.21, 0.21, 1.45, 1.58, 'stone', K.BEVEL_SMALL if lod == 0 else 0, lod)
    if lod == 0:
        lathe(A, [(0.08, 1.58), (0.05, 1.62), (0.11, 1.70), (0.10, 1.76), (0.05, 1.80), (0.0001, 1.81)], 8, 'stone', centre=(cx, 0, 0))
        for sy in (-0.07, 0.07):
            tube(A, [(cx + 0.16, sy, 1.05), (cx + 0.45, sy, 1.02), (cx + 0.55, sy, 0.95)], 0.018, 6, 'brass')
    else:
        lathe(A, [(0.11, 1.58), (0.0001, 1.80)], 4, 'stone', centre=(cx, 0, 0))
        tube(A, [(cx + 0.16, 0, 1.05), (cx + 0.55, 0, 0.95)], 0.02, 4, 'brass')
    return {'main': A}


def fountain_wood(lod):
    A = SAcc(); L = 1.5; R, r = 0.35, 0.27; hc = 0.62
    m = {0: 8, 1: 4, 2: 2}[lod]
    ang = [math.pi + math.pi * k / m for k in range(m + 1)]   # pi..2pi: the lower half
    outer = [(R * math.cos(a), R * math.sin(a)) for a in ang]
    if lod == 2:
        sweep(A, outer, lambda u, v, t: (t, u, hc + v), [-L, L], 'wood', lambda u, v, t, du, dv: (0, u, v))
        poly(A, [(-L, -R, hc), (L, -R, hc), (L, R, hc), (-L, R, hc)], 'water', (0, 0, 1))
        bx(A, -L - 0.4, -L - 0.2, -0.09, 0.09, 0, 1.3, 'wood', skip='-z')
        return {'main': A}
    sweep(A, outer, lambda u, v, t: (t, u, hc + v), [-L, L], 'wood', lambda u, v, t, du, dv: (0, u, v))
    inner = [(r * math.cos(a), r * math.sin(a)) for a in ang]
    sweep(A, inner, lambda u, v, t: (t, u, hc + v), [-L + 0.08, L - 0.08], 'wood', lambda u, v, t, du, dv: (0, -u, -v))
    for sgn in (-1, 1):   # rims (top faces of the log walls)
        poly(A, [(-L, sgn * R, hc), (L, sgn * R, hc), (L, sgn * r, hc), (-L, sgn * r, hc)], 'wood', (0, 0, 1))
    for f in (-L, L):     # end faces: half ring + the solid end block
        pts = [(f, y, hc + z) for y, z in outer]
        poly(A, pts, 'wood', (1 if f > 0 else -1, 0, 0))
    for f in (-L + 0.08, L - 0.08):
        poly(A, [(f, y, hc + z) for y, z in inner], 'wood', (-1 if f > 0 else 1, 0, 0))
        f2 = f + (0.08 if f > 0 else -0.08)
        poly(A, [(f, -r, hc), (f2, -r, hc), (f2, r, hc), (f, r, hc)], 'wood', (0, 0, 1))
    poly(A, [(-L + 0.08, -r, hc - 0.06), (L - 0.08, -r, hc - 0.06), (L - 0.08, r, hc - 0.06), (-L + 0.08, r, hc - 0.06)], 'water', (0, 0, 1))
    for f in (-0.9, 0.9):
        cbox(A, f - 0.09, f + 0.09, -0.40, 0.40, 0.0, hc - R + 0.06, 'wood', K.BEVEL_SMALL if lod == 0 else 0, lod)
    cbox(A, -L - 0.40, -L - 0.22, -0.09, 0.09, 0.0, 1.30, 'wood', K.BEVEL_SMALL if lod == 0 else 0, lod)
    if lod == 0:
        poly(A, [(-L - 0.42, -0.11, 1.30), (-L - 0.2, -0.11, 1.30), (-L - 0.2, 0.11, 1.30), (-L - 0.42, 0.11, 1.30)], 'roof', (0, 0, 1))
    tube(A, [(-L - 0.22, 0, 0.95), (-L + 0.25, 0, 0.92), (-L + 0.35, 0, 0.85)], 0.02, 6 if lod == 0 else 4, 'galv')
    return {'main': A}


def fence_rail(lod):
    A = SAcc(); L = 2.0
    n = {0: 6, 1: 4, 2: 3}[lod]
    cyl(A, 0.06, 0, 0.06, 0.055, 0, 1.10, n, 'wood', top=True)
    m = {0: 3, 1: 2, 2: 1}[lod]
    for hc in (0.55, 0.95):
        if lod == 2:
            poly(A, [(0, 0.07, hc - 0.05), (L, 0.07, hc - 0.05), (L, 0.07, hc + 0.05), (0, 0.07, hc + 0.05)], 'wood', (0, 1, 0)); continue
        prof = [(0.06 + 0.065 * math.sin(math.pi * k / m), hc - 0.065 * math.cos(math.pi * k / m)) for k in range(m + 1)]
        sweep(A, prof, lambda u, v, t: (t, u, v), [0.0, L] if lod else [0.0, 1.0, L], 'wood', lambda u, v, t, du, dv: (0, dv, -du))
        sweep(A, [prof[-1], prof[0]], lambda u, v, t: (t, u, v), [0.0, L], 'wood', lambda *a: (0, -1, 0))
    return {'main': A}


def fence_diag(lod):
    """Schräghag: split stakes leaning 45 deg along the run between paired posts, tie rail; 1 m module"""
    A = SAcc(); L = 1.0
    if lod == 2:
        poly(A, [(0, 0, 0), (0.82, 0, 0), (1.57, 0, 1.05), (0.75, 0, 1.05)], 'wood', (0, 1, 0))
        poly(A, [(-0.035, 0, 0), (0.035, 0, 0), (0.03, 0, 1.15), (-0.03, 0, 1.15)], 'wood', (0, 1, 0)); return {'main': A}
    for k in range(4):
        a0 = k * 0.25
        if lod == 0:
            K.obox(A, (a0, 0, 0.0), (a0 + 0.75, 0, 1.05), 0.07, 0.03, 'wood', up=(0, 1, 0))
        else:
            poly(A, [(a0, 0, 0), (a0 + 0.07, 0, 0), (a0 + 0.82, 0, 1.05), (a0 + 0.75, 0, 1.05)], 'wood', (0, 1, 0))
    for sy in (-0.045, 0.045):
        cyl(A, 0.0, sy, 0.035, 0.03, 0, 1.15, NS[lod] if lod == 0 else 3, 'wood', top=lod == 0)
    if lod == 0:
        tube(A, [(0.0, 0.0, 0.98), (L, 0.0, 0.98)], 0.02, 4, 'wood')
    return {'main': A}


def gate_wood(lod):
    """run frame: hinge post at a = 0, latch post at a = 3.15; leaf 3.0 x 1.15"""
    A = SAcc()
    n = {0: 6, 1: 4, 2: 3}[lod]
    for a in (0.0, 3.15):
        cyl(A, a, 0, 0.075, 0.07, 0, 1.30, n, 'wood', top=True)
    a0, a1 = 0.09, 3.06
    if lod == 2:
        poly(A, [(a0, 0, 0.12), (a1, 0, 0.12), (a1, 0, 1.15), (a0, 0, 1.15)], 'wood', (0, 1, 0)); return {'main': A}
    for h in ([0.15, 0.40, 0.65, 0.90, 1.12] if lod == 0 else [0.15, 0.65, 1.12]):
        bx(A, a0, a1, -0.02, 0.02, h - 0.04, h + 0.04, 'wood', skip='' if lod == 0 else '-x +x')
    for a in (a0, a1 - 0.08):
        bx(A, a, a + 0.08, -0.025, 0.025, 0.10, 1.17, 'wood')
    K.obox(A, (a0 + 0.08, 0.03, 0.15), (a1 - 0.08, 0.03, 1.10), 0.09, 0.02, 'wood', up=(0, 1, 0))
    if lod == 0:
        for h in (0.2, 1.05):
            bx(A, 0.0, 0.6, -0.028, 0.028, h - 0.02, h + 0.02, 'iron')
    return {'main': A}


def cattle_grid(lod):
    """run frame across the road (tile 1 m along the road width); bars along a, grid +-1.1 m along the road (s)"""
    A = SAcc(); L = 1.0
    poly(A, [(0, -1.1, -0.35), (L, -1.1, -0.35), (L, 1.1, -0.35), (0, 1.1, -0.35)], 'iron', (0, 0, 1))
    step = 0.15 if lod == 0 else 0.3
    if lod < 2:
        for k in range(int(2.1 / step) + 1):
            y = -1.05 + k * step
            if lod == 0:
                sweep(A, [(y - 0.04, -0.03), (y, 0.0), (y + 0.04, -0.03)], lambda u, v, t: (t, u, v), [0, L], 'galv', lambda u, v, t, du, dv: (0, -dv, du))
            else:
                poly(A, [(0, y - 0.05, 0), (L, y - 0.05, 0), (L, y + 0.05, 0), (0, y + 0.05, 0)], 'galv', (0, 0, 1))
    else:
        poly(A, [(0, -1.1, -0.01), (L, -1.1, -0.01), (L, 1.1, -0.01), (0, 1.1, -0.01)], 'galv', (0, 0, 1))
    for sy in (-1, 1):   # concrete edge beams (flush, faces into the pit)
        y0 = sy * 1.1
        poly(A, [(0, y0, 0.0), (L, y0, 0.0), (L, y0 + sy * 0.25, 0.0), (0, y0 + sy * 0.25, 0.0)], 'conc', (0, 0, 1))
        if lod < 2:
            poly(A, [(0, y0, -0.35), (L, y0, -0.35), (L, y0, 0.0), (0, y0, 0.0)], 'conc', (0, -sy, 0))
    return {'main': A}


def flagpole(lod):
    P = SAcc(); F = SAcc(); H = 8.0
    n = {0: 8, 1: 5, 2: 3}[lod]
    cyl(P, 0, 0, 0.05, 0.03, 0, H + (0.16 if lod == 2 else 0), n, 'white', top=lod == 2)
    if lod < 2:
        lathe(P, [(0.0001, H), (0.05, H + 0.02), (0.065, H + 0.08), (0.05, H + 0.14), (0.0001, H + 0.16)] if lod == 0 else
              [(0.0001, H), (0.065, H + 0.08), (0.0001, H + 0.16)], n, 'brass')
    # flag 1.5 x 1.5 m from the pole along +s, waving in f; both faces printed
    nu, nv = {0: (6, 3), 1: (3, 1), 2: (1, 1)}[lod]
    W = 1.5; h0 = H - 0.1 - W
    wave = lambda u: 0.10 * math.sin(u / W * 2.2 * math.pi) * (u / W)
    grid = [[(wave(W * i / nu), 0.05 + W * i / nu, h0 + W * j / nv) for j in range(nv + 1)] for i in range(nu + 1)]
    for i in range(nu):
        for j in range(nv):
            q = [grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]]
            # front (+f): viewer's right = +s; back: mirrored (the Swiss cross is symmetric)
            uvq = [face_uv('flag', p[1] - 0.05 - W / 2, p[2] - h0 - W / 2) for p in q]
            poly(F, q, 'face', (1, 0, 0), uv=uvq)
            poly(F, [(p[0] - 0.002, p[1], p[2]) for p in q], 'face', (-1, 0, 0), uv=uvq)
    return {'pole': P, 'flag': F}


def bench(lod):
    """municipal bench: the sitter looks along +f; 1.8 m along s"""
    A = SAcc(); hs = 0.9
    if lod == 2:
        poly(A, [(-0.25, -hs, 0.45), (0.25, -hs, 0.45), (0.25, hs, 0.45), (-0.25, hs, 0.45)], 'wood', (0, 0, 1))
        poly(A, [(-0.27, -hs, 0.0), (-0.27, hs, 0.0), (-0.27, hs, 0.45), (-0.27, -hs, 0.45)], 'paint', (1, 0, 0))
        poly(A, [(-0.27, -hs, 0.55), (-0.27, hs, 0.55), (-0.32, hs, 0.85), (-0.32, -hs, 0.85)], 'wood', (1, 0, 0.1))
        return {'main': A}
    for f0 in ([-0.21, -0.07, 0.07] if lod == 0 else [-0.21, 0.0]):
        w = 0.12 if lod == 0 else 0.2
        bx(A, f0, f0 + w, -hs, hs, 0.42, 0.46, 'wood', skip='-z' if lod else '')
    for (f, h) in ([(-0.27, 0.62), (-0.30, 0.78)] if lod == 0 else [(-0.29, 0.70)]):
        hh = 0.06 if lod == 0 else 0.16
        K.obox(A, (f, -hs, h), (f, hs, h), 0.11 if lod == 0 else 0.26, 0.035, 'wood', up=(1, 0, 4))
    for s in (-0.72, 0.72):   # cast side frames
        pts = [(-0.24, s - 0.03, 0.0), (-0.24, s + 0.03, 0.0), (0.22, s - 0.03, 0.0), (0.22, s + 0.03, 0.0),
               (0.20, s - 0.03, 0.42), (0.20, s + 0.03, 0.42), (-0.24, s - 0.03, 0.42), (-0.24, s + 0.03, 0.42)]
        K.hull(A, pts if lod else pts, 'paint')
        K.obox(A, (-0.24, s, 0.40), (-0.33, s, 0.86), 0.06, 0.05, 'paint', up=(0, 1, 0))
    return {'main': A}


def bench_alp(lod):
    A = SAcc(); hs = 0.8; R = 0.17; h = 0.30
    m = {0: 5, 1: 3, 2: 1}[lod]
    prof = [(R * math.cos(math.pi + math.pi * k / m), R * math.sin(math.pi + math.pi * k / m)) for k in range(m + 1)]   # lower half (f, h)
    sweep(A, prof, lambda u, v, t: (u, t, h + R + v), [-hs, hs], 'wood', lambda u, v, t, du, dv: (u, 0, v))
    poly(A, [(-R, -hs, h + R), (R, -hs, h + R), (R, hs, h + R), (-R, hs, h + R)], 'wood', (0, 0, 1))
    if lod < 2:
        for s in (-hs, hs):
            poly(A, [(u, s, h + R + v) for u, v in prof], 'wood', (0, 1 if s > 0 else -1, 0))
        for s in (-0.55, 0.55):
            cyl(A, 0, s, 0.15, 0.14, 0, h + 0.02, 6 if lod == 0 else 4, 'wood', top=False)
    else:
        for s in (-0.55, 0.55):
            poly(A, [(0, s - 0.14, 0), (0, s + 0.14, 0), (0, s + 0.14, h), (0, s - 0.14, h)], 'wood', (1, 0, 0))
    return {'main': A}


# ===================================================================== v2 parts (Alain's photos 15-37, SSV diagrams)
F_PLATE = 0.03 + 0.022 + 0.025   # pole radius + rail + plate thickness: front face of a plate


def rounded_outline(pts, r, n):
    """convex ccw polygon with rounded corners"""
    if n <= 0 or r <= 0:
        return pts
    out = []; m = len(pts)
    for i in range(m):
        p0, p1, p2 = np.array(pts[i - 1]), np.array(pts[i]), np.array(pts[(i + 1) % m])
        a = (p0 - p1) / np.linalg.norm(p0 - p1); b = (p2 - p1) / np.linalg.norm(p2 - p1)
        ang = math.acos(max(-1.0, min(1.0, float(a @ b)))); d = r / math.tan(ang / 2)
        c = p1 + (a + b) / np.linalg.norm(a + b) * (r / math.sin(ang / 2))
        s0, s1 = p1 + a * d, p1 + b * d
        t0 = math.atan2(s0[1] - c[1], s0[0] - c[0]); t1 = math.atan2(s1[1] - c[1], s1[0] - c[0])
        while t1 - t0 > math.pi: t1 -= 2 * math.pi
        while t0 - t1 > math.pi: t1 += 2 * math.pi
        out += [(float(c[0] + r * math.cos(t0 + (t1 - t0) * k / n)), float(c[1] + r * math.sin(t0 + (t1 - t0) * k / n))) for k in range(n + 1)]
    return out


def sign_outline(shape, W, H, lod):
    if shape == 'oct':
        r = W / 2 / math.cos(math.pi / 8); return ngon(8, r)
    if shape == 'tri':
        return rounded_outline([(-W / 2, -H / 2), (W / 2, -H / 2), (0, H / 2)], 0.03, {0: 3, 1: 1, 2: 0}[lod])
    if shape == 'tri_down':
        return rounded_outline([(-W / 2, H / 2), (0, -H / 2), (W / 2, H / 2)], 0.03, {0: 3, 1: 1, 2: 0}[lod])
    if shape == 'disc':
        n = {0: 24, 1: 14, 2: 8}[lod]; return ngon(n, W / 2, phase=math.pi / 2)
    if shape == 'dia':
        return [(0, -H / 2), (W / 2, 0), (0, H / 2), (-W / 2, 0)]
    return [(-W / 2, -H / 2), (W / 2, -H / 2), (W / 2, H / 2), (-W / 2, H / 2)]


def sign_plate(name):
    def build(lod):
        A = SAcc(); shape, W, H = SIGNS[name][:3]
        plate(A, lod, name, sign_outline(shape, W, H, lod), F_PLATE, 0.0)
        hh = min(H, 0.6) * 0.30
        clamps(A, lod, (-hh, hh), F_PLATE - 0.025, W=min(W, 0.6) * 0.8)
        return {'main': A}
    return build


# ---------------------------------------------------------------- dynamic-text plates (signface faces)
def dyn_geom(part):
    """plate outline (plate-local x = +s seen from the front, centre origin), mount offset s0, slice (lo, hi, origin)"""
    fam, sc, d, n = DYN[part]
    W, H = FACE[part]
    if fam in ('wegweiser', 'business'):
        tip = (LAYOUT['wegweiser']['tipOuter'] * H) if fam == 'wegweiser' else LAYOUT['business']['tip'] * H
        xa, xb = -W / 2 + 0.25, W / 2 - tip - 0.12
        R_ = [(-W / 2, -H / 2), (xa, -H / 2), (xb, -H / 2), (W / 2 - tip, -H / 2), (W / 2, 0.0), (W / 2 - tip, H / 2), (xb, H / 2), (xa, H / 2), (-W / 2, H / 2)]
        tail = 0.12
        if d == 'R':
            s0 = W / 2 - tail; return R_, s0, (xa + s0, xb + s0, 'min'), W, H
        o = [(-x, y) for x, y in R_][::-1]; s0 = -(W / 2 - tail)
        return o, s0, (-xb + s0, -xa + s0, 'max'), W, H
    if fam == 'streetname':
        xa = 0.2
        o = [(-W / 2, -H / 2), (-xa, -H / 2), (xa, -H / 2), (W / 2, -H / 2), (W / 2, H / 2), (xa, H / 2), (-xa, H / 2), (-W / 2, H / 2)]
        return o, 0.0, (-xa, xa, 'centre'), W, H
    o = [(-W / 2, -H / 2), (W / 2, -H / 2), (W / 2, H / 2), (-W / 2, H / 2)]
    return o, 0.0, None, W, H


def dyn_plate(part):
    fam = DYN[part][0]

    def build(lod):
        A = SAcc(); o, s0, sl, W, H = dyn_geom(part)
        if fam == 'advance':
            hb = 1.0; hc = hb + H / 2
            plate(A, lod, part, o, 0.12, hc, 0.0, thick=0.04)
            for y in (-W * 0.3, W * 0.3):
                pole(A, lod, 0.045, 0.045, hb + H - 0.05, 'galv', y=y, cap=False)
                if lod == 0:
                    for h in (hb + 0.15, hb + H - 0.2):
                        bx(A, 0.04, 0.08, y - 0.05, y + 0.05, h - 0.03, h + 0.03, 'galv')
            return {'main': A}
        if fam == 'streetname':
            plate(A, lod, part, o, 0.045, 0.0, 0.0, thick=0.012, back_name=part, rim_mat='galv')
            if lod == 0:   # bracket clamp around the pole, behind the plate
                bx(A, -0.035, 0.033, -0.05, 0.05, H / 2 - 0.03, H / 2 + 0.01, 'galv'); bx(A, -0.035, 0.033, -0.05, 0.05, -H / 2 - 0.01, -H / 2 + 0.03, 'galv')
            return {'main': A}
        thick = 0.03 if fam == 'wegweiser' else 0.02
        plate(A, lod, part, o, F_PLATE, 0.0, s0, thick=thick)
        hh = [0.0] if H < 0.4 else [-H * 0.25, H * 0.25]
        if lod == 0:
            for h in hh:
                bx(A, 0.034, F_PLATE - thick, -0.08, 0.08, h - 0.02, h + 0.02, 'galv', skip='+x')
                bx(A, -0.045, 0.034, -0.045, 0.045, h - 0.03, h + 0.03, 'galv')
        return {'main': A}
    return build


# ---------------------------------------------------------------- bus stops (photos 15, 16, 26)
def bus_stop(variant):
    cellname = 'busstop' if variant == 'post' else 'busstop_blue'

    def build(lod):
        P = SAcc(); T = SAcc()
        W, H = FACE[cellname]
        hb = 2.25; s_out = -(W + 0.10)              # plate hangs toward the road (-s) inside the bent frame
        r = 0.030; n = {0: 8, 1: 5, 2: 3}[lod]
        top = hb + H + 0.09; rb = 0.10
        if lod < 2:
            path = [(0, 0, 0.0), (0, 0, top - rb)] + [(0, -rb + rb * math.cos(a), top - rb + rb * math.sin(a)) for a in np.linspace(0, math.pi / 2, 4 if lod == 0 else 2)[1:]]
            path += [(0, s_out + rb, top)] + [(0, s_out + rb - rb * math.sin(a), top - rb + rb * math.cos(a)) for a in np.linspace(0, math.pi / 2, 4 if lod == 0 else 2)[1:]]
            path += [(0, s_out, hb - 0.10)]
            tube(P, path, r, n, 'steel', caps=True)
        else:
            poly(P, [(0, -0.03, 0), (0, 0.03, 0), (0, 0.03, top), (0, -0.03, top)], 'steel', (1, 0, 0))
            poly(P, [(0, s_out, top - 0.03), (0, 0, top - 0.03), (0, 0, top + 0.03), (0, s_out, top + 0.03)], 'steel', (1, 0, 0))
            poly(P, [(0, s_out - 0.03, hb - 0.1), (0, s_out + 0.03, hb - 0.1), (0, s_out + 0.03, top), (0, s_out - 0.03, top)], 'steel', (1, 0, 0))
        o = [(-W / 2, -H / 2), (W / 2, -H / 2), (W / 2, H / 2), (-W / 2, H / 2)]
        plate(P, lod, cellname, o, 0.012, hb + H / 2, s_out / 2, thick=0.024, back_name=cellname, rim_mat='steel')
        if lod == 0:   # plate clips on both frame legs
            for s in (-0.02, s_out + 0.02):
                for h in (hb + 0.08, hb + H - 0.08):
                    bx(P, -0.025, 0.025, s - 0.03, s + 0.03, h - 0.02, h + 0.02, 'steel')
        # timetable case lower on the same pole, facing +s (the waiting side)
        s0 = 0.035
        if lod < 2:
            cbox(T, -0.25, 0.25, s0, s0 + 0.06, 0.95, 1.65, 'pyellow' if variant == 'post' else 'lgrey', 0.008 if lod == 0 else 0, lod)
        pts = [(0.225, s0 + 0.061, 0.98), (-0.225, s0 + 0.061, 0.98), (-0.225, s0 + 0.061, 1.60), (0.225, s0 + 0.061, 1.60)]
        uv = [face_uv('timetable', x, y) for x, y in ((-0.225, -0.31), (0.225, -0.31), (0.225, 0.31), (-0.225, 0.31))]
        poly(T, pts, 'face', (0, 1, 0), uv=uv)
        if lod == 0:
            for h in (1.05, 1.55):
                bx(T, -0.035, 0.035, 0.02, s0, h - 0.03, h + 0.03, 'steel')
        return {'post': P, 'timetable': T}
    return build


def shelter_red(lod):
    """small red rural cabin (photo 26): f along the road -0.95..0.95, front (road) at s = 0, back at s = 1.25"""
    A = SAcc(); L, D, H = 0.95, 1.25, 2.20; t = 0.04
    if lod == 2:
        bx(A, -L, L, 0, D, 0, H, 'bred', skip='-z -y')
        poly(A, [(-L, 0, 0), (0.15, 0, 0), (0.15, 0, H), (-L, 0, H)], 'bred', (0, -1, 0))
        bx(A, -L - 0.08, L + 0.08, -0.08, D + 0.08, H, H + 0.10, 'bred', skip='-z')
        return {'main': A}
    c = 0
    sill, head = 0.90, 1.95
    # corner and door posts
    for f, s in ((-L + t, t), (L - t, t), (-L + t, D - t), (L - t, D - t), (0.15, t)):
        cbox(A, f - t, f + t, s - t, s + t, 0, H, 'bred', c, lod)
    # lower panels (front left of the door, back, sides) and header band all round
    cbox(A, -L, 0.15, 0, t * 1.5, 0, sill, 'bred', c, lod)
    cbox(A, -L, L, D - t * 1.5, D, 0, sill, 'bred', c, lod)
    for f in (-L, L - t * 1.5):
        cbox(A, f, f + t * 1.5, 0, D, 0, sill, 'bred', c, lod)
    cbox(A, -L, L, 0, t * 1.5, head, H, 'bred', c, lod); cbox(A, -L, L, D - t * 1.5, D, head, H, 'bred', c, lod)
    for f in (-L, L - t * 1.5):
        cbox(A, f, f + t * 1.5, 0, D, head, H, 'bred', c, lod)
    # glazing: front left window, back, both sides
    g = 0.02
    poly(A, [(-L + 2 * t, g, sill), (0.15 - t, g, sill), (0.15 - t, g, head), (-L + 2 * t, g, head)], 'glass', (0, -1, 0))
    poly(A, [(-L + 2 * t, D - g, sill), (L - 2 * t, D - g, sill), (L - 2 * t, D - g, head), (-L + 2 * t, D - g, head)], 'glass', (0, 1, 0))
    for f in (-L + g, L - g):
        poly(A, [(f, 2 * t, sill), (f, D - 2 * t, sill), (f, D - 2 * t, head), (f, 2 * t, head)], 'glass', (1 if f > 0 else -1, 0, 0))
    # flat roof with a dark top and slight overhang
    cbox(A, -L - 0.08, L + 0.08, -0.10, D + 0.08, H, H + 0.10, 'bred', c, lod)
    poly(A, [(-L - 0.07, -0.09, H + 0.101), (L + 0.07, -0.09, H + 0.101), (L + 0.07, D + 0.07, H + 0.101), (-L - 0.07, D + 0.07, H + 0.101)], 'roof', (0, 0, 1))
    if lod == 0:   # bench inside, name board on the roof edge (app may print the stop name)
        bx(A, -L + 0.1, L - 0.1, D - 0.40, D - 0.05, 0.44, 0.48, 'wood')
        for f in (-0.6, 0.6):
            bx(A, f - 0.02, f + 0.02, D - 0.38, D - 0.07, 0.0, 0.44, 'paint', skip='-z')
    return {'main': A}


# ---------------------------------------------------------------- Swiss Post letterboxes (photos 18, 19)
def rrect_ring(W, H, r, n):
    """rounded rectangle in (s, h), centre origin, ccw"""
    if n == 0:
        return [(-W / 2, -H / 2), (W / 2, -H / 2), (W / 2, H / 2), (-W / 2, H / 2)]
    pts = []
    for cs, ch, a0 in ((W / 2 - r, -H / 2 + r, -90), (W / 2 - r, H / 2 - r, 0), (-W / 2 + r, H / 2 - r, 90), (-W / 2 + r, -H / 2 + r, 180)):
        for k in range(n + 1):
            a = math.radians(a0 + 90 * k / n); pts.append((cs + r * math.cos(a), ch + r * math.sin(a)))
    return pts


def post_box(A, lod, cellname, W, H, D, f0, hc):
    """rounded yellow box (front face at f0 + D, back at f0), slot hood across the top front, printed front"""
    n = {0: 3, 1: 1, 2: 0}[lod]; r = 0.06
    ring = rrect_ring(W, H, r, n)
    fb, ff = f0, f0 + D
    ids_b = [A.vert((fb, s, hc + h)) for s, h in ring]; ids_f = [A.vert((ff - (0.02 if lod == 0 else 0), s, hc + h)) for s, h in ring]
    for i in range(len(ring)):
        j = (i + 1) % len(ring)
        q = [ids_b[i], ids_b[j], ids_f[j], ids_f[i]]
        pts = [A.v[k] for k in q]; nn = _newell(pts); mid = ((ring[i][0] + ring[j][0]) / 2, (ring[i][1] + ring[j][1]) / 2)
        if nn[1] * mid[0] + nn[2] * mid[1] < 0:
            q = q[::-1]
        A.face(q, 'pyellow', True, None)
    poly(A, [(fb, s, hc + h) for s, h in ring], 'pyellow', (-1, 0, 0))
    if lod == 0:   # rounded front lip
        ring2 = rrect_ring(W - 0.03, H - 0.03, r - 0.015, n)
        ids_l = [A.vert((ff, s, hc + h)) for s, h in ring2]
        for i in range(len(ring)):
            j = (i + 1) % len(ring)
            q = [ids_f[i], ids_f[j], ids_l[j], ids_l[i]]
            pts = [A.v[k] for k in q]; nn = _newell(pts)
            if nn[0] < 0:
                q = q[::-1]
            A.face(q, 'pyellow', True, None)
        front = ring2
    else:
        front = ring
    FW, FH = FACE[cellname]
    poly(A, [(ff, s, hc + h) for s, h in front], 'face', (1, 0, 0), uv=[face_uv(cellname, s * FW / W, h * FH / H) for s, h in front])
    # slot hood: a raised flap across the top front with the slot under its lip
    if lod < 2:
        y0, y1 = hc + H / 2 - 0.17, hc + H / 2 - 0.06
        K.hull(A, [(ff, s, y) for s in (-W / 2 + 0.05, W / 2 - 0.05) for y in (y0, y1)] +
               [(ff + 0.035, s, y1 - 0.005) for s in (-W / 2 + 0.05, W / 2 - 0.05)] + [(ff + 0.035, s, y0 + 0.03) for s in (-W / 2 + 0.05, W / 2 - 0.05)], 'pyellow')
        poly(A, [(ff + 0.0005, -W / 2 + 0.07, y0 - 0.025), (ff + 0.0005, W / 2 - 0.07, y0 - 0.025), (ff + 0.0005, W / 2 - 0.07, y0 - 0.004), (ff + 0.0005, -W / 2 + 0.07, y0 - 0.004)], 'iron', (1, 0, 0))


def letterbox(lod):
    """pole-mounted Swiss Post box (photo 18): 0.46 x 0.60 x 0.30 on a grey post, slot at 1.35 m"""
    A = SAcc()
    pole(A, lod, 0.03, 0.03, 1.45, 'grey', cap=True)
    post_box(A, lod, 'post_front', 0.46, 0.60, 0.30, 0.032, 1.15)
    return {'main': A}


def letterbox_tall(lod):
    """freestanding Swiss Post box (photo 19): 0.48 x 1.20 x 0.40 on a low plinth"""
    A = SAcc()
    if lod < 2:
        bx(A, -0.17, 0.17, -0.21, 0.21, 0, 0.06, 'paint', skip='-z')
    post_box(A, lod, 'post_front_tall', 0.48, 1.20, 0.40, -0.20, 0.06 + 0.60)
    return {'main': A}


# ---------------------------------------------------------------- fire hydrants (photos 20-22); +f faces the carriageway
def hyd_plate(A, lod, cellname, f, h, s=0.0, w=0.075):
    W, H = FACE[cellname]; k = w / W
    o = [(W / 2 * math.cos(a) * k, H / 2 * math.sin(a) * k) for a in np.linspace(0, 2 * math.pi, {0: 12, 1: 8, 2: 6}[lod], endpoint=False)]
    poly(A, [(f, s + x, h + y) for x, y in o], 'face', (1, 0, 0), uv=[face_uv(cellname, x / k, y / k) for x, y in o])


def hydrant_classic(lod):
    """Ueberflurhydrant: grey cast body, galvanised foot, yellow band, red cap, two side outlets, number plate"""
    A = SAcc(); n = {0: 10, 1: 7, 2: 5}[lod]
    lathe(A, [(0.15, 0.0), (0.15, 0.07), (0.11, 0.10), (0.09, 0.14)] if lod < 2 else [(0.15, 0.0), (0.09, 0.14)], n, 'galv')
    lathe(A, [(0.09, 0.14), (0.08, 0.30), (0.085, 0.66), (0.10, 0.68)] if lod < 2 else [(0.09, 0.14), (0.10, 0.68)], n, 'grey')
    lathe(A, [(0.10, 0.68), (0.105, 0.70), (0.105, 0.80), (0.095, 0.82)], n, 'yellow')
    lathe(A, [(0.095, 0.82), (0.09, 0.85), (0.06, 0.89), (0.0001, 0.90)] if lod < 2 else [(0.095, 0.82), (0.0001, 0.90)], n, 'red')
    if lod < 2:
        cyl(A, 0, 0, 0.018, 0.018, 0.90, 0.93, 6, 'red', top=True)
        for sg in (-1, 1):   # side outlets with caps
            tube(A, [(0, sg * 0.06, 0.60), (0, sg * 0.15, 0.60)], 0.042, 6 if lod == 0 else 4, 'grey', caps=False)
            tube(A, [(0, sg * 0.15, 0.60), (0, sg * 0.19, 0.60)], 0.05, 6 if lod == 0 else 4, 'galv', caps=True)
        if lod == 0:   # low front outlet cap (photo: lower right)
            tube(A, [(0.06, 0.05, 0.22), (0.14, 0.07, 0.22)], 0.035, 6, 'iron', caps=True)
    hyd_plate(A, lod, 'hydno_red', 0.106, 0.75)
    return {'main': A}


def hydrant_blue(lod):
    """modern curved blue hydrant (photo 21): cylindrical foot, body bending forward, silver outlet disc"""
    A = SAcc(); n = {0: 12, 1: 8, 2: 5}[lod]
    cyl(A, 0, 0, 0.095, 0.095, 0.0, 0.36, n, 'blue', top=False)
    if lod < 2:
        cyl(A, 0, 0, 0.097, 0.097, 0.34, 0.37, n, 'iron', top=False)
    path = [(0.0, 0.0, 0.36), (0.0, 0.0, 0.55), (0.02, 0.0, 0.70), (0.06, 0.0, 0.82), (0.07, 0.0, 0.92)] if lod < 2 else [(0, 0, 0.36), (0.06, 0, 0.92)]
    tube(A, path, 0.085, n, 'blue', caps=True)
    if lod < 2:   # outlet disc on the front, brass nut and green cap on top
        lathe(A, [(0.07, 0.0), (0.075, 0.03), (0.07, 0.05), (0.0001, 0.055)], n, 'galv', axis='f', centre=(0.13, 0.0, 0.84))
        cyl(A, 0.06, 0, 0.03, 0.025, 0.96, 1.02, 6, 'brass', top=False)
        cyl(A, 0.06, 0, 0.018, 0.018, 1.02, 1.07, 6, 'green', top=True)
    hyd_plate(A, lod, 'hydno_red', 0.094, 0.55, w=0.08)
    return {'main': A}


def hydrant_dark(lod):
    """modern anthracite hydrant (photo 22): flared foot, body widening to a round head, grey angled outlets, red plate"""
    A = SAcc(); n = {0: 12, 1: 8, 2: 5}[lod]
    prof = [(0.12, 0.0), (0.12, 0.10), (0.075, 0.14), (0.075, 0.30), (0.10, 0.62), (0.115, 0.70), (0.115, 0.90), (0.09, 0.94), (0.0001, 0.95)]
    lathe(A, prof if lod < 2 else [prof[0], prof[2], prof[6], prof[8]], n, 'paint')
    if lod < 2:
        for sg in (-1, 1):
            a = math.radians(25 * sg)
            p0 = (0.0, 0.0, 0.74); p1 = (math.sin(abs(a)) * 0.20, sg * math.cos(a) * 0.20, 0.74)
            tube(A, [p0, p1], 0.065, 8 if lod == 0 else 5, 'lgrey', caps=True)
        cyl(A, 0.02, 0.0, 0.02, 0.02, 0.95, 0.975, 6, 'yellow', top=True)
    hyd_plate(A, lod, 'hydno_red', 0.118, 0.86, w=0.08)
    return {'main': A}


# ---------------------------------------------------------------- traffic signals (photos 23-25)
def signal_head(A, lod, f0, s0, hb, n=3, lens=0.10, cols=('lens_r', 'lens_y', 'lens_g'), arrows=None, figures=None, board=True):
    """black housing on a black backboard with a white rim (photo 24); lens faces +f; arrows / figures: per aspect"""
    W, D, P = 0.30, 0.20, 0.30
    Ht = n * P + 0.04
    bw, bh = 0.10, 0.08
    if board:
        if lod < 2:
            bx(A, f0 - D - 0.015, f0 - D, s0 - W / 2 - bw, s0 + W / 2 + bw, hb - bh, hb + Ht + bh, 'white', skip='' if lod == 0 else '-x')
        poly(A, [(f0 - D + 0.001, s0 - W / 2 - bw + 0.03, hb - bh + 0.03), (f0 - D + 0.001, s0 + W / 2 + bw - 0.03, hb - bh + 0.03),
                 (f0 - D + 0.001, s0 + W / 2 + bw - 0.03, hb + Ht + bh - 0.03), (f0 - D + 0.001, s0 - W / 2 - bw + 0.03, hb + Ht + bh - 0.03)], 'black', (1, 0, 0))
        if lod == 2:
            poly(A, [(f0 - D - 0.002, s0 - W / 2 - bw, hb - bh), (f0 - D - 0.002, s0 + W / 2 + bw, hb - bh),
                     (f0 - D - 0.002, s0 + W / 2 + bw, hb + Ht + bh), (f0 - D - 0.002, s0 - W / 2 - bw, hb + Ht + bh)], 'white', (1, 0, 0))
    if lod == 2:
        poly(A, [(f0, s0 - W / 2, hb), (f0, s0 + W / 2, hb), (f0, s0 + W / 2, hb + Ht), (f0, s0 - W / 2, hb + Ht)], 'black', (1, 0, 0))
        return
    cbox(A, f0 - D, f0, s0 - W / 2, s0 + W / 2, hb, hb + Ht, 'black', 0.01 if lod == 0 else 0, lod)
    for i in range(n):
        hc = hb + Ht - 0.02 - P * (i + 0.5)
        sym = (arrows or [None] * n)[i] or (figures or [None] * n)[i]
        poly(A, [(f0 + 0.004, s0 + x, hc + y) for x, y in ngon(16 if lod == 0 else 8, lens)], 'iron' if sym else cols[i], (1, 0, 0))
        if sym:
            for pg in SYMBOLS[sym]:
                poly(A, [(f0 + 0.006, s0 + x * lens, hc + y * lens) for x, y in pg], cols[i], (1, 0, 0))
        if lod == 1:
            poly(A, [(f0, s0 - lens - 0.02, hc + lens + 0.02), (f0, s0 + lens + 0.02, hc + lens + 0.02), (f0 + 0.16, s0 + lens + 0.02, hc + lens + 0.02), (f0 + 0.16, s0 - lens - 0.02, hc + lens + 0.02)], 'black', (0, 0, 1))
        if lod == 0:   # visor: 3/4 tube over the lens
            m = 6; R = lens + 0.022
            prof = [(R * math.cos(math.radians(-30 + 240 * k / m)), R * math.sin(math.radians(-30 + 240 * k / m))) for k in range(m + 1)]
            sweep(A, prof, lambda u, v, t, hc=hc: (f0 + t, s0 + u, hc + v), [0.0, 0.16], 'black', lambda u, v, t, du, dv: (0, u, v))


# unit lens symbols (lens radius 1): turn / straight arrows, pedestrian figures (standing / walking)
_ARW = [(-0.16, -0.62), (0.16, -0.62), (0.16, 0.12), (0.46, 0.12), (0.0, 0.66), (-0.46, 0.12), (-0.16, 0.12)]
SYMBOLS = {
    'up': [_ARW],
    'left': [[(-y, x) for x, y in _ARW]],
    'right': [[(y, -x) for x, y in _ARW]],
    'stand': [ngon(6, 0.14, 0.0, 0.58), [(-0.20, 0.38), (0.20, 0.38), (0.22, -0.10), (0.12, -0.10), (0.10, -0.62), (-0.10, -0.62), (-0.12, -0.10), (-0.22, -0.10)]],
    'walk': [ngon(6, 0.14, 0.05, 0.58), [(-0.10, 0.40), (0.16, 0.40), (0.30, 0.02), (0.20, -0.02), (0.10, 0.20), (0.06, -0.10), (0.30, -0.60), (0.18, -0.64),
                                         (-0.02, -0.22), (-0.22, -0.62), (-0.34, -0.58), (-0.10, -0.06), (-0.12, 0.18), (-0.26, 0.00), (-0.34, 0.06)]],
}


def ped_head(A, lod, f0, s0, hb):
    """Swiss pedestrian signal: 3 aspects (red standing, amber walking, green walking), white-rimmed board"""
    signal_head(A, lod, f0, s0, hb, n=3, lens=0.085, figures=['stand', 'walk', 'walk'])


def push_button(A, lod, f, s, h, nrm=(1, 0)):
    if lod == 2:
        return
    cbox(A, f - 0.04, f + 0.04, s - 0.06, s + 0.06, h - 0.10, h + 0.10, 'paint', 0.008 if lod == 0 else 0, lod)
    if lod == 0:
        poly(A, [(f + 0.0405, s - 0.03, h - 0.02), (f + 0.0405, s + 0.03, h - 0.02), (f + 0.0405, s, h + 0.04)], 'yellow', (1, 0, 0))


def acoustic_dome(A, lod, x, y, h):
    """yellow acoustic / tactile unit for blind pedestrians on the pole top (photo 23)"""
    n = {0: 10, 1: 6, 2: 4}[lod]
    lathe(A, [(0.07, h), (0.07, h + 0.05), (0.055, h + 0.10), (0.03, h + 0.13), (0.0001, h + 0.14)] if lod < 2 else [(0.07, h), (0.0001, h + 0.14)], n, 'yellow', centre=(x, y, 0))


def signal_pole(lod):
    """light grey pole 3.3 m: vehicle head facing +f (bottom 2.40 m), pedestrian head facing +s, push button, yellow dome"""
    A = SAcc(); H = 3.35
    pole(A, lod, 0.057, 0.057, H, 'lgrey', cap=False)
    signal_head(A, lod, 0.29, 0.0, 2.40)
    if lod < 2:
        bx(A, 0.05, 0.09, -0.04, 0.04, 2.6, 3.1, 'lgrey')
    # pedestrian head across the road (+s), rotated: build in a temp acc and swap axes
    T = SAcc(); ped_head(T, lod, 0.26, 0.0, 2.05)
    A.extend(_rot_acc(T, 90))
    push_button(A, lod, 0.10, 0.0, 1.05)
    acoustic_dome(A, lod, 0, 0, H)
    return {'main': A}


def signal_ped(lod):
    """2.5 m light grey pedestrian pole: head facing +f, push button, acoustic dome on top (photo 23 left)"""
    A = SAcc(); H = 2.55
    pole(A, lod, 0.045, 0.045, H, 'lgrey', cap=False)
    ped_head(A, lod, 0.24, 0.0, 1.40)
    push_button(A, lod, 0.085, 0.0, 1.05)
    acoustic_dome(A, lod, 0, 0, H)
    return {'main': A}


def _rot_acc(T, deg):
    a = math.radians(deg); c, s = math.cos(a), math.sin(a)
    o = SAcc(); o.v = [(x * c - y * s, x * s + y * c, z) for x, y, z in T.v]; o.f = list(T.f); o.uv = list(T.uv); return o


def signal_mast(lod):
    """light grey mast 6.8 m + grey box-section arm over the road (-s) carrying heads over the lanes (photo 25):
    head 1 at s = -2.0 (rigid near zone), heads 2 + 3 (left-turn arrows) at s = -5.0 / -5.6 (move with the arm slice)"""
    A = SAcc(); H = 6.8; ARM = 6.5; ha = 5.45
    pole(A, lod, 0.11, 0.09, H, 'lgrey', cap=lod < 2)
    if lod < 2:
        bx(A, -0.08, 0.08, -ARM, -0.05, ha - 0.09, ha + 0.09, 'lgrey', skip='' if lod == 0 else '+y')
        if lod == 0:   # gusset plate and end cap
            K.hull(A, [(-0.006, -0.08, ha - 0.6), (-0.006, -0.08, ha), (-0.006, -0.9, ha), (0.006, -0.08, ha - 0.6), (0.006, -0.08, ha), (0.006, -0.9, ha)], 'lgrey')
    else:
        poly(A, [(0, 0, ha - 0.09), (0, -ARM, ha - 0.09), (0, -ARM, ha + 0.09), (0, 0, ha + 0.09)], 'lgrey', (1, 0, 0))
    # heads stand on the arm (bottom 4.45 m incl. board: SSV 4.50-5.50 for the housing)
    hb = ha + 0.09 + 0.10
    for s, arr in ((-2.0, None), (-5.0, None), (-6.0, ['left', 'left', 'left'])):
        signal_head(A, lod, 0.30, s, hb - 1.05, arrows=arr)
        if lod < 2:
            bx(A, 0.05, 0.10, s - 0.04, s + 0.04, hb - 0.14, ha + 0.09, 'lgrey')
    signal_head(A, lod, 0.30, 0.0, 2.40)              # repeater on the pole
    return {'main': A}


# ---------------------------------------------------------------- street lamps (photos 26-29)
def lamp_led(lod):
    """(a) tall slim tapered grey pole 9 m, flat rectangular LED head on a short upward-bent arm over the road (-s)"""
    A = SAcc(); H = 9.0
    pole(A, lod, 0.075, 0.042, H - 0.25, 'galv', cap=False)
    if lod == 0:
        cyl(A, 0, 0, 0.09, 0.09, 0, 0.35, 8, 'galv', top=True)
    arm = [(0, 0, H - 0.6), (0, -0.05, H - 0.25), (0, -0.30, H - 0.05), (0, -0.70, H + 0.04)]
    if lod < 2:
        tube(A, arm if lod == 0 else [arm[0], arm[2], arm[3]], 0.032, 6 if lod == 0 else 4, 'galv')
    else:
        poly(A, [(0, 0, H - 0.6), (0, -0.7, H), (0, -0.7, H + 0.06), (0, 0, H - 0.5)], 'galv', (1, 0, 0))
    tl = math.radians(10)

    def hp(f, s, h):   # head-local -> part (pivot at the arm end), tilted 10 deg up
        return (f, -0.70 + s * math.cos(tl), H + 0.04 + h - s * math.sin(tl))
    pts = [hp(f, s, h) for f in (-0.14, 0.14) for s in (0.0, -0.62) for h in (-0.045, 0.03)]
    if lod == 0:
        pts += [hp(f * 0.85, s, 0.045) for f in (-0.14, 0.14) for s in (-0.04, -0.58)]
    K.hull(A, pts, 'lgrey')
    poly(A, [hp(-0.11, -0.05, -0.047), hp(0.11, -0.05, -0.047), hp(0.11, -0.56, -0.047), hp(-0.11, -0.56, -0.047)], 'lamp', (0, 0, -1))
    return {'main': A}


def lamp_village(lod):
    """(b) village lamp: straight galvanised pole 6 m, flat oval head on a short angled neck (photo 28);
    sign brackets at 2.2-3.0 m (attach 'signs')"""
    A = SAcc(); H = 6.0
    pole(A, lod, 0.054, 0.054, H, 'galv', cap=False)
    if lod < 2:
        tube(A, [(0, 0, H - 0.05), (0, -0.10, H + 0.10), (0, -0.22, H + 0.16)], 0.03, 6 if lod == 0 else 4, 'galv')
    tl = math.radians(15)
    n = {0: 12, 1: 8, 2: 6}[lod]

    def hp(u, v, w):    # u along the neck direction (-s), v across (f), w up; tilted up by tl
        return (v, -0.22 - u * math.cos(tl), H + 0.16 + w + u * math.sin(tl))
    ell = [(0.26 + 0.26 * math.cos(2 * math.pi * k / n), 0.17 * math.sin(2 * math.pi * k / n)) for k in range(n)]
    pts = [hp(u, v, -0.035) for u, v in ell] + [hp(u, v * 0.9, 0.045) for u, v in [(0.26 + 0.22 * math.cos(2 * math.pi * k / n), 0.15 * math.sin(2 * math.pi * k / n)) for k in range(n)]]
    K.hull(A, pts, 'lgrey')
    poly(A, [hp(0.26 + 0.20 * math.cos(2 * math.pi * k / n), 0.12 * math.sin(2 * math.pi * k / n), -0.037) for k in range(n)], 'lamp', (0, 0, -1))
    return {'main': A}


def lamp_box(lod):
    """(c) older square box lantern on a galvanised pole 6 m (photo 29): truncated pyramid head, glass underneath"""
    A = SAcc(); H = 6.0
    pole(A, lod, 0.06, 0.045, H, 'galv', cap=False)
    tl = math.radians(5)
    top = [(f, s, H + 0.20) for f in (-0.20, 0.20) for s in (-0.30, 0.18)]
    bot = [(f, s, H + 0.03) for f in (-0.14, 0.14) for s in (-0.20, 0.10)]
    K.hull(A, top + bot + ([(f, s, H + 0.235) for f in (-0.16, 0.16) for s in (-0.25, 0.13)] if lod == 0 else []), 'grey')
    poly(A, [(-0.13, -0.19, H + 0.028), (0.13, -0.19, H + 0.028), (0.13, 0.09, H + 0.028), (-0.13, 0.09, H + 0.028)], 'lamp', (0, 0, -1))
    if lod == 0:
        cyl(A, 0, 0, 0.055, 0.05, H - 0.02, H + 0.04, 8, 'galv', top=False)
    return {'main': A}


# ---------------------------------------------------------------- bins and Robidog (photos 30-33)
def dshape(R, depth, n_arc):
    """D-shaped section (f, s): flat back at f = -depth / 2, semicircular front of radius R"""
    pts = [(-depth / 2, -R), (depth / 2 - R, -R)]
    pts += [(depth / 2 - R + R * math.cos(a), R * math.sin(a)) for a in np.linspace(-math.pi / 2, math.pi / 2, n_arc + 1)[1:-1]]
    pts += [(depth / 2 - R, R), (-depth / 2, R)]
    return pts


def steel_bin(sec_fn, H, lod, slots=True):
    A = SAcc()
    sec = sec_fn(lod)
    m = len(sec)
    bands = [(0.0, 0.09, 'paint', 0.985), (0.09, H - 0.19, 'steel', 1.0), (H - 0.19, H - 0.175, 'iron', 0.985), (H - 0.175, H, 'steel', 1.0)]
    if lod == 2:
        bands = [(0.0, H, 'steel', 1.0)]
    elif lod == 1:
        bands = [(0.0, 0.09, 'paint', 0.985), (0.09, H, 'steel', 1.0)]
    for h0, h1, mat, k in bands:
        ring0 = [A.vert((x * k, y * k, h0)) for x, y in sec]; ring1 = [A.vert((x * k, y * k, h1)) for x, y in sec]
        for i in range(m):
            j = (i + 1) % m
            q = [ring0[i], ring0[j], ring1[j], ring1[i]]
            pts = [A.v[t] for t in q]; nn = _newell(pts); mx = (sec[i][0] + sec[j][0]) / 2; my = (sec[i][1] + sec[j][1]) / 2
            if nn[0] * mx + nn[1] * my < 0:
                q = q[::-1]
            A.face(q, mat, True, None)
    poly(A, [(x, y, H) for x, y in sec], 'steel', (0, 0, 1))
    if slots and lod < 2:   # two dark openings facing +f: one in the top band, one in the body
        front = [p for p in sec if p[0] > max(q[0] for q in sec) - 0.5 * (max(q[1] for q in sec))]
        for (h0, h1) in ((H - 0.15, H - 0.05), (H - 0.36, H - 0.24)):
            ang = [p for p in sec if p[0] > 0 and abs(p[1]) < 0.62 * max(q[1] for q in sec)]
            ang.sort(key=lambda p: p[1])
            for a, b in zip(ang[:-1], ang[1:]):
                d = 1.006
                poly(A, [(a[0] * d, a[1] * d, h0), (b[0] * d, b[1] * d, h0), (b[0] * d, b[1] * d, h1), (a[0] * d, a[1] * d, h1)], 'iron', ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0))
    return {'main': A}


def bin_steel(lod):
    """default village / town bin (photos 31, 33): brushed stainless D-shape 0.46 x 0.40, 1.05 m, anthracite base ring,
    two dark slots one above the other (upper one in a separate top band); no crest"""
    return steel_bin(lambda l: dshape(0.23, 0.40, {0: 10, 1: 6, 2: 4}[l]), 1.05, lod)


def bin_steel_slim(lod):
    """slim round stainless bin (photo 32): diameter 0.28, 1.0 m"""
    return steel_bin(lambda l: ngon({0: 14, 1: 8, 2: 5}[l], 0.14, phase=0.0), 1.00, lod)


def waste_bin(lod):
    """rural / park bin (v1): green 35 l bin on an anthracite post, rain hood"""
    A = SAcc(); n = {0: 10, 1: 6, 2: 4}[lod]
    if lod < 2:
        bx(A, -0.27, -0.22, -0.025, 0.025, 0, 1.12, 'paint', skip='-z')
    else:
        poly(A, [(-0.245, -0.025, 0), (-0.245, 0.025, 0), (-0.245, 0.025, 1.12), (-0.245, -0.025, 1.12)], 'paint', (1, 0, 0))
    cyl(A, 0, 0, 0.19, 0.19, 0.45, 0.95, n, 'green', top=False, bottom=lod < 2)
    lathe(A, [(0.205, 0.95), (0.205, 1.0), (0.12, 1.08), (0.0001, 1.10)] if lod == 0 else [(0.205, 0.95), (0.0001, 1.10)], n, 'green')
    return {'main': A}


def robidog(lod):
    """Robidog (photo 30): green box bin 0.42 x 0.55 on a square green post, lid, dark opening at the top front,
    bag dispenser on top, dog pictogram on the front (no wordmark)"""
    A = SAcc(); f0, f1 = -0.13, 0.13; W = 0.21; h0, h1 = 0.45, 1.00
    bx(A, -0.035, 0.035, -0.035, 0.035, 0, h0 + 0.02, 'rgreen', skip='-z')
    cbox(A, f0, f1, -W, W, h0, h1, 'rgreen', 0.012 if lod == 0 else 0, lod)
    FW, FH = FACE['robidog_front']
    o = [(-W + 0.01, h0 + 0.01), (W - 0.01, h0 + 0.01), (W - 0.01, h1 - 0.01), (-W + 0.01, h1 - 0.01)]
    cbox(A, -0.07, 0.07, -0.09, 0.09, h1 + (0.03 if lod < 2 else 0.0), h1 + 0.25, 'rgreen', 0.008 if lod == 0 else 0, lod)    # bag dispenser on top
    poly(A, [(f1 + 0.001, s, h) for s, h in o], 'face', (1, 0, 0), uv=[face_uv('robidog_front', s * FW / (2 * W), (h - (h0 + h1) / 2) * FH / (h1 - h0)) for s, h in o])
    if lod < 2:
        cbox(A, f0 - 0.01, f1 + 0.02, -W - 0.01, W + 0.01, h1, h1 + 0.03, 'rgreen', 0.006 if lod == 0 else 0, lod)    # lid
        poly(A, [(f1 + 0.002, -0.12, h1 - 0.17), (f1 + 0.002, 0.12, h1 - 0.17), (f1 + 0.002, 0.12, h1 - 0.06), (f1 + 0.002, -0.12, h1 - 0.06)], 'iron', (1, 0, 0))
        poly(A, [(0.0705, -0.05, h1 + 0.06), (0.0705, 0.05, h1 + 0.06), (0.0705, 0.05, h1 + 0.10), (0.0705, -0.05, h1 + 0.10)], 'iron', (1, 0, 0))
        if lod == 0:   # a bag hanging out of the dispenser
            poly(A, [(0.072, -0.03, h1 + 0.02), (0.072, 0.03, h1 + 0.02), (0.075, 0.035, h1 + 0.065), (0.075, -0.035, h1 + 0.065)], 'iron', (1, 0, 0.1))
    return {'main': A}


# ---------------------------------------------------------------- easter eggs: voting day sign, anti-litter field sign
def vote_sign(lod):
    """'Heute Abstimmung' (photo 34): 0.90 x 1.20 white plate on one galvanised post, bottom edge 1.0 m"""
    A = SAcc(); W, H = FACE['vote']; hb = 1.0
    pole(A, lod, 0.038, 0.038, hb + H - 0.05, 'galv')
    plate(A, lod, 'vote', [(-W / 2, -H / 2), (W / 2, -H / 2), (W / 2, H / 2), (-W / 2, H / 2)], 0.08, hb + H / 2, 0.0, thick=0.02)
    clamps(A, lod, (hb + 0.2, hb + H - 0.2), 0.06, r=0.038, W=0.3)
    return {'main': A}


def litter_sign(lod):
    """'Abfall macht mich krank!' farmers' field sign (photo 35, own artwork): 1.0 x 1.4 on two wooden stakes"""
    A = SAcc(); W, H = FACE['litter']; hb = 0.40
    for s in (-0.35, 0.35):
        bx(A, -0.08, -0.03, s - 0.025, s + 0.025, 0, hb + H - 0.1, 'wood', skip='-z')
    plate(A, lod, 'litter', [(-W / 2, -H / 2), (W / 2, -H / 2), (W / 2, H / 2), (-W / 2, H / 2)], 0.0, hb + H / 2, 0.0, thick=0.02)
    return {'main': A}


# ===================================================================== contract data
FIX = {'mode': 'fixed'}
SINGLE = {'mode': 'single'}
SC = lambda D, param: {'mode': 'scale', 'default': D, 'param': param}
SL = lambda lo, hi, D, param, origin='min': {'mode': 'slice', 'lo': lo, 'hi': hi, 'default': D, 'origin': origin, 'param': param}
TILE = lambda L, m0, m1, lo=0.0: {'mode': 'tile', 'L': L, 'min': m0, 'max': m1, 'lo': lo}
PT, RUN = 'point', 'run'


def P_(build, fam, frame='point', a=SINGLE, s=FIX, h=FIX, cull=400, ctx='ground', note='', osm='', attach=None, ld=None):
    return dict(build=build, fam=fam, frame=frame, a=a, s=s, h=h, cull=cull, ctx=ctx, note=note, osm=osm, attach=attach or {}, ld=ld)


PARTS = {
    # --- 1. road edge
    'delineator': P_(delineator, 'edge', cull=350, note='Leitpfosten 1.0 m: front (+f) one white vertical rectangular reflector, back (-f) two white round reflectors (SSV Art. 82.3); road on -s', osm='rule: rural roads, every 50 m (closer in bends)'),
    'delineator_rail': P_(delineator_rail, 'edge', cull=300, ctx='none', note='reflector cap clipped on a guardrail post; origin = post top (h = 0.74 m above ground)', osm='every 2nd-4th guardrail post (= every ~8 m in bends, 50 m on straights)'),
    'snow_pole': P_(snow_pole, 'edge', h=SC(2.5, 'H'), cull=450, note='Schneestange Ø 40 mm, orange, black cap, white band; H 2.0-3.5 m', osm='rule: roads above 1000 m'),
    'guardrail': P_(guardrail, 'edge', RUN, a=TILE(2.0, 1.6, 2.4, 0.10), cull=500, ctx='run', note='galvanised W-beam (top 0.75 m) on a Sigma post at a = 0..0.1 with spacer; rail faces +s (traffic); 5 rings / module so it bends', osm='barrier=guard_rail; rule: outside of bends above a drop'),
    'guardrail_end': P_(guardrail_end, 'edge', RUN, cull=500, ctx='ground', note='4 m sloped end: rail from the ground (a = 0) up to 0.75 m at a = 4, flared 0.6 m away from the road; continue with guardrail at a = 4', osm='start and end of every guardrail run ausserorts (mirror at the end)'),
    'guardrail_cap': P_(guardrail_cap, 'edge', RUN, cull=400, ctx='ground', note='rounded end: the rail curls 90 deg away from the road (R 0.3 m) at a = 0', osm='run ends innerorts / at driveways'),
    'guardrail_wood': P_(guardrail_wood, 'edge', RUN, a=TILE(2.0, 1.6, 2.4, 0.08), cull=500, ctx='run', note='Holzleitschranke: half-round timber on a steel rail, timber post at a = 0 (centre), top 0.76 m', osm='rule: scenic mountain roads (instead of guardrail)'),
    'wehrstein': P_(wehrstein, 'edge', cull=350, note='granite guard stone 0.30 x 0.25 x 0.65 m with a white-painted top', osm='rule: old pass / mountain roads above a drop, every 2.5-3 m'),
    'bollard_steel': P_(bollard_steel, 'edge', cull=250, note='anthracite steel bollard Ø 0.12 m, 0.9 m, reflective band', osm='barrier=bollard (innerorts)'),
    'bollard_stone': P_(bollard_stone, 'edge', cull=250, note='granite bollard 0.25 m square, 0.6 m', osm='barrier=bollard + material=stone, old towns'),
    'island_post': P_(island_post, 'edge', cull=350, note='Inselpfosten 0.85 m, black-yellow stripes, 2.33 keep-right disc Ø 40 cm on top facing +f', osm='traffic islands: crossing=traffic_island, traffic_calming=island, highway=crossing + crossing:island=yes'),
    'kerb_granite': P_(kerb_granite, 'edge', RUN, a=TILE(1.0, 0.8, 1.25), cull=150, ctx='run', note='granite kerb, 0.12 m reveal; traffic face at s = 0, kerb body at s -0.15..0', osm='kerb=raised / sidewalk edges (the roads layer draws the kerb face already)'),
    # --- 2. bus stops
    'bus_stop': P_(bus_stop('post'), 'bus', cull=450, note='PostAuto-style stop (photos 15, 16): bent stainless tube frame (Ø 60 mm) up from the pole, over the top and down; 0.64 x 0.50 three-band plate (yellow header with plain "PostAuto", white name band, yellow line / destination band) double-sided, hung toward the road (-s), bottom 2.25 m; node timetable: yellow case at 0.95-1.65 m facing +s', osm='highway=bus_stop / public_transport=platform + bus=yes; operator PostAuto or rural',
                   attach={'name': {'f': [0.0125, -0.0125], 's': -0.37, 'h': 2.51, 'w': 0.58, 'hgt': 0.16, 'face': 'signface.busstop_plate (nameBand), line + destination in the lower band'}}),
    'bus_stop_blue': P_(bus_stop('blue'), 'bus', cull=450, note='as bus_stop with the blue operator strip (urban / other operators), grey timetable case', osm='highway=bus_stop with operator != PostAuto',
                        attach={'name': {'f': [0.0125, -0.0125], 's': -0.37, 'h': 2.51, 'w': 0.58, 'hgt': 0.16}}),
    'shelter_red': P_(shelter_red, 'bus', cull=500, note='small red rural cabin 1.9 x 1.25 x 2.2 m (photo 26): glazed upper walls, door opening on the front right, flat roof', osm='shelter=yes ausserorts below 900 m (by seed with shelter_wood)'),
    'shelter_glass': P_(shelter_glass, 'bus', cull=500, note='3.2 x 1.5 x 2.5 m, open toward the road (s = 0 front edge, back wall at s = 1.5); glass is transparent (opacity 0.25)', osm='shelter=yes innerorts / below 900 m'),
    'shelter_wood': P_(shelter_wood, 'bus', cull=500, note='rural timber shelter 3.2 x 1.7 m, mono-pitch Eternit roof falling to the back', osm='shelter=yes ausserorts or above 900 m'),
    # --- 3. lighting
    'lamp_led': P_(lamp_led, 'light', cull=800, note='(a) 9 m slim tapered galvanised pole, short upward-bent arm, flat rectangular LED head 0.62 x 0.28 tilted 10 deg (photo 27): the common road lamp', osm='highway=street_lamp on main roads / lit=yes rule along primary-secondary', attach={'light': {'f': 0, 's': -1.0, 'h': 9.02}}),
    'lamp_village': P_(lamp_village, 'light', cull=700, note='(b) 6 m straight galvanised pole, flat oval head on a short angled neck (photo 28); direction / street-name plates clamp on at 2.2-3.0 m', osm='highway=street_lamp innerorts (residential, village streets)',
                       attach={'light': {'f': 0, 's': -0.48, 'h': 6.15}, 'signs': {'h': [2.9, 2.62, 2.34], 'poleR': 0.054, 'note': 'business_* / streetname_* plates: origin at pole axis, f offset = poleR + 0.02'}}),
    'lamp_box': P_(lamp_box, 'light', cull=700, note='(c) older square box lantern on a galvanised pole 6 m (photo 29)', osm='highway=street_lamp, older quarters (by seed 25 % innerorts)', attach={'light': {'f': 0, 's': -0.05, 'h': 6.02}}),
    'lamp_wood': P_(lamp_wood, 'light', cull=700, note='7.5 m wooden pole, curved arm 1.2 m, green enamel dish (light at 6.8 m)', osm='highway=street_lamp / lit=yes ausserorts, hamlets', attach={'light': {'f': 0, 's': -1.22, 'h': 6.79}}),
    'lamp_conc': P_(lamp_conc, 'light', cull=700, note='7 m tapered concrete pole + the same head', osm='as lamp_wood (by seed)', attach={'light': {'f': 0, 's': -1.22, 'h': 6.59}}),
    'lamp_span': P_(lamp_span, 'light', cull=500, ctx='none', note='pendant luminaire; origin = hook on the span wire (h = 0), light 0.6 m below', osm='lamp_mount=wire / suspended; rule: old towns, streets < 8 m between facades', attach={'light': {'f': 0, 's': 0, 'h': -0.62}}),
    'span_wire': P_(span_wire, 'light', RUN, a=SC(10.0, 'L'), cull=300, ctx='walls', note='cable from facade to facade, 0.25 m sag (h fixed), wall plates at both ends; hook the lamp at a = L/2, h = -0.25', osm='with lamp_span'),
    # --- 4. traffic control
    'signal_pole': P_(signal_pole, 'signal', cull=600, note='light grey pole Ø 114 mm 3.35 m: vehicle head (black housing, black board with white rim, visors) facing +f, bottom 2.40 m (SSV 2.35-3.50); pedestrian head (figures) facing +s; push button; yellow acoustic dome on top', osm='highway=traffic_signals (one per approach, right side)',
                      attach={'lens': {'r': [0.294, 0, 3.12], 'y': [0.294, 0, 2.82], 'g': [0.294, 0, 2.52]}, 'states': 'emissive per lens material lens_r / lens_y / lens_g (app phase); dark lens = emissive 0'}),
    'signal_ped': P_(signal_ped, 'signal', cull=500, note='2.55 m light grey pedestrian pole: 3-aspect head with standing / walking figures (red, amber, green) facing +f, push button, acoustic dome', osm='highway=traffic_signals + crossing=traffic_signals (both kerbs)'),
    'signal_mast': P_(signal_mast, 'signal', s=SL(-4.4, -3.0, 6.5, 'arm', 'max'), cull=800, note='light grey mast 6.8 m + grey box-section arm (0.16 m) over the road (-s) at 5.45 m: heads standing on the arm at s = -2.0 and s = -5.0 / -6.0 (- (arm - 6.5)), the outer one with left-turn arrow lenses; repeater on the pole', osm='traffic_signals on primary / multi-lane approaches',
                      attach={'heads': {'s': [-2.0, -5.0, -6.0], 'moves': [False, True, True], 'arrows': [None, None, 'left']}}),
    'sign_post': P_(sign_post, 'sign', h=SL(0.5, 2.8, 2.9, 'H'), cull=400, note='pole Ø 60 mm, cap; plates clamp on at their centre height', osm='carries sign_* plates'),
    'ortstafel_main': P_(ortstafel('town_main'), 'sign', s=SL(-0.2, 0.2, 1.0, 'L', 'centre'), cull=500, note='4.27 / 4.28 on main roads: white on blue, H 0.60, width made to measure (slice L, default 1.0), two posts, blank face (both sides)', osm='traffic_sign=city_limit / CH:4.27; rule: main road crosses into the built-up area',
                         attach={'face': {'family': 'ortstafel', 'kind': 'main', 'f': [F_PLATE, F_PLATE - 0.025], 'rect': [-0.5, 1.7, 0.5, 2.3], 'cell': 'town_main',
                                  'uv': 'planar over rect after the L slice (back face mirrored)', 'layout': 'signface.ortstafel (plate width made to measure: L from the layout)'}}),
    'ortstafel_minor': P_(ortstafel('town_minor'), 'sign', s=SL(-0.2, 0.2, 1.0, 'L', 'centre'), cull=500, note='4.29 / 4.30 on minor roads: black on white', osm='as ortstafel_main on minor roads',
                          attach={'face': {'family': 'ortstafel', 'kind': 'minor', 'f': [F_PLATE, F_PLATE - 0.025], 'rect': [-0.5, 1.7, 0.5, 2.3], 'cell': 'town_minor',
                                  'uv': 'planar over rect after the L slice (back face mirrored)', 'layout': 'signface.ortstafel (plate width made to measure: L from the layout)'}}),
    'crossing_box': P_(crossing_box, 'sign', cull=500, note='lit 4.11 box 0.55 x 0.75 on a pole, both faces', osm='highway=crossing + crossing=marked/zebra on main roads (lit)'),
    'mirror': P_(mirror, 'sign', cull=350, note='convex traffic mirror Ø 0.6 m, red-white frame, centre 2.6 m, faces +f', osm='highway=traffic_mirror; rule: blind exits'),
    # --- 5. Swiss extras
    'hike_post': P_(hike_post, 'hike', cull=400, note='hiking signpost: galvanised pole Ø 76 mm 2.7 m, white cap, location plate (blank) at the top', osm='information=guidepost + hiking=yes',
                    attach={'arrows': {'top': 2.43, 'pitch': 0.17, 'max': 6, 'note': 'arrow parts at h = top - k * pitch, yaw = trail direction'}, 'name': {'h': 2.58, 'w': 0.36, 'hgt': 0.05}}),
    'hike_arrow': P_(hike_arrow('hike'), 'hike', cull=300, ctx='pole', note='yellow arrow 0.60 x 0.15; origin on the pole axis at mid height, points +f', osm='per trail leaving the guidepost: sac_scale hiking or none'),
    'hike_arrow_mtn': P_(hike_arrow('hike_mtn'), 'hike', cull=300, ctx='pole', note='mountain trail: white-red-white tip', osm='sac_scale=mountain_hiking / demanding_mountain_hiking'),
    'hike_arrow_alp': P_(hike_arrow('hike_alp'), 'hike', cull=300, ctx='pole', note='alpine route: blue-white-blue tip', osm='sac_scale=alpine_hiking and above'),
    'fountain_stone': P_(fountain_stone, 'extra', cull=500, note='Dorfbrunnen: granite trough 2.2 x 0.9 x 0.75 m, Brunnenstock at -f with two brass spouts toward +f, water at 0.62 m', osm='amenity=fountain / drinking_water innerorts'),
    'fountain_wood': P_(fountain_wood, 'extra', cull=450, note='alpine log trough 3.0 m on two sleepers, spout post at -f', osm='amenity=drinking_water / fountain ausserorts, man_made=water_tap on alps'),
    'letterbox': P_(letterbox, 'extra', cull=300, note='Swiss Post box on a grey post (photo 18): rounded yellow box 0.46 x 0.60 x 0.30, slot hood, info panel, plain "DIE POST"; slot faces +f', osm='amenity=post_box (default)'),
    'letterbox_tall': P_(letterbox_tall, 'extra', cull=300, note='freestanding Swiss Post box 0.48 x 1.20 x 0.40 (photo 19)', osm='amenity=post_box + post_box:type=pillar, or at post offices / stations'),
    'hydrant_classic': P_(hydrant_classic, 'extra', cull=250, note='Ueberflurhydrant 0.93 m: galvanised foot, grey body, yellow band, red cap, side outlets, red number plate facing +f (= the road)', osm='emergency=fire_hydrant (+ fire_hydrant:type=pillar); rule below'),
    'hydrant_blue': P_(hydrant_blue, 'extra', cull=250, note='modern curved blue hydrant 1.07 m (photo 21), outlet disc and number plate toward +f', osm='as hydrant_classic (seeded variant)'),
    'hydrant_dark': P_(hydrant_dark, 'extra', cull=250, note='modern anthracite hydrant 0.98 m (photo 22): grey side outlets, red number plate', osm='as hydrant_classic (seeded variant)'),
    'fence_rail': P_(fence_rail, 'extra', RUN, a=TILE(2.0, 1.6, 2.5, 0.12), cull=350, ctx='run', note='round post at a = 0..0.12, two split rails on +s', osm='barrier=fence + fence_type=wood/split_rail/rails'),
    'fence_diag': P_(fence_diag, 'extra', RUN, a=TILE(1.0, 0.8, 1.25, 0.0), cull=350, ctx='run', note='Schräghag: stakes leaning 45 deg in +a, paired posts at a = 0, tie rail', osm='barrier=fence on alpine pasture (rule: by seed, above 900 m)'),
    'gate_wood': P_(gate_wood, 'extra', RUN, a=SL(0.5, 2.7, 3.15, 'w'), cull=350, ctx='ground', note='farm gate 3.0 m between two posts (hinge post at a = 0)', osm='barrier=gate (width tag -> w)'),
    'cattle_grid': P_(cattle_grid, 'extra', RUN, a=TILE(1.0, 0.8, 1.25), cull=250, ctx='run', note='Weiderost: run ACROSS the road (a along the road width); bars along a; grid +-1.1 m along the road; pit 0.35 m', osm='barrier=cattle_grid'),
    'flagpole': P_(flagpole, 'extra', cull=900, note='8 m white pole, brass ball, Swiss flag 1.5 x 1.5 m along +s (node flag: wave in the vertex shader about the pole)', osm='man_made=flagpole; rule: hotels, Gemeindehaus, viewpoints'),
    'bench': P_(bench, 'extra', cull=250, note='municipal bench 1.8 m, five slats, anthracite cast frames; sitter looks along +f', osm='amenity=bench (backrest != no) innerorts'),
    'bench_alp': P_(bench_alp, 'extra', cull=250, note='split-log bench on two stumps', osm='amenity=bench ausserorts / backrest=no'),
    'bin_steel': P_(bin_steel, 'extra', cull=250, note='DEFAULT village / town bin (photos 31, 33): brushed stainless D-shape 0.46 x 0.40 x 1.05 m, anthracite base ring, two dark slots facing +f (upper one in the top band), no crest', osm='amenity=waste_basket innerorts'),
    'bin_steel_slim': P_(bin_steel_slim, 'extra', cull=250, note='slim round stainless bin Ø 0.28 x 1.0 m (photo 32)', osm='amenity=waste_basket on narrow pavements / stations (seeded 30 %)'),
    'bin': P_(waste_bin, 'extra', cull=250, note='rural / park bin: green 35 l bin on an anthracite post, rain hood', osm='amenity=waste_basket ausserorts, parks, trailheads'),
    'robidog': P_(robidog, 'extra', cull=250, note='Robidog (photo 30): green box bin on a square post, dark opening, bag dispenser on top, dog pictogram (no wordmark); front +f', osm='vending=excrement_bags / waste=dog_excrement; placement rule in STREET_CONTRACT'),
    'vote_sign': P_(vote_sign, 'event', cull=400, note='"Heute Abstimmung" 0.90 x 1.20 on one galvanised post (photo 34); event-only part (voting Sundays)', osm='easter egg: 1 town in 5, at amenity=townhall|school|community_centre (contract)'),
    'litter_sign': P_(litter_sign, 'event', cull=400, note='"Abfall macht mich krank!" 1.0 x 1.4 farmers\' field sign on two stakes (own cartoon, photo 35 only as the type reference)', osm='rule: 1 in 4 town exits, field side, farmland only (contract)'),
}
for nm, (sh, W, H, ssv, title, stem, mir, osm) in SIGNS.items():
    PARTS[f'sign_{nm}'] = P_(sign_plate(nm), 'sign', cull=400, ctx='pole',
                             note=f'SSV {ssv} {title}, {W * 100:.0f} x {H * 100:.0f} cm; origin on the pole axis at the plate centre, front face at f = {F_PLATE:.3f}; grey back, rails, 2 clamps',
                             osm=osm, attach={'plate': {'w': round(W, 3), 'h': round(H, 3), 'shape': sh, 'ssv': ssv}})


def add_dyn_parts():
    """runtime-text plates; needs the atlas (FACE / LAYOUT) for their sizes"""
    notes = {'wegweiser': ('SSV 4.31 (green) / 4.32 (blue) / 4.33 (white) direction arm; tail clamped to the post (origin on the post axis at plate centre height), arrow toward +s for R / -s for L; length via slice L',
                           'stack on a post / gantry: pitch H + 0.05 m; destinations from OSM destination=* or the road graph (contract)'),
             'streetname': ('street-name plate, double-sided, centred on the pole axis; length classes 0.6 / 0.9 / 1.2 via slice L (centre)',
                            'every named-road junction innerorts, one per entering street; colour per municipality (name_styles.json)'),
             'business': ('business / destination arrow (SSV 4.49 style, photo 36); tail at the pole; classes 0.8 / 1.1 / 1.4 via slice L',
                          'turn-offs from main roads toward named shop / craft / office / tourism=hotel / industrial, max 4 per post'),
             'advance': ('SSV 4.36 (blue) / 4.37 (white) Vorwegweiser on two posts, bottom edge 1.0 m; diagram drawn at runtime (SIGN_LAYOUT advance)',
                         '100-150 m before major junctions of main / secondary roads')}
    for part, (fam, sc, d, n) in DYN.items():
        o, s0, sl, W, H = dyn_geom(part)
        nt, osm = notes[fam]
        s = SL(round(sl[0], 4), round(sl[1], 4), round(W, 4), 'L', sl[2]) if sl else (SC(round(W, 4), 'W') if fam == 'advance' else FIX)
        fdef = {'wegweiser': F_PLATE, 'business': F_PLATE, 'streetname': 0.045, 'advance': 0.12}[fam]
        hc = 1.0 + H / 2 if fam == 'advance' else 0.0
        rect = [round(s0 - W / 2, 4), round(hc - H / 2, 4), round(s0 + W / 2, 4), round(hc + H / 2, 4)]
        PARTS[part] = P_(dyn_plate(part), 'direction', s=s, cull=500 if fam != 'streetname' else 250, ctx='ground' if fam == 'advance' else 'pole',
                         note=f'{nt}; {W:.2f} x {H:.2f} m default', osm=osm,
                         attach={'face': {'family': fam, 'scheme': sc, 'dir': d, 'lines': n, 'cell': part, 'f': [round(fdef, 4)] + ([round(-fdef + 0.012 * 0, 4)] if fam == 'streetname' else []),
                                          'rect': rect, 'uv': 'planar over rect after deformation: u = (s - s0) / (s1 - s0), v = (h - h0) / (h1 - h0) into the face cell (back face of streetname: u mirrored)',
                                          'layout': f'signface.{fam}', 'default': LAYOUT_DYN.get(part)}})


LAYOUT_DYN = {}


# ---------------------------------------------------------------- AO context
def plane(pts, mat='conc'):
    a = SAcc(); a.poly(pts, mat); return a


def shifted(acc, da):
    o = SAcc(); o.v = [(x + da, y, z) for x, y, z in acc.v]; o.f = list(acc.f); o.uv = list(acc.uv); return o


def context_for(name, spec, acc):
    out = []
    ctx = spec['ctx']
    if ctx in ('ground', 'run'):
        out.append(plane([(-8, -8, 0), (8, -8, 0), (8, 8, 0), (-8, 8, 0)]))
    if spec['a'].get('mode') == 'tile':
        L = spec['a']['L']; out += [shifted(acc, L), shifted(acc, -L)]
    if ctx == 'pole':
        p = SAcc(); cyl(p, 0, 0, 0.03, 0.03, -1.5, 1.5, 8, 'galv'); out.append(p)
    if ctx == 'walls':
        out += [plane([(0, -3, -4), (0, 3, -4), (0, 3, 3), (0, -3, 3)]), plane([(10, -3, -4), (10, 3, -4), (10, 3, 3), (10, -3, 3)])]
    return out


def uv_assign(ob, acc):
    """explicit (atlas) UVs where given, else box projection in metres (poles: v along h)"""
    me = ob.data
    uv = me.uv_layers.new(name='UVMap')
    ok = len(me.polygons) == len(acc.uv)
    for pi, p in enumerate(me.polygons):
        e = acc.uv[pi] if ok else None
        if e is not None and len(e) == len(p.loop_indices):
            for li, t in zip(p.loop_indices, e):
                uv.data[li].uv = t
            continue
        n = p.normal; ax = max(range(3), key=lambda i: abs(n[i]))
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            uv.data[li].uv = (co.y, co.z) if ax == 0 else (co.x, co.z) if ax == 1 else (co.x, co.y)


def main():
    import bpy
    t0 = __import__('time').time()
    os.makedirs(OUT, exist_ok=True)
    texdir = os.path.join(OUT, 'tex')
    means = make_textures(texdir)
    J = load_atlas(OUT)
    LAYOUT_DYN.update(J.get('dyn', {}))
    add_dyn_parts()
    import hero_parts
    hero_parts.install(globals())     # hero parts modelled from measured specs (hero_specs/*.json)
    import street_method
    street_method.install(globals())  # method pass on the other parts (signs, ortstafel, shelters, robidog, village lamp)
    K.clear_scene()
    mats = K.materials()
    tris = {p: [0, 0, 0] for p in PARTS}; ntris = {p: {} for p in PARTS}
    nodes = {p: [] for p in PARTS}; bounds = {p: [None, None, None] for p in PARTS}
    for lod in range(3):
        K.clear_scene()
        objs = []
        for pname, spec in PARTS.items():
            accs = spec['build'](lod)
            for nname, acc in accs.items():
                if not acc.f:
                    continue
                hero = spec.get('hero')
                if not hero and lod == 0:     # method pass (2026-12-17): bevel the box-UV faces of every other part
                    MP.bevel(acc, spec.get('bevel', 0.008))
                ob = K.to_object(f'{pname}.{nname}', acc, mats)
                uv_assign(ob, acc)
                if hero:                      # hero method: weld + face-weighted normals before the AO bake
                    K.finish(ob)
                else:
                    MP.finish(ob)
                K.bake_ao(ob, context_for(pname, spec, acc))
                K.edge_light(ob)              # every part now: AO x EDGE_BASE on faces, x 1 on bevels (kit.json edgeLight)
                t = K.tri_count(ob)
                tris[pname][lod] += t; ntris[pname].setdefault(nname, [0, 0, 0])[lod] = t
                objs.append(ob)
                if lod == 0 and nname not in nodes[pname]:
                    nodes[pname].append(nname)
                xs = [v[0] for v in acc.v]; ys = [v[1] for v in acc.v]; zs = [v[2] for v in acc.v]
                bb = bounds[pname][lod] or [[1e9] * 3, [-1e9] * 3]
                bounds[pname][lod] = [[min(bb[0][0], min(xs)), min(bb[0][1], min(ys)), min(bb[0][2], min(zs))],
                                      [max(bb[1][0], max(xs)), max(bb[1][1], max(ys)), max(bb[1][2], max(zs))]]
        K.export_glb(os.path.join(OUT, f'street_lod{lod}.glb'), objs)
        print('LOD', lod, 'done', len(objs), flush=True)

    # no-pop check: LOD bounds vs LOD0 (report the worst deviation per part)
    pop = {}
    for p in PARTS:
        b0 = bounds[p][0]
        pop[p] = round(max(max(abs(bounds[p][l][k][i] - b0[k][i]) for k in range(2) for i in range(3)) for l in (1, 2)), 3)
    kit = {
        'kit': 'swiss-street', 'version': 2, 'contract': 'SCRATCH/swiss/kit/STREET_CONTRACT.md', 'spec': 'SCRATCH/swiss/kit/STREET_SPEC.md',
        'style': 'SCRATCH/swiss/kit/STYLE.md', 'units': 'm', 'generator': 'playground/switzerland/tools/blender/build_street_kit.py',
        'frames': {'point': 'Blender (f, s, h) = glTF (X, Z, Y) with s = -Z: +f (glTF +X) = the face looks toward the traffic it addresses; carriageway on -s (glTF +Z); place with yaw about Y (as streetfurniture.js)',
                   'run': 'a along the run = glTF +X, s = -glTF Z (+ left), h = glTF Y; traffic side +s (glTF -Z): run the right road edge in the driving direction'},
        'uv': 'TEXCOORD_0: metres (box projection) for every material except "face", whose UVs index tex/signs_atlas.png (glTF convention: load the atlas with flipY = false)',
        'aoAttr': 'COLOR_0 (per face corner, linear grey, 1 = open)',
        'ao': {'dist': K.AO_DIST, 'strength': K.AO_STRENGTH, 'floor': K.AO_FLOOR},
        'files': {'combined': 'street_lod{n}.glb', 'nodeName': '{part}.{node}', 'atlas': 'tex/signs_atlas.png'},
        'palette': {k: '#%06x' % v for k, v in PALETTE.items()},
        'materials': {n: {'slot': d[0], 'metallic': d[1], 'roughness': d[2], 'detail': f'tex/{d[3]}_detail.png' if d[3] else None,
                          'texMean': means.get(f'{d[3]}_detail') if d[3] else None, 'tile': d[4]} for n, d in MATDEF.items()},
        'lodDist': K.LOD_DIST,
        'edgeLight': {'base': K.EDGE_BASE, 'parts': list(PARTS), 'note': 'hero parts: COLOR_0 = AO x base on faces and AO x 1 on bevel faces (a 7 % arris highlight); divide by base if a part must match a non-hero neighbour exactly'},
        'atlas': {'size': ATLAS_N, 'cells': {k: list(v) for k, v in CELLS.items()}, 'cellMetres': {k: [round(w, 4), round(h, 4)] for k, (w, h) in FACE.items()}},
        'parts': {},
        'signFaces': {'layoutRules': 'tex/atlas.json -> layout (SIGN_LAYOUT.md); reference implementation tools/blender/signface.py + signraster.py',
                      'font': 'font/FiraSansCondensed-SemiBold.ttf (OFL, font/OFL.txt)', 'presets': J.get('presets', {}), 'samples': J.get('samples', {}),
                      'sources': 'tex/atlas.json -> source (svg:<file> = SSV diagram from Wikimedia Commons, public domain)'},
        'nameStyles': 'name_styles.json (BFS municipality number -> street-name scheme; seeded default blue 0.6 / brown 0.2 / white 0.2)',
    }
    kit['materials']['face'].update({'map': 'tex/signs_atlas.png', 'colorSpace': 'sRGB', 'note': 'printed sign foil: albedo straight from the atlas (no palette slot); retroreflective: the app may lift it at night'})
    kit['materials']['glass'].update({'opacity': 0.25, 'alphaMode': 'BLEND'})
    for k in ('lamp', 'lens_r', 'lens_y', 'lens_g'):
        kit['materials'][k]['emissive'] = 'night / phase driven by the app'
    for pname, spec in PARTS.items():
        b = bounds[pname][0]
        e = {'family': spec['fam'], 'frame': spec['frame'], 'nodes': nodes[pname], 'a' if spec['frame'] == RUN else 'f': spec['a'], 's': spec['s'], 'h': spec['h'],
             'tris': tris[pname], 'trisByNode': ntris[pname], 'bounds': [[round(x, 3) for x in b[0]], [round(x, 3) for x in b[1]]],
             'lodBoundsDev': pop[pname], 'cull': spec['cull'], 'note': spec['note'], 'osm': spec['osm']}
        if spec['attach']:
            e['attach'] = spec['attach']
        if spec.get('hero'):
            e['hero'] = True
        kit['parts'][pname] = e
    with open(os.path.join(OUT, 'kit.json'), 'w') as f:
        json.dump(kit, f, indent=1)
    # merge the new slots into the shared palette (never drop other kits' slots)
    pp = os.path.join(OUT, '..', 'palette.json')
    pal = json.load(open(pp)) if os.path.exists(pp) else {'note': 'shared kit palette (STYLE.md)', 'slots': {}}
    for k, v in NEW_SLOTS.items():
        pal['slots'][k] = '#%06x' % v
    with open(pp, 'w') as f:
        json.dump(pal, f, indent=1)
    print('TRIS', json.dumps(tris), flush=True)
    print('POP', json.dumps({k: v for k, v in pop.items() if v > 0.02}), flush=True)
    print('SECONDS', round(__import__('time').time() - t0, 1), flush=True)


if __name__ == '__main__':
    main()
