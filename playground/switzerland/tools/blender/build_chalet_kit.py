"""Chalet / alpine building detail kit (CHALET_CONTRACT v1, STYLE.md): balconies, eaves, windows, shutters, doors, roof
details. Every part at LOD0/1/2 in headless Blender, AO baked into COLOR_0 (STYLE.md constants in kitlib), UVs in metres
with the wood grain along each member, detail textures (grey, tinted by palette slots in the app) and kit.json.

Run (one Blender process at a time, ~20 s):
  blender.exe --background --factory-startup --python build_chalet_kit.py -- [out_dir]
out_dir default: playground/switzerland/data/kit/chalet.

Part frame (wall parts): a along the wall, to the RIGHT seen from outside; d out of the wall (d = 0 on the wall face);
h up. Blender stores (a, -d, h) (kitlib's s = -d), so glTF gets X = a, Y = h, Z = d: every part faces glTF +Z.
"""
import json
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kitlib as K  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(argv[0]) if argv else os.path.normpath(os.path.join(HERE, '..', '..', 'data', 'kit', 'chalet'))

# ===================================================================== palette + materials (STYLE.md)
# sRGB hex. buildings2.js slots (WOOD / PLAS / SHUT / frame / trim and the shader constants), roads.js 44-46, new slots.
PALETTE = {
    'wood.dark': 0x56402e, 'wood.mid': 0x684c34, 'wood.honey': 0x8e6c4a, 'wood.larch': 0x9c7c58, 'wood.grey': 0x7a726a,
    'wood.red': 0x62402e, 'wood.stain': 0x4a3628,
    'plaster.white': 0xe2ded4, 'plaster.cream': 0xe0d6be, 'plaster.ochre': 0xd8bc8a, 'plaster.pink': 0xdcc4b8,
    'plaster.grey': 0xcac8c0, 'plaster.sand': 0xd4c8ae, 'plaster.stone': 0xaca698,
    'shutter.red': 0xa0281c, 'shutter.green': 0x335f38, 'shutter.brown': 0x5c3820, 'shutter.ochre': 0xc8902e,
    'shutter.grey': 0x6b726e, 'shutter.blue': 0x3a5675, 'shutter.white': 0xeeeeea,
    'frame.white': 0xeae6da, 'frame.dark': 0x3a3a3a, 'trim.white': 0xece8dc,
    'stone.plinth': 0x999487, 'glass': 0x1c2024, 'iron': 0x1f1f21, 'garage': 0xbdbab3, 'door': 0x4d2e1a,
    'roof.eternit': 0x606062, 'slate.edge': 0x3c3d40, 'snowguard': 0x595a5c,
    'roads.44': 0xa29e95, 'roads.45': 0x4a4e50, 'roads.46': 0x9aa0a3,
    'flora.bloom': 0xc71419, 'flora.leaf': 0x294d1a,
}
# glTF material -> (palette slot in the app, default slot for previews, metallic, roughness, detail texture, tile m)
MATDEF = {
    'wood':    ('variant.wood',    'wood.dark',     0.0, 0.85, 'wood', 1.0),
    'plaster': ('variant.plaster', 'plaster.white', 0.0, 0.92, 'plaster', 2.0),
    'trim':    ('variant.trim',    'trim.white',    0.0, 0.85, 'plaster', 2.0),
    'stone':   ('stone.plinth',    'stone.plinth',  0.0, 0.9, 'stone', 2.0),
    'paint':   ('garage',          'garage',        0.0, 0.6, 'paint', 1.0),
    'shutter': ('variant.shutter', 'shutter.green', 0.0, 0.7, 'paint', 1.0),
    'frame':   ('variant.frame',   'frame.white',   0.0, 0.6, 'paint', 1.0),
    'glass':   ('glass',           'glass',         0.0, 0.05, None, 1.0),
    'slate':   ('slate.edge',      'slate.edge',    0.0, 0.8, 'slate', 1.0),
    'roof':    ('building.roof',   'roof.eternit',  0.0, 0.85, 'slate', 1.0),
    'galv':    ('roads.46',        'roads.46',      0.6, 0.45, 'galv', 1.0),
    'iron':    ('iron',            'iron',          0.4, 0.55, 'paint', 1.0),
    'conc':    ('roads.44',        'roads.44',      0.0, 0.92, 'plaster', 2.0),
    'flora':   ('flora.bloom|flora.leaf', 'flora.bloom', 0.0, 0.8, 'flora', 1.0),
}


def lin(hexc):
    return tuple(((hexc >> s & 255) / 255.0) ** 2.2 for s in (16, 8, 0))


K.set_materials({n: ((*lin(PALETTE[d[1]]), 1.0), d[2], d[3]) for n, d in MATDEF.items()})
GR = {'a': 0, 'd': 1, 'h': 2}   # grain axis -> Blender axis index (d = -y)


class CAcc(K.Acc):
    """kitlib accumulator + per-face grain axis (UVs: v runs along the grain) or a flora card row"""
    def __init__(self):
        super().__init__(); self.g = []; self.grain = 2

    def face(self, idx, mat, smooth=False):
        super().face(idx, mat, smooth); self.g.append(self.grain)

    def extend(self, other):
        super().extend(other); self.g += list(getattr(other, 'g', [2] * len(other.f)))

    def G(self, g):
        self.grain = GR[g] if isinstance(g, str) else g
        return self


# ===================================================================== geometry helpers, part frame (a, d, h)
def P(a, d, h):
    return (a, -d, h)


def poly(acc, pts, mat, nrm):
    """polygon from (a, d, h) points, wound so its normal points along nrm (a, d, h)"""
    bl = [P(*p) for p in pts]
    nx = ny = nz = 0.0
    for i in range(len(bl)):
        x0, y0, z0 = bl[i]; x1, y1, z1 = bl[(i + 1) % len(bl)]
        nx += (y0 - y1) * (z0 + z1); ny += (z0 - z1) * (x0 + x1); nz += (x0 - x1) * (y0 + y1)
    if nx * nrm[0] - ny * nrm[1] + nz * nrm[2] < 0:
        bl = bl[::-1]
    acc.poly(bl, mat)


def bx(acc, a0, a1, d0, d1, h0, h1, mat, skip=''):
    """axis box with optional skipped faces ('-a +a -d +d -h +h')"""
    sk = set(skip.split())
    F = {'-a': ([(a0, d0, h0), (a0, d1, h0), (a0, d1, h1), (a0, d0, h1)], (-1, 0, 0)),
         '+a': ([(a1, d0, h0), (a1, d1, h0), (a1, d1, h1), (a1, d0, h1)], (1, 0, 0)),
         '-d': ([(a0, d0, h0), (a1, d0, h0), (a1, d0, h1), (a0, d0, h1)], (0, -1, 0)),
         '+d': ([(a0, d1, h0), (a1, d1, h0), (a1, d1, h1), (a0, d1, h1)], (0, 1, 0)),
         '-h': ([(a0, d0, h0), (a1, d0, h0), (a1, d1, h0), (a0, d1, h0)], (0, 0, -1)),
         '+h': ([(a0, d0, h1), (a1, d0, h1), (a1, d1, h1), (a0, d1, h1)], (0, 0, 1))}
    for k, (pts, n) in F.items():
        if k not in sk:
            poly(acc, pts, mat, n)


def _area(o):
    return 0.5 * sum(o[i][0] * o[(i + 1) % len(o)][1] - o[(i + 1) % len(o)][0] * o[i][1] for i in range(len(o)))


def prism_ah(acc, o, d0, d1, mat, front=True, back=False, sides=None):
    """outline o [(a, h)] extruded over d0..d1; sides: None = all, or the kept segment indices"""
    sg = 1 if _area(o) > 0 else -1
    for i in range(len(o)):
        if sides is not None and i not in sides:
            continue
        p, q = o[i], o[(i + 1) % len(o)]
        n = (sg * (q[1] - p[1]), 0, -sg * (q[0] - p[0]))
        poly(acc, [(p[0], d0, p[1]), (q[0], d0, q[1]), (q[0], d1, q[1]), (p[0], d1, p[1])], mat, n)
    if front:
        poly(acc, [(a, d1, h) for a, h in o], mat, (0, 1, 0))
    if back:
        poly(acc, [(a, d0, h) for a, h in o], mat, (0, -1, 0))


def prism_dh(acc, o, a0, a1, mat, caps=(True, True), sides=None):
    """outline o [(d, h)] extruded along a over a0..a1"""
    sg = 1 if _area(o) > 0 else -1
    for i in range(len(o)):
        if sides is not None and i not in sides:
            continue
        p, q = o[i], o[(i + 1) % len(o)]
        n = (0, sg * (q[1] - p[1]), -sg * (q[0] - p[0]))
        poly(acc, [(a0, p[0], p[1]), (a1, p[0], p[1]), (a1, q[0], q[1]), (a0, q[0], q[1])], mat, n)
    if caps[0]:
        poly(acc, [(a0, d, h) for d, h in o], mat, (-1, 0, 0))
    if caps[1]:
        poly(acc, [(a1, d, h) for d, h in o], mat, (1, 0, 0))


def prism_ad(acc, o, h0, h1, mat, top=True, bottom=False):
    """plan outline o [(a, d)] extruded up over h0..h1"""
    sg = 1 if _area(o) > 0 else -1
    for i in range(len(o)):
        p, q = o[i], o[(i + 1) % len(o)]
        n = (sg * (q[1] - p[1]), -sg * (q[0] - p[0]), 0)
        poly(acc, [(p[0], p[1], h0), (q[0], q[1], h0), (q[0], q[1], h1), (p[0], p[1], h1)], mat, n)
    if top:
        poly(acc, [(a, d, h1) for a, d in o], mat, (0, 0, 1))
    if bottom:
        poly(acc, [(a, d, h0) for a, d in o], mat, (0, 0, -1))


def ring_ah(acc, ox0, ox1, oh0, oh1, ix0, ix1, ih0, ih1, d, mat, bottom=True):
    """flat picture-frame ring at depth d facing +d (outer / inner rectangles), as 4 mitred quads"""
    O = [(ox0, oh0), (ox1, oh0), (ox1, oh1), (ox0, oh1)]; I = [(ix0, ih0), (ix1, ih0), (ix1, ih1), (ix0, ih1)]
    for k in range(4):
        if k == 0 and not bottom:
            continue
        j = (k + 1) % 4
        poly(acc, [(O[k][0], d, O[k][1]), (O[j][0], d, O[j][1]), (I[j][0], d, I[j][1]), (I[k][0], d, I[k][1])], mat, (0, 1, 0))


def xform(acc, fn, mirror=False):
    """new accumulator with every vertex mapped by fn(a, d, h) -> (a, d, h); mirror reverses the windings"""
    o = CAcc(); o.g = list(acc.g)
    o.v = [P(*fn(x, -y, z)) for x, y, z in acc.v]
    o.f = [(tuple(reversed(i)) if mirror else i, m, s) for i, m, s in acc.f]
    return o


def ellipse(cx, ch, rx, rh, t0, t1, n):
    """points (cx - rx sin t, ch + rh cos t), t from t0 to t1 (degrees)"""
    return [(cx - rx * math.sin(math.radians(t0 + (t1 - t0) * k / n)), ch + rh * math.cos(math.radians(t0 + (t1 - t0) * k / n)))
            for k in range(n + 1)]


SEG = {0: 6, 1: 3, 2: 1}   # curve segments per LOD

