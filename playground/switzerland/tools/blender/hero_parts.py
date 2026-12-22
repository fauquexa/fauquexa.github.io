"""Hero street parts (2026-12-17): hydrants, letterboxes, steel bins, signal heads, lamp heads, Robidog, bus stop.
Modelled from the measured specs in tools/blender/hero_specs/*.json (dimensions and ratios taken from Alain's photos)
with the kitlib hero method: lofts from measured profiles (K.lathe / K.sweep / K.rounded_box / K.loft), real recesses,
K.bevel_acc on boxy sub-assemblies; the build then runs K.finish (weld + face-weighted normals), the AO bake and
K.edge_light. Same part names, nodes, frames and attach points as before: build_street_kit.py calls install(globals()).

Frame (point parts): x = f (front, toward the traffic it addresses), y = s, z = h. Metres.
"""
import math

import numpy as np

import kitlib as K

HERO = ['hydrant_classic', 'hydrant_blue', 'hydrant_dark', 'letterbox', 'letterbox_tall', 'bin_steel', 'bin_steel_slim',
        'robidog', 'bus_stop', 'bus_stop_blue', 'signal_pole', 'signal_ped', 'signal_mast', 'lamp_led', 'lamp_village',
        'lamp_box']
_NEED = ['SAcc', 'poly', 'bx', 'cbox', 'cyl', 'pole', 'tube', 'ngon', 'FACE', 'face_uv', 'SYMBOLS', 'hyd_plate', 'plate',
         '_rot_acc']
TOL = (0.0, 0.008, 0.08)      # profile simplification per LOD (Douglas-Peucker, metres)


def install(ns):
    """take the helpers from build_street_kit and replace the hero builders there (PARTS keep their contract data)"""
    globals().update({k: ns[k] for k in _NEED})
    ns['signal_head'] = signal_head; ns['push_button'] = push_button; ns['acoustic_dome'] = acoustic_dome
    P = ns['PARTS']
    for name, fn in (('hydrant_classic', hydrant_classic), ('hydrant_blue', hydrant_blue), ('hydrant_dark', hydrant_dark),
                     ('letterbox', letterbox), ('letterbox_tall', letterbox_tall), ('bin_steel', bin_steel),
                     ('bin_steel_slim', bin_steel_slim), ('robidog', robidog), ('bus_stop', bus_stop('post')),
                     ('bus_stop_blue', bus_stop('blue')), ('signal_pole', signal_pole), ('signal_ped', signal_ped),
                     ('lamp_led', lamp_led), ('lamp_village', lamp_village), ('lamp_box', lamp_box)):
        P[name]['build'] = fn
    for name in HERO:
        P[name]['hero'] = True
        if name in NOTES:
            P[name]['note'] = NOTES[name]


NOTES = {
    'letterbox': 'post box on a galvanised pole Ø 100 mm (photo 18): yellow box 0.47 x 0.56 x 0.27, crowned top, raised bezel with slot flap, info panel and sloped lip; no wordmark; slot faces +f',
    'letterbox_tall': 'freestanding post box 0.60 (0.55 at the foot) x 1.17 x 0.34 on a recessed dark plinth (photo 19); no wordmark',
    'hydrant_classic': 'pillar hydrant 0.93 m (photo 20): galvanised foot ring, grey body widening to the head, yellow band, red domed cap, two capped side outlets at 0.60 m, low outlet, red number plate facing +f (= the road)',
    'hydrant_blue': 'modern blue hydrant 1.10 m (photo 21): cylindrical foot, body leaning back and bending forward, silver outlet disc and number plate toward +f, brass nut with green cap',
    'hydrant_dark': 'modern anthracite hydrant 0.95 m (photo 22): foot ring, slim waist, cylindrical head, two light grey outlet caps at +-55 deg, red number plate toward +f',
    'bin_steel': 'DEFAULT village / town bin (photos 31, 33): brushed stainless D section 0.46 x 0.40 x 1.05 m, top falling 4 cm to the front, recessed anthracite base ring, seam, two recessed dark slots facing +f',
    'bin_steel_slim': 'slim round stainless bin Ø 0.30 x 1.0 m (photo 32), narrow top band, two recessed slots facing +f',
    'robidog': 'dog-waste bin 1.13 m (photo 30): square post, hopper body 0.40 x 0.27, wider lid with sloped top and an opening in its front, bag slot on the -s side, dog pictogram (no wordmark); front +f',
    'signal_ped': '2.85 m light grey pedestrian pole: 3-aspect head with figures facing +f (no backboard, hoods), lens centres 2.19 / 2.44 / 2.69 m, yellow push-button box at 1.05 m, yellow dome on top',
}


def banded(A, bands, n, lod, origin=(0, 0, 0), axis=(0, 0, 1), phase=None):
    """lathe of colour bands [(mat, [(r, t), ...])]: each band's profile is simplified for the LOD on its own, so the
    band limits (the colour areas) stay where they are at every LOD"""
    prof = []; mats = []
    for mat, pts in bands:
        pts = K.simplify(pts, TOL[lod])
        for p in pts:
            if prof and abs(prof[-1][0] - p[0]) < 1e-6 and abs(prof[-1][1] - p[1]) < 1e-6:
                continue
            if prof:
                mats.append(mat)
            prof.append(p)
    K.lathe(A, prof, n, bands[0][0], origin=origin, axis=axis, mats=mats)


def circle(n, r=1.0, ph=None):
    ph = math.pi / n if ph is None else ph
    return [(r * math.cos(ph + 2 * math.pi * k / n), r * math.sin(ph + 2 * math.pi * k / n)) for k in range(n)]


