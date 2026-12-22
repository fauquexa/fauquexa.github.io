"""Sign / decal atlas of the Swiss street kit (v2). System Python (numpy + fontTools + PIL for the PNG); run by
build_street_kit.py before Blender builds the parts:  python -I street_atlas.py <kit_dir>

Sources, in order of preference:
  1. official SSV diagrams (Wikimedia Commons, public domain; SCRATCH/swiss/kit/ref_svg, see SOURCES.md) -> the SSV signs
  2. signface.py layout engine (SIGN_LAYOUT.md) + Fira Sans Condensed (OFL, data/kit/street/font) -> direction signs,
     street names, business arrows, advance signs, bus stop plates, numbers
  3. procedural drawings below (fallback when an SVG is missing, and the non-SSV decals)
Writes tex/signs_atlas.png (row 0 = bottom, v up), tex/atlas.json and tex/validation/*.png (sheet section tiles).
"""
import json
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import signface as SF          # noqa: E402
import signraster as R         # noqa: E402
from street_signs import SIGNS, DYN   # noqa: E402

KIT = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.normpath(os.path.join(HERE, '..', '..', 'data', 'kit', 'street'))
SVG_DIR = os.environ.get('SIGN_SVG_DIR', os.path.join(HERE, 'ref_svg'))
REF_DIR = os.environ.get('SIGN_REF_DIR', os.path.join(os.path.dirname(SVG_DIR), 'ref_alain'))
TCS_PDF = os.environ.get('SIGN_TCS_PDF', '')
FONT_PATH = os.path.join(KIT, 'font', 'FiraSansCondensed-SemiBold.ttf')
FONT = R.Font(FONT_PATH)


def _digit_font():
    """speed / zone digits (2026-12-17): DIN-1451-style regular weight, like the SSV sign font. Windows ships
    Bahnschrift (variable DIN): instance wght 400 / wdth 100 -> stroke 0.135 x digit height, so at a digit height of
    0.34 D the stroke is 0.045 D. Falls back to the sign font if Bahnschrift is not there."""
    import io
    p = os.environ.get('SIGN_DIGIT_FONT', r'C:/Windows/Fonts/bahnschrift.ttf')
    try:
        from fontTools.ttLib import TTFont
        from fontTools.varLib import instancer
        f = TTFont(p)
        if 'fvar' in f:
            f = instancer.instantiateVariableFont(f, {'wght': 400, 'wdth': 100})
        b = io.BytesIO(); f.save(b); b.seek(0)
        return R.Font(b)
    except Exception as e:      # pragma: no cover
        print('digit font fallback:', e)
        return FONT


DFONT = _digit_font()
DIGIT_H = 0.34      # digit height / sign diameter (TCS 2.30: 0.33 D; ink "60" 0.39 D; stroke 0.045 D)
DIGIT_SX = 0.88     # horizontal condensing so "60" inks 0.39 D


def digit_h_units(font):
    """font units from baseline to the top of a digit (digits are a little taller than the cap height)"""
    from fontTools.pens.boundsPen import BoundsPen
    bp = BoundsPen(font.gs); font.gs[font.glyph('0')].draw(bp)
    return bp.bounds[3] - min(0, bp.bounds[1])


def speed_digits(cv, v, col, D, cy=0.0, k=DIGIT_H, sx=DIGIT_SX):
    """digits of digit height k x D centred on (0, cy)"""
    hd = k * D
    cap = hd * DFONT.cap_h / digit_h_units(DFONT)        # Font.outline scales by cap height
    cv.fill(DFONT.outline(v, 0.0, cy - hd / 2, cap, sx, 'c'), col, 'nonzero')

ATLAS_N = 2048
ATLAS = None
CELLS = {}
FACE = {}
SOURCE = {}
_shelf = [0, 0, 0]
PPM = 256


def srgb(h):
    return R.srgb(h)


C_RED, C_BLUE, C_WHITE, C_BLACK = srgb(0xee2c30), srgb(0x1a67bb), srgb(0xffffff), srgb(0x231f20)
C_YEL, C_HIKE, C_POST, C_GREY = srgb(0xfdd200), srgb(0xf5c400), srgb(0xfbc900), srgb(0x8a8e90)
C_BROWN, C_GREEN, C_ROBI, C_PAPER = srgb(0x6d4129), srgb(0x00975f), srgb(0x55b947), srgb(0xf6f6f2)


class Canvas(R.Raster):
    """Raster with the v1 drawing API (centre-anchored text)"""
    def bg(self, col):
        self.img[:] = np.asarray(col, float)

    def text(self, s, cx, cy, cap, col, sx=1.0, font=None, align='c', rot=0.0, w=None):
        f = FONT
        if rot:
            W = f.advance(s, cap, sx)
            ox = {'c': -W / 2, 'l': 0.0, 'r': -W}[align]
            c, sn = math.cos(rot), math.sin(rot)
            x = cx + ox * c + (cap / 2) * sn; y = cy + ox * sn - (cap / 2) * c
            self.fill(f.outline(s, x, y, cap, sx, 'l', rot), col, 'nonzero')
        else:
            self.fill(f.outline(s, cx, cy - cap / 2, cap, sx, align), col, 'nonzero')


PAD = 4   # px around every cell: edge texels replicated (alpha too), so bilinear + the first 2 mip levels stay clean


def alloc(name, wpx, hpx):
    x, y, rh = _shelf
    if x + wpx + 2 * PAD > ATLAS_N:
        x = 0; y += rh + 2 * PAD; rh = 0
    assert y + hpx + 2 * PAD <= ATLAS_N, 'atlas full at ' + name
    CELLS[name] = (x + PAD, y + PAD, wpx, hpx)
    _shelf[:] = [x + wpx + 2 * PAD, y, max(rh, hpx)]
    return CELLS[name]


PENDING = {}


SHAPED = {'tri', 'tri_down', 'disc', 'oct', 'dia'}


def put(name, cv, src='procedural', shaped=None):
    """queue a finished cell (RGBA); pack() places all cells (tallest first) at the end. Shaped faces (round, triangular,
    octagonal, diamond signs and arrow plates) get alpha = the sign outline, RGB dilated from inside the outline, so no
    background square can bleed into the plate edge."""
    if name in PENDING:
        return
    if shaped is None:
        shaped = name in SIGNS and SIGNS[name][0] in SHAPED
    rgb = cv.done()
    if shaped:
        a = cv.alpha(); rgb = R.dilate_rgb(rgb, a)
    else:
        a = np.ones(rgb.shape[:2])
    PENDING[name] = np.concatenate([rgb, a[..., None]], 2); SOURCE[name] = src


def pack():
    order = sorted(PENDING, key=lambda k: (-PENDING[k].shape[0], -PENDING[k].shape[1]))
    for name in order:
        img = PENDING[name]; h, w = img.shape[:2]
        x0, y0, _, _ = alloc(name, w, h)
        ATLAS[y0:y0 + h, x0:x0 + w] = img
        for k in range(1, PAD + 1):   # edge bleed
            if y0 - k >= 0: ATLAS[y0 - k, x0:x0 + w] = ATLAS[y0, x0:x0 + w]
            if y0 + h - 1 + k < ATLAS_N: ATLAS[y0 + h - 1 + k, x0:x0 + w] = ATLAS[y0 + h - 1, x0:x0 + w]
        for k in range(1, PAD + 1):
            if x0 - k >= 0: ATLAS[max(0, y0 - PAD):y0 + h + PAD, x0 - k] = ATLAS[max(0, y0 - PAD):y0 + h + PAD, x0]
            if x0 + w - 1 + k < ATLAS_N: ATLAS[max(0, y0 - PAD):y0 + h + PAD, x0 + w - 1 + k] = ATLAS[max(0, y0 - PAD):y0 + h + PAD, x0 + w - 1]


def cell(name, W, H, bg, ppm=None):
    FACE[name] = (W, H); return Canvas(W, H, ppm or PPM, bg)


def svg_path(stem):
    for ext in ('.svg', '.svg_'):
        p = os.path.join(SVG_DIR, stem + ext)
        if os.path.exists(p):
            return p
    return None


_SVG = {}


def svg(stem):
    if stem not in _SVG:
        p = svg_path(stem)
        _SVG[stem] = R.load_svg(p) if p else None
    return _SVG[stem]


