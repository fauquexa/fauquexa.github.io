"""Method pass on the non-hero street parts (2026-12-17, REVIEW_FABLE_KITS items 7 and 9, STYLE.md section 6).
build_street_kit.py calls install(globals()) after hero_parts.install. Part names, nodes, frames, attach points and the
sign front face (F_PLATE) are unchanged; every part also gets the generic bevel + weighted normals + edge light in
build_street_kit.main (method_pass.py).

  sign plates     3 cm folded rim (was 2.5 cm), back rails as hat profiles, pole clamps as bands with a bolt lug
  ortstafel       posts close together right behind the panel (s = +-0.25), 3 cm rim, band clamps
  shelter_glass   pitched roof deck (falls 6 cm to the back) inside a 16 cm fascia frame, framed glass panes
  shelter_red     slight pitch, fascia all round, glazing beads around every pane
  robidog         photo 30: tapered body, overlapping lid with a sloped top, recessed deposit opening with an
                  inward flap, black seal, bag dispenser on the -s side with a refill slot on top and a bag
  lamp_village    photo 28: flat oval shade (8 cm), rim lip, recessed diffuser underneath, short angled neck
"""
import math

import numpy as np

import kitlib as K

_NEED = ['SAcc', 'poly', 'bx', 'cbox', 'cyl', 'pole', 'tube', 'FACE', 'face_uv', 'plate', 'SIGNS', 'sign_outline',
         'F_PLATE', 'lathe']
T_PLATE = 0.03


def install(ns):
    globals().update({k: ns[k] for k in _NEED})
    ns['clamps'] = clamps
    P = ns['PARTS']
    for nm in ns['SIGNS']:
        P[f'sign_{nm}']['build'] = sign_plate(nm)
        P[f'sign_{nm}']['note'] = P[f'sign_{nm}']['note'].replace('grey back, rails, 2 clamps', 'grey back, 3 cm folded rim, hat-profile rails, 2 band clamps with bolt lugs')
    for nm, kind in (('ortstafel_main', 'town_main'), ('ortstafel_minor', 'town_minor')):
        P[nm]['build'] = ortstafel(kind)
        P[nm]['attach']['face']['f'] = [round(F_PLATE, 4), round(F_PLATE - T_PLATE, 4)]
    P['shelter_glass']['build'] = shelter_glass
    P['shelter_red']['build'] = shelter_red
    P['shelter_glass']['bevel'] = 0.0    # frames are hull bars; posts are chamfered boxes
    P['shelter_red']['bevel'] = 0.0      # 1458 -> budget: its frames are thin bars, the bevel would double them
    P['robidog']['build'] = robidog
    P['lamp_village']['build'] = lamp_village
    P['robidog']['note'] = ('dog-waste bin 1.13 m (photo 30): square post, body 0.40-0.41 x 0.27 tapering out to the top, overlapping lid with a sloped top, '
                            'recessed deposit opening with an inward flap, black seal, bag dispenser on the -s side (refill slot on top, bag hanging out), dog pictogram (no wordmark); front +f')
    P['lamp_village']['note'] = P['lamp_village']['note'].replace('flat oval head', 'flat oval shade with a recessed diffuser underneath')


# ---------------------------------------------------------------- signs
def clamps(A, lod, hs, f_back, r=0.03, W=0.4):
    """hat-profile rails on the plate back and band clamps (with a bolt lug toward -f) around the pole (axis f = s = 0)"""
    if lod == 2:
        return
    if lod == 1:     # keep the outline (no pop): one block per rail + clamp
        for h in hs:
            bx(A, -r - 0.035, f_back, -0.05, 0.05, h - 0.022, h + 0.022, 'galv', skip='+x')
        return
    for h in hs:
        # rail: 4 cm hat profile across the plate back
        bx(A, r + 0.006, f_back, -W / 2, W / 2, h - 0.02, h + 0.02, 'galv', skip='+x')
        bx(A, r + 0.002, r + 0.006, -0.05, 0.05, h - 0.026, h + 0.026, 'galv')
        # band clamp around the pole + lug with two bolt heads
        K.lathe(A, [(r + 0.005, h - 0.025), (r + 0.005, h + 0.025)], 8, 'galv', caps=(False, False))
        bx(A, -r - 0.035, -r + 0.004, -0.012, 0.012, h - 0.025, h + 0.025, 'galv')      # bolt lug


