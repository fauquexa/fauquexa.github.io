"""Alpine bush kit, phase 1 (options for Alain): procedural branch skeletons with leaf / needle clusters, no balls.

Six species x 3 seeded variants: alpenrose (low spreading mat, optional pink bloom), common juniper (prostrate, spiky),
green alder (multi-stem fan with snow-pressure knees), hazel (vase of straight rods, flat leaf sprays), willow scrub
(many thin upright rods, narrow grey-green leaves), young spruce thicket (3-5 saplings, whorled herringbone sprays).

Per instance: LOD0 <= 1500 triangles (stems as 3-sided tapered tubes, leaves as folded 2-4 triangle polygons),
LOD1 <= 300 (leaves k-means clustered into star-convex cards that follow each cluster's real outline, main stems as cones),
LOD2 = two crossed cards (4 triangles) on an unlit albedo x AO atlas (bush_atlas.png, 6 x 6 cells of 256 px).

Shading data (STYLE.md section 1: shape, not light): COLOR_0 = linear albedo x subtle AO (floor 0.66, strength 0.45),
custom normals bent toward the crown surface (so a bush shades as one airy volume, not as 1000 flat leaves),
leaf faces oriented outward. Materials: bush.bark, bush.leaf, bush.leafgloss (alpenrose), bush.bloom, bush.card.

Usage:  blender --background --python build_bush_kit.py -- <outdir> [build|preview|sheet] [species,...]
  build   : GLBs + bush.json (+ atlas)            preview : build + 3/4 cells of the given species (no export)
  sheet   : build + export + atlas + all sheet cells (compose with compose_bush_sheet.py)
"""
import bpy, math, random, sys, os, json, time
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'bush_out')
MODE = argv[1] if len(argv) > 1 else 'build'
ONLY = argv[2].split(',') if len(argv) > 2 and argv[2] else None
os.makedirs(os.path.join(OUT, 'cells'), exist_ok=True)
T0 = time.time()
UP = Vector((0, 0, 1))
LOD0_MAX, LOD1_MAX = 1500, 300
COST = {'ell': 2, 'pent': 3, 'round': 4, 'lance': 2, 'needle': 1, 'spray': 6, 'bell': 3}
SHAPES = {   # (u along the leaf 0..1, v across -0.5..0.5), fanned from the first point
    'ell': [(0, 0), (0.42, 0.5), (1, 0), (0.42, -0.5)],
    'lance': [(0, 0), (0.38, 0.5), (1, 0), (0.38, -0.5)],
    'pent': [(0, 0), (0.38, 0.5), (0.92, 0.26), (0.92, -0.26), (0.38, -0.5)],
    'round': [(0, 0), (0.22, 0.44), (0.62, 0.5), (1, 0), (0.62, -0.5), (0.22, -0.44)],
    'needle': [(0, 0.5), (1, 0), (0, -0.5)],
}
MAT_NAMES = ['bush.bark', 'bush.leaf', 'bush.bloom', 'bush.leafgloss', 'bush.card']


def V(*a):
    return Vector(a)


def srgb(h):
    h = h.lstrip('#')
    return tuple((int(h[i:i + 2], 16) / 255.0) ** 2.2 for i in (0, 2, 4))


def basis(t):
    ref = UP if abs(t.z) < 0.9 else V(1, 0, 0)
    u = t.cross(ref).normalized()
    return u, t.cross(u).normalized()


class MB:
    """triangle soup: per-corner position, colour, normal; per-triangle material"""
    def __init__(s):
        s.v, s.c, s.n, s.m, s.g = [], [], [], [], []; s.cur = -1; s.next = 0   # g: polygon (leaf) id per triangle, -1 = stem

    def tri(s, ps, cs, ns, mat):
        if (ps[1] - ps[0]).cross(ps[2] - ps[0]).length < 1e-10:
            return
        s.v += [Vector(p) for p in ps]; s.c += [tuple(c) for c in cs]; s.n += [Vector(n).normalized() for n in ns]
        s.m.append(mat); s.g.append(s.cur)

    @property
    def ntri(s):
        return len(s.m)


# ------------------------------------------------------------------ primitives
def tube(mb, pts, r0, r1, sides, col, rnd, tip=True):
    n = len(pts)
    if n < 2:
        return
    mb.cur = -1
    t = (pts[1] - pts[0]).normalized(); u, _ = basis(t); ph = rnd.random() * 6.283
    rings = []
    for i in range(n - 1 if tip else n):
        t = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
        u = u - t * u.dot(t)
        if u.length < 1e-6:
            u, _ = basis(t)
        u.normalize(); w = t.cross(u); r = r0 + (r1 - r0) * i / (n - 1)
        ring = []
        for k in range(sides):
            a = ph + 6.2832 * k / sides; d = u * math.cos(a) + w * math.sin(a)
            ring.append((pts[i] + d * r, d))
        rings.append(ring)
    cc = [col] * 3
    for i in range(len(rings) - 1):
        A, B = rings[i], rings[i + 1]
        for k in range(sides):
            k2 = (k + 1) % sides
            mb.tri([A[k][0], B[k2][0], B[k][0]], cc, [A[k][1], B[k2][1], B[k][1]], 0)
            mb.tri([A[k][0], A[k2][0], B[k2][0]], cc, [A[k][1], A[k2][1], B[k2][1]], 0)
    if tip:
        A = rings[-1]; ap = pts[-1]; tn = (pts[-1] - pts[-2]).normalized()
        for k in range(sides):
            k2 = (k + 1) % sides
            mb.tri([A[k][0], A[k2][0], ap], cc, [A[k][1], A[k2][1], A[k][1] + A[k2][1] + tn * 0.5], 0)


def tube_cost(npts, sides, tip=True):
    return sides * 2 * (npts - 2 if tip else npts - 1) + (sides if tip else 0)


def poly(mb, pts, cols, crown, k, mat):
    fn = Vector()
    for i in range(1, len(pts) - 1):
        fn += (pts[i] - pts[0]).cross(pts[i + 1] - pts[0])
    if fn.length < 1e-12:
        return
    c = sum(pts, Vector()) / len(pts)
    if fn.dot(crown(c)) < 0:   # outward facing (two-sided in the app, but the custom normal must agree with the face)
        pts = [pts[0]] + pts[:0:-1]; cols = [cols[0]] + cols[:0:-1]; fn = -fn
    fn.normalize()
    if mat != 'keep':
        mb.cur = mb.next; mb.next += 1
    ns = [(fn * (1 - k) + crown(p) * k).normalized() for p in pts]
    for i in range(1, len(pts) - 1):
        mb.tri([pts[0], pts[i], pts[i + 1]], [cols[0], cols[i], cols[i + 1]], [ns[0], ns[i], ns[i + 1]], mat)


def leaf(mb, crown, base, d, h, L, W, shape, col, fold=0.25, droop=0.15, mat=1, k=0.55):
    d = d.normalized(); s = d.cross(h)
    if s.length < 1e-6:
        s = basis(d)[0]
    s.normalize(); n = s.cross(d).normalized()
    pts, cols = [], []
    for (u, v) in SHAPES[shape]:
        pts.append(base + d * (L * u) + s * (W * v) + n * (fold * abs(v) * W - droop * u * u * L))
        cols.append(tuple(x * (0.9 + 0.17 * u) for x in col))
    poly(mb, pts, cols, crown, k, mat)


def spray(mb, crown, base, d, L, W, col, n=3, mat=1):
    """conifer shoot: herringbone of 2n needle-spikes along a midrib (serrated, see-through outline)"""
    d = d.normalized(); s = d.cross(UP)
    if s.length < 1e-6:
        s = V(1, 0, 0)
    s.normalize(); nr = s.cross(d).normalized()
    for side in (-1, 1):
        for i in range(n):
            t0, t1 = i / n, (i + 1) / n
            w = W * (1 - 0.55 * t0)
            a = base + d * (L * t0); b = base + d * (L * t1)
            o = base + d * (L * min(1.0, t1 + 0.35 / n)) + s * (side * w) - nr * (0.25 * w)
            c0 = tuple(x * 0.92 for x in col); c1 = tuple(x * (1.0 + 0.1 * t1) for x in col)
            poly(mb, [a, o, b], [c0, c1, c0], crown, 0.6, mat)


def bell(mb, crown, p, d, sz, col):
    u, w = basis(d)
    ring = [p + d * sz + (u * math.cos(a) + w * math.sin(a)) * sz * 0.5 for a in (0.3, 2.4, 4.5)]
    for k in range(3):
        q = [p, ring[k], ring[(k + 1) % 3]]
        poly(mb, q, [tuple(x * 0.85 for x in col), col, col], crown, 0.5, 2)