def arc(cx, cy, rx, ry, a0, a1, n=14):
    return [(cx + rx * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cy + ry * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def ngon(n, r, cx=0.0, cy=0.0, phase=None):
    ph = math.pi / n if phase is None else phase
    return [(cx + r * math.cos(ph + 2 * math.pi * k / n), cy + r * math.sin(ph + 2 * math.pi * k / n)) for k in range(n)]


def round_rect(x0, y0, x1, y1, r, n=4):
    return (arc(x1 - r, y0 + r, r, r, -90, 0, n) + arc(x1 - r, y1 - r, r, r, 0, 90, n) +
            arc(x0 + r, y1 - r, r, r, 90, 180, n) + arc(x0 + r, y0 + r, r, r, 180, 270, n))


def rounded_poly(pts, r, n=5):
    """convex polygon with rounded corners (radius r)"""
    out = []; m = len(pts)
    for i in range(m):
        p0 = np.array(pts[i - 1]); p1 = np.array(pts[i]); p2 = np.array(pts[(i + 1) % m])
        a = (p0 - p1) / np.linalg.norm(p0 - p1); b = (p2 - p1) / np.linalg.norm(p2 - p1)
        ang = math.acos(np.clip(a @ b, -1, 1)); d = r / math.tan(ang / 2)
        c = p1 + (a + b) / np.linalg.norm(a + b) * (r / math.sin(ang / 2))
        s0 = p1 + a * d; s1 = p1 + b * d
        t0 = math.atan2(*(s0 - c)[::-1]); t1 = math.atan2(*(s1 - c)[::-1])
        while t1 - t0 > math.pi: t1 -= 2 * math.pi
        while t0 - t1 > math.pi: t1 += 2 * math.pi
        out += [tuple(c + r * np.array([math.cos(t0 + (t1 - t0) * k / n), math.sin(t0 + (t1 - t0) * k / n)])) for k in range(n + 1)]
    return out


def inset_poly(pts, d):
    """offset a convex ccw polygon inward by d"""
    lines = []
    m = len(pts)
    for i in range(m):
        p0 = np.array(pts[i]); p1 = np.array(pts[(i + 1) % m]); t = (p1 - p0) / np.linalg.norm(p1 - p0); nrm = np.array([-t[1], t[0]])
        lines.append((p0 + nrm * d, t))
    out = []
    for i in range(m):
        (a, ta), (b, tb) = lines[i - 1], lines[i]
        A = np.array([ta, -tb]).T; s = np.linalg.solve(A, b - a); out.append(tuple(a + ta * s[0]))
    return out


def ccw(pts):
    a = sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts)))
    return pts if a > 0 else pts[::-1]


def greek(cv, x0, x1, y, h, col, rng, words=3):
    x = x0
    for i in range(words):
        wl = (x1 - x0) * rng.uniform(0.18, 0.38)
        if x + wl > x1:
            wl = x1 - x
        if wl > h:
            cv.poly([(x, y - h / 2), (x + wl, y - h / 2), (x + wl, y + h / 2), (x, y + h / 2)], col)
        x += wl + h * 0.9
        if x >= x1:
            break


def T(pts, cx, cy, s, rot=0.0, mx=1.0):
    c, sn = math.cos(rot), math.sin(rot)
    return [(cx + (x * mx * c - y * sn) * s, cy + (x * mx * sn + y * c) * s) for x, y in pts]



# ------------------------------------------------------------------ pictograms (unit size s, centred at (cx, cy))
def pic_walker(cv, cx, by, s, col, mx=1.0):
    """walking adult, feet at by, height s (SSV pedestrian)"""
    P = lambda x, y: (cx + x * s * mx, by + y * s)
    w = 0.10 * s
    cv.disc(*P(0.02, 0.91), 0.075 * s, col)
    cv.poly([P(-0.07, 0.80), P(0.09, 0.80), P(0.08, 0.46), P(-0.07, 0.46)][:: 1 if mx > 0 else -1], col)
    cv.stroke([P(0.04, 0.48), P(0.13, 0.25), P(0.18, 0.02)], w, col)
    cv.stroke([P(-0.02, 0.48), P(-0.10, 0.25), P(-0.22, 0.05)], w, col)
    cv.stroke([P(0.07, 0.76), P(0.16, 0.58), P(0.19, 0.44)], w * 0.8, col)
    cv.stroke([P(-0.05, 0.76), P(-0.13, 0.60), P(-0.17, 0.46)], w * 0.8, col)


def pic_child(cv, cx, by, s, col, mx=1.0, run=True):
    P = lambda x, y: (cx + x * s * mx, by + y * s)
    w = 0.12 * s
    cv.disc(*P(0.05, 0.88), 0.10 * s, col)
    cv.stroke([P(0.03, 0.74), P(-0.03, 0.45)], w * 1.4, col)
    cv.stroke([P(-0.03, 0.45), P(0.18, 0.25), P(0.20, 0.02)] if run else [P(-0.03, 0.45), P(0.04, 0.02)], w, col)
    cv.stroke([P(-0.03, 0.45), P(-0.18, 0.25), P(-0.32, 0.10)] if run else [P(-0.03, 0.45), P(-0.10, 0.02)], w, col)
    cv.stroke([P(0.03, 0.70), P(0.22, 0.60), P(0.30, 0.68)], w * 0.8, col)
    cv.stroke([P(0.02, 0.70), P(-0.16, 0.58), P(-0.22, 0.48)], w * 0.8, col)


def pic_bike(cv, cx, cy, s, col):
    R = 0.21 * s; w = 0.045 * s
    for x in (-0.30, 0.30):
        cv.disc(cx + x * s, cy, R + w / 2, col, r_in=R - w / 2)
    P = lambda x, y: (cx + x * s, cy + y * s)
    cv.stroke([P(-0.30, 0), P(-0.02, 0), P(-0.12, 0.30), P(-0.30, 0)], w, col)
    cv.stroke([P(-0.12, 0.30), P(0.20, 0.30), P(-0.02, 0)], w, col)
    cv.stroke([P(0.30, 0), P(0.18, 0.36), P(0.12, 0.42)], w, col)
    cv.stroke([P(-0.18, 0.36), P(-0.06, 0.36)], w * 1.3, col)


def pic_car_front(cv, cx, cy, w, col, bg, lights=True):
    P = lambda x, y: (cx + x * w, cy + y * w)
    cv.poly(round_rect(cx - 0.5 * w, cy - 0.16 * w, cx + 0.5 * w, cy + 0.08 * w, 0.06 * w), col)
    cv.poly([P(-0.36, 0.07), P(0.36, 0.07), P(0.27, 0.30), P(-0.27, 0.30)], col)
    cv.poly([P(-0.29, 0.10), P(0.29, 0.10), P(0.22, 0.25), P(-0.22, 0.25)], bg)
    if lights:
        for x in (-0.34, 0.34):
            cv.disc(*P(x, -0.04), 0.075 * w, bg)
    for x in (-0.38, 0.38):
        cv.poly([P(x - 0.08, -0.26), P(x + 0.08, -0.26), P(x + 0.08, -0.14), P(x - 0.08, -0.14)], col)


def pic_bus_side(cv, cx, cy, s, col, bg):
    w, h = s, s * 0.46
    cv.poly(round_rect(cx - w / 2, cy - h / 2 + 0.06 * s, cx + w / 2, cy + h / 2, 0.05 * s), col)
    for i in range(5):
        x0 = cx - w / 2 + 0.07 * s + i * 0.17 * s
        cv.poly([(x0, cy + 0.02 * s), (x0 + 0.13 * s, cy + 0.02 * s), (x0 + 0.13 * s, cy + h / 2 - 0.06 * s), (x0, cy + h / 2 - 0.06 * s)], bg)
    for wx in (-0.28, 0.28):
        cv.disc(cx + wx * s, cy - h / 2 + 0.06 * s, 0.085 * s, bg)
        cv.disc(cx + wx * s, cy - h / 2 + 0.06 * s, 0.062 * s, col)
        cv.disc(cx + wx * s, cy - h / 2 + 0.06 * s, 0.025 * s, bg)


def pic_cow(cv, cx, cy, s, col):
    P = lambda x, y: (cx + x * s, cy + y * s)
    cv.poly(round_rect(cx - 0.34 * s, cy - 0.02 * s, cx + 0.20 * s, cy + 0.20 * s, 0.05 * s), col)
    cv.poly([P(0.16, 0.20), P(0.30, 0.22), P(0.40, 0.12), P(0.38, 0.06), P(0.24, 0.08), P(0.16, 0.04)], col)
    cv.stroke([P(0.28, 0.22), P(0.27, 0.29)], 0.03 * s, col); cv.stroke([P(0.33, 0.21), P(0.36, 0.27)], 0.03 * s, col)
    for x in (-0.30, -0.20, 0.08, 0.16):
        cv.stroke([P(x, 0.02), P(x, -0.22)], 0.055 * s, col)
    cv.stroke([P(-0.34, 0.17), P(-0.40, 0.02), P(-0.39, -0.08)], 0.03 * s, col)
    cv.poly([P(-0.14, -0.02), P(-0.02, -0.02), P(-0.06, -0.08)], col)


