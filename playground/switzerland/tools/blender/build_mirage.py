"""[mirage] Dassault Mirage IIIRS, Swiss Air Force R-2110 "Mirage Swiss Farewell" (Staffel 10, Buochs 2003),
the anthracite / pale-grey display aircraft at the Mirage center, Stans.

Headless:  blender.exe --background --factory-startup --python build_mirage.py -- <out.glb> [render_dir]

Frame (Blender): x = forward (nose +x), y = left, z = up, metres. glTF export (Y-up) gives (x, z, -y): nose +X in the GLB.
Nose tip x = 7.9 (pitot to 8.95), nozzle exit x = -6.46, fin tip z = 2.73, wheels on the ground at z = -1.77 (height 4.5 m),
span 8.22 m, LE sweep ~58 deg. Side outline fitted to a side profile drawing of R-2110 (78.8 px/m), planform to a 4-view
of a Swiss IIIRS (bottom view, span-scaled). Paint traced by hand (coordinates read off a grid) from the Syhart 48/72-022 decal
artwork / placement guide and the Kinetic K48058 guide, redrawn here as vector shapes: no reference image is used as a texture.

Nodes: 'mirage' (airframe), 'gear' (retracts), 'afterburner' (glow cone). Materials: paint (one 2048^2 painted texture),
glass, metal, glow. Paint UVs = planar projections per face: side (x, z), top (x, |y|), bottom (x, |y|), swatches.
"""
import sys, math, os
import bpy, bmesh
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else 'mirage_iiirs.glb'
RDIR = argv[1] if len(argv) > 1 else None

# ---------------- colours (sRGB) ----------------
def hx(h): h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
C_BASE = hx('#3a3f46')     # "Gris Noir" anthracite satin (Humbrol 85), a touch lifted for the in-app light
C_LINE = hx('#b7babc')     # "Gris Pale" pattern (Humbrol 130), slightly toned down (box art: subtle in sun)
C_PALE = hx('#c4c6c6')     # pale pearl grey underside
C_UEYE = hx('#686c71')     # the underside eye (mid grey on the pale belly)
C_BANDD = hx('#5a5e64')    # fin bands fade to this toward the trailing edge
C_CREAM = hx('#d6cfaa')    # fin tip cap
C_LOVIS = hx('#7a7e83')    # low-vis crosses
C_PANEL = hx('#3a3e45')    # faint panel / elevon lines
C_RED = hx('#b8241c')

# ---------------- texture layout (shared by UVs and painter) ----------------
TW = TH = 2048
X0, XL = -7.0, 16.2                         # u = (x - X0) / XL
SIDE = (0.000, 0.310, -1.10, 3.95)          # v0, v1, z0, zlen
TOP = (0.320, 0.640, 4.3)                   # v0, v1, |y| len
BOT = (0.650, 0.970, 4.3)
SW = {'line': 0, 'base': 1, 'pale': 2, 'cream': 3, 'dark': 4, 'black': 5}   # swatches in rows 2000..2047, 100 px each
def sw_uv(n): return ((SW[n] * 100 + 50) / TW, 2024 / TH)
def uv_side(x, z): return ((x - X0) / XL, SIDE[0] + (z - SIDE[2]) / SIDE[3] * (SIDE[1] - SIDE[0]))
def uv_top(x, y): return ((x - X0) / XL, TOP[0] + abs(y) / TOP[2] * (TOP[1] - TOP[0]))
def uv_bot(x, y): return ((x - X0) / XL, BOT[0] + abs(y) / BOT[2] * (BOT[1] - BOT[0]))

# ---------------- geometry helpers ----------------
class Part:
    def __init__(s, mat, uv='auto', smooth=True): s.v, s.f, s.mat, s.uv, s.smooth = [], [], mat, uv, smooth
    def vert(s, p): s.v.append(tuple(map(float, p))); return len(s.v) - 1
    def face(s, idx): s.f.append(tuple(idx))

def loft(p, rings, closed=True, cap0=False, cap1=False):
    base = len(p.v); n = len(rings[0])
    for r in rings:
        for q in r: p.vert(q)
    for i in range(len(rings) - 1):
        for j in range(n if closed else n - 1):
            a = base + i * n + j; b = base + i * n + (j + 1) % n
            p.face((a, b, b + n, a + n))
    if cap0: p.face([base + j for j in range(n)][::-1])
    if cap1: p.face([base + (len(rings) - 1) * n + j for j in range(n)])

def lerp(a, b, t): return a + (b - a) * t
def interp_st(st, x):
    """linear interpolation of station tuples (sorted by descending x) at x"""
    if x >= st[0][0]: return st[0]
    if x <= st[-1][0]: return st[-1]
    for a, b in zip(st, st[1:]):
        if a[0] >= x >= b[0]:
            t = (a[0] - x) / (a[0] - b[0]); return tuple(lerp(u, v, t) for u, v in zip(a, b))
def densify(st, step):
    out = []
    for a, b in zip(st, st[1:]):
        k = max(1, int(math.ceil((a[0] - b[0]) / step)))
        for i in range(k): out.append(tuple(lerp(u, v, i / k) for u, v in zip(a, b)))
    out.append(st[-1]); return out
def smooth_st(st, it=2):
    for _ in range(it):
        s2 = [st[0]]
        for i in range(1, len(st) - 1):
            s2.append(tuple(0.25 * a + 0.5 * b + 0.25 * c for a, b, c in zip(st[i - 1], st[i], st[i + 1])))
        s2.append(st[-1]); st = s2
    return st
def spow(c, e): return math.copysign(abs(c) ** (2.0 / e), c)