# ===================================================================== 1. balconies (h = 0 at the floor top, d = 0 on the wall)
LB = 0.9          # balcony module (6 sawn boards of 0.15 m)
BW = 0.15
D_BALC = 1.5


def board_outline(hb=0.06, ht=0.92, hc=0.60):
    """one sawn board of the Bernese balustrade: pointed foot, half 'onion' cut-outs on both edges (two neighbours form
    one onion-shaped hole), straight top under the handrail. CCW in (a, h), centred on a = 0."""
    w = BW / 2
    right = [(w, hc - 0.10), (w - 0.032, hc - 0.07), (w - 0.046, hc - 0.015), (w - 0.03, hc + 0.05), (w, hc + 0.12)]
    left = [(-a, h) for a, h in reversed(right)]
    return [(0.0, hb - 0.06), (w, hb)] + right + [(w, ht), (-w, ht)] + left + [(-w, hb)]


def balc_rail_wood(lod, flowers=False):
    seg = CAcc(); cap = CAcc()
    if lod == 0:
        o = board_outline()
        # keep the foot (0, 1), the cut-out edges (2..5 right, 9..12 left) and the right edge below the cut (1)
        keep = {0, 2, 3, 4, 5, 9, 10, 11, 12, 14}
        for i in range(6):
            ac = (i + 0.5) * BW
            seg.G('h'); prism_ah(seg, [(a + ac, h) for a, h in o], -0.024, 0.0, 'wood', sides=keep)
    elif lod == 1:
        seg.G('h'); bx(seg, 0, LB, -0.024, 0.0, 0.03, 0.92, 'wood', skip='-a +a -d +h')
    else:
        seg.G('h'); poly(seg, [(0, 0, 0.0), (LB, 0, 0.0), (LB, 0, 1.0), (0, 0, 1.0)], 'wood', (0, 1, 0))
    if lod < 2:
        hp = [(-0.10, 0.92), (0.03, 0.92), (0.03, 0.975), (0.012, 1.0), (-0.085, 1.0), (-0.10, 0.985)] if lod == 0 else \
             [(-0.10, 0.92), (0.03, 0.92), (0.03, 1.0), (-0.10, 1.0)]
        seg.G('a'); prism_dh(seg, hp, 0.0, LB, 'wood', caps=(False, False))
        seg.G('a'); prism_dh(cap, hp, 0.0, 0.0, 'wood', caps=(True, False), sides=set())
        cap.G('a')
        if lod == 0:
            seg.G('a'); bx(seg, 0, LB, -0.08, -0.024, 0.05, 0.13, 'wood', skip='-a +a +d')
    if flowers:   # flower box hung on the outside under the handrail, geranium cards (flora: alpha-tested mask)
        if lod < 2:
            seg.G('a'); bx(seg, 0, LB, 0.03, 0.21, 0.70, 0.89, 'wood', skip='-a +a -d' + (' -h' if lod else ''))
            seg.G('a'); poly(seg, [(0, 0.04, 0.87), (LB, 0.04, 0.87), (LB, 0.20, 0.87), (0, 0.20, 0.87)], 'slate', (0, 0, 1))
        cards = [((0.22, 0.86), (0.25, 0.64), 0)]                 # hanging trails, row 0 (top solid, ragged bottom)
        if lod == 0:
            cards += [((0.06, 0.86), (0.17, 1.06), 1), ((0.16, 0.86), (0.27, 1.03), 1)]   # upright bush, row 1
        elif lod == 1:
            cards += [((0.12, 0.86), (0.22, 1.05), 1)]
        else:
            cards = [((0.21, 0.68), (0.21, 1.04), 2)]
        for (d0, h0), (d1, h1), row in cards:
            seg.G(10 + row)
            nd, nh = (h1 - h0), -(d1 - d0)
            if nd < 0:
                nd, nh = -nd, -nh
            poly(seg, [(0, d0, h0), (LB, d0, h0), (LB, d1, h1), (0, d1, h1)], 'flora', (0, nd, nh))
    out = {'seg': seg}
    if cap.f:
        out['cap'] = cap
    return out


def balc_rail_flower(lod):
    return balc_rail_wood(lod, True)


def balc_slab_wood(lod):
    D = D_BALC
    seg = CAcc(); cap = CAcc()
    seg.G('a'); poly(seg, [(0, 0, 0), (LB, 0, 0), (LB, D - 0.035, 0), (0, D - 0.035, 0)], 'wood', (0, 0, 1))
    if lod < 2:
        seg.G('a'); poly(seg, [(0, 0, -0.045), (LB, 0, -0.045), (LB, D - 0.035, -0.045), (0, D - 0.035, -0.045)], 'wood', (0, 0, -1))
    fp = [(D - 0.035, -0.26), (D, -0.26), (D, 0.012), (D - 0.012, 0.03), (D - 0.035, 0.03)] if lod == 0 else \
         [(D - 0.035, -0.26), (D, -0.26), (D, 0.03), (D - 0.035, 0.03)]
    if lod < 2:
        seg.G('a'); prism_dh(seg, fp, 0.0, LB, 'wood', caps=(False, False))
        cap.G('a'); prism_dh(cap, fp, 0.0, 0.0, 'wood', caps=(True, False), sides=set())
        cap.G('d'); poly(cap, [(0, 0, -0.045), (0, D - 0.035, -0.045), (0, D - 0.035, 0), (0, 0, 0)], 'wood', (-1, 0, 0))
    else:
        seg.G('a'); poly(seg, [(0, D, -0.26), (LB, D, -0.26), (LB, D, 0.03), (0, D, 0.03)], 'wood', (0, 1, 0))
    if lod == 0:   # floor joist at the module start (kept band a < 0.12)
        seg.G('d'); bx(seg, 0.0, 0.12, 0.0, D - 0.035, -0.22, -0.045, 'wood', skip='-d +d +h')
    out = {'seg': seg}
    if cap.f:
        out['cap'] = cap
    return out


def balc_post(lod):
    b = CAcc().G('h')
    r, c = 0.06, (0.015 if lod == 0 else 0.0)
    if c:
        o = [(-r + c, -r), (r - c, -r), (r, -r + c), (r, r - c), (r - c, r), (-r + c, r), (-r, r - c), (-r, -r + c)]
    else:
        o = [(-r, -r), (r, -r), (r, r), (-r, r)]
    if lod < 2:
        prism_ad(b, [(a, d - r) for a, d in o], -0.26, 1.0, 'wood', top=False)
        b.G('a'); bx(b, -r - 0.02, r + 0.02, -2 * r - 0.02, 0.02, 1.0, 1.035, 'wood', skip='')
    else:
        prism_ad(b, [(a, d - r) for a, d in o], -0.26, 1.03, 'wood', top=True)
    return {'body': b}


def bracket_outline(kind, R, lod):
    n = SEG[lod]
    if kind == 'balc':     # console under the balcony floor: round nose, concave sickle underside
        pts = [(0.0, -0.22), (R - 0.05, -0.22)]
        if lod == 0:
            pts += [(R, -0.25), (R, -0.31)]
        pts += ellipse(R - 0.05, -1.0, R - 0.15, 0.66, 0, 90, n) + [(0.10, -1.06), (0.0, -1.06)]
        return pts
    if kind == 'strut':    # 'Buege': curved knee brace under a purlin, band between two quarter ellipses
        up = ellipse(R, -1.24, R, 1.0, 90, 0, n)
        lo = ellipse(R, -1.24, R - 0.16, 0.84, 0, 90, n)
        return up + lo
    # 'corbel': solid console with a stepped (saw-cut) underside, round nose
    pts = [(0.0, -0.24), (R, -0.24)]
    if lod == 0:
        pts += [(R + 0.02, -0.28), (R, -0.34), (R - 0.06, -0.38)]
    else:
        pts += [(R, -0.36)]
    st = [(0.72, -0.40), (0.72, -0.56), (0.46, -0.56), (0.46, -0.74), (0.22, -0.74), (0.22, -0.94)] if lod < 2 else [(0.22, -0.94)]
    return pts + [(R * f, h) for f, h in st] + [(0.0, -0.94)]


def bracket(kind, R, t):
    def build(lod):
        b = CAcc().G(2)
        o = [(d, h) for d, h in bracket_outline(kind, R, lod)]
        # grain along the member: brackets are cut from boards; v along h reads fine on both faces
        n = len(o)
        sides = set(range(n)) if kind == 'strut' else set(range(n)) - {n - 1}   # wall contact face hidden
        prism_dh(b, o, -t / 2, t / 2, 'wood', caps=(True, True), sides=sides if lod < 2 else set())
        return {'body': b}
    return build


# modern hotel balcony: concrete slab + steel posts, glass panes, handrail
LS = 1.5


def balc_slab_conc(lod):
    D = D_BALC; seg = CAcc().G('a'); cap = CAcc().G('a')
    prof = [(0.0, -0.20), (D - 0.03, -0.20), (D, -0.17), (D, 0.0), (0.0, 0.0)] if lod == 0 else [(0.0, -0.20), (D, -0.20), (D, 0.0), (0.0, 0.0)]
    sides = set(range(len(prof))) - {len(prof) - 1}
    prism_dh(seg, prof, 0.0, LS, 'conc', caps=(False, False), sides=sides if lod < 2 else {len(prof) - 3, len(prof) - 2})
    prism_dh(cap, prof, 0.0, 0.0, 'conc', caps=(True, False), sides=set())
    return {'seg': seg, 'cap': cap}


def balc_rail_glass(lod):
    seg = CAcc().G('h'); cap = CAcc().G('h')
    if lod < 2:
        bx(seg, 0.0, 0.05, -0.08, -0.03, 0.0, 0.95, 'iron', skip='-h +h')
        bx(cap, 0.0, 0.05, -0.08, -0.03, 0.0, 0.95, 'iron', skip='-h +h')
        bx(seg, 0.0, LS, -0.09, -0.02, 0.95, 1.0, 'iron', skip='-a +a')
        if lod == 0:
            bx(seg, 0.05, LS, -0.075, -0.035, 0.04, 0.09, 'iron', skip='-a +a -h')
            for a in (0.12, LS - 0.12):
                bx(seg, a - 0.03, a + 0.03, -0.065, -0.045, 0.10, 0.16, 'galv', skip='-a +a -h -d')
        poly(seg, [(0.06, -0.055, 0.10), (LS - 0.01, -0.055, 0.10), (LS - 0.01, -0.055, 0.93), (0.06, -0.055, 0.93)], 'glass', (0, 1, 0))
    else:
        poly(seg, [(0, -0.05, 0.0), (LS, -0.05, 0.0), (LS, -0.05, 1.0), (0, -0.05, 1.0)], 'glass', (0, 1, 0))
    out = {'seg': seg}
    if cap.f:
        out['cap'] = cap
    return out


# ===================================================================== 2. eaves (h = 0 at the roof underside on the wall line)
OV_E, OV_G = 1.2, 1.4