def pic_worker(cv, cx, cy, s, col):
    P = lambda x, y: (cx + x * s, cy + y * s)
    cv.poly(arc(cx + 0.20 * s, cy - 0.24 * s, 0.20 * s, 0.13 * s, 0, 180, 10), col)                        # heap
    cv.disc(*P(-0.04, 0.30), 0.06 * s, col)                                                                 # head
    cv.poly([P(-0.13, 0.22), P(0.02, 0.24), P(0.06, 0.02), P(-0.08, 0.00)], col)                           # torso, bent
    cv.stroke([P(0.03, 0.03), P(0.10, -0.10), P(0.12, -0.24)], 0.06 * s, col)
    cv.stroke([P(-0.06, 0.02), P(-0.16, -0.12), P(-0.20, -0.24)], 0.06 * s, col)
    cv.stroke([P(0.00, 0.18), P(0.12, 0.05)], 0.045 * s, col); cv.stroke([P(-0.08, 0.18), P(0.06, 0.08)], 0.045 * s, col)
    cv.stroke([P(-0.06, 0.20), P(0.24, -0.16)], 0.03 * s, col)                                              # shovel shaft
    cv.poly([P(0.22, -0.13), P(0.30, -0.19), P(0.26, -0.25), P(0.18, -0.19)], col)


def pic_rocks(cv, cx, cy, s, col):
    P = lambda x, y: (cx + x * s, cy + y * s)
    cv.poly([P(0.08, -0.26), P(0.32, -0.26), P(0.32, 0.30), P(0.22, 0.32), P(0.18, 0.20), P(0.21, 0.08), P(0.12, -0.04), P(0.14, -0.16)], col)
    for (x, y, r) in ((0.02, 0.20, 0.035), (-0.06, 0.06, 0.05), (-0.02, -0.08, 0.045), (-0.14, -0.20, 0.06), (0.02, -0.22, 0.04)):
        cv.poly(ngon(6, r * s, cx + x * s, cy + y * s, phase=0.4 + x * 3), col)


def pic_slippery(cv, cx, cy, s, col, bg):
    sub = Canvas  # noqa
    w = 0.42 * s; rot = math.radians(-18)
    car = [(-0.5, -0.16), (0.5, -0.16), (0.5, 0.08), (0.36, 0.08), (0.27, 0.30), (-0.27, 0.30), (-0.36, 0.08), (-0.5, 0.08)]
    cv.poly(T(car, cx + 0.04 * s, cy + 0.12 * s, w, rot), col)
    cv.poly(T([(-0.29, 0.10), (0.29, 0.10), (0.22, 0.25), (-0.22, 0.25)], cx + 0.04 * s, cy + 0.12 * s, w, rot), bg)
    for dx in (-0.10, 0.08):
        pts = [(cx + dx * s + 0.06 * s * math.sin(t * 2.6), cy - 0.02 * s - t * 0.28 * s) for t in np.linspace(0, 1, 12)]
        cv.stroke(pts, 0.035 * s, col)


def pic_curve(cv, cx, cy, s, col, right=True):
    m = 1 if right else -1
    pts = [(cx - 0.06 * s * m, cy - 0.30 * s), (cx - 0.06 * s * m, cy - 0.02 * s)]
    pts += [(cx + m * (0.10 * s - 0.16 * s * math.cos(math.radians(a))), cy - 0.02 * s + 0.16 * s * math.sin(math.radians(a))) for a in np.linspace(0, 80, 10)]
    cv.stroke(pts, 0.085 * s, col)
    tip = pts[-1]
    cv.poly([(tip[0] - 0.04 * s * m, tip[1] - 0.045 * s), (tip[0] + 0.08 * s * m, tip[1] + 0.005 * s), (tip[0] - 0.04 * s * m, tip[1] + 0.045 * s)], col)


def arrow_poly(L, shaft, head_w, head_l):
    """arrow along +x from -L/2 to +L/2"""
    return [(-L / 2, -shaft / 2), (L / 2 - head_l, -shaft / 2), (L / 2 - head_l, -head_w / 2), (L / 2, 0), (L / 2 - head_l, head_w / 2),
            (L / 2 - head_l, shaft / 2), (-L / 2, shaft / 2)]


def tri_up(S):
    h = S * math.sqrt(3) / 2
    return [(-S / 2, -h / 2), (S / 2, -h / 2), (0, h / 2)], h




# ------------------------------------------------------------------ sign families (Normalformat, SSV Anhang 1)
def danger(name, draw):
    """1.xx: equilateral triangle 90 cm, red border 7 cm, white field, rounded corners, black symbol"""
    S = 0.90; tri, h = tri_up(S)
    cv = cell(name, S, h, C_WHITE)
    cv.bg(C_RED)
    outer = rounded_poly(ccw(tri), 0.035)
    cv.poly(outer, C_RED)
    cv.poly(rounded_poly(inset_poly(ccw(tri), 0.07), 0.012), C_WHITE)
    draw(cv, 0.0, -h / 2 + h / 3 + 0.005)      # centroid of the field
    put(name, cv)


def prohib(name, draw=None, field=None, ring=True):
    """2.xx prohibition: Ø 60, red ring 9 cm (0.15 D, measured on the TCS booklet 2.30), white field"""
    cv = cell(name, 0.60, 0.60, C_RED)
    cv.disc(0, 0, 0.30, C_RED)
    cv.disc(0, 0, 0.21 if ring else 0.30, field if field is not None else C_WHITE)
    if draw:
        draw(cv)
    put(name, cv)


def mandatory(name, draw):
    """2.3x / 2.6x mandatory: Ø 60 blue, white rim 0.9 cm, white symbol"""
    cv = cell(name, 0.60, 0.60, C_WHITE)
    cv.disc(0, 0, 0.30, C_WHITE); cv.disc(0, 0, 0.291, C_BLUE)
    draw(cv); put(name, cv)


def blue_rect(name, W, H, draw):
    """4.xx info: blue, white rim 1 cm"""
    cv = cell(name, W, H, C_WHITE)
    cv.poly([(-W / 2 + 0.01, -H / 2 + 0.01), (W / 2 - 0.01, -H / 2 + 0.01), (W / 2 - 0.01, H / 2 - 0.01), (-W / 2 + 0.01, H / 2 - 0.01)], C_BLUE)
    draw(cv); put(name, cv)