# ---------------- fuselage ----------------
# (x, half-width w, belt z0, top zt, bottom zb, exp top, exp bottom, facet k). Heights from the R-2110 side profile, widths
# from the plan view. RS camera nose (k = 1): drooping top line to a low point, broad flat chin, chamfered camera-bay facets.
FUS = [
    # RS camera nose, side profile from the IIIR silhouette (62.png) laid on the R-2110 profile (47.png); section from photo 60:
    # pointed tip with the pitot, straight upper line to the windscreen, steep chin facet (forward camera window), long
    # camera-bay bottom, a small notch, then the deeper camera bulge before the belly. Rounded top, chamfered lower half
    # (the side-oblique camera facets), flat chin. 9th value: top-half chamfer.
    (7.93, 0.040, -0.110, -0.095, -0.125, 2.0, 2.0, 0.0, 0.0),   # tip (pitot base)
    (7.86, 0.110, -0.150, -0.085, -0.215, 1.8, 2.0, 0.5, 0.0),   # chin facet ...
    (7.78, 0.167, -0.160, -0.069, -0.290, 1.8, 2.0, 0.8, 0.0),
    (7.70, 0.186, -0.222, -0.053, -0.352, 1.8, 2.0, 1.0, 0.0),   # ... to the bay bottom
    (7.55, 0.229, -0.245, -0.023, -0.375, 1.8, 2.0, 1.0, 0.0),
    (7.30, 0.272, -0.265, 0.028, -0.395, 1.8, 2.0, 1.0, 0.0),
    (7.00, 0.315, -0.260, 0.090, -0.415, 1.8, 2.0, 1.0, 0.0),
    (6.60, 0.356, -0.250, 0.171, -0.440, 1.8, 2.0, 1.0, 0.1),
    (6.36, 0.380, -0.240, 0.220, -0.455, 1.8, 2.0, 1.0, 0.2),
    (6.26, 0.389, -0.235, 0.240, -0.432, 1.8, 2.0, 1.0, 0.3),   # notch
    (6.12, 0.402, -0.225, 0.268, -0.440, 1.8, 2.0, 1.0, 0.4),
    (6.04, 0.398, -0.215, 0.285, -0.490, 1.9, 2.0, 1.0, 0.5),   # camera bulge
    (5.96, 0.400, -0.190, 0.302, -0.535, 2.0, 2.0, 1.0, 0.6),
    (5.80, 0.410, -0.150, 0.336, -0.605, 2.1, 2.2, 0.8, 0.6),
    (5.62, 0.418, -0.115, 0.370, -0.592, 2.1, 2.4, 0.6, 0.5),
    (5.40, 0.43, -0.10, 0.40, -0.555, 2.2, 2.6, 0.5),
    (4.80, 0.465, -0.08, 0.47, -0.57, 2.3, 2.8, 0),   # cockpit: wide enough that the canopy sits flush on the sill
    (4.00, 0.475, -0.07, 0.50, -0.60, 2.3, 2.8, 0),
    (3.00, 0.50, -0.06, 0.50, -0.63, 2.2, 2.6, 0),
    (1.50, 0.58, -0.05, 0.55, -0.66, 2.2, 2.5, 0),
    (0.00, 0.62, -0.05, 0.58, -0.69, 2.2, 2.5, 0),
    (-1.50, 0.66, -0.05, 0.60, -0.72, 2.2, 2.5, 0),
    (-3.50, 0.68, -0.03, 0.62, -0.70, 2.2, 2.4, 0),
    (-4.70, 0.68, 0.00, 0.64, -0.66, 2.2, 2.3, 0),
    (-5.60, 0.62, 0.02, 0.66, -0.58, 2.1, 2.2, 0),
    (-6.46, 0.55, 0.05, 0.66, -0.50, 2.0, 2.0, 0),
]
CT, CB = 1.55, 1.70   # facet chamfers (normalised): top flat (CT-1) w, flat chin (CB-1) w
NR = 40
RAKE = 0.0   # snout face raked: top ahead of the bottom (window looks forward and a little down)
def fus_ring(s, n=NR):
    x, w, z0, zt, zb, et, eb, k = s[:8]; kt = s[8] if len(s) > 8 else k; pts = []
    for j in range(n):
        a = 2 * math.pi * j / n
        c, sn = math.cos(a), math.sin(a)
        e = et if sn >= 0 else eb; h = (zt - z0) if sn >= 0 else (z0 - zb)
        C = CT if sn >= 0 else CB; r = 1 / max(abs(c), abs(sn), (abs(c) + abs(sn)) / C)
        kk = kt if sn >= 0 else k
        z = z0 + h * lerp(spow(sn, e), r * sn, kk)
        pts.append((x + (RAKE * (z - z0) if x > 7.93 else 0.0), w * lerp(spow(c, e), r * c, kk), z))
    return pts
def fus_y(x, z):
    st = interp_st(FUS_S, x); x_, w, z0, zt, zb, et, eb, k = st[:8]
    up = z >= z0
    if up and len(st) > 8: k = st[8]
    h = (zt - z0) if up else (z0 - zb); e = et if up else eb
    q = min(1.0, abs(z - z0) / max(h, 1e-6))
    return w * lerp((1 - q ** e) ** (1 / e), max(0.0, min(1.0, (CT if up else CB) - q)), k)
def fus_zb(x): return interp_st(FUS_S, x)[4]
NCR = sum(1 for f in FUS if f[0] >= 5.62)
FUS_S = FUS[:NCR] + smooth_st(densify(FUS[NCR - 1:], 0.35), 1)[1:]   # nose stations kept crisp (no smoothing)

def build_fuselage():
    p = Part('paint'); loft(p, [fus_ring(s) for s in FUS_S], cap0=True, cap1=True); return p

# dorsal spine: canopy rear to the tail (x, half-width, top z)
SPINE = [(3.60, 0.38, 0.878), (2.8, 0.36, 0.88), (1.5, 0.34, 0.87), (0.0, 0.32, 0.85), (-1.9, 0.30, 0.80), (-4.0, 0.30, 0.78), (-6.0, 0.30, 0.76), (-6.46, 0.28, 0.74)]
def build_spine():
    p = Part('paint'); p.out = lambda c: (0.0, c.y, c.z - 0.3); rings = []
    for x, w, zt in smooth_st(densify(SPINE, 0.4), 1):
        rings.append([(x, w * math.cos(math.pi * j / 15), 0.30 + (zt - 0.30) * spow(math.sin(math.pi * j / 15), 2.4)) for j in range(16)])
    loft(p, rings, closed=False, cap0=True, cap1=True); return p

# canopy (x, half-width, top z): windscreen base 5.77, glass to 3.55, from the profile
# canopy from the R-2110 profile (47) + IIIR outline (62): straight ~24 deg windscreen from the foot (5.90, 0.315) to the
# top (4.63, 0.87), flat top, glass ending at the rear frame 3.67 where the spine carries on at the same height
CAN = [(5.90, 0.30, 0.33), (5.60, 0.33, 0.447), (5.30, 0.36, 0.578), (5.00, 0.39, 0.71), (4.79, 0.41, 0.80), (4.63, 0.415, 0.862),
       (4.45, 0.42, 0.880), (4.10, 0.415, 0.885), (3.80, 0.40, 0.882), (3.67, 0.39, 0.879), (3.45, 0.375, 0.876)]
CZ0 = 0.30   # canopy sill height: the glass meets the skin here, flush (no overhanging rim)
def can_z0(x): return min(CZ0 + max(0.0, min(1.0, (x - 5.25) / 0.55)) * 0.07, interp_st(FUS_S, x)[3] - 0.03)   # sill rises to the windscreen foot, never above the skin
def can_w(x, w): return max(0.02, min(w, fus_y(x, can_z0(x)) - 0.004))                    # base edge just inside the skin: no step, no overhang
def can_ring(x, w, zt, n=16, grow=0.0, a0=0.0, a1=math.pi):
    w = can_w(x, w); z0 = can_z0(x)
    return [(x, (w + grow) * math.cos(a), z0 + (zt + grow - z0) * spow(math.sin(a), 2.6)) for a in np.linspace(a0, a1, n)]
def build_canopy():
    g = Part('glass'); g.out = lambda c: (0.0, c.y, c.z - 0.3); st = smooth_st(densify(CAN, 0.2), 1)
    loft(g, [can_ring(*s) for s in st], closed=False)
    fr = Part('paint', uv='swatch:dark'); fr.recalc = True; fr.out = lambda c: (0.0, c.y, c.z - 0.3)
    for xf in (4.70, 3.67):   # windscreen arch (front of the opening canopy), rear frame where the glass meets the spine
        s = interp_st(st, xf); loft(fr, [can_ring(xf - 0.035, s[1], s[2], grow=0.008), can_ring(xf + 0.035, s[1], s[2], grow=0.008)], closed=False)
    # dark frame all round the canopy-fuselage joint: one continuous band over both sills, closed round the windscreen foot
    band = [can_ring(x, w, zt, n=7, grow=0.006, a0=0.0, a1=0.22) for x, w, zt in st]
    band_r = [can_ring(x, w, zt, n=7, grow=0.006, a0=math.pi - 0.22, a1=math.pi)[::-1] for x, w, zt in st]
    loft(fr, band, closed=False); loft(fr, band_r, closed=False)
    x, w, zt = st[0]; foot = can_ring(x + 0.005, w, zt, n=16, grow=0.006)   # front closure over the windscreen foot
    loft(fr, [foot, can_ring(x - 0.06, *interp_st(st, x - 0.06)[1:], n=16, grow=0.006)], closed=False)
    return g, fr

