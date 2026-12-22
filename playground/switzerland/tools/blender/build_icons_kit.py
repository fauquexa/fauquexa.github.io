"""Swiss icons kit (ICONS_CONTRACT v1, STYLE.md hero method): farm (silage bales, square bales, firewood, electric
pasture fence, milk-can stand, farm shop, Treichel, machinery, tower silo, silage tube), army (Toblerone line, fake
chalet bunker), mountain (summit cross, steel snow bridge, hut flag), flags, recycling station, hiking
bench, cycle-route sign. Every part at LOD0/1/2, built from profiles (lathe / loft / sweep / rounded boxes), welded,
face-weighted normals, AO in COLOR_0 with the 7 % edge light (kit.json edgeLight), UVs in metres except the decal
faces (material 'face' -> tex/icons_atlas.png, drawn by icons_atlas.py). No brands, no logos.

  blender.exe --background --factory-startup --python build_icons_kit.py -- [out_dir]

Frames (as the street kit; Blender -> glTF (X, Y, Z) = (x, z, -y)):
  point: x = f (front), y = s (+ left looking along +f), z = h (up, ground = 0).
  run:   x = a along the run, y = s (+ left), z = h.
"""
import json
import math
import os
import subprocess
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kitlib as K  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(argv[0]) if argv else os.path.normpath(os.path.join(HERE, '..', '..', 'data', 'kit', 'icons'))

# ===================================================================== palette slots (merged into palette.json)
NEW_SLOTS = {
    'wrap.white': 0xe6e8e3, 'wrap.lightgreen': 0x9ebf86, 'wrap.darkgreen': 0x2f4a2b, 'wrap.black': 0x1c1d1e, 'wrap.pink': 0xdf8fb4,
    'hay': 0xc4ad74, 'logend': 0xb08a5c, 'fence.white': 0xeeeeea, 'fence.yellow': 0xe9c21c, 'fence.tape': 0xf2f2ee,
    'machine.red': 0xa8261d, 'machine.green': 0x37602f, 'machine.yellow': 0xd9a81e, 'machine.grey': 0x5f6366,
    'machine.tyre': 0x1b1b1c, 'machine.dark': 0x2f3234, 'gas.orange': 0xe8731c, 'machine.rim': 0xb9bbb7, 'silo.blue': 0x2d5684, 'silo.green': 0x3b6346,
    'rock': 0x8b867c, 'army.green': 0x46503a, 'rec.green': 0x2e7d32, 'rec.brown': 0x7b4a22, 'rec.white': 0xd8d8d0,
    'rec.grey': 0x7d8287, 'rec.red': 0xc0282d, 'pave': 0x8f8b84, 'brass': 0xb08d3c, 'alu': 0xc3c7c9,
}
OLD_SLOTS = {'roads.46': 0x9aa0a3, 'roads.44': 0xa29e95, 'roads.45': 0x4a4e50, 'stone.plinth': 0x999487, 'wood.mid': 0x684c34,
             'wood.dark': 0x56402e, 'roof.eternit': 0x606062, 'iron': 0x1f1f21, 'glass': 0x1c2024, 'street.steel': 0xb4b8ba,
             'street.white': 0xe8e8e2, 'plaster.light': 0xd8d3c6}
PALETTE = {**OLD_SLOTS, **NEW_SLOTS}
# material -> (palette slot, metallic, roughness, detail texture or None, tile m)
MATDEF = {
    'wrap':   ('wrap.white', 0.0, 0.35, 'plastic', 1.0),
    'hay':    ('hay', 0.0, 0.95, 'hay', 1.0),
    'wood':   ('wood.mid', 0.0, 0.85, 'wood', 1.0),
    'wdark':  ('wood.dark', 0.0, 0.85, 'wood', 1.0),
    'logend': ('logend', 0.0, 0.9, 'wood', 1.0),
    'fpost':  ('fence.white', 0.0, 0.5, 'plastic', 1.0),
    'fyel':   ('fence.yellow', 0.0, 0.5, 'plastic', 1.0),
    'tape':   ('fence.tape', 0.0, 0.6, None, 1.0),
    'galv':   ('roads.46', 0.6, 0.45, 'galv', 1.0),
    'steel':  ('roads.45', 0.4, 0.55, 'paint', 1.0),
    'stain':  ('street.steel', 0.85, 0.3, 'paint', 1.0),
    'alu':    ('alu', 0.8, 0.35, 'paint', 1.0),
    'iron':   ('iron', 0.4, 0.55, 'paint', 1.0),
    'conc':   ('roads.44', 0.0, 0.92, 'conc', 2.0),
    'stone':  ('stone.plinth', 0.0, 0.9, 'stone', 2.0),
    'rock':   ('rock', 0.0, 0.95, 'stone', 2.0),
    'pave':   ('pave', 0.0, 0.9, 'conc', 2.0),
    'roof':   ('roof.eternit', 0.0, 0.85, 'paint', 1.0),
    'plaster': ('plaster.light', 0.0, 0.9, 'conc', 2.0),
    'glass':  ('glass', 0.0, 0.08, None, 1.0),
    'mbody':  ('machine.red', 0.2, 0.45, 'paint', 1.0),
    'mgreen': ('machine.green', 0.2, 0.45, 'paint', 1.0),
    'myel':   ('machine.yellow', 0.2, 0.45, 'paint', 1.0),
    'mgrey':  ('machine.grey', 0.3, 0.5, 'paint', 1.0),
    'mdark':  ('machine.dark', 0.3, 0.5, 'paint', 1.0),
    'gasor':  ('gas.orange', 0.0, 0.45, 'plastic', 1.0),
    'tyre':   ('machine.tyre', 0.0, 0.9, None, 1.0),
    'rim':    ('machine.rim', 0.3, 0.5, 'paint', 1.0),
    'silo':   ('silo.blue', 0.3, 0.45, 'paint', 2.0),
    'army':   ('army.green', 0.2, 0.6, 'paint', 1.0),
    'white':  ('street.white', 0.0, 0.5, 'paint', 1.0),
    'brass':  ('brass', 0.7, 0.4, 'paint', 1.0),
    'r_green': ('rec.green', 0.1, 0.5, None, 1.0),
    'r_brown': ('rec.brown', 0.1, 0.5, None, 1.0),
    'r_white': ('rec.white', 0.1, 0.5, None, 1.0),
    'r_grey':  ('rec.grey', 0.1, 0.5, None, 1.0),
    'r_red':   ('rec.red', 0.1, 0.5, None, 1.0),
    'face':   ('atlas', 0.0, 0.5, None, 1.0),
}
# runtime colour variants of one material (the app picks a slot per instance by seed; weights sum to 1)
VARIANTS = {
    'wrap': [('wrap.white', 0.42), ('wrap.lightgreen', 0.2), ('wrap.darkgreen', 0.16), ('wrap.black', 0.17), ('wrap.pink', 0.05)],
    'fpost': [('fence.white', 0.6), ('fence.yellow', 0.4)],
    'mbody': [('machine.red', 0.55), ('machine.green', 0.35), ('machine.yellow', 0.10)],
    'silo': [('silo.blue', 0.6), ('silo.green', 0.4)],
}


def lin(hexc):
    return tuple(((hexc >> s & 255) / 255.0) ** 2.2 for s in (16, 8, 0))


K.set_materials({n: ((*(lin(PALETTE[d[0]]) if d[0] in PALETTE else (0.8, 0.8, 0.8)), 1.0), d[1], d[2]) for n, d in MATDEF.items()})
LOD = (0, 1, 2)
NS = lambda lod, a, b, c: (a, b, c)[lod]


class IA(K.Acc):
    """accumulator with optional explicit (atlas) UVs per face"""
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


def poly(acc, pts, mat, nrm=None, uv=None):
    pts = [tuple(float(c) for c in p) for p in pts]
    if nrm is not None:
        n = _newell(pts)
        if n[0] * nrm[0] + n[1] * nrm[1] + n[2] * nrm[2] < 0:
            pts = pts[::-1]; uv = uv[::-1] if uv else uv
    acc.face([acc.vert(p) for p in pts], mat, False, uv)


def box(acc, mn, mx, mat, c=0.0):
    K.box(acc, mn, mx, mat, c)


def rbox(acc, mn, mx, r, mat, lod, axis=2):
    """rounded box at LOD0/1, plain box at LOD2"""
    if lod == 2:
        K.box(acc, mn, mx, mat)
    else:
        K.rounded_box(acc, mn, mx, r, mat, seg=(2, 1)[lod], axis=axis, c=min(r, 0.01) if lod == 0 else 0.0,
                      chamfer=(lod == 0, lod == 0))


def cylz(acc, x, y, r, h0, h1, n, mat, cap=True, r1=None):
    K.lathe(acc, [(r, h0), (r if r1 is None else r1, h1)] + ([(0.0, h1)] if cap else []), n, mat, origin=(x, y, 0.0))


def tube(acc, path, r, n, mat, caps=True):
    K.tube(acc, path, r, n, mat, caps=caps)


# ---------------------------------------------------------------- atlas faces
ATLAS_N = 2048; CELLS = {}; FACE = {}; ASAMPLES = {}; ALAYOUT = {}


def load_atlas():
    r = subprocess.run([os.environ.get('SIGN_PYTHON', 'python'), '-I', os.path.join(HERE, 'icons_atlas.py'), OUT], capture_output=True, text=True)
    print(r.stdout[-500:], r.stderr[-2000:], flush=True)
    if r.returncode:
        raise SystemExit('icons_atlas.py failed')
    J = json.load(open(os.path.join(OUT, 'tex', 'atlas.json'), encoding='utf-8'))
    global ATLAS_N
    ATLAS_N = J['size']; CELLS.update({k: tuple(v) for k, v in J['cells'].items()}); FACE.update({k: tuple(v) for k, v in J['face'].items()})
    ASAMPLES.update(J.get('samples', {})); ALAYOUT.update(J.get('layout', {}))


def fuv(name, x, y, flip=False):
    W, H = FACE[name]; x0, y0, w, h = CELLS[name]
    u = (x + W / 2) / W
    if flip:
        u = 1 - u
    v = (y + H / 2) / H
    return ((x0 + u * w) / ATLAS_N, (y0 + v * h) / ATLAS_N)


def decal(acc, name, o, ux, uy, W=None, H=None, flip=False, rect=None):
    """atlas quad: centre o, unit axes ux (right) and uy (up) of the face, size W x H (default the cell size);
    rect = (x0, y0, x1, y1) part of the cell in cell metres (centre origin) if only a part is mapped"""
    cw, ch = FACE[name]
    W = cw if W is None else W; H = ch if H is None else H
    x0, y0, x1, y1 = rect if rect else (-cw / 2, -ch / 2, cw / 2, ch / 2)
    sx, sy = W / (x1 - x0), H / (y1 - y0)
    corners = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    pts = []; uv = []
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    for x, y in corners:
        a, b = (x - cx) * sx, (y - cy) * sy
        pts.append(tuple(o[i] + ux[i] * a + uy[i] * b for i in range(3)))
        uv.append(fuv(name, x, y, flip))
    nrm = np.cross(np.array(ux, float), np.array(uy, float))
    poly(acc, pts, 'face', tuple(nrm), uv=uv)


# ===================================================================== shared pieces
def wheel(acc, lod, f, s, R, w, rim=0.62, mat_rim='rim', side=1, lugs=False):
    """tyre + rim, axis along s; s = inner face, extends toward side (+1 = +s)"""
    n = NS(lod, 20, 12, 6)
    o = (f, s, R)
    if lod == 2:
        K.lathe(acc, [(0.0, 0.0), (R, 0.0), (R, w), (0.0, w)], n, 'tyre', origin=o, axis=(0, side, 0))
        return
    prof = [(R * rim, 0.0), (R * 0.93, 0.0), (R, w * 0.14), (R, w * 0.86), (R * 0.93, w), (R * rim, w)] if lod == 0 else \
        [(R * rim, 0.0), (R, w * 0.1), (R, w * 0.9), (R * rim, w)]
    K.lathe(acc, prof, n, 'tyre', origin=o, axis=(0, side, 0))
    K.lathe(acc, [(R * rim, w * 0.08), (R * rim * 0.8, w * 0.2), (R * 0.18, w * 0.25), (0.0, w * 0.3)], n, mat_rim, origin=o, axis=(0, side, 0))
    K.lathe(acc, [(R * rim, w * 0.92), (R * rim * 0.8, w * 0.8), (0.0, w * 0.75)], n, mat_rim, origin=o, axis=(0, side, 0))
    if lugs and lod == 0:      # chevron tread bars on big tractor tyres
        for k in range(12):
            a = 2 * math.pi * k / 12
            for half in (0, 1):
                y0 = w * (0.5 if half == 0 else 0.5); y1 = w * (0.08 if half == 0 else 0.92)
                da = 0.10 * (1 if half == 0 else 1)
                p0 = (f + R * math.cos(a), s + side * y0, R + R * math.sin(a))
                p1 = (f + R * math.cos(a + da), s + side * y1, R + R * math.sin(a + da))
                K.obox(acc, p0, p1, 0.05, 0.035, 'tyre', up=(math.cos(a + da / 2), 0, math.sin(a + da / 2)))


def axle_pair(acc, lod, f, track, R, w, **kw):
    wheel(acc, lod, f, track / 2 - w / 2, R, w, side=1, **kw)
    wheel(acc, lod, f, -track / 2 + w / 2, R, w, side=-1, **kw)


def noise3(seed):
    rng = np.random.default_rng(seed)
    k = rng.normal(size=(6, 3)); ph = rng.uniform(0, 6.28, 6); am = rng.uniform(0.3, 1.0, 6)
    return lambda p: float(sum(am[i] * math.sin(k[i] @ np.asarray(p) * 1.7 + ph[i]) for i in range(6)) / 6)


# ===================================================================== 1. farm
def round_bale(acc, lod, c=(0, 0, 0), axis='s', on_end=False, seed=1, D=1.25, L=1.2):
    """wrapped silage bale: rounded drum, slight sag, flattened bottom 18 cm wide, wrinkled wrap"""
    R = D / 2; nz = noise3(seed)
    n = NS(lod, 18, 11, 7); nt = NS(lod, 7, 5, 3)
    ts = [-L / 2, -L / 2 + 0.02, -L / 2 + 0.07] + [(-L / 2 + 0.07) + (L - 0.14) * k / (nt - 1) for k in range(1, nt - 1)] + [L / 2 - 0.07, L / 2 - 0.02, L / 2] \
        if lod == 0 else [-L / 2, -L / 2 + 0.06] + [0.0] * (lod == 1) + [L / 2 - 0.06, L / 2]
    rr = lambda t: R - (0.06 if abs(t) > L / 2 - 0.001 else 0.015 if abs(t) > L / 2 - 0.025 else 0.0)
    rings = []
    for t in ts:
        ring = []
        for j in range(n):
            a = 2 * math.pi * j / n
            r = rr(t) * (1 + (0.018 * nz((math.cos(a) * 2, math.sin(a) * 2, t * 3)) if lod == 0 else 0.0))
            u, v = r * math.cos(a), r * math.sin(a)        # v: up when lying
            if not on_end:
                v = v * 0.97                               # sag
                v = max(v, -R * 0.93)                      # flattened contact patch
            ring.append((u, v, t))
        rings.append(ring)
    pts = []
    for ring in rings:
        rp = []
        for u, v, t in ring:
            if on_end:            # axis vertical: (u, v) horizontal, t up
                p = (u, v, t + L / 2)
                if t < -L / 2 + 0.001:
                    p = (u * 1.03, v * 1.03, 0.0)          # bottom face spread a little
            elif axis == 's':
                p = (u, t, v + R * 0.97 * 0.96)
            else:
                p = (t, u, v + R * 0.97 * 0.96)
            rp.append((p[0] + c[0], p[1] + c[1], p[2] + c[2]))
        pts.append(rp)
    # end faces: slightly domed with the gathered wrap
    if on_end:
        top = (c[0], c[1], c[2] + L + 0.012); bot = (c[0], c[1], c[2])
    elif axis == 's':
        top = (c[0], c[1] + L / 2 + 0.01, c[2] + R * 0.93); bot = (c[0], c[1] - L / 2 - 0.01, c[2] + R * 0.93)
    else:
        top = (c[0] + L / 2 + 0.01, c[1], c[2] + R * 0.93); bot = (c[0] - L / 2 - 0.01, c[1], c[2] + R * 0.93)
    K.loft(acc, [[bot]] + pts + [[top]], 'wrap', caps=(False, False))