def rafter(lod):
    b = CAcc().G('d'); OV = OV_E; t = 0.05
    if lod == 2:
        poly(b, [(-t, 0, -0.16), (t, 0, -0.16), (t, OV, -0.16), (-t, OV, -0.16)], 'wood', (0, 0, -1)); return {'body': b}
    if lod == 0:   # plumb end, lower corner cut in a concave quarter round (Sparrenkopf)
        o = [(-0.05, 0.0), (OV, 0.0), (OV, -0.05)] + ellipse(OV, -0.16, 0.11, 0.11, 0, 90, 3)[1:] + [(-0.05, -0.16)]
    else:
        o = [(-0.05, 0.0), (OV, 0.0), (OV, -0.16), (-0.05, -0.16)]
    n = len(o)
    prism_dh(b, o, -t, t, 'wood', caps=(True, True), sides=set(range(1, n - 1)))
    if lod == 0:   # hero method: 12 mm chamfer on every arris (the curve segments stay smooth)
        K.bevel_acc(b, 0.012, angle=50)
    return {'body': b}


def purlin(lod):
    b = CAcc().G('d'); OV = OV_G; t = 0.09
    if lod == 2:
        poly(b, [(-t, 0, -0.24), (t, 0, -0.24), (t, OV, -0.24), (-t, OV, -0.24)], 'wood', (0, 0, -1))
        poly(b, [(-t, OV, -0.24), (t, OV, -0.24), (t, OV, 0), (-t, OV, 0)], 'wood', (0, 1, 0)); return {'body': b}
    if lod == 0:   # carved purlin head: step, ogee and round under the end
        o = [(-0.05, 0.0), (OV, 0.0), (OV, -0.06), (OV - 0.035, -0.075), (OV - 0.035, -0.11)] + \
            ellipse(OV - 0.155, -0.11, -0.12, 0.13, 90, 180, 4)[1:] + [(-0.05, -0.24)]
    else:
        o = [(-0.05, 0.0), (OV, 0.0), (OV, -0.12), (OV - 0.12, -0.24), (-0.05, -0.24)]
    n = len(o)
    prism_dh(b, o, -t, t, 'wood', caps=(True, True), sides=set(range(1, n - 1)))
    if lod == 0:   # hero method: 12 mm chamfer on every arris (the curve segments stay smooth)
        K.bevel_acc(b, 0.012, angle=50)
    return {'body': b}


LG = 1.0   # gable board / eave board / gutter / snow guard module


def _wave(a0, a1, h, dep, n):
    """lower board edge from a1 back to a0 with shallow scallops (2 per metre), as (a, h) points"""
    return [(a1 + (a0 - a1) * k / n, h - dep * math.sin(math.pi * ((a1 + (a0 - a1) * k / n) / 0.5 % 1.0)) ** 2) for k in range(n + 1)]


EDGE_T = 0.06     # roof edge (slate / Eternit) thickness
FASC = 0.24       # fascia depth below the roof underside: the roof edge reads 0.30 m in all (hero, 2026-12-17)


def gable_board(lod):
    """Ortbrett: double verge board under the roof edge along the rake (a up the rake, h perpendicular to it): a
    lower board with a shallow scalloped edge and an upper cover board 22 mm proud, both with chamfered arrises, and
    the dark roof edge with a rounded nose on top. Lower board face at d = 0 (the verge line)."""
    seg = CAcc().G('a'); cap = CAcc().G('a')
    if lod == 0:
        o = [(0.0, 0.0), (LG, 0.0)] + _wave(0.0, LG, -FASC, 0.02, 8)
        prism_ah(seg, o, -0.035, 0.0, 'wood', sides=set(range(2, len(o) - 1)))
        up = CAcc().G('a')                                    # cover board: face, chamfered lower arris, underside
        poly(up, [(0, 0.022, -0.092), (LG, 0.022, -0.092), (LG, 0.022, 0.0), (0, 0.022, 0.0)], 'wood', (0, 1, 0))
        poly(up, [(0, 0.012, -0.102), (LG, 0.012, -0.102), (LG, 0.022, -0.092), (0, 0.022, -0.092)], 'wood', (0, 1, -1))
        poly(up, [(0, 0.0, -0.102), (LG, 0.0, -0.102), (LG, 0.012, -0.102), (0, 0.012, -0.102)], 'wood', (0, 0, -1))
        seg.extend(up)
        ed = [(-0.06, 0.0), (0.058, 0.0), (0.07, 0.012), (0.07, EDGE_T - 0.012), (0.058, EDGE_T), (-0.06, EDGE_T)]
        prism_dh(seg, ed, 0.0, LG, 'slate', caps=(False, False), sides={0, 1, 2, 3, 4})
        prism_dh(cap, ed, 0.0, 0.0, 'slate', caps=(True, False), sides=set())
        poly(cap, [(0, -0.035, -FASC), (0, 0.0, -FASC), (0, 0.0, 0.0), (0, -0.035, 0.0)], 'wood', (-1, 0, 0))
        poly(cap, [(0, 0.0, -0.102), (0, 0.022, -0.092), (0, 0.022, 0.0), (0, 0.0, 0.0)], 'wood', (-1, 0, 0))
    elif lod == 1:
        poly(seg, [(0, 0, -FASC - 0.01), (LG, 0, -FASC - 0.01), (LG, 0, -0.10), (0, 0, -0.10)], 'wood', (0, 1, 0))
        poly(seg, [(0, 0.022, -0.10), (LG, 0.022, -0.10), (LG, 0.022, 0), (0, 0.022, 0)], 'wood', (0, 1, 0))
        bx(seg, 0.0, LG, -0.06, 0.07, 0.0, EDGE_T, 'slate', skip='-a +a -d -h')
        bx(cap, 0.0, 0.0, -0.06, 0.07, 0.0, EDGE_T, 'slate', skip='+a -d +d -h +h')
        poly(cap, [(0, -0.035, -FASC), (0, 0.022, -FASC), (0, 0.022, 0.0), (0, -0.035, 0.0)], 'wood', (-1, 0, 0))
    else:
        poly(seg, [(0, 0, -FASC - 0.01), (LG, 0, -FASC - 0.01), (LG, 0, 0), (0, 0, 0)], 'wood', (0, 1, 0))
        poly(seg, [(0, 0.07, 0), (LG, 0.07, 0), (LG, 0.07, EDGE_T), (0, 0.07, EDGE_T)], 'slate', (0, 1, 0))
    out = {'seg': seg}
    if cap.f:
        out['cap'] = cap
    return out


def eave_board(lod):
    """Traufbrett: stepped fascia under the eave edge (lower board, cover board 22 mm proud, chamfered arrises) and
    the dark roof edge with a rounded nose on top; d = 0 at the eave line, top h = 0 at the roof underside"""
    seg = CAcc().G('a')
    if lod == 0:
        prof = [(-0.035, -FASC), (-0.008, -FASC), (0.0, -FASC + 0.008), (0.0, -0.102), (0.012, -0.102), (0.022, -0.092), (0.022, 0.0), (-0.035, 0.0)]
        prism_dh(seg, prof, 0.0, LG, 'wood', caps=(False, False), sides={0, 1, 2, 3, 4, 5})
        ed = [(-0.06, 0.0), (0.058, 0.0), (0.07, 0.012), (0.07, EDGE_T - 0.012), (0.058, EDGE_T), (-0.06, EDGE_T)]
        prism_dh(seg, ed, 0.0, LG, 'slate', caps=(False, False), sides={0, 1, 2, 3, 4})
    elif lod == 1:
        prof = [(-0.035, -FASC), (0.0, -FASC), (0.0, -0.10), (0.022, -0.10), (0.022, 0.0), (-0.035, 0.0)]
        prism_dh(seg, prof, 0.0, LG, 'wood', caps=(False, False), sides={0, 1, 2, 3})
        bx(seg, 0.0, LG, -0.06, 0.07, 0.0, EDGE_T, 'slate', skip='-a +a -d -h')
    else:
        poly(seg, [(0, 0.0, -FASC), (LG, 0.0, -FASC), (LG, 0.0, 0.0), (0, 0.0, 0.0)], 'wood', (0, 1, 0))
        poly(seg, [(0, 0.07, 0), (LG, 0.07, 0), (LG, 0.07, EDGE_T), (0, 0.07, EDGE_T)], 'slate', (0, 1, 0))
    return {'seg': seg}


GW_L, GW_P, GW_T, GW_C = 0.44, 0.17, 0.12, 0.22   # Gwaett module height (2 courses), projection, log thickness, course


def log_corner(lod):
    """Gwaett (notched log corner of a Blockbau wall): the log ends of this wall run 0.17 m past the corner (toward
    -a) and those of the cross wall stand 0.17 m out of this wall's face (+d), half a course apart, as in a real
    cross-lapped corner. One module = 2 courses (0.44 m); stack it up the corner. a = 0 at the corner, d = 0 on this
    wall's face. Mirror it for the other end of the wall. End grain shows on the log ends."""
    b = CAcc().G('a')
    if lod == 2:
        poly(b, [(-GW_P, 0, 0), (0, 0, 0), (0, 0, GW_L), (-GW_P, 0, GW_L)], 'wood', (0, 1, 0))
        poly(b, [(0, GW_P, 0), (GW_T, GW_P, 0), (GW_T, GW_P, GW_L), (0, GW_P, GW_L)], 'wood', (0, 1, 0))
        return {'body': b}
    if lod == 1:
        bx(b, -GW_P, 0.0, -GW_T, 0.0, 0.0, GW_L, 'wood', skip='+a -h +h')
        b.G('d'); bx(b, 0.0, GW_T, 0.0, GW_P, 0.0, GW_L, 'wood', skip='-d -h +h')
        return {'body': b}
    g = 0.012                                               # shadow joint between courses
    own = CAcc().G('a')
    for k in range(2):                                      # this wall's log ends (grain along a)
        bx(own, -GW_P, 0.0, -GW_T, 0.0, k * GW_C + g / 2, (k + 1) * GW_C - g / 2, 'wood', skip='+a')
    K.bevel_acc(own, 0.012, angle=50)
    cross = CAcc().G('d')
    for h0, h1 in ((0.0, GW_C / 2 - g / 2), (GW_C / 2 + g / 2, 1.5 * GW_C - g / 2), (1.5 * GW_C + g / 2, GW_L)):   # cross wall, half a course up
        bx(cross, 0.0, GW_T, 0.0, GW_P, h0, h1, 'wood', skip='-d' + (' -h' if h0 == 0.0 else '') + (' +h' if h1 == GW_L else ''))
    K.bevel_acc(cross, 0.012, angle=50)
    b.extend(own); b.extend(cross)
    return {'body': b}


def gutter(lod):
    """half-round gutter (galvanised) hung under the eave edge, hanger at the module start; d = 0 at the fascia face"""
    seg = CAcc().G('a'); r = 0.065
    n = 5 if lod == 0 else 3
    if lod < 2:
        pts = [(0.03 + r - r * math.cos(math.pi * k / n), -0.12 - r * math.sin(math.pi * k / n)) for k in range(n + 1)]
        for k in range(n):
            (d0, h0), (d1, h1) = pts[k], pts[k + 1]
            nd, nh = (d0 + d1) / 2 - (0.03 + r), (h0 + h1) / 2 + 0.12
            poly(seg, [(0, d0, h0), (LG, d0, h0), (LG, d1, h1), (0, d1, h1)], 'galv', (0, nd, nh))
        if lod == 0:   # front bead and hanger
            bx(seg, 0, LG, 0.03 + 2 * r - 0.005, 0.03 + 2 * r + 0.012, -0.125, -0.108, 'galv', skip='-a +a')
            bx(seg, 0.0, 0.025, 0.0, 0.03 + 2 * r + 0.01, -0.105, -0.1, 'galv', skip='-a +a -d')
    else:
        poly(seg, [(0, 0.1, -0.19), (LG, 0.1, -0.19), (LG, 0.1, -0.12), (0, 0.1, -0.12)], 'galv', (0, 1, 0))
    return {'seg': seg}


