"""Bridge kit helpers for headless Blender: geometry accumulator, extrusions, hulls, tubes, box UVs (metres), baked AO
(per face corner, BVH ray casting), procedural tileable textures (numpy) and glTF export (no Draco).

Part frame (Blender): x = a (along), y = s (lateral, + = left), z = h (up). glTF export (Y-up) gives (a, h, -s).
"""
import math
import bpy
import bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

MATS = ['conc', 'concedge', 'steel', 'galv']
MAT_COL = {   # linear base colour, metallic, roughness (glTF factors; textures ship separately)
    'conc': ((0.31, 0.30, 0.27, 1), 0.0, 0.92),
    'concedge': ((0.28, 0.27, 0.25, 1), 0.0, 0.92),
    'steel': ((0.045, 0.05, 0.055, 1), 0.3, 0.7),
    'galv': ((0.40, 0.41, 0.40, 1), 0.6, 0.45),
}
M = {n: i for i, n in enumerate(MATS)}

# ---- STYLE.md constants (shared by every kit; change them only together with SCRATCH/swiss/kit/STYLE.md)
AO_DIST = 1.2        # m, AO ray length
AO_STRENGTH = 0.85   # occlusion weight
AO_FLOOR = 0.40      # darkest AO value (the app's own soffit / ground-contact AO is 0.42 / 0.5)
LOD_DIST = [80, 250, 1200]   # m: LOD0 below 80, LOD1 to 250, LOD2 to 1200 (facade kits cull at 700)
BEVEL_SMALL = 0.015  # m, parts under ~0.3 m section
BEVEL_STRUCT = 0.03  # m, structural members (walls, slabs, piers)


def set_materials(table):
    """table: ordered {name: (linear rgba, metallic, roughness)}; replaces the bridge material set for this process"""
    global MATS, MAT_COL, M
    MATS = list(table)
    MAT_COL = dict(table)
    M = {n: i for i, n in enumerate(MATS)}


class Acc:
    """vertices + faces (index tuple, material, smooth)"""
    def __init__(self):
        self.v = []
        self.f = []

    def vert(self, p):
        self.v.append(tuple(float(c) for c in p))
        return len(self.v) - 1

    def face(self, idx, mat, smooth=False):
        self.f.append((tuple(idx), M[mat] if isinstance(mat, str) else mat, smooth))

    def poly(self, pts, mat, smooth=False):
        self.face([self.vert(p) for p in pts], mat, smooth)

    def extend(self, other):
        o = len(self.v)
        self.v += other.v
        self.f += [(tuple(i + o for i in idx), m, s) for idx, m, s in other.f]

    def tris(self):
        return sum(len(idx) - 2 for idx, _, _ in self.f)


def _dedupe(prof, eps=1e-6):
    out = []
    for p in prof:
        if not out or abs(p[0] - out[-1][0]) > eps or abs(p[1] - out[-1][1]) > eps:
            out.append(p)
    if len(out) > 1 and abs(out[0][0] - out[-1][0]) < eps and abs(out[0][1] - out[-1][1]) < eps:
        out.pop()
    return out


def _area(prof):
    return 0.5 * sum(prof[i][0] * prof[(i + 1) % len(prof)][1] - prof[(i + 1) % len(prof)][0] * prof[i][1] for i in range(len(prof)))


def extrude(acc, prof, mats, rings, mapf, caps=(False, False), smooth=False, closed=True):
    """sweep the 2D profile prof [(u, v)] along t = rings; mapf(u, v, t) -> (a, s, h). mats: one material for all or a
    list per segment (segment i = prof[i] -> prof[i+1]). caps: (at rings[0] facing -t, at rings[-1] facing +t).
    Faces point outward for any profile winding and mapping handedness."""
    prof = _dedupe(prof) if closed else list(prof)
    n = len(prof)
    if isinstance(mats, str):
        mats = [mats] * n
    e = [np.array(mapf(1, 0, 0)) - np.array(mapf(0, 0, 0)), np.array(mapf(0, 1, 0)) - np.array(mapf(0, 0, 0)),
         np.array(mapf(0, 0, 1)) - np.array(mapf(0, 0, 0))]
    flip = (np.linalg.det(np.array(e).T) < 0) != (_area(prof) < 0 if closed else False)
    ids = [[acc.vert(mapf(u, v, t)) for (u, v) in prof] for t in rings]
    segs = n if closed else n - 1
    for k in range(len(rings) - 1):
        for i in range(segs):
            j = (i + 1) % n
            q = [ids[k][i], ids[k][j], ids[k + 1][j], ids[k + 1][i]]
            acc.face(q[::-1] if flip else q, mats[i], smooth)
    if closed and caps[0]:
        q = list(reversed(ids[0]))
        acc.face(q[::-1] if flip else q, mats[0])
    if closed and caps[1]:
        q = list(ids[-1])
        acc.face(q[::-1] if flip else q, mats[0])