def draw_procedural():
    """fallback / non-SSV cells (an SVG-derived cell of the same name wins: put() skips it)"""
    rng = np.random.default_rng(5)

    # ---------------------------------------------------------------- 3.xx priority
    cv = cell('stop', 0.60, 0.60, C_WHITE); r = 0.30 / math.cos(math.pi / 8)
    cv.poly(ngon(8, r), C_WHITE); cv.poly(ngon(8, r - 0.025 / math.cos(math.pi / 8)), C_RED)
    cv.text('STOP', 0, 0, 0.19, C_WHITE, sx=0.86); put('stop', cv)
    S = 0.90; h = S * math.sqrt(3) / 2
    tri = ccw([(-S / 2, h / 2), (0, -h / 2), (S / 2, h / 2)])
    cv = cell('giveway', S, h, C_RED)
    cv.poly(rounded_poly(tri, 0.035), C_RED); cv.poly(rounded_poly(inset_poly(tri, 0.07), 0.012), C_WHITE); put('giveway', cv)
    for nm in ('mainroad', 'mainroad_end'):
        d = 0.50 / math.sqrt(2)
        cv = cell(nm, 2 * d, 2 * d, C_WHITE)
        dia = lambda r: [(0, -r), (r, 0), (0, r), (-r, 0)]
        # SSV 3.03: black edge 2.5 cm, white band, yellow square (side 0.6 of the plate)
        cv.poly(dia(d), C_BLACK); cv.poly(dia(d - 0.025 * math.sqrt(2)), C_WHITE); cv.poly(dia(d * 0.60), C_YEL)
        if nm == 'mainroad_end':
            cv.poly(T([(-0.21, -0.03), (0.21, -0.03), (0.21, 0.03), (-0.21, 0.03)], 0, 0, 1.0, math.radians(45)), C_BLACK)
        put(nm, cv)
    danger('prio_right', lambda cv, cx, cy: (cv.stroke([(cx - 0.11, cy - 0.11), (cx + 0.11, cy + 0.11)], 0.055, C_BLACK),
                                             cv.stroke([(cx - 0.11, cy + 0.11), (cx + 0.11, cy - 0.11)], 0.055, C_BLACK)))

    # ---------------------------------------------------------------- 1.xx danger
    danger('curve_r', lambda cv, cx, cy: pic_curve(cv, cx, cy, 0.62, C_BLACK, True))
    danger('curve_l', lambda cv, cx, cy: pic_curve(cv, cx, cy, 0.62, C_BLACK, False))
    danger('slippery', lambda cv, cx, cy: pic_slippery(cv, cx, cy, 0.62, C_BLACK, C_WHITE))

    def slope(cv, cx, cy, up):
        m = 1 if up else -1
        b = cy - 0.16
        cv.poly(ccw([(cx - 0.25 * m, b), (cx + 0.25 * m, b), (cx + 0.25 * m, b + 0.20)]), C_BLACK)
        cv.text('10%', cx - 0.03 * m, b + 0.19, 0.075, C_BLACK, rot=math.atan2(0.20, 0.50) * m)
    danger('descent', lambda cv, cx, cy: slope(cv, cx, cy, False))
    danger('ascent', lambda cv, cx, cy: slope(cv, cx, cy, True))
    danger('rockfall', lambda cv, cx, cy: pic_rocks(cv, cx, cy, 0.62, C_BLACK))
    danger('roadworks', lambda cv, cx, cy: pic_worker(cv, cx, cy, 0.62, C_BLACK))

    def zebra_ahead(cv, cx, cy):
        for i in range(5):
            x = cx - 0.17 + i * 0.075
            cv.poly([(x, cy - 0.17), (x + 0.04, cy - 0.17), (x + 0.055, cy - 0.12), (x + 0.015, cy - 0.12)], C_BLACK)
        pic_walker(cv, cx, cy - 0.13, 0.30, C_BLACK)
    danger('crossing_ahead', zebra_ahead)
    danger('children', lambda cv, cx, cy: (pic_child(cv, cx - 0.08, cy - 0.15, 0.24, C_BLACK), pic_child(cv, cx + 0.09, cy - 0.15, 0.28, C_BLACK)))
    danger('cattle', lambda cv, cx, cy: (pic_cow(cv, cx, cy + 0.02, 0.48, C_BLACK), cv.stroke([(cx - 0.22, cy - 0.12), (cx + 0.22, cy - 0.12)], 0.012, C_BLACK)))

    def lights(cv, cx, cy):
        for i, c in enumerate((srgb(0xd8201c), srgb(0xf2c400), srgb(0x18a04a))):
            cv.disc(cx, cy + 0.10 - i * 0.095, 0.038, C_BLACK); cv.disc(cx, cy + 0.10 - i * 0.095, 0.031, c)
    danger('signals_ahead', lights)
    danger('danger', lambda cv, cx, cy: (cv.poly([(cx - 0.028, cy + 0.17), (cx + 0.028, cy + 0.17), (cx + 0.016, cy - 0.06), (cx - 0.016, cy - 0.06)], C_BLACK),
                                         cv.disc(cx, cy - 0.12, 0.028, C_BLACK)))

    # ---------------------------------------------------------------- 2.xx prohibition / speed
    prohib('novehicles')
    prohib('noentry', field=C_RED, ring=False, draw=lambda cv: cv.poly([(-0.235, -0.06), (0.235, -0.06), (0.235, 0.06), (-0.235, 0.06)], C_WHITE))
    for v in ('30', '50', '60', '80'):   # 2026-12-17: white edge 1.2 cm, red ring 7.3 cm, DIN digits 0.34 D
        cv = cell(f'speed{v}', 0.60, 0.60, C_WHITE)
        cv.disc(0, 0, 0.30, C_WHITE); cv.disc(0, 0, 0.288, C_RED); cv.disc(0, 0, 0.215, C_WHITE)
        speed_digits(cv, v, C_BLACK, 0.60)
        put(f'speed{v}', cv)

    def no_overtake(cv):
        pic_car_front(cv, -0.085, -0.01, 0.15, C_RED, C_WHITE); pic_car_front(cv, 0.085, -0.01, 0.15, C_BLACK, C_WHITE)
    prohib('noovertaking', no_overtake)
    prohib('nostopping', field=C_BLUE, draw=lambda cv: (cv.stroke([(-0.15, -0.15), (0.15, 0.15)], 0.07, C_RED), cv.stroke([(-0.15, 0.15), (0.15, -0.15)], 0.07, C_RED)))
    prohib('noparking', field=C_BLUE, draw=lambda cv: cv.stroke([(-0.15, 0.15), (0.15, -0.15)], 0.07, C_RED))
    cv = cell('speed_end', 0.60, 0.60, C_WHITE)
    cv.disc(0, 0, 0.30, C_BLACK); cv.disc(0, 0, 0.292, C_WHITE); speed_digits(cv, '60', C_GREY, 0.60)
    for o in np.linspace(-0.06, 0.06, 5):
        cv.stroke([(-0.24 + o * 1.4, -0.24 - o * 1.4), (0.24 + o * 1.4, 0.24 - o * 1.4)], 0.012, C_BLACK)
    put('speed_end', cv)
    # ---------------------------------------------------------------- mandatory (blue discs)
    mandatory('keepright', lambda cv: cv.poly(T(arrow_poly(0.40, 0.085, 0.20, 0.13), 0, 0, 1.0, math.radians(-45)), C_WHITE))

    def roundabout(cv):
        for k in range(3):
            a0 = 90 + k * 120
            pts = arc(0, 0, 0.155, 0.155, a0 + 18, a0 + 88, 10)
            cv.stroke(pts, 0.05, C_WHITE)
            ang = math.radians(a0 + 88); tx, ty = 0.155 * math.cos(ang), 0.155 * math.sin(ang)
            d = (-math.sin(ang), math.cos(ang))
            nn = (math.cos(ang), math.sin(ang))
            cv.poly([(tx + nn[0] * 0.065, ty + nn[1] * 0.065), (tx + d[0] * 0.08, ty + d[1] * 0.08), (tx - nn[0] * 0.065, ty - nn[1] * 0.065)], C_WHITE)
    mandatory('roundabout', roundabout)
    mandatory('cycle', lambda cv: pic_bike(cv, 0, -0.04, 0.42, C_WHITE))
    mandatory('footpath', lambda cv: (pic_walker(cv, -0.05, -0.20, 0.38, C_WHITE), pic_child(cv, 0.11, -0.20, 0.20, C_WHITE, run=False)))
    mandatory('footcycle', lambda cv: (pic_walker(cv, -0.03, 0.01, 0.20, C_WHITE), pic_child(cv, 0.07, 0.01, 0.11, C_WHITE, run=False),
                                       pic_bike(cv, 0, -0.14, 0.22, C_WHITE)))
    mandatory('buslane', lambda cv: pic_bus_side(cv, 0, 0, 0.40, C_WHITE, C_BLUE))

    # ---------------------------------------------------------------- zones
    def zone(name, num, end=False):
        cv = cell(name, 0.50, 0.70, C_WHITE)
        cv.stroke([(-0.24, -0.34), (0.24, -0.34), (0.24, 0.34), (-0.24, 0.34)], 0.01, C_BLACK, closed=True)
        cv.text('ZONE', 0, 0.255, 0.075, C_BLACK, sx=0.95)
        ring = C_GREY if end else C_RED
        cv.disc(0, -0.05, 0.205, ring); cv.disc(0, -0.05, 0.150, C_WHITE)
        speed_digits(cv, num, C_GREY if end else C_BLACK, 0.41, cy=-0.05)
        if end:
            for o in (-0.025, 0.0, 0.025):
                cv.stroke([(-0.23 + o, -0.33 - o), (0.23 + o, 0.33 - o)], 0.008, C_BLACK)
        put(name, cv)
    zone('zone30', '30'); zone('zone30_end', '30', end=True)
    cv = cell('zone20', 0.70, 0.50, C_WHITE)
    cv.stroke([(-0.34, -0.24), (0.34, -0.24), (0.34, 0.24), (-0.34, 0.24)], 0.01, C_BLACK, closed=True)
    cv.text('ZONE', 0, 0.17, 0.07, C_BLACK, sx=0.95)
    cv.poly([(-0.30, -0.21), (0.20, -0.21), (0.20, 0.11), (-0.30, 0.11)], C_BLUE)
    pic_walker(cv, -0.24, -0.19, 0.17, C_WHITE)
    pic_car_front(cv, -0.10, -0.03, 0.11, C_WHITE, C_BLUE)
    cv.poly([(0.01, -0.01), (0.12, -0.01), (0.12, 0.06), (0.065, 0.10), (0.01, 0.06)], C_WHITE)
    cv.poly([(0.05, -0.01), (0.075, -0.01), (0.075, 0.03), (0.05, 0.03)], C_BLUE)
    pic_child(cv, -0.04, -0.17, 0.10, C_WHITE)
    pic_walker(cv, -0.02, -0.03, 0.09, C_WHITE)
    cv.disc(0.20, -0.105, 0.105, C_RED); cv.disc(0.20, -0.105, 0.077, C_WHITE)
    hd = DIGIT_H * 0.21; cv.fill(DFONT.outline('20', 0.20, -0.105 - hd / 2, hd * DFONT.cap_h / digit_h_units(DFONT), DIGIT_SX, 'c'), C_BLACK, 'nonzero')
    put('zone20', cv)

    # ---------------------------------------------------------------- 4.xx information
    blue_rect('oneway', 0.50, 0.50, lambda cv: cv.poly(T(arrow_poly(0.40, 0.065, 0.155, 0.13), 0, 0, 1.0, math.pi / 2), C_WHITE))
    blue_rect('parking', 0.50, 0.50, lambda cv: cv.text('P', 0.01, 0, 0.34, C_WHITE))

    def crossing(cv):
        tri = [(-0.215, -0.17), (0.215, -0.17), (0.0, 0.215)]
        cv.poly(tri, C_WHITE)
        for i in range(5):
            x = -0.15 + i * 0.066
            cv.poly([(x, -0.155), (x + 0.034, -0.155), (x + 0.046, -0.112), (x + 0.012, -0.112)], C_BLACK)
        pic_walker(cv, 0.0, -0.125, 0.25, C_BLACK)
    blue_rect('crossing', 0.50, 0.70, crossing)

    def deadend(cv):
        cv.poly([(-0.045, -0.24), (0.045, -0.24), (0.045, 0.10), (-0.045, 0.10)], C_WHITE)
        cv.poly([(-0.14, 0.10), (0.14, 0.10), (0.14, 0.17), (-0.14, 0.17)], C_RED)
    blue_rect('deadend', 0.50, 0.50, deadend)

    def tunnel(cv):
        cv.poly([(-0.175, 0.0), (0.175, 0.0), (0.175, 0.30), (-0.175, 0.30)], C_WHITE)
        portal = [(-0.11, 0.045), (0.11, 0.045)] + arc(0, 0.16, 0.11, 0.11, 0, 180, 12)[0:] + []
        cv.poly([(-0.135, 0.035), (0.135, 0.035), (0.135, 0.18)] + arc(0, 0.18, 0.135, 0.10, 0, 180, 12)[1:] + [(-0.135, 0.18)], C_BLACK)
        cv.poly([(-0.10, 0.035), (0.10, 0.035), (0.10, 0.17)] + arc(0, 0.17, 0.10, 0.075, 0, 180, 12)[1:] + [(-0.10, 0.17)], C_WHITE)
        cv.poly([(-0.085, 0.035), (0.085, 0.035), (0.085, 0.165)] + arc(0, 0.165, 0.085, 0.063, 0, 180, 12)[1:] + [(-0.085, 0.165)], C_BLACK)
    blue_rect('tunnel', 0.50, 0.70, tunnel)
    # Ortstafeln 4.27 / 4.29 (100 x 60, name blank): thin rim at the edge
    cv = cell('town_main', 1.0, 0.60, C_WHITE, ppm=256)
    cv.poly([(-0.49, -0.29), (0.49, -0.29), (0.49, 0.29), (-0.49, 0.29)], C_BLUE); put('town_main', cv)
    cv = cell('town_minor', 1.0, 0.60, C_BLACK, ppm=256)
    cv.poly([(-0.488, -0.288), (0.488, -0.288), (0.488, 0.288), (-0.488, 0.288)], C_WHITE); put('town_minor', cv)
    # Zusatztafel (Art. 63 SSV): "Zubringerdienst gestattet" (generic regulation text)
    cv = cell('sub_zubringer', 0.60, 0.20, C_WHITE, ppm=320)
    cv.stroke([(-0.293, -0.093), (0.293, -0.093), (0.293, 0.093), (-0.293, 0.093)], 0.007, C_BLACK, closed=True)
    cv.text('Zubringerdienst', 0, 0.035, 0.042, C_BLACK); cv.text('gestattet', 0, -0.040, 0.042, C_BLACK)
    put('sub_zubringer', cv)

    # ---------------------------------------------------------------- letterbox fronts (photos 18 / 19): panel + plain "DIE POST"
    for nm, W, H, ptop in (('post_front', 0.46, 0.60, 0.17), ('post_front_tall', 0.48, 1.20, 0.47)):
        cv = cell(nm, W, H, C_POST, ppm=256)
        cv.poly(round_rect(-W / 2 + 0.035, ptop - 0.17, W / 2 - 0.035, ptop, 0.01), C_PAPER)
        for i in range(5):
            greek(cv, -W / 2 + 0.05, 0.02, ptop - 0.03 - i * 0.025, 0.008, C_GREY, rng, words=3)
        cv.text('09.30', -W / 2 + 0.17, ptop - 0.06, 0.016, C_BLACK, align='l')
        cv.poly([(0.10, ptop - 0.14), (W / 2 - 0.05, ptop - 0.14), (W / 2 - 0.05, ptop - 0.08), (0.10, ptop - 0.08)], srgb(0x333333))
        cv.text('DIE POST', W / 2 - 0.05, -H / 2 + 0.09 if H < 1 else -0.05, 0.022, C_BLACK, align='r')
        cv.disc(-W / 2 + 0.06, -H / 2 + 0.07 if H < 1 else 0.02, 0.008, srgb(0x777777))
        put(nm, cv)
    # Robidog front (photo 30): dog pictogram only, no wordmark. [roads r6, Alain] our own plain black silhouette in the pose of
    # the real one: profile facing left, squatting (hind legs bent under a low rump, back sloping down, tail up), a small heap
    cv = cell('robidog_front', 0.40, 0.50, C_ROBI, ppm=256)
    dog = [(-0.140, -0.072), (-0.125, -0.060), (-0.112, -0.048), (-0.100, -0.030), (-0.092, -0.050), (-0.080, -0.062),
           (-0.055, -0.070), (-0.010, -0.088), (0.030, -0.110), (0.038, -0.112), (0.060, -0.075), (0.067, -0.079),
           (0.046, -0.121), (0.042, -0.142), (0.031, -0.176), (-0.002, -0.178), (0.004, -0.167), (0.000, -0.150),
           (-0.040, -0.122), (-0.054, -0.132), (-0.054, -0.178), (-0.081, -0.178), (-0.072, -0.170), (-0.079, -0.110),
           (-0.104, -0.086), (-0.130, -0.081)]
    ink = srgb(0x0c0d0b)
    cv.poly(dog, ink)
    cv.disc(-0.118, -0.058, 0.004, C_ROBI)                      # the eye, left open in the silhouette
    for cx, cy, r in ((0.095, -0.171, 0.016), (0.096, -0.158, 0.011), (0.097, -0.148, 0.006)):   # the heap
        cv.disc(cx, cy, r, ink)
    put('robidog_front', cv)
    # hydrant number plates (oval)
    for nm, bg, fg, rim in (('hydno_white', C_WHITE, C_RED, C_RED), ('hydno_red', C_RED, C_WHITE, C_WHITE)):
        cv = cell(nm, 0.12, 0.06, rim, ppm=800)
        cv.poly([(x * 0.056 / 0.06, y) for x, y in ngon(24, 0.06, phase=0)], rim)
        cv.poly([(x * 0.050 / 0.06, y * 0.85) for x, y in ngon(24, 0.06 * 0.85, phase=0)], bg)
        cv.text('123', 0, 0, 0.026, fg, sx=0.9); put(nm, cv)

    # ---------------------------------------------------------------- hiking (unchanged design)
    for kind, tip in (('hike', None), ('hike_mtn', (C_WHITE, C_RED, C_WHITE)), ('hike_alp', (C_BLUE, C_WHITE, C_BLUE))):
        for side in ('R', 'L'):
            cv = cell(f'{kind}_{side}', 0.60, 0.15, C_HIKE, ppm=512)
            sg = 1 if side == 'R' else -1
            if tip:
                x0 = 0.19 * sg
                for j, colr in enumerate(tip):
                    y0 = 0.075 - j * 0.05
                    cv.poly([(min(x0, 0.30 * sg), y0 - 0.05), (max(x0, 0.30 * sg), y0 - 0.05), (max(x0, 0.30 * sg), y0), (min(x0, 0.30 * sg), y0)], colr)
            xa, xb = (-0.27, 0.07) if side == 'R' else (-0.07, 0.27)
            for i, y in enumerate((0.040, 0.0, -0.040)):
                greek(cv, xa, xb - 0.08 * (i == 2), y, 0.017, C_BLACK, rng, words=2)
            tx = (0.10, 0.17) if side == 'R' else (-0.17, -0.10)
            for y in (0.040, 0.0, -0.040):
                greek(cv, tx[0], tx[1], y, 0.017, C_BLACK, rng, words=1)
            put(f'{kind}_{side}', cv)
    cv = cell('hike_loc', 0.40, 0.12, C_WHITE, ppm=512)
    greek(cv, -0.16, 0.16, 0.02, 0.026, C_BLACK, rng, words=2); greek(cv, -0.07, 0.07, -0.032, 0.014, C_BLACK, rng, words=2); put('hike_loc', cv)
    # Swiss flag, stripes, mirror frame
    cv = cell('flag', 1.5, 1.5, C_RED, ppm=128); u = 1.5 / 32
    cv.poly([(-3 * u, -10 * u), (3 * u, -10 * u), (3 * u, 10 * u), (-3 * u, 10 * u)], C_WHITE)
    cv.poly([(-10 * u, -3 * u), (10 * u, -3 * u), (10 * u, 3 * u), (-10 * u, 3 * u)], C_WHITE); put('flag', cv)
    cv = cell('stripes', 0.25, 0.85, C_YEL, ppm=256)
    X, Y = np.meshgrid(cv.xs, cv.ys); m = ((X + Y) % 0.20) < 0.10; cv.img[m] = C_BLACK; put('stripes', cv)