# ------------------------------------------------------------------ growth helpers
def path(rnd, p0, d0, L, nseg, jit=0.12, up=0.0, sag=0.0, zmin=0.03):
    pts = [p0.copy()]; d = d0.normalized(); p = p0.copy(); seg = L / nseg
    for i in range(nseg):
        f = i / max(1, nseg - 1)
        d = (d + V(rnd.gauss(0, jit), rnd.gauss(0, jit), rnd.gauss(0, jit) * 0.6) + UP * (up - sag * f)).normalized()
        p = p + d * seg
        if p.z < zmin:
            p.z = zmin + rnd.random() * 0.02; d.z = abs(d.z) * 0.5 + 0.05; d.normalize()
        pts.append(p.copy())
    return pts


def plen(pts):
    return sum((pts[i + 1] - pts[i]).length for i in range(len(pts) - 1))


def at(pts, t):
    ls = [(pts[i + 1] - pts[i]).length for i in range(len(pts) - 1)]; x = t * sum(ls)
    for i, l in enumerate(ls):
        if x <= l or i == len(ls) - 1:
            f = min(1.0, x / l) if l > 0 else 0.0
            return pts[i].lerp(pts[i + 1], f), (pts[i + 1] - pts[i]).normalized()
        x -= l


def child_dir(t, ang, az):
    u, w = basis(t); r = u * math.cos(az) + w * math.sin(az)
    return (t * math.cos(ang) + r * math.sin(ang)).normalized()


def ellcrown(c, a, up=0.3):
    def f(p):
        q = p - c; g = V(q.x / a.x ** 2, q.y / a.y ** 2, q.z / a.z ** 2)
        if g.length < 1e-9:
            g = UP.copy()
        g.normalize()
        return (g + UP * up).normalized()
    return f


class Bush:
    def __init__(s, sp, var, seed, H, crown, pal, tipc=None, bark='#5b4a3a', lod1_stems=0):
        s.sp, s.var, s.seed, s.H, s.crown = sp, var, seed, H, crown
        s.rnd = random.Random(seed); s.pal = pal; s.tipc = tipc; s.bark = srgb(bark)
        s.stems = []; s.req = []; s.lod1_stems = lod1_stems

    def col(s, z, tipw=0.0):
        r = s.rnd; c = srgb(r.choice(s.pal))
        if s.tipc and r.random() < tipw:
            c = srgb(s.tipc)
        v = 1 + r.uniform(-0.08, 0.08); hz = r.uniform(-1, 1) * 0.05
        zf = max(0.0, min(1.0, z / s.H)); g = 0.94 + 0.12 * zf
        return (c[0] * v * g * (1 + hz), c[1] * v * g, c[2] * v * g * (1 - 1.5 * hz))

    def stem(s, pts, r0, r1, sides=3, tip=True):
        s.stems.append((pts, r0, r1, sides, tip))

    def leaf(s, *a, **kw):
        s.req.append(('leaf', a, kw))

    def spray(s, *a, **kw):
        s.req.append(('spray', a, kw))

    def bell(s, *a):
        s.req.append(('bell', a, {}))


def req_cost(q):
    kind, a, kw = q
    if kind == 'leaf':
        return COST[a[6]]
    if kind == 'spray':
        return 2 * kw.get('n', 3)
    if kind == 'fill':
        return (a[6] if len(a) > 6 else 8) * (1 if len(a) > 7 and a[7] == 'needle' else 2)
    return {'flower': 5}.get(kind, 3)


# ------------------------------------------------------------------ species
def lspray(B, c, axis, nh, R, k, L, Wr, shape='ell', fold=0.15, droop=0.12, mat=1, tipw=0.15):
    """a leafy twig: k leaves alternating left / right along a short axis (length R) plus a terminal leaf"""
    r = B.rnd; axis = axis.normalized(); s = axis.cross(nh)
    if s.length < 1e-6:
        s = basis(axis)[0]
    s.normalize(); nn = s.cross(axis).normalized(); sd = 1 if r.random() < 0.5 else -1
    for i in range(k):
        if i == k - 1:
            base = c + axis * R; d = (axis + nn * r.uniform(-0.15, 0.2)).normalized()
        else:
            sd = -sd; base = c + axis * (R * (i + 0.6) / k)
            d = (axis * r.uniform(0.45, 0.8) + s * sd * 0.85 + nn * r.uniform(-0.3, 0.2)).normalized()
        LL = L * r.uniform(0.82, 1.12)
        B.leaf(B.crown, base, d, nn, LL, LL * Wr, shape, B.col(base.z, tipw * (i + 1) / k), fold, droop, mat)


def rosette(B, p, ax, k, L, Wr, shape='ell', open_=(0.95, 1.4), fold=0.3, droop=0.12, mat=1, tipw=0.3):
    r = B.rnd; ph = r.uniform(0, 6.283)
    for i in range(k):
        az = ph + 6.283 * i / k + r.uniform(-0.3, 0.3)
        d = child_dir(ax, r.uniform(*open_), az); LL = L * r.uniform(0.85, 1.12)
        B.leaf(B.crown, p - ax * 0.01, d, ax, LL, LL * Wr, shape, B.col(p.z, tipw), fold, droop, mat)


def alpenrose(var, dn=1.0):
    seed = 1100 + var; r = random.Random(seed)
    H = r.uniform(0.5, 0.72); W = r.uniform(1.3, 1.75); D = W * r.uniform(0.7, 0.92)
    B = Bush('alpenrose', var, seed, H, ellcrown(V(0, 0, H * 0.2), V(W / 2, D / 2, H * 0.85), 0.5),
             ['#4f7234', '#587a38', '#4a6d31', '#61833c'], tipc='#76963f', bark='#6b5a48')
    r = B.rnd; bloom = (0.55, 0.0, 0.3)[var]; nst = r.randint(12, 15)

    def ros(p, t, k):
        ax = (t + UP * 1.3).normalized()
        rosette(B, p, ax, k, r.uniform(0.11, 0.13), 0.42, 'ell', (1.05, 1.5), 0.22, 0.1, 3, 0.35)
        if r.random() < bloom:
            for _ in range(r.randint(4, 6)):
                bd = child_dir(ax, r.uniform(0.15, 0.7), r.uniform(0, 6.283))
                B.bell(B.crown, p + ax * 0.02, bd, r.uniform(0.028, 0.036), srgb(r.choice(['#d9467f', '#c83c72', '#e45a92'])))

    for i in range(nst):
        az = 6.283 * i / nst + r.uniform(-0.35, 0.35); el = r.uniform(0.3, 0.7)
        d0 = V(math.cos(az) * W / 1.5, math.sin(az) * D / 1.5, 0).normalized() * math.cos(el) + UP * math.sin(el)
        p0 = V(r.gauss(0, 0.07), r.gauss(0, 0.07), 0.0)
        L = r.uniform(0.45, 0.72) * W / 1.5
        pts = path(r, p0, d0, L, 2, jit=0.22, up=0.1)
        B.stem(pts, 0.009, 0.004, 3)
        nc = r.randint(2, 3)
        for j in range(nc):
            p, t = at(pts, r.uniform(0.3, 0.85))
            cd = child_dir(t, r.uniform(0.45, 0.85), r.uniform(0, 6.283)); cd.z = abs(cd.z) * 0.8 + 0.25
            cp = path(r, p, cd, L * r.uniform(0.35, 0.55), 1, jit=0.22, up=0.12)
            B.stem(cp, 0.006, 0.003, 3)
            ros(cp[-1], (cp[-1] - cp[-2]).normalized(), r.randint(6, 8))
        ros(pts[-1], (pts[-1] - pts[-2]).normalized(), r.randint(6, 8))
        n = max(0, int(round(dn * 2.2 + r.uniform(-0.5, 0.5))))
        for j in range(n):   # extra rosettes on short spurs: the mat closes up with density
            p, t = at(pts, r.uniform(0.25, 0.95))
            ros(p + child_dir(t, 1.2, r.uniform(0, 6.283)) * 0.04 + UP * 0.03, child_dir(t, 0.7, r.uniform(0, 6.283)), r.randint(5, 7))
    return B