def hull(acc, pts, mat):
    """convex hull of points (outward faces, coplanar triangles merged)"""
    bm = bmesh.new()
    for p in pts:
        bm.verts.new(p)
    r = bmesh.ops.convex_hull(bm, input=bm.verts[:], use_existing_faces=False)
    bmesh.ops.delete(bm, geom=r['geom_interior'] + r['geom_unused'], context='VERTS')
    bmesh.ops.dissolve_limit(bm, angle_limit=0.001, verts=bm.verts[:], edges=bm.edges[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.verts.index_update()
    o = len(acc.v)
    for v in bm.verts:
        acc.v.append(tuple(v.co))
    for f in bm.faces:
        acc.face([o + v.index for v in f.verts], mat)
    bm.free()


def box(acc, mn, mx, mat, c=0.0):
    """axis-aligned box [mn, mx] (a, s, h), chamfer c on every edge"""
    pts = []
    for sx in (0, 1):
        for sy in (0, 1):
            for sz in (0, 1):
                X = (mn[0], mx[0])[sx]; Y = (mn[1], mx[1])[sy]; Z = (mn[2], mx[2])[sz]
                dx = c if sx == 0 else -c; dy = c if sy == 0 else -c; dz = c if sz == 0 else -c
                if c > 0:
                    pts += [(X, Y + dy, Z + dz), (X + dx, Y, Z + dz), (X + dx, Y + dy, Z)]
                else:
                    pts.append((X, Y, Z))
    hull(acc, pts, mat)


def obox(acc, p0, p1, w, t, mat, up=(0, 0, 1)):
    """oriented bar p0 -> p1, w across (perpendicular to the bar, in the plane with up), t along the other axis"""
    p0 = Vector(p0); p1 = Vector(p1); d = (p1 - p0).normalized()
    u = Vector(up); x = d.cross(u)
    if x.length < 1e-6:
        x = d.cross(Vector((1, 0, 0)))
    x.normalize(); y = x.cross(d).normalized()
    pts = [p + x * sx * t / 2 + y * sy * w / 2 for p in (p0, p1) for sx in (-1, 1) for sy in (-1, 1)]
    hull(acc, [tuple(p) for p in pts], mat)


def tube(acc, path, r, sides, mat, caps=False, phase=None):
    """round tube along path [(a, s, h)] (rings at every path point), smooth sides"""
    P = [Vector(p) for p in path]
    phase = (math.pi / sides) if phase is None else phase
    rings = []
    for i, p in enumerate(P):
        d = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        ref = Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))
        x = d.cross(ref).normalized(); y = d.cross(x).normalized()
        rings.append([acc.vert(p + (x * math.cos(phase + 2 * math.pi * k / sides) + y * math.sin(phase + 2 * math.pi * k / sides)) * r)
                      for k in range(sides)])
    for i in range(len(P) - 1):
        for k in range(sides):
            k2 = (k + 1) % sides
            acc.face([rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]], mat, True)
    # orientation check on the first quad: normal must point away from the axis
    idx = acc.f[-1][0]
    a, b, c = (Vector(acc.v[j]) for j in idx[:3])
    n = (b - a).cross(c - a); mid = sum((Vector(acc.v[j]) for j in idx), Vector()) / 4
    axis_p = P[-2] + (P[-1] - P[-2]) * 0.5
    if n.dot(mid - axis_p) < 0:
        cnt = (len(P) - 1) * sides
        acc.f[-cnt:] = [(tuple(reversed(i)), m, s) for i, m, s in acc.f[-cnt:]]
    if caps:
        acc.face(list(reversed(rings[0])) if True else rings[0], mat)
        acc.face(rings[-1], mat)
        for j in (-2, -1):   # orient caps outward
            idx = acc.f[j][0]
            a, b, c = (Vector(acc.v[q]) for q in idx[:3])
            n = (b - a).cross(c - a); end = P[0] if j == -2 else P[-1]; inner = P[1] if j == -2 else P[-2]
            if n.dot(end - inner) < 0:
                acc.f[j] = (tuple(reversed(idx)), acc.f[j][1], acc.f[j][2])