# ---------------- intakes: half-round D trunks with half-cone shock bodies (lip x 3.6, cone tip 4.0) ----------------
INT = [(3.60, 0.45, -0.02, 0.49, 0.48), (3.0, 0.47, -0.03, 0.47, 0.49), (1.5, 0.52, -0.04, 0.42, 0.47), (0.0, 0.55, -0.05, 0.30, 0.43), (-1.5, 0.60, -0.05, 0.15, 0.36), (-2.8, 0.62, -0.05, 0.02, 0.25)]
def int_ring(s, side, n=14):
    x, cy, cz, ry, rz = s; r = []
    for j in range(n):
        a = -math.pi / 2 + math.pi * j / (n - 1)
        r.append((x, side * (cy + ry * math.cos(a)), cz + rz * math.sin(a)))
    r.append((x, side * (cy - 0.25), cz + rz * 0.95)); r.insert(0, (x, side * (cy - 0.25), cz - rz * 0.95))
    return r
def int_out(c):
    st = interp_st(INT, c.x); return (0.0, c.y - math.copysign(st[1] - 0.1, c.y), c.z - st[2])
def build_intakes():
    p, m = Part('paint'), Part('metal'); p.out = int_out; lp = Part('paint'); lp.out = lambda c: (1.0, 0.0, 0.0)
    for side in (1, -1):
        loft(p, [int_ring(s, side) for s in smooth_st(densify(INT, 0.4), 1)])
        x, cy, cz, ry, rz = INT[0]
        A = [-math.pi / 2 + math.pi * j / 13 for j in range(14)]
        inner = [(x, side * (cy + (ry - 0.05) * math.cos(a)), cz + (rz - 0.05) * math.sin(a)) for a in A]
        loft(lp, [int_ring(INT[0], side)[1:-1], inner], closed=False)
        deep = [(x - 0.5, q[1], q[2]) for q in inner]
        loft(m, [inner, deep], closed=False); m.face([m.vert(q) for q in deep])
        cone = []
        for xs, rad in ((4.0, 0.0), (3.8, 0.09), (3.55, 0.18), (3.25, 0.24), (3.0, 0.24)):
            cone.append([(xs, side * (cy - 0.02 + rad * math.cos(a)), cz + rad * math.sin(a)) for a in [-math.pi / 2 + math.pi * j / 11 for j in range(12)]])
        loft(p, cone, closed=False)
    return p, m, lp

# ---------------- lifting surfaces ----------------
AF = [(0, 0), (0.03, 0.42), (0.12, 0.75), (0.3, 0.97), (0.45, 1.0), (0.65, 0.85), (0.85, 0.45), (1.0, 0.06)]
def af_ring(le, te, half, zc, y):
    up = [(lerp(le, te, f), y, zc + half * t) for f, t in AF]
    lo = [(lerp(le, te, f), y, zc - half * t) for f, t in AF[::-1]][1:-1]
    return up + lo
# wing (y, LE x, TE x, half thickness, z): tip LE -3.53 / TE -4.22 at y 4.11, root TE -4.42, LE sweep 58.3 deg
WING = [(0.55, 2.23, -4.43, 0.17, -0.50), (1.5, 0.70, -4.40, 0.13, -0.51), (3.0, -1.73, -4.32, 0.07, -0.53), (4.11, -3.53, -4.22, 0.03, -0.55)]
def build_wings():
    p = Part('paint', smooth=False)
    for side in (1, -1): loft(p, [af_ring(le, te, h, z, side * y) for y, le, te, h, z in WING], cap1=True)
    return p
FIN = [(0.62, -1.60, -6.10, 0.13), (0.80, -1.91, -6.10, 0.12), (1.8, -3.92, -6.47, 0.08), (2.73, -5.78, -6.83, 0.03)]
def build_fin():
    p = Part('paint', smooth=False); rings = []
    for z, le, te, h in FIN:
        rings.append([(lerp(le, te, f), h * t, z) for f, t in AF] + [(lerp(le, te, f), -h * t, z) for f, t in AF[::-1]][1:-1])
    loft(p, rings, cap1=True); return p
def build_canards():
    p = Part('paint', smooth=False)
    for side in (1, -1):
        loft(p, [af_ring(2.50, 0.98, 0.035, 0.20, side * 0.85), af_ring(1.90, 0.96, 0.025, 0.20, side * 1.35), af_ring(1.31, 0.94, 0.012, 0.20, side * 1.90)], cap1=True)
    return p

def circ(x, r, z=0.0, y=0.0, n=24): return [(x, y + r * math.cos(2 * math.pi * j / n), z + r * math.sin(2 * math.pi * j / n)) for j in range(n)]
def build_tail():
    """Atar 9C nozzle, chute bullet at the rudder base, afterburner glow cone (own node)"""
    m = Part('metal')
    loft(m, [circ(-6.40, 0.53, 0.05), circ(-6.55, 0.51, 0.05), circ(-6.66, 0.49, 0.05), circ(-6.66, 0.43, 0.05), circ(-6.45, 0.38, 0.05), circ(-6.3, 0.32, 0.05)])
    blk = Part('paint', uv='swatch:black'); blk.recalc = True   # engine outlet: plain black inside, no centre body
    loft(blk, [circ(-6.3, 0.32, 0.05), circ(-6.0, 0.32, 0.05)], cap1=True)
    m.extra = blk
    for i in range(18):   # Atar nozzle petals: overlapping plates round the exit, small gaps between them
        a0, a1 = 2 * math.pi * (i + 0.06) / 18, 2 * math.pi * (i + 0.94) / 18
        def pr(x, r, a): return (x, r * math.cos(a), 0.05 + r * math.sin(a))
        rings = [[pr(x, r + dr, a0), pr(x, r + dr, a1), pr(x, r, a1), pr(x, r, a0)] for x, r, dr in ((-6.40, 0.515, 0.022), (-6.70, 0.485, 0.016))]
        loft(m, rings, cap0=True, cap1=True)
    b = Part('paint')
    loft(b, [circ(-5.7, 0.02, 0.69, n=10), circ(-5.85, 0.09, 0.69, n=10), circ(-6.6, 0.10, 0.69, n=10), circ(-6.72, 0.06, 0.69, n=10), circ(-6.76, 0.0, 0.69, n=10)])
    g = Part('glow')
    loft(g, [circ(-6.5, 0.40, 0.05), circ(-7.4, 0.36, 0.05), circ(-8.4, 0.24, 0.05), circ(-9.5, 0.03, 0.05)])
    return m, b, g
def build_ventral():
    """belly fairing under the wing (bottom view oval x -1.0 .. -5.4, profile depth to z -0.98)"""
    p = Part('paint'); rings = []
    for x, w, zb in smooth_st([(-0.9, 0.03, -0.66), (-1.8, 0.30, -0.83), (-3.0, 0.40, -0.90), (-4.4, 0.42, -0.97), (-5.0, 0.36, -0.95), (-5.45, 0.10, -0.70), (-5.6, 0.02, -0.60)], 1):
        rings.append([(x, w * math.cos(2 * math.pi * j / 20), -0.50 + (-0.50 - zb) * min(0.0, math.sin(2 * math.pi * j / 20)) + 0.05 * max(0.0, math.sin(2 * math.pi * j / 20))) for j in range(20)])
    loft(p, rings, cap0=True, cap1=True); return p
def build_airbrakes():
    """airbrake panels above and below each wing root (closed, flush plates)"""
    p = Part('paint'); p.recalc = True
    for sd in (1, -1):
        y0, y1 = sorted((sd * 0.80, sd * 1.30))
        box(p, (-0.58, y0, -0.378), (-0.02, y1, -0.362)); box(p, (-0.58, y0, -0.648), (-0.02, y1, -0.632))
    return p
def build_pitot():
    m = Part('paint')
    loft(m, [circ(7.78, 0.045, -0.11, n=8), circ(8.10, 0.025, -0.11, n=8), circ(8.9, 0.017, -0.11, n=8), circ(8.95, 0.0, -0.11, n=8)])
    return m