# ---------------------------------------------------------------- hydrants (photos 20, 21, 22)
def hydrant_classic(lod):
    """classic pillar hydrant 0.93 m (photo 20): galvanised foot ring, grey body with a waist that widens to the head,
    yellow band, red domed cap with a nut, two capped side outlets at 0.60 m, a small low outlet, number plate"""
    A = SAcc(); n = (12, 7, 4)[lod]
    banded(A, [
        ('galv', [(0.130, 0.0), (0.130, 0.105), (0.122, 0.118)]),
        ('grey', [(0.104, 0.122), (0.097, 0.16), (0.092, 0.24), (0.093, 0.34), (0.102, 0.50), (0.122, 0.64), (0.134, 0.695)]),
        ('yellow', [(0.138, 0.70), (0.138, 0.80), (0.133, 0.815)]),
        ('red', [(0.124, 0.818), (0.122, 0.868), (0.108, 0.893), (0.06, 0.905), (0.0, 0.906)]),
    ], n, lod)
    m = (8, 5, 3)[lod]
    for sg in (-1, 1):
        ax = (math.cos(math.radians(65)), sg * math.sin(math.radians(65)), 0.0)
        banded(A, [('grey', [(0.058, 0.07), (0.058, 0.155)]),
                   ('iron', [(0.066, 0.155), (0.066, 0.19), (0.05, 0.203), (0.0, 0.203)])], m, lod, origin=(0, 0, 0.60), axis=ax)
    if lod == 0:
        ax = (math.cos(math.radians(55)), math.sin(math.radians(55)), 0.0)
        banded(A, [('grey', [(0.038, 0.07), (0.038, 0.14)]), ('iron', [(0.046, 0.14), (0.046, 0.168), (0.0, 0.17)])],
               6, lod, origin=(0, 0, 0.22), axis=ax)
    if lod < 2:
        K.lathe(A, [(0.02, 0.9), (0.02, 0.93), (0.0, 0.93)], 6, 'red')
    hyd_plate(A, lod, 'hydno_red', 0.1395, 0.75)
    return {'main': A}


def hydrant_blue(lod):
    """modern blue hydrant 1.10 m (photo 21): cylindrical foot, black seam, body that leans back and bends forward,
    silver outlet disc on the end of the bend, brass valve nut with a green cap on top, red number plate"""
    A = SAcc(); n = (12, 7, 4)[lod]
    banded(A, [('blue', [(0.128, 0.0), (0.130, 0.012), (0.130, 0.335)]), ('iron', [(0.124, 0.337), (0.124, 0.352)]),
               ('blue', [(0.128, 0.355)])], n, lod)
    sp = [(0.0, 0, 0.345), (0.0, 0, 0.40), (-0.012, 0, 0.50), (-0.025, 0, 0.60), (-0.025, 0, 0.70), (-0.005, 0, 0.80), (0.04, 0, 0.89),
          (0.10, 0, 0.945), (0.155, 0, 0.965)]
    rr = [0.128, 0.126, 0.119, 0.113, 0.110, 0.110, 0.112, 0.108, 0.098]
    keep = (list(range(9)), [0, 1, 3, 5, 6, 8], [0, 1, 4, 6, 8])[lod]
    K.sweep(A, circle(n), [sp[i] for i in keep], 'blue', scales=[rr[i] for i in keep], caps=(False, True))
    T = (0.94, 0.0, 0.342)
    banded(A, [('blue', [(0.10, 0.0), (0.10, 0.012)]), ('galv', [(0.092, 0.012), (0.092, 0.05), (0.077, 0.062), (0.032, 0.064)]),
               ('iron', [(0.032, 0.066), (0.0, 0.066)])], (10, 6, 4)[lod], lod, origin=sp[-1], axis=T)
    banded(A, [('brass', [(0.034, 0.0), (0.034, 0.09), (0.026, 0.10)]),
               ('green', [(0.02, 0.10), (0.02, 0.15), (0.012, 0.16), (0.0, 0.16)])], (6, 6, 3)[lod], lod, origin=(-0.035, 0, 0.95))
    hyd_plate(A, lod, 'hydno_red', 0.091, 0.60, w=0.08)
    return {'main': A}


def hydrant_dark(lod):
    """modern anthracite hydrant 0.95 m (photo 22): foot ring, slim waist widening to a cylindrical head with a lid
    seam, two big light-grey outlet caps (yellow centre) angled forward, red number plate between them"""
    A = SAcc(); n = (12, 7, 4)[lod]
    banded(A, [('paint', [(0.140, 0.0), (0.142, 0.012), (0.142, 0.095), (0.132, 0.108), (0.10, 0.112), (0.095, 0.135),
                          (0.097, 0.25), (0.108, 0.42), (0.124, 0.56), (0.133, 0.63), (0.133, 0.825)]),
               ('iron', [(0.129, 0.832), (0.129, 0.84)]),
               ('paint', [(0.133, 0.846), (0.128, 0.915), (0.112, 0.94), (0.0, 0.948)])], n, lod)
    m = (8, 6, 3)[lod]
    for sg in (-1, 1):
        a = math.radians(55); d = math.radians(8)
        ax = (math.cos(a) * math.cos(d), sg * math.sin(a) * math.cos(d), -math.sin(d))
        banded(A, [('paint', [(0.075, 0.07), (0.094, 0.175)]),
                   ('lgrey', [(0.099, 0.177), (0.099, 0.235), (0.088, 0.25), (0.034, 0.252)]),
                   ('yellow', [(0.032, 0.254), (0.028, 0.262), (0.0, 0.262)])], m, lod, origin=(0, 0, 0.655), axis=ax)
    if lod == 0:
        K.rounded_box(A, (0.10, -0.02, 0.865), (0.138, 0.02, 0.915), 0.006, 'yellow', seg=1, axis=0)
    hyd_plate(A, lod, 'hydno_red', 0.136, 0.77, w=0.085)
    return {'main': A}