def bale_round(lod):
    A = IA(); round_bale(A, lod, seed=3); return {'main': A}


def bale_round_end(lod):
    A = IA(); round_bale(A, lod, on_end=True, seed=5); return {'main': A}


def bale_row(lod):
    """stacked row: bales standing on their flat ends, two high; module 1.25 m along a"""
    A = IA()
    round_bale(A, lod, c=(0.625, 0.0, 0.0), on_end=True, seed=7)
    round_bale(A, lod, c=(0.625, 0.0, 1.20), on_end=True, seed=11)
    return {'main': A}


def bale_square(lod):
    """big square bale 2.2 x 1.2 x 0.9 m (hay / straw), five twine grooves, rounded edges"""
    A = IA(); Lb, W, H = 2.2, 1.2, 0.9
    if lod == 2:
        box(A, (-Lb / 2, -W / 2, 0), (Lb / 2, W / 2, H), 'hay'); return {'main': A}
    xs = [-Lb / 2] + ([x for k in range(5) for x in ((-0.8 + 0.4 * k) - 0.02, (-0.8 + 0.4 * k) + 0.02)] if lod == 0 else []) + [Lb / 2]
    for i in range(len(xs) - 1):
        ins = 0.012 if (lod == 0 and i % 2 == 1) else 0.0
        K.rounded_box(A, (xs[i], -W / 2 + ins, ins), (xs[i + 1], W / 2 - ins, H - ins), 0.08 - ins, 'hay', seg=(2, 1)[lod], axis=0,
                      c=0.0, chamfer=(False, False), caps=(i == 0, i == len(xs) - 2))
    return {'main': A}


def bale_square_stack(lod):
    """stack of square bales 3 long x 2 high under nothing (open barn edge / field)"""
    A = IA()
    for k in range(2):
        for z in range(2):
            sub = bale_square(lod)['main']
            sub.v = [(x, y + (k - 0.5) * 1.22, zz + z * 0.9) for x, y, zz in sub.v]
            A.extend(sub)
    return {'main': A}


def woodpile(lod, wall=True):
    """Holzbeige: 2.0 m module of 33 cm split logs, 1.6 m high, Eternit cover board on top; against a wall (front face
    only, depth 0.36 m) or freestanding (two rows, both faces, 0.72 m deep, cross-stacked ends are the module edges)"""
    A = IA(); L, H = 2.0, 1.6; D = 0.36 if wall else 0.72
    s0, s1 = (0.0, D) if wall else (-D / 2, D / 2)
    # front face (f = 0 plane looks toward -s ... here the stack runs along a = x, face toward -s)
    jag = lambda x: 0.0
    decal(A, 'logends', (L / 2, s0, H / 2), (1, 0, 0), (0, 0, 1))
    if not wall:
        decal(A, 'logends', (L / 2, s1, H / 2), (-1, 0, 0), (0, 0, 1))
    else:
        poly(A, [(0, s1, 0), (L, s1, 0), (L, s1, H), (0, s1, H)], 'wdark', (0, 1, 0))
    # top: bark side of the logs, slightly humped, and the cover board / sheet
    nb = NS(lod, 6, 3, 1)
    if lod < 2:
        prof = [(s0, H), ((s0 + s1) / 2, H + 0.05), (s1, H)]
        K.loft(A, [[(0.0, s, h) for s, h in prof], [(L, s, h) for s, h in prof]], 'wdark', caps=(False, False), closed=False, flip=False)
        th = 0.02; over = 0.08
        roof = [(-0.04, s0 - over, H + 0.06), (L + 0.04, s0 - over, H + 0.06), (L + 0.04, s1 + (0.02 if wall else over), H + (0.14 if wall else 0.06)),
                (-0.04, s1 + (0.02 if wall else over), H + (0.14 if wall else 0.06))]
        if not wall:
            roof = [(-0.04, s0 - over, H + 0.05), (L + 0.04, s0 - over, H + 0.05), (L + 0.04, 0.0, H + 0.12), (-0.04, 0.0, H + 0.12)]
            K.hull(A, roof + [(x, y, z + th) for x, y, z in roof], 'roof')
            roof = [(-0.04, 0.0, H + 0.12), (L + 0.04, 0.0, H + 0.12), (L + 0.04, s1 + over, H + 0.05), (-0.04, s1 + over, H + 0.05)]
        K.hull(A, roof + [(x, y, z + th) for x, y, z in roof], 'roof')
        # bark side faces at the module ends are hidden by the neighbour; a few log ends stick out (silhouette)
        if lod == 0:
            rng = np.random.default_rng(17 if wall else 19)
            for k in range(nb):
                x = rng.uniform(0.1, L - 0.1); z = rng.uniform(0.1, H - 0.1); r = rng.uniform(0.05, 0.07)
                K.lathe(A, [(r, 0.0), (r, 0.05), (0.0, 0.05)], 6, 'logend', origin=(x, s0 + 0.01, z), axis=(0, -1, 0))
    else:
        K.hull(A, [(0, s0, H + 0.1), (L, s0, H + 0.1), (L, s1, H + 0.1), (0, s1, H + 0.1)], 'roof')
    if not wall:
        poly(A, [(0, s0, 0), (0, s1, 0), (0, s1, H), (0, s0, H)], 'wdark', (-1, 0, 0))
    return {'main': A}


def woodpile_wall(lod):
    return woodpile(lod, True)


def woodpile_free(lod):
    return woodpile(lod, False)


# ---------------------------------------------------------------- electric pasture fence
def efence(lod):
    """run module 5.0 m: plastic step-in post at a = 0 (Ø 28 mm, 1.05 m, footplate, insulator clips), two 20 mm tape
    strands at 0.45 / 0.90 m sagging 3 cm in the middle; post colour = runtime variant (white / yellow)"""
    A = IA(); L = 5.0; Hp = 1.05
    n = NS(lod, 8, 5, 3)
    if lod < 2:
        K.lathe(A, [(0.014, -0.15), (0.016, 0.0), (0.014, Hp - 0.03), (0.018, Hp), (0.0, Hp + 0.01)], n, 'fpost', origin=(0.02, 0, 0))
        box(A, (0.0, -0.05, 0.08), (0.04, 0.05, 0.095), 'fpost')                     # step-in footplate
        for z in (0.45, 0.90):
            box(A, (0.03, -0.012, z - 0.02), (0.06, 0.012, z + 0.02), 'fpost', 0.004 if lod == 0 else 0.0)   # clip
    else:
        poly(A, [(0.02, -0.015, 0), (0.02, 0.015, 0), (0.02, 0.015, Hp), (0.02, -0.015, Hp)], 'fpost', (1, 0, 0))
    nseg = NS(lod, 8, 4, 2)
    for z in (0.45, 0.90):
        pts = [(0.06 + (L - 0.06) * k / nseg, 0.0, z - 0.03 * math.sin(math.pi * k / nseg)) for k in range(nseg + 1)]
        for i in range(nseg):
            (a0, _, z0), (a1, _, z1) = pts[i], pts[i + 1]
            q = [(a0, 0.0, z0 - 0.01), (a1, 0.0, z1 - 0.01), (a1, 0.0, z1 + 0.01), (a0, 0.0, z0 + 0.01)]
            poly(A, q, 'tape', (0, -1, 0)); poly(A, q, 'tape', (0, 1, 0))
    return {'main': A}


def efence_gate(lod):
    """gate across a 3 m opening: post pair, two insulated yellow spring handles (hook + grip) carrying tape to a = 3"""
    A = IA(); L = 3.0; n = NS(lod, 8, 5, 3)
    for a in (0.0, L):
        K.lathe(A, [(0.03, 0.0), (0.03, 1.2), (0.0, 1.22)], n, 'wood', origin=(a, 0, 0))
    for z in (0.5, 0.95):
        if lod < 2:
            box(A, (0.03, -0.012, z - 0.012), (0.08, 0.012, z + 0.012), 'fyel')       # insulator on the post
            tube(A, [(0.08, 0, z), (0.20, 0, z)], 0.018 if lod == 0 else 0.02, n, 'fyel')   # handle grip
            if lod == 0:
                tube(A, [(0.20, 0, z), (0.24, 0, z + 0.02), (0.26, 0, z)], 0.005, 4, 'galv', caps=False)   # hook
        pts = [(0.25 + (L - 0.3) * k / 4, 0.0, z - 0.08 * math.sin(math.pi * k / 4)) for k in range(5)]
        for i in range(4):
            (a0, _, z0), (a1, _, z1) = pts[i], pts[i + 1]
            q = [(a0, 0.0, z0 - 0.01), (a1, 0.0, z1 - 0.01), (a1, 0.0, z1 + 0.01), (a0, 0.0, z0 + 0.01)]
            poly(A, q, 'tape', (0, -1, 0)); poly(A, q, 'tape', (0, 1, 0))
    return {'main': A}


def energiser(solar):
    def build(lod):
        """pasture-fence energiser: grey box on a short post (solar: tilted panel on top) or a battery box on the
        ground, earth rod with a green-yellow lead, yellow warning plate on the post"""
        A = IA(); n = NS(lod, 8, 5, 3)
        if solar:
            K.lathe(A, [(0.03, 0.0), (0.03, 1.1), (0.0, 1.12)], n, 'wood')
            rbox(A, (-0.10, -0.14, 0.55), (0.06, 0.14, 0.86), 0.02, 'mgrey', lod)
            if lod < 2:
                o = (0.0, 0.0, 1.17); t = math.radians(35)
                ux = (0, 1, 0); uy = (-math.sin(t), 0, math.cos(t))
                decal(A, 'solar', o, ux, uy, 0.5, 0.35)
                c = [tuple(o[i] + ux[i] * a + uy[i] * b for i in range(3)) for a, b in ((-0.25, -0.175), (0.25, -0.175), (0.25, 0.175), (-0.25, 0.175))]
                poly(A, [(x - 0.02 * math.cos(t), y, z - 0.02 * math.sin(t)) for x, y, z in c], 'mgrey', (-math.cos(t), 0, -math.sin(t)))
                box(A, (-0.03, -0.03, 1.02), (0.03, 0.03, 1.12), 'galv')
            decal(A, 'warn_fence', (0.035, 0.0, 0.40), (0, 1, 0), (0, 0, 1)) if lod < 2 else None
        else:
            rbox(A, (-0.22, -0.18, 0.0), (0.22, 0.18, 0.30), 0.03, 'mgrey', lod)              # battery box
            rbox(A, (-0.12, -0.10, 0.30), (0.12, 0.10, 0.40), 0.02, 'mgrey', lod)              # energiser on top
            if lod < 2:
                decal(A, 'warn_fence', (0.2205, 0.0, 0.16), (0, 1, 0), (0, 0, 1))
        if lod < 2:      # earth rod + lead
            K.lathe(A, [(0.01, 0.0), (0.01, 0.35), (0.0, 0.36)], 5, 'galv', origin=(-0.45, 0.25, 0))
            if lod == 0:
                tube(A, [(-0.08 if solar else -0.2, 0.0, 0.6 if solar else 0.2), (-0.3, 0.15, 0.25), (-0.45, 0.25, 0.33)], 0.006, 4, 'fyel', caps=False)
        return {'main': A}
    return build


# ---------------------------------------------------------------- milk-can stand, farm shop, Treichel
def milk_can(acc, lod, x, y, z=0.0, H=0.62):
    n = NS(lod, 10, 7, 5)
    prof = [(0.0, 0.0), (0.16, 0.0), (0.165, 0.02), (0.165, 0.44 * H / 0.62), (0.155, 0.47 * H / 0.62), (0.10, 0.53 * H / 0.62),
            (0.085, 0.56 * H / 0.62), (0.085, H - 0.03), (0.095, H - 0.025), (0.095, H), (0.0, H + 0.015)]
    if lod:
        prof = K.simplify(prof, (0, 0.01, 0.04)[lod])
    K.lathe(acc, prof, n, 'alu', origin=(x, y, z))
    if lod == 0:
        for sg in (-1, 1):    # side handles
            tube(acc, [(x, y + sg * 0.16, z + 0.40), (x, y + sg * 0.20, z + 0.44), (x, y + sg * 0.16, z + 0.48)], 0.008, 4, 'alu', caps=False)


def milk_stand(lod):
    """Milchbänkli: timber platform 1.4 x 0.6 at 0.75 m on four posts, two milk cans and an upturned crate"""
    A = IA()
    for x in (-0.62, 0.62):
        for y in (-0.24, 0.24):
            rbox(A, (x - 0.05, y - 0.05, 0), (x + 0.05, y + 0.05, 0.72), 0.01, 'wood', lod)
    rbox(A, (-0.7, -0.3, 0.72), (0.7, 0.3, 0.78), 0.012, 'wood', lod, axis=0)
    if lod == 0:
        for x in (-0.66, 0.66):
            rbox(A, (x - 0.04, -0.28, 0.2), (x + 0.04, 0.28, 0.26), 0.008, 'wood', 0, axis=1)
    milk_can(A, lod, -0.35, 0.0, 0.78); milk_can(A, lod, 0.05, 0.02, 0.78, 0.55)
    if lod < 2:
        rbox(A, (0.30, -0.18, 0.78), (0.62, 0.18, 1.02), 0.01, 'mgreen', lod)
    return {'main': A}