# forward camera window on the chin facet (photo 60): rounded-rectangle "mouth" with a raised lip, glass recessed inside
CHIN_C, CHIN_N, CHIN_T = Vector((7.818, 0.0, -0.232)), Vector((0.725, 0.0, -0.689)), Vector((-0.689, 0.0, -0.725))
def chin_ring(hw, hh, d, n=28, e=3.2):
    out = []
    for j in range(n):
        a = 2 * math.pi * j / n; P = CHIN_C + Vector((0, hw * spow(math.cos(a), e), 0)) + CHIN_T * (hh * spow(math.sin(a), e)) + CHIN_N * d
        out.append(tuple(P))
    return out
def build_chin_window():
    p = Part('paint', uv='swatch:dark'); p.recalc = True
    loft(p, [chin_ring(0.122, 0.100, -0.12), chin_ring(0.122, 0.100, 0.020), chin_ring(0.110, 0.088, 0.030),
             chin_ring(0.094, 0.072, 0.020), chin_ring(0.090, 0.068, -0.035)], closed=True)
    g = Part('glass', uv='none', smooth=False); loft(g, [chin_ring(0.092, 0.070, -0.031), chin_ring(0.0, 0.0, -0.031)], closed=True)
    return p, g

def build_gear():
    m = Part('metal'); n = 10
    def cyl(p0, p1, r):
        p0, p1 = Vector(p0), Vector(p1); d = (p1 - p0).normalized(); a = Vector((1, 0, 0)) if abs(d.x) < 0.9 else Vector((0, 1, 0))
        u = d.cross(a).normalized(); v = d.cross(u)
        loft(m, [[tuple(c + r * (math.cos(2 * math.pi * j / n) * u + math.sin(2 * math.pi * j / n) * v)) for j in range(n)] for c in (p0, p1)], cap0=True, cap1=True)
    def wheel(c, r, w):
        k = 14
        loft(m, [[(c[0] + rf * r * math.cos(2 * math.pi * j / k), c[1] + dy, c[2] + rf * r * math.sin(2 * math.pi * j / k)) for j in range(k)]
                 for dy, rf in ((-w / 2, 0.55), (-w / 2, 0.92), (-w * 0.3, 1.0), (w * 0.3, 1.0), (w / 2, 0.92), (w / 2, 0.55))], cap0=True, cap1=True)
    cyl((4.45, 0, -0.55), (4.40, 0, -1.50), 0.06); wheel((4.40, 0, -1.50), 0.27, 0.18); cyl((4.1, 0, -0.58), (4.37, 0, -1.2), 0.03)
    for s in (1, -1):
        cyl((-1.75, s * 1.40, -0.55), (-1.90, s * 1.52, -1.42), 0.075); wheel((-1.90, s * 1.62, -1.42), 0.35, 0.22)
        cyl((-1.2, s * 1.0, -0.62), (-1.85, s * 1.45, -1.15), 0.035)
        m.face([m.vert(q) for q in ((-1.45, s * 1.78, -0.55), (-2.25, s * 1.78, -0.55), (-2.25, s * 1.82, -1.10), (-1.45, s * 1.82, -1.10))])
    return m

def box(p, mn, mx):
    (x0, y0, z0), (x1, y1, z1) = mn, mx
    v = [p.vert(q) for q in ((x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1))]
    for f in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)): p.face([v[i] for i in f])
def blade(p, x0, x1, z0, h, up=1):
    """thin swept blade antenna on the centreline"""
    t = 0.012; pts = [(x0, z0), (x1, z0), (x1 - 0.06, z0 + up * h), (x0 - 0.12, z0 + up * h * 0.9)]
    a = [p.vert((x, t, z)) for x, z in pts]; b = [p.vert((x, -t, z)) for x, z in pts]
    p.face(a); p.face(b[::-1])
    for i in range(4): j = (i + 1) % 4; p.face((a[i], b[i], b[j], a[j]))
def build_details():
    """cockpit (seat, headrest, coaming, gunsight) seen through the canopy; antennas; intake splitter plates"""
    d = Part('paint', uv='swatch:dark', smooth=False); d.recalc = True
    # cockpit seen through the glass: rounded shapes only (boxes read as jagged spikes through the canopy)
    def rrect(x, hw, z0, z1, n=16, e=4.0):
        zc, hh = (z0 + z1) / 2, (z1 - z0) / 2
        return [(x, hw * spow(math.cos(2 * math.pi * j / n), e), zc + hh * spow(math.sin(2 * math.pi * j / n), e)) for j in range(n)]
    loft(d, [rrect(3.80, 0.19, 0.28, 0.70), rrect(3.86, 0.21, 0.28, 0.74), rrect(3.98, 0.21, 0.28, 0.74), rrect(4.03, 0.19, 0.28, 0.70)], cap0=True, cap1=True)   # seat back
    loft(d, [rrect(3.86, 0.10, 0.70, 0.80), rrect(3.90, 0.13, 0.69, 0.82), rrect(4.00, 0.13, 0.69, 0.82), rrect(4.04, 0.10, 0.70, 0.80)], cap0=True, cap1=True)   # headrest
    def hood(x, hw, ztop, n=12):   # instrument coaming: a rounded hood under the windscreen
        return [(x, hw * math.cos(a), 0.36 + (ztop - 0.36) * spow(math.sin(a), 2.4)) for a in np.linspace(0, math.pi, n)]
    loft(d, [hood(4.50, 0.26, 0.50), hood(4.62, 0.30, 0.56), hood(4.90, 0.30, 0.56), hood(5.05, 0.26, 0.50)], closed=False)
    blade(d, 3.10, 2.95, 0.86, 0.14); blade(d, 5.35, 5.20, fus_zb(5.3) + 0.01, -0.12, -1); blade(d, 3.62, 3.47, fus_zb(3.55) + 0.01, -0.12, -1)
    blade(d, -4.3, -4.42, 0.77, 0.10)
    for sd in (1, -1):                                                                                     # boundary-layer splitter plates
        y = sd * (INT[0][1] - 0.22)
        box(d, (2.9, y - 0.012, -0.38), (3.62, y + 0.012, 0.38))
    return d

# ---------------- decals: camera ports, serial, nose script ----------------
GLY = {   # (advance, strokes) in a unit-height box
    'M': (0.78, [[(0, 0), (0.12, 1), (0.37, 0.35), (0.62, 1), (0.72, 0)]]),
    'i': (0.24, [[(0.05, 0), (0.1, 0.55)], [(0.12, 0.72), (0.13, 0.8)]]),
    'r': (0.36, [[(0.02, 0), (0.08, 0.55)], [(0.06, 0.35), (0.2, 0.53), (0.33, 0.52)]]),
    'a': (0.47, [[(0.38, 0.45), (0.2, 0.55), (0.05, 0.4), (0.03, 0.1), (0.15, 0), (0.32, 0.12), (0.38, 0.5), (0.36, 0.05), (0.42, 0)]]),
    'g': (0.47, [[(0.38, 0.45), (0.2, 0.55), (0.05, 0.4), (0.05, 0.2), (0.2, 0.12), (0.36, 0.3)], [(0.38, 0.52), (0.32, -0.2), (0.18, -0.3), (0.03, -0.22)]]),
    'e': (0.44, [[(0.05, 0.25), (0.32, 0.35), (0.3, 0.52), (0.15, 0.55), (0.03, 0.35), (0.05, 0.08), (0.2, 0), (0.38, 0.08)]]),
    'I': (0.17, [[(0.03, 0), (0.12, 1)]]),
    'R': (0.62, [[(0, 0), (0.15, 1), (0.45, 1), (0.55, 0.85), (0.5, 0.6), (0.1, 0.5)], [(0.3, 0.5), (0.5, 0)]]),
    'S': (0.6, [[(0.55, 0.9), (0.4, 1), (0.2, 1), (0.1, 0.85), (0.15, 0.6), (0.4, 0.45), (0.45, 0.2), (0.35, 0.02), (0.1, 0), (0, 0.1)]]),
    ' ': (0.28, []),
    '-': (0.5, [[(0.08, 0.45), (0.4, 0.45)]]),
    '2': (0.62, [[(0.02, 0.8), (0.12, 0.97), (0.4, 0.97), (0.5, 0.78), (0.45, 0.58), (0, 0.02), (0.52, 0.02)]]),
    '1': (0.42, [[(0.06, 0.78), (0.26, 0.98), (0.26, 0.02)]]),
    '0': (0.62, [[(0.25, 0.02), (0.07, 0.1), (0.02, 0.5), (0.07, 0.9), (0.25, 0.98), (0.43, 0.9), (0.48, 0.5), (0.43, 0.1), (0.25, 0.02)]]),
    'V': (0.5, [[(0, 0.98), (0.46, 0.98), (0.23, 0.02), (0, 0.98)]]),   # the small triangular badge
}
def orient(part, pts, out):
    a, b, c = (Vector(q) for q in pts[:3]); n = (b - a).cross(c - a)
    if n.dot(out) < 0: pts = pts[::-1]
    part.face([part.vert(q) for q in pts])