# ---------------------------------------------------------------- letterboxes (photos 18, 19)
def box_outline(W, Wb, H, rt, rb, cr, bb, lod, s0=0.0, h0=0.0):
    """front outline (s, h), ccw seen from +f... crowned top (rise cr), bowed bottom (bb), small top / large bottom radii"""
    ns = (3, 1, 0)[lod]
    pts = []
    if bb > 0 and lod == 0:
        pts += [(-Wb / 4, -0.75 * bb)]
    if bb > 0 and lod < 2:
        pts += [(0.0, -bb)]
    if bb > 0 and lod == 0:
        pts += [(Wb / 4, -0.75 * bb)]

    def corner(cs, ch, r, a0):
        if ns == 0:
            return [(cs + r * (1 if math.cos(math.radians(a0 + 45)) > 0 else -1), ch + r * (1 if math.sin(math.radians(a0 + 45)) > 0 else -1))]
        return [(cs + r * math.cos(math.radians(a0 + 90 * k / ns)), ch + r * math.sin(math.radians(a0 + 90 * k / ns))) for k in range(ns + 1)]
    pts += corner(Wb / 2 - rb, rb, rb, -90) + corner(W / 2 - rt, H - rt, rt, 0)
    if cr > 0 and lod == 0:
        pts += [(W / 4, H + 0.75 * cr)]
    if cr > 0 and lod < 2:
        pts += [(0.0, H + cr)]
    if cr > 0 and lod == 0:
        pts += [(-W / 4, H + 0.75 * cr)]
    pts += corner(-W / 2 + rt, H - rt, rt, 90) + corner(-Wb / 2 + rb, rb, rb, 180)
    return [(s0 + s, h0 + h) for s, h in pts]


def _inset(o, ins):
    s = [p[0] for p in o]; h = [p[1] for p in o]
    cs = (min(s) + max(s)) / 2; ch = (min(h) + max(h)) / 2; ws = max(s) - min(s); wh = max(h) - min(h)
    return [(cs + (p[0] - cs) * (1 - 2 * ins / ws), ch + (p[1] - ch) * (1 - 2 * ins / wh)) for p in o]


def post_box(A, lod, W, Wb, H, D, f0, h0, cr, bez, flap, panel, lock):
    """yellow post box: body with a crowned top and big bottom radii, a raised bezel with a recessed field that holds
    the slot flap (own slab, dark slot under it), the white info panel and the sloped lower lip; lock disc.
    bez / flap / panel: (top, bottom) as fractions of H from the top; lock: (fraction from top, s)"""
    f1 = f0 + D
    o = box_outline(W, Wb, H, 0.02, 0.055, cr, 0.008, lod, 0.0, h0)
    R = lambda oo, f: [(f, s, h) for s, h in oo]
    if lod == 0:
        rings = [R(_inset(o, 0.006), f0), R(o, f0 + 0.006), R(o, f1 - 0.018), R(_inset(o, 0.008), f1 - 0.005), R(_inset(o, 0.018), f1)]
    else:
        rings = [R(o, f0), R(o, f1)]
    K.loft(A, rings, 'pyellow')
    top = h0 + H
    bh1, bh0 = top - bez[0] * H, top - bez[1] * H
    bw = W * 0.87
    ph1, ph0 = top - panel[0] * H, top - panel[1] * H
    pw = bw - 0.10
    FW, FH = FACE['post_front']
    uvr = lambda x, y: face_uv('post_front', -0.189 + (x + pw / 2) / pw * 0.387, -0.006 + (y - ph0) / (ph1 - ph0) * 0.17)
    if lod == 2:
        poly(A, [(f1 + 0.002, s, h) for s, h in ((-pw / 2, ph0), (pw / 2, ph0), (pw / 2, ph1), (-pw / 2, ph1))], 'face', (1, 0, 0),
             uv=[uvr(-pw / 2, ph0), uvr(pw / 2, ph0), uvr(pw / 2, ph1), uvr(-pw / 2, ph1)])
        return
    bo = box_outline(bw, bw, bh1 - bh0, 0.018, 0.05, 0.0, 0.012 if lod == 0 else 0.0, lod, 0.0, bh0)
    if lod == 0:
        K.loft(A, [R(bo, f1), R(_inset(bo, 0.006), f1 + 0.02), R(_inset(bo, 0.024), f1 + 0.02), R(_inset(bo, 0.029), f1 + 0.004)],
               'pyellow', caps=(False, True))
    else:
        K.loft(A, [R(bo, f1), R(_inset(bo, 0.006), f1 + 0.02)], 'pyellow', caps=(False, True))
    fr = f1 + (0.004 if lod == 0 else 0.02)
    fh1, fh0 = top - flap[0] * H, top - flap[1] * H
    fw = bw - 0.12
    K.rounded_box(A, (fr, -fw / 2, fh0), (fr + 0.024, fw / 2, fh1), 0.008, 'pyellow', seg=1 if lod == 0 else 0, axis=0,
                  chamfer=(False, lod == 0), caps=(False, True))
    poly(A, [(fr + 0.0006, -fw / 2, fh0 - 0.014), (fr + 0.0006, fw / 2, fh0 - 0.014), (fr + 0.0006, fw / 2, fh0), (fr + 0.0006, -fw / 2, fh0)],
         'iron', (1, 0, 0))
    poly(A, [(fr + 0.0012, s, h) for s, h in ((-pw / 2, ph0), (pw / 2, ph0), (pw / 2, ph1), (-pw / 2, ph1))], 'face', (1, 0, 0),
         uv=[uvr(-pw / 2, ph0), uvr(pw / 2, ph0), uvr(pw / 2, ph1), uvr(-pw / 2, ph1)])
    if lod == 0:
        a = bw / 2 - 0.034      # sloped lower lip: from the panel foot (deep) out to the bezel rim
        K.hull(A, [(fr, sg * a, ph0 - 0.008) for sg in (-1, 1)] + [(fr, sg * a, bh0 + 0.03) for sg in (-1, 1)] +
               [(f1 + 0.02, sg * a * 0.97, bh0 + 0.034) for sg in (-1, 1)], 'pyellow')
        K.lathe(A, [(0.013, 0.0), (0.013, 0.004), (0.009, 0.006), (0.0, 0.006)], 8, 'galv', origin=(f1, lock[1], top - lock[0] * H), axis=(1, 0, 0))