# ===================================================================== 3. windows (a = 0 centre, h = 0 at the opening bottom)
WW, WH = 1.0, 1.2
DL = 0.08     # lining (Fensterbekleidung) projects 8 cm: the glass reads recessed without cutting the LOD2 wall


def win_frame(lod):
    lin_ = CAcc().G('h'); sash = CAcc().G('h'); sill = CAcc().G('a')
    w2, H = WW / 2, WH
    if lod < 2:
        ow = 0.10
        ring_ah(lin_, -w2 - ow, w2 + ow, 0.0, H + ow, -w2, w2, 0.0, H, DL, 'wood', bottom=False)
        lin_.G('h'); bx(lin_, -w2 - ow, -w2, 0.0, DL, 0.0, H + ow, 'wood', skip='-h +h -d +d +a')
        bx(lin_, w2, w2 + ow, 0.0, DL, 0.0, H + ow, 'wood', skip='-h +h -d +d -a')
        lin_.G('a'); bx(lin_, -w2 - ow, w2 + ow, 0.0, DL, H, H + ow, 'wood', skip='-a +a -d +d -h')
        # inner reveal of the lining (down to the sash plane)
        poly(lin_, [(-w2, 0.02, 0), (-w2, DL, 0), (-w2, DL, H), (-w2, 0.02, H)], 'wood', (1, 0, 0))
        poly(lin_, [(w2, 0.02, 0), (w2, DL, 0), (w2, DL, H), (w2, 0.02, H)], 'wood', (-1, 0, 0))
        lin_.G('a'); poly(lin_, [(-w2, 0.02, H), (w2, 0.02, H), (w2, DL, H), (-w2, DL, H)], 'wood', (0, 0, -1))
        # casements: two sashes with a glazing bar at 0.6 H, glass 2 cm behind the sash face
        fw = 0.06
        for s0, s1 in ((-w2, 0.0), (0.0, w2)):
            if lod == 0:
                ring_ah(sash, s0, s1, 0.0, H, s0 + fw, s1 - fw, fw, H - fw, 0.035, 'frame')
                sash.G('h'); poly(sash, [(s0 + fw, 0.015, fw), (s0 + fw, 0.035, fw), (s0 + fw, 0.035, H - fw), (s0 + fw, 0.015, H - fw)], 'frame', (1, 0, 0))
                poly(sash, [(s1 - fw, 0.015, fw), (s1 - fw, 0.035, fw), (s1 - fw, 0.035, H - fw), (s1 - fw, 0.015, H - fw)], 'frame', (-1, 0, 0))
                sash.G('a'); poly(sash, [(s0 + fw, 0.015, fw), (s1 - fw, 0.015, fw), (s1 - fw, 0.035, fw), (s0 + fw, 0.035, fw)], 'frame', (0, 0, 1))
                poly(sash, [(s0 + fw, 0.015, H - fw), (s1 - fw, 0.015, H - fw), (s1 - fw, 0.035, H - fw), (s0 + fw, 0.035, H - fw)], 'frame', (0, 0, -1))
                bx(sash, s0 + fw, s1 - fw, 0.015, 0.03, 0.6 * H - 0.02, 0.6 * H + 0.02, 'frame', skip='-a +a -d')
            sash.G('h'); poly(sash, [(s0, 0.015, 0), (s1, 0.015, 0), (s1, 0.015, H), (s0, 0.015, H)], 'glass', (0, 1, 0))
        if lod == 1:   # sash frames and the bar as flat strips
            ring_ah(sash, -w2, w2, 0.0, H, -w2 + 0.06, w2 - 0.06, 0.06, H - 0.06, 0.03, 'frame')
            bx(sash, -0.03, 0.03, 0.02, 0.035, 0.06, H - 0.06, 'frame', skip='-a +a -d -h +h')
            bx(sash, -w2 + 0.06, w2 - 0.06, 0.02, 0.03, 0.6 * H - 0.02, 0.6 * H + 0.02, 'frame', skip='-a +a -d -h +h')
        else:
            bx(sash, -0.035, 0.035, 0.015, 0.045, 0.0, H, 'frame', skip='-d -h +h')   # meeting stile (mullion)
        # sill: sloped top, front drip, horns past the lining
        sp = [(0.0, -0.06), (0.14, -0.06), (0.14, -0.02), (0.0, 0.005)]
        sill.G('a'); prism_dh(sill, sp, -w2 - 0.14, w2 + 0.14, 'wood', caps=(lod == 0, lod == 0), sides={0, 1, 2})
    else:
        poly(sash, [(-w2, 0.02, 0), (w2, 0.02, 0), (w2, 0.02, H), (-w2, 0.02, H)], 'glass', (0, 1, 0))
        poly(lin_, [(-w2 - 0.1, DL, H), (w2 + 0.1, DL, H), (w2 + 0.1, DL, H + 0.1), (-w2 - 0.1, DL, H + 0.1)], 'wood', (0, 1, 0))
        poly(sill, [(-w2 - 0.14, 0.14, -0.06), (w2 + 0.14, 0.14, -0.06), (w2 + 0.14, 0.14, 0.0), (-w2 - 0.14, 0.14, 0.0)], 'wood', (0, 1, 0))
    return {'lining': lin_, 'sash': sash, 'sill': sill}


def win_surround(lod):
    """plaster window surround for masonry storeys: raised band with 'ears' at the head, stone sill"""
    b = CAcc().G('h'); sill = CAcc().G('a')
    w2, H, bw, t = WW / 2, WH, 0.15, 0.025
    if lod < 2:
        ring_ah(b, -w2 - bw, w2 + bw, -0.02, H + bw, -w2, w2, -0.02, H, t, 'trim', bottom=False)
        if lod == 0:   # ears: the head band runs 5 cm past the jambs, outer sides
            bx(b, -w2 - bw - 0.05, -w2 - bw, 0.0, t, H, H + bw, 'trim', skip='-d +a')
            bx(b, w2 + bw, w2 + bw + 0.05, 0.0, t, H, H + bw, 'trim', skip='-d -a')
            poly(b, [(-w2 - bw, 0, -0.02), (-w2 - bw, t, -0.02), (-w2 - bw, t, H), (-w2 - bw, 0, H)], 'trim', (-1, 0, 0))
            poly(b, [(w2 + bw, 0, -0.02), (w2 + bw, t, -0.02), (w2 + bw, t, H), (w2 + bw, 0, H)], 'trim', (1, 0, 0))
            poly(b, [(-w2 - bw - 0.05, 0, H + bw), (w2 + bw + 0.05, 0, H + bw), (w2 + bw + 0.05, t, H + bw), (-w2 - bw - 0.05, t, H + bw)], 'trim', (0, 0, 1))
            poly(b, [(-w2, 0, H), (w2, 0, H), (w2, t, H), (-w2, t, H)], 'trim', (0, 0, -1))
        sp = [(0.0, -0.09), (0.09, -0.09), (0.09, -0.03), (0.0, 0.0)]
        sill.G('a'); prism_dh(sill, sp, -w2 - 0.08, w2 + 0.08, 'stone', caps=(lod == 0, lod == 0), sides={0, 1, 2})
    else:
        poly(b, [(-w2 - bw, t, H), (w2 + bw, t, H), (w2 + bw, t, H + bw), (-w2 - bw, t, H + bw)], 'trim', (0, 1, 0))
        poly(sill, [(-w2 - 0.08, 0.09, -0.09), (w2 + 0.08, 0.09, -0.09), (w2 + 0.08, 0.09, 0), (-w2 - 0.08, 0.09, 0)], 'stone', (0, 1, 0))
    return {'surround': b, 'sill': sill}


# shutters: one leaf modelled closed (right half), then placed closed / half open / open; left leaf mirrored
DC = DL + 0.005      # closed leaf back face, just in front of the lining
DH = (DC + 0.05) / 2  # hinge axis depth: the opened leaf lies 2-5 cm off the wall
AH = WW / 2 + 0.06   # hinge axis a (on the lining)


def shutter_leaf(lod):
    """closed right leaf: a in [AH - lw, AH] (lw = w/2 + 0.06), d in [DC, DC + 0.03], louvred in two panels"""
    L = CAcc().G('h'); lw = AH; x0, x1 = AH - lw, AH; h0, h1 = -0.03, WH + 0.03; T = 0.03
    if lod == 2:
        poly(L, [(x0, DC + T, h0), (x1, DC + T, h0), (x1, DC + T, h1), (x0, DC + T, h1)], 'shutter', (0, 1, 0)); return L
    if lod == 1:
        bx(L, x0, x1, DC, DC + T, h0, h1, 'shutter', skip=''); return L
    st = 0.06; hm = (h0 + h1) / 2
    for a0, a1, sk in ((x0, x0 + st, '-d'), (x1 - st, x1, '-d')):
        L.G('h'); bx(L, a0, a1, DC, DC + T, h0, h1, 'shutter', skip=sk)
    rails = [(h0, h0 + 0.09), (hm - 0.04, hm + 0.04), (h1 - 0.07, h1)]
    for r0, r1 in rails:
        L.G('a'); bx(L, x0 + st, x1 - st, DC, DC + T, r0, r1, 'shutter', skip='-d -a +a')
    p = 0.07   # louvres: sawtooth slats, sloping down and out
    for y0, y1 in ((h0 + 0.09, hm - 0.04), (hm + 0.04, h1 - 0.07)):
        n = max(1, round((y1 - y0) / p)); q = (y1 - y0) / n
        for k in range(n):
            yb = y0 + k * q; yt = yb + q
            L.G('a')
            poly(L, [(x0 + st, DC + 0.004, yt), (x1 - st, DC + 0.004, yt), (x1 - st, DC + 0.026, yb + 0.008), (x0 + st, DC + 0.026, yb + 0.008)],
                 'shutter', (0, 0.6, 0.8))
            poly(L, [(x0 + st, DC + 0.026, yb + 0.008), (x1 - st, DC + 0.026, yb + 0.008), (x1 - st, DC + 0.004, yb), (x0 + st, DC + 0.004, yb)],
                 'shutter', (0, 0.3, -0.95))
    L.G('h'); poly(L, [(x0, DC, h0), (x1, DC, h0), (x1, DC, h1), (x0, DC, h1)], 'shutter', (0, -1, 0))
    return L


def shutter_state(state):
    def build(lod):
        R = shutter_leaf(lod)
        if state == 'closed':
            r = R
        elif state == 'open':      # folded back against the wall beside the window: mirror about the hinge, shift to the wall
            r = xform(R, lambda a, d, h: (2 * AH - a, d - (DC - 0.02), h), mirror=True)
        else:                       # half open: swung 110 degrees out about the hinge
            th = math.radians(-110)

            def rot(a, d, h):
                x, y = a - AH, d - DH
                return (AH + x * math.cos(th) - y * math.sin(th), DH + x * math.sin(th) + y * math.cos(th), h)
            r = xform(R, rot)
        left = xform(r, lambda a, d, h: (-a, d, h), mirror=True)
        b = CAcc(); b.extend(r); b.extend(left)
        return {'body': b}
    return build