def juniper(var, dn=1.0):
    seed = 1200 + var; r = random.Random(seed)
    H = r.uniform(0.32, 0.48); W = r.uniform(1.6, 2.3); D = W * r.uniform(0.6, 0.85)
    B = Bush('juniper', var, seed, H, ellcrown(V(0, 0, 0), V(W / 2, D / 2, H * 1.15), 0.35),
             ['#62826e', '#6a8973', '#73907b', '#5d7b68'], tipc='#8aa48f', bark='#7a6656')
    r = B.rnd; nm = r.randint(9, 12)

    def needles(pts, t0, step):
        Lp = plen(pts); n = max(1, int(Lp * (1 - t0) / step))
        for i in range(n):
            p, t = at(pts, t0 + (1 - t0) * (i + r.random() * 0.6) / n)
            ph = r.uniform(0, 2.1)
            for k in range(3):
                d = child_dir(t, r.uniform(0.4, 0.75), ph + 2.094 * k)
                d.z = abs(d.z) * 0.8 + 0.15; d.normalize()
                L = r.uniform(0.09, 0.12)
                B.leaf(B.crown, p, d, UP, L, 0.026, 'needle', B.col(p.z + 0.1, 0.3 * (i / n)), 0.0, 0.05, 1, 0.6)

    step = 0.06 / dn
    for i in range(nm):
        az = 6.283 * i / nm + r.uniform(-0.4, 0.4); el = r.uniform(0.06, 0.25)
        d0 = (V(math.cos(az) * W, math.sin(az) * D, 0).normalized() * math.cos(el) + UP * math.sin(el)).normalized()
        p0 = V(r.gauss(0, 0.08), r.gauss(0, 0.08), 0.03)
        L = r.uniform(0.55, 0.95) * W / 2
        pts = path(r, p0, d0, L, 3, jit=0.1, up=0.07)
        B.stem(pts, 0.012, 0.005, 3)
        needles(pts, 0.12, step)
        ns = r.randint(3, 5); side = 1 if r.random() < 0.5 else -1
        for j in range(ns):
            t = 0.15 + 0.8 * (j + r.random() * 0.5) / ns
            p, tt = at(pts, t); side = -side
            rr = tt.cross(UP).normalized() * side
            cd = (tt * math.cos(0.8) + rr * math.sin(0.8) + UP * r.uniform(0.15, 0.45)).normalized()
            cp = path(r, p, cd, r.uniform(0.2, 0.4) * (1 - 0.4 * t), 1, jit=0.15, up=0.08)
            needles(cp, 0.0, step)
    return B


def broadleaf_sprays(B, pts, t0, every, L, Wr, k, shape, outv=None, flat=0.45, tipw=0.25):
    r = B.rnd; n = max(1, int(plen(pts) * (1 - t0) / every)); az = r.uniform(0, 6.283)
    for i in range(n):
        q, qt = at(pts, t0 + (1 - t0) * (i + r.uniform(0.2, 0.8)) / n); az += 2.4
        ax = child_dir(qt, r.uniform(0.7, 1.15), az)
        if outv is not None:
            ax = (ax + outv * 0.6).normalized()
        ax.z = ax.z * flat + 0.05; ax.normalize()
        nh = (UP * 0.75 + B.crown(q) * 0.25).normalized()
        lspray(B, q, ax, nh, L * k * 0.42, k, L, Wr, shape, 0.08, 0.07, 1, tipw)


def alder(var, dn=1.0):
    seed = 1300 + var; r = random.Random(seed)
    H = r.uniform(1.9, 2.6); W = H * r.uniform(0.95, 1.2)
    B = Bush('alder', var, seed, H, ellcrown(V(0, 0, H * 0.55), V(W / 2, W * 0.45, H * 0.55), 0.3),
             ['#628a3a', '#6c9241', '#5b8436', '#779a4c'], tipc='#8aa954', bark='#857a68', lod1_stems=7)
    r = B.rnd; az0 = r.uniform(0, 6.283); nst = r.randint(7, 9)
    for i in range(nst):
        az = az0 + r.uniform(-1.5, 1.5) if i < nst * 0.7 else r.uniform(0, 6.283)
        el = r.uniform(0.3, 0.7)   # snow-pressed knee, then upright
        d0 = (V(math.cos(az), math.sin(az), 0) * math.cos(el) + UP * math.sin(el)).normalized()
        p0 = V(r.gauss(0, 0.1), r.gauss(0, 0.1), 0.0)
        L = H * r.uniform(0.85, 1.12)
        pts = path(r, p0, d0, L, 3, jit=0.07, up=0.32)
        B.stem(pts, r.uniform(0.024, 0.034), 0.007, 3)
        broadleaf_sprays(B, pts, 0.3, 0.3 / dn, 0.155, 0.68, 5, 'ell')
        nb = r.randint(3, 4)
        for j in range(nb):
            t = 0.35 + 0.55 * (j + r.random() * 0.6) / nb
            p, tt = at(pts, t)
            cd = child_dir(tt, r.uniform(0.55, 0.9), r.uniform(0, 6.283)); cd.z *= 0.6; cd.normalize()
            cp = path(r, p, cd, r.uniform(0.4, 0.65) * (1.15 - t), 1, jit=0.14, up=0.06)
            B.stem(cp, 0.01, 0.004, 3)
            broadleaf_sprays(B, cp, 0.0, 0.22 / dn, 0.155, 0.68, 5, 'ell')
    return B


def hazel(var, dn=1.0):
    seed = 1400 + var; r = random.Random(seed)
    H = r.uniform(2.7, 3.4); W = H * r.uniform(0.85, 1.05)
    B = Bush('hazel', var, seed, H, ellcrown(V(0, 0, H * 0.62), V(W / 2, W / 2, H * 0.5), 0.3),
             ['#6a9241', '#749a4b', '#64893d', '#7ea150'], tipc='#90ad58', bark='#8f7a60', lod1_stems=8)
    r = B.rnd; nst = r.randint(9, 11)
    for i in range(nst):
        az = 6.283 * i / nst + r.uniform(-0.4, 0.4); el = r.uniform(1.08, 1.36)
        d0 = (V(math.cos(az), math.sin(az), 0) * math.cos(el) + UP * math.sin(el)).normalized()
        p0 = V(math.cos(az) * 0.12 + r.gauss(0, 0.05), math.sin(az) * 0.12 + r.gauss(0, 0.05), 0.0)
        L = H * r.uniform(0.8, 1.08)
        pts = path(r, p0, d0, L, 3, jit=0.04, up=0.0, sag=0.14)   # straight rods, arching over at the top
        B.stem(pts, r.uniform(0.022, 0.03), 0.007, 3)
        out = V(math.cos(az), math.sin(az), 0)
        broadleaf_sprays(B, pts, 0.35, 0.34 / dn, 0.2, 0.8, 4, 'ell', out, 0.3)
        for j in range(r.randint(2, 3)):
            t = 0.45 + 0.45 * (j + r.random() * 0.5) / 3
            p, tt = at(pts, t)
            cd = (out * r.uniform(0.6, 1.0) + V(r.gauss(0, 0.5), r.gauss(0, 0.5), 0) + UP * r.uniform(0.0, 0.3)).normalized()
            cp = path(r, p, cd, r.uniform(0.5, 0.85) * (1.2 - t), 1, jit=0.1, sag=0.08)
            B.stem(cp, 0.01, 0.004, 3)
            broadleaf_sprays(B, cp, 0.0, 0.24 / dn, 0.2, 0.8, 4, 'ell', out, 0.3)
    return B


def willow(var, dn=1.0):
    seed = 1500 + var; r = random.Random(seed)
    H = r.uniform(1.5, 2.2); W = H * r.uniform(0.8, 1.05)
    B = Bush('willow', var, seed, H, ellcrown(V(0, 0, H * 0.55), V(W / 2, W / 2, H * 0.55), 0.25),
             ['#6f8c62', '#7a966b', '#66845a', '#8da27f'], tipc='#9cae8c', bark='#86705a', lod1_stems=8)
    r = B.rnd; nst = r.randint(14, 18)
    for i in range(nst):
        az = r.uniform(0, 6.283); el = r.uniform(1.05, 1.4)
        d0 = (V(math.cos(az), math.sin(az), 0) * math.cos(el) + UP * math.sin(el)).normalized()
        p0 = V(r.gauss(0, 0.1), r.gauss(0, 0.1), 0.0)
        L = H * r.uniform(0.65, 1.05)
        pts = path(r, p0, d0, L, 3, jit=0.05, up=0.02)
        B.stem(pts, r.uniform(0.01, 0.015), 0.004, 3)
        rods = [(pts, 0.25)]
        if r.random() < 0.6:
            p, tt = at(pts, r.uniform(0.4, 0.7))
            cp = path(r, p, child_dir(tt, 0.45, r.uniform(0, 6.283)), L * r.uniform(0.3, 0.45), 1, jit=0.06, up=0.05)
            B.stem(cp, 0.006, 0.003, 3); rods.append((cp, 0.1))
        for cpts, t0 in rods:
            n = int(plen(cpts) * (1 - t0) / (0.05 / dn)); az = r.uniform(0, 6.283)
            for k in range(n):
                q, qt = at(cpts, t0 + (1 - t0) * (k + 0.5) / n); az += 2.4
                d = child_dir(qt, r.uniform(0.4, 0.75), az)
                rad = (d - qt * d.dot(qt)).normalized()
                L = r.uniform(0.12, 0.15)
                B.leaf(B.crown, q, d, rad, L, L * 0.24, 'lance', B.col(q.z, 0.18), 0.25, 0.08)
    return B