def letterbox(lod):
    """pole-mounted post box (photo 18): 0.47 x 0.56 x 0.27 on a galvanised pole Ø 100 mm with two clamp bands"""
    A = SAcc(); h0 = 0.93; H = 0.55
    pole(A, lod, 0.05, 0.05, 1.62, 'galv', cap=True)
    if lod < 2:
        for h in (h0 + 0.12, h0 + 0.43):
            K.lathe(A, [(0.056, h - 0.018), (0.056, h + 0.018)], (10, 6)[lod], 'grey')
            bx(A, 0.03, 0.062, -0.05, 0.05, h - 0.018, h + 0.018, 'grey', skip='-x +x')
    post_box(A, lod, 0.47, 0.46, H, 0.27, 0.062, h0, 0.012, (0.09, 0.72), (0.16, 0.30), (0.34, 0.60), (0.81, -0.165))
    return {'main': A}


def letterbox_tall(lod):
    """freestanding post box (photo 19): 0.60 (0.55 at the foot) x 1.17 x 0.34, recessed dark plinth"""
    A = SAcc()
    if lod < 2:
        bx(A, -0.14, 0.14, -0.24, 0.24, 0, 0.035, 'paint', skip='-z +z')
    post_box(A, lod, 0.60, 0.55, 1.15, 0.34, -0.17, 0.03, 0.016, (0.034, 0.424), (0.093, 0.178), (0.20, 0.35), (0.52, -0.235))
    return {'main': A}


# ---------------------------------------------------------------- stainless bins (photos 31, 32, 33)
def dshape(R, depth, n_arc, rc=0.04, nc=2):
    """D section (f, s), ccw: flat back at f = -depth / 2 with rounded back corners, semicircular front of radius R"""
    fb = -depth / 2; fc = depth / 2 - R
    pts = [(fc + R * math.cos(a), R * math.sin(a)) for a in np.linspace(-math.pi / 2, math.pi / 2, n_arc + 1)]
    if nc:
        pts += [(fb + rc + rc * math.cos(a), R - rc + rc * math.sin(a)) for a in np.linspace(math.pi / 2, math.pi, nc + 1)]
        pts += [(fb + rc + rc * math.cos(a), -R + rc + rc * math.sin(a)) for a in np.linspace(math.pi, 1.5 * math.pi, nc + 1)]
    else:
        pts += [(fb, R), (fb, -R)]
    return pts


def steel_bin(lod, sec, H, base_h, base_k, seam, slot_top, slot_body, slope, slot_half):
    """brushed stainless bin: recessed dark base ring, body, seam groove, separate top band, two real recessed slots
    (one in the top band, one right under the seam), chamfered top rim; the top can fall toward the front (slope)"""
    A = SAcc(); m = len(sec)
    fmin = min(p[0] for p in sec); fmax = max(p[0] for p in sec)
    cx = 0.0

    def Z(h, f):
        return h - slope * (f - fmin) * min(1.0, max(0.0, (h - seam[0]) / (H - seam[0])))

    def ring(h, k):
        return [(p[0] * k, p[1] * k, Z(h, p[0] * k)) for p in sec]
    inslot = [abs(math.atan2((sec[i][1] + sec[(i + 1) % m][1]) / 2, (sec[i][0] + sec[(i + 1) % m][0]) / 2 - (fmax - max(abs(p[1]) for p in sec)))) < slot_half
              and (sec[i][0] + sec[(i + 1) % m][0]) / 2 > fmax - max(abs(p[1]) for p in sec) for i in range(m)]
    # levels: (h, scale); bands between them: (material, slot?)
    if lod == 0:
        lv = [(0.0, base_k), (base_h, base_k), (base_h + 0.004, 1.0), (slot_body[0], 1.0), (slot_body[1], 1.0), (seam[0], 1.0),
              (seam[0] + 0.001, 0.985), (seam[1] - 0.001, 0.985), (seam[1], 1.0), (slot_top[0], 1.0), (slot_top[1], 1.0), (H - 0.012, 1.0), (H, 0.975)]
        bd = [('paint', 0), ('paint', 0), ('steel', 0), ('steel', 1), ('steel', 0), ('iron', 0), ('iron', 0), ('iron', 0), ('steel', 0),
              ('steel', 1), ('steel', 0), ('steel', 0)]
    elif lod == 1:
        lv = [(0.0, base_k), (base_h, base_k), (base_h + 0.004, 1.0), (slot_body[0], 1.0), (slot_body[1], 1.0), (slot_top[0], 1.0), (slot_top[1], 1.0), (H, 1.0)]
        bd = [('paint', 0), ('paint', 0), ('steel', 0), ('steel', 2), ('steel', 0), ('steel', 2), ('steel', 0)]
    else:
        lv = [(0.0, base_k), (base_h, 1.0), (H, 1.0)]
        bd = [('paint', 0), ('steel', 0)]
    rings = [ring(h, k) for h, k in lv]
    kin = 0.86
    for j, (mat, sl) in enumerate(bd):
        a, b = rings[j], rings[j + 1]
        for i in range(m):
            k = (i + 1) % m
            nr = ((sec[i][0] + sec[k][0]) / 2, (sec[i][1] + sec[k][1]) / 2, 0.0)
            if lv[j + 1][1] != lv[j][1]:
                nr = (nr[0], nr[1], 0.5 * (1 if lv[j + 1][1] < lv[j][1] else -1))
            if sl and inslot[i]:
                if sl == 2:
                    poly(A, [a[i], a[k], b[k], b[i]], 'iron', nr); continue
                ai, ak, bi, bk = [(p[0] * kin, p[1] * kin, p[2]) for p in (a[i], a[k], b[i], b[k])]
                poly(A, [ai, ak, bk, bi], 'iron', nr)
                poly(A, [a[i], a[k], ak, ai], 'iron', (0, 0, 1))
                poly(A, [b[i], b[k], bk, bi], 'iron', (0, 0, -1))
                if not inslot[(i - 1) % m]:
                    poly(A, [a[i], ai, bi, b[i]], 'iron', (sec[k][0] - sec[i][0], sec[k][1] - sec[i][1], 0))
                if not inslot[k]:
                    poly(A, [a[k], ak, bk, b[k]], 'iron', (sec[i][0] - sec[k][0], sec[i][1] - sec[k][1], 0))
            else:
                poly(A, [a[i], a[k], b[k], b[i]], mat, nr)
    poly(A, rings[-1], 'steel', (0, 0, 1))
    return {'main': A}


