"""Decal atlas of the Swiss icons kit (flags, chalkboard, strap, fake windows, labels, plaques, cycle signs).
System Python (numpy + fontTools + PIL), run by build_icons_kit.py:  python -I icons_atlas.py <kit_dir>
All drawings are our own (no logos, no traced artwork). Writes tex/icons_atlas.png (RGBA, row 0 = bottom) + tex/atlas.json.
"""
import json
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import signface as SF      # noqa: E402
import signraster as R     # noqa: E402

KIT = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.normpath(os.path.join(HERE, '..', '..', 'data', 'kit', 'icons'))
FONT = R.Font(os.path.join(HERE, '..', '..', 'data', 'kit', 'street', 'font', 'FiraSansCondensed-SemiBold.ttf'))
N = 2048
FLAG_DIR = os.environ.get('FLAG_SVG_DIR', os.path.join(HERE, 'ref_svg', 'flags'))
FLAG_PPM = 512      # flag cells 1 x 1: 512 px across a 1.2-1.5 m flag, crisp at 5 m
PAD = 4
CELLS, FACE, PENDING, SAMPLES = {}, {}, {}, {}
c = R.srgb

RED_CH = c(0xda291c); WHITE = c(0xffffff); BLACK = c(0x1d1d1b); YEL = c(0xf5c400); BROWN = c(0x8a5a32)


class Cv(R.Raster):
    def bg(self, col):
        self.img[:] = np.asarray(col, float)

    def txt(self, s, cx, cy, cap, col, sx=1.0, align='c', rot=0.0):
        W = FONT.advance(s, cap, sx)
        if rot:
            ox = {'c': -W / 2, 'l': 0.0, 'r': -W}[align]
            co, sn = math.cos(rot), math.sin(rot)
            x = cx + ox * co + (cap / 2) * sn; y = cy + ox * sn - (cap / 2) * co
            self.fill(FONT.outline(s, x, y, cap, sx, 'l', rot), col, 'nonzero')
        else:
            self.fill(FONT.outline(s, cx, cy - cap / 2, cap, sx, align), col, 'nonzero')


def cell(name, W, H, bg, ppm=256):
    FACE[name] = (W, H); return Cv(W, H, ppm, bg)


def put(name, cv, shaped=False):
    rgb = cv.done()
    if shaped:
        a = cv.alpha(); rgb = R.dilate_rgb(rgb, a)
    else:
        a = np.ones(rgb.shape[:2])
    PENDING[name] = np.concatenate([rgb, a[..., None]], 2)


def pack():
    A = np.zeros((N, N, 4)); A[..., :3] = 0.5
    x = y = rh = 0
    for name in sorted(PENDING, key=lambda k: (-PENDING[k].shape[0], -PENDING[k].shape[1])):
        img = PENDING[name]; h, w = img.shape[:2]
        if x + w + 2 * PAD > N:
            x = 0; y += rh + 2 * PAD; rh = 0
        assert y + h + 2 * PAD <= N, 'icons atlas full at ' + name
        x0, y0 = x + PAD, y + PAD
        A[y0:y0 + h, x0:x0 + w] = img
        for k in range(1, PAD + 1):
            A[y0 - k, x0:x0 + w] = A[y0, x0:x0 + w]; A[y0 + h - 1 + k, x0:x0 + w] = A[y0 + h - 1, x0:x0 + w]
        for k in range(1, PAD + 1):
            A[y0 - PAD:y0 + h + PAD, x0 - k] = A[y0 - PAD:y0 + h + PAD, x0]
            A[y0 - PAD:y0 + h + PAD, x0 + w - 1 + k] = A[y0 - PAD:y0 + h + PAD, x0 + w - 1]
        CELLS[name] = (x0, y0, w, h)
        x += w + 2 * PAD; rh = max(rh, h)
    return A, y + rh