# ====================================================================== SSV signs from the official diagrams
def _sign_cell(name):
    shape, W, H, ssv, title, stem, mirror, _ = SIGNS[name]
    S = svg(stem) if stem else None
    if S is None:
        return False
    cv = cell(name, W, H, C_WHITE if shape in ('rect',) else srgb(0x808080))
    if shape in ('tri', 'tri_down', 'disc', 'oct', 'dia'):
        # outside the sign outline the cell is never sampled; fill with the rim colour so bilinear edges stay clean
        rim = S[1][0][1]
        cv.bg(rim)
    items = S[1]
    if name.startswith('speed') and name != 'speed_end':
        return False      # 2026-12-17: drawn procedurally (DIN digits 0.34 D, white edge, narrower ring), see draw_procedural
    if False:
        # official ring + field; digits re-set in the sign font, fitted to the diagram's own digits
        blk = [it for it in items if tuple(np.round(it[1], 2)) == tuple(np.round(C_BLACK, 2))]
        bid = {id(it) for it in blk}
        keep = [it for it in items if id(it) not in bid]      # identity test: 'in' compared numpy arrays and crashed
        R.draw_svg(cv, (S[0], keep, S[2]), mirror=mirror)
        P = np.concatenate([p for it in blk for p in it[0]], 0)
        vb = S[0]
        bx0, by0, bx1, by1 = P[:, 0].min(), P[:, 1].min(), P[:, 0].max(), P[:, 1].max()
        cap = (by1 - by0) / vb[3] * H; wid = (bx1 - bx0) / vb[2] * W
        cx = ((bx0 + bx1) / 2 - vb[0]) / vb[2] * W - W / 2; cyb = H / 2 - (by1 - vb[1]) / vb[3] * H
        v = name[5:]
        sx = wid / FONT.advance('50', cap)          # the diagram shows a 2-digit number: keep its width per 2 digits
        cv.fill(FONT.outline(v, cx, cyb, cap, sx, 'c'), C_BLACK, 'nonzero')
    else:
        R.draw_svg(cv, S, mirror=mirror)
    put(name, cv, 'svg:' + os.path.basename(svg_path(stem)))
    return True