def bin_steel(lod):
    """default village / town bin (photos 31, 33): D section 0.46 x 0.40, 1.05 m, top falling 4 cm to the front"""
    H = 1.05
    sec = dshape(0.23, 0.40, (12, 6, 3)[lod], nc=(2, 1, 0)[lod])
    return steel_bin(lod, sec, H, 0.085, 0.93, (H - 0.205, H - 0.195), (H - 0.15, H - 0.075), (H - 0.345, H - 0.235), 0.10, math.radians(40))


def bin_steel_slim(lod):
    """slim round bin (photo 32): Ø 0.30, 1.0 m, narrow top band"""
    H = 1.0; n = (14, 8, 5)[lod]
    sec = [(0.15 * math.cos(math.pi / n + 2 * math.pi * k / n), 0.15 * math.sin(math.pi / n + 2 * math.pi * k / n)) for k in range(n)]
    return steel_bin(lod, sec, H, 0.05, 0.95, (H - 0.135, H - 0.125), (H - 0.10, H - 0.045), (H - 0.235, H - 0.16), 0.0, math.radians(48))


# ---------------------------------------------------------------- Robidog (photo 30)
def robidog(lod):
    """dog-waste bin (photo 30): square post, straight body, wider lid with a sloped top and a real opening in its
    front, black seam between lid and body, bag slot with a bag on the left side, dog pictogram (no wordmark)"""
    A = SAcc(); B = SAcc()
    bx(A, -0.035, 0.035, -0.035, 0.035, 0, 0.50, 'rgreen', skip='-z +z')
    z0, zs, zl = 0.48, 0.885, 0.897
    R = lambda Wf, Ws, z: [(f, s, z) for f, s in K.rrect(Wf, Ws, 0.012, (1, 0, 0)[lod])]
    if lod < 2:
        K.loft(A, [R(0.25, 0.38, z0), R(0.27, 0.40, z0 + 0.012), R(0.27, 0.40, zs)], 'rgreen', caps=(True, False))
        K.loft(A, [R(0.262, 0.392, zs), R(0.262, 0.392, zl)], 'iron', caps=(False, False))
    else:
        K.loft(A, [R(0.27, 0.40, z0), R(0.27, 0.40, zl)], 'rgreen', caps=(True, False))
    # lid: f +-0.145, s +-0.21, top falls from 1.13 (back) to 1.09 (front)
    F, S = 0.145, 0.21
    zt = lambda f: 1.11 - 0.138 * f
    hs, h0, h1 = 0.12, 0.94, 1.05
    if lod == 0:
        for (s0, s1, a0, a1) in ((-S, -hs, zl, zt(F)), (hs, S, zl, zt(F)), (-hs, hs, zl, h0), (-hs, hs, h1, zt(F))):
            poly(B, [(F, s0, a0), (F, s1, a0), (F, s1, a1), (F, s0, a1)], 'rgreen', (1, 0, 0))
        d = 0.05
        poly(B, [(F - d, -hs, h0), (F - d, hs, h0), (F - d, hs, h1), (F - d, -hs, h1)], 'iron', (1, 0, 0))
        poly(B, [(F, -hs, h0), (F, hs, h0), (F - d, hs, h0), (F - d, -hs, h0)], 'iron', (0, 0, 1))
        poly(B, [(F, -hs, h1), (F, hs, h1), (F - d, hs, h1), (F - d, -hs, h1)], 'iron', (0, 0, -1))
        for sg in (-1, 1):
            poly(B, [(F, sg * hs, h0), (F - d, sg * hs, h0), (F - d, sg * hs, h1), (F, sg * hs, h1)], 'iron', (0, -sg, 0))
    else:
        poly(B, [(F, -S, zl), (F, S, zl), (F, S, zt(F)), (F, -S, zt(F))], 'rgreen', (1, 0, 0))
        if lod == 1:
            poly(A, [(F + 0.002, -hs, h0), (F + 0.002, hs, h0), (F + 0.002, hs, h1), (F + 0.002, -hs, h1)], 'iron', (1, 0, 0))
    poly(B, [(-F, -S, zl), (-F, S, zl), (-F, S, zt(-F)), (-F, -S, zt(-F))], 'rgreen', (-1, 0, 0))
    for sg in (-1, 1):
        poly(B, [(-F, sg * S, zl), (F, sg * S, zl), (F, sg * S, zt(F)), (-F, sg * S, zt(-F))], 'rgreen', (0, sg, 0))
    poly(B, [(-F, -S, zt(-F)), (F, -S, zt(F)), (F, S, zt(F)), (-F, S, zt(-F))], 'rgreen', (0, 0, 1))
    if lod < 2:
        poly(B, [(-F, -S, zl), (F, -S, zl), (F, S, zl), (-F, S, zl)], 'rgreen', (0, 0, -1))
    if lod == 0:
        K.bevel_acc(B, 0.008)
    A.extend(B)
    FW, FH = FACE['robidog_front']
    o = [(-0.19, 0.575), (0.19, 0.575), (0.19, 0.875), (-0.19, 0.875)]
    poly(A, [(0.1355, s, h) for s, h in o], 'face', (1, 0, 0), uv=[face_uv('robidog_front', s, h - 0.575 - 0.25) for s, h in o])
    if lod == 0:   # bag slot on the left side with a bag hanging out
        poly(A, [(-0.05, -S - 0.001, 0.93), (0.05, -S - 0.001, 0.93), (0.05, -S - 0.001, 0.95), (-0.05, -S - 0.001, 0.95)], 'iron', (0, -1, 0))
        for nr in ((0, -1, 0.3), (0, 1, -0.3)):
            poly(A, [(-0.04, -S - 0.002, 0.94), (0.04, -S - 0.002, 0.94), (0.045, -S - 0.05, 0.84), (-0.045, -S - 0.05, 0.84)], 'iron', nr)
    return {'main': A}