# ------------------------------------------------------------------ Blender objects, UV, AO
def materials():
    out = []
    for n in MATS:
        m = bpy.data.materials.get(n) or bpy.data.materials.new(n)
        col, met, rough = MAT_COL[n]
        try:
            m.use_nodes = True
        except Exception:
            pass
        bsdf = m.node_tree.nodes.get('Principled BSDF')
        bsdf.inputs['Base Color'].default_value = col
        bsdf.inputs['Metallic'].default_value = met
        bsdf.inputs['Roughness'].default_value = rough
        out.append(m)
    return out


def to_object(name, acc, mats):
    me = bpy.data.meshes.new(name)
    me.from_pydata(acc.v, [], [f[0] for f in acc.f])
    me.validate(clean_customdata=False)
    for m in mats:
        me.materials.append(m)
    mi = [f[1] for f in acc.f]; sm = [f[2] for f in acc.f]
    if len(me.polygons) == len(acc.f):
        me.polygons.foreach_set('material_index', mi)
        me.polygons.foreach_set('use_smooth', sm)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def box_uv(ob):
    """UV in metres by dominant face normal: |n_a| -> (s, h), |n_s| -> (a, h), |n_h| -> (a, s)"""
    me = ob.data
    uv = me.uv_layers.new(name='UVMap')
    for p in me.polygons:
        n = p.normal; ax = max(range(3), key=lambda i: abs(n[i]))
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            uv.data[li].uv = (co.y, co.z) if ax == 0 else (co.x, co.z) if ax == 1 else (co.x, co.y)


def _dirs(n=48):
    """cosine-weighted hemisphere directions around +z (deterministic)"""
    out = []
    ga = math.pi * (3 - math.sqrt(5))
    for i in range(n):
        r = math.sqrt((i + 0.5) / n); th = i * ga
        out.append(Vector((r * math.cos(th), r * math.sin(th), math.sqrt(max(0.0, 1 - r * r)))))
    return out


DIRS = _dirs()


def bake_ao(ob, context_accs=(), dist=None, strength=None, floor=None):
    """per face-corner AO into the colour attribute 'AO' (linear grey, 1 = open)"""
    dist = AO_DIST if dist is None else dist; strength = AO_STRENGTH if strength is None else strength
    floor = AO_FLOOR if floor is None else floor
    me = ob.data
    verts = [tuple(v.co) for v in me.vertices]; polys = [tuple(p.vertices) for p in me.polygons]
    for c in context_accs:
        o = len(verts); verts += c.v; polys += [tuple(i + o for i in f[0]) for f in c.f]
    bvh = BVHTree.FromPolygons(verts, polys, all_triangles=False, epsilon=0.0)
    attr = me.color_attributes.new('AO', 'FLOAT_COLOR', 'CORNER')
    vals = np.ones(len(me.loops) * 4, dtype=np.float32)
    for p in me.polygons:
        n = p.normal.copy(); c = p.center
        ref = Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((1, 0, 0))
        tx = n.cross(ref).normalized(); ty = n.cross(tx)
        dirs = [tx * d.x + ty * d.y + n * d.z for d in DIRS]
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            o = co + (c - co) * 0.02 + (c - co).normalized() * 0.004 + n * 0.003
            occ = 0.0
            for d in dirs:
                hit = bvh.ray_cast(o, d, dist)
                if hit[0] is not None:
                    occ += 1.0 - (hit[3] / dist) ** 0.5 * 0.6
            a = max(floor, 1.0 - strength * occ / len(dirs))
            vals[li * 4:li * 4 + 3] = a
    attr.data.foreach_set('color', vals)
    me.color_attributes.active_color = attr
    me.color_attributes.render_color_index = me.color_attributes.active_color_index