# ===================================================================== 4. roof and other details
def chimney(lod):
    """roof frame: a, d horizontal (d down the slope), h up from the roof surface at the chimney centre.
    Plastered shaft 0.6 x 0.6 from 0.6 below the roof, cornice band, sooty flue top, concrete cap on four posts."""
    b = CAcc().G('h'); r = 0.3; H = 1.4
    sq = lambda e: [(-e, -e), (e, -e), (e, e), (-e, e)]
    if lod == 2:
        prism_ad(b, sq(r), -0.6, H, 'plaster', top=True); return {'body': b}
    if lod == 1:
        prism_ad(b, sq(r), -0.6, H - 0.08, 'plaster', top=False)
        prism_ad(b, sq(r + 0.08), H - 0.08, H, 'conc', top=True, bottom=True); return {'body': b}
    prism_ad(b, sq(r), -0.6, H - 0.44, 'plaster', top=False)
    prism_ad(b, sq(r + 0.04), H - 0.44, H - 0.32, 'trim', top=True, bottom=True)
    prism_ad(b, sq(r), H - 0.32, H - 0.2, 'plaster', top=False)
    poly(b, [(-r, -r, H - 0.2), (r, -r, H - 0.2), (r, r, H - 0.2), (-r, r, H - 0.2)], 'slate', (0, 0, 1))
    for sa in (-1, 1):
        for sd in (-1, 1):
            prism_ad(b, [(sa * (r - 0.03) + x, sd * (r - 0.03) + y) for x, y in sq(0.03)], H - 0.2, H - 0.07, 'conc', top=False)
    K.hull(b, [P(sa * (r + 0.08), sd * (r + 0.08), H - 0.07) for sa in (-1, 1) for sd in (-1, 1)] +
           [P(sa * (r + 0.08), sd * (r + 0.08), H - 0.03) for sa in (-1, 1) for sd in (-1, 1)] +
           [P(sa * (r - 0.05), sd * (r - 0.05), H) for sa in (-1, 1) for sd in (-1, 1)], 'conc')
    return {'body': b}


def snow_guard(lod):
    """roof-plane frame: a along the eave, d down the slope in the roof plane, h = roof normal (0 on the roof).
    Galvanised hanger at the module start, two round bars (Schneefang)."""
    seg = CAcc().G('a')
    if lod == 2:
        poly(seg, [(0, 0, 0.02), (LG, 0, 0.02), (LG, 0, 0.2), (0, 0, 0.2)], 'galv', (0, 1, 0)); return {'seg': seg}
    if lod == 1:
        for hh in (0.08, 0.17):
            poly(seg, [(0, 0, hh - 0.015), (LG, 0, hh - 0.015), (LG, 0, hh + 0.015), (0, 0, hh + 0.015)], 'galv', (0, 1, 0))
        poly(seg, [(0, 0.01, 0), (0.03, 0.01, 0), (0.03, 0.0, 0.2), (0, 0.0, 0.2)], 'galv', (0, 1, 0)); return {'seg': seg}
    K.obox(seg, P(0.012, 0.06, 0.0), P(0.012, -0.005, 0.21), 0.006, 0.025, 'galv', up=(1, 0, 0))
    K.obox(seg, P(0.012, 0.06, 0.003), P(0.012, 0.16, 0.003), 0.006, 0.025, 'galv', up=(1, 0, 0))
    for hh, dd in ((0.08, 0.012), (0.17, -0.0)):
        K.tube(seg, [P(0.0, dd, hh), P(LG, dd, hh)], 0.012, 5, 'galv')
    return {'seg': seg}


DW, DHf, DP = 1.6, 1.3, 30.0   # dormer front width, front wall height, assumed main roof pitch (deg)


def dormer(lod):
    """small gable dormer. Roof frame: a along the eave (centred), d horizontal down the slope, h up; origin at the foot
    of the front wall on the main roof. Back part is buried in the main roof (built for 30 deg, closed at the back)."""
    b = CAcc().G('h'); w2, hf = DW / 2, DHf; tp = math.tan(math.radians(DP))
    ov = 0.25; rp = math.tan(math.radians(40)); hr = hf + (w2 + ov) * rp - 0.1   # ridge height
    Db = (hr + 0.3) / tp                                                           # back end, under the main roof
    # front wall (pentagon) and the closing back wall
    poly(b, [(-w2, 0, -0.25), (w2, 0, -0.25), (w2, 0, hf), (0, 0, hr - 0.12), (-w2, 0, hf)], 'wood', (0, 1, 0))
    if lod < 2:
        poly(b, [(-w2, -Db, -0.25), (w2, -Db, -0.25), (w2, -Db, hf), (0, -Db, hr - 0.12), (-w2, -Db, hf)], 'wood', (0, -1, 0))
        for s in (-1, 1):   # cheeks: bottom 0.25 below the main roof line
            poly(b, [(s * w2, 0, -0.25), (s * w2, 0, hf), (s * w2, -Db, hf), (s * w2, -Db, Db * tp - 0.25)], 'wood', (s, 0, 0))
    # roof: two slopes, top and soffit
    for s in (-1, 1):
        e = s * (w2 + ov); he = hf - 0.1
        b.G('d'); poly(b, [(0, ov, hr), (e, ov, he), (e, -Db, he), (0, -Db, hr)], 'roof', (s * rp, 0, 1))
        if lod < 2:
            b.G('d'); poly(b, [(0, ov, hr - 0.12), (e, ov, he - 0.12), (e, 0.0, he - 0.12), (0, 0.0, hr - 0.12)], 'wood', (-s * rp, 0, -1))
            b.G('a'); poly(b, [(0, ov, hr - 0.12), (e, ov, he - 0.12), (e, ov, he + 0.02), (0, ov, hr + 0.02)], 'wood', (0, 1, 0))   # verge board
            b.G('d'); poly(b, [(e, ov, he - 0.12), (e, -Db, he - 0.12), (e, -Db, he), (e, ov, he)], 'slate', (s, 0, 0))            # eave edge
    if lod < 2:   # window: lining ring, glass, sill
        ww, wb, wt = 0.36, 0.25, hf - 0.15
        b.G('h'); poly(b, [(-ww, 0.01, wb), (ww, 0.01, wb), (ww, 0.01, wt), (-ww, 0.01, wt)], 'glass', (0, 1, 0))
        ring_ah(b, -ww - 0.08, ww + 0.08, wb, wt + 0.08, -ww, ww, wb, wt, 0.04, 'frame', bottom=False)
        if lod == 0:
            bx(b, -0.025, 0.025, 0.01, 0.035, wb, wt, 'frame', skip='-d -h +h')
            bx(b, -ww - 0.1, ww + 0.1, 0.0, 0.1, wb - 0.05, wb, 'wood', skip='-d -a +a' if lod else '-d')
    return {'body': b}


def garage_door(lod):
    """sectional garage door (4 panels with V grooves) in a lining; a centred, h = 0 at the ground"""
    b = CAcc().G('a'); w2, H = 1.25, 2.15
    if lod == 2:
        poly(b, [(-w2, 0.01, 0), (w2, 0.01, 0), (w2, 0.01, H), (-w2, 0.01, H)], 'paint', (0, 1, 0)); return {'body': b}
    ow = 0.08
    ring_ah(b, -w2 - ow, w2 + ow, 0.0, H + ow, -w2, w2, 0.0, H, 0.05, 'trim', bottom=False)
    if lod == 0:
        b.G('h'); bx(b, -w2 - ow, -w2, 0.0, 0.05, 0.0, H + ow, 'trim', skip='-h +h -d +d +a')
        bx(b, w2, w2 + ow, 0.0, 0.05, 0.0, H + ow, 'trim', skip='-h +h -d +d -a')
        b.G('a'); bx(b, -w2 - ow, w2 + ow, 0.0, 0.05, H, H + ow, 'trim', skip='-a +a -d +d -h')
        poly(b, [(-w2, 0.01, 0), (-w2, 0.05, 0), (-w2, 0.05, H), (-w2, 0.01, H)], 'trim', (1, 0, 0))
        poly(b, [(w2, 0.01, 0), (w2, 0.05, 0), (w2, 0.05, H), (w2, 0.01, H)], 'trim', (-1, 0, 0))
        poly(b, [(-w2, 0.01, H), (w2, 0.01, H), (w2, 0.05, H), (-w2, 0.05, H)], 'trim', (0, 0, -1))
        prof = [(0.01, 0.0)]
        for k in range(4):   # V groove at every panel joint (profile in (d, h), front at d = 0.02)
            y = k * H / 4
            prof += [(0.02, y + 0.02), (0.02, y + H / 4 - 0.02), (0.012, y + H / 4)] if k < 3 else [(0.02, y + 0.02), (0.02, H)]
        b.G('a')
        for i in range(len(prof) - 1):
            (d0, h0), (d1, h1) = prof[i], prof[i + 1]
            poly(b, [(-w2, d0, h0), (w2, d0, h0), (w2, d1, h1), (-w2, d1, h1)], 'paint', (0, h1 - h0, -(d1 - d0)))
        bx(b, -0.12, 0.12, 0.02, 0.045, 0.95, 0.99, 'iron', skip='-d -a +a' if lod else '-d')
    else:
        poly(b, [(-w2, 0.02, 0), (w2, 0.02, 0), (w2, 0.02, H), (-w2, 0.02, H)], 'paint', (0, 1, 0))
    return {'body': b}


def barn_door(lod):
    """Tenntor: boarded double door with Z bracing, strap hinges and a heavy timber surround; a centred, h = 0 ground"""
    b = CAcc().G('h'); w2, H = 1.4, 2.9
    if lod == 2:
        poly(b, [(-w2 - 0.18, 0.03, 0), (w2 + 0.18, 0.03, 0), (w2 + 0.18, 0.03, H + 0.25), (-w2 - 0.18, 0.03, H + 0.25)], 'wood', (0, 1, 0))
        return {'body': b}
    # surround: posts and lintel beam, 6 cm proud
    b.G('h'); bx(b, -w2 - 0.18, -w2, 0.0, 0.06, 0.0, H, 'wood', skip='-d -h +h')
    bx(b, w2, w2 + 0.18, 0.0, 0.06, 0.0, H, 'wood', skip='-d -h +h')
    b.G('a'); bx(b, -w2 - 0.30, w2 + 0.30, 0.0, 0.08, H, H + 0.25, 'wood', skip='-d')
    # leaves: vertical boards, alternate boards 1 cm proud (board joints read at any light)
    nb = 14 if lod == 0 else 2
    bwid = 2 * w2 / nb
    for k in range(nb):
        a0 = -w2 + k * bwid; d = 0.025 if (k % 2 == 0 or lod) else 0.035
        b.G('h'); poly(b, [(a0, d, 0), (a0 + bwid, d, 0), (a0 + bwid, d, H), (a0, d, H)], 'wood', (0, 1, 0))
        if lod == 0 and k % 2 == 1:
            poly(b, [(a0, 0.025, 0), (a0, 0.035, 0), (a0, 0.035, H), (a0, 0.025, H)], 'wood', (-1, 0, 0))
            poly(b, [(a0 + bwid, 0.025, 0), (a0 + bwid, 0.035, 0), (a0 + bwid, 0.035, H), (a0 + bwid, 0.025, H)], 'wood', (1, 0, 0))
    if lod == 0:   # Z battens and strap hinges per leaf
        for s in (-1, 1):
            a0, a1 = (-w2 + 0.08, -0.04) if s < 0 else (0.04, w2 - 0.08)
            for y in (0.25, H - 0.45):
                b.G('a'); bx(b, a0, a1, 0.035, 0.065, y, y + 0.16, 'wood', skip='-d -a +a')
            b.G('a'); K.obox(b, P(a0 + 0.06, 0.05, 0.41), P(a1 - 0.06, 0.05, H - 0.45), 0.03, 0.13, 'wood', up=(0, 1, 0))
            for y in (0.32, H - 0.38):
                ha = -w2 if s < 0 else w2
                b.G('a'); bx(b, min(ha, ha - s * 0.75), max(ha, ha - s * 0.75), 0.065, 0.072, y, y + 0.05, 'iron', skip='-d -a +a -h')
    return {'body': b}