# ---------------------------------------------------------------- bus stop (photos 15, 16)
def bus_stop(variant):
    cellname = 'busstop' if variant == 'post' else 'busstop_blue'

    def build(lod):
        P = SAcc(); T = SAcc()
        W, H = FACE[cellname]
        hb = 2.25; s_out = -(W + 0.10)
        r = 0.030; n = (10, 6, 3)[lod]
        top = hb + H + 0.09; rb = 0.11
        if lod < 2:
            nb = 5 if lod == 0 else 2
            path = [(0, 0, 0.0), (0, 0, top - rb)] + [(0, -rb + rb * math.cos(a), top - rb + rb * math.sin(a)) for a in np.linspace(0, math.pi / 2, nb + 1)[1:]]
            path += [(0, s_out + rb, top)] + [(0, s_out + rb - rb * math.sin(a), top - rb + rb * math.cos(a)) for a in np.linspace(0, math.pi / 2, nb + 1)[1:]]
            path += [(0, s_out, hb - 0.06)]
            tube(P, path, r, n, 'steel', caps=True)
        else:
            poly(P, [(0, -0.03, 0), (0, 0.03, 0), (0, 0.03, top), (0, -0.03, top)], 'steel', (1, 0, 0))
            poly(P, [(0, s_out, top - 0.03), (0, 0, top - 0.03), (0, 0, top + 0.03), (0, s_out, top + 0.03)], 'steel', (1, 0, 0))
            poly(P, [(0, s_out - 0.03, hb - 0.06), (0, s_out + 0.03, hb - 0.06), (0, s_out + 0.03, top), (0, s_out - 0.03, top)], 'steel', (1, 0, 0))
        o = [(-W / 2, -H / 2), (W / 2, -H / 2), (W / 2, H / 2), (-W / 2, H / 2)]
        plate(P, lod, cellname, o, 0.012, hb + H / 2, s_out / 2, thick=0.024, back_name=cellname, rim_mat='steel')
        if lod == 0:   # ground sleeve, welded tabs that carry the plate between the two legs
            K.lathe(P, [(0.046, 0.0), (0.046, 0.05), (0.031, 0.062)], n, 'steel')
            for s0, s1 in ((-0.055, -0.022), (s_out + 0.022, s_out + 0.055)):
                for h in (hb + 0.07, hb + H - 0.07):
                    bx(P, -0.004, 0.004, s0, s1, h - 0.03, h + 0.03, 'steel', skip='-y +y')
        # timetable case lower on the pole, facing +s (the waiting side): framed case with an inset printed face
        s0 = 0.035; fm = 'pyellow' if variant == 'post' else 'lgrey'
        if lod < 2:
            K.rounded_box(T, (-0.25, s0, 0.95), (0.25, s0 + 0.05, 1.65), 0.03, fm, seg=(2, 1)[lod], axis=1, c=0.01,
                          chamfer=(False, lod == 0), caps=(True, True))
        pts = [(0.215, s0 + 0.051, 0.985), (-0.215, s0 + 0.051, 0.985), (-0.215, s0 + 0.051, 1.615), (0.215, s0 + 0.051, 1.615)]
        uv = [face_uv('timetable', x, y) for x, y in ((-0.225, -0.31), (0.225, -0.31), (0.225, 0.31), (-0.225, 0.31))]
        poly(T, pts, 'face', (0, 1, 0), uv=uv)
        if lod == 0:
            for h in (1.08, 1.52):
                bx(T, -0.04, 0.04, 0.0, s0, h - 0.03, h + 0.03, 'steel', skip='-y +y')
        return {'post': P, 'timetable': T}
    return build


# ---------------------------------------------------------------- traffic signals (photos 23, 24, 25)
def signal_head(A, lod, f0, s0, hb, n=3, lens=0.10, cols=('lens_r', 'lens_y', 'lens_g'), arrows=None, figures=None, board=True):
    """signal head, lenses facing +f at f0 + 0.004. Rounded black housing (one module of 0.30 / 0.25 m per aspect), a
    long hood over every lens (longest on top, cut back toward the bottom), and behind the hoods a black backboard
    with rounded corners and a white edge (vehicle heads). Lens centres: hb + 0.12 + pitch * k (as kit.json attach)."""
    P = 0.30 if lens >= 0.095 else 0.25
    W = 2 * lens + 0.07; D = 0.17
    h0 = hb - 0.03; Ht = n * P
    fb = f0 - 0.035
    if board:
        Wb, Hb = W + 0.24, Ht + 0.20
        o = K.rrect(Wb, Hb, 0.07, (3, 1, 0)[lod], s0, h0 + Ht / 2)
        i_ = K.rrect(Wb - 0.08, Hb - 0.08, 0.035, (3, 1, 0)[lod], s0, h0 + Ht / 2)
        for k in range(len(o)):
            j = (k + 1) % len(o)
            poly(A, [(fb, *o[k]), (fb, *o[j]), (fb, *i_[j]), (fb, *i_[k])], 'white', (1, 0, 0))
            if lod == 0:
                poly(A, [(fb, *o[k]), (fb, *o[j]), (fb - 0.012, *o[j]), (fb - 0.012, *o[k])], 'white', (0, o[k][0] + o[j][0] - 2 * s0, o[k][1] + o[j][1] - 2 * h0 - Ht))
        poly(A, [(fb, *p) for p in i_], 'black', (1, 0, 0))
        if lod < 2:
            poly(A, [(fb - 0.012, *p) for p in o], 'lgrey', (-1, 0, 0))
    if lod == 2:
        poly(A, [(f0, s0 - W / 2, h0), (f0, s0 + W / 2, h0), (f0, s0 + W / 2, h0 + Ht), (f0, s0 - W / 2, h0 + Ht)], 'black', (1, 0, 0))
        for sg in (-1, 1):
            poly(A, [(f0 - D, s0 + sg * W / 2, h0), (f0, s0 + sg * W / 2, h0), (f0, s0 + sg * W / 2, h0 + Ht), (f0 - D, s0 + sg * W / 2, h0 + Ht)], 'black', (0, sg, 0))
        ht = h0 + Ht - P / 2 + lens + 0.022       # top hood as one quad: same outline as LOD0
        poly(A, [(f0, s0 - W / 2, ht), (f0, s0 + W / 2, ht), (f0 + 0.24, s0 + W / 2, ht), (f0 + 0.24, s0 - W / 2, ht)], 'black', (0, 0, 1))
        return
    K.rounded_box(A, (f0 - D, s0 - W / 2, h0), (f0, s0 + W / 2, h0 + Ht), 0.035, 'black', seg=(2, 1)[lod], axis=2, c=0.012,
                  chamfer=(lod == 0, lod == 0))
    m = (8, 4)[lod]; Rv = lens + 0.022
    for i in range(n):
        hc = h0 + Ht - P * (i + 0.5)
        sym = (arrows or [None] * n)[i] or (figures or [None] * n)[i]
        poly(A, [(f0 + 0.004, s0 + x, hc + y) for x, y in ngon(12 if lod == 0 else 8, lens)], 'iron' if sym else cols[i], (1, 0, 0))
        if sym:
            for pg in SYMBOLS[sym]:
                poly(A, [(f0 + 0.006, s0 + x * lens, hc + y * lens) for x, y in pg], cols[i], (1, 0, 0))
        ang = [math.radians(-35 + 250 * k / m) for k in range(m + 1)]
        Lv = [0.07 + 0.17 * max(0.0, math.sin(a)) ** 0.7 for a in ang]
        for k in range(m):
            a0, a1 = ang[k], ang[k + 1]; am = (a0 + a1) / 2
            for Rr, sg in ((Rv, 1), (Rv - 0.006, -1)):
                q = [(f0, s0 + Rr * math.cos(a0), hc + Rr * math.sin(a0)), (f0, s0 + Rr * math.cos(a1), hc + Rr * math.sin(a1)),
                     (f0 + Lv[k + 1], s0 + Rr * math.cos(a1), hc + Rr * math.sin(a1)), (f0 + Lv[k], s0 + Rr * math.cos(a0), hc + Rr * math.sin(a0))]
                poly(A, q, 'black', (0, sg * math.cos(am), sg * math.sin(am)), smooth=True)