def spruce(var, dn=1.0):
    seed = 1600 + var; r = random.Random(seed)
    nt = (4, 3, 4)[var]
    trees = []
    for i in range(nt):
        if i == 0:
            trees.append((V(0, 0, 0), r.uniform(2.0, 2.5)))
        else:
            a = r.uniform(0, 6.283); d = r.uniform(0.55, 1.0)
            trees.append((V(math.cos(a) * d, math.sin(a) * d, 0), r.uniform(0.8, 1.6)))
    Hm = max(h for _, h in trees)

    def crown(p):
        best = min(trees, key=lambda t: (V(p.x - t[0].x, p.y - t[0].y, 0).length) / max(0.3, t[1] - p.z + 0.2))
        q = V(p.x - best[0].x, p.y - best[0].y, 0)
        g = q.normalized() if q.length > 1e-6 else V(1, 0, 0)
        return (g + UP * 0.55).normalized()

    B = Bush('spruce', var, seed, Hm, crown, ['#527049', '#5b784f', '#4f6a4b', '#627f54'], tipc='#789560',
             bark='#6a5848', lod1_stems=4)
    r = B.rnd
    for base, H in trees:
        pts = path(r, base, UP, H, 2, jit=0.02)
        B.stem(pts, 0.015 + H * 0.01, 0.004, 3)
        z = r.uniform(0.08, 0.14); step = (0.17 + 0.04 * H) / dn ** 0.5; ph = r.uniform(0, 6.283)
        while z < H - 0.12:
            nb = r.randint(4, 5); ph += 0.6; f = z / H
            for k in range(nb):
                az = ph + 6.283 * k / nb + r.uniform(-0.25, 0.25)
                L = (H - z) * r.uniform(0.4, 0.52) + 0.07
                el = -0.25 + 0.45 * f + r.uniform(-0.08, 0.08)
                d0 = (V(math.cos(az), math.sin(az), 0) * math.cos(el) + UP * math.sin(el)).normalized()
                p0 = base + UP * z
                t = d0
                B.spray(B.crown, p0, t, L, max(0.06, L * 0.42), B.col(z, 0.25), n=2)
                if L > 0.32 and r.random() < dn:
                    q = p0 + t * (L * 0.45)
                    for sd in (-1, 1):
                        sdd = (t + t.cross(UP).normalized() * sd * 0.9 + UP * 0.12).normalized()
                        B.spray(B.crown, q, sdd, L * 0.42, L * 0.2, B.col(z, 0.3), n=1)
            z += step * r.uniform(0.85, 1.15)
        top = base + UP * H
        B.spray(B.crown, top - UP * 0.22, UP, 0.24, 0.07, srgb('#6a8752'), n=2)
    return B


def stem_cost(B):
    return sum(tube_cost(len(p), s, t) for p, r0, r1, s, t in B.stems)


def generate(fn, var):
    """grow, then rescale the leaf density so leaves + stems fill ~97 % of the LOD0 budget"""
    dn = 1.0
    for _ in range(4):
        B = fn(var, dn)
        sc_, lc = stem_cost(B), sum(req_cost(q) for q in B.req)
        f = (LOD0_MAX * 0.97 - sc_) / max(1, lc)
        if 0.93 < f < 1.03:
            break
        dn *= max(0.4, min(2.5, f))
    B.dn = dn
    return B


SPECIES = [
    ('alpenrose', alpenrose, 'Alpenrose', 'Rhododendron ferrugineum: low spreading mat, glossy leaves, pink bloom'),
    ('juniper', juniper, 'Common juniper', 'Juniperus communis nana: prostrate, spiky, blue-green'),
    ('alder', alder, 'Green alder', 'Alnus viridis: multi-stem fan, snow-pressed knees'),
    ('hazel', hazel, 'Hazel', 'Corylus avellana: vase of straight rods, flat leaf sprays'),
    ('willow', willow, 'Willow scrub', 'Salix sp.: thin upright rods, narrow grey-green leaves'),
    ('spruce', spruce, 'Young spruce thicket', 'Picea abies saplings in a clump'),
]


# ------------------------------------------------------------------ round 2: fuller, voluminous species
def fillcard(mb, crown, c, n, R, col, rnd, lobes=8, shape='ell'):
    """inner volume clump: a loose rosette of `lobes` leaves (or needles) radiating from c, each tilted on its own, colour =
    leaf colour (no dark core). Reads as a leaf cluster, not as one big star-shaped leaf."""
    n = n.normalized(); u, w = basis(n); ph = rnd.uniform(0, 6.283)
    for i in range(lobes):
        a = ph + 6.283 * i / lobes + rnd.uniform(-0.25, 0.25)
        d = (u * math.cos(a) + w * math.sin(a) + n * rnd.uniform(-0.35, 0.45)).normalized()
        L = R * rnd.uniform(0.7, 1.1)
        cc = tuple(x * rnd.uniform(0.9, 1.1) for x in col)
        leaf(mb, crown, c + d * 0.02, d, n, L, L * (0.16 if shape == 'needle' else 0.42), 'needle' if shape == 'needle' else 'ell', cc, 0.25, 0.12, 1, 0.7)


def flowerstar(mb, crown, p, n, rf, col, rnd):
    n = n.normalized(); u, w = basis(n); ph = rnd.uniform(0, 6.283)
    rim = [p + (u * math.cos(ph + 1.2566 * i) + w * math.sin(ph + 1.2566 * i)) * rf * rnd.uniform(0.85, 1.1) - n * 0.15 * rf for i in range(5)]
    cc = tuple(x * 0.9 for x in col)
    for i in range(5):
        poly(mb, [p + n * 0.1 * rf, rim[i], rim[(i + 1) % 5]], [cc, col, col], crown, 0.5, 2)


def B_fill(B, *a):
    B.req.append(('fill', a, {}))


def B_flower(B, *a):
    B.req.append(('flower', a, {}))