def sign_plate(name):
    def build(lod):
        A = SAcc(); shape, W, H = SIGNS[name][:3]
        plate(A, lod, name, sign_outline(shape, W, H, lod), F_PLATE, 0.0, thick=T_PLATE)
        hh = min(H, 0.6) * 0.30
        clamps(A, lod, (-hh, hh), F_PLATE - T_PLATE, W=min(W, 0.6) * 0.8)
        return {'main': A}
    return build


def ortstafel(kind):
    def build(lod):
        A = SAcc()
        for y in (-0.25, 0.25):       # outside the L slice (-0.2 .. 0.2), directly behind the panel
            pole(A, lod, 0.03, 0.03, 2.33, x=0.0, y=y)
        plate(A, lod, kind, [(-0.5, -0.3), (0.5, -0.3), (0.5, 0.3), (-0.5, 0.3)], F_PLATE, 2.0, thick=T_PLATE, back_name=kind)
        if lod == 0:
            fb = F_PLATE - T_PLATE
            for h in (1.82, 2.18):
                bx(A, 0.036, fb, -0.47, 0.47, h - 0.02, h + 0.02, 'galv', skip='+x')
                for y in (-0.25, 0.25):
                    K.lathe(A, [(0.035, h - 0.025), (0.035, h + 0.025)], 10, 'galv', origin=(0, y, 0), caps=(False, False))
                    bx(A, -0.065, -0.026, y - 0.012, y + 0.012, h - 0.025, h + 0.025, 'galv')
        return {'main': A}
    return build


# ---------------------------------------------------------------- shelters
def _frame(A, p0, p1, h0, h1, w, mat, nrm, mid=None):
    """rectangular frame of square bars (w) around a vertical pane from p0 to p1 (f, s), h0..h1"""
    (f0, s0), (f1, s1) = p0, p1
    L = math.hypot(f1 - f0, s1 - s0); uf, us = (f1 - f0) / L, (s1 - s0) / L
    nf, ns = -us, uf
    def bar(a0, a1, z0, z1):
        pts = []
        for a, z in ((a0, z0), (a1, z0), (a1, z1), (a0, z1)):
            pts.append((f0 + uf * a, s0 + us * a, z))
        q = [(x - nf * w / 2, y - ns * w / 2, z) for x, y, z in pts] + [(x + nf * w / 2, y + ns * w / 2, z) for x, y, z in pts]
        K.hull(A, q, mat)
    bar(0, L, h0, h0 + w); bar(0, L, h1 - w, h1)
    bar(0, w, h0, h1); bar(L - w, L, h0, h1)
    for m in (mid or []):
        bar(m * L - w / 2, m * L + w / 2, h0, h1)