def push_button(A, lod, f, s, h, nrm=(1, 0)):
    """yellow pedestrian push-button box 0.11 x 0.20 x 0.075 with a dark touch field and a white arrow tile"""
    if lod == 2:
        return
    K.rounded_box(A, (f - 0.035, s - 0.055, h - 0.10), (f + 0.04, s + 0.055, h + 0.10), 0.018, 'yellow', seg=(2, 0)[lod], axis=0,
                  c=0.006, chamfer=(False, lod == 0), caps=(False, True))
    if lod == 0:
        poly(A, [(f + 0.0405, s - 0.035, h + 0.0), (f + 0.0405, s + 0.035, h + 0.0), (f + 0.0405, s + 0.035, h + 0.07), (f + 0.0405, s - 0.035, h + 0.07)], 'iron', (1, 0, 0))
        poly(A, [(f + 0.0405, s - 0.025, h - 0.07), (f + 0.0405, s + 0.025, h - 0.07), (f + 0.0405, s + 0.025, h - 0.025), (f + 0.0405, s - 0.025, h - 0.025)], 'white', (1, 0, 0))


def acoustic_dome(A, lod, x, y, h):
    """yellow bullet-shaped dome on the pole top (acoustic / tactile unit for blind pedestrians)"""
    banded(A, [('yellow', [(0.072, 0.0), (0.072, 0.03), (0.066, 0.08), (0.05, 0.125), (0.028, 0.152), (0.0, 0.16)])],
           (10, 6, 4)[lod], lod, origin=(x, y, h))


def signal_ped(lod):
    """2.85 m light grey pedestrian pole: 3-aspect head with figures (no backboard) facing +f, lens centres from 2.19 m,
    yellow push-button box at 1.05 m, yellow dome on the pole top"""
    A = SAcc(); H = 2.85
    pole(A, lod, 0.05, 0.05, H, 'lgrey', cap=False)
    signal_head(A, lod, 0.245, 0.0, 2.10, n=3, lens=0.085, figures=['stand', 'walk', 'walk'], board=False)
    if lod < 2:
        for h in (2.22, 2.68):
            bx(A, 0.03, 0.08, -0.03, 0.03, h - 0.025, h + 0.025, 'lgrey', skip='-x +x')
    push_button(A, lod, 0.085, 0.0, 1.05)
    acoustic_dome(A, lod, 0, 0, H)
    return {'main': A}


def signal_pole(lod):
    """light grey pole 3.35 m: vehicle head with backboard facing +f (lens centres 2.52 / 2.82 / 3.12 m), pedestrian
    head facing +s, push-button box, yellow dome"""
    A = SAcc(); H = 3.35
    pole(A, lod, 0.057, 0.057, H, 'lgrey', cap=False)
    signal_head(A, lod, 0.29, 0.0, 2.40)
    if lod < 2:
        for h in (2.55, 3.10):
            bx(A, 0.03, 0.125, -0.03, 0.03, h - 0.025, h + 0.025, 'lgrey', skip='-x +x')
    T = SAcc(); signal_head(T, lod, 0.26, 0.0, 2.02, n=3, lens=0.085, figures=['stand', 'walk', 'walk'], board=False)
    if lod < 2:
        bx(T, 0.03, 0.095, -0.03, 0.03, 2.30, 2.35, 'lgrey', skip='-x +x')
    R = _rot_acc(T, 90)
    R.v = [(x - 0.03, y, z) for x, y, z in R.v]      # clear of the vehicle housing
    A.extend(R)
    push_button(A, lod, 0.10, 0.0, 1.05)
    acoustic_dome(A, lod, 0, 0, H)
    return {'main': A}


# ---------------------------------------------------------------- lamp heads (photos 27, 28, 29)
def _frame_pts(O, tilt, pts):
    """head-local (u along -s rising by tilt, w = f, n = up-normal) -> part"""
    c, s = math.cos(tilt), math.sin(tilt)
    return [(w, O[1] - u * c + nn * s, O[2] + u * s + nn * c) for u, w, nn in pts]