def tri_count(ob):
    ob.data.calc_loop_triangles()
    return len(ob.data.loop_triangles)


def export_glb(path, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
                              export_draco_mesh_compression_enable=False, export_materials='EXPORT', export_image_format='NONE',
                              export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_texcoords=True,
                              export_normals=True, export_tangents=False, export_attributes=False)


def clear_scene():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m)


# ------------------------------------------------------------------ textures (tileable, numpy)
def _noise(n, beta, rng, ax=1.0, ay=1.0):
    k = np.fft.fftfreq(n) * n
    kx, ky = np.meshgrid(k, k)
    r = np.sqrt((kx * ax) ** 2 + (ky * ay) ** 2); r[0, 0] = 1
    amp = 1.0 / r ** beta; amp[0, 0] = 0
    f = np.fft.fft2(rng.standard_normal((n, n))) * amp
    out = np.real(np.fft.ifft2(f))
    return out / (out.std() + 1e-9)


def tex_mean(rgb):
    """mean linear luminance of an sRGB texture array (detail maps are applied as tex / mean x palette colour)"""
    lin = np.clip(rgb, 0, 1) ** 2.2
    return float((lin[..., 0] * 0.2126 + lin[..., 1] * 0.7152 + lin[..., 2] * 0.0722).mean())


TEX_MEAN = {}


def _save(path, rgb):
    import os
    if rgb.shape[-1] == 3:
        TEX_MEAN[os.path.basename(path)] = round(tex_mean(rgb), 4)
    h, w, _ = rgb.shape
    img = bpy.data.images.new('tmp_tex', w, h, alpha=False)
    px = np.ones((h, w, 4), np.float32); px[..., :3] = np.clip(rgb, 0, 1)
    img.pixels.foreach_set(px.ravel())
    img.filepath_raw = path; img.file_format = 'PNG'; img.save()
    bpy.data.images.remove(img)