def shelter_glass(lod):
    """modern shelter: f along the road (-1.6..1.6), open toward the road (s = 0), back wall at s = 1.5; pitched roof
    deck inside a fascia frame (front 2.56 m, back 2.50 m), framed tinted glass"""
    A = SAcc(); L = 1.6; D = 1.5; H = 2.4
    fz = lambda s: H + 0.16 - 0.06 * (s + 0.1) / (D + 0.18)      # fascia top, falling to the back
    if lod == 2:
        bx(A, -L - 0.15, L + 0.15, -0.1, D + 0.08, H, H + 0.14, 'paint', skip='-z -y -x +x')
        poly(A, [(-L, D, 0), (L, D, 0), (L, D, H), (-L, D, H)], 'glass', (0, -1, 0))
        poly(A, [(L, 0.1, 0), (L, D, 0), (L, D, H), (L, 0.1, H)], 'glass', (1, 0, 0))
        poly(A, [(-L, 0.1, 0), (-L, D, 0), (-L, D, H), (-L, 0.1, H)], 'glass', (-1, 0, 0))
        poly(A, [(-L - 0.15, -0.1, H + 0.16), (L + 0.15, -0.1, H + 0.16), (L + 0.15, -0.1, H), (-L - 0.15, -0.1, H)], 'paint', (0, -1, 0))
        return {'main': A}
    for f in (-L + 0.04, L - 0.04):
        for s in (0.1, D - 0.04):
            cbox(A, f - 0.04, f + 0.04, s - 0.04, s + 0.04, 0, H, 'paint', 0.01, lod)
    # fascia frame: four 3 cm boards, 16 cm (front) to 10 cm (back) deep, top following the pitch
    f0, f1, s0, s1 = -L - 0.15, L + 0.15, -0.1, D + 0.08; t = 0.03
    for (a0, a1, b0, b1) in ((f0, f1, s0, s0 + t), (f0, f1, s1 - t, s1), (f0, f0 + t, s0, s1), (f1 - t, f1, s0, s1)):
        q = []
        for (x, y) in ((a0, b0), (a1, b0), (a1, b1), (a0, b1)):
            q += [(x, y, H), (x, y, fz(y))]
        K.hull(A, q, 'paint')
    # roof deck: 4 cm, falls to the back inside the frame, 2 cm below the fascia top
    d = [(f0 + t, s0 + t), (f1 - t, s0 + t), (f1 - t, s1 - t), (f0 + t, s1 - t)]
    K.hull(A, [(x, y, fz(y) - 0.02) for x, y in d] + [(x, y, fz(y) - 0.06) for x, y in d], 'roof')
    # glass (double-sided quads) in frames: back wall in two panes, side panes
    g0, g1 = 0.10, H - 0.03
    poly(A, [(-L + 0.08, D - 0.04, g0), (L - 0.08, D - 0.04, g0), (L - 0.08, D - 0.04, g1), (-L + 0.08, D - 0.04, g1)], 'glass', (0, -1, 0))
    for f in (-L + 0.04, L - 0.04):
        poly(A, [(f, 0.14, g0), (f, D - 0.08, g0), (f, D - 0.08, g1), (f, 0.14, g1)], 'glass', (1 if f > 0 else -1, 0, 0))
    w = 0.04 if lod == 0 else 0.05
    _frame(A, (-L + 0.08, D - 0.04), (L - 0.08, D - 0.04), g0 - 0.02, g1 + 0.02, w, 'paint', (0, -1, 0), mid=[0.5] if lod == 0 else None)
    for f in (-L + 0.04, L - 0.04):
        _frame(A, (f, 0.14), (f, D - 0.08), g0 - 0.02, g1 + 0.02, w, 'paint', (1, 0, 0))
    # bench on the back wall
    bx(A, -1.0, 1.0, D - 0.42, D - 0.08, 0.44, 0.48, 'wood', skip='-z' if lod else '')
    if lod == 0:
        for f in (-0.8, 0.8):
            bx(A, f - 0.02, f + 0.02, D - 0.40, D - 0.08, 0.0, 0.44, 'paint', skip='-z')
        pts = [(L - 0.065, 0.6, 1.0), (L - 0.065, 1.05, 1.0), (L - 0.065, 1.05, 1.62), (L - 0.065, 0.6, 1.62)]
        uv = [face_uv('timetable', x, y) for x, y in ((0.225, -0.31), (-0.225, -0.31), (-0.225, 0.31), (0.225, 0.31))]
        poly(A, pts, 'face', (-1, 0, 0), uv=uv)
        # yellow stripe on the front fascia (generic stop colour)
        poly(A, [(f0 + 0.02, s0 - 0.001, H + 0.05), (f1 - 0.02, s0 - 0.001, H + 0.05), (f1 - 0.02, s0 - 0.001, H + 0.11), (f0 + 0.02, s0 - 0.001, H + 0.11)], 'yellow', (0, -1, 0))
    return {'main': A}