VOL = {   # voluminous shrubs: params for volume()
    'elder': dict(seed=1700, title='Elder', desc='Sambucus nigra: arching stems, pinnate leaves, cream umbels',
                  H=(2.6, 3.4), WH=(0.95, 1.2), zc=0.6, nst=(5, 7), r0=0.04, el=(0.95, 1.3), arch=0.2, nt=70, k=5, shape='ell',
                  L=0.17, Wr=0.48, fill=9, pal=['#5d8a3a', '#66923f', '#578236', '#709a48'], tipc='#80a752', bark='#8a8070',
                  fl=[('umbel', 0.35, ['#eee6c8', '#f2ecd6'], 0.1), ('umbel', 0.15, ['#eee6c8'], 0.1), ('berry', 0.3, ['#2a2030', '#36283a'], 0.02)]),
    'wildrose': dict(seed=1800, title='Wild rose', desc='Rosa canina: arching canes, dense mound, pink flowers',
                     H=(1.5, 2.1), WH=(1.15, 1.5), zc=0.5, nst=(8, 11), r0=0.014, el=(0.9, 1.25), arch=0.35, nt=80, k=5, shape='ell',
                     L=0.13, Wr=0.55, fill=7, pal=['#5a8a40', '#64924a', '#55803c', '#6e9a50'], tipc='#7fa65a', bark='#7a7050',
                     fl=[('rose', 0.4, ['#e88fb0', '#f0a8c2', '#df7aa0'], 0.045), ('rose', 0.15, ['#f3c2d2', '#e88fb0'], 0.045), ('berry', 0.3, ['#c8321e', '#b02818'], 0.022)]),
    'hawthorn': dict(seed=1900, title='Hawthorn', desc='Crataegus monogyna: dense, lobed leaves, blossom or red haws',
                     H=(2.4, 3.3), WH=(0.9, 1.2), zc=0.6, nst=(3, 5), r0=0.05, el=(1.0, 1.35), arch=0.0, nt=78, k=6, shape='pent',
                     L=0.12, Wr=0.85, fill=11, pal=['#55803a', '#5e8a3f', '#4f7a36', '#6a9447'], tipc='#78a050', bark='#6e655a',
                     fl=[('bell', 0.4, ['#f4f1e6', '#ece6d6'], 0.026), ('berry', 0.35, ['#b8241a', '#a01c14'], 0.02), None]),
    'blackthorn': dict(seed=2000, title='Blackthorn thicket', desc='Prunus spinosa: dark twiggy thicket, small leaves, sloes',
                       H=(1.5, 2.3), WH=(1.3, 1.8), zc=0.55, nst=(10, 14), r0=0.018, el=(0.95, 1.35), arch=0.05, nt=85, k=6, shape='ell',
                       L=0.11, Wr=0.5, fill=10, pal=['#4e7536', '#567d3a', '#4a6f33', '#5f8640'], tipc='#6c9046', bark='#3f3833',
                       fl=[('berry', 0.25, ['#2f3a66', '#3a4570'], 0.02), None, ('bell', 0.3, ['#f4f1e6'], 0.022)]),
    'bramble': dict(seed=2100, title='Bramble / raspberry', desc='Rubus: low mound of arching canes, trifoliate leaves',
                    H=(0.8, 1.2), WH=(2.0, 2.7), zc=0.3, nst=(9, 12), r0=0.011, el=(0.7, 1.1), arch=0.6, nt=90, k=3, shape='ell',
                    L=0.15, Wr=0.65, fill=7, pal=['#4f7a34', '#58823a', '#4b7232', '#628a40'], tipc='#6e9446', bark='#7a5048',
                    fl=[('berry', 0.3, ['#2a2030', '#3a2030', '#f2eee6'], 0.02), ('bell', 0.25, ['#f2eee6', '#f4e4ea'], 0.022), ('berry', 0.35, ['#c42a3a', '#d63a48'], 0.02)]),
    'privet': dict(seed=2200, title='Garden shrub', desc='privet / lilac-like hedge shrub near houses: dense, small leaves',
                   H=(1.6, 2.3), WH=(1.0, 1.35), zc=0.55, nst=(8, 12), r0=0.016, el=(1.15, 1.45), arch=0.0, nt=95, k=6, shape='ell',
                   L=0.11, Wr=0.45, fill=13, pal=['#557d34', '#5c8538', '#507633', '#64903e'], tipc='#709a46', bark='#6a6258',
                   fl=[None, ('bell', 0.12, ['#f2efe4'], 0.03), ('bell', 0.3, ['#b89ad8', '#a98ad0'], 0.035)]),
    'rowan': dict(seed=2300, title='Rowan scrub', desc='Sorbus aucuparia: upright multi-stem, pinnate leaves, orange berries',
                  H=(3.0, 3.9), WH=(0.7, 0.95), zc=0.64, nst=(3, 5), r0=0.035, el=(1.2, 1.45), arch=0.0, nt=64, k=7, shape='lance',
                  L=0.12, Wr=0.32, fill=6, pal=['#5f8a3c', '#68923f', '#5a8438', '#729a4a'], tipc='#80a452', bark='#8c867a',
                  fl=[('berry', 0.4, ['#d8502a', '#e0602c', '#c84424'], 0.024), ('bell', 0.3, ['#f2eee0'], 0.03), ('berry', 0.25, ['#d8502a'], 0.024)]),
}


def volume(sp, var, dn=1.0):
    P = VOL[sp]; seed = P['seed'] + var; r = random.Random(seed)
    H = r.uniform(*P['H']); W = H * r.uniform(*P['WH']); D = W * r.uniform(0.75, 1.0)
    zc = H * P['zc']; c = V(0, 0, zc); a = V(W / 2, D / 2, H - zc)
    lob = [(V(r.gauss(0, 1), r.gauss(0, 1), r.gauss(0.3, 0.8)).normalized(), r.uniform(0.12, 0.3) * (1 if i < 4 else -0.7), r.uniform(2, 4))
           for i in range(6)]
    holes = [V(r.gauss(0, 1), r.gauss(0, 1), r.gauss(0, 0.7)).normalized() for _ in range(3)]

    def surf(d):
        s = 1.0 + sum(am * max(0.0, d.dot(u)) ** p for u, am, p in lob)
        return c + V(d.x * a.x, d.y * a.y, d.z * a.z) * (s / 1.12)

    B = Bush(sp, var, seed, H, ellcrown(c, a, 0.3), P['pal'], tipc=P['tipc'], bark=P['bark'], lod1_stems=min(6, P['nst'][1]))
    r = B.rnd; fl = P['fl'][var]
    mains = []
    for i in range(r.randint(*P['nst'])):
        az = 6.283 * i / P['nst'][1] + r.uniform(-0.5, 0.5); el = r.uniform(*P['el'])
        d = (V(math.cos(az), math.sin(az), 0) * math.cos(el) + UP * math.sin(el)).normalized()
        p0 = V(r.gauss(0, 0.12), r.gauss(0, 0.12), 0.0)
        M = c + (surf(d) - c) * r.uniform(0.5, 0.72); M.z = max(M.z, 0.25 * H)
        mid = p0.lerp(M, 0.5) + V(r.gauss(0, 0.1), r.gauss(0, 0.1), 0) + UP * (P['arch'] * H * 0.3)
        if P['arch'] > 0.3:   # canes arch over and come down outside
            out = V(d.x, d.y, 0).normalized() if V(d.x, d.y, 0).length > 1e-3 else V(1, 0, 0)
            M = V(out.x * a.x * 1.05, out.y * a.y * 1.05, H * r.uniform(0.25, 0.45)); mid = p0.lerp(M, 0.45) + UP * H * 0.75
        pts = [p0, mid, M]
        B.stem(pts, P['r0'] * r.uniform(0.8, 1.15), P['r0'] * 0.3, 3)
        mains.append((pts, (M - p0).normalized()))
    nt = int(P['nt'] * dn)
    for i in range(nt):
        for _ in range(20):
            d = V(r.gauss(0, 1), r.gauss(0, 1), r.gauss(0.15, 0.8)).normalized()
            q = c + (surf(d) - c) * r.uniform(0.8, 1.0)
            if q.z > 0.12 * H and all(d.dot(h) < 0.93 for h in holes):
                break
        best = max(mains, key=lambda m: m[1].dot((q - m[0][0]).normalized()) + 0.3 * r.random())
        s0, _ = at(best[0], r.uniform(0.45, 1.0))
        tw = q - s0
        if tw.length > 0.05 and r.random() < 0.35:
            B.stem([s0, q], 0.008, 0.003, 3)
        outv = B.crown(q)
        ax = (tw.normalized() * 0.5 + outv * 0.5).normalized()
        nh = (UP * 0.6 + outv * 0.4).normalized()
        LL = P['L'] * 1.35
        lspray(B, q, ax, nh, LL * P['k'] * 0.42, P['k'], LL, P['Wr'], P['shape'], 0.12, 0.1, 1, 0.2)
        if fl and r.random() < fl[1]:
            kind, _, cols, sz = fl; col = srgb(r.choice(cols)); tip = q + ax * (LL * P['k'] * 0.42)
            if kind in ('umbel', 'rose'):
                B_flower(B, B.crown, tip + outv * 0.02, (outv + UP * 0.5).normalized(), sz * r.uniform(0.85, 1.15), col, r)
            else:
                for _ in range(r.randint(3, 6)):
                    B.bell(B.crown, tip + V(r.gauss(0, 0.03), r.gauss(0, 0.03), r.gauss(0, 0.02)), child_dir(outv, r.uniform(0, 0.9), r.uniform(0, 6.283)), sz, col)
    nf = int(P['fill'] * 2.4)
    for i in range(nf):
        for _ in range(20):
            d = V(r.gauss(0, 1), r.gauss(0, 1), r.gauss(0.2, 0.7)).normalized()
            if all(d.dot(h) < 0.9 for h in holes):
                break
        q = c + (surf(d) - c) * r.uniform(0.55, 0.82); q.z = max(q.z, 0.22 * H)
        n = (d + V(r.gauss(0, 0.35), r.gauss(0, 0.35), r.gauss(0, 0.35))).normalized()
        R = min(0.55, max(0.22, min(a.x, a.y, a.z) * 0.36)) * r.uniform(0.75, 1.1)
        B_fill(B, B.crown, q, n, R * 0.8, tuple(x * 0.95 for x in B.col(q.z, 0.1)), r, 7)
    return B