# ====================================================================== dynamic faces (signface): blanks, presets, samples
DEFAULT_L = {'wegweiser1': 1.6, 'wegweiser2': 1.9, 'streetname': 0.9, 'business': 1.1}
PRESETS = {}
SAMPLES = {}


def face_cell(name, F, ppm=None, blank=False, src='signface'):
    cv = cell(name, F.W, F.H, srgb(0x808080), ppm or PPM)
    skip = {id(o) for o in getattr(F, 'content_ops', [])} if blank else set()
    for op in F.ops:
        if id(op) not in skip:
            cv.fill(op[1], srgb(op[2]), op[3])
    put(name, cv, src, shaped=getattr(F, 'meta', {}).get('family') in ('wegweiser', 'business'))
    return F


def dyn_faces():
    meta = {}
    for part, (fam, sc, d, n) in DYN.items():
        right = d != 'L'
        if fam == 'wegweiser':
            L = DEFAULT_L[f'wegweiser{n}']
            F = SF.wegweiser(FONT, sc, ['Wilderswil', 'Interlaken'][:n], right, L=L)
        elif fam == 'streetname':
            F = SF.streetname(FONT, sc, 'Dorfstrasse', L=DEFAULT_L['streetname'])
        elif fam == 'business':
            F = SF.business(FONT, sc, 'Schreinerei', right, L=DEFAULT_L['business'])
        else:
            F = SF.advance_sign(FONT, sc, ADV_SAMPLE)
        face_cell(part, F, ppm=160, blank=True)
        meta[part] = {k: (round(v, 4) if isinstance(v, float) else v) for k, v in F.meta.items() if k not in ('lines',)}
    # fixed presets: full faces for the dynamic parts (length via the part's L slice)
    for sc in ('blue', 'white'):
        for d in ('R', 'L'):
            for key, txt in (('alle', 'Alle Richtungen'), ('andere', 'Andere Richtungen')):
                F = SF.wegweiser(FONT, sc, [txt], d == 'R')
                face_cell(f'preset_{key}_{sc}_{d}', F, ppm=160); PRESETS[f'preset_{key}_{sc}_{d}'] = {'part': f'wegweiser_{sc}_{d}1', 'L': round(F.W, 3), 'text': txt}
    for d in ('R', 'L'):
        F = SF.wegweiser(FONT, 'white', ['Zentrum'], d == 'R')
        face_cell(f'preset_zentrum_{d}', F, ppm=160); PRESETS[f'preset_zentrum_{d}'] = {'part': f'wegweiser_white_{d}1', 'L': round(F.W, 3), 'text': 'Zentrum'}
        F = SF.wegweiser(FONT, 'white', ['Bahnhof'], d == 'R', pictos=['train'])
        face_cell(f'preset_bahnhof_{d}', F, ppm=160); PRESETS[f'preset_bahnhof_{d}'] = {'part': f'wegweiser_white_{d}1', 'L': round(F.W, 3), 'text': 'Bahnhof', 'picto': 'train'}
    return meta


ADV_SAMPLE = [{'angle': 0, 'lines': ['Grindelwald']}, {'angle': -90, 'lines': ['Lauterbrunnen']},
              {'angle': 90, 'lines': ['Interlaken'], 'shield': ('main', '8')}]


def samples():
    """example faces for the review sheet scenes (the app draws real OSM names with the same rules)"""
    S = [('smp_weg_a', SF.wegweiser(FONT, 'blue', ['Interlaken'], True, pictos=[('main', '8')]), 'wegweiser_blue_R1'),
         ('smp_weg_b', SF.wegweiser(FONT, 'blue', ['Grindelwald', 'Lauterbrunnen'], False), 'wegweiser_blue_L2'),
         ('smp_weg_c', SF.wegweiser(FONT, 'white', ['Wilderswil'], True), 'wegweiser_white_R1'),
         ('smp_weg_d', SF.wegweiser(FONT, 'green', ['Bern', 'Thun'], True, pictos=['motorway']), 'wegweiser_green_R2'),
         ('smp_adv', SF.advance_sign(FONT, 'blue', ADV_SAMPLE), 'advance_blue'),
         ('smp_adv_w', SF.advance_sign(FONT, 'white', [{'angle': 0, 'lines': ['Isenfluh']}, {'angle': -45, 'lines': ['Sulwald']}]), 'advance_white'),
         ('smp_st_blue', SF.streetname(FONT, 'blue', 'Dorfstrasse'), 'streetname_blue'),
         ('smp_st_brown', SF.streetname(FONT, 'brown', 'Mühlefeldstrasse'), 'streetname_brown'),
         ('smp_st_white', SF.streetname(FONT, 'white', 'Bahnhofstrasse'), 'streetname_white'),
         ('smp_st_long', SF.streetname(FONT, 'blue', 'Obere Gletscherstrasse'), 'streetname_blue'),
         ('smp_biz_a', SF.business(FONT, 'white', 'Schreinerei Huber', True, dot=0xe2001a), 'business_white_R'),
         ('smp_biz_b', SF.business(FONT, 'white', 'Garage Zurbuchen', True), 'business_white_R'),
         ('smp_biz_c', SF.business(FONT, 'brown', 'Hotel Bergblick', False), 'business_brown_L'),
         ('smp_biz_d', SF.business(FONT, 'white', 'Käserei', False, dot=0x00975f), 'business_white_L'),
         ('smp_ort_main', SF.ortstafel(FONT, 'main', 'Grindelwald', 'BE'), 'ortstafel_main'),
         ('smp_ort_minor', SF.ortstafel(FONT, 'minor', 'Wengen'), 'ortstafel_minor')]
    for name, F, part in S:
        face_cell(name, F, ppm=128)
        SAMPLES[name] = {'part': part, 'L': round(F.W, 3), 'H': round(F.H, 3)}