def shelter_red(lod):
    """small red rural cabin (photo 26): f along the road -0.95..0.95, front (road) at s = 0, back at s = 1.25;
    roof with a slight pitch to the back inside a fascia, glazing beads around the panes"""
    A = SAcc(); L, D, H = 0.95, 1.25, 2.20; t = 0.04
    if lod == 2:
        bx(A, -L, L, 0, D, 0, H, 'bred', skip='-z -y')
        poly(A, [(-L, 0, 0), (0.15, 0, 0), (0.15, 0, H), (-L, 0, H)], 'bred', (0, -1, 0))
        bx(A, -L - 0.08, L + 0.08, -0.10, D + 0.08, H, H + 0.13, 'bred', skip='-z')
        return {'main': A}
    sill, head = 0.90, 1.95
    for f, s in ((-L + t, t), (L - t, t), (-L + t, D - t), (L - t, D - t), (0.15, t)):
        cbox(A, f - t, f + t, s - t, s + t, 0, H, 'bred', 0, lod)
    cbox(A, -L, 0.15, 0, t * 1.5, 0, sill, 'bred', 0, lod)
    cbox(A, -L, L, D - t * 1.5, D, 0, sill, 'bred', 0, lod)
    for f in (-L, L - t * 1.5):
        cbox(A, f, f + t * 1.5, 0, D, 0, sill, 'bred', 0, lod)
    cbox(A, -L, L, 0, t * 1.5, head, H, 'bred', 0, lod); cbox(A, -L, L, D - t * 1.5, D, head, H, 'bred', 0, lod)
    for f in (-L, L - t * 1.5):
        cbox(A, f, f + t * 1.5, 0, D, head, H, 'bred', 0, lod)
    g = 0.02
    panes = [((-L + 2 * t, g), (0.15 - t, g), (0, -1, 0)), ((-L + 2 * t, D - g), (L - 2 * t, D - g), (0, 1, 0)),
             ((-L + g, 2 * t), (-L + g, D - 2 * t), (-1, 0, 0)), ((L - g, 2 * t), (L - g, D - 2 * t), (1, 0, 0))]
    for (a, b, n) in panes:
        poly(A, [(a[0], a[1], sill), (b[0], b[1], sill), (b[0], b[1], head), (a[0], a[1], head)], 'glass', n)
        if lod == 0:
            _frame(A, a, b, sill, head, 0.03, 'bred', n)
    # roof: 4 cm fascia all round (front top 2.33, back 2.29), dark deck inside
    f0, f1, s0, s1 = -L - 0.08, L + 0.08, -0.10, D + 0.08
    fz = lambda s: H + 0.13 - 0.04 * (s - s0) / (s1 - s0)
    tt = 0.03
    for (a0, a1, b0, b1) in ((f0, f1, s0, s0 + tt), (f0, f1, s1 - tt, s1), (f0, f0 + tt, s0, s1), (f1 - tt, f1, s0, s1)):
        q = []
        for (x, y) in ((a0, b0), (a1, b0), (a1, b1), (a0, b1)):
            q += [(x, y, H), (x, y, fz(y))]
        K.hull(A, q, 'bred')
    d = [(f0 + tt, s0 + tt), (f1 - tt, s0 + tt), (f1 - tt, s1 - tt), (f0 + tt, s1 - tt)]
    K.hull(A, [(x, y, fz(y) - 0.015) for x, y in d] + [(x, y, H + 0.02) for x, y in d], 'roof')
    poly(A, [(f0, s0, H), (f1, s0, H), (f1, s1, H), (f0, s1, H)], 'bred', (0, 0, -1))
    if lod == 0:
        bx(A, -L + 0.1, L - 0.1, D - 0.40, D - 0.05, 0.44, 0.48, 'wood')
        for f in (-0.6, 0.6):
            bx(A, f - 0.02, f + 0.02, D - 0.38, D - 0.07, 0.0, 0.44, 'paint', skip='-z')
    return {'main': A}