def mugo(var, dn=1.0):
    seed = 2400 + var; r = random.Random(seed)
    H = r.uniform(1.2, 1.8); W = r.uniform(2.4, 3.3); D = W * r.uniform(0.75, 0.95)
    B = Bush('mugo', var, seed, H, ellcrown(V(0, 0, H * 0.2), V(W / 2, D / 2, H * 0.85), 0.35),
             ['#4c6b3e', '#557544', '#48663b', '#5d7c4a'], tipc='#6d8c54', bark='#5a4a3e', lod1_stems=6)
    r = B.rnd

    def brush(pts, step):
        Lp = plen(pts); t0 = max(0.0, 1 - 0.5 / max(Lp, 1e-3)); n = max(2, int(0.5 / step))
        for i in range(n):
            p, t = at(pts, t0 + (1 - t0) * (i + 0.5) / n); ph = r.uniform(0, 1.6)
            for k in range(4):
                d = child_dir(t, r.uniform(0.45, 0.8), ph + 1.571 * k); d = (d + UP * 0.25).normalized()
                L = r.uniform(0.15, 0.19)
                B.leaf(B.crown, p, d, UP, L, 0.05, 'needle', B.col(p.z + 0.15, 0.2 * i / n), 0.0, 0.04, 1, 0.6)

    step = 0.05 / dn ** 0.7
    for i in range(r.randint(9, 12)):
        az = 6.283 * i / 11 + r.uniform(-0.4, 0.4); el = r.uniform(0.15, 0.45)
        d0 = (V(math.cos(az) * W, math.sin(az) * D, 0).normalized() * math.cos(el) + UP * math.sin(el)).normalized()
        L = r.uniform(0.7, 1.0) * W / 2
        pts = path(r, V(r.gauss(0, 0.1), r.gauss(0, 0.1), 0.02), d0, L, 3, jit=0.08, up=0.22)
        B.stem(pts, 0.02, 0.006, 3)
        brush(pts, step)
        for j in range(r.randint(2, 3)):
            p, tt = at(pts, r.uniform(0.35, 0.8))
            cd = child_dir(tt, r.uniform(0.5, 0.9), r.uniform(0, 6.283)); cd.z = abs(cd.z) * 0.8 + 0.3; cd.normalize()
            cp = [p, p + cd * r.uniform(0.3, 0.55)]
            B.stem(cp, 0.012, 0.005, 3)
            brush(cp, step)
    for i in range(14):   # spiky needle-mass clumps inside the dome: Latschen are dense
        d = V(r.gauss(0, 1), r.gauss(0, 1), abs(r.gauss(0.4, 0.5))).normalized()
        q = V(d.x * W / 2, d.y * D / 2, H * 0.2 + d.z * H * 0.85) * r.uniform(0.5, 0.78); q.z = max(q.z, 0.25 * H)
        B_fill(B, B.crown, q, (d + UP * 0.4).normalized(), r.uniform(0.2, 0.28), tuple(x * 0.95 for x in B.col(q.z)), r, 12, 'needle')
    return B


for _sp in VOL:
    globals()['_vol_' + _sp] = (lambda s: (lambda var, dn=1.0: volume(s, var, dn)))(_sp)
NEW_SPECIES = [(s, globals()['_vol_' + s], VOL[s]['title'], VOL[s]['desc']) for s in ('elder', 'wildrose', 'hawthorn', 'blackthorn', 'bramble', 'privet', 'rowan')]
NEW_SPECIES.insert(4, ('mugo', mugo, 'Dwarf mountain pine', 'Pinus mugo (Latschen): dense decumbent mats, needle brushes'))


SPECIES += NEW_SPECIES


# ------------------------------------------------------------------ build LOD0 within budget
def build_lod0(B):
    mb = MB()
    for pts, r0, r1, sides, tip in B.stems:
        tube(mb, pts, r0, r1, sides, tuple(c * B.rnd.uniform(0.9, 1.1) for c in B.bark), B.rnd, tip)
    room = LOD0_MAX - mb.ntri
    fills = [q for q in B.req if q[0] == 'fill']; room -= sum(req_cost(q) for q in fills)
    blooms = [q for q in B.req if q[0] in ('bell', 'flower')]; rest = [q for q in B.req if q[0] in ('leaf', 'spray')]
    cb = sum(req_cost(q) for q in blooms)
    if cb > room * 0.18:   # blooms at most ~18 % of the leaf budget
        blooms = B.rnd.sample(blooms, int(len(blooms) * room * 0.18 / cb)); cb = sum(req_cost(q) for q in blooms)
    cr = sum(req_cost(q) for q in rest); keep = (room - cb) / cr if cr else 1
    grow = 1.0
    if keep < 1:
        rr = random.Random(B.seed * 7 + 1)
        sel = []; budget = room - cb
        order = list(range(len(rest))); rr.shuffle(order)
        for i in sorted(order[:int(len(rest) * keep)]):
            sel.append(rest[i])
        while sum(req_cost(q) for q in sel) > budget:
            sel.pop(rr.randrange(len(sel)))
        rest = sel; grow = min(1.25, (1 / keep) ** 0.35)
    for kind, a, kw in fills:
        fillcard(mb, *a)
    for kind, a, kw in rest + blooms:
        if kind == 'leaf':
            a = list(a); a[4] *= grow; a[5] *= grow   # thinned leaves grow a little, so coverage holds
            leaf(mb, *a, **kw)
        elif kind == 'spray':
            a = list(a); a[3] *= grow ** 0.5; a[4] *= grow ** 0.5
            spray(mb, *a, **kw)
        elif kind == 'flower':
            flowerstar(mb, *a)
        else:
            bell(mb, *a)
    return mb, keep


# ------------------------------------------------------------------ AO (subtle, per corner)
def _dirs(n):
    out = []; ga = math.pi * (3 - math.sqrt(5))
    for i in range(n):
        r = math.sqrt((i + 0.5) / n); th = i * ga
        out.append(V(r * math.cos(th), r * math.sin(th), math.sqrt(max(0.0, 1 - r * r))))
    return out


DIRS = _dirs(16)


def bake_ao(mb, dist=0.8, strength=0.45, floor=0.66):
    nv = len(mb.v)
    verts = [tuple(v) for v in mb.v] + [(-30, -30, -0.002), (30, -30, -0.002), (30, 30, -0.002), (-30, 30, -0.002)]
    polys = [(3 * i, 3 * i + 1, 3 * i + 2) for i in range(mb.ntri)] + [(nv, nv + 1, nv + 2, nv + 3)]
    bvh = BVHTree.FromPolygons(verts, polys, all_triangles=False, epsilon=0.0)
    ao = []
    for i in range(nv):
        n = mb.n[i]; ti = i // 3
        cen = (mb.v[3 * ti] + mb.v[3 * ti + 1] + mb.v[3 * ti + 2]) / 3
        o = mb.v[i] + (cen - mb.v[i]) * 0.05 + n * 0.012
        u, w = basis(n); occ = 0.0
        for d in DIRS:
            r = u * d.x + w * d.y + n * d.z
            hit = bvh.ray_cast(o, r, dist)
            if hit[0] is not None and hit[2] == ti:
                hit = bvh.ray_cast(hit[0] + r * 0.003, r, dist)
            if hit[0] is not None:
                occ += 1.0 - (hit[3] / dist) ** 0.5 * 0.6
        ao.append(max(floor, 1.0 - strength * occ / len(DIRS)))
    mb.c = [tuple(x * a for x in c) for c, a in zip(mb.c, ao)]
    return sum(ao) / max(1, len(ao))


# ------------------------------------------------------------------ LOD1: star-convex cluster cards + main stems
def kmeans(X, w, K, rr, it=14):
    K = min(K, len(X)); C = X[rr.sample(range(len(X)), K)].copy()
    for _ in range(it):
        a = ((X[:, None, :] - C[None, :, :]) ** 2).sum(-1).argmin(1)
        for k in range(K):
            m = a == k
            if m.any():
                C[k] = (X[m] * w[m, None]).sum(0) / w[m].sum()
    return a