def door_entry(lod):
    """entrance door: raised-panel leaf in a lining, granite step; a centred, h = 0 at the threshold (ground floor)"""
    b = CAcc().G('h'); w2, H = 0.5, 2.1
    if lod == 2:
        poly(b, [(-w2, 0.01, 0), (w2, 0.01, 0), (w2, 0.01, H), (-w2, 0.01, H)], 'wood', (0, 1, 0))
        poly(b, [(-w2 - 0.25, 0.45, -0.18), (w2 + 0.25, 0.45, -0.18), (w2 + 0.25, 0.45, 0), (-w2 - 0.25, 0.45, 0)], 'stone', (0, 1, 0))
        return {'body': b}
    ow = 0.10
    ring_ah(b, -w2 - ow, w2 + ow, 0.0, H + ow, -w2, w2, 0.0, H, 0.07, 'frame', bottom=False)
    bx(b, -w2 - ow, -w2, 0.0, 0.07, 0.0, H + ow, 'frame', skip='-h +h -d +d +a')
    bx(b, w2, w2 + ow, 0.0, 0.07, 0.0, H + ow, 'frame', skip='-h +h -d +d -a')
    poly(b, [(-w2, 0.01, 0), (-w2, 0.07, 0), (-w2, 0.07, H), (-w2, 0.01, H)], 'frame', (1, 0, 0))
    poly(b, [(w2, 0.01, 0), (w2, 0.07, 0), (w2, 0.07, H), (w2, 0.01, H)], 'frame', (-1, 0, 0))
    b.G('a'); poly(b, [(-w2, 0.01, H), (w2, 0.01, H), (w2, 0.07, H), (-w2, 0.07, H)], 'frame', (0, 0, -1))
    b.G('h'); poly(b, [(-w2, 0.01, 0), (w2, 0.01, 0), (w2, 0.01, H), (-w2, 0.01, H)], 'wood', (0, 1, 0))
    if lod == 0:   # two raised panels (bevelled fields) and a glazed top light
        for y0, y1 in ((0.15, 0.95), (1.1, 1.55)):
            pts = [P(sa * (w2 - 0.1), 0.01, yy) for sa in (-1, 1) for yy in (y0, y1)] + \
                  [P(sa * (w2 - 0.16), 0.03, yy) for sa in (-1, 1) for yy in (y0 + 0.06, y1 - 0.06)]
            K.hull(b, pts, 'wood')
        poly(b, [(-w2 + 0.1, 0.015, 1.7), (w2 - 0.1, 0.015, 1.7), (w2 - 0.1, 0.015, H - 0.1), (-w2 + 0.1, 0.015, H - 0.1)], 'glass', (0, 1, 0))
        bx(b, w2 - 0.17, w2 - 0.07, 0.01, 0.06, 1.0, 1.04, 'iron', skip='-d')
    b.G('a'); bx(b, -w2 - 0.25, w2 + 0.25, 0.0, 0.45, -0.18, 0.0, 'stone', skip='-d -h')
    return {'body': b}


CW = 1.8


def canopy(lod):
    """Vordach over the entrance: shed roof 1.0 m deep on two carved brackets; a centred, h = 0 at its wall line top"""
    b = CAcc().G('d'); w2, Dp = CW / 2, 1.0; fall = 0.18
    top = lambda d: -fall * d / Dp
    b.G('d'); poly(b, [(-w2, 0, 0.0), (w2, 0, 0.0), (w2, Dp, top(Dp)), (-w2, Dp, top(Dp))], 'roof', (0, fall, 1))
    if lod < 2:
        b.G('d'); poly(b, [(-w2, 0, -0.12), (w2, 0, -0.12), (w2, Dp, top(Dp) - 0.12), (-w2, Dp, top(Dp) - 0.12)], 'wood', (0, -fall, -1))
        b.G('a'); poly(b, [(-w2, Dp, top(Dp) - 0.14), (w2, Dp, top(Dp) - 0.14), (w2, Dp, top(Dp) + 0.03), (-w2, Dp, top(Dp) + 0.03)], 'wood', (0, 1, 0))
        for s in (-1, 1):
            b.G('d'); poly(b, [(s * w2, 0, -0.12), (s * w2, Dp, top(Dp) - 0.14), (s * w2, Dp, top(Dp) + 0.03), (s * w2, 0, 0.0)], 'wood', (s, 0, 0))
        o = bracket_outline('balc', 0.8, lod)
        o = [(d, h * 0.75 + 0.045 - fall * d / Dp) for d, h in o]
        for s in (-1, 1):
            bb = CAcc().G(2); prism_dh(bb, o, s * (w2 - 0.15) - 0.04, s * (w2 - 0.15) + 0.04, 'wood', caps=(True, True), sides=set(range(len(o) - 1)))
            b.extend(bb)
    return {'body': b}


def plinth(lod):
    """stone base course along the wall foot: 6 cm proud, sloped weathering top; h = 0 at the ground, top T (0.6)"""
    seg = CAcc().G('h'); T = 0.6
    prof = [(0.0, -0.5), (0.06, -0.5), (0.06, T - 0.06), (0.0, T)]
    prism_dh(seg, prof, 0.0, LG, 'stone', caps=(False, False), sides={1, 2} if lod < 2 else {1})
    return {'seg': seg}


def storey_band(lod):
    """plaster cornice band at a storey line (masonry storeys, hotel idiom); h = 0 on the storey line"""
    seg = CAcc().G('a')
    prof = [(0.0, -0.09), (0.05, -0.07), (0.05, 0.05), (0.0, 0.08)] if lod == 0 else [(0.0, -0.08), (0.05, -0.08), (0.05, 0.06), (0.0, 0.08)]
    prism_dh(seg, prof, 0.0, LG, 'trim', caps=(False, False), sides={0, 1, 2} if lod < 2 else {1})
    return {'seg': seg}