def farm_shop(lod):
    """Hofladen stand: open timber cabin 1.6 x 0.9, mono-pitch Eternit roof, two shelves with egg boxes and jars,
    chalkboard on the side, honesty box (Kässeli) on the counter, name board on the fascia"""
    A = IA(); W, D = 1.6, 0.9
    hf, hb = 2.25, 2.05
    for x in (-W / 2 + 0.05, W / 2 - 0.05):
        for y, h in ((-D / 2 + 0.05, hf), (D / 2 - 0.05, hb)):
            rbox(A, (x - 0.05, y - 0.05, 0), (x + 0.05, y + 0.05, h), 0.01, 'wood', lod)
    # back and side walls (boards), counter and shelf
    poly(A, [(-W / 2, D / 2, 0), (W / 2, D / 2, 0), (W / 2, D / 2, hb), (-W / 2, D / 2, hb)], 'wood', (0, -1, 0))
    poly(A, [(-W / 2, D / 2 + 0.02, 0), (W / 2, D / 2 + 0.02, 0), (W / 2, D / 2 + 0.02, hb), (-W / 2, D / 2 + 0.02, hb)], 'wood', (0, 1, 0))
    for x in (-W / 2, W / 2):
        sg = 1 if x > 0 else -1
        pts = [(x, -D / 2, 0.0), (x, D / 2, 0.0), (x, D / 2, hb), (x, -D / 2, hf)]
        poly(A, pts, 'wood', (sg, 0, 0)); poly(A, [(p[0] - sg * 0.02, p[1], p[2]) for p in pts], 'wood', (-sg, 0, 0))
    rbox(A, (-W / 2, -D / 2, 0.85), (W / 2, D / 2 - 0.02, 0.90), 0.01, 'wood', lod, axis=0)
    rbox(A, (-W / 2, 0.05, 1.35), (W / 2, D / 2 - 0.02, 1.38), 0.008, 'wood', lod, axis=0)
    t = 0.06; over = 0.25
    hr = lambda y: hf + (hb - hf) * (y + D / 2) / D
    roof = [(-W / 2 - over, -D / 2 - over, hr(-D / 2 - over)), (W / 2 + over, -D / 2 - over, hr(-D / 2 - over)),
            (W / 2 + over, D / 2 + 0.15, hr(D / 2 + 0.15)), (-W / 2 - over, D / 2 + 0.15, hr(D / 2 + 0.15))]
    K.hull(A, roof + [(x, y, z + t) for x, y, z in roof], 'roof')
    if lod < 2:
        decal(A, 'shop_sign', (0.0, -D / 2 - 0.06, hf - 0.08), (1, 0, 0), (0, 0, 1), 1.2, 0.26)        # faces -s (the road side)
        decal(A, 'chalk', (W / 2 + 0.025, -0.05, 1.25), (0, 1, 0), (0, 0, 1), 0.6, 0.8)
        rbox(A, (0.35, -0.2, 0.90), (0.55, -0.08, 1.02), 0.01, 'mgrey', lod)            # Kässeli
        decal(A, 'kasseli', (0.45, -0.2005, 0.96), (1, 0, 0), (0, 0, 1), 0.2, 0.12)
    if lod == 0:
        for k in range(3):
            x = -0.6 + 0.32 * k
            rbox(A, (x, -0.3, 0.90), (x + 0.30, -0.19, 0.97), 0.005, 'hay', 0)            # egg boxes
            decal(A, 'eggbox', (x + 0.15, -0.3005, 0.935), (1, 0, 0), (0, 0, 1), 0.30, 0.07)
        for k in range(5):     # jars on the shelf
            K.lathe(A, [(0.035, 0.0), (0.035, 0.09), (0.03, 0.1), (0.03, 0.12), (0.0, 0.12)], 6, 'glass', origin=(-0.6 + 0.25 * k, 0.25, 1.38))
    return {'main': A}


def treichel(lod):
    """Treichel (hammered sheet bell) 0.36 m on a 12 cm embroidered strap hung from a peg (h = 1.9 m) on a barn
    wall at s = 0 (wall plane, part in front of it at +f)"""
    A = IA(); n = NS(lod, 16, 9, 6)
    hb = 1.25; f0 = 0.17
    # bell: lofted from ellipses, wide flat mouth 0.32 x 0.22, crowned top 0.14 x 0.09, bulge
    lv = [(0.0, 0.160, 0.110), (0.02, 0.165, 0.115), (0.12, 0.150, 0.100), (0.24, 0.115, 0.078), (0.33, 0.075, 0.050), (0.36, 0.040, 0.028)]
    if lod:
        lv = [lv[0], lv[2], lv[4], lv[5]] if lod == 1 else [lv[0], lv[3], lv[5]]
    rings = [[(f0 + b * math.sin(2 * math.pi * j / n), a * math.cos(2 * math.pi * j / n), hb + z) for j in range(n)] for z, a, b in lv]
    K.loft(A, [[(f0, 0.0, hb + 0.03)]] + rings + [[(f0, 0.0, hb + 0.37)]], 'brass', caps=(False, False))
    if lod < 2:
        # strap: a loop from the bell crown up to the peg, front and back runs (atlas 'strap')
        top = 1.90
        for sgn, f in ((1, f0 + 0.03), (-1, f0 - 0.03)):
            o = (f + (0.04 if sgn > 0 else -0.04) * 0, 0.0, (hb + 0.36 + top) / 2)
            decal(A, 'strap', (f, 0.0, (hb + 0.37 + top) / 2), (0, sgn, 0), (0, 0, 1), 0.12, top - hb - 0.37,
                  rect=(-0.06, -0.5, 0.06, 0.5 - 0.5 * 0.0))
            poly(A, [(f, -0.06, hb + 0.37), (f, 0.06, hb + 0.37), (f, 0.06, top), (f, -0.06, top)], 'iron', (-sgn, 0, 0))
        # buckle, clapper hanger, wall peg
        box(A, (f0 - 0.04, -0.065, hb + 0.40), (f0 + 0.04, 0.065, hb + 0.44), 'brass', 0.004 if lod == 0 else 0.0)
        tube(A, [(0.0, 0.0, top), (f0, 0.0, top + 0.02)], 0.015, 6, 'wdark')
    return {'main': A}


# ---------------------------------------------------------------- machinery (generic, no brands)
def tractor(lod):
    """mid-size tractor 4.1 x 2.1 x 2.75 m: big rear wheels, bonnet sloping to a grille, four-post cab with glass,
    roof, fenders, exhaust; body colour = runtime variant (red / green / yellow)"""
    A = IA()
    axle_pair(A, lod, -0.85, 2.0, 0.78, 0.48, lugs=True)
    axle_pair(A, lod, 1.30, 1.95, 0.50, 0.34)
    # chassis / engine block under the bonnet
    box(A, (-1.2, -0.38, 0.45), (2.05, 0.38, 0.95), 'mgrey')
    # bonnet: loft of rounded sections from the cab to the nose
    secs = [(0.10, 0.80, 0.68, 1.62), (1.0, 0.78, 0.72, 1.60), (1.75, 0.74, 0.78, 1.48), (2.15, 0.70, 0.86, 1.30)]
    if lod == 2:
        secs = [secs[0], secs[-1]]
    rings = []
    for f, w, z0, z1 in secs:
        rings.append([(f, a, b) for a, b in K.rrect(w, z1 - z0, NS(lod, 0.10, 0.08, 0.0), NS(lod, 2, 1, 0), 0.0, (z0 + z1) / 2)])
    K.loft(A, rings, 'mbody')
    if lod < 2:
        decal_grille = [(2.151, -0.28, 0.92), (2.151, 0.28, 0.92), (2.151, 0.28, 1.22), (2.151, -0.28, 1.22)]
        poly(A, decal_grille, 'iron', (1, 0, 0))
        box(A, (2.05, -0.45, 0.55), (2.35, 0.45, 0.85), 'iron', 0.02 if lod == 0 else 0.0)        # front weight block
    # cab: floor deck, four posts, glass, roof
    f0, f1, w2, zc0, zc1 = -1.45, 0.15, 0.62, 1.30, 2.62
    box(A, (f0, -w2, zc0 - 0.12), (f1, w2, zc0), 'mgrey')
    if lod == 2:
        box(A, (f0, -w2, zc0), (f1, w2, zc1), 'glass')
    else:
        for f in (f0 + 0.03, f1 - 0.03):
            for s in (-w2 + 0.03, w2 - 0.03):
                box(A, (f - 0.03, s - 0.03, zc0), (f + 0.03, s + 0.03, zc1), 'iron')
        for q, nrm in (([(f1, -w2, zc0), (f1, w2, zc0), (f1, w2, zc1), (f1, -w2, zc1)], (1, 0, 0)),
                       ([(f0, -w2, zc0), (f0, w2, zc0), (f0, w2, zc1), (f0, -w2, zc1)], (-1, 0, 0)),
                       ([(f0, w2, zc0), (f1, w2, zc0), (f1, w2, zc1), (f0, w2, zc1)], (0, 1, 0)),
                       ([(f0, -w2, zc0), (f1, -w2, zc0), (f1, -w2, zc1), (f0, -w2, zc1)], (0, -1, 0))):
            poly(A, [(x - 0.01 * nrm[0], y - 0.01 * nrm[1], z) for x, y, z in q], 'glass', nrm)
    rbox(A, (f0 - 0.10, -w2 - 0.08, zc1), (f1 + 0.10, w2 + 0.08, zc1 + 0.12), 0.05, 'mbody', lod)
    if lod < 2:
        # rear fenders: swept arcs over the big wheels
        for sg in (-1, 1):
            arc = [(-0.85 + 0.92 * math.cos(a), sg * 0.78, 0.78 + 0.92 * math.sin(a)) for a in np.linspace(math.radians(15), math.radians(165), NS(lod, 9, 5, 2))]
            K.sweep(A, [(-0.27, -0.03), (0.27, -0.03), (0.27, 0.0), (-0.27, 0.0)], arc, 'mbody', side=(0, 1, 0))
        tube(A, [(0.25, 0.42, 1.0), (0.25, 0.42, 2.75)], 0.045, NS(lod, 8, 5, 3), 'iron')       # exhaust
        if lod == 0:
            for sg in (-1, 1):   # three-point linkage lower arms
                K.obox(A, (-1.2, sg * 0.25, 0.55), (-1.85, sg * 0.38, 0.45), 0.06, 0.05, 'iron')
            K.obox(A, (-1.2, 0.0, 0.95), (-1.8, 0.0, 0.85), 0.06, 0.06, 'iron')
            box(A, (-1.6, -0.15, 1.18), (-1.3, 0.15, 1.30), 'iron')                               # step / tool box
    return {'main': A}


def motor_mower(lod):
    """Einachser motor mower 2.9 x 2.0 x 1.1 m: two wheels, engine, long handlebars back, cutter bar 1.9 m in front"""
    A = IA()
    axle_pair(A, lod, 0.0, 0.86, 0.33, 0.20)
    rbox(A, (-0.15, -0.25, 0.35), (0.40, 0.25, 0.80), 0.05, 'mbody', lod)
    rbox(A, (0.0, -0.2, 0.80), (0.30, 0.2, 0.92), 0.03, 'mgrey', lod)
    n = NS(lod, 6, 4, 3)
    for sg in (-1, 1):
        tube(A, [(-0.15, sg * 0.12, 0.62), (-0.7, sg * 0.25, 0.85), (-1.35, sg * 0.30, 1.02), (-1.45, sg * 0.30, 1.0)], 0.018, n, 'mgrey')
    if lod < 2:
        tube(A, [(-1.40, -0.30, 1.0), (-1.40, 0.30, 1.0)], 0.014, n, 'mgrey')
    # cutter bar: flat beam with fingers and skids
    box(A, (0.55, -1.0, 0.04), (0.70, 1.0, 0.10), 'iron')
    if lod == 0:
        for k in range(26):
            y = -0.96 + k * 0.077
            K.hull(A, [(0.70, y - 0.012, 0.05), (0.70, y + 0.012, 0.05), (0.80, y, 0.06), (0.70, y - 0.012, 0.09), (0.70, y + 0.012, 0.09)], 'galv')
        for sg in (-1, 1):
            box(A, (0.45, sg * 1.0 - 0.04, 0.0), (0.80, sg * 1.0 + 0.04, 0.12), 'mgrey', 0.01)
    box(A, (0.38, -0.12, 0.08), (0.58, 0.12, 0.40), 'mgrey')
    return {'main': A}


def transporter(lod):
    """mountain transporter 4.6 x 1.85 x 2.25 m: low 4WD chassis, short cab at the front, flat bed with drop sides"""
    A = IA()
    for f in (-1.35, 1.25):
        axle_pair(A, lod, f, 1.80, 0.42, 0.36)
    box(A, (-2.3, -0.75, 0.38), (2.3, 0.75, 0.72), 'mgrey')
    # cab: loft with a raked windscreen
    secs = [(1.25, 0.95, 1.7), (2.05, 0.95, 1.6), (2.30, 0.95, 1.05)]
    f0 = 1.25
    rbox(A, (1.25, -0.88, 0.72), (2.32, 0.88, 1.30), 0.05, 'mbody', lod)
    cab = [(1.25, -0.85, 1.30), (2.30, -0.85, 1.30), (2.30, 0.85, 1.30), (1.25, 0.85, 1.30), (1.35, -0.82, 2.20), (1.95, -0.82, 2.20), (1.95, 0.82, 2.20), (1.35, 0.82, 2.20)]
    K.hull(A, cab, 'glass')
    rbox(A, (1.28, -0.88, 2.20), (2.00, 0.88, 2.27), 0.03, 'mbody', lod)
    if lod < 2:
        for y in (-0.84, 0.84):
            tube(A, [(2.28, y, 1.30), (1.97, y, 2.20)], 0.03, 5, 'mbody')
            tube(A, [(1.30, y, 1.30), (1.33, y, 2.20)], 0.03, 5, 'mbody')
    # bed with drop sides
    box(A, (-2.3, -0.92, 0.72), (1.20, 0.92, 0.80), 'mbody')
    if lod < 2:
        for y0, y1 in ((-0.92, -0.88), (0.88, 0.92)):
            box(A, (-2.3, y0, 0.80), (1.20, y1, 1.20), 'mbody')
        box(A, (-2.3, -0.92, 0.80), (-2.26, 0.92, 1.20), 'mbody')
        box(A, (1.16, -0.92, 0.80), (1.20, 0.92, 1.45), 'mbody')
    return {'main': A}


def slurry_tanker(lod):
    """slurry tanker (Güllefass) 6.0 x 2.3 x 2.6 m: 6000 l galvanised tank with domed ends on a single axle, manhole
    dome, pump, drawbar to the hitch at f = 3.2, rear spreader plate"""
    A = IA(); n = NS(lod, 18, 10, 6)
    R = 0.85; zc = 1.45; L = 4.3
    prof = [(0.0, -L / 2 - 0.25), (R * 0.6, -L / 2 - 0.18), (R * 0.92, -L / 2 - 0.06), (R, -L / 2), (R, L / 2), (R * 0.92, L / 2 + 0.06), (R * 0.6, L / 2 + 0.18), (0.0, L / 2 + 0.25)]
    if lod == 2:
        prof = [(0.0, -L / 2 - 0.2), (R, -L / 2), (R, L / 2), (0.0, L / 2 + 0.2)]
    K.lathe(A, prof, n, 'galv', origin=(-0.3, 0, zc), axis=(1, 0, 0))
    if lod == 0:
        for f in (-1.6, -0.3, 1.0):
            K.lathe(A, [(R + 0.015, -0.03), (R + 0.015, 0.03)], n, 'galv', origin=(-0.3 + f, 0, zc), axis=(1, 0, 0))
    axle_pair(A, lod, -0.6, 2.05, 0.62, 0.45)
    box(A, (-2.6, -0.5, 0.55), (1.8, 0.5, 0.68), 'steel')
    K.obox(A, (1.6, 0, 0.65), (3.2, 0, 0.55), 0.14, 0.12, 'steel', up=(0, 0, 1))
    if lod < 2:
        K.lathe(A, [(0.25, 0.0), (0.25, 0.12), (0.20, 0.18), (0.0, 0.2)], NS(lod, 10, 6, 4), 'galv', origin=(-0.3, 0, zc + R - 0.02))
        rbox(A, (1.70, -0.30, 1.0), (2.10, 0.30, 1.5), 0.04, 'mgreen', lod)                    # pump housing
        box(A, (-2.95, -0.55, 0.85), (-2.80, 0.55, 1.05), 'steel')                               # spreader plate
    return {'main': A}