def lamp_led(lod):
    """9 m slim tapered pole with a door section, curved arm toward the road (-s), flat LED wedge head 0.62 x 0.29:
    thick at the spigot, thin at the tip, flat light panel underneath (photo 27)"""
    A = SAcc(); H = 9.0; ht = H - 0.6
    pole(A, lod, 0.075, 0.045, ht, 'galv', cap=False)
    if lod < 2:
        K.lathe(A, [(0.088, 0.0), (0.088, 1.15), (0.072, 1.25)], (8, 5)[lod], 'galv')
    tl = math.radians(12); ra = 0.55
    na = (6, 3, 1)[lod]
    arm = [(0, -ra + ra * math.cos(a), ht + ra * math.sin(a)) for a in np.linspace(0, math.pi / 2 - tl, na + 1)]
    E = arm[-1]; O = (0.0, E[1] - 0.19 * math.cos(tl), E[2] + 0.19 * math.sin(tl))
    arm.append(O)
    if lod < 2:
        tube(A, arm, 0.034, (8, 5)[lod], 'galv')
    else:
        poly(A, [(0, 0.03, ht), (0, O[1], O[2] - 0.03), (0, O[1], O[2] + 0.03), (0, -0.03, ht)], 'galv', (1, 0, 0))
    sec = [(0.0, 0.11, 0.09, 0.04), (0.06, 0.22, 0.10, 0.03), (0.16, 0.29, 0.095, 0.03), (0.42, 0.29, 0.06, 0.025), (0.58, 0.27, 0.04, 0.018), (0.62, 0.20, 0.028, 0.012)]
    if lod == 1:
        sec = [sec[0], sec[2], sec[4], sec[5]]
    if lod == 2:
        sec = [sec[2], sec[4]]
    rings = []
    for u, Wd, T, r in sec:
        rr = K.rrect(Wd, T, r, (2, 1, 0)[lod], 0.0, -0.035 + T / 2)
        rings.append(_frame_pts(O, tl, [(u if lod < 2 else (0.0 if u < 0.3 else 0.62), w, nn) for w, nn in rr]))
    K.loft(A, rings, 'lgrey')
    pn = _frame_pts(O, tl, [(0.18, -0.115, -0.0365), (0.18, 0.115, -0.0365), (0.56, 0.11, -0.0365), (0.56, -0.11, -0.0365)])
    poly(A, pn, 'lamp', (0, -math.sin(tl), -math.cos(tl)))
    return {'main': A}


def lamp_village(lod):
    """6 m straight pole, short angled neck, flat pebble-shaped head 0.62 x 0.34 with a shallow light bowl under it
    (photo 28); sign brackets at 2.2-3.0 m (attach 'signs')"""
    A = SAcc(); H = 6.0
    pole(A, lod, 0.054, 0.054, H, 'galv', cap=False)
    if lod < 2:
        tube(A, [(0, 0, H - 0.05), (0, -0.07, H + 0.07), (0, -0.21, H + 0.10)], 0.032, (8, 5)[lod], 'galv')
    tl = math.radians(10); O = (0.0, -0.19, H + 0.10)
    n = (14, 8, 5)[lod]

    def ring(k, nn):
        pts = []
        for j in range(n):
            a = 2 * math.pi * j / n
            pts.append((0.30 + 0.31 * k * math.cos(a), 0.17 * k * math.sin(a) * (1 + 0.10 * math.cos(a)), nn))
        return _frame_pts(O, tl, pts)
    apex = lambda nn: _frame_pts(O, tl, [(0.30, 0.0, nn)])
    if lod == 0:
        rings = [apex(-0.058), ring(0.55, -0.05), ring(0.90, -0.022), ring(0.96, -0.02), ring(1.0, 0.0), ring(0.97, 0.03), ring(0.80, 0.062), ring(0.45, 0.08), apex(0.085)]
        mats = ['lamp', 'lamp', 'lgrey', 'lgrey', 'lgrey', 'lgrey', 'lgrey', 'lgrey']
    elif lod == 1:
        rings = [apex(-0.058), ring(0.90, -0.022), ring(1.0, 0.0), ring(0.80, 0.062), apex(0.085)]
        mats = ['lamp', 'lgrey', 'lgrey', 'lgrey']
    else:
        rings = [apex(-0.058), ring(1.0, 0.0), apex(0.085)]
        mats = ['lamp', 'lgrey']
    K.loft(A, rings, 'lgrey', mats=mats)
    return {'main': A}


def lamp_box(lod):
    """6 m galvanised pole with the older box lantern (photo 29): rectangular head 0.48 x 0.32 x 0.16: upright lower rim, sides
    sloping in to a small flat top, glass underneath, head offset toward the road (-s) and tilted 6 deg"""
    A = SAcc(); H = 6.0
    pole(A, lod, 0.06, 0.045, H, 'galv', cap=False)
    if lod == 0:
        K.lathe(A, [(0.056, H - 0.03), (0.056, H + 0.04)], 8, 'galv')
    tn = math.tan(math.radians(6)); sc = -0.08

    def ring(Ws, Wf, z, r):
        return [(f, sc + s, z - (sc + s) * tn) for s, f in K.rrect(Ws, Wf, r, (1, 0, 0)[lod])]
    lv = [(0.48, 0.32, H + 0.04, 0.02), (0.48, 0.32, H + 0.085, 0.02), (0.31, 0.20, H + 0.185, 0.02), (0.27, 0.16, H + 0.195, 0.015)]
    if lod:
        lv = [lv[0], lv[1], (0.31, 0.20, H + 0.195, 0.02)]
    K.loft(A, [ring(*l) for l in lv], 'grey')
    g = [(f, sc + s, H + 0.038 - (sc + s) * tn) for s, f in ((-0.21, -0.13), (0.21, -0.13), (0.21, 0.13), (-0.21, 0.13))]
    poly(A, g, 'lamp', (0, 0, -1))
    return {'main': A}