# ---------------------------------------------------------------- robidog (photo 30)
def robidog(lod):
    A = SAcc()
    rr = (0.012, 0.012, 0.0)[lod]; sg = (2, 1, 0)[lod]
    # post 7 cm square
    if lod < 2:
        K.rounded_box(A, (-0.035, -0.035, 0.0), (0.035, 0.035, 0.50), 0.008, 'rgreen', seg=1, caps=(False, True))
    else:
        bx(A, -0.035, 0.035, -0.035, 0.035, 0, 0.50, 'rgreen', skip='-z +z')
    # body: 0.27 deep, 0.38 wide at the bottom to 0.40 at the seal, rounded vertical edges
    z0, zs, zl = 0.48, 0.885, 0.897
    R = lambda Wf, Ws, z: [(f, s, z) for f, s in K.rrect(Wf, Ws, rr, sg)]
    rings = [R(0.255, 0.385, z0), R(0.27, 0.40, z0 + 0.012), R(0.27, 0.41, zs)] if lod < 2 else [R(0.27, 0.40, z0), R(0.27, 0.41, zs)]
    K.loft(A, rings, 'rgreen', caps=(True, False))
    if lod < 2:
        K.loft(A, [R(0.262, 0.402, zs), R(0.262, 0.402, zl + 0.004)], 'black', caps=(False, False))
    # lid: f +-0.15, s +-0.21, 1.10 at the front to 1.13 at the back, drawn as a loft of rounded rectangles
    F, S = 0.15, 0.215
    zt = lambda f: 1.115 - 0.10 * f
    if lod == 0:
        # outer shell: skirt from the seal up, then the sloped top with a chamfered rim
        lr = lambda ins, dz: [(f, s, zt(f) + dz) for f, s in K.rrect(2 * (F - ins), 2 * (S - ins), max(0.014 - ins, 0.002), 2)]
        bot = [(f, s, zl) for f, s in K.rrect(2 * F, 2 * S, 0.014, 2)]
        i0 = len(A.f)
        K.loft(A, [bot, lr(0.0, -0.012), lr(0.010, 0.0)], 'rgreen', caps=(True, True))
        # cut the flat front wall out of the shell and rebuild it around a real 7 cm deep deposit opening
        drop = [i for i in range(i0, len(A.f)) if len(A.f[i][0]) == 4 and all(abs(A.v[j][0] - F) < 1e-6 for j in A.f[i][0]) and min(A.v[j][2] for j in A.f[i][0]) < zl + 1e-6]
        for i in reversed(drop):
            del A.f[i]; del A.uv[i]
        sw, ztop = S - 0.014, zt(F) - 0.012
        hs, h0, h1, d = 0.115, 0.945, 1.055, 0.07
        for q in (((-sw, zl), (sw, zl), (sw, h0), (-sw, h0)), ((-sw, h1), (sw, h1), (sw, ztop), (-sw, ztop)),
                  ((-sw, h0), (-hs, h0), (-hs, h1), (-sw, h1)), ((hs, h0), (sw, h0), (sw, h1), (hs, h1))):
            poly(A, [(F, s_, z_) for s_, z_ in q], 'rgreen', (1, 0, 0))
        for q, n in (([(F, -hs, h0), (F, hs, h0), (F - d, hs, h0), (F - d, -hs, h0)], (0, 0, 1)),
                     ([(F, -hs, h1), (F, hs, h1), (F - d, hs, h1), (F - d, -hs, h1)], (0, 0, -1)),
                     ([(F, -hs, h0), (F - d, -hs, h0), (F - d, -hs, h1), (F, -hs, h1)], (0, 1, 0)),
                     ([(F, hs, h0), (F - d, hs, h0), (F - d, hs, h1), (F, hs, h1)], (0, -1, 0))):
            poly(A, q, 'iron', n)
        poly(A, [(F - d, -hs, h0), (F - d, hs, h0), (F - d, hs, h1), (F - d, -hs, h1)], 'black', (1, 0, 0))
        poly(A, [(F - 0.012, -hs + 0.004, h1 - 0.004), (F - 0.012, hs - 0.004, h1 - 0.004), (F - 0.06, hs - 0.004, h0 + 0.02), (F - 0.06, -hs + 0.004, h0 + 0.02)], 'iron', (1, 0, 0.6))
        poly(A, [(F - 0.012, -hs + 0.004, h1 - 0.004), (F - 0.012, hs - 0.004, h1 - 0.004), (F - 0.06, hs - 0.004, h0 + 0.02), (F - 0.06, -hs + 0.004, h0 + 0.02)], 'iron', (-1, 0, -0.6))
    else:
        bot = [(f, s, zl) for f, s in K.rrect(2 * F, 2 * S, rr, sg)]
        top = [(f, s, zt(f)) for f, s in K.rrect(2 * F, 2 * S, rr, sg)]
        K.loft(A, [bot, top], 'rgreen', caps=(True, True))
        if lod == 1:
            bag = [(-0.05, -S - 0.058, 0.94), (0.05, -S - 0.058, 0.94), (0.055, -S - 0.11, 0.86), (-0.05, -S - 0.10, 0.83)]
            poly(A, bag, 'black', (0, -1, 0.3))
            poly(A, [(F + 0.003, -0.115, 0.945), (F + 0.003, 0.115, 0.945), (F + 0.003, 0.115, 1.055), (F + 0.003, -0.115, 1.055)], 'black', (1, 0, 0))
    # bag dispenser on the -s side: 5 cm box, refill slot on top, bag hanging from its bottom slot
    if lod < 2:
        db = (-0.09, -S - 0.055, 0.93), (0.10, -S + 0.002, zt(0.10) - 0.012)
        K.rounded_box(A, db[0], db[1], 0.01 if lod == 0 else 0.002, 'rgreen', seg=sg or 1, caps=(True, True))
        if lod == 0:
            zz = zt(0.0) - 0.0115
            poly(A, [(-0.06, -S - 0.040, zz), (0.07, -S - 0.040, zz), (0.07, -S - 0.016, zz), (-0.06, -S - 0.016, zz)], 'black', (0, 0, 1))
            poly(A, [(-0.07, -S - 0.0565, 0.935), (0.08, -S - 0.0565, 0.935), (0.08, -S - 0.0565, 0.95), (-0.07, -S - 0.0565, 0.95)], 'black', (0, -1, 0))
            bag = [(-0.05, -S - 0.058, 0.94), (0.05, -S - 0.058, 0.94), (0.055, -S - 0.11, 0.86), (-0.05, -S - 0.10, 0.83)]
            poly(A, bag, 'black', (0, -1, 0.3)); poly(A, bag, 'black', (0, 1, -0.3))
    # dog pictogram (atlas) on the body front
    o = [(-0.19, 0.575), (0.19, 0.575), (0.19, 0.875), (-0.19, 0.875)]
    poly(A, [(0.1365, s, h) for s, h in o], 'face', (1, 0, 0), uv=[face_uv('robidog_front', s, h - 0.575 - 0.25) for s, h in o])
    return {'main': A}