def loader_wagon(lod):
    """forage loader wagon 7.6 x 2.4 x 3.3 m: slatted box on a tandem axle, pickup drum at the front underneath,
    gooseneck drawbar to the hitch at f = 4.4, h = 0.9"""
    A = IA()
    for f in (-1.55, -0.55):
        axle_pair(A, lod, f, 2.2, 0.48, 0.42)
    f0, f1, w2 = -3.2, 2.2, 1.2
    box(A, (f0, -w2, 1.0), (f1, w2, 1.12), 'mgreen')                                               # floor
    if lod == 2:
        box(A, (f0, -w2, 1.12), (f1, w2, 3.2), 'mgreen')
    else:
        # corner posts, top rails, horizontal slats (LOD0) or closed panels (LOD1)
        for f in (f0, f1 - 0.08, (f0 + f1) / 2):
            for s in (-w2, w2 - 0.08):
                box(A, (f, s, 1.12), (f + 0.08, s + 0.08, 3.2), 'mgreen')
        for s0, s1 in ((-w2, -w2 + 0.06), (w2 - 0.06, w2)):
            box(A, (f0, s0, 3.10), (f1, s1, 3.2), 'mgreen')
            if lod == 0:
                for z in np.linspace(1.3, 2.9, 7):
                    box(A, (f0, s0 + 0.01, z), (f1, s1 - 0.01, z + 0.07), 'mgreen')
                poly(A, [(f0, (s0 + s1) / 2, 1.12), (f1, (s0 + s1) / 2, 1.12), (f1, (s0 + s1) / 2, 3.1), (f0, (s0 + s1) / 2, 3.1)], 'hay', (0, 1 if s0 > 0 else -1, 0))
            else:
                poly(A, [(f0, s1 if s0 > 0 else s0, 1.12), (f1, s1 if s0 > 0 else s0, 1.12), (f1, s1 if s0 > 0 else s0, 3.1), (f0, s1 if s0 > 0 else s0, 3.1)],
                     'mgreen', (0, 1 if s0 > 0 else -1, 0))
        box(A, (f1 - 0.04, -w2, 1.12), (f1 + 0.02, w2, 3.3), 'mgreen')                             # front wall
        box(A, (f0 - 0.05, -w2, 1.12), (f0, w2, 3.0), 'mgreen')                                    # rear door
        K.loft(A, [[(f0 + 0.3, s, 3.2) for s in (-w2 + 0.1, w2 - 0.1)], [(f0 + 2.5, s, 3.35) for s in (-w2 + 0.1, w2 - 0.1)], [(f1 - 0.2, s, 3.35) for s in (-w2 + 0.1, w2 - 0.1)]],
               'hay', caps=(False, False), closed=False, flip=False)                               # hay load crown
    # pickup drum and rotor housing
    K.lathe(A, [(0.25, -1.0), (0.25, 1.0)], NS(lod, 12, 8, 4), 'mgrey', origin=(2.45, 0, 0.35), axis=(0, 1, 0), caps=(True, True))
    box(A, (1.7, -1.0, 0.45), (2.3, 1.0, 1.0), 'mgreen')
    # gooseneck drawbar
    tube(A, [(2.2, 0, 2.2), (3.1, 0, 2.3), (3.9, 0, 1.6), (4.4, 0, 0.9)], 0.10, NS(lod, 8, 5, 4), 'mgreen')
    return {'main': A}


def rotor(acc, lod, c, normal, R=1.4):
    """tedder rotor: hub + 6 tine arms with double tines at the ends, in the plane normal to `normal`"""
    nrm = np.array(normal, float); nrm /= np.linalg.norm(nrm)
    ref = np.array((0, 0, 1.0)) if abs(nrm[2]) < 0.9 else np.array((1.0, 0, 0))
    u = np.cross(nrm, ref); u /= np.linalg.norm(u); v = np.cross(nrm, u)
    c = np.array(c, float)
    K.lathe(acc, [(0.12, -0.08), (0.12, 0.08), (0.0, 0.10)], NS(lod, 8, 6, 4), 'mbody', origin=tuple(c), axis=tuple(nrm))
    for k in range(6):
        a = 2 * math.pi * k / 6 + 0.3
        d = u * math.cos(a) + v * math.sin(a)
        e = c + d * R
        tube(acc, [tuple(c + d * 0.1), tuple(e)], 0.022, NS(lod, 5, 4, 3), 'mbody')
        if lod == 0:
            t = np.cross(nrm, d)
            for off in (-0.04, 0.04):
                tube(acc, [tuple(e + t * off), tuple(e + t * off + nrm * -0.4 + d * 0.05)], 0.007, 3, 'galv', caps=False)


def tedder_folded(lod):
    """rotary tedder (4 rotors) folded for transport: centre frame on the 3-point headstock (f = 1.2), inner and outer
    rotors swung up into near-vertical planes, small wheels under the frame; 2.9 m wide, 3.0 m high"""
    A = IA()
    box(A, (-0.2, -0.6, 0.6), (0.2, 0.6, 0.75), 'mbody')
    K.obox(A, (0.0, 0.0, 0.7), (1.2, 0.0, 0.6), 0.12, 0.12, 'mbody', up=(0, 0, 1))
    box(A, (1.1, -0.45, 0.3), (1.2, 0.45, 1.1), 'mbody')
    for sg in (-1, 1):
        tube(A, [(0.0, sg * 0.6, 0.7), (0.0, sg * 0.75, 1.6), (0.0, sg * 0.75, 2.5)], 0.04, NS(lod, 6, 4, 3), 'mbody')
        rotor(A, lod, (0.0, sg * 0.95, 1.45), (0, sg, 0.2), R=0.95 if lod else 1.0)
        rotor(A, lod, (-0.2, sg * 1.25, 1.55), (0, sg, -0.1), R=0.95 if lod else 1.0)
        wheel(A, lod, 0.0, sg * 0.4 - (0.08 if sg > 0 else -0.08), 0.20, 0.16, side=sg)
    return {'main': A}


def trailer(lod):
    """two-axle dropside trailer 6.2 x 2.25 x 1.6 m with a drawbar to f = 3.4"""
    A = IA()
    for f in (-1.2, 1.0):
        axle_pair(A, lod, f, 1.95, 0.42, 0.32)
    box(A, (-2.6, -1.1, 0.9), (2.4, 1.1, 1.0), 'mbody')
    box(A, (-2.4, -0.4, 0.68), (2.2, 0.4, 0.9), 'steel')
    if lod == 2:
        box(A, (-2.62, -1.12, 1.0), (2.42, 1.12, 1.55), 'mbody')
    else:
        for y0, y1 in ((-1.12, -1.08), (1.08, 1.12)):
            box(A, (-2.6, y0, 1.0), (2.4, y1, 1.55), 'mbody')
            if lod == 0:
                for f in (-1.0, 0.8):
                    box(A, (f, y0 - 0.01, 1.0), (f + 0.05, y1 + 0.01, 1.55), 'galv')
        for f0 in (-2.62, 2.38):
            box(A, (f0, -1.1, 1.0), (f0 + 0.04, 1.1, 1.55), 'mbody')
    K.loft(A, [[(2.3, -0.5, 0.75)], [(3.4, 0.0, 0.70)]], 'steel') if False else None
    for sg in (-1, 1):
        K.obox(A, (2.2, sg * 0.45, 0.75), (3.4, 0.0, 0.72), 0.08, 0.08, 'steel', up=(0, 0, 1))
    return {'main': A}


def combine(lod):
    """combine harvester (valley cropland only) 8.4 x 6.0 x 3.9 m: header 6.0 m with reel, body with grain tank and
    folded unloading auger, glazed cab, big front drive wheels, steering rear wheels. Fixed colours: red body
    (machine.red), dark grey header and reel (machine.dark); never green with a yellow header (a known brand look)"""
    A = IA()
    axle_pair(A, lod, 1.4, 3.0, 0.86, 0.62, lugs=True)
    axle_pair(A, lod, -2.6, 2.6, 0.58, 0.40)
    # body: lofted rounded sections
    secs = [(-3.6, 2.2, 0.9, 2.9), (-2.4, 2.6, 0.75, 3.2), (1.0, 2.6, 0.75, 3.2), (2.0, 2.2, 0.75, 2.6)]
    if lod == 2:
        secs = [secs[0], secs[-1]]
    K.loft(A, [[(f, a, b) for a, b in K.rrect(w, z1 - z0, NS(lod, 0.18, 0.12, 0.0), NS(lod, 2, 1, 0), 0.0, (z0 + z1) / 2)] for f, w, z0, z1 in secs], 'mbody')
    # grain tank on top, cab at the front
    rbox(A, (-1.6, -1.25, 3.2), (0.9, 1.25, 3.75), 0.08, 'mbody', lod)
    zc0, zc1 = 2.55, 3.85
    if lod == 2:
        box(A, (1.6, -0.8, zc0), (2.9, 0.8, zc1), 'glass')
    else:
        K.hull(A, [(1.6, -0.8, zc0), (2.75, -0.8, zc0), (2.75, 0.8, zc0), (1.6, 0.8, zc0), (1.6, -0.75, zc1 - 0.1), (2.95, -0.75, zc1 - 0.1), (2.95, 0.75, zc1 - 0.1), (1.6, 0.75, zc1 - 0.1)], 'glass')
        rbox(A, (1.55, -0.85, zc1 - 0.1), (3.05, 0.85, zc1), 0.04, 'mbody', lod)
        for y in (-0.78, 0.78):
            tube(A, [(2.75, y, zc0), (2.95, y, zc1 - 0.1)], 0.03, 5, 'iron')
    # feeder house and header
    K.hull(A, [(2.0, -0.6, 0.8), (2.0, 0.6, 0.8), (2.0, -0.6, 2.0), (2.0, 0.6, 2.0), (3.4, -0.55, 0.5), (3.4, 0.55, 0.5), (3.4, -0.55, 1.3), (3.4, 0.55, 1.3)], 'mbody')
    hd = [(3.3, -3.0, 0.15), (3.3, 3.0, 0.15), (4.3, 3.0, 0.15), (4.3, -3.0, 0.15), (3.3, -3.0, 1.1), (3.3, 3.0, 1.1), (3.6, -3.0, 1.1), (3.6, 3.0, 1.1)]
    K.hull(A, hd, 'mdark')
    if lod < 2:
        for sg in (-1, 1):     # header end plates (dividers)
            K.hull(A, [(3.3, sg * 3.0, 0.15), (3.3, sg * 2.95, 0.15), (4.5, sg * 3.0, 0.15), (4.5, sg * 2.95, 0.15), (3.3, sg * 3.0, 1.1), (3.3, sg * 2.95, 1.1)], 'mdark')
        # reel: two end discs + bats
        nr = NS(lod, 6, 4, 3)
        for k in range(nr):
            a = 2 * math.pi * k / nr
            p = (3.9 + 0.55 * math.cos(a), 1.5 + 0.55 * math.sin(a))
            tube(A, [(p[0], -2.9, p[1]), (p[0], 2.9, p[1])], 0.025, 4, 'mdark')
        for sg in (-1, 0, 1):
            K.lathe(A, [(0.6, -0.02), (0.6, 0.02)], NS(lod, 10, 6, 4), 'mdark', origin=(3.9, sg * 2.85, 1.5), axis=(0, 1, 0), caps=(True, True))
        tube(A, [(3.9, -2.95, 1.5), (3.9, 2.95, 1.5)], 0.05, 6, 'iron')
        # folded unloading auger along the left side, straw chopper at the back
        tube(A, [(0.6, 1.25, 3.4), (0.9, 1.45, 3.3), (-3.3, 1.45, 3.1)], 0.16, NS(lod, 8, 5, 3), 'mbody')
        box(A, (-4.0, -0.9, 1.0), (-3.55, 0.9, 1.6), 'mgrey')
    return {'main': A}


# ---------------------------------------------------------------- silos
def silo(kind):
    def build(lod):
        """tower silo: steel (Ø 5.0 x 15 m, horizontal panel seams, colour variant blue / green) or concrete stave
        (Ø 4.5 x 13 m, hoops); concrete base ring, conical roof with dome cap, ladder with safety cage on the -s side,
        filling pipe; base on the ground at h = 0"""
        A = IA(); n = NS(lod, 24, 14, 8)
        steel = kind == 'steel'
        R, H = (2.5, 15.0) if steel else (2.25, 13.0)
        mat = 'silo' if steel else 'conc'
        K.lathe(A, [(R + 0.15, 0.0), (R + 0.15, 0.4), (R, 0.45)], n, 'conc')
        body = [(R, 0.45), (R, H)]
        K.lathe(A, body, n, mat)
        if lod == 0:
            for z in np.arange(1.6, H - 0.5, 1.4 if steel else 0.9):     # panel seams / hoops
                K.lathe(A, [(R + 0.012, z - 0.03), (R + 0.012, z + 0.03)], n, 'galv' if not steel else mat)
        roof = [(R + 0.08, H), (R + 0.08, H + 0.06), (0.55, H + 1.6), (0.5, H + 1.9), (0.3, H + 2.05), (0.0, H + 2.1)]
        if lod:
            roof = [(R + 0.08, H), (0.5, H + 1.65), (0.0, H + 2.1)]
        K.lathe(A, roof, n, 'galv' if steel else 'silo')
        if lod < 2:
            # ladder on -s (y < 0) side with a cage from 2.5 m up, and the filling pipe on +f
            y0 = -R - 0.35
            for x in (-0.22, 0.22):
                box(A, (x - 0.025, y0 - 0.02, 0.4), (x + 0.025, y0 + 0.02, H + 0.6), 'galv')
            if lod == 0:
                for z in np.arange(0.6, H + 0.5, 0.3):
                    tube(A, [(-0.22, y0, z), (0.22, y0, z)], 0.012, 4, 'galv', caps=False)
                for z in np.arange(2.5, H + 0.5, 1.0):
                    arc = [(0.38 * math.cos(a), y0 - 0.38 * math.sin(a) * 1.2 + 0.0, z) for a in np.linspace(0, math.pi, 7)]
                    K.sweep(A, [(-0.02, -0.004), (0.02, -0.004), (0.02, 0.004), (-0.02, 0.004)], arc, 'galv', side=(0, 0, 1))
                for a in np.linspace(0.3, math.pi - 0.3, 4):
                    x, y = 0.38 * math.cos(a), y0 - 0.38 * math.sin(a) * 1.2
                    box(A, (x - 0.015, y - 0.015, 2.5), (x + 0.015, y + 0.015, H + 0.5), 'galv')
                for x in (-0.22, 0.22):
                    box(A, (x - 0.02, -R - 0.36, H - 0.2), (x + 0.02, -R, H - 0.15), 'galv')
            tube(A, [(R + 0.18, 0.0, 0.8), (R + 0.18, 0.0, H + 0.4), (R - 0.6, 0.0, H + 1.4)], 0.09, NS(lod, 8, 5, 3), 'galv')
        return {'main': A}
    return build