# ====================================================================== bus stop plates, timetable
def bus_faces():
    F = SF.busstop_plate(FONT, 'post', '', '', '')
    face_cell('busstop', F, blank=True)
    F = SF.busstop_plate(FONT, 'blue', '', '', '')
    face_cell('busstop_blue', F, blank=True)
    F = SF.busstop_plate(FONT, 'post', 'Grindelwald, Grund', '121', 'Bussalp')
    face_cell('smp_busstop', F, ppm=300); SAMPLES['smp_busstop'] = {'part': 'bus_stop'}
    F = SF.busstop_plate(FONT, 'blue', 'Wilderswil, Dorf', '103', 'Saxeten', operator='Bus')
    face_cell('smp_busstop_blue', F, ppm=300); SAMPLES['smp_busstop_blue'] = {'part': 'bus_stop_blue'}
    rng = np.random.default_rng(3)
    cv = cell('timetable', 0.45, 0.62, C_WHITE, ppm=200)
    cv.poly([(-0.225, 0.25), (0.225, 0.25), (0.225, 0.31), (-0.225, 0.31)], C_POST)
    cv.text('Abfahrt', -0.20, 0.28, 0.022, C_BLACK, align='l')
    for col_ in (-0.2, 0.02):
        for i in range(14):
            greek(cv, col_, col_ + 0.18, 0.20 - i * 0.032, 0.010, C_GREY, rng, words=4)
    put('timetable', cv)


# ====================================================================== "Heute Abstimmung" and "Abfall macht mich krank!"
def vote_face():
    W, H = 0.90, 1.20
    cv = cell('vote', W, H, C_WHITE, ppm=200)
    cv.stroke([(-W / 2 + 0.006, -H / 2 + 0.006), (W / 2 - 0.006, -H / 2 + 0.006), (W / 2 - 0.006, H / 2 - 0.006), (-W / 2 + 0.006, H / 2 - 0.006)], 0.012, srgb(0x9a9a9a), closed=True, cap='butt')
    org = srgb(0xc9622b)
    cv.poly([(-0.42, 0.02), (0.42, 0.02), (0.42, 0.57), (-0.42, 0.57)], org)
    K = C_BLACK; Wt = C_WHITE; lw = 0.026
    # three folded fingers: circles, right to left so the left one overlaps
    for x in (0.27, 0.13, -0.01):
        cv.disc(x, 0.10, 0.078, K); cv.disc(x, 0.10, 0.078 - lw, Wt)
    # palm / thumb: a rounded block under the fingers, outlined, joined to the index finger
    palm = SF._rrect(-0.27, -0.10, 0.33, 0.06, 0.08)
    cv.fill([palm], K, 'nonzero'); cv.fill([SF._rrect(-0.27 + lw, -0.10 + lw, 0.33 - lw, 0.06 - lw, 0.06)], Wt, 'nonzero')
    for x in (0.27, 0.13, -0.01):               # finger circles stay on top of the palm edge
        cv.disc(x, 0.10, 0.078, K); cv.disc(x, 0.10, 0.078 - lw, Wt)
    cv.fill([SF._rrect(-0.20, -0.02, 0.30, 0.03, 0.02)], Wt, 'nonzero')
    # index finger, pointing up (drawn last)
    fin = SF._rrect(-0.30, -0.09, -0.15, 0.53, 0.075, n=8)
    cv.fill([fin], K, 'nonzero'); cv.fill([SF._rrect(-0.30 + lw, -0.09 + lw, -0.15 - lw, 0.53 - lw, 0.075 - lw, n=8)], Wt, 'nonzero')
    cv.fill([SF._rrect(-0.30 + lw, -0.09 + lw, -0.10, 0.02, 0.01)], Wt, 'nonzero')
    cv.stroke([(-0.30 + lw / 2, -0.03), (-0.30 + lw / 2, -0.09)], lw, K)
    cv.fill(FONT.outline('Heute', 0.36, -0.29, 0.085, 1.05, 'r'), C_BLACK, 'nonzero')
    cv.fill(FONT.outline('Abstimmung', 0.36, -0.44, 0.085, 1.05, 'r'), C_BLACK, 'nonzero')
    put('vote', cv)


def litter_face():
    """own cartoon (not a copy of the farmers' poster): cow on a meadow, litter around, headline and thanks"""
    W, H = 1.00, 1.40
    cv = cell('litter', W, H, C_WHITE, ppm=180)
    K = C_BLACK
    cv.fill(FONT.outline('Abfall macht', -0.44, 0.52, 0.10, 1.0, 'l'), K, 'nonzero')
    cv.fill(FONT.outline('mich krank!', -0.44, 0.37, 0.10, 1.0, 'l'), K, 'nonzero')
    sky = srgb(0xbfe1f2); grass = srgb(0x9ccd3c); dark = srgb(0x5e8f1e)
    cv.poly([(-0.46, -0.62), (0.46, -0.62), (0.46, 0.32), (-0.46, 0.32)], sky)
    cv.poly([(-0.46, -0.62), (0.46, -0.62), (0.46, 0.02), (0.1, 0.05), (-0.46, -0.02)], grass)
    for (cx, cy) in ((0.28, 0.24), (0.10, 0.27)):
        cv.disc(cx, cy, 0.04, C_WHITE); cv.disc(cx + 0.05, cy + 0.01, 0.05, C_WHITE)
    # cow: body, patches, head, legs, outline first
    body = SF._rrect(-0.33, -0.18, 0.05, 0.08, 0.07)
    cv.fill([SF._rrect(-0.345, -0.195, 0.065, 0.095, 0.08)], K, 'nonzero'); cv.fill([body], C_WHITE, 'nonzero')
    brown = srgb(0x9a4a1f)
    for (x, y, r) in ((-0.22, 0.0, 0.06), (-0.05, -0.06, 0.05), (-0.29, -0.11, 0.035)):
        cv.disc(x, y, r, brown)
    for x in (-0.29, -0.21, -0.03, 0.03):
        cv.fill([SF._rect(x - 0.026, -0.34, x + 0.026, -0.17)], K, 'nonzero'); cv.fill([SF._rect(x - 0.012, -0.32, x + 0.012, -0.17)], C_WHITE, 'nonzero')
    head = [(0.04, 0.02), (0.15, 0.10), (0.22, 0.04), (0.21, -0.06), (0.14, -0.08), (0.05, -0.02)]
    cv.stroke(head, 0.03, K, closed=True); cv.poly(head, C_WHITE)
    cv.disc(0.195, -0.045, 0.035, srgb(0xf0a8a8)); cv.disc(0.13, 0.04, 0.012, K)
    cv.stroke([(0.11, 0.09), (0.09, 0.15)], 0.018, K); cv.stroke([(0.16, 0.09), (0.19, 0.15)], 0.018, K)
    cv.stroke([(-0.335, 0.02), (-0.39, -0.10)], 0.012, K)
    cv.stroke([(0.17, -0.07), (0.20, -0.12), (0.23, -0.10)], 0.012, srgb(0x2a7a1a))      # sad green tongue / sick
    # litter: can, bottle, paper, bag
    cv.fill([SF._rect(0.18, -0.38, 0.24, -0.30)], srgb(0xd6261c), 'nonzero'); cv.fill([SF._rect(0.18, -0.315, 0.24, -0.30)], srgb(0xc0c0c0), 'nonzero')
    cv.fill([[(0.30, -0.25), (0.40, -0.21), (0.39, -0.18), (0.29, -0.22)]], srgb(0x3d8f3a), 'nonzero')
    cv.fill([[(-0.42, -0.45), (-0.33, -0.43), (-0.35, -0.38), (-0.43, -0.40)]], C_WHITE, 'nonzero')
    cv.stroke([(-0.42, -0.45), (-0.33, -0.43), (-0.35, -0.38), (-0.43, -0.40)], 0.006, K, closed=True)
    cv.fill([SF._rrect(-0.12, -0.50, -0.04, -0.44, 0.015)], srgb(0xf2f2f2), 'nonzero'); cv.stroke([(-0.12, -0.47), (-0.04, -0.47)], 0.006, srgb(0x2b6cc4))
    for i in range(14):
        x = -0.44 + i * 0.065
        cv.stroke([(x, -0.62), (x + 0.01, -0.57)], 0.008, dark)
    cv.fill(FONT.outline('Dankeschön für', 0.43, -0.535, 0.045, 1.0, 'r'), K, 'nonzero')
    cv.fill(FONT.outline('saubere Felder!', 0.43, -0.60, 0.045, 1.0, 'r'), K, 'nonzero')
    put('litter', cv)