# ---------------------------------------------------------------- village lamp (photo 28)
def _frame_pts(O, tilt, pts):
    c, s = math.cos(tilt), math.sin(tilt)
    return [(w, O[1] - u * c + nn * s, O[2] + u * s + nn * c) for u, w, nn in pts]


def lamp_village(lod):
    """6 m straight pole, short angled neck, flat oval shade 0.64 x 0.32 x 0.08 (tilted 10 deg up): domed top,
    rim lip, recessed flat diffuser underneath (photo 28); sign brackets at 2.2-3.0 m (attach 'signs')"""
    A = SAcc(); H = 6.0
    pole(A, lod, 0.054, 0.054, H, 'galv', cap=False)
    if lod < 2:
        tube(A, [(0, 0, H - 0.05), (0, -0.06, H + 0.06), (0, -0.20, H + 0.10)], 0.030, (8, 5)[lod], 'galv')
    tl = math.radians(10); O = (0.0, -0.19, H + 0.10)
    n = (16, 10, 6)[lod]

    def ring(k, nn, ins=0.0):
        pts = []
        for j in range(n):
            a = 2 * math.pi * j / n
            # pebble plan: 0.64 long (u from the neck), 0.32 wide, a little fuller at the outer end
            pts.append((0.31 + (0.32 * k - ins) * math.cos(a), (0.16 * k - ins) * math.sin(a) * (1 + 0.08 * math.cos(a)), nn))
        return _frame_pts(O, tl, pts)
    apex = lambda nn: _frame_pts(O, tl, [(0.31, 0.0, nn)])
    if lod == 0:
        # underside: diffuser recessed 1 cm inside a rim lip, then the rim, then a low domed top
        rings = [apex(-0.013), ring(0.80, -0.012), ring(0.815, -0.022), ring(0.94, -0.024), ring(0.98, -0.014), ring(1.0, 0.0),
                 ring(0.985, 0.018), ring(0.90, 0.036), ring(0.68, 0.050), ring(0.35, 0.056), apex(0.057)]
        mats = ['lamp', 'lgrey', 'lgrey', 'lgrey', 'lgrey', 'lgrey', 'lgrey', 'lgrey', 'lgrey', 'lgrey']
    elif lod == 1:
        rings = [apex(-0.013), ring(0.80, -0.022), ring(1.0, 0.0), ring(0.90, 0.036), ring(0.45, 0.055), apex(0.057)]
        mats = ['lamp', 'lgrey', 'lgrey', 'lgrey', 'lgrey']
    else:
        rings = [apex(-0.02), ring(1.0, 0.0), apex(0.057)]
        mats = ['lamp', 'lgrey']
    K.loft(A, rings, 'lgrey', mats=mats)
    return {'main': A}