def build_lod1(B, mb0):
    """LOD1 = the main stems as cones + a random subset of LOD0's own leaves / needles, each grown about its centre so the
    total leaf area stays the same (same shapes, colours and AO as LOD0: no cards, no shards). Blooms: a few kept at 1.2x."""
    mb = MB(); rr = random.Random(B.seed + 5)
    st = sorted(B.stems, key=lambda s: -s[1])[:B.lod1_stems]
    for pts, r0, r1, sides, tip in st:
        q = [pts[0], pts[len(pts) // 2], pts[-1]]
        tube(mb, q, r0 * 1.2, r1, 3, tuple(c * 0.9 for c in B.bark), rr, True)
    groups = {}
    for ti, g in enumerate(mb0.g):
        if g >= 0:
            groups.setdefault(g, []).append(ti)
    area = lambda ti: (mb0.v[3 * ti + 1] - mb0.v[3 * ti]).cross(mb0.v[3 * ti + 2] - mb0.v[3 * ti]).length / 2
    leaves = [g for g, ts in groups.items() if mb0.m[ts[0]] != 2]; blooms = [g for g, ts in groups.items() if mb0.m[ts[0]] == 2]
    room = LOD1_MAX - mb.ntri
    nb = min(len(blooms), max(0, int(room * 0.08) // 3)); bsel = rr.sample(blooms, nb)
    room -= sum(len(groups[g]) for g in bsel)
    order = leaves[:]; rr.shuffle(order); sel = []; used = 0
    for g in order:
        if used + len(groups[g]) <= room:
            sel.append(g); used += len(groups[g])
    A_all = sum(area(ti) for g in leaves for ti in groups[g]); A_sel = sum(area(ti) for g in sel for ti in groups[g]) or 1
    f = min(2.2, math.sqrt(A_all / A_sel) * 0.92)
    for g, k in [(g, f) for g in sel] + [(g, 1.2) for g in bsel]:
        ts = groups[g]; cen = sum((mb0.v[3 * ti + j] for ti in ts for j in range(3)), Vector()) / (3 * len(ts))
        mb.cur = mb.next; mb.next += 1
        for ti in ts:
            ps = [cen + (mb0.v[3 * ti + j] - cen) * k for j in range(3)]
            mb.tri(ps, [mb0.c[3 * ti + j] for j in range(3)], [mb0.n[3 * ti + j] for j in range(3)], mb0.m[ti])
    return mb


# ------------------------------------------------------------------ Blender objects, materials, export
def make_mat(name, rough=0.6, transl=0.15, emit=False):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree; N = nt.nodes
    for nd in list(N):
        N.remove(nd)
    out = N.new('ShaderNodeOutputMaterial'); at_ = N.new('ShaderNodeAttribute'); at_.attribute_name = 'Col'
    if emit:
        e = N.new('ShaderNodeEmission'); nt.links.new(at_.outputs['Color'], e.inputs['Color'])
        nt.links.new(e.outputs[0], out.inputs['Surface']); return m
    b = N.new('ShaderNodeBsdfPrincipled'); nt.links.new(at_.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough
    if transl > 0:
        tr = N.new('ShaderNodeBsdfTranslucent'); nt.links.new(at_.outputs['Color'], tr.inputs['Color'])
        mx = N.new('ShaderNodeMixShader'); mx.inputs[0].default_value = transl
        nt.links.new(b.outputs[0], mx.inputs[1]); nt.links.new(tr.outputs[0], mx.inputs[2])
        nt.links.new(mx.outputs[0], out.inputs['Surface'])
    else:
        nt.links.new(b.outputs[0], out.inputs['Surface'])
    return m


MATS = [make_mat('bush.bark', 0.85, 0.0), make_mat('bush.leaf', 0.6, 0.18), make_mat('bush.bloom', 0.55, 0.25),
        make_mat('bush.leafgloss', 0.45, 0.12), None]


def to_obj(name, mb):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in mb.v], [], [(3 * i, 3 * i + 1, 3 * i + 2) for i in range(mb.ntri)])
    for m in MATS[:4]:
        me.materials.append(m)
    me.polygons.foreach_set('material_index', mb.m)
    me.polygons.foreach_set('use_smooth', [True] * mb.ntri)
    me.normals_split_custom_set([tuple(n) for n in mb.n])
    ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    ca.data.foreach_set('color', [x for c in mb.c for x in (c[0], c[1], c[2], 1.0)])
    me.color_attributes.active_color = ca
    me.color_attributes.render_color_index = me.color_attributes.active_color_index
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    return ob


def bbox(mb):
    xs = [v.x for v in mb.v]; ys = [v.y for v in mb.v]; zs = [v.z for v in mb.v]
    return V(min(xs), min(ys), min(zs)), V(max(xs), max(ys), max(zs))


def card_obj(name, mn, mx, row, col_pair, NR=None, NC=6):
    NR = NR or len(SPECIES)
    """two crossed vertical quads; card A in the XZ plane (atlas view from -Y), card B in the YZ plane (view from +X)"""
    S, cx, cy, cz = cell_frame(mn, mx)
    vs, fs, uvs = [], [], []
    for ci, plane in enumerate(('xz', 'yz')):
        cu = (col_pair[ci] + 0.0) / NC; cv = row / NR
        for (a, z) in ((-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5)):
            p = (cx + a * S, 0.0, cz + z * S) if plane == 'xz' else (0.0, cy + a * S, cz + z * S)
            vs.append(p); uvs.append((cu + (a + 0.5) / NC, cv + (z + 0.5) / NR))
        o = ci * 4; fs += [(o, o + 1, o + 2), (o, o + 2, o + 3)]
    me = bpy.data.meshes.new(name); me.from_pydata(vs, [], fs)
    uv = me.uv_layers.new(name='UVMap')
    for p in me.polygons:
        for li in p.loop_indices:
            uv.data[li].uv = uvs[me.loops[li].vertex_index]
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    return ob


def cell_frame(mn, mx):
    S = max(mx.x - mn.x, mx.y - mn.y, mx.z - mn.z) * 1.04
    return S, (mn.x + mx.x) / 2, (mn.y + mx.y) / 2, max((mn.z + mx.z) / 2, S / 2 - 0.02)


def export_glb(path, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.hide_set(False); o.hide_render = False; o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
                              export_draco_mesh_compression_enable=False, export_materials='EXPORT',
                              export_image_format='NONE', export_vertex_color='ACTIVE', export_all_vertex_colors=False,
                              export_texcoords=True, export_normals=True, export_tangents=False, export_attributes=False)


def write_app_bin(base):
    """compact app format: per (species, variant, lod 0/1) a non-indexed triangle soup in three.js frame (x, z, -y):
    int16 positions in mm, int8 normals x 127, uint8 colour = sqrt(linear albedo x AO) x 255"""
    buf = bytearray(); idx = {'format': 'bushkit1', 'species': [s[0] for s in SPECIES], 'meshes': []}
    def pad():
        while len(buf) % 4:
            buf.append(0)
    for (sp, var), (mb0, mb1) in MESH.items():
        mn, mx = bbox(mb0); rfoot = max(math.hypot(v.x, v.y) for v in mb0.v if v.z < 0.5 * mx.z + 0.01)
        for lod, mb in ((0, mb0), (1, mb1)):
            n = len(mb.v); e = {'sp': sp, 'v': var, 'lod': lod, 'n': n, 'h': round(mx.z, 3), 'r': round(rfoot, 3),
                                 'rmax': round(max(math.hypot(v.x, v.y) for v in mb0.v), 3)}
            e['pos'] = len(buf); buf += np.array([(v.x, v.z, -v.y) for v in mb.v], np.float64).__mul__(1000).round().clip(-32767, 32767).astype('<i2').tobytes(); pad()
            e['nor'] = len(buf); buf += np.array([(q.x, q.z, -q.y) for q in mb.n], np.float64).__mul__(127).round().clip(-127, 127).astype('i1').tobytes(); pad()
            e['col'] = len(buf); buf += (np.sqrt(np.clip(np.array(mb.c, np.float64), 0, 1)) * 255).round().astype('u1').tobytes(); pad()
            idx['meshes'].append(e)
    open(base + '.bin', 'wb').write(bytes(buf)); json.dump(idx, open(base + '.json', 'w'))
    print('app bin', len(buf), 'bytes', flush=True)


# ------------------------------------------------------------------ main build
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
sel = [s for s in SPECIES if not ONLY or s[0] in ONLY]
KIT = {'style': 'STYLE v1 + BUSH_NOTES', 'lodDist': [0, 60, 160], 'budget': {'lod0': LOD0_MAX, 'lod1': LOD1_MAX, 'lod2': 4},
       'colour': 'COLOR_0 = linear albedo x AO (floor 0.66); normals bent to the crown', 'atlas': 'bush_atlas.png 6 cols x species rows x 256',
       'species': {}}
OBJ = {}
MESH = {}
for row, (sp, fn, title, desc) in enumerate(SPECIES):
    KIT['species'][sp] = {'title': title, 'desc': desc, 'row': row, 'variants': []}
    for var in range(3):
        B = generate(fn, var)
        mb0, keep = build_lod0(B)
        ao0 = bake_ao(mb0)
        mb1 = build_lod1(B, mb0)
        mn, mx = bbox(mb0)
        o0 = to_obj(f'{sp}_{"abc"[var]}_lod0', mb0); o1 = to_obj(f'{sp}_{"abc"[var]}_lod1', mb1)
        o2 = card_obj(f'{sp}_{"abc"[var]}_lod2', mn, mx, row, (2 * var, 2 * var + 1))
        OBJ[(sp, var)] = (o0, o1, o2, mn, mx); MESH[(sp, var)] = (mb0, mb1)
        KIT['species'][sp]['variants'].append({'name': f'{sp}_{"abc"[var]}', 'seed': B.seed, 'tris': [mb0.ntri, mb1.ntri, 4],
                                               'leafKeep': round(min(1, keep), 3), 'density': round(B.dn, 3), 'aoMean': round(ao0, 3),
                                               'bbox': [[round(x, 3) for x in mn], [round(x, 3) for x in mx]]})
        print(f'{sp}_{"abc"[var]}: lod0 {mb0.ntri} lod1 {mb1.ntri} keep {keep:.2f} ao {ao0:.2f} size '
              f'{mx.x - mn.x:.2f}x{mx.y - mn.y:.2f}x{mx.z:.2f}  t={time.time() - T0:.1f}s', flush=True)
        assert mb0.ntri <= LOD0_MAX and mb1.ntri <= LOD1_MAX

# ------------------------------------------------------------------ render setup (the app's light balance, as render_icons_sheet.py)
sc = bpy.context.scene
sc.render.engine = 'BLENDER_EEVEE'
try:
    sc.eevee.taa_render_samples = 48
except Exception:
    pass
w = bpy.data.worlds.new('w'); sc.world = w
try:
    w.use_nodes = True
except Exception:
    pass
bg = w.node_tree.nodes.get('Background'); bg.inputs[0].default_value = (0.36, 0.42, 0.56, 1); bg.inputs[1].default_value = 1.6
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sc.collection.objects.link(sun)
sun.data.energy = 4.2; sun.data.color = (1.0, 0.95, 0.86); sun.data.angle = math.radians(1.5)
cam = bpy.data.cameras.new('cam'); co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co); sc.camera = co
cam.clip_end = 500


def flat(name, col, rough=0.9):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    b = m.node_tree.nodes.get('Principled BSDF'); b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough
    return m


def quad(name, vs, mat):
    me = bpy.data.meshes.new(name); me.from_pydata(vs, [], [tuple(range(len(vs)))]); me.materials.append(mat)
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob); return ob


def cyl(name, p, r, h, mat):
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=r, depth=h, location=(p[0], p[1], p[2] + h / 2))
    o = bpy.context.active_object; o.name = name; o.data.materials.append(mat); return o