# ====================================================================== validation tiles ("generated vs reference")
VAL_DIR = os.path.join(os.path.dirname(SVG_DIR), 'validation')


def _png(arr, path):
    from PIL import Image
    Image.fromarray((np.clip(np.flipud(arr), 0, 1) * 255).astype('uint8')).save(path)


def _render(F, ppm):
    cv = Canvas(F.W, F.H, ppm, srgb(0x808080))
    for op in F.ops:
        cv.fill(op[1], srgb(op[2]), op[3])
    return cv.done()


def _render_svg(stem, Hpx=150):
    S = svg(stem)
    if S is None:
        return None
    vb = S[0]; H = 0.5; W = H * vb[2] / vb[3]
    cv = Canvas(W, H, Hpx / H, srgb(0xd8d8d8)); R.draw_svg(cv, S)
    return cv.done()


def validation():
    os.makedirs(VAL_DIR, exist_ok=True)
    from PIL import Image
    pairs = []
    def svg_pair(key, stem, F, label):
        ref = _render_svg(stem)
        if ref is None:
            return
        gen = _render(F, 150 / F.H * 1.0 if F.H > 0 else 300)
        _png(ref, os.path.join(VAL_DIR, key + '_ref.png')); _png(gen, os.path.join(VAL_DIR, key + '_gen.png'))
        pairs.append({'key': key, 'label': label, 'ref': key + '_ref.png', 'gen': key + '_gen.png', 'refSource': 'SSV diagram (Commons): ' + stem})
    def photo_pair(key, photo, box, F, label, ppm=None):
        p = os.path.join(REF_DIR, photo)
        if not os.path.exists(p):
            return
        im = Image.open(p).convert('RGB').crop(box)
        im.save(os.path.join(VAL_DIR, key + '_ref.png'))
        gen = _render(F, im.height / F.H)
        _png(gen, os.path.join(VAL_DIR, key + '_gen.png'))
        pairs.append({'key': key, 'label': label, 'ref': key + '_ref.png', 'gen': key + '_gen.png', 'refSource': 'photo ' + photo})
    sx = SF.RULES['font']['sxDirection']
    svg_pair('v1_weg_blue', 'CH-Hinweissignal-Wegweiser_für_Hauptstrassen', SF.wegweiser(FONT, 'blue', ['Zürich'], True), '4.32 Wegweiser Hauptstrasse')
    svg_pair('v2_weg_white', 'CH-Hinweissignal-Wegweiser_für_Nebenstrassen', SF.wegweiser(FONT, 'white', [VAL_TEXT.get('weg_white', 'Flims')], True), '4.33 Wegweiser Nebenstrasse')
    svg_pair('v3_weg_green', 'CH-Hinweissignal-Wegweiser_zu_Autobahnen_oder_Autostrassen', SF.wegweiser(FONT, 'green', [VAL_TEXT.get('weg_green', 'Basel')], True), '4.31 Wegweiser Autobahn')
    if 'adv' in VAL_TEXT:
        svg_pair('v4_adv', 'CH-Hinweissignal-Vorwegweiser_auf_Hauptstrassen', SF.advance_sign(FONT, 'blue', VAL_TEXT['adv']), '4.36 Vorwegweiser')
    photo_pair('v5_st_blue', '37_streetname_blue.webp', (178, 351, 432, 425), SF.streetname(FONT, 'blue', 'Weingartenstrasse', L=None), 'street name, blue (photo 37)')
    photo_pair('v6_st_brown', '36_business_arrow.webp', (271, 475, 908, 632), SF.streetname(FONT, 'brown', 'Mühlefeldstrasse'), 'street name, brown (photo 36)')
    photo_pair('v7_biz', '36_business_arrow.webp', (236, 113, 1423, 506), SF.business(FONT, 'white', 'Bachmann+Co', True, dot=0xe86a5c), 'business arrow (photo 36)')
    photo_pair('v8_bus', '15.webp', (131, 37, 341, 203), SF.busstop_plate(FONT, 'post', 'Stabelchod P8', '811', 'Zernez', operator='AutoDaPosta'), 'bus stop plate (photo 15)')
    tcs = os.environ.get('SIGN_TCS_PNG', '')
    if tcs and os.path.exists(tcs):
        im = Image.open(tcs).convert('RGB').crop((650, 775, 765, 885)); im.save(os.path.join(VAL_DIR, 'v9_speed_ref.png'))
        x0, y0, w, h = CELLS['speed60']; c4 = ATLAS[y0:y0 + h, x0:x0 + w]
        shown = c4[..., :3] * c4[..., 3:] + 0.85 * (1 - c4[..., 3:])     # alpha shown over light grey
        Image.fromarray((np.clip(np.flipud(shown), 0, 1) * 255).astype('uint8')).save(os.path.join(VAL_DIR, 'v9_speed_gen.png'))
        pairs.append({'key': 'v9_speed', 'label': '2.30 speed 60 (TCS booklet)', 'ref': 'v9_speed_ref.png', 'gen': 'v9_speed_gen.png', 'refSource': 'TCS booklet p. 4'})
    json.dump(pairs, open(os.path.join(VAL_DIR, 'pairs.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    return pairs


VAL_TEXT = {}
_vt = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'sign_validation_text.json')
if os.path.exists(_vt):
    VAL_TEXT = json.load(open(_vt, encoding='utf-8'))


# ====================================================================== main
def main():
    global ATLAS
    ATLAS = np.zeros((ATLAS_N, ATLAS_N, 4)); ATLAS[..., :3] = 0.5   # RGBA; empty texels alpha 0
    n_svg = sum(_sign_cell(nm) for nm in SIGNS)
    bus_faces()
    meta = dyn_faces()
    vote_face(); litter_face()
    draw_procedural()
    missing = [nm for nm in SIGNS if nm not in PENDING]
    for nm in missing:        # no SVG and no procedural drawing: plain sign blank of the family (reported)
        shape, W, H = SIGNS[nm][:3]
        if shape == 'tri':
            danger(nm, lambda cv, cx, cy: None)
        elif shape == 'disc':
            prohib(nm) if SIGNS[nm][3].startswith('2.0') or SIGNS[nm][3].startswith('2.1') else mandatory(nm, lambda cv: None)
        else:
            blue_rect(nm, W, H, lambda cv: None)
        SOURCE[nm] = 'blank (missing SVG)'
    if missing:
        print('WARNING blank sign faces (SVG missing):', ', '.join(missing))
    samples()
    pack()
    out = os.path.join(KIT, 'tex'); os.makedirs(out, exist_ok=True)
    from PIL import Image
    Image.fromarray((np.clip(np.flipud(ATLAS), 0, 1) * 255).astype('uint8'), 'RGBA').save(os.path.join(out, 'signs_atlas.png'))
    J = {'size': ATLAS_N, 'cells': CELLS, 'face': {k: [round(a, 4), round(b, 4)] for k, (a, b) in FACE.items()}, 'source': SOURCE,
         'layout': SF.RULES, 'dyn': meta, 'presets': PRESETS, 'samples': SAMPLES,
         'font': {'file': 'font/FiraSansCondensed-SemiBold.ttf', 'licence': 'font/OFL.txt'}}
    json.dump(J, open(os.path.join(out, 'atlas.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    pairs = validation()
    used = max(y + h for x, y, w, h in CELLS.values())
    print(f'atlas: {len(CELLS)} cells ({n_svg} from SSV diagrams), rows used {used}/{ATLAS_N}; validation pairs {len(pairs)}')


if __name__ == '__main__':
    main()