def silage_tube(lod):
    """silage tube bag: run module 3.0 m, white film, flattened (2.6 wide x 1.9 high), creased, lying on the ground"""
    A = IA(); L = 3.0; n = NS(lod, 18, 10, 6); nz = noise3(23)
    rings = []
    for t in ([0.0, 0.75, 1.5, 2.25, L] if lod == 0 else [0.0, 1.5, L] if lod == 1 else [0.0, L]):
        ring = []
        for j in range(n):
            a = 2 * math.pi * j / n
            w = 1.30 * math.cos(a); h = 0.95 * math.sin(a)
            k = 1 + (0.02 * nz((math.cos(a) * 3, math.sin(a) * 3, t)) if lod == 0 and 0 < t < L else 0.0)
            z = max(h * k + 0.92, 0.02)
            ring.append((t, w * k * (1.05 if z < 0.2 else 1.0), z))
        rings.append(ring)
    K.loft(A, rings, 'wrap', caps=(False, False))
    return {'main': A}


def silage_tube_end(lod):
    """closed end of the tube (a = 0 .. 1.2, gathered and tied): attach at a run end, mirrored at the start"""
    A = IA(); n = NS(lod, 18, 10, 6)
    lv = [(0.0, 1.0), (0.4, 0.95), (0.8, 0.70), (1.05, 0.35), (1.2, 0.08)] if lod == 0 else [(0.0, 1.0), (0.8, 0.7), (1.2, 0.08)]
    rings = []
    for t, k in lv:
        rings.append([(t, 1.30 * k * math.cos(2 * math.pi * j / n), max(0.95 * k * math.sin(2 * math.pi * j / n) + 0.92 * (0.5 + 0.5 * k), 0.02)) for j in range(n)])
    K.loft(A, rings + [[(1.32, 0.0, 0.55)]], 'wrap', caps=(False, False))
    return {'main': A}


# ===================================================================== 2. army
def toblerone(lod):
    """Toblerone anti-tank block: truncated square pyramid 1.2 x 1.2 at the foot, 0.4 x 0.4 top, 0.95 m, chamfered
    arrises (weathered concrete); run module 1.6 m, the block sits in the kept band a = 0 .. 1.2"""
    A = IA(); c = (0.6, 0.0)
    b, t, Hh = 0.6, 0.2, 0.95
    rings = [[(c[0] + x, c[1] + y, 0.0) for x, y in K.rrect(2 * b, 2 * b, 0.0, 0)], [(c[0] + x, c[1] + y, Hh) for x, y in K.rrect(2 * t, 2 * t, 0.0, 0)]]
    K.loft(A, rings, 'conc', caps=(False, True))
    if lod == 0:
        K.bevel_acc(A, 0.04, 1, 30.0)              # weathered, chamfered arrises
        rng = np.random.default_rng(29)            # spalled corners: displace the vertices a little
        A.v = [(x + rng.uniform(-0.012, 0.012), y + rng.uniform(-0.012, 0.012), z + (rng.uniform(-0.01, 0.01) if z > 0.01 else 0.0)) for x, y, z in A.v]
    return {'main': A}


def bunker_chalet(lod):
    """disguised bunker: a fake chalet 6.0 x 5.0 m (front +f), concrete walls rendered as plaster, painted windows with
    shutters (atlas 'fakewin'), a dark green steel door, ventilation grille, Eternit gable roof (ridge along f)"""
    A = IA(); W, D, Hw, Hr = 6.0, 5.0, 2.8, 4.5
    box(A, (-W / 2, -D / 2, -0.1), (W / 2, D / 2, Hw), 'plaster', 0.03 if lod == 0 else 0.0)
    # gables (f = +-W/2) and roof (ridge along f), 0.6 m overhang
    for x, sg in ((W / 2, 1), (-W / 2, -1)):
        poly(A, [(x, -D / 2, Hw), (x, D / 2, Hw), (x, 0.0, Hr)], 'wood', (sg, 0, 0))
    ov = 0.6; t = 0.12
    for sg in (-1, 1):
        q = [(-W / 2 - ov, 0.0, Hr + 0.05), (W / 2 + ov, 0.0, Hr + 0.05), (W / 2 + ov, sg * (D / 2 + ov), Hw - ov * (Hr - Hw) / (D / 2) + 0.05),
             (-W / 2 - ov, sg * (D / 2 + ov), Hw - ov * (Hr - Hw) / (D / 2) + 0.05)]
        K.hull(A, q + [(x, y, z + t) for x, y, z in q], 'roof')
    if lod < 2:
        # painted windows (two on the front gable wall, three on each long side), steel door on the front
        for y in (-1.3, 1.3):
            decal(A, 'fakewin', (W / 2 + 0.004, y, 1.75), (0, 1, 0), (0, 0, 1), 1.0, 0.78)
        for sg in (-1, 1):
            for x in (-1.8, 0.0, 1.8):
                decal(A, 'fakewin', (x, sg * (D / 2 + 0.004), 1.6), (-sg, 0, 0), (0, 0, 1), 1.0, 0.78)
        box(A, (W / 2 - 0.02, -0.55, 0.0), (W / 2 + 0.05, 0.55, 2.1), 'army', 0.01 if lod == 0 else 0.0)
        if lod == 0:
            box(A, (W / 2 + 0.05, 0.30, 1.0), (W / 2 + 0.09, 0.42, 1.06), 'iron')               # lever handle
            box(A, (W / 2 - 0.02, -0.4, 2.5), (W / 2 + 0.03, 0.4, 2.75), 'iron')                # vent grille under the gable
            box(A, (-W / 2 - 0.05, -D / 2 - 0.05, -0.1), (W / 2 + 0.05, D / 2 + 0.05, 0.35), 'conc', 0.02)   # plinth
    return {'main': A}


# ===================================================================== 3. mountain
def summit_cross(lod):
    """summit cross: larch beams 0.18 x 0.14, 4.0 m, cross bar 2.0 m at 3.0 m, iron corner straps, on a mortared stone
    base 1.3 m wide; galvanised book box ('Gipfelbuch') on the post at 1.35 m facing +f"""
    A = IA(); nz = noise3(53)
    # stone base: lumpy lathe
    n = NS(lod, 12, 8, 5)
    rings = []
    for z, r in ((0.0, 0.72), (0.25, 0.70), (0.55, 0.60), (0.75, 0.45)):
        rings.append([(r * math.cos(2 * math.pi * j / n) * (1 + (0.08 * nz((j, z * 3, 1)) if lod < 2 else 0)), r * math.sin(2 * math.pi * j / n) * (1 + (0.08 * nz((j, z * 3, 2)) if lod < 2 else 0)), z) for j in range(n)])
    K.loft(A, rings, 'stone', caps=(False, True))
    rb = lambda mn, mx: rbox(A, mn, mx, 0.015, 'wdark', lod)
    rb((-0.07, -0.09, 0.6), (0.07, 0.09, 4.0))
    rb((-0.07, -1.0, 2.95), (0.07, 1.0, 3.13))
    if lod == 0:
        for y in (-0.10, 0.10):
            box(A, (0.07, y - 0.08 if y > 0 else y, 2.85), (0.08, y + 0.08 if y < 0 else y, 3.23), 'iron')
        K.lathe(A, [(0.0, 4.0), (0.05, 4.02), (0.0, 4.12)], 6, 'brass')     # finial
    if lod < 2:
        rbox(A, (0.07, -0.12, 1.25), (0.25, 0.12, 1.55), 0.012, 'galv', lod)
        decal(A, 'gipfelbuch', (0.251, 0.0, 1.42), (0, 1, 0), (0, 0, 1), 0.20, 0.09)
    return {'main': A}


# Steel snow bridge geometry (slope frame: a along the contour, s = up the slope ALONG the surface, h = along the slope
# normal; the ground is the plane h = 0). Two feet per support pair, both at a = 0:
#   U (uphill foot, s = 0): micropile / ground-anchor head plate; a short pedestal carries the girder base.
#   D (downhill foot, s = -SB_SD): concrete footing (embedded 0.15 m) with a steel plate; the strut stands on it.
# The girder rises from the pedestal top, raked SB_RAKE from the slope normal toward uphill (world: slope angle minus
# 15 deg from vertical, toward the valley; 15-30 deg on 30-45 deg release slopes). Cross beams on its uphill face.
SB_RAKE = math.radians(15.0)
SB_SD = 2.2          # horizontal-in-slope distance U -> D
SB_PED = 0.20        # pedestal height at U (stretch zone of foot U)
SB_LG = 3.6          # girder length
SB_TJ = 2.1          # strut joint, along the girder
SB_FOOT_TOP = 0.25   # top of the downhill footing
SB_G = (math.sin(SB_RAKE), math.cos(SB_RAKE))              # girder direction in (s, h)
SB_N = (math.cos(SB_RAKE), -math.sin(SB_RAKE))             # girder face normal toward uphill in (s, h)


def _sb_pt(t, off=0.0):
    """point on the girder axis at t (m from its base) offset 'off' along the uphill face normal -> (s, h)"""
    return (SB_G[0] * t + SB_N[0] * off, SB_PED + SB_G[1] * t + SB_N[1] * off)


SB_J = _sb_pt(SB_TJ, -0.10)                                  # strut joint on the downhill face of the girder
SB_D = (-SB_SD, SB_FOOT_TOP)                                 # strut foot (top of the footing plate)
SB_BEAMS_T = tuple(round(0.16 + 0.415 * i, 3) for i in range(9))   # 9 cross beams (HEA 120), clear gap about 0.3 m


def sb_support(A, lod):
    """one support pair (girder + strut) with both feet, at a = 0"""
    n = NS(lod, 8, 6, 4)
    # foot U: anchor head plate on the ground, anchor bar stub, pedestal tube, girder base plate
    box(A, (-0.18, -0.18, 0.0), (0.18, 0.18, 0.03), 'galv')
    K.lathe(A, [(0.07, 0.0), (0.07, SB_PED)], n, 'galv', caps=(False, True))
    if lod < 2:
        K.lathe(A, [(0.03, 0.03), (0.03, 0.09), (0.0, 0.10)], 5, 'steel', origin=(0.12, 0.12, 0.0))      # anchor nut
        box(A, (-0.11, -0.12, SB_PED - 0.02), (0.11, 0.12, SB_PED + 0.01), 'steel')
    g0 = (0.0, *_sb_pt(0.0)); g1 = (0.0, *_sb_pt(SB_LG))
    K.obox(A, g0, g1, 0.16, 0.14, 'steel', up=(1, 0, 0))
    # foot D: concrete footing embedded 0.15 m, steel plate, strut
    if lod < 2:
        rbox(A, (-0.28, -SB_SD - 0.28, -0.15), (0.28, -SB_SD + 0.28, SB_FOOT_TOP - 0.02), 0.03, 'conc', lod)
    else:
        box(A, (-0.28, -SB_SD - 0.28, -0.15), (0.28, -SB_SD + 0.28, SB_FOOT_TOP - 0.02), 'conc')
    box(A, (-0.16, -SB_SD - 0.16, SB_FOOT_TOP - 0.02), (0.16, -SB_SD + 0.16, SB_FOOT_TOP), 'galv')
    K.obox(A, (0.0, *SB_D), (0.0, *SB_J), 0.12, 0.12, 'steel', up=(1, 0, 0))


def sb_foot_weights(co):
    """per-vertex stretch weights (wU, wD) in the part frame (x = a, y = s, z = h): 1 at a foot, 0 where the member
    meets the rigid frame. The app moves each vertex vertically by wU * dU + wD * dD (contract)."""
    a, s, h = co
    wU = 0.0; wD = 0.0
    if abs(s) < 0.25 and h <= SB_PED + 0.015 and abs(a) < 0.25:       # anchor plate, nut, pedestal
        wU = 1.0 if h < SB_PED - 0.03 else 0.0                      # plate + nut rigid with the foot, the pedestal tube stretches
    dx, dy = SB_J[0] - SB_D[0], SB_J[1] - SB_D[1]; L2 = dx * dx + dy * dy
    t = ((s - SB_D[0]) * dx + (h - SB_D[1]) * dy) / L2
    tc = min(1.0, max(0.0, t)); px, py = SB_D[0] + tc * dx, SB_D[1] + tc * dy
    if math.hypot(s - px, h - py) < 0.12 and abs(a) < 0.25 and s < SB_J[0] - 0.05:
        wD = 1.0 - tc                                                 # strut: 1 at the foot, 0 at the girder joint
    if abs(s + SB_SD) < 0.3 and h <= SB_FOOT_TOP + 0.005 and abs(a) < 0.35:
        wD = 1.0                                                      # footing + plate move with the foot
    return wU, wD