def side_pt(x, z, side, off): return (x, side * (fus_y(x, z) + off), z)
def text_decal(part, text, x_start, z_base, H, T, slant, side, fwd):
    """strokes of `text` on the fuselage side; reads left-to-right for a viewer of that side.
    fwd = +1: the text advances toward +x (starboard reading), -1 toward -x (port)."""
    u0 = 0.0
    for ch in text:
        adv, strokes = GLY[ch]
        for st in strokes:
            for (a0, b0), (a1, b1) in zip(st, st[1:]):
                A, B = Vector((a0 + slant * b0, b0)) * H, Vector((a1 + slant * b1, b1)) * H
                d = B - A
                if d.length < 1e-6: continue
                d.normalize(); nn = Vector((-d.y, d.x)) * T / 2; A2, B2 = A - d * T * 0.45, B + d * T * 0.45
                for k in range(2):
                    p0, p1 = A2.lerp(B2, k / 2), A2.lerp(B2, (k + 1) / 2)
                    pts = [side_pt(x_start + fwd * (u0 * H + q.x), z_base + q.y, side, 0.009) for q in (p0 - nn, p1 - nn, p1 + nn, p0 + nn)]
                    orient(part, pts, Vector((0, side, 0)))
        u0 += adv
def build_decals():
    gl = Part('glass', uv='none', smooth=False); dc = Part('paint', uv='swatch:line', smooth=False)
    def side_quad(xa, xb, za, zb, s, off=0.008):
        for i in range(3):
            for j in range(2):
                x0, x1 = lerp(xa, xb, i / 3), lerp(xa, xb, (i + 1) / 3); z0, z1 = lerp(za, zb, j / 2), lerp(za, zb, (j + 1) / 2)
                orient(gl, [side_pt(x, z, s, off) for x, z in ((x0, z0), (x1, z0), (x1, z1), (x0, z1))], Vector((0, s, 0)))
    def belly_quad(xc, yc, lx, ly, off=0.008):
        pts = [(x, y, fus_zb(x) - off) for x, y in ((xc - lx / 2, yc - ly / 2), (xc + lx / 2, yc - ly / 2), (xc + lx / 2, yc + ly / 2), (xc - lx / 2, yc + ly / 2))]
        orient(gl, pts, Vector((0, 0, -1)))
    # RS camera bay (OMERA 31/33/40): side-oblique ports (profile), ventral ports (bottom view)
    for s in (1, -1):
        side_quad(6.72, 6.91, -0.37, -0.27, s); side_quad(6.12, 6.31, -0.36, -0.22, s)   # just above the chin/bay chamfer
    belly_quad(7.31, 0, 0.12, 0.12)
    # side-oblique camera slots: two slanted slots on each lower chamfer, just behind the chin (photo 60)
    for sd in (1, -1):
        for x0 in (7.50, 7.36):
            q = []
            for xx, aa in ((x0, 0.30), (x0 - 0.06, 0.30), (x0 - 0.15, 0.72), (x0 - 0.09, 0.72)):
                st = interp_st(FUS_S, xx)
                ang = -math.pi / 2 + sd * (0.35 + 0.5 * aa)   # around the lower chamfer
                c_, sn_ = math.cos(ang), math.sin(ang)
                x_, w_, z0_, zt_, zb_, et_, eb_, k_ = st[:8]; r_ = 1 / max(abs(c_), abs(sn_), (abs(c_) + abs(sn_)) / CB)
                y_ = w_ * lerp(spow(c_, eb_), r_ * c_, k_); z_ = z0_ + (z0_ - zb_) * lerp(spow(sn_, eb_), r_ * sn_, k_)
                q.append((xx, y_ + sd * 0.006, z_ - 0.006))
            orient(gl, q, Vector((0, sd * 0.7, -0.7)))
    for yc in (-0.1, 0.1): belly_quad(6.85, yc, 0.2, 0.15)
    for yc in (-0.17, 0.0, 0.17): belly_quad(6.42, yc, 0.15, 0.12)
    # serial R-2110 (block letters) on the rear fuselage, ahead of the nozzle; port reads aft, starboard reads forward
    H, T = 0.20, 0.034
    L = sum(GLY[c][0] for c in 'R-2110') * H
    text_decal(dc, 'R-2110', -5.53, 0.03, H, T, 0.0, 1, -1)
    text_decal(dc, 'R-2110', -5.53 - L, 0.03, H, T, 0.0, -1, 1)
    # "Mirage III RS" script under the cockpit + small triangular badge aft of it
    Hs, Ts = 0.19, 0.03
    Ls = sum(GLY[c][0] for c in 'MirageIIIRS ') * Hs
    text_decal(dc, 'Mirage III RS', 5.70, -0.14, Hs, Ts, 0.28, 1, -1)
    text_decal(dc, 'Mirage III RS', 5.70 - Ls, -0.14, Hs, Ts, 0.28, -1, 1)
    text_decal(dc, 'V', 4.37, -0.15, 0.18, 0.022, 0.0, 1, -1); text_decal(dc, 'V', 4.12, -0.15, 0.18, 0.022, 0.0, -1, 1)
    return gl, dc

# ---------------- texture painter ----------------
PX = XL / TW
def seg_d(X, Y, a, b):
    ax, ay = a; bx, by = b; dx, dy = bx - ax, by - ay; L2 = dx * dx + dy * dy + 1e-12
    t = np.clip(((X - ax) * dx + (Y - ay) * dy) / L2, 0, 1)
    return np.hypot(X - ax - t * dx, Y - ay - t * dy)
def poly_d(X, Y, pts):
    d = np.full(X.shape, 1e9)
    for a, b in zip(pts, pts[1:]): d = np.minimum(d, seg_d(X, Y, a, b))
    return d
def inside(X, Y, pts):
    m = np.zeros(X.shape, bool); n = len(pts)
    for i in range(n):
        (x1, y1), (x2, y2) = pts[i], pts[(i + 1) % n]
        c = ((y1 > Y) != (y2 > Y)) & (X < (x2 - x1) * (Y - y1) / (y2 - y1 + 1e-12) + x1); m ^= c
    return m
def put(reg, a, col): a = np.clip(a, 0, 1)[..., None]; reg[:] = reg * (1 - a) + col * a
def stroke(reg, X, Y, pts, w, col): put(reg, (w / 2 - poly_d(X, Y, pts)) / PX + 0.5, col)
def fill(reg, X, Y, pts, col):
    d = poly_d(X, Y, list(pts) + [pts[0]]); s = np.where(inside(X, Y, pts), 1, -1); put(reg, s * d / PX + 0.5, col)