def rect(x0, y0, x1, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def T(pts, dx=0.0, dy=0.0, s=1.0, rot=0.0, mx=1.0):
    co, sn = math.cos(rot), math.sin(rot)
    return [(dx + s * (mx * x * co - y * sn), dy + s * (mx * x * sn + y * co)) for x, y in pts]


# ------------------------------------------------------------------ flags
def _svg(name):
    p = os.path.join(FLAG_DIR, name)
    return R.load_svg(p) if os.path.exists(p) else None


def flag_ch():
    """official SVG from Wikimedia Commons (Flag_of_Switzerland.svg, public domain; ref_svg/SOURCES.md) when present,
    else the drawing below (same geometry)"""
    svg = _svg('Flag_of_Switzerland.svg')
    if svg:
        cv = cell('flag_ch', 1.0, 1.0, RED_CH, FLAG_PPM); R.draw_svg(cv, svg); put('flag_ch', cv); return
    flag_ch_drawn()


def flag_ch_drawn():
    """square flag, cross: arms 7 x 6 units around a 6 x 6 centre on a 32-unit field (Federal Act on the Swiss coat of arms)"""
    cv = cell('flag_ch', 1.0, 1.0, RED_CH)
    u = 1.0 / 32
    cv.poly(rect(-10 * u, -3 * u, 10 * u, 3 * u), WHITE); cv.poly(rect(-3 * u, -10 * u, 3 * u, 10 * u), WHITE)
    put('flag_ch', cv)


def smooth(ctrl, n=10):
    """closed Catmull-Rom through control points; a point given twice stays a (near) corner"""
    P = np.asarray(ctrl, float); m = len(P); out = []
    for i in range(m):
        p0, p1, p2, p3 = P[i - 1], P[i], P[(i + 1) % m], P[(i + 2) % m]
        for t in np.linspace(0, 1, n, endpoint=False):
            t2, t3 = t * t, t * t * t
            out.append(0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    return [tuple(p) for p in out]


# Own drawing of the Bernese bear passant (no traced artwork): local frame, walking toward +x, paws on y = -0.33,
# length about 1.0, ears at y = 0.29. Head raised, jaws open, near foreleg lifted forward, far legs grounded.
BEAR_CTRL = [
    (-0.54, 0.06), (-0.50, 0.10), (-0.44, 0.14), (-0.32, 0.165), (-0.15, 0.16), (0.05, 0.20), (0.15, 0.205),  # tail, rump, back, hump
    (0.24, 0.17), (0.28, 0.205), (0.29, 0.245), (0.325, 0.25), (0.335, 0.205),                      # neck, ear
    (0.39, 0.19), (0.47, 0.15), (0.53, 0.125), (0.545, 0.11), (0.545, 0.11),                         # forehead, snout, nose
    (0.52, 0.085), (0.43, 0.075), (0.43, 0.075), (0.50, 0.05), (0.50, 0.05),                         # upper jaw, mouth, lower jaw
    (0.44, 0.025), (0.37, 0.01), (0.31, -0.01), (0.29, -0.06),                                      # chin, throat, chest
    (0.36, -0.06), (0.44, -0.07), (0.49, -0.08), (0.52, -0.10), (0.535, -0.135), (0.535, -0.135),   # lifted near foreleg
    (0.50, -0.15), (0.46, -0.125), (0.40, -0.12), (0.33, -0.135), (0.27, -0.15),
    (0.26, -0.22), (0.27, -0.285), (0.30, -0.30), (0.325, -0.315), (0.325, -0.315), (0.20, -0.32),   # far foreleg
    (0.17, -0.29), (0.165, -0.20),
    (0.08, -0.15), (-0.06, -0.155), (-0.16, -0.15),                                                 # belly
    (-0.17, -0.22), (-0.15, -0.285), (-0.12, -0.30), (-0.095, -0.315), (-0.095, -0.315), (-0.22, -0.32),  # fore hind leg
    (-0.25, -0.29), (-0.26, -0.21), (-0.29, -0.19),
    (-0.31, -0.24), (-0.31, -0.29), (-0.285, -0.315), (-0.285, -0.315), (-0.42, -0.32),              # rear hind leg
    (-0.45, -0.29), (-0.47, -0.20), (-0.52, -0.07), (-0.54, 0.02)]
BEAR_CLAWS = [(0.535, -0.135, -0.6), (0.325, -0.315, 0.0), (-0.095, -0.315, 0.0), (-0.285, -0.315, 0.0)]   # toe tip, tilt
BEAR_TONGUE = [(0.44, 0.068), (0.50, 0.072), (0.57, 0.065), (0.585, 0.05), (0.56, 0.04), (0.50, 0.055), (0.44, 0.06)]
BEAR_PIZZLE = [(0.0, -0.145), (0.035, -0.155), (0.048, -0.178), (0.036, -0.183), (0.005, -0.162)]
BEAR_EYE = (0.42, 0.16, 0.012)

# Bend of the Bern flag (official proportions, square flag in [-0.5, 0.5]^2, y up): gold band from the upper hoist
# corner down to the lower fly corner, 34 deg below horizontal, 0.66 of the side wide; red triangles top-right and
# bottom-left. The bear walks UP the bend toward the upper hoist (heraldic dexter), head to the hoist.
BE_BAND = [(-0.5, 0.5), (-0.0965, 0.5), (0.5, 0.0946), (0.5, -0.5), (0.1965, -0.5), (-0.5, -0.0255)]


def flag_be():
    """official SVG from Wikimedia Commons (Flag_of_Canton_of_Bern.svg, public domain) when present, else own drawing"""
    svg = _svg('Flag_of_Canton_of_Bern.svg')
    if svg:
        cv = cell('flag_be', 1.0, 1.0, RED_CH, FLAG_PPM); R.draw_svg(cv, svg); put('flag_be', cv); return
    flag_be_drawn()


def flag_gw():
    """Grindelwald municipal flag, square: built from the official arms CHE_Grindelwald_COA.svg (Commons, public
    domain): red, a white fess with the black leaping ibex, four white six-pointed stars in chief, three in base. The
    shield's bands (118 : 233 : 118 units) become straight bands of the square flag; every charge keeps its own
    proportions (uniform scale about its centre), the shield outline and the black band lines are dropped (a flag has
    none). Not drawn when the SVG is missing."""
    svg = _svg('CHE_Grindelwald_COA.svg')
    if not svg:
        return
    vb, items, _ = svg
    x0, x1, yc0, yf0, yf1, yb1 = 6.951, 403.053, 7.698, 125.856, 358.55, 476.7
    H = yb1 - yc0
    # flag bands (y up, square [-0.5, 0.5]^2): chief / fess / base in the shield ratio
    fy = lambda y: 0.5 - (y - yc0) / H
    k = 1.0 / H * 1.04             # uniform shape scale (shapes keep their aspect)
    cv = cell('flag_gw', 1.0, 1.0, RED_CH, FLAG_PPM)
    cv.poly(rect(-0.5, fy(yf1), 0.5, fy(yf0)), WHITE)
    fess_c = ((x0 + x1) / 2, (yf0 + yf1) / 2)
    for subs, col, rule, stroke in items[2:-3]:
        P = np.concatenate(subs, 0)
        c = fess_c if yf0 < (P[:, 1].min() + P[:, 1].max()) / 2 < yf1 else ((P[:, 0].min() + P[:, 0].max()) / 2, (P[:, 1].min() + P[:, 1].max()) / 2)
        cx = -0.5 + (c[0] - x0) / (x1 - x0); cy = fy(c[1])
        T = [np.stack([cx + (Q[:, 0] - c[0]) * k, cy - (Q[:, 1] - c[1]) * k], 1) for Q in subs]
        if stroke is None:
            cv.fill(T, col, rule)
        else:
            for Q in T:
                cv.fill(R.stroke_paths(Q, stroke[0] * k, closed=stroke[2], cap='butt'), col, 'nonzero')
    put('flag_gw', cv)


def flag_be_drawn():
    """Bern: gules, a bend or, charged with a bear passant sable, langued, armed and pizzled gules (own drawing)"""
    cv = cell('flag_be', 1.0, 1.0, RED_CH, 512)
    cv.poly(BE_BAND, YEL, 'nonzero')
    ang = math.atan2(0.4054, 0.5965)                          # bend angle below horizontal (34.2 deg)
    k, cx, cy = 0.86, 0.02, 0.01
    # mirror (face the hoist, -x), then rotate by -ang so the walking direction is up-left along the bend
    tr = lambda pts: T(pts, cx, cy, k, -ang, mx=-1.0)
    cv.poly(tr(smooth(BEAR_CTRL, 8)), BLACK, 'nonzero')
    for x, y, tilt in BEAR_CLAWS:                              # three red claws per paw, pointing forward
        for j in range(3):
            by = y + 0.006 + j * 0.017
            claw = [(x - 0.012, by + 0.008), (x - 0.006, by - 0.006), (x + 0.032, by - 0.012), (x + 0.012, by + 0.004)]
            co, sn = math.cos(tilt), math.sin(tilt)
            claw = [(x + (px - x) * co - (py - y) * sn, y + (px - x) * sn + (py - y) * co) for px, py in claw]
            cv.poly(tr(claw), RED_CH, 'nonzero')
    cv.poly(tr(smooth(BEAR_TONGUE, 6)), RED_CH, 'nonzero')
    cv.poly(tr(smooth(BEAR_PIZZLE, 6)), RED_CH, 'nonzero')
    ex, ey, er = BEAR_EYE
    (px, py), = tr([(ex, ey)]); cv.disc(px, py, er * k, WHITE)
    put('flag_be', cv)


# ------------------------------------------------------------------ farm
def chalk():
    cv = cell('chalk', 0.60, 0.80, c(0x26322c))
    ch = c(0xe8e8de); rng = np.random.default_rng(3)
    cv.txt('Hofladen', 0.0, 0.29, 0.075, ch, 0.9, rot=0.03)
    lines = ['Frische Eier', 'Konfitüre', 'Alpkäse', 'Sirup', 'Kartoffeln']
    for i, s in enumerate(lines):
        cv.txt(s, -0.23, 0.16 - i * 0.085, 0.036, ch, 0.95, 'l', rot=rng.uniform(-0.03, 0.03))
    cv.txt('Selbstbedienung', 0.0, -0.33, 0.032, c(0xf2d86a), 0.95, rot=-0.02)
    for (x, y) in ((0.20, 0.10), (0.22, -0.12)):     # little chalk flowers
        for k in range(5):
            a = 2 * math.pi * k / 5
            cv.disc(x + 0.022 * math.cos(a), y + 0.022 * math.sin(a), 0.012, c(0xe7a0b6))
        cv.disc(x, y, 0.010, c(0xf2d86a))
    put('chalk', cv)


def shop_sign():
    cv = cell('shop_sign', 1.20, 0.26, BROWN)
    for k in range(4):
        cv.poly(rect(-0.6, -0.13 + k * 0.065, 0.6, -0.13 + k * 0.065 + 0.004), c(0x6e4626))
    cv.txt('Hofladen', 0.0, 0.0, 0.11, c(0xf4efe2), 0.95)
    put('shop_sign', cv)


def kasseli():
    cv = cell('kasseli', 0.20, 0.12, c(0xd8d8d2), 640)
    cv.poly(rect(-0.06, 0.025, 0.06, 0.035), c(0x202020))
    cv.txt('Kässeli', 0.0, -0.005, 0.022, c(0x202020), 0.95)
    cv.txt('Danke!', 0.0, -0.038, 0.016, c(0xb8141c), 0.95)
    put('kasseli', cv)


def eggbox():
    cv = cell('eggbox', 0.30, 0.11, c(0xa9a69a), 512)
    for i in range(6):
        cv.disc(-0.125 + i * 0.05, 0.0, 0.019, c(0x8f8c80))
        cv.disc(-0.125 + i * 0.05 - 0.004, 0.005, 0.009, c(0xbcb9ad))
    put('eggbox', cv)


def strap():
    """Treichel strap: black leather, white stitched borders, own embroidery (edelweiss / heart), v along the strap"""
    cv = cell('strap', 0.12, 1.00, c(0x1e1915), 512)
    for x in (-0.050, 0.050):
        for k in range(60):
            y = -0.5 + 0.008 + k * 0.0165
            cv.poly(rect(x - 0.0015, y, x + 0.0015, y + 0.009), c(0xe9e4d6))
    for k in range(7):
        y = -0.43 + k * 0.143
        if k % 2 == 0:   # edelweiss: 8 felt petals and a yellow centre
            for j in range(8):
                a = 2 * math.pi * j / 8
                cv.poly(T([(0.0, 0.0), (0.006, 0.018), (0.0, 0.034), (-0.006, 0.018)], 0.0, y, 1.0, a - math.pi / 2), c(0xf1efe6))
            for j in range(5):
                a = 2 * math.pi * j / 5
                cv.disc(0.006 * math.cos(a), y + 0.006 * math.sin(a), 0.004, c(0xf3c21a))
        else:            # red heart
            hp = [(0.0, -0.024)] + [(0.02 * math.sin(t) ** 3 * 1.25, 0.016 * math.cos(t) - 0.006 * math.cos(2 * t) - 0.002 * math.cos(3 * t)) for t in np.linspace(0, 2 * math.pi, 40)]
            cv.poly(T(hp, 0.0, y + 0.004, 1.0), c(0xc8102e), 'nonzero')
    put('strap', cv)


def fakewin():
    """window painted on the concrete of a camouflaged bunker chalet: flat, a bit too regular, shutters slightly off"""
    W, H = 1.60, 1.25
    cv = cell('fakewin', W, H, c(0xc9bfa5), 200)
    cv.poly(rect(-0.42, -0.55, 0.42, 0.55), c(0xece7da))            # frame
    for i in range(2):
        for j in range(3):
            x0 = -0.38 + i * 0.39; y0 = -0.51 + j * 0.35
            cv.poly(rect(x0, y0, x0 + 0.37, y0 + 0.33), c(0x384048))
            cv.poly(rect(x0 + 0.02, y0 + 0.20, x0 + 0.12, y0 + 0.30), c(0x56606a))   # painted reflection
    for sx, dy in ((-1, 0.0), (1, -0.03)):
        x0 = 0.44 if sx > 0 else -0.79
        cv.poly(rect(x0, -0.56 + dy, x0 + 0.35, 0.56 + dy), c(0x3c5a34))
        for k in range(14):
            y = -0.52 + dy + k * 0.078
            cv.poly(rect(x0 + 0.03, y, x0 + 0.32, y + 0.012), c(0x2c4426))
    put('fakewin', cv)


def warn_fence():
    cv = cell('warn_fence', 0.20, 0.10, YEL, 640)
    cv.poly([(-0.088, -0.035), (-0.032, -0.035), (-0.060, 0.040)], BLACK)
    cv.poly([(-0.064, 0.026), (-0.052, 0.004), (-0.060, 0.004), (-0.054, -0.024), (-0.068, 0.000), (-0.060, 0.000)], YEL)
    cv.txt('Achtung', 0.030, 0.016, 0.018, BLACK, 0.95)
    cv.txt('Elektrozaun', 0.030, -0.016, 0.018, BLACK, 0.95)
    cv.poly(rect(-0.1, -0.05, 0.1, -0.044), BLACK); cv.poly(rect(-0.1, 0.044, 0.1, 0.05), BLACK)
    put('warn_fence', cv)


def solar():
    cv = cell('solar', 0.50, 0.35, c(0xb4b8ba), 400)
    cv.poly(rect(-0.24, -0.165, 0.24, 0.165), c(0x1d2a44))
    for i in range(1, 6):
        cv.poly(rect(-0.24 + i * 0.08 - 0.001, -0.165, -0.24 + i * 0.08 + 0.001, 0.165), c(0x8a94a8))
    for j in range(1, 4):
        cv.poly(rect(-0.24, -0.165 + j * 0.0825 - 0.001, 0.24, -0.165 + j * 0.0825 + 0.001), c(0x8a94a8))
    put('solar', cv)


# ------------------------------------------------------------------ mountains, recycling, plaques, cycle signs
def gipfelbuch():
    cv = cell('gipfelbuch', 0.20, 0.09, c(0xc2c5c4), 640)
    cv.txt('Gipfelbuch', 0.0, 0.0, 0.026, c(0x202020), 0.95)
    put('gipfelbuch', cv)


REC = {'green': (0x2e7d32, 'Grünglas'), 'brown': (0x7b4a22, 'Braunglas'), 'white': (0xe6e6e0, 'Weissglas'),
       'metal': (0x7d8287, 'Metall'), 'alu': (0xc0282d, 'Alu / Dosen')}


def bottle(cv, x, y, s, col):
    cv.poly(T([(-0.04, -0.12), (0.04, -0.12), (0.04, 0.03), (0.015, 0.07), (0.015, 0.12), (-0.015, 0.12), (-0.015, 0.07), (-0.04, 0.03)], x, y, s), col)


def rec_labels():
    for k, (col, text) in REC.items():
        cv = cell('lbl_' + k, 0.40, 0.30, WHITE, 400)
        cv.poly(rect(-0.2, 0.08, 0.2, 0.15), c(col) if k != 'white' else c(0xb9b9b0))
        cv.txt(text, 0.04, -0.02, 0.045, BLACK, 0.9)
        bottle(cv, -0.14, -0.03, 0.6, c(col) if k != 'white' else c(0x9a9a90))
        cv.txt('Einwurf 07.00 – 20.00', 0.0, -0.11, 0.022, c(0x444444), 0.95)
        put('lbl_' + k, cv)


def rec_info():
    cv = cell('rec_info', 0.60, 0.80, WHITE)
    cv.poly(rect(-0.3, 0.28, 0.3, 0.4), c(0x1f50b4))
    cv.txt('Sammelstelle', 0.0, 0.34, 0.05, WHITE, 0.95)
    rows = [('green', 'Grünglas'), ('brown', 'Braunglas'), ('white', 'Weissglas'), ('metal', 'Metall'), ('alu', 'Alu / Dosen')]
    for i, (k, t) in enumerate(rows):
        y = 0.20 - i * 0.07
        cv.disc(-0.22, y, 0.022, c(REC[k][0]) if k != 'white' else c(0xb9b9b0))
        cv.txt(t, -0.18, y, 0.03, BLACK, 0.95, 'l')
    cv.txt('Einwurfzeiten', -0.25, -0.18, 0.03, BLACK, 0.95, 'l')
    cv.txt('Mo – Sa  07.00 – 20.00', -0.25, -0.235, 0.026, c(0x333333), 0.95, 'l')
    cv.txt('Sonn- und Feiertage: kein Einwurf', -0.25, -0.285, 0.022, c(0x333333), 0.95, 'l')
    cv.txt('Danke für Ihre Rücksicht', -0.25, -0.34, 0.022, c(0x333333), 0.95, 'l')
    put('rec_info', cv)


def plaque(name, lines):
    cv = cell(name, 0.18, 0.06, c(0xb08d3c), 1200)
    cv.poly(rect(-0.09, -0.03, 0.09, -0.027), c(0x7a5f24)); cv.poly(rect(-0.09, 0.027, 0.09, 0.03), c(0x7a5f24))
    cv.poly(rect(-0.09, -0.03, -0.087, 0.03), c(0x7a5f24)); cv.poly(rect(0.087, -0.03, 0.09, 0.03), c(0x7a5f24))
    for i, s in enumerate(lines):
        cv.txt(s, 0.0, 0.009 - i * 0.019, 0.010, c(0x3e2f12), 0.95)
    put(name, cv)


CYCLE = {'L': 0.80, 'H': 0.20, 'cap': 0.075, 'red': 0xd52b1e,
         'note': 'generic red cycle-route arrow: tip 0.88 H as the Wegweiser; bike pictogram, white route-number field '
                 '(0.13 m square, red number), destination text cap 0.075 m white; plate length runtime (slice L)'}


def bike(cv, x, y, s, col):
    w = 0.010 * s / 0.1
    for cx in (-0.035, 0.035):
        cv.disc(x + cx * s / 0.1, y - 0.01 * s / 0.1, 0.022 * s / 0.1, col, r_in=0.022 * s / 0.1 - w)
    P = lambda a, b: (x + a * s / 0.1, y + b * s / 0.1)
    cv.stroke([P(-0.035, -0.01), P(-0.005, -0.01), P(0.02, 0.02), P(-0.015, 0.02), P(-0.035, -0.01)], w, col, closed=False)
    cv.stroke([P(-0.005, -0.01), P(-0.02, 0.03)], w, col); cv.stroke([P(0.02, 0.02), P(0.035, -0.01)], w, col)
    cv.stroke([P(0.02, 0.02), P(0.017, 0.035)], w, col)


def cycle(name, dest, route, right=True, ppm=300):
    L, H, cp = CYCLE['L'], CYCLE['H'], CYCLE['cap']
    cv = cell(name, L, H, c(0x808080), ppm)
    out = SF.arrow_outline(L, H, 0.88 * H, right)
    cv.fill([out], WHITE)
    inner = SF.arrow_outline(L - 0.016, H - 0.016, 0.88 * (H - 0.016), right)
    cv.fill([inner], c(CYCLE['red']))
    m = 1 if right else -1
    x = -m * (L / 2 - 0.03)
    if route:
        cv.poly(rect(min(x, x + m * 0.13), -0.065, max(x, x + m * 0.13), 0.065), WHITE)
        cv.txt(route, x + m * 0.065, 0.0, 0.08, c(CYCLE['red']), 0.95)
        x += m * 0.15
    if dest:
        bike(cv, x + m * 0.06, 0.0, 0.12, WHITE); x += m * 0.14
    if dest:
        cv.txt(dest, x, 0.0, cp, WHITE, 0.95, 'l' if right else 'r')
    put(name, cv, shaped=True)


GAS_OR = c(0xf07a1c); GAS_YO = c(0xf3a81c); BLUE_H = c(0x1f4e9a); RED_H = c(0xc8102e)
# Swiss high-pressure gas pipeline markers (from Alain's photos ref_alain/39, 40): no operator wordmark (a neutral blue
# bar instead), generic ids. Layouts for runtime ids: atlas.json layout.gas_tent / gas_flat.
GAS_LAYOUT = {'gas_tent': {'id': [0.0, 0.035, 0.155], 'note': 'id centre (x, y) and cap height, black, condensed'},
              'gas_flat': {'id': [0.0, 0.035, 0.150]}}


def gas_tent():
    """one sloped face of the 'tent' marker (0.95 x 0.36 m along the slope): orange, big black id, small
    'Erdgas-Hochdruckleitung' bottom right, neutral blue bar bottom left (where the operator logo sits)"""
    for name, ident in (('gas_tent', ''), ('smp_gas_tent', '70-238')):
        cv = cell(name, 0.95, 0.36, GAS_OR, 700)
        if ident:
            cv.txt(ident, 0.0, 0.035, 0.155, BLACK, 0.92)
        cv.txt('Erdgas-Hochdruckleitung', 0.205, -0.135, 0.026, BLACK, 0.9)
        cv.poly(rect(-0.40, -0.152, -0.25, -0.118), BLUE_H)
        put(name, cv)
    SAMPLES['smp_gas_tent'] = {'part': 'gas_marker_tent'}


def gas_flat():
    """flat marker plate 0.80 x 0.34: orange-yellow, big black id, small line bottom right, thin dark edge"""
    for name, ident in (('gas_flat', ''), ('smp_gas_flat', '40-142')):
        cv = cell(name, 0.80, 0.34, GAS_YO, 700)
        if ident:
            cv.txt(ident, 0.0, 0.035, 0.150, BLACK, 0.95)
        cv.txt('Erdgas-Hochdruckleitung', 0.16, -0.125, 0.024, BLACK, 0.9)
        for r_ in (rect(-0.4, -0.17, 0.4, -0.163), rect(-0.4, 0.163, 0.4, 0.17), rect(-0.4, -0.17, -0.393, 0.17), rect(0.393, -0.17, 0.4, 0.17)):
            cv.poly(r_, c(0x5a4a2a))
        put(name, cv)
    SAMPLES['smp_gas_flat'] = {'part': 'gas_marker_flat'}


# Hinweisschilder (Swiss practice as in the DIN layout used by SVGW members): letter top left, pipe size top right, a T:
# left / right offset in m on the bar, distance forward under the stem. Hydrant: white, red border. Water valve
# (Schieber): white, blue border. Gas valve: yellow, black border. Runtime numbers: atlas.json layout.tplate.
TPLATE = {'letter': [-0.075, 0.062, 0.042], 'size': [0.07, 0.062, 0.030], 'left': [-0.06, 0.0, 0.032], 'right': [0.065, 0.0, 0.032],
          'fwd': [0.0, -0.055, 0.032], 'note': '(x, y, cap) in plate metres, plate 0.25 x 0.20; T bar at y = 0.022, stem down to -0.025'}


def tplate(name, W, H, bg, border, ink, letter, size, l, r, fwd):
    cv = cell(name, W, H, border, 1200)
    b = 0.012
    cv.poly(rect(-W / 2 + b, -H / 2 + b, W / 2 - b, H / 2 - b), bg)
    k = W / 0.25
    cv.poly(rect(-0.09 * k, 0.018 * k, 0.09 * k, 0.026 * k), ink)            # T bar
    cv.poly(rect(-0.004 * k, -0.025 * k, 0.004 * k, 0.026 * k), ink)         # stem
    for key, s in (('letter', letter), ('size', size), ('left', l), ('right', r), ('fwd', fwd)):
        if s:
            x, y, cap = TPLATE[key]
            cv.txt(s, x * k, y * k, cap * k, ink, 0.9)
    put(name, cv)


def utility_plates():
    tplate('hyd_plate', 0.25, 0.20, WHITE, RED_H, BLACK, '', '', '', '', '')
    tplate('smp_hyd_plate', 0.25, 0.20, WHITE, RED_H, BLACK, 'H', '150', '2,4', '0,8', '5,2')
    tplate('valve_w', 0.20, 0.16, WHITE, BLUE_H, BLACK, '', '', '', '', '')
    tplate('smp_valve_w', 0.20, 0.16, WHITE, BLUE_H, BLACK, 'S', '100', '1,5', '', '3,0')
    tplate('valve_g', 0.20, 0.16, YEL, BLACK, BLACK, '', '', '', '', '')
    tplate('smp_valve_g', 0.20, 0.16, YEL, BLACK, BLACK, 'G', '80', '', '0,6', '2,1')
    SAMPLES.update({'smp_hyd_plate': {'part': 'hydrant_plate'}, 'smp_valve_w': {'part': 'valve_plate'}, 'smp_valve_g': {'part': 'valve_plate_post'}})


def logends():
    """Holzbeige face, 2.0 x 1.6 m: split log ends (33 cm firewood) in courses, own procedural drawing"""
    rng = np.random.default_rng(31)
    cv = cell('logends', 2.0, 1.6, c(0x2a2118), 128)
    y = -0.8 + 0.06
    while y < 0.8 - 0.04:
        x = -1.0 + rng.uniform(0.0, 0.06)
        while x < 1.0:
            r = rng.uniform(0.045, 0.075)
            col = np.asarray(c(int(rng.choice([0xb48a5a, 0xa67c4e, 0xc29a68, 0x9b7048, 0xb99566]))), float)
            k = rng.integers(3, 6); a0 = rng.uniform(0, 6.28)
            pts = [(x + r * (1 + 0.12 * math.sin(a * k + a0)) * math.cos(a), y + r * (1 + 0.12 * math.sin(a * k + a0)) * math.sin(a))
                   for a in np.linspace(0, 2 * math.pi, 14, endpoint=False)]
            cv.poly(pts, tuple(col * 0.82))                              # bark-darkened rim
            cv.poly([(x + (px - x) * 0.86, y + (py - y) * 0.86) for px, py in pts], tuple(col))
            cv.disc(x + rng.uniform(-0.01, 0.01), y + rng.uniform(-0.01, 0.01), r * 0.35, tuple(col * 0.93))
            if rng.random() < 0.5:                                    # split face: a straight edge
                cv.poly([(x - r, y), (x + r, y), (x + r, y - r * 0.1), (x - r, y - r * 0.1)], tuple(col * 0.75))
            x += 2 * r + rng.uniform(0.004, 0.02)
        y += 0.115 + rng.uniform(-0.01, 0.01)
    put('logends', cv)


def main():
    logends()
    flag_ch(); flag_be(); flag_gw(); chalk(); shop_sign(); kasseli(); eggbox(); strap(); fakewin(); warn_fence(); solar()
    gipfelbuch(); rec_labels(); rec_info(); gas_tent(); gas_flat(); utility_plates()
    plaque('plaque', []); plaque('smp_plaque', ['Gestiftet von', 'Familie Zurbuchen 1987'])
    SAMPLES['smp_plaque'] = {'part': 'hike_bench'}
    cycle('cycle_R', '', '', True); cycle('cycle_L', '', '', False)
    cycle('smp_cycle_R', 'Brienz', '9', True); cycle('smp_cycle_L', 'Interlaken', '8', False)
    SAMPLES['smp_cycle_R'] = {'part': 'cycle_sign_R'}; SAMPLES['smp_cycle_L'] = {'part': 'cycle_sign_L'}
    A, used = pack()
    out = os.path.join(KIT, 'tex'); os.makedirs(out, exist_ok=True)
    from PIL import Image
    Image.fromarray((np.clip(np.flipud(A), 0, 1) * 255).astype('uint8'), 'RGBA').save(os.path.join(out, 'icons_atlas.png'))
    J = {'size': N, 'cells': CELLS, 'face': {k: [round(a, 4), round(b, 4)] for k, (a, b) in FACE.items()}, 'samples': SAMPLES,
         'layout': {'cycle': CYCLE, 'tplate': TPLATE, **GAS_LAYOUT}}
    json.dump(J, open(os.path.join(out, 'atlas.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
    print(f'icons atlas: {len(CELLS)} cells, rows used {used}/{N}')


main()