def snow_bridge(lod):
    """steel snow bridge (Stahlschneebruecke), run module 4.0 m along the contour, built in the SLOPE frame (see
    SB_* above): support pair at a = 0 standing on its two feet, nine HEA 120 cross beams a = 0 .. 4 on the uphill face of
    the girder (the next module's support carries their far end). Grate 3.5 m along the girder, lowest beam
    bottom 0.25 m above the ground (normal), top beam top at 3.60 m. Node 'end': the closing support pair
    for a = run length (no beams). TEXCOORD_1 = (wU, wD) foot stretch weights (contract: snow bridge placement)."""
    A = IA(); L = 4.0
    sb_support(A, lod)
    tb = SB_BEAMS_T if lod < 2 else SB_BEAMS_T[::2]
    for t in tb:
        cs, ch = _sb_pt(t, 0.08 + 0.06)        # beam centre on the uphill face
        ux, uy = SB_G; nx, ny = SB_N
        if lod == 0:      # H section: flanges parallel to the girder face, web along the face normal
            for k in (-1, 1):
                q = [(cs + nx * k * 0.055 + ux * u, ch + ny * k * 0.055 + uy * u) for u in (-0.06, 0.06)]
                K.obox(A, (0.0, (q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2), (L, (q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2), 0.12, 0.01, 'steel', up=(0, SB_G[0], SB_G[1]))
            K.obox(A, (0.0, cs, ch), (L, cs, ch), 0.11, 0.008, 'steel', up=(0, SB_N[0], SB_N[1]))
        else:
            K.obox(A, (0.0, cs, ch), (L, cs, ch), 0.12, 0.12, 'steel', up=(0, SB_G[0], SB_G[1]))
    E = IA(); sb_support(E, lod)
    return {'main': A, 'end': E}


def flag_on_pole(A, lod, cell, H, side, pole_mat='white', ball='brass', r=0.045, flag=1.2, wave=True):
    n = NS(lod, 8, 5, 3)
    K.lathe(A, [(r, 0.0), (r * 0.7, H), (0.0, H + 0.01)], n, pole_mat)
    if lod < 2:
        K.lathe(A, [(0.0, H - 0.01), (0.06, H + 0.05), (0.0, H + 0.12)], n, ball)
    # flag on +s, slight wave: 3 vertical strips, each double-sided
    nsx = NS(lod, 4, 2, 1)
    zt = H - 0.10; zb = zt - flag
    for i in range(nsx):
        s0 = r + flag * i / nsx; s1 = r + flag * (i + 1) / nsx
        f0 = 0.06 * math.sin(i * 1.7) if wave else 0.0; f1 = 0.06 * math.sin((i + 1) * 1.7) if wave else 0.0
        u0, u1 = -0.5 + i / nsx, -0.5 + (i + 1) / nsx
        pts = [(f0, s0, zb), (f1, s1, zb), (f1, s1, zt), (f0, s0, zt)]
        F = FACE[cell][0]
        uv = [fuv(cell, u0 * F, -F / 2), fuv(cell, u1 * F, -F / 2), fuv(cell, u1 * F, F / 2), fuv(cell, u0 * F, F / 2)]
        poly(A, pts, 'face', (1, 0, 0), uv=uv)
        poly(A, pts, 'face', (-1, 0, 0), uv=[fuv(cell, -u0 * F, -F / 2), fuv(cell, -u1 * F, -F / 2), fuv(cell, -u1 * F, F / 2), fuv(cell, -u0 * F, F / 2)])


def flagpole_ch(lod):
    A = IA(); flag_on_pole(A, lod, 'flag_ch', 7.0, 1); return {'main': A}


def flagpole_be(lod):
    A = IA(); flag_on_pole(A, lod, 'flag_be', 7.0, 1); return {'main': A}


def flagpole_gw(lod):
    A = IA(); flag_on_pole(A, lod, 'flag_gw', 7.0, 1); return {'main': A}


def hut_flag(lod):
    """SAC-hut style flag: 9 m larch pole on a stone footing with three guy wires, Swiss flag 1.5 m (no club emblem)"""
    A = IA()
    K.lathe(A, [(0.5, 0.0), (0.45, 0.35), (0.0, 0.4)], NS(lod, 10, 6, 4), 'stone')
    sub = IA(); flag_on_pole(sub, lod, 'flag_ch', 9.0, 1, pole_mat='wood', ball='galv', r=0.07, flag=1.5)
    A.extend(sub)
    if lod < 2:
        for k in range(3):
            a = 2 * math.pi * k / 3 + 0.5
            tube(A, [(0.0, 0.0, 6.0), (3.2 * math.cos(a), 3.2 * math.sin(a), 0.0)], 0.006, 3, 'galv', caps=False)
    return {'main': A}


def balcony_flag(cell):
    def build(lod):
        """flag on a 1.6 m pole in a balcony / wall bracket: bracket on the wall plane f = 0, pole leaning out (+f) at
        45 deg, flag 0.9 x 0.9 hanging from the pole (atlas both sides)"""
        A = IA(); a = math.radians(45); Lp = 1.6
        if lod < 2:
            box(A, (0.0, -0.06, -0.12), (0.02, 0.06, 0.12), 'galv')
            K.lathe(A, [(0.035, 0.0), (0.035, 0.18)], 6, 'galv', origin=(0.02, 0, 0), axis=(math.sin(a), 0, math.cos(a)))
        d = (math.sin(a), 0.0, math.cos(a))
        tube(A, [(0.02, 0, 0), (0.02 + d[0] * Lp, 0, d[2] * Lp)], 0.02, NS(lod, 6, 4, 3), 'white')
        if lod < 2:
            K.lathe(A, [(0.0, 0.0), (0.04, 0.04), (0.0, 0.08)], 6, 'brass', origin=(0.02 + d[0] * Lp, 0, d[2] * Lp), axis=d)
        # flag hanging from the pole: its HOIST edge runs along the pole from t = 0.4 to 1.3 m (top of the flag at the
        # pole-tip end), the fly hangs below. Same UVs on both faces: the -s face reads correctly (hoist on the left,
        # rotated with the pole), the +s face shows the mirror image like a real flag seen from behind.
        F = 0.9; p0 = 0.4; cw = FACE[cell][0]
        pts = [(0.02 + d[0] * t, 0.0, d[2] * t + hz) for t, hz in ((p0, -F), (p0 + F, -F), (p0 + F, 0.0), (p0, 0.0))]
        uv = [fuv(cell, cw / 2, -cw / 2), fuv(cell, cw / 2, cw / 2), fuv(cell, -cw / 2, cw / 2), fuv(cell, -cw / 2, -cw / 2)]
        for sg in (1, -1):
            poly(A, pts, 'face', (0, -sg, 0), uv=list(uv))
        return {'main': A}
    return build


# ===================================================================== 4. recycling, bench, cycle sign
REC_COLS = ['r_green', 'r_brown', 'r_white', 'r_grey', 'r_red']


def rec_inlet(acc, lod, f, s, stripe):
    """underground-container inlet (photo 38): stainless column Ø 0.52, 0.95 m at the back, top slanted down toward
    the front (+f) to 0.80 m, round throat in the slanted lid, a vertical colour stripe on the front, a small pull rod
    on top at the back, on its round steel ground plate Ø 1.7 m"""
    n = NS(lod, 16, 10, 6); R = 0.26
    K.lathe(acc, [(0.85, 0.0), (0.85, 0.015), (0.0, 0.02)], NS(lod, 20, 12, 6), 'steel', origin=(f, s, 0.0))
    zt = lambda x: 0.875 - 0.075 * x / R
    ring = lambda z0fn, r: [(f + r * math.cos(2 * math.pi * j / n), s + r * math.sin(2 * math.pi * j / n), z0fn(r * math.cos(2 * math.pi * j / n))) for j in range(n)]
    rings = [ring(lambda x: 0.02, R), ring(lambda x: zt(x) - 0.02, R), ring(lambda x: zt(x), R - 0.02)]
    if lod == 0:
        rings += [ring(lambda x: zt(x), 0.13), ring(lambda x: zt(x) - 0.08, 0.13)]
    K.loft(acc, rings, 'stain', caps=(False, True))
    if lod < 2:
        # colour stripe: a curved band on the front, 0.12 wide, from 0.1 to the lid
        m = 4 if lod == 0 else 2
        a0 = -0.24
        for k in range(m):
            a1 = a0 + 0.48 / m
            p = lambda a, z: (f + (R + 0.002) * math.cos(a), s + (R + 0.002) * math.sin(a), z)
            poly(acc, [p(a0, 0.10), p(a1, 0.10), p(a1, zt(R * math.cos(a1)) - 0.06), p(a0, zt(R * math.cos(a0)) - 0.06)], stripe, (math.cos((a0 + a1) / 2), math.sin((a0 + a1) / 2), 0))
            a0 = a1
        tube(acc, [(f - R + 0.06, s, zt(-R + 0.06)), (f - R + 0.06, s, zt(-R + 0.06) + 0.16)], 0.012, 5, 'stain')
        if lod == 0:
            tube(acc, [(f - R + 0.06, s - 0.05, zt(-R + 0.06) + 0.16), (f - R + 0.06, s + 0.05, zt(-R + 0.06) + 0.16)], 0.012, 5, 'stain')


def recycling_station(lod):
    """Sammelstelle with underground containers (photo 38): paved pad 9.5 x 3.6 m (front edge = +f, toward the road),
    five inlets in a row (green, brown, white glass, metal, alu), information board on two posts at the -s end"""
    A = IA()
    box(A, (-1.8, -4.75, -0.05), (1.8, 4.75, 0.04), 'pave', 0.02 if lod == 0 else 0.0)
    for i, m in enumerate(REC_COLS):
        rec_inlet(A, lod, 0.2, -3.2 + 1.75 * i, m)
    # info board facing +f at s = -4.3
    for y in (-4.6, -3.95):
        K.lathe(A, [(0.03, 0.0), (0.03, 1.9), (0.0, 1.92)], NS(lod, 6, 4, 3), 'galv', origin=(-1.2, y, 0.0))
    rbox(A, (-1.25, -4.65, 1.0), (-1.19, -3.9, 1.95), 0.01, 'mgrey', lod, axis=0)
    if lod < 2:
        decal(A, 'rec_info', (-1.189, -4.275, 1.475), (0, 1, 0), (0, 0, 1), 0.70, 0.93)
    return {'main': A}


def rec_container(acc, lod, f, s, stripe, label):
    """rural above-ground glass container 1.5 x 1.5 x 1.6 m: rounded steel box, two round inlet holes with rubber
    collars on top front, lifting knob, colour band, label on the front"""
    rbox(acc, (f - 0.75, s - 0.75, 0.0), (f + 0.75, s + 0.75, 1.45), 0.12, 'r_grey' if stripe != 'r_grey' else 'mgrey', lod)
    K.loft(acc, [[(f + x, s + y, 1.45) for x, y in K.rrect(1.5 - 0.02, 1.5 - 0.02, 0.1, NS(lod, 2, 1, 0))],
                 [(f + x, s + y, 1.62) for x, y in K.rrect(1.1, 1.1, 0.1, NS(lod, 2, 1, 0))]], stripe, caps=(False, True))
    if lod < 2:
        for y in (-0.3, 0.3):
            K.lathe(acc, [(0.13, 0.0), (0.13, 0.03), (0.09, 0.03), (0.09, -0.05), (0.0, -0.05)], NS(lod, 10, 6, 4), 'iron', origin=(f + 0.35, s + y, 1.56))
        K.lathe(acc, [(0.06, 0.0), (0.06, 0.15), (0.12, 0.2), (0.0, 0.26)], NS(lod, 8, 5, 3), 'galv', origin=(f, s, 1.62))
        decal(acc, label, (f + 0.751, s, 0.95), (0, 1, 0), (0, 0, 1), 0.40, 0.30)


def recycling_rural(lod):
    """rural above-ground glass collection: three containers (green, brown, white) on a gravel pad, front +f"""
    A = IA()
    box(A, (-1.2, -2.8, -0.05), (1.2, 2.8, 0.02), 'pave')
    for i, (m, lb) in enumerate((('r_green', 'lbl_green'), ('r_brown', 'lbl_brown'), ('r_white', 'lbl_white'))):
        rec_container(A, lod, 0.0, -1.8 + 1.8 * i, m, lb)
    return {'main': A}


def rec_inlet_single(lod):
    A = IA(); rec_inlet(A, lod, 0.0, 0.0, 'r_green'); return {'main': A}


def hike_bench(lod):
    """hiking bench: two split-log seat boards on larch trestles with a backrest, brass donor plaque on the backrest
    (runtime text rect attach.plaque); sitter looks along +f"""
    A = IA(); L = 1.8
    for y in (-0.7, 0.7):
        rbox(A, (-0.25, y - 0.05, 0.0), (0.20, y + 0.05, 0.42), 0.015, 'wdark', lod)
        if lod < 2:
            K.obox(A, (-0.22, y, 0.42), (-0.32, y, 0.88), 0.08, 0.06, 'wdark', up=(1, 0, 0))
    for f0 in (-0.20, 0.0):
        rbox(A, (f0, -L / 2, 0.42), (f0 + 0.18, L / 2, 0.47), 0.02, 'wood', lod, axis=1)
    bk = [(-0.27, -L / 2, 0.62), (-0.27, L / 2, 0.62), (-0.33, L / 2, 0.86), (-0.33, -L / 2, 0.86)]
    K.hull(A, bk + [(x - 0.05, y, z) for x, y, z in bk], 'wood')
    if lod < 2:
        t = math.atan2(0.06, 0.24)
        decal(A, 'smp_plaque' if False else 'plaque', (-0.300 + 0.006, 0.0, 0.74), (0, 1, 0), (-math.sin(t), 0, math.cos(t)), 0.18, 0.06)
    return {'main': A}


def cycle_sign(right):
    def build(lod):
        """red cycle-route direction plate 0.80 x 0.20 (runtime text, atlas cycle_R / cycle_L) on a galvanised post
        Ø 60 mm 2.4 m; plate centre at 2.2 m, tail clamped to the post, tip toward +s (R) or -s (L)"""
        A = IA(); n = NS(lod, 8, 5, 3)
        K.lathe(A, [(0.03, 0.0), (0.03, 2.4), (0.0, 2.43)], n, 'galv')
        cellname = 'cycle_R' if right else 'cycle_L'
        W, H = FACE[cellname]; tip = 0.88 * H; sg = 1 if right else -1
        s0 = sg * (W / 2 - 0.05)
        out = [(-W / 2, -H / 2), (W / 2 - tip, -H / 2), (W / 2, 0.0), (W / 2 - tip, H / 2), (-W / 2, H / 2)]
        out = [(sg * x, y) for x, y in out]
        if not right:
            out = out[::-1]
        f0 = 0.06; hc = 2.2
        poly(A, [(f0, s0 + x, hc + y) for x, y in out], 'face', (1, 0, 0), uv=[fuv(cellname, x, y) for x, y in out])
        poly(A, [(f0 - 0.02, s0 + x, hc + y) for x, y in out], 'galv', (-1, 0, 0))
        if lod < 2:
            for i in range(len(out)):
                (x0, y0), (x1, y1) = out[i], out[(i + 1) % len(out)]
                q = [(f0, s0 + x0, hc + y0), (f0, s0 + x1, hc + y1), (f0 - 0.02, s0 + x1, hc + y1), (f0 - 0.02, s0 + x0, hc + y0)]
                nx = (y1 - y0); ny = -(x1 - x0)
                cx = sum(p[0] for p in out) / len(out); cy = sum(p[1] for p in out) / len(out)
                if nx * ((x0 + x1) / 2 - cx) + ny * ((y0 + y1) / 2 - cy) < 0:
                    nx, ny = -nx, -ny
                poly(A, q, 'galv', (0, nx, ny))
            if lod == 0:
                for h in (hc - 0.05, hc + 0.05):
                    box(A, (-0.045, -0.04, h - 0.015), (f0 - 0.02, 0.04, h + 0.015), 'galv')
        return {'main': A}
    return build


# ===================================================================== 5. gas pipeline markers + utility plates
# From Alain's photos (ref_alain/39 tent marker, 40 flat marker, 41 valve / hydrant post); no operator wordmarks.
TENT_H = 2.75        # top of the pole = underside of the tent
TENT_L = 0.95        # tent length along s (= pipeline direction)
TENT_B = 0.20        # half base width (f)
TENT_A = 0.30        # apex height above the base


def gas_marker_tent(lod):
    """main Swiss high-pressure gas marker: galvanised pole 76 mm, 2.75 m, orange band 0.5-0.6 m; on top a horizontal
    'tent' prism of folded galvanised sheet 0.95 m long along s (the pipeline), both sloped faces orange with the id
    (atlas gas_tent, runtime id) readable from +f and -f; thin rods out of both ends of the ridge"""
    A = IA(); n = NS(lod, 10, 6, 4); H = TENT_H
    K.lathe(A, [(0.038, -0.05), (0.038, H - 0.02), (0.0, H - 0.01)], n, 'galv')
    if lod < 2:
        K.lathe(A, [(0.040, 0.50), (0.040, 0.60)], n, 'gasor')
        box(A, (-0.05, -0.06, H - 0.03), (0.05, 0.06, H + 0.005), 'galv')                     # pole cap / bracket
    L2 = TENT_L / 2; B = TENT_B; Ap = TENT_A; z0 = H
    slant = math.hypot(B, Ap); uyf = (-B / slant, 0.0, Ap / slant); uyb = (B / slant, 0.0, Ap / slant)
    # sheet: two sloped faces (galvanised body, decal on top), folded 2 cm lips at the eaves, open ends show the inside
    for sg in (1, -1):
        q = [(sg * B, -L2, z0), (sg * B, L2, z0), (0.0, L2, z0 + Ap), (0.0, -L2, z0 + Ap)]
        poly(A, q, 'galv', (-sg * Ap, 0, -B))                                                    # inside (seen from below)
        o = (sg * B / 2 + sg * 0.002, 0.0, z0 + Ap / 2 + 0.0015)
        if sg > 0:
            decal(A, 'smp_gas_tent', o, (0, 1, 0), uyf, TENT_L, slant)
        else:
            decal(A, 'smp_gas_tent', o, (0, -1, 0), uyb, TENT_L, slant)
        if lod < 2:
            box(A, (min(sg * B, sg * (B - 0.025)), -L2, z0 - 0.018), (max(sg * B, sg * (B - 0.025)), L2, z0), 'galv')   # eave lip
    if lod < 2:
        for sy in (-1, 1):                                                                       # ridge rods
            tube(A, [(0.0, sy * (L2 - 0.05), z0 + Ap - 0.01), (0.0, sy * (L2 + 0.30), z0 + Ap - 0.01)], 0.008, 4, 'galv')
        box(A, (-0.012, -L2 + 0.05, z0), (0.012, L2 - 0.05, z0 + Ap - 0.02), 'galv')            # inner rib on the pole
    return {'main': A}


def gas_marker_flat(lod):
    """second Swiss type: white pole 60 mm, 2.6 m, orange-yellow band at 1.45 m, small grey box at 0.95 m; flat plate
    0.80 x 0.34 (atlas gas_flat, runtime id) on top facing +f and -f, on a dark under-frame"""
    A = IA(); n = NS(lod, 8, 5, 3); H = 2.6
    K.lathe(A, [(0.03, -0.05), (0.03, H), (0.0, H + 0.01)], n, 'white')
    if lod < 2:
        K.lathe(A, [(0.032, 1.40), (0.032, 1.50)], n, 'gasor')
        rbox(A, (0.03, -0.045, 0.88), (0.11, 0.045, 1.02), 0.01, 'mgrey', lod)
    hc = H + 0.06 + 0.17
    box(A, (-0.02, -0.40, H + 0.01), (0.02, 0.40, H + 0.06), 'iron')                            # under-frame
    box(A, (-0.006, -0.40, hc - 0.17), (0.006, 0.40, hc + 0.17), 'iron')
    decal(A, 'smp_gas_flat', (0.0065, 0.0, hc), (0, 1, 0), (0, 0, 1))
    decal(A, 'smp_gas_flat', (-0.0065, 0.0, hc), (0, -1, 0), (0, 0, 1))
    return {'main': A}


def tplate_geo(A, cell, o, W, H, nrm_f=1):
    """thin enamel plate 6 mm with its atlas face toward +f (nrm_f = 1) at centre o"""
    f = o[0]
    box(A, (f - 0.006 if nrm_f > 0 else f, o[1] - W / 2, o[2] - H / 2), (f if nrm_f > 0 else f + 0.006, o[1] + W / 2, o[2] + H / 2), 'galv')
    decal(A, cell, (f + 0.0005 * nrm_f, o[1], o[2]), (0, nrm_f, 0), (0, 0, 1), W, H)


def valve_plate_post(lod):
    """Hinweisschild post (ref 41, Swiss colours): grey pole 60 mm, 2.1 m, orange reflective sleeve 0.85-1.20 m with a
    red band above; plates on a flat bar facing +f: hydrant plate (0.25 x 0.20) on the right, water valve (0.20 x 0.16)
    on the left, gas valve below"""
    A = IA(); n = NS(lod, 8, 5, 3)
    K.lathe(A, [(0.03, -0.05), (0.03, 2.1), (0.0, 2.11)], n, 'mgrey')
    if lod < 2:
        K.lathe(A, [(0.034, 0.85), (0.034, 1.20)], n, 'gasor')
        K.lathe(A, [(0.034, 1.20), (0.034, 1.25)], n, 'r_red')
        box(A, (0.03, -0.26, 1.60), (0.045, 0.26, 1.64), 'galv')
    tplate_geo(A, 'smp_hyd_plate', (0.052, 0.13, 1.92), 0.25, 0.20)
    tplate_geo(A, 'smp_valve_w', (0.052, -0.115, 1.90), 0.20, 0.16)
    tplate_geo(A, 'smp_valve_g', (0.052, -0.115, 1.72), 0.20, 0.16)
    return {'main': A}


def hydrant_plate(lod):
    """wall-mounted hydrant plate 0.25 x 0.20 (white, red border, H + T layout; runtime numbers), wall plane f = 0,
    centre 1.8 m"""
    A = IA(); tplate_geo(A, 'smp_hyd_plate', (0.006, 0.0, 1.8), 0.25, 0.20); return {'main': A}


def valve_plate(lod):
    """wall-mounted water valve plate 0.20 x 0.16 (white, blue border, S + T layout; gas variant: swap the face to the
    valve_g cell), wall plane f = 0, centre 1.2 m"""
    A = IA(); tplate_geo(A, 'smp_valve_w', (0.006, 0.0, 1.2), 0.20, 0.16); return {'main': A}


# ===================================================================== contract data
FIX = {'mode': 'fixed'}; SINGLE = {'mode': 'single'}
SC = lambda D, param: {'mode': 'scale', 'default': D, 'param': param}
TILE = lambda L, m0, m1, lo=0.0: {'mode': 'tile', 'L': L, 'min': m0, 'max': m1, 'lo': lo}
RUN = 'run'


def P_(build, fam, frame='point', a=SINGLE, cull=400, ctx='ground', note='', rule='', attach=None, variants=None, budget=700):
    return dict(build=build, fam=fam, frame=frame, a=a, cull=cull, ctx=ctx, note=note, rule=rule, attach=attach or {},
                variants=variants or {}, budget=budget)


V_WRAP = {'wrap': VARIANTS['wrap']}; V_BODY = {'mbody': VARIANTS['mbody']}
PARTS = {
    # --- farm
    'bale_round': P_(bale_round, 'farm', cull=600, note='wrapped silage round bale Ø 1.25 x 1.2 m lying, axis along s; sagging, flattened contact patch, creased wrap; wrap colour = variant', rule='landuse=farmyard / meadow near farm buildings: 0-12 per farm in clusters (contract)', variants=V_WRAP),
    'bale_round_end': P_(bale_round_end, 'farm', cull=600, note='the same bale standing on its flat end', rule='mixed into bale clusters (30 %)', variants=V_WRAP),
    'bale_row': P_(bale_row, 'farm', RUN, a=TILE(1.25, 1.2, 1.4, 1.2), cull=700, ctx='run', note='stacked row: bales on their flat ends, two high (2.4 m); one bale pair per 1.25 m module', rule='along a farmyard edge / track beside landuse=farmyard: one row 4-20 m per farm (contract)', variants=V_WRAP, budget=1500),
    'bale_square': P_(bale_square, 'farm', cull=500, note='big square hay / straw bale 2.2 x 1.2 x 0.9 m, twine grooves', rule='farmyard, valley farms (with cropland)'),
    'bale_square_stack': P_(bale_square_stack, 'farm', cull=600, note='2 x 2 stack of square bales (2.2 x 2.44 x 1.8 m)', rule='farmyard / barn side, valley farms', budget=1500),
    'woodpile_wall': P_(woodpile_wall, 'farm', RUN, a=TILE(2.0, 1.5, 2.6), cull=400, ctx='walls', note='Holzbeige against a wall: 2.0 m module, 1.6 m high, 0.36 m deep (33 cm logs), log ends on the face (atlas logends) toward -s, wall at s = 0.36, Eternit cover board', rule='under the eaves of chalets / farm buildings, south or east wall, 1-3 per building (contract)'),
    'woodpile_free': P_(woodpile_free, 'farm', RUN, a=TILE(2.0, 1.5, 2.6), cull=400, ctx='run', note='freestanding Holzbeige: two rows (0.72 m), log ends on both faces, ridge cover', rule='forest edge / farmyard, 1 in 4 farms; along forestry tracks (contract)'),
    'efence': P_(efence, 'farm', RUN, a=TILE(5.0, 3.0, 7.0, 0.05), cull=250, ctx='run', note='electric pasture fence: plastic post at a = 0, two white tapes at 0.45 / 0.90 m sagging 3 cm; follows curves by tiling; post colour = variant', rule='pasture boundaries (landuse=meadow + farm nearby, or OSM barrier=fence + fence_type=electric) (contract)', variants={'fpost': VARIANTS['fpost']}),
    'efence_gate': P_(efence_gate, 'farm', RUN, cull=250, ctx='run', note='3 m gate in the fence: two posts, yellow spring handles with hooks carrying the tapes', rule='where a track / path crosses an electric fence'),
    'efence_energiser_solar': P_(energiser(True), 'farm', cull=250, note='energiser on its post with a tilted solar panel, earth rod, yellow warning plate', rule='one per fenced pasture, at a corner near a track'),
    'efence_energiser_battery': P_(energiser(False), 'farm', cull=250, note='battery box + energiser on the ground, earth rod, warning plate', rule='as solar (seeded 40 %)'),
    'milk_stand': P_(milk_stand, 'farm', cull=300, note='Milchbänkli: timber platform at 0.75 m with two milk cans and a crate; front +f toward the road', rule='at the farm access on the road, 1 in 3 farms (contract)', budget=1500),
    'farm_shop': P_(farm_shop, 'farm', cull=350, note='Hofladen stand 1.6 x 0.9 m, open to -s (the road), chalkboard, honesty box, egg boxes, jars, name board', rule='shop=farm (OSM) or 1 in 6 farms on a road (contract)',
                    attach={'board': {'cell': 'shop_sign', 'note': 'name board text drawn at runtime over the atlas cell'}}, budget=1500),
    'treichel': P_(treichel, 'farm', cull=120, ctx='wall', note='Treichel (sheet cow bell 0.36 m) on an embroidered strap hanging from a peg at 1.9 m; wall plane s ... at f = 0', rule='decoration on barn / chalet walls by the door, 1 in 5 farms (contract)'),
    'tractor': P_(tractor, 'machine', cull=600, note='generic mid-size tractor 4.1 x 2.1 x 2.75 m (no brand), body colour = variant', rule='farmyard, 1 per farm (60 %)', variants=V_BODY, budget=3000),
    'motor_mower': P_(motor_mower, 'machine', cull=350, note='single-axle motor mower with 1.9 m cutter bar (steep meadows)', rule='farmyard of farms above 900 m, or a steep meadow in haying season', variants=V_BODY, budget=3000),
    'transporter': P_(transporter, 'machine', cull=600, note='mountain transporter 4.6 x 1.85 x 2.25 m, flat bed', rule='farms above 900 m (instead of the tractor, 60 %)', variants=V_BODY, budget=3000),
    'slurry_tanker': P_(slurry_tanker, 'machine', cull=600, note='slurry tanker 6000 l, single axle, galvanised tank', rule='farmyard, valley farms (50 %)', budget=3000),
    'loader_wagon': P_(loader_wagon, 'machine', cull=700, note='forage loader wagon 7.6 x 2.4 x 3.3 m with a hay load crown', rule='farmyard, valley and hill farms (40 %)', budget=3000),
    'tedder_folded': P_(tedder_folded, 'machine', cull=500, note='4-rotor tedder folded for transport', rule='farmyard (30 %)', variants=V_BODY, budget=3000),
    'trailer': P_(trailer, 'machine', cull=600, note='two-axle dropside trailer 6.2 x 2.25 m', rule='farmyard (40 %)', variants=V_BODY, budget=3000),
    'combine': P_(combine, 'machine', cull=900, note='combine harvester with 6 m header (no brand): red body, dark grey header and reel (fixed, no variant)', rule='VALLEY CROPLAND ONLY: landuse=farmland with crop=grain|maize nearby, below 700 m; 1 per 20 farms, July-August', budget=3000),
    'silo_steel': P_(silo('steel'), 'farm', cull=2500, note='steel tower silo Ø 5.0 x 15 m (+ 2.1 m roof), ladder cage on -s, fill pipe on +f; colour = variant (blue / green)', rule='man_made=silo or building=silo (OSM); else 1 in 8 valley dairy farms', variants={'silo': VARIANTS['silo']}, budget=3000),
    'silo_concrete': P_(silo('concrete'), 'farm', cull=2500, note='concrete stave silo Ø 4.5 x 13 m with hoops, coloured cone roof', rule='as silo_steel (older farms, 40 %)', budget=3000),
    'silage_tube': P_(silage_tube, 'farm', RUN, a=TILE(3.0, 2.0, 4.0), cull=600, ctx='run', note='silage tube bag 2.6 x 1.9 m, white, creased; run 15-60 m', rule='beside a farmyard on flat ground, 1 in 10 valley farms'),
    'silage_tube_end': P_(silage_tube_end, 'farm', RUN, cull=600, ctx='ground', note='gathered and tied end, a = 0 .. 1.3; place at the run end (+a), mirrored (a -> -a) at the start', rule='both ends of a silage_tube run'),
    # --- army
    'toblerone': P_(toblerone, 'army', RUN, a=TILE(1.6, 1.4, 2.0, 1.2), cull=700, ctx='run', note='Toblerone anti-tank block 1.2 x 1.2 x 0.95 m truncated pyramid, one per module (kept band 0..1.2)', rule='OSM barrier=tank_trap / historic=tank_trap lines (Toblerone trail); rule: none without data'),
    'bunker_chalet': P_(bunker_chalet, 'army', cull=1500, note='disguised bunker as a chalet 6 x 5 m: painted windows, steel door, vent', rule='military=bunker + building=chalet / historic=bunker in villages (OSM); 0 by rule'),
    # --- mountain
    'summit_cross': P_(summit_cross, 'mountain', cull=2500, note='summit cross 4.1 m on a stone base, book box facing +f', rule='summit_cross=yes / man_made=cross on natural=peak (OSM); face +f toward the main valley'),
    'snow_bridge': P_(snow_bridge, 'mountain', RUN, a=TILE(4.0, 3.0, 5.0, 0.2), cull=3000, ctx='slope', note='steel snow bridge in the slope frame (s up the slope surface, h along the slope normal): support pair (girder raked 15 deg uphill from the slope normal + strut) on two explicit feet U (0, 0, 0) and D (0, -2.2, 0); grate of nine HEA 120 beams 0.25-3.60 m; node end = closing support pair; TEXCOORD_1 = foot stretch weights (wU, wD)', rule='avalanche barriers: OSM man_made=snow_fence / barrier=avalanche_protection lines; rule: none without data (contract)', attach={'footU': {'pos': [0.0, 0.0, 0.0], 'note': 'uphill foot: anchor head plate, ground contact point'}, 'footD': {'pos': [0.0, -2.2, 0.0], 'note': 'downhill foot: footing, ground contact point (footing embedded 0.15 m below)'}, 'grate': {'bottom': 0.25, 'top': 3.60, 'rakeFromNormalDeg': 15.0, 'note': 'h along the slope normal'}, 'end': {'node': 'end', 'note': 'place one end node at a = run length with the frame of that last foot pair'}}, budget=1500),
    'hut_flag': P_(hut_flag, 'mountain', cull=1500, note='hut flag: 9 m larch pole, guy wires, Swiss flag 1.5 m on +s (wave in the vertex shader)', rule='tourism=alpine_hut: one beside the hut'),
    'flagpole_ch': P_(flagpole_ch, 'flag', cull=800, note='7 m white pole, Swiss flag 1.2 m on +s (official Commons SVG)', rule='hotels, Gemeindehaus, viewpoints (street kit flagpole is the 8 m variant); flag choice per pole: CH 0.5, BE 0.3, Grindelwald 0.2'),
    'flagpole_be': P_(flagpole_be, 'flag', cull=800, note='7 m pole with the Bern canton flag (official Commons SVG)', rule='as flagpole_ch (weight 0.3)'),
    'flagpole_gw': P_(flagpole_gw, 'flag', cull=800, note='7 m pole with the Grindelwald municipal flag (square, built from the official arms SVG)', rule='as flagpole_ch (weight 0.2), Grindelwald municipality only; elsewhere fold its weight into CH'),
    'flag_balcony_ch': P_(balcony_flag('flag_ch'), 'flag', cull=400, ctx='wall', note='Swiss flag on a 1.6 m pole in a wall / balcony bracket leaning out 45 deg (+f out of the wall), hoist along the pole', rule='chalet balconies: 1 in 12 chalets (1 in 3 on 1 August); flag choice CH 0.5, BE 0.3, Grindelwald 0.2'),
    'flag_balcony_be': P_(balcony_flag('flag_be'), 'flag', cull=400, ctx='wall', note='Bern flag on a balcony bracket', rule='as flag_balcony_ch (weight 0.3)'),
    'flag_balcony_gw': P_(balcony_flag('flag_gw'), 'flag', cull=400, ctx='wall', note='Grindelwald flag on a balcony bracket', rule='as flag_balcony_ch (weight 0.2), Grindelwald municipality only'),
    # --- village
    # --- gas pipeline markers and utility plates (ICONS_CONTRACT: gas pipeline markers, utility plates)
    'gas_marker_tent': P_(gas_marker_tent, 'pipeline', cull=700, note='Swiss high-pressure gas marker: galvanised pole 2.75 m, orange band, tent prism 0.95 m along s (= pipeline) with the id on both faces, ridge rods', rule='along gas pipelines (BFE layer / OSM): crossings and every 200-400 m (contract)',
                          attach={'id': {'cell': 'gas_tent', 'sample': 'smp_gas_tent', 'layout': 'atlas.json layout.gas_tent', 'note': 'both sloped faces; the app redraws the id per instance'}}),
    'gas_marker_flat': P_(gas_marker_flat, 'pipeline', cull=700, note='second Swiss type: white pole 2.6 m, orange band, grey box, flat orange-yellow id plate on a dark under-frame (both faces)', rule='along gas pipelines across open fields, in pairs / rows within sight of each other (contract)',
                          attach={'id': {'cell': 'gas_flat', 'sample': 'smp_gas_flat', 'layout': 'atlas.json layout.gas_flat'}}),
    'valve_plate_post': P_(valve_plate_post, 'utility', cull=200, note='Hinweisschild post: grey pole, orange sleeve, red band; hydrant + water valve + gas valve plates facing +f', rule='at hydrants without a wall nearby, and along village streets (contract)',
                           attach={'plates': {'cells': ['hyd_plate', 'valve_w', 'valve_g'], 'layout': 'atlas.json layout.tplate'}}),
    'hydrant_plate': P_(hydrant_plate, 'utility', cull=120, ctx='wall', note='wall-mounted hydrant plate 0.25 x 0.20, wall plane f = 0, centre 1.8 m', rule='one per hydrant on the nearest wall within 15 m (contract)',
                        attach={'plate': {'cell': 'hyd_plate', 'layout': 'atlas.json layout.tplate'}}),
    'valve_plate': P_(valve_plate, 'utility', cull=120, ctx='wall', note='wall-mounted valve plate 0.20 x 0.16 (water: valve_w; gas: valve_g), centre 1.2 m', rule='village streets: one per 80-150 m of street on a wall (contract)',
                      attach={'plate': {'cell': 'valve_w', 'alt': 'valve_g', 'layout': 'atlas.json layout.tplate'}}),
    'recycling_station': P_(recycling_station, 'village', cull=500, note='Sammelstelle with underground containers (photo 38): 9.5 x 3.6 m pad, five stainless inlets with colour stripes, info board', rule='amenity=recycling + recycling_type=container (OSM) in villages; rule: 1 per village > 500 inhabitants',
                              attach={'board': {'cell': 'rec_info'}}, budget=1500),
    'rec_inlet': P_(rec_inlet_single, 'village', cull=400, note='one underground-container inlet with its ground plate; stripe = r_green (swap the material slot for other fractions)', rule='single inlets beside a recycling_station or at school / shop'),
    'recycling_rural': P_(recycling_rural, 'village', cull=500, note='rural above-ground glass containers (green, brown, white), labels', rule='amenity=recycling outside villages / hamlets', budget=1500),
    'hike_bench': P_(hike_bench, 'village', cull=250, note='hiking bench with a brass donor plaque on the backrest (runtime text rect); sitter looks along +f', rule='amenity=bench along hiking paths, at viewpoints (face +f toward the view)',
                     attach={'plaque': {'cell': 'plaque', 'sample': 'smp_plaque', 'centre': [-0.294, 0.0, 0.74], 'w': 0.18, 'h': 0.06, 'note': 'two lines of text, brass on dark brown'}}),
    'cycle_sign_R': P_(cycle_sign(True), 'village', cull=400, note='red cycle-route direction plate 0.80 x 0.20 on a post, tip toward +s', rule='route=bicycle relations (OSM): at junctions, one per leaving direction',
                       attach={'face': {'cell': 'cycle_R', 'layout': 'atlas.json layout.cycle', 'centre': [0.06, 0.35, 2.2]}}),
    'cycle_sign_L': P_(cycle_sign(False), 'village', cull=400, note='as cycle_sign_R, tip toward -s', rule='as cycle_sign_R',
                       attach={'face': {'cell': 'cycle_L', 'layout': 'atlas.json layout.cycle', 'centre': [0.06, -0.35, 2.2]}}),
}

PARTS['snow_bridge']['foot'] = sb_foot_weights
PARTS['snow_bridge']['frame'] = 'slope'


# ===================================================================== build
def ground(h=0.0, ext=12.0):
    a = IA(); a.poly([(-ext, -ext, h), (ext, -ext, h), (ext, ext, h), (-ext, ext, h)], 'conc'); return a


def shifted(acc, da):
    o = IA(); o.v = [(x + da, y, z) for x, y, z in acc.v]; o.f = list(acc.f); o.uv = list(acc.uv); return o


def context_for(spec, acc):
    out = []
    if spec['ctx'] in ('ground', 'run', 'walls', 'slope'):
        out.append(ground())
    if spec['a'].get('mode') == 'tile':
        L = spec['a']['L']; out += [shifted(acc, L), shifted(acc, -L)]
    if spec['ctx'] == 'walls':
        a = IA(); a.poly([(-3, 0.37, -1), (5, 0.37, -1), (5, 0.37, 4), (-3, 0.37, 4)], 'conc'); out.append(a)
    if spec['ctx'] == 'wall':
        out.append(ground(0.0, 6.0))
        a = IA(); a.poly([(-0.001, -3, -1), (-0.001, 3, -1), (-0.001, 3, 4), (-0.001, -3, 4)], 'conc'); out.append(a)
    return out


def uv_assign(ob, acc):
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


def foot_uv(ob, fn):
    """second UV layer 'FOOT' (-> TEXCOORD_1): per-vertex (wU, wD) foot stretch weights"""
    me = ob.data; uv = me.uv_layers.new(name='FOOT')
    w = [fn(tuple(v.co)) for v in me.vertices]
    for li, lp in enumerate(me.loops):
        wu, wd = w[lp.vertex_index]
        uv.data[li].uv = (wu, 1.0 - wd)          # the glTF exporter flips v: TEXCOORD_1 = (wU, wD) exactly


def make_textures(outdir, N=256):
    os.makedirs(outdir, exist_ok=True)
    rng = np.random.default_rng(71)
    means = {}

    def save(name, g):
        img = np.clip(np.repeat(g[..., None], 3, -1), 0, 1)
        means[name] = round(K.tex_mean(img), 4)
        K._save(os.path.join(outdir, name + '.png'), img)
    save('plastic_detail', 0.80 + 0.025 * K._noise(N, 0.9, rng, ax=1.0, ay=6.0) + 0.012 * K._noise(N, 1.5, rng))
    save('hay_detail', 0.62 + 0.09 * K._noise(N, 0.9, rng, ax=8.0, ay=1.0) + 0.05 * K._noise(N, 1.4, rng))
    save('wood_detail', 0.60 + 0.07 * K._noise(N, 1.1, rng, ax=1.0, ay=14.0) + 0.03 * K._noise(N, 0.45, rng, ax=1.0, ay=22.0))
    save('galv_detail', 0.70 + 0.04 * K._noise(N, 1.4, rng) + 0.02 * K._noise(N, 0.3, rng))
    save('paint_detail', 0.86 + 0.012 * K._noise(N, 0.6, rng, ax=1.0, ay=12.0) + 0.01 * K._noise(N, 1.3, rng) - 0.06 * np.clip(K._noise(N, 1.0, rng) - 2.3, 0, 1))
    save('stone_detail', 0.62 + 0.05 * K._noise(N, 0.15, rng) + 0.05 * K._noise(N, 1.1, rng))
    save('conc_detail', 0.62 + 0.035 * K._noise(N, 1.3, rng) + 0.015 * K._noise(N, 0.5, rng) - 0.03 * np.clip(K._noise(N, 0.9, rng, ax=1.0, ay=10.0) - 0.6, 0, None))
    return means


def main():
    import bpy  # noqa: F401
    t0 = __import__('time').time()
    os.makedirs(OUT, exist_ok=True)
    means = make_textures(os.path.join(OUT, 'tex'))
    load_atlas()
    K.clear_scene(); mats = K.materials()
    tris = {p: [0, 0, 0] for p in PARTS}; nodes = {p: [] for p in PARTS}; bounds = {p: [None] * 3 for p in PARTS}
    for lod in LOD:
        K.clear_scene(); objs = []
        for pname, spec in PARTS.items():
            for nname, acc in spec['build'](lod).items():
                if not acc.f:
                    continue
                ob = K.to_object(f'{pname}.{nname}', acc, mats)
                uv_assign(ob, acc)
                K.finish(ob)
                if spec.get('foot'):
                    foot_uv(ob, spec['foot'])
                K.bake_ao(ob, context_for(spec, acc))
                K.edge_light(ob)
                tris[pname][lod] += K.tri_count(ob); objs.append(ob)
                if lod == 0:
                    nodes[pname].append(nname)
                V = np.array(acc.v)
                bb = bounds[pname][lod] or [[1e9] * 3, [-1e9] * 3]
                bounds[pname][lod] = [list(np.minimum(bb[0], V.min(0))), list(np.maximum(bb[1], V.max(0)))]
        K.export_glb(os.path.join(OUT, f'icons_lod{lod}.glb'), objs)
        print('LOD', lod, 'done', len(objs), flush=True)
    pop = {p: round(max(max(abs(bounds[p][l][k][i] - bounds[p][0][k][i]) for k in range(2) for i in range(3)) for l in (1, 2)), 3) for p in PARTS}
    kit = {
        'kit': 'swiss-icons', 'version': 1, 'contract': 'SCRATCH/swiss/kit/ICONS_CONTRACT.md', 'style': 'SCRATCH/swiss/kit/STYLE.md', 'units': 'm',
        'generator': 'playground/switzerland/tools/blender/build_icons_kit.py',
        'frames': {'point': 'Blender (f, s, h) = glTF (X, Z, Y) with s = -Z; +f = the side the part faces', 'run': 'a along the run = glTF +X, s = -glTF Z (+ left), h = glTF Y',
                   'slope': 'snow_bridge: a = glTF +X along the contour, s = -glTF Z up the slope ALONG the surface, h = glTF Y along the slope NORMAL; ground = plane h = 0; rigid (no draping): see ICONS_CONTRACT snow bridge placement'},
        'uv': 'TEXCOORD_0 in metres (box projection) except material "face": UVs into tex/icons_atlas.png (load with flipY = false)',
        'aoAttr': 'COLOR_0 (per face corner, linear grey, 1 = open)', 'ao': {'dist': K.AO_DIST, 'strength': K.AO_STRENGTH, 'floor': K.AO_FLOOR},
        'edgeLight': {'base': K.EDGE_BASE, 'parts': list(PARTS), 'note': 'COLOR_0 = AO x base on faces, AO x 1 on bevel faces; divide by base to match a non-hero neighbour'},
        'files': {'combined': 'icons_lod{n}.glb', 'nodeName': '{part}.{node}', 'atlas': 'tex/icons_atlas.png'},
        'palette': {k: '#%06x' % v for k, v in PALETTE.items()},
        'materials': {n: {'slot': d[0], 'metallic': d[1], 'roughness': d[2], 'detail': f'tex/{d[3]}_detail.png' if d[3] else None,
                          'texMean': means.get(f'{d[3]}_detail') if d[3] else None, 'tile': d[4]} for n, d in MATDEF.items()},
        'variants': {k: [{'slot': s, 'weight': w} for s, w in v] for k, v in VARIANTS.items()},
        'lodDist': K.LOD_DIST,
        'atlas': {'size': ATLAS_N, 'cells': {k: list(v) for k, v in CELLS.items()}, 'cellMetres': {k: list(v) for k, v in FACE.items()}, 'samples': ASAMPLES, 'layout': ALAYOUT},
        'parts': {},
    }
    kit['materials']['face'].update({'map': 'tex/icons_atlas.png', 'colorSpace': 'sRGB', 'note': 'printed / painted decals: albedo from the atlas'})
    for pname, spec in PARTS.items():
        b = bounds[pname][0]
        e = {'family': spec['fam'], 'frame': spec['frame'], 'nodes': nodes[pname], 'tris': tris[pname], 'budget': spec['budget'],
             'bounds': [[round(float(x), 3) for x in b[0]], [round(float(x), 3) for x in b[1]]], 'lodBoundsDev': pop[pname], 'cull': spec['cull'],
             'note': spec['note'], 'rule': spec['rule']}
        if spec['frame'] in (RUN, 'slope') or spec['a'].get('mode') != 'single':
            e['a'] = spec['a']
        if spec['attach']:
            e['attach'] = spec['attach']
        if spec['variants']:
            e['variants'] = {k: [{'slot': s, 'weight': w} for s, w in v] for k, v in spec['variants'].items()}
        kit['parts'][pname] = e
    with open(os.path.join(OUT, 'kit.json'), 'w', encoding='utf-8') as f:
        json.dump(kit, f, indent=1, ensure_ascii=False)
    pp = os.path.join(OUT, '..', 'palette.json')
    pal = json.load(open(pp)) if os.path.exists(pp) else {'note': 'shared kit palette (STYLE.md)', 'slots': {}}
    for k, v in NEW_SLOTS.items():
        pal['slots'][k] = '#%06x' % v
    with open(pp, 'w') as f:
        json.dump(pal, f, indent=1)
    print('TRIS', json.dumps(tris), flush=True)
    print('OVER', json.dumps({p: tris[p][0] for p in PARTS if tris[p][0] > PARTS[p]['budget']}), flush=True)
    print('POP', json.dumps({k: v for k, v in pop.items() if v > 0.03}), flush=True)
    print('SECONDS', round(__import__('time').time() - t0, 1), flush=True)


if __name__ == '__main__':
    main()