# ===================================================================== textures (detail maps: grey, mean noted in kit.json)
def make_textures(outdir, N=256):
    os.makedirs(outdir, exist_ok=True)
    rng = np.random.default_rng(11)
    yy, xx = np.mgrid[0:N, 0:N]
    means = {}

    def save(name, g, rgb=None):
        img = np.repeat(g[..., None], 3, -1) if rgb is None else rgb
        img = np.clip(img, 0, 1)
        means[name] = round(K.tex_mean(img), 4)
        K._save(os.path.join(outdir, name + '.png'), img)

    # wood: 1 m tile, grain along v (rows), sun-darkened streaks, a few knots
    grain = K._noise(N, 1.1, rng, ax=1.0, ay=14.0)
    fib = K._noise(N, 0.45, rng, ax=1.0, ay=22.0)
    broad = K._noise(N, 1.6, rng, ax=1.0, ay=5.0)
    knots = np.zeros((N, N))
    for _ in range(4):
        cx, cy = rng.uniform(0, N, 2); rx, ry = rng.uniform(3, 6), rng.uniform(5, 10)
        dx = np.minimum(np.abs(xx - cx), N - np.abs(xx - cx)); dy = np.minimum(np.abs(yy - cy), N - np.abs(yy - cy))
        knots = np.maximum(knots, np.clip(1.2 - np.hypot(dx / rx, dy / ry), 0, 1))
    w = 0.60 + 0.07 * grain + 0.03 * fib + 0.035 * broad - 0.22 * knots
    save('wood_detail', w)
    K._save(os.path.join(outdir, 'wood_normal.png'), K._normal(-(0.6 * fib + 0.4 * grain) * 0.5 - knots, 1.0))
    # plaster: 2 m tile, fine trowel grain, faint dirt streaks from above
    pl = 0.80 + 0.022 * K._noise(N, 1.4, rng) + 0.014 * K._noise(N, 0.25, rng)
    pl -= 0.02 * np.clip(K._noise(N, 0.9, rng, ax=1.0, ay=10.0) - 0.5, 0, None)
    save('plaster_detail', pl)
    # stone: 2 m tile, granite rubble (Bruchstein): irregular cells in rough courses, light mortar joints
    pts = []
    for r in range(9):          # rough courses of 0.22 m, stones 0.12-0.27 m long
        y = (r + 0.5) * N / 9; x0 = rng.uniform(0, N); x = 0.0
        while x < N - 12:
            pts.append(((x0 + x) % N, (y + rng.uniform(-5, 5)) % N)); x += rng.uniform(16, 34)
    pts = np.array(pts)
    d1 = np.full((N, N), 1e9); d2 = np.full((N, N), 1e9); cell = np.zeros((N, N), int)
    for i, (px_, py_) in enumerate(pts):
        dx = np.minimum(np.abs(xx - px_), N - np.abs(xx - px_)); dy = np.minimum(np.abs(yy - py_), N - np.abs(yy - py_)) * 1.35
        d = np.hypot(dx, dy)
        m1 = d < d1; m2 = (~m1) & (d < d2)
        d2[m1] = d1[m1]; d1[m1] = d[m1]; cell[m1] = i; d2[m2] = d[m2]
    edge = d2 - d1
    mortar = np.clip(1.0 - edge / 2.2, 0, 1)
    tone = rng.uniform(0.42, 0.68, len(pts))[cell]
    speck = 0.05 * K._noise(N, 0.1, rng) + 0.03 * K._noise(N, 1.2, rng)
    st = (tone + speck) * (1 - mortar) + 0.72 * mortar
    save('stone_detail', st)
    K._save(os.path.join(outdir, 'stone_normal.png'), K._normal(np.clip(edge / 6.0, 0, 1) * 2.5 + speck * 2, 1.0))
    # paint: 1 m tile, brushed (streaks along v) with a few worn spots
    pa = 0.86 + 0.012 * K._noise(N, 0.6, rng, ax=1.0, ay=12.0) + 0.01 * K._noise(N, 1.3, rng)
    pa -= 0.08 * np.clip(K._noise(N, 1.0, rng) - 2.2, 0, 1)
    save('paint_detail', pa)
    # slate / Eternit edge: 1 m tile, thin layered courses (3 cm) with dark joints
    row = (yy // 8)
    seg_off = rng.uniform(0, N, 64)[row % 64]
    seg_id = ((xx + seg_off) // 40).astype(int)
    sl = 0.40 + 0.06 * ((seg_id * 7919 + row * 104729) % 97 / 97.0 - 0.5) + 0.02 * K._noise(N, 1.0, rng)
    sl -= 0.12 * ((yy % 8) < 1)
    save('slate_detail', sl)
    # galvanised: spangle cells (as the bridge kit)
    gp = rng.uniform(0, N, (70, 2)); best = np.full((N, N), 1e9); gc = np.zeros((N, N), int)
    for i, (px_, py_) in enumerate(gp):
        dx = np.minimum(np.abs(xx - px_), N - np.abs(xx - px_)); dy = np.minimum(np.abs(yy - py_), N - np.abs(yy - py_))
        d = dx * dx + dy * dy; m = d < best; best[m] = d[m]; gc[m] = i
    save('galv_detail', 0.70 + rng.uniform(-0.035, 0.035, 70)[gc] + 0.04 * K._noise(N, 1.4, rng))
    # flora mask (RGBA, 1 m x 1 m): R = bloom, G = shade, A = coverage. Rows: v 0-0.5 hanging trails (solid at the top),
    # v 0.5-1 upright geranium bush (solid at the bottom, ragged top)
    cov = np.zeros((N, N)); bloom = np.zeros((N, N)); shade = np.zeros((N, N))
    half = N // 2

    def blob(cx, cy, r, is_bloom, sh):
        x0, x1 = int(cx - r - 1), int(cx + r + 2); y0, y1 = max(0, int(cy - r - 1)), min(N, int(cy + r + 2))
        for y in range(y0, y1):
            for x in range(x0, x1):
                d = math.hypot(x - cx, y - cy)
                if d < r:
                    X = x % N
                    cov[y, X] = 1.0; bloom[y, X] = 1.0 if is_bloom else bloom[y, X] * 0.0
                    shade[y, X] = sh * (0.75 + 0.25 * (1 - d / r))
    for _ in range(900):    # hanging trails: density falls toward v = 0
        x = rng.uniform(0, N); t = rng.uniform(0, 1) ** 0.6; y = half - 2 - t * (half - 6)
        if rng.uniform() < 0.55 - 0.45 * t * 0.0:
            blob(x, y, rng.uniform(2.0, 4.5), False, rng.uniform(0.55, 0.95))
    for _ in range(90):
        x = rng.uniform(0, N); y = half - 4 - rng.uniform(0, 1) ** 0.8 * (half - 14)
        cx = x
        for _k in range(5):
            blob(cx + rng.uniform(-4, 4), y + rng.uniform(-4, 4), rng.uniform(1.8, 3.0), True, rng.uniform(0.8, 1.0))
    for _ in range(1100):   # bush: leaves fill the bottom, dome-shaped top edge
        x = rng.uniform(0, N); top = 0.55 + 0.35 * abs(math.sin(x / N * math.pi * 7 + 0.7))
        y = half + 2 + rng.uniform(0, 1) ** 1.3 * (half - 4) * top
        blob(x, y, rng.uniform(2.5, 5.0), False, rng.uniform(0.5, 0.95))
    for _ in range(70):
        x = rng.uniform(0, N); top = 0.55 + 0.35 * abs(math.sin(x / N * math.pi * 7 + 0.7))
        y = half + (0.45 + 0.5 * rng.uniform()) * (half - 4) * top
        for _k in range(6):
            blob(x + rng.uniform(-5, 5), y + rng.uniform(-4, 4), rng.uniform(1.8, 3.2), True, rng.uniform(0.8, 1.0))
    rgba = np.zeros((N, N, 4), np.float32)
    rgba[..., 0] = bloom; rgba[..., 1] = np.where(cov > 0, shade, 0.0); rgba[..., 3] = cov
    import bpy
    img = bpy.data.images.new('flora', N, N, alpha=True)
    img.pixels.foreach_set(rgba.ravel()); img.filepath_raw = os.path.join(outdir, 'flora_mask.png'); img.file_format = 'PNG'; img.save()
    bpy.data.images.remove(img)
    return means


# ===================================================================== contract data
SL = lambda lo, hi, D, param, origin='min': {'mode': 'slice', 'lo': lo, 'hi': hi, 'default': D, 'origin': origin, 'param': param}
SC = lambda D, param: {'mode': 'scale', 'default': D, 'param': param}
TILE = lambda L, m0, m1, lo=0.0: {'mode': 'tile', 'L': L, 'min': m0, 'max': m1, 'lo': lo}
FIX = {'mode': 'fixed'}
SINGLE = {'mode': 'single'}

WALL, ROOF, RAKE = 'wall', 'roof', 'rake'
HERO_C = {'gable_board', 'eave_board', 'purlin', 'rafter', 'log_corner'}   # kitlib hero finish + edge light
HEAVY = {'balc_rail_wood', 'balc_rail_flower', 'shutter_closed', 'shutter_half', 'shutter_open'}
PARTS = {
    # --- balconies
    'balc_slab_wood': dict(build=balc_slab_wood, fam='balcony', frame=WALL, a=TILE(LB, 0.75, 1.1, 0.12), d=SL(0.3, D_BALC - 0.3, D_BALC, 'D'), h=FIX,
                           cap={'start': True, 'end': True}, cull=400, ctx='wall',
                           note='timber floor: boards (top h = 0), soffit boards, joist at each module start, front fascia board 0.26 deep with chamfer'),
    'balc_rail_wood': dict(build=balc_rail_wood, fam='balcony', frame=WALL, a=TILE(LB, 0.75, 1.1), d=FIX, h=SC(1.0, 'rh'), cap={'start': True, 'end': True},
                           cull=400, ctx='rail',
                           note='Bernese sawn-board balustrade: 6 boards / module, onion cut-outs between neighbours, pointed feet, profiled handrail; d = 0 = board face, place at d = D (slab front)'),
    'balc_rail_flower': dict(build=balc_rail_flower, fam='balcony', frame=WALL, a=TILE(LB, 0.75, 1.1), d=FIX, h=SC(1.0, 'rh'), cap={'start': True, 'end': True},
                             cull=400, ctx='rail', note='balc_rail_wood + flower box outside the handrail + geranium cards (flora, alpha-tested)'),
    'balc_post': dict(build=balc_post, fam='balcony', frame=WALL, a=SINGLE, d=FIX, h=FIX, cull=400, ctx='wall',
                      note='corner post at each outer balcony corner (front face at d = 0 -> place at d = D)'),
    'balc_bracket': dict(build=bracket('balc', 1.30, 0.10), fam='balcony', frame=WALL, a=SINGLE, d=SL(0.35, 1.0, 1.30, 'R'), h=FIX, cull=300, ctx='wall',
                         note='carved console under the balcony floor (top h = -0.22 under the joist); R = D - 0.2; every 1.8-2.4 m and at both ends'),
    'balc_slab_conc': dict(build=balc_slab_conc, fam='balcony', frame=WALL, a=TILE(LS, 1.2, 1.8), d=SL(0.3, D_BALC - 0.3, D_BALC, 'D'), h=FIX,
                           cap={'start': True, 'end': True}, cull=500, ctx='wall', note='hotel concrete slab 0.20, chamfered front edge'),
    'balc_rail_glass': dict(build=balc_rail_glass, fam='balcony', frame=WALL, a=TILE(LS, 1.2, 1.8, 0.05), d=FIX, h=SC(1.0, 'rh'),
                            cap={'start': False, 'end': True}, cull=400, ctx='rail', note='modern: steel post per module, glass pane, steel handrail and base profile'),
    # --- eaves
    'rafter': dict(build=rafter, fam='eave', frame=WALL, tilt='pitch', a=SINGLE, d=SL(0.2, OV_E - 0.25, OV_E, 'ov'), h=FIX, cull=300, ctx='eave',
                   note='rafter end under the eave overhang, plumb end with a concave cut; top h = 0 = roof underside at the wall; every 0.9 m'),
    'purlin': dict(build=purlin, fam='eave', frame=WALL, a=SINGLE, d=SL(0.2, OV_G - 0.3, OV_G, 'ov'), h=FIX, cull=350, ctx='eave',
                   note='purlin end out of the gable wall, carved head; top h = 0 = roof underside; at eave, mid-slope(s) and ridge'),
    'eave_bracket_strut': dict(build=bracket('strut', 0.95, 0.12), fam='eave', frame=WALL, a=SINGLE, d=SL(0.3, 0.7, 0.95, 'R'), h=FIX, cull=300, ctx='wall',
                               note='curved knee brace (Buege) under a purlin end; top h = -0.24 = purlin underside; R = min(0.95, 0.65 ov)'),
    'eave_bracket_corbel': dict(build=bracket('corbel', 0.90, 0.14), fam='eave', frame=WALL, a=SINGLE, d=SL(0.25, 0.6, 0.90, 'R'), h=FIX, cull=300, ctx='wall',
                                note='solid stepped console (saw-cut steps, round nose) under a purlin end; carved variant'),
    'gable_board': dict(build=gable_board, fam='eave', frame=RAKE, roll='pitch', a=TILE(LG, 0.8, 1.25), d=FIX, h=FIX, cap={'start': True, 'end': True},
                        cull=500, ctx='rake', note='Ortbrett along the verge: board face d = 0 at the verge line, a up the rake, 4 scallops / module, slate edge on top'),
    'eave_board': dict(build=eave_board, fam='eave', frame=WALL, a=TILE(LG, 0.8, 1.25), d=FIX, h=FIX, cull=500, ctx='eave',
                       note='fascia under the eave edge (d = 0 at the eave line, top h = 0 at the roof edge) + slate edge'),
    'log_corner': dict(build=log_corner, fam='wall', frame=WALL, a=SINGLE, d=FIX, h=TILE(GW_L, 0.40, 0.48), cull=400, ctx='wall',
                       note='Gwaett: notched log corner, 2 courses per module (0.44 m), log ends 0.17 m past the corner (-a) and out of the wall face (+d); a = 0 at the building corner; stack along h, mirror for the far corner (NEW 2026-12-17, not yet placed by the app)'),
    'gutter': dict(build=gutter, fam='eave', frame=WALL, a=TILE(LG, 0.8, 1.25, 0.025), d=FIX, h=FIX, cull=400, ctx='eave',
                   note='half-round galvanised gutter, hanger per module; d = 0 at the fascia face'),
    # --- windows
    'win_frame': dict(build=win_frame, fam='window', frame=WALL, a=SL(-0.3, 0.3, WW, 'w', 'centre'), d=FIX, h=SL(0.2, 1.0, WH, 'wh'), cull=350, ctx='wall',
                      note='window: nodes lining (timber walls), sash (2 casements, glazing bar at 0.6 h, glass 1.5 cm out), sill (timber); masonry: sash + win_surround'),
    'win_surround': dict(build=win_surround, fam='window', frame=WALL, a=SL(-0.3, 0.3, WW, 'w', 'centre'), d=FIX, h=SL(0.2, 1.0, WH, 'wh'), cull=350, ctx='wall',
                         note='plaster surround with ears (trim) + stone sill, for masonry storeys'),
    'shutter_closed': dict(build=shutter_state('closed'), fam='window', frame=WALL, a=SC(WW, 'w'), d=FIX, h=SC(WH, 'wh'), cull=300, ctx='wall',
                           note='louvred pair, closed in front of the lining'),
    'shutter_half': dict(build=shutter_state('half'), fam='window', frame=WALL, a=SC(WW, 'w'), d=SC(WW, 'w'), h=SC(WH, 'wh'), cull=300, ctx='wall',
                         note='louvred pair swung 110 deg out (d scales with w)'),
    'shutter_open': dict(build=shutter_state('open'), fam='window', frame=WALL, a=SC(WW, 'w'), d=FIX, h=SC(WH, 'wh'), cull=300, ctx='wall',
                         note='louvred pair folded back flat beside the window, 2-5 cm off the wall'),
    # --- roof and other
    'chimney': dict(build=chimney, fam='roof', frame=ROOF, a=SC(0.6, 's'), d=SC(0.6, 's'), h=SL(0.0, 0.9, 1.4, 'H'), cull=700, ctx='roof',
                    note='plastered shaft from 0.6 below the roof, cornice, sooty flue, concrete cap on posts; h = 0 at the roof at the centre'),
    'snow_guard': dict(build=snow_guard, fam='roof', frame=ROOF, tilt='pitch', a=TILE(LG, 0.8, 1.25, 0.03), d=FIX, h=FIX, cull=400, ctx='roofplane',
                       note='Schneefang: hanger + two bars on the roof plane, 0.9 m up from the eave edge'),
    'dormer': dict(build=dormer, fam='roof', frame=ROOF, a=SL(-0.5, 0.5, DW, 'w', 'centre'), d=FIX, h=SL(0.2, DHf - 0.2, DHf, 'hf'), cull=700, ctx='roof',
                   note='small gable dormer with window; front wall foot at h = 0 on the roof; back buried (built for a 30 deg roof, closed back)'),
    'garage_door': dict(build=garage_door, fam='door', frame=WALL, a=SL(-0.9, 0.9, 2.5, 'w', 'centre'), d=FIX, h=SL(0.3, 1.8, 2.15, 'H'), cull=500, ctx='door',
                        note='sectional door, 4 panels with V grooves, plaster/trim lining'),
    'barn_door': dict(build=barn_door, fam='door', frame=WALL, a=SL(-1.0, 1.0, 2.8, 'w', 'centre'), d=FIX, h=SL(0.5, 2.4, 2.9, 'H'), cull=500, ctx='door',
                      note='Tenntor: boarded double door, Z battens, strap hinges, posts and lintel beam'),
    'door_entry': dict(build=door_entry, fam='door', frame=WALL, a=SL(-0.3, 0.3, 1.0, 'w', 'centre'), d=FIX, h=SL(0.2, 1.6, 2.1, 'H'), cull=400, ctx='door',
                       note='entrance: lining, raised-panel leaf with top light, handle, granite step'),
    'canopy': dict(build=canopy, fam='door', frame=WALL, a=SL(-0.5, 0.5, CW, 'w', 'centre'), d=FIX, h=FIX, cull=500, ctx='wall',
                   note='Vordach: shed roof 1.0 m deep on two carved brackets; h = 0 at the wall line top (door top + 0.45)'),
    'plinth': dict(build=plinth, fam='wall', frame=WALL, a=TILE(LG, 0.8, 1.25), d=FIX, h=SL(-0.4, 0.4, 0.6, 'T'), cull=600, ctx='ground',
                   note='granite base course, 6 cm proud with a weathering slope; T per point (interpolate along a, like the bridge wall top)'),
    'storey_band': dict(build=storey_band, fam='wall', frame=WALL, a=TILE(LG, 0.8, 1.25), d=FIX, h=FIX, cull=500, ctx='wall',
                        note='plaster cornice band at a storey line (trim)'),
}


def plane(pts):
    a = CAcc(); a.poly([P(*p) for p in pts], 'plaster'); return a


def shifted(acc, da):
    o = CAcc(); o.v = [(x + da, y, z) for x, y, z in acc.v]; o.f = list(acc.f); o.g = list(acc.g); return o


def context_for(spec, acc):
    ctx = spec['ctx']; out = []
    L = spec['a'].get('L', 0)
    if L:
        out += [shifted(acc, L), shifted(acc, -L)]
    wall = plane([(-4, -0.0005, -3), (6, -0.0005, -3), (6, -0.0005, 5), (-4, -0.0005, 5)])
    if ctx in ('wall', 'eave', 'door', 'ground'):
        out.append(wall)
    if ctx == 'rail':   # floor under the rail, wall 1.5 m behind
        out += [plane([(-3, -1.5, -0.001), (5, -1.5, -0.001), (5, 0.3, -0.001), (-3, 0.3, -0.001)]),
                plane([(-4, -1.5, -3), (6, -1.5, -3), (6, -1.5, 5), (-4, -1.5, 5)])]
    if ctx == 'eave':   # roof underside above
        out.append(plane([(-3, -0.5, 0.001), (5, -0.5, 0.001), (5, 2.5, 0.001), (-3, 2.5, 0.001)]))
    if ctx in ('door', 'ground'):
        out.append(plane([(-4, 0, -0.001), (6, 0, -0.001), (6, 3, -0.001), (-4, 3, -0.001)]))
    if ctx in ('roof', 'roofplane'):
        out.append(plane([(-4, -4, -0.001), (5, -4, -0.001), (5, 4, -0.001), (-4, 4, -0.001)]))
    if ctx == 'rake':
        out.append(plane([(-3, -0.3, 0.06), (5, -0.3, 0.06), (5, 2.0, 0.06), (-3, 2.0, 0.06)]))
    return out


def uv_grain(ob, acc):
    """UVs in metres; v runs along the member's grain axis when it lies in the face plane (box projection otherwise).
    Flora cards (grain 10 / 11 / 12): u = a, v = atlas row (0 hanging, 0.5 bush) + 0.5 x the card height fraction."""
    me = ob.data
    uv = me.uv_layers.new(name='UVMap')
    ok = len(me.polygons) == len(acc.g)
    for pi, p in enumerate(me.polygons):
        g = acc.g[pi] if ok else 2
        cos = [me.vertices[me.loops[li].vertex_index].co for li in p.loop_indices]
        if g >= 10:
            row = {10: 0.0, 11: 0.5, 12: 0.5}[g]
            h0 = min(c.z for c in cos); h1 = max(c.z for c in cos)
            for li, c in zip(p.loop_indices, cos):
                uv.data[li].uv = (c.x, row + 0.5 * (c.z - h0) / max(h1 - h0, 1e-4))
            continue
        n = p.normal; ax = max(range(3), key=lambda i: abs(n[i]))
        pl = [i for i in range(3) if i != ax]
        if g in pl:
            o = pl[0] if pl[1] == g else pl[1]; ia, ib = o, g
        else:
            ia, ib = pl
        for li, c in zip(p.loop_indices, cos):
            uv.data[li].uv = (c[ia], c[ib])


def main():
    import bpy
    os.makedirs(OUT, exist_ok=True)
    K.clear_scene()
    mats = K.materials()
    means = make_textures(os.path.join(OUT, 'tex'))
    tris = {p: [0, 0, 0] for p in PARTS}; ntris = {p: {} for p in PARTS}
    nodes = {p: [] for p in PARTS}; bounds = {}
    for lod in range(3):
        K.clear_scene()
        objs = []
        for pname, spec in PARTS.items():
            accs = spec['build'](lod)
            for nname, acc in accs.items():
                if not acc.f:
                    continue
                ob = K.to_object(f'{pname}.{nname}', acc, mats)
                uv_grain(ob, acc)
                hero = pname in HERO_C
                if hero:                      # hero method: weld + face-weighted normals (kitlib.finish)
                    K.finish(ob)
                K.bake_ao(ob, context_for(spec, acc) if nname != 'cap' else [])   # STYLE.md AO (kitlib defaults)
                if hero:
                    K.edge_light(ob)
                t = K.tri_count(ob)
                tris[pname][lod] += t; ntris[pname].setdefault(nname, [0, 0, 0])[lod] = t
                objs.append(ob)
                if lod == 0 and nname not in nodes[pname]:
                    nodes[pname].append(nname)
                if lod == 0 and nname != 'cap':
                    xs = [v[0] for v in acc.v]; ds = [-v[1] for v in acc.v]; zs = [v[2] for v in acc.v]
                    bb = bounds.get(pname, [[1e9] * 3, [-1e9] * 3])
                    bounds[pname] = [[round(min(bb[0][0], min(xs)), 3), round(min(bb[0][1], min(ds)), 3), round(min(bb[0][2], min(zs)), 3)],
                                     [round(max(bb[1][0], max(xs)), 3), round(max(bb[1][1], max(ds)), 3), round(max(bb[1][2], max(zs)), 3)]]
        K.export_glb(os.path.join(OUT, f'chalet_lod{lod}.glb'), objs)
        print('LOD', lod, 'done', len(objs), flush=True)

    kit = {
        'kit': 'swiss-chalet', 'version': 1, 'contract': 'SCRATCH/swiss/kit/CHALET_CONTRACT.md', 'style': 'SCRATCH/swiss/kit/STYLE.md',
        'units': 'm', 'generator': 'playground/switzerland/tools/blender/build_chalet_kit.py',
        'frame': 'part frame (a along the wall to the right seen from outside, d out of the wall, h up) = glTF (X, Z, Y)',
        'frames': {'wall': 'origin on the wall face; place with basis [t, up, n] (n outward, t = up x n)',
                   'roof': 'origin on the roof surface; a along the eave, d horizontal down the slope, h up',
                   'rake': 'origin at the lower (eave) end of the verge line; a up the rake (roll about d by the pitch)'},
        'uv': 'metres, authored: v runs along the wood grain of each member (keep them; do not re-project)',
        'aoAttr': 'COLOR_0 (per face corner, linear grey, 1 = open)',
        'ao': {'dist': K.AO_DIST, 'strength': K.AO_STRENGTH, 'floor': K.AO_FLOOR},
        'files': {'combined': 'chalet_lod{n}.glb', 'nodeName': '{part}.{node}'},
        'palette': {k: '#%06x' % v for k, v in PALETTE.items()},
        'materials': {n: {'slot': d[0], 'default': d[1], 'metallic': d[2], 'roughness': d[3],
                          'detail': (f'tex/{d[4]}_detail.png' if d[4] not in (None, 'flora') else ('tex/flora_mask.png' if d[4] == 'flora' else None)),
                          'texMean': means.get(f'{d[4]}_detail'), 'tile': d[5]} for n, d in MATDEF.items()},
        'normalMaps': {'wood': 'tex/wood_normal.png', 'stone': 'tex/stone_normal.png'},
        'lodDist': K.LOD_DIST, 'facadeCull': 700,
        'edgeLight': {'base': K.EDGE_BASE, 'parts': sorted(HERO_C), 'note': 'COLOR_0 = AO x base on faces, AO x 1 on bevel faces'},
        'parts': {},
    }
    kit['materials']['flora']['alphaMode'] = 'MASK 0.5 (R = bloom, G = shade, A = coverage)'
    for pname, spec in PARTS.items():
        e = {'family': spec['fam'], 'frame': spec['frame'], 'nodes': nodes[pname], 'a': spec['a'], 'd': spec['d'], 'h': spec['h'],
             'tris': tris[pname], 'trisByNode': ntris[pname], 'bounds': bounds.get(pname), 'cull': spec['cull'], 'note': spec['note']}
        for k in ('cap', 'tilt', 'roll'):
            if k in spec:
                e[k] = spec[k]
        if pname in HEAVY:   # repeated many times per facade: LOD0 only up close (STYLE.md budget)
            e['lodDist'] = [50, 250, 700]
        kit['parts'][pname] = e
    with open(os.path.join(OUT, 'kit.json'), 'w') as f:
        json.dump(kit, f, indent=1)
    pp = os.path.join(OUT, '..', 'palette.json')      # merge: never drop the slots other kits added
    pal = json.load(open(pp)) if os.path.exists(pp) else {'slots': {}}
    pal['note'] = 'shared kit palette (STYLE.md): sRGB hex; buildings2.js variant colours override the variant.* slots'
    pal.setdefault('slots', {}).update({k: '#%06x' % v for k, v in PALETTE.items()})
    with open(pp, 'w') as f:
        json.dump(pal, f, indent=1)
    print('TRIS', json.dumps(tris), flush=True)


main()