def _normal(hf, k):
    dx = (np.roll(hf, -1, 1) - np.roll(hf, 1, 1)) * 0.5 * k
    dy = (np.roll(hf, -1, 0) - np.roll(hf, 1, 0)) * 0.5 * k
    n = np.stack([-dx, -dy, np.ones_like(hf)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5


def textures(outdir, N=256):
    """conc / concedge / steel: 2 m x 2 m per tile; galv: 1 m. Row 0 = v 0 (bottom). sRGB values."""
    import os
    os.makedirs(outdir, exist_ok=True)
    rng = np.random.default_rng(7)
    tile = 2.0; px = N / tile
    yy, xx = np.mgrid[0:N, 0:N]; v_m = yy / px; u_m = xx / px
    # --- concrete
    mott = _noise(N, 1.3, rng) * 0.035 + _noise(N, 0.6, rng) * 0.012
    boards = rng.uniform(-0.022, 0.022, 8)[(v_m / 0.25).astype(int) % 8]
    joint_h = (np.abs((v_m + 0.5 / px) % 0.25 - 0.5 / px) < 0.6 / px).astype(float)
    joint_v = (xx % N < 2).astype(float)
    holes = np.zeros((N, N)); ring = np.zeros((N, N))
    for cx in (0.5, 1.5):
        for cy in (0.375, 1.375):
            d = np.hypot(((u_m - cx + 1) % 2) - 1, ((v_m - cy + 1) % 2) - 1) * px
            holes = np.maximum(holes, np.clip(2.6 - d, 0, 1)); ring = np.maximum(ring, np.clip(1 - abs(d - 4.0) / 1.5, 0, 1))
    col_n = np.clip(_noise(N, 0.9, rng, ax=1.0, ay=12.0), 0, None)   # vertical streaks (fine across, long down)
    streak = np.clip(col_n - 0.6, 0, None) * 0.05
    val = 0.60 + mott + boards - joint_h * 0.045 - joint_v * 0.06 - streak + ring * 0.025
    val = val * (1 - holes) + 0.26 * holes
    tint = np.array([1.0, 0.985, 0.94])
    conc = val[..., None] * tint
    _save(f'{outdir}/conc_albedo.png', conc)
    hf = -joint_h * 0.8 - joint_v * 0.8 - holes * 2.5 + _noise(N, 0.4, rng) * 0.05 + boards * 4
    _save(f'{outdir}/conc_normal.png', _normal(hf, 1.2))
    # --- concrete edge beam / fascia: rain and rust streaks from the top (edge beam top h = +0.30 -> v = 0.15 of the tile)
    t_src = 0.30 / tile
    dist = ((t_src - yy / N) % 1.0) * tile
    fall = np.exp(-dist / 0.55) * (dist < 1.7)
    rain = np.clip(_noise(N, 0.8, rng, ax=1.0, ay=10.0), 0, None) * fall * 0.09
    rust = np.zeros((N, N))
    for _ in range(9):
        cx = rng.uniform(0, N); wdt = rng.uniform(1.0, 3.5); ln = rng.uniform(0.25, 1.1)
        du = np.minimum(np.abs(xx - cx), N - np.abs(xx - cx))
        rust = np.maximum(rust, np.exp(-(du / wdt) ** 2) * np.exp(-dist / ln) * (dist < 1.7) * rng.uniform(0.3, 0.8))
    rust *= np.clip(0.7 + 0.3 * _noise(N, 1.0, rng), 0, 1)
    edge = (val - rain)[..., None] * tint
    rc = np.array([0.47, 0.30, 0.18])
    edge = edge * (1 - rust[..., None] * 0.55) + rc * rust[..., None] * 0.55
    _save(f'{outdir}/concedge_albedo.png', edge)
    # --- painted steel: dark grey, rust spots with streaks
    base = 0.28 + _noise(N, 1.2, rng) * 0.015 + _noise(N, 0.3, rng) * 0.006
    spots = np.clip(_noise(N, 1.1, rng) - 2.0, 0, None)
    spots = np.clip(spots * 2.0, 0, 1)
    run = spots.copy()
    for _ in range(2):
        for r in range(N - 1, -1, -1):
            run[r - 1 if r > 0 else N - 1] = np.maximum(run[r - 1 if r > 0 else N - 1], run[r] * 0.965)
    run = np.clip(run * np.clip(0.6 + 0.4 * _noise(N, 0.8, rng, ax=1, ay=8), 0, 1), 0, 1) * 0.6
    steel = base[..., None] * np.array([0.96, 1.02, 1.06])
    sc = np.array([0.42, 0.25, 0.14])
    steel = steel * (1 - run[..., None]) + sc * run[..., None]
    _save(f'{outdir}/steel_albedo.png', steel)
    # --- galvanised: spangle cells + mottling (1 m tile)
    pts = rng.uniform(0, N, (70, 2)); cell = np.zeros((N, N), int); best = np.full((N, N), 1e9)
    for i, (px_, py_) in enumerate(pts):
        dx = np.minimum(np.abs(xx - px_), N - np.abs(xx - px_)); dy = np.minimum(np.abs(yy - py_), N - np.abs(yy - py_))
        d = dx * dx + dy * dy; m = d < best; best[m] = d[m]; cell[m] = i
    span = rng.uniform(-0.035, 0.035, len(pts))[cell]
    g = 0.70 + span + _noise(N, 1.4, rng) * 0.04 + _noise(N, 0.2, rng) * 0.01
    _save(f'{outdir}/galv_albedo.png', g[..., None] * np.array([0.99, 1.0, 1.0]))


# ====================================================================== hero method (2026-12-17, STYLE.md section 6)
# Everything below is additive: loft-based primitives (lathe / sweep / rounded_box), a bevel pass on an accumulator,
# the default finish (weld + face-weighted normals) and the edge-lightening that goes into COLOR_0 with the AO.
# Rule of thumb: a hero part is a handful of lofts built from a MEASURED profile (spec json), never a box or a
# straight cylinder. Curves come from the profile, not from a subdivision modifier, so the triangle count is known.
EDGE_BASE = 0.93     # COLOR_0 on flat faces = AO x EDGE_BASE; bevel faces get AO x 1.0 (a 7 % lift on arrises)
EDGE_W = 0.035       # m: faces narrower than this between two wider, diverging neighbours count as bevels
CREASE = 55.0        # deg: face-weighted normals are split across sharper edges


def rrect(W, H, r, seg=2, cx=0.0, cy=0.0):
    """rounded rectangle outline [(u, v)], ccw, centre (cx, cy); seg segments per corner (0 = plain rectangle)"""
    if seg <= 0 or r <= 0:
        return [(cx - W / 2, cy - H / 2), (cx + W / 2, cy - H / 2), (cx + W / 2, cy + H / 2), (cx - W / 2, cy + H / 2)]
    r = min(r, W / 2 - 1e-4, H / 2 - 1e-4)
    out = []
    for sx, sy, a0 in ((1, -1, -90), (1, 1, 0), (-1, 1, 90), (-1, -1, 180)):
        for k in range(seg + 1):
            a = math.radians(a0 + 90.0 * k / seg)
            out.append((cx + sx * (W / 2 - r) + r * math.cos(a), cy + sy * (H / 2 - r) + r * math.sin(a)))
    return out


def simplify(pts, tol):
    """Douglas-Peucker on an open polyline of 2D / 3D points: the LOD1 / LOD2 version of a measured profile or spine"""
    pts = [tuple(p) for p in pts]
    if len(pts) < 3 or tol <= 0:
        return pts
    a = np.array(pts[0], float); b = np.array(pts[-1], float); ab = b - a; L = float(np.dot(ab, ab))
    best, bi = -1.0, 0
    for i in range(1, len(pts) - 1):
        p = np.array(pts[i], float)
        t = 0.0 if L < 1e-12 else min(1.0, max(0.0, float(np.dot(p - a, ab)) / L))
        d = float(np.linalg.norm(p - (a + ab * t)))
        if d > best:
            best, bi = d, i
    if best <= tol:
        return [pts[0], pts[-1]]
    return simplify(pts[:bi + 1], tol)[:-1] + simplify(pts[bi:], tol)


def loft(acc, rings, mat, caps=(True, True), mats=None, closed=True, smooth=True, flip=None):
    """skin a list of rings (each a list of 3D points, all the same length; a ring of ONE point is an apex).
    mats: one material per interval. Closed lofts are oriented outward by their signed volume; for open ones
    (closed=False: visors, gutters) pass flip. Returns the number of faces added."""
    f0 = len(acc.f)
    ids = [[acc.vert(p) for p in r] for r in rings]
    m = max(len(r) for r in ids)
    for j in range(len(ids) - 1):
        a, b = ids[j], ids[j + 1]
        mt = mats[j] if mats else mat
        for i in range(m if closed else m - 1):
            k = (i + 1) % m
            if len(a) == 1 and len(b) == 1:
                continue
            if len(a) == 1:
                acc.face([a[0], b[k], b[i]], mt, smooth)
            elif len(b) == 1:
                acc.face([a[i], a[k], b[0]], mt, smooth)
            else:
                acc.face([a[i], a[k], b[k], b[i]], mt, smooth)
    if closed and caps[0] and len(ids[0]) > 2:
        acc.face(ids[0][::-1], mats[0] if mats else mat, False)
    if closed and caps[1] and len(ids[-1]) > 2:
        acc.face(ids[-1], mats[-1] if mats else mat, False)
    if flip is None and closed:
        V = np.array([acc.v[i] for r in ids for i in r], float); c = V.mean(0); vol = 0.0
        for idx, _, _ in acc.f[f0:]:
            p = [np.array(acc.v[i], float) - c for i in idx]
            for t in range(1, len(p) - 1):
                vol += float(np.dot(p[0], np.cross(p[t], p[t + 1])))
        flip = vol < 0
    if flip:
        acc.f[f0:] = [(tuple(reversed(i)), mm, s) for i, mm, s in acc.f[f0:]]
    return len(acc.f) - f0


def _basis(axis):
    ax = Vector(axis).normalized()
    ref = Vector((0, 0, 1)) if abs(ax.z) < 0.9 else Vector((1, 0, 0))
    u = ref.cross(ax).normalized() if abs(ax.z) < 0.9 else Vector((1, 0, 0))
    if abs(ax.z) >= 0.9:
        u = Vector((1, 0, 0)) if ax.z > 0 else Vector((1, 0, 0))
    v = ax.cross(u).normalized()
    return ax, u, v


def lathe(acc, profile, n, mat, origin=(0, 0, 0), axis=(0, 0, 1), mats=None, caps=(False, False), phase=None):
    """surface of revolution about any axis. profile: [(r, t)] with r = radius, t = distance along the axis from
    origin; r <= 0 closes the end in an apex. n sides. mats: one per profile interval (colour bands)."""
    ax, u, v = _basis(axis); o = Vector(origin)
    ph = math.pi / n if phase is None else phase
    rings = []
    for r, t in profile:
        if r <= 1e-6:
            rings.append([tuple(o + ax * t)])
        else:
            rings.append([tuple(o + ax * t + (u * math.cos(ph + 2 * math.pi * k / n) + v * math.sin(ph + 2 * math.pi * k / n)) * r)
                          for k in range(n)])
    return loft(acc, rings, mat, caps=caps, mats=mats)


def sweep(acc, profile, spine, mat, scales=None, caps=(True, True), side=(0, 1, 0), mats=None):
    """closed 2D profile [(u, v)] swept along a 3D spine; u runs along `side` (made perpendicular to the spine),
    v = tangent x side. scales: one float or (su, sv) per spine point: a bent, tapered body in one call."""
    P = [Vector(p) for p in spine]; S = Vector(side).normalized()
    rings = []
    for i, p in enumerate(P):
        t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        U = (S - t * S.dot(t)).normalized(); W = t.cross(U).normalized()
        sc = 1.0 if scales is None else scales[i]
        su, sv = (sc, sc) if isinstance(sc, (int, float)) else sc
        rings.append([tuple(p + U * (a * su) + W * (b * sv)) for a, b in profile])
    return loft(acc, rings, mat, caps=caps, mats=mats)


def rounded_box(acc, mn, mx, r, mat, seg=2, axis=2, c=None, chamfer=(True, True), caps=(True, True)):
    """box [mn, mx] whose four edges parallel to `axis` are rounded (radius r, seg segments) and whose two end rims
    are chamfered by c (default min(r, 8 mm)). The standard replacement for a plain box on a hero part."""
    ia, ib = [i for i in range(3) if i != axis]
    W = mx[ia] - mn[ia]; H = mx[ib] - mn[ib]; cx = (mx[ia] + mn[ia]) / 2; cy = (mx[ib] + mn[ib]) / 2
    c = min(r, 0.008) if c is None else c
    z0, z1 = mn[axis], mx[axis]
    lv = []
    if chamfer[0] and c > 0:
        lv += [(z0, c), (z0 + c, 0.0)]
    else:
        lv += [(z0, 0.0)]
    if chamfer[1] and c > 0:
        lv += [(z1 - c, 0.0), (z1, c)]
    else:
        lv += [(z1, 0.0)]
    rings = []
    for z, ins in lv:
        ring = []
        for a, b in rrect(W - 2 * ins, H - 2 * ins, max(r - ins, 0.001), seg, cx, cy):
            p = [0.0, 0.0, 0.0]; p[ia] = a; p[ib] = b; p[axis] = z; ring.append(tuple(p))
        rings.append(ring)
    return loft(acc, rings, mat, caps=caps)


def bevel_acc(acc, width=BEVEL_SMALL, segments=1, angle=40.0):
    """default bevel pass on an accumulator (in place): weld, then bevel every convex edge sharper than `angle`.
    Explicit UVs / grain of the accumulator are reset (use it on sub-assemblies that take box UVs)."""
    bm = bmesh.new()
    vs = [bm.verts.new(p) for p in acc.v]
    for idx, mi, _ in acc.f:
        try:
            f = bm.faces.new([vs[i] for i in idx]); f.material_index = mi
        except ValueError:
            pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    bm.normal_update()
    th = math.radians(angle)
    ed = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle_signed(0.0) > th]
    if ed:
        bmesh.ops.bevel(bm, geom=ed, offset=width, offset_type='OFFSET', segments=segments, profile=0.5,
                        affect='EDGES', clamp_overlap=True)
    bm.verts.index_update()
    acc.v[:] = [tuple(v.co) for v in bm.verts]
    acc.f[:] = [(tuple(v.index for v in f.verts), f.material_index, True) for f in bm.faces]
    if hasattr(acc, 'uv'):
        acc.uv[:] = [None] * len(acc.f)
    if hasattr(acc, 'g'):
        acc.g[:] = [getattr(acc, 'grain', 2)] * len(acc.f)
    bm.free()
    return acc


def weld(ob, dist=1e-5):
    """merge coincident vertices (keeps UVs and materials) so normals and the edge pass see real edges"""
    bm = bmesh.new(); bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=dist)
    bm.to_mesh(ob.data); bm.free(); ob.data.update()