GROUND = quad('ground', [(-300, -300, 0), (300, -300, 0), (300, 300, 0), (-300, 300, 0)], flat('grass', (0.11, 0.18, 0.055)))
POLE = [cyl('pole_w', (0, 0, 0), 0.012, 0.5, flat('pw', (0.8, 0.8, 0.78))), cyl('pole_r', (0, 0, 0.5), 0.012, 0.5, flat('pr', (0.55, 0.04, 0.03)))]


def sun_from(v):
    sun.rotation_euler = (-Vector(v)).to_track_quat('-Z', 'Y').to_euler()


def look(pos, target, lens=50, ortho=None):
    co.location = pos; co.rotation_euler = (Vector(target) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
    if ortho:
        cam.type = 'ORTHO'; cam.ortho_scale = ortho
    else:
        cam.type = 'PERSP'; cam.lens = lens


def shoot(path, rx, ry):
    sc.render.resolution_x = rx; sc.render.resolution_y = ry; sc.render.resolution_percentage = 100
    sc.render.filepath = path; sc.render.image_settings.file_format = 'PNG'
    bpy.ops.render.render(write_still=True)


def show(objs):
    vis = set(o.name for o in objs)
    for o in sc.objects:
        if o.type == 'MESH':
            o.hide_render = o.name not in vis


def place(o, off):
    o.location = off


def frame3q(mn, mx, az_deg, el_deg=16, lens=50, aspect=380 / 300, pad=1.12, off=V(0, 0, 0)):
    c = (mn + mx) / 2 + off; c.z = (mn.z + mx.z) * 0.45
    ext = mx - mn; R = 0.5 * math.sqrt(ext.x ** 2 + ext.y ** 2 + (ext.z * 1.3) ** 2)
    vf = 2 * math.atan(18 / aspect / lens); d = R * pad / math.sin(vf / 2)
    az, el = math.radians(az_deg), math.radians(el_deg)
    pos = c + V(math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)) * d
    look(pos, c, lens)


CW, CH = 380, 300
if MODE in ('build', 'sheet'):
    for k in ('lod0', 'lod1', 'lod2'):
        export_glb(os.path.join(OUT, f'bush_{k}.glb'), [OBJ[key][('lod0', 'lod1', 'lod2').index(k)] for key in OBJ])
    print('exported', time.time() - T0, flush=True)

if MODE in ('build', 'sheet'):
    # ---- atlas: unlit albedo x AO, ortho, transparent (front view -> card A, side view -> card B)
    sc.render.film_transparent = True
    sc.view_settings.view_transform = 'Standard'; sc.view_settings.exposure = 0.0
    sc.view_layers[0].material_override = make_mat('bush.unlit', emit=True)
    N = 256; NR, NC = len(SPECIES), 6; A = np.zeros((NR * N, NC * N, 4), np.float32)
    for (sp, var), (o0, o1, o2, mn, mx) in OBJ.items():
        row = KIT['species'][sp]['row']; show([o0])
        S, cx, cy, cz = cell_frame(mn, mx)
        for vi, (pos, tgt) in enumerate((((cx, -50, cz), (cx, 0, cz)), ((50, cy, cz), (0, cy, cz)))):
            look(pos, tgt, ortho=S); f = os.path.join(OUT, 'cells', f'atlas_{sp}_{var}_{vi}.png'); shoot(f, N, N)
            im = bpy.data.images.load(f); px = np.empty(N * N * 4, np.float32); im.pixels.foreach_get(px)
            c = 2 * var + vi; A[row * N:(row + 1) * N, c * N:(c + 1) * N] = px.reshape(N, N, 4); bpy.data.images.remove(im)
    img = bpy.data.images.new('bush_atlas', NC * N, NR * N, alpha=True); img.pixels.foreach_set(A.ravel())
    img.filepath_raw = os.path.join(OUT, 'bush_atlas.png'); img.file_format = 'PNG'; img.save()
    sc.view_layers[0].material_override = None; sc.render.film_transparent = False
    print('atlas', time.time() - T0, flush=True)
    with open(os.path.join(OUT, 'bush.json'), 'w') as fh:
        json.dump(KIT, fh, indent=1)
    write_app_bin(os.path.join(OUT, 'bush_kit'))

# ---- sheet cells
try:
    sc.view_settings.view_transform = 'Khronos PBR Neutral'
except Exception:
    sc.view_settings.view_transform = 'Standard'
sc.view_settings.exposure = math.log2(1.15)
if MODE in ('preview', 'sheet'):
    card_mat = None
    if MODE == 'sheet':
        card_mat = bpy.data.materials.new('bush.card')
        try:
            card_mat.use_nodes = True
        except Exception:
            pass
        nt = card_mat.node_tree; b = nt.nodes.get('Principled BSDF'); tx = nt.nodes.new('ShaderNodeTexImage')
        tx.image = bpy.data.images.load(os.path.join(OUT, 'bush_atlas.png')); tx.interpolation = 'Linear'
        nt.links.new(tx.outputs['Color'], b.inputs['Base Color']); nt.links.new(tx.outputs['Alpha'], b.inputs['Alpha'])
        b.inputs['Roughness'].default_value = 0.8
        try:
            card_mat.surface_render_method = 'DITHERED'
        except Exception:
            card_mat.blend_method = 'CLIP'
        for key, (o0, o1, o2, mn, mx) in OBJ.items():
            o2.data.materials.append(card_mat)
    for (sp, var), (o0, o1, o2, mn, mx) in OBJ.items():
        if ONLY and sp not in ONLY:
            continue
        for p in POLE:
            p.location.x = mx.x + 0.3; p.location.y = (mn.y + mx.y) / 2
        sun_from((0.55, -0.55, 0.62))
        show([o0, GROUND] + POLE)
        frame3q(mn, mx + V(0.35, 0, 0), -32, el_deg=14, pad=0.82)
        shoot(os.path.join(OUT, 'cells', f'{sp}_{var}_q.png'), CW, CH)
        if var == 0 and MODE == 'sheet':
            frame3q(mn, mx + V(0.35, 0, 0), 150, el_deg=14, pad=0.85)   # turntable: the back, sun behind-ish (rim light)
            shoot(os.path.join(OUT, 'cells', f'{sp}_{var}_back.png'), CW, CH)
            gap = (mx.x - mn.x) * 1.15
            place(o1, V(gap, 0, 0)); place(o2, V(2 * gap, 0, 0))
            show([o0, o1, o2, GROUND])
            frame3q(mn, mx + V(2 * gap, 0, 0), -8, el_deg=12, pad=0.62)
            shoot(os.path.join(OUT, 'cells', f'{sp}_{var}_lods.png'), CW, CH)
            place(o1, V(0, 0, 0)); place(o2, V(0, 0, 0))
        print('cells', sp, var, time.time() - T0, flush=True)
print('DONE', time.time() - T0, flush=True)