def bez(p0, c, p1, n=24):
    return [((1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * c[0] + t * t * p1[0], (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * c[1] + t * t * p1[1]) for t in np.linspace(0, 1, n)]

# side eye decal (Syhart sheet #2), traced in decal units (u aft, v down), mapped onto the fuselage by an affine fit through
# the pupil and both ends of the long band as they sit on the R-2110 profile
DU = 0.0203
def D(u, v): return (0.0955 - (u - 10) * DU, -0.241 - (v - 74) * DU - (u - 10) * 0.000203)
def Dl(pts): return [D(u, v) for u, v in pts]

def paint_texture():
    img = np.zeros((TH, TW, 3)); img[:] = C_BASE
    cols = (np.arange(TW) + 0.5) / TW * XL + X0
    def region(v0, v1):
        r0, r1 = int(round(v0 * TH)), int(round(v1 * TH)); return r0, r1, ((np.arange(r0, r1) + 0.5) / TH - v0) / (v1 - v0)
    # ---- side (x, z) ----
    r0, r1, t = region(SIDE[0], SIDE[1]); X, Z = np.meshgrid(cols, SIDE[2] + t * SIDE[3]); S = img[r0:r1]
    zb = np.interp(-X, -np.array([7.9, 7.23, 5.32, 2.79, 0.25, -3.56, -6.5]), [-0.19, -0.32, -0.41, -0.44, -0.47, -0.53, -0.51])
    put(S, (zb - Z) / PX + 0.5, C_PALE)                                   # pale belly below the demarcation line
    # fin bands parallel to the leading edge, fading to grey toward the trailing edge
    P0 = np.array([-1.91, 0.80]); d = np.array([-3.87, 1.93]); d /= np.linalg.norm(d)
    s = d[0] * (Z - P0[1]) - d[1] * (X - P0[0])
    band = np.zeros_like(X)
    for c in (0.42, 0.79, 1.16, 1.53): band = np.maximum(band, np.clip((0.075 - np.abs(s - c)) / PX + 0.5, 0, 1))
    band *= np.clip((Z - 0.80) / PX + 0.5, 0, 1)
    fade = np.clip((-X - 5.3) / 1.4, 0, 1)[..., None]
    bc = C_LINE * (1 - fade) + C_BANDD * fade
    a = band[..., None]; S[:] = S * (1 - a) + bc * a
    put(S, (Z - 2.43) / PX + 0.5, C_CREAM)                                # fin tip cap
    fill(S, X, Z, [(-6.43, 2.25), (-6.58, 2.25), (-6.58, 2.31), (-6.43, 2.31)], C_RED)   # small red marks
    fill(S, X, Z, [(-2.92, -0.555), (-3.07, -0.555), (-3.07, -0.59), (-2.92, -0.59)], C_RED)
    # the eye decal (pale on anthracite)
    L = C_LINE
    fill(S, X, Z, Dl([(8, 68), (275, 66.5), (318, 73), (8, 74.5)]), L)                              # long lower band
    stroke(S, X, Z, Dl([(10, 79), (13, 70), (20, 59), (30, 49), (42, 41), (55, 34), (100, 20), (130, 11), (150, 8), (175, 9), (190, 11)]), 5.5 * DU, L)   # brow
    stroke(S, X, Z, Dl([(88, 24), (110, 20), (130, 21), (143, 27), (150, 38), (151, 50), (149, 60), (147, 68)]), 5 * DU, L)   # ) of the eye
    stroke(S, X, Z, Dl([(41.5, 42), (41.5, 68)]), 3.5 * DU, L)
    stroke(S, X, Z, Dl([(49, 40), (49.5, 68)]), 1.6 * DU, L)
    fill(S, X, Z, Dl([(48, 39.5), (138, 28), (124, 38), (100, 54), (80, 67)]), L)                 # lid wedge
    pu, pv = D(77, 54); er = 16 * DU
    def alm(w, h, du=0.0): return w * np.clip(1 - ((Z - pv) / h) ** 2, 0, 1) - np.abs(X - pu - du) - (np.abs(Z - pv) > h) * 1.0
    put(S, alm(17 * DU, 15.5 * DU) / PX + 0.5, L)                                                  # pupil ring (almond, pointed ends)
    put(S, alm(13.5 * DU, 13.5 * DU) / PX + 0.5, C_BASE)                                           # iris (dark)
    lx, lz = D(75, 54); q = 1 - ((Z - lz) / (13.5 * DU)) ** 2
    put(S, (5 * DU * np.clip(q, 0, 1) - np.abs(X - lx)) / PX + 0.5, L)                              # slit pupil
    stroke(S, X, Z, Dl([(150, 27.5), (230, 49.3), (318, 73)]), 6 * DU, L)                           # rays toward the tail
    stroke(S, X, Z, Dl([(165, 35), (200, 33), (250, 26), (300, 22), (320, 22)]), 5 * DU, L)
    stroke(S, X, Z, Dl([(172, 25), (200, 19.5), (230, 15), (272, 13)]), 4.5 * DU, L)
    # ---- top (x, |y|) ----
    r0, r1, t = region(TOP[0], TOP[1]); X, Y = np.meshgrid(cols, t * TOP[2]); T_ = img[r0:r1]
    for a, b in (((-3.87, 0.75), (-3.67, 4.05)), ((-3.78, 2.4), (-4.32, 2.4)), ((1.2, 0.95), (-1.6, 2.7))):   # elevon hinge / split, panel line
        stroke(T_, X, Y, [a, b], 0.02, C_PANEL)
    cx, cy, R = -3.21, 3.16, 0.31                                                                  # low-vis cross in a ring (decal 14)
    stroke(T_, X, Y, [(cx + R * math.cos(k), cy + R * math.sin(k)) for k in np.linspace(0, 2 * math.pi, 40)], 0.04, C_LOVIS)
    arm, ln = R * 0.24, R * 0.66
    for pts in ([(cx - ln, cy - arm), (cx + ln, cy - arm), (cx + ln, cy + arm), (cx - ln, cy + arm)], [(cx - arm, cy - ln), (cx + arm, cy - ln), (cx + arm, cy + ln), (cx - arm, cy + ln)]):
        fill(T_, X, Y, pts, C_LOVIS)
    # teardrops (decals 11/12) near the wing roots, with a dark curl
    hx_, hy, hr = -2.39, 1.19, 0.25
    put(T_, (hr - np.hypot(X - hx_, Y - hy)) / PX + 0.5, L)
    fill(T_, X, Y, [(hx_ + hr * 0.2, hy + hr * 0.98), (-2.12, 1.45), (hx_ + hr * 0.98, hy + hr * 0.1)], L)
    put(T_, (0.10 - np.hypot(X - (hx_ - 0.04), Y - (hy - 0.03))) / PX + 0.5, C_BASE)
    stroke(T_, X, Y, bez((hx_ - 0.04, hy + 0.07), (hx_ + 0.12, hy + 0.12), (hx_ + 0.14, hy - 0.02), 10), 0.05, C_BASE)
    # upper rear fuselage: the eyes' bands seen from above (lattice on the spine, swoosh toward the wing root)
    for a, b in (((-6.4, 0.40), (-3.2, 0.06)), ((-6.4, 0.12), (-4.0, 0.42)), ((-5.6, 0.42), (-3.0, 0.20)), ((-6.4, 0.25), (-4.8, 0.05))):
        stroke(T_, X, Y, [a, b], 0.075, L)
    stroke(T_, X, Y, bez((-3.45, 0.22), (-2.6, 0.45), (-1.9, 0.85), 16), 0.10, L)
    fill(T_, X, Y, [(-6.9, 0.0), (-5.6, 0.0), (-5.6, 0.14), (-6.9, 0.14)], C_BASE)                 # (fin root top stays dark)
    # ---- bottom (x, |y|): pale, with the huge anthracite-grey eye (decals 15-24), centred and symmetric ----
    r0, r1, t = region(BOT[0], BOT[1]); X, Y = np.meshgrid(cols, t * BOT[2]); B = img[r0:r1]; B[:] = C_PALE
    put(B, (X - 7.62) / PX + 0.5, C_BASE)                                                           # dark nose tip
    stroke(B, X, Y, bez((0.97, 0.0), (-1.62, 2.74), (-4.20, 0.0), 40), 0.21, C_UEYE)              # outer almond
    stroke(B, X, Y, [(0.53, 0.0), (0.05, 0.42), (-0.45, 0.80)], 0.17, C_UEYE)                       # inner "<"
    stroke(B, X, Y, bez((-1.1, 0.86), (-2.6, 0.74), (-3.56, 0.0), 30), 0.17, C_UEYE)               # inner lid to the rear corner
    put(B, (1 - np.hypot((X + 1.34) / 1.0, Y / 0.87)) * 0.87 / PX + 0.5, C_UEYE)                   # pupil
    cr = np.minimum(0.62 - np.hypot(X + 0.92, Y), np.hypot(X + 1.12, Y) - 0.62)
    put(B, np.minimum(cr, (1 - np.hypot((X + 1.34) / 1.0, Y / 0.87)) * 0.87) / PX + 0.5, C_PALE)    # highlight crescent
    # ---- panel lines + rivet rows (albedo: faint, lighter on the dark paint; height map -> normal map), soot, roughness ----
    HM = np.zeros((TH, TW)); RG = np.full((TH, TW), 0.42)
    def lines_into(r0, r1, X, Y, segs, albk, reg):
        PL = np.zeros(X.shape); RV = np.zeros(X.shape)
        for a, b in segs:
            ax, ay = a; bx, by = b; dx, dy = bx - ax, by - ay; L = math.hypot(dx, dy) + 1e-9
            t_ = np.clip(((X - ax) * dx + (Y - ay) * dy) / (L * L), 0, 1); d = np.hypot(X - ax - t_ * dx, Y - ay - t_ * dy)
            PL = np.maximum(PL, np.clip((0.006 - d) / PX + 0.5, 0, 1))
            sd = (t_ * L) % 0.09 - 0.045; dr = np.hypot(sd, np.abs(d) - 0.03)   # rivet row 3 cm beside the seam, 9 cm pitch
            RV = np.maximum(RV, np.clip((0.0085 - dr) / PX + 0.5, 0, 1) * (t_ > 0.01) * (t_ < 0.99))
        reg[:] = reg * (1 + albk * PL[..., None])   # panel seams only (Alain: no rivet heads)
        HM[r0:r1] += -1.0 * PL
    # side (x, z): fuselage frames, longerons, access panels, camera-bay hatch
    r0, r1, t = region(SIDE[0], SIDE[1]); X, Z = np.meshgrid(cols, SIDE[2] + t * SIDE[3]); S = img[r0:r1]
    segs = [((xs, -0.66), (xs, 0.66)) for xs in (7.62, 7.0, 6.0, 5.2, 3.62, 2.4, 1.0, -0.6, -2.0, -3.4, -4.6, -5.0, -5.6, -6.2)]
    segs += [((6.0, zs), (-6.3, zs)) for zs in (0.36, -0.30)] + [((7.62, 0.0), (5.2, 0.0))]
    for x0_, x1_, z0_, z1_ in ((2.9, 2.2, -0.15, 0.20), (1.3, 0.7, -0.12, 0.12), (-3.9, -4.6, 0.05, 0.38), (5.1, 4.6, -0.40, -0.18), (6.9, 6.1, -0.30, 0.10), (-1.0, -1.7, -0.25, 0.10)):
        segs += [((x0_, z0_), (x1_, z0_)), ((x1_, z0_), (x1_, z1_)), ((x1_, z1_), (x0_, z1_)), ((x0_, z1_), (x0_, z0_))]
    segs += [((-2.2, 0.9), (-6.2, 0.9)), ((-3.3, 1.45), (-6.4, 1.45)), ((-4.3, 2.05), (-6.6, 2.05))]   # fin panels / rudder line
    segs += [((-5.95, 0.85), (-6.55, 2.5))]
    lines_into(r0, r1, X, Z, segs, 0.28, S)
    soot = np.clip((-X - 5.6) / 0.9, 0, 1) * (Z < 0.75); S[:] = S * (1 - 0.38 * soot[..., None]); RG[r0:r1] += 0.25 * soot
    rng = np.random.default_rng(11)
    streak = np.kron(rng.normal(0, 1, (1, TW // 4)), np.ones((r1 - r0, 4))) * np.clip(-Z, 0, 1)   # faint run-off streaks on the lower sides
    S[:] = S * (1 - 0.03 * np.clip(streak, 0, 2)[..., None]); RG[r0:r1] += 0.04 * streak
    for v0_, v1_, rows in ((TOP[0], TOP[1], 'top'), (BOT[0], BOT[1], 'bot')):
        r0, r1, t = region(v0_, v1_); X, Y = np.meshgrid(cols, t * TOP[2]); G = img[r0:r1]
        segs = [((-0.0, 0.78), (-0.6, 0.78)), ((-0.6, 0.78), (-0.6, 1.32)), ((-0.6, 1.32), (0.0, 1.32)), ((0.0, 1.32), (0.0, 0.78)),   # airbrake
                ((-3.87, 0.75), (-3.67, 4.05)), ((-3.78, 2.4), (-4.32, 2.4)), ((-1.2, 0.75), (-1.0, 3.2)), ((1.0, 0.75), (-2.6, 3.7)),   # elevons, spars
                ((-2.0, 0.75), (-2.0, 3.3)), ((-6.3, 0.0), (1.5, 0.0)), ((0.6, 1.6), (-3.8, 1.6)), ((-0.9, 2.5), (-3.75, 2.5)), ((-2.3, 3.3), (-3.7, 3.3))]
        lines_into(r0, r1, X, Y, segs, 0.25 if rows == 'top' else -0.15, G)
        soot = np.clip((-X - 5.6) / 0.9, 0, 1) * (Y < 0.7); G[:] = G * (1 - 0.38 * soot[..., None]); RG[r0:r1] += 0.25 * soot
    # ---- swatches ----
    for n, c in (('line', C_LINE), ('base', C_BASE), ('pale', C_PALE), ('cream', C_CREAM), ('dark', C_BASE * 0.8), ('black', np.array([0.02, 0.02, 0.022]))):
        img[2000:2048, SW[n] * 100:SW[n] * 100 + 100] = c
    rng = np.random.default_rng(7)   # faint satin mottling
    nz = np.kron(rng.normal(0, 1, (TH // 32, TW // 32)), np.ones((32, 32)))
    img[:2000] *= (1 + 0.02 * nz[:2000, :, None])
    RG[:2000] += 0.05 * nz[:2000] + 0.03 * np.kron(rng.normal(0, 1, (TH // 8, TW // 8)), np.ones((8, 8)))[:2000]   # satin, slight wear
    paint_texture.H, paint_texture.R = HM, np.clip(RG, 0.25, 0.85)
    return np.clip(img, 0, 1)

# ---------------- Blender assembly ----------------
def materials(tex_img, nimg=None, rimg=None):
    def pb(name, col, rough, metal=0.0, emit=None):
        m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
        if emit is not None: b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = 4.0
        return m
    paint = pb('mirage_paint', (1, 1, 1), 0.48)
    t = paint.node_tree.nodes.new('ShaderNodeTexImage'); t.image = tex_img
    paint.node_tree.links.new(t.outputs['Color'], paint.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
    nt = paint.node_tree; bs = nt.nodes['Principled BSDF']
    if nimg:
        tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = nimg; nm = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(tn.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bs.inputs['Normal'])
    if rimg:
        tr = nt.nodes.new('ShaderNodeTexImage'); tr.image = rimg; sp = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(tr.outputs['Color'], sp.inputs['Color']); nt.links.new(sp.outputs['Green'], bs.inputs['Roughness']); nt.links.new(sp.outputs['Blue'], bs.inputs['Metallic'])
    return {'paint': paint, 'glass': pb('mirage_glass', (0.03, 0.04, 0.05), 0.06, 0.3), 'metal': pb('mirage_metal', (0.12, 0.12, 0.125), 0.4, 0.8),
            'glow': pb('mirage_glow', (1.0, 0.45, 0.12), 1.0, 0, emit=(1.0, 0.5, 0.15))}

def to_object(name, parts, mats):
    V, F, FM, FU, FS, FX, FO = [], [], [], [], [], [], []; names = []
    for p in parts:
        o = len(V); V += p.v
        if p.mat not in names: names.append(p.mat)
        for f in p.f:
            FO.append(getattr(p, 'out', None)); F.append(tuple(i + o for i in f)); FM.append(names.index(p.mat)); FU.append(p.uv if p.mat == 'paint' else 'none'); FS.append(p.smooth); FX.append(p.uv != 'auto' and not getattr(p, 'recalc', False))
    me = bpy.data.meshes.new(name); me.from_pydata(V, [], F); me.update()
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    bmesh.ops.recalc_face_normals(bm, faces=[bm.faces[i] for i in range(len(F)) if not FX[i]])
    for i, f in enumerate(bm.faces):   # open shells: outward by an explicit rule
        if FO[i] is not None:
            f.normal_update(); c = f.calc_center_median()
            if f.normal.dot(Vector(FO[i](c))) < 0: f.normal_flip()
    bm.to_mesh(me); bm.free(); me.update()
    for n in names: me.materials.append(mats[n])
    for i, poly in enumerate(me.polygons): poly.material_index = FM[i]; poly.use_smooth = FS[i]
    uvl = me.uv_layers.new(name='UVMap')
    for i, poly in enumerate(me.polygons):
        mode = FU[i]; nrm = poly.normal; c = poly.center
        for li in poly.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co
            if mode.startswith('swatch:'): uv = sw_uv(mode[7:])
            elif mode == 'none': uv = (0.5, 0.5)
            elif c.z > 2.42 and c.x < -5.0: uv = sw_uv('cream')          # fin tip cap (all faces)
            elif nrm.z < -0.45: uv = uv_bot(v.x, v.y)
            elif nrm.z > (0.985 if abs(c.y) < 0.8 else 0.8): uv = uv_top(v.x, v.y)
            else: uv = uv_side(v.x, v.z)
            uvl.data[li].uv = uv
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    try: me.set_sharp_from_angle(angle=math.radians(38))
    except Exception: pass
    return ob

def main():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    pix = paint_texture()
    img = bpy.data.images.new('mirage_paint', TW, TH, alpha=False)
    img.pixels.foreach_set(np.concatenate([pix, np.ones((TH, TW, 1))], axis=2).astype(np.float32).ravel()); img.file_format = 'PNG'
    if RDIR: os.makedirs(RDIR, exist_ok=True); img.filepath_raw = os.path.join(RDIR, 'mirage_paint.png'); img.save()
    img.pack()
    # normal map (tangent space, +u / +v) from the panel-line + rivet height map; roughness in G (glTF metallicRoughness)
    H = paint_texture.H; k = 0.9
    gx = np.zeros_like(H); gy = np.zeros_like(H); gx[:, 1:-1] = (H[:, 2:] - H[:, :-2]) / 2; gy[1:-1] = (H[2:] - H[:-2]) / 2
    n = np.stack([-gx * k, -gy * k, np.ones_like(H)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    def mkimg(name, rgb):
        im = bpy.data.images.new(name, TW, TH, alpha=False); im.colorspace_settings.name = 'Non-Color'
        im.pixels.foreach_set(np.concatenate([rgb, np.ones((TH, TW, 1))], axis=2).astype(np.float32).ravel()); im.file_format = 'PNG'
        if RDIR: im.filepath_raw = os.path.join(RDIR, name + '.png'); im.save()
        im.pack(); return im
    nimg = mkimg('mirage_normal', n * 0.5 + 0.5)
    Rr = paint_texture.R; rimg = mkimg('mirage_rough', np.stack([np.ones_like(Rr), Rr, np.zeros_like(Rr)], -1))
    mats = materials(img, nimg, rimg)
    can_g, can_f = build_canopy(); cw, cwg = build_chin_window(); ip, im, il = build_intakes(); tm, tb, glow = build_tail(); tblk = tm.extra; dg, ds = build_decals()
    body = to_object('mirage', [build_fuselage(), build_spine(), can_g, can_f, tblk, ip, im, il, build_wings(), build_fin(), build_canards(), tm, tb, build_ventral(), build_airbrakes(), build_pitot(), cw, cwg, build_details(), dg, ds], mats)
    gear = to_object('gear', [build_gear()], mats); gear.parent = body
    ab = to_object('afterburner', [glow], mats); ab.parent = body
    tris = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in (body, gear, ab)}
    print('MIRAGE tris', sum(tris.values()), tris, flush=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in (body, gear, ab): o.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
                              export_draco_mesh_compression_enable=False, export_materials='EXPORT', export_image_format='AUTO',
                              export_texcoords=True, export_normals=True, export_tangents=False)
    print('MIRAGE exported', OUT, os.path.getsize(OUT), flush=True)
    if RDIR: render(RDIR, ab)

def render(rdir, ab):
    sc = bpy.context.scene; sc.render.engine = 'BLENDER_EEVEE'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.75, 0.78, 0.82, 1); w.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.0; sc.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(35), math.radians(15), math.radians(-30))
    ab.hide_render = True
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    # ortho views at the side profile's scale (78.8 px/m, 1280 px wide): the port view overlays the R-2110 profile 1:1
    views = [('side_port', 'O', (1.01, 40, 0.81), (math.pi / 2, 0, math.pi), 16.24, (1280, 832)),
             ('side_stbd', 'O', (1.01, -40, 0.81), (math.pi / 2, 0, 0), 16.24, (1280, 832)),
             ('top', 'O', (1.2, 0, 40), (0, 0, math.pi), 16.24, (1280, 832)),
             ('bottom', 'O', (1.2, 0, -40), (math.pi, 0, math.pi), 16.24, (1280, 832)),
             ('chase', 'P', (-24, 13, 9), None, 50, (1280, 720)),
             ('beauty', 'P', (17, -13, 3.5), None, 55, (1600, 900)),
             ('nose', 'P', (11.5, -4.5, 1.2), (6.6, 0, -0.1), 50, (1280, 720)),
             ('front', 'P', (19.0, 1.4, -1.0), (5.2, 0.2, 0.1), 72, (1280, 900)),          # head-on, like photo 60
             ('noseside', 'O', (6.3, 40, 0.2), (math.pi / 2, 0, math.pi), 4.4, (1280, 720))]   # port side, nose + canopy
    for name, typ, pos, rot, sz, res in views:
        sc.render.resolution_x, sc.render.resolution_y = res
        cam.location = pos
        if typ == 'O': cam.data.type = 'ORTHO'; cam.data.ortho_scale = sz; cam.rotation_euler = rot
        else:
            cam.data.type = 'PERSP'; cam.data.lens = sz; cam.rotation_euler = (Vector(rot or (0.5, 0, 0.2)) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
        if name in ('chase', 'beauty', 'nose', 'front'):
            for o in bpy.data.objects:
                if o.name == 'gear': o.hide_render = True
            w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.42, 0.55, 0.75, 1); sun.data.energy = 4.5; sun.rotation_euler = (math.radians(50), 0, math.radians(35))
        sc.render.filepath = os.path.join(rdir, f'v_{name}.png'); bpy.ops.render.render(write_still=True); print('SHOT', sc.render.filepath, flush=True)

main()