def weighted_normals(ob, crease=CREASE):
    """face-area-weighted custom normals, split across edges sharper than `crease`: large flat faces stay flat and
    the bevel faces carry the whole turn, so a 1-segment bevel shades like a round."""
    me = ob.data
    nl = len(me.loops); npoly = len(me.polygons)
    if not npoly:
        return
    lv = np.zeros(nl, np.int32); me.loops.foreach_get('vertex_index', lv)
    pn = np.zeros(npoly * 3, np.float64); me.polygons.foreach_get('normal', pn); pn = pn.reshape(-1, 3)
    pa = np.zeros(npoly, np.float64); me.polygons.foreach_get('area', pa)
    ls = np.zeros(npoly, np.int32); me.polygons.foreach_get('loop_start', ls)
    lt = np.zeros(npoly, np.int32); me.polygons.foreach_get('loop_total', lt)
    lp = np.repeat(np.arange(npoly), lt)                       # polygon of every loop (loops are stored per polygon)
    order = np.argsort(lv, kind='stable')
    out = pn[lp].copy()
    cth = math.cos(math.radians(crease))
    start = 0
    lvs = lv[order]
    bounds = np.flatnonzero(np.diff(lvs)) + 1
    for grp in np.split(order, bounds):
        if len(grp) < 2:
            continue
        fn = pn[lp[grp]]; fa = pa[lp[grp]]
        dots = fn @ fn.T
        w = (dots > cth) * fa[None, :]
        nn = w @ fn
        ln = np.linalg.norm(nn, axis=1)
        ok = ln > 1e-9
        nn[ok] /= ln[ok, None]; nn[~ok] = fn[~ok]
        out[grp] = nn
    me.polygons.foreach_set('use_smooth', [True] * npoly)
    try:
        me.normals_split_custom_set([tuple(n) for n in out])
    except Exception as e:      # older / newer API: fall back to plain smooth shading
        print('weighted_normals: custom normals not set:', e)
    me.update()


def edge_light(ob, base=EDGE_BASE, width=EDGE_W):
    """multiply the baked AO ('AO' colour attribute) by `base` on ordinary faces and by 1 on bevel faces (narrow
    faces between two wider neighbours whose normals diverge, convex side): a subtle arris highlight in COLOR_0."""
    me = ob.data
    attr = me.color_attributes.get('AO')
    if attr is None:
        return
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table(); bm.normal_update()

    def fwidth(f):
        L = max(e.calc_length() for e in f.edges)
        a = f.calc_area()
        return (a if len(f.verts) > 3 else 2 * a) / max(L, 1e-9)
    wd = [fwidth(f) for f in bm.faces]
    lit = np.zeros(len(bm.faces), bool)
    for f in bm.faces:
        w = wd[f.index]
        if w >= width or w <= 0:
            continue
        es = sorted(f.edges, key=lambda e: -e.calc_length())[:2]
        nb = []
        for e in es:
            o = [g for g in e.link_faces if g is not f]
            if len(o) == 1 and e.calc_face_angle_signed(0.0) > math.radians(8) and wd[o[0].index] >= 1.8 * w:
                nb.append(o[0])
        if len(nb) == 2 and nb[0].normal.dot(nb[1].normal) < math.cos(math.radians(25)):
            lit[f.index] = True
    bm.free()
    n = len(me.loops)
    vals = np.zeros(n * 4, np.float32); attr.data.foreach_get('color', vals); vals = vals.reshape(-1, 4)
    lt = np.zeros(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', lt)
    k = np.where(np.repeat(lit, lt), 1.0, base).astype(np.float32)
    vals[:, :3] *= k[:, None]
    attr.data.foreach_set('color', vals.ravel())


def finish(ob, crease=CREASE):
    """default hero finish before the AO bake: weld + face-weighted normals. After bake_ao call edge_light(ob)."""
    weld(ob)
    weighted_normals(ob, crease)
