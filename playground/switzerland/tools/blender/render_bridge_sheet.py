"""Contact sheet of the bridge kit: imports the exported GLBs, deforms the modules with the KIT_CONTRACT v1 rule
(a Python twin of what bridgekit.js does), and renders with Eevee:
  top: every part at LOD0 / LOD1 / LOD2;  bottom: an assembled rail underbridge (A) and a girder bridge on a pier (B).

  blender.exe --background --factory-startup --python render_bridge_sheet.py -- <kit_dir> <out_png> [scale]
"""
import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
KIT = os.path.abspath(argv[0]) if argv else os.path.normpath(os.path.join(HERE, '..', '..', 'data', 'kit', 'bridges'))
OUTPNG = os.path.abspath(argv[1]) if len(argv) > 1 else os.path.join(KIT, 'bridges_sheet.png')
SCALE = float(argv[2]) if len(argv) > 2 else 1.0
KJ = json.load(open(os.path.join(KIT, 'kit.json')))
P = KJ['parts']

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)


# ------------------------------------------------------------------ materials (textures x AO)
def tex_mat(name, info):
    m = bpy.data.materials.new('R_' + name)
    nt = m.node_tree; nodes = nt.nodes; links = nt.links
    bsdf = nodes.get('Principled BSDF')
    uv = nodes.new('ShaderNodeTexCoord'); mp = nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1 / info['tile'], 1 / info['tile'], 1)
    links.new(uv.outputs['UV'], mp.inputs['Vector'])
    im = nodes.new('ShaderNodeTexImage'); im.image = bpy.data.images.load(os.path.join(KIT, info['albedo']))
    links.new(mp.outputs['Vector'], im.inputs['Vector'])
    ao = nodes.new('ShaderNodeVertexColor'); ao.layer_name = 'AO'
    mul = nodes.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1.0
    links.new(im.outputs['Color'], mul.inputs[6]); links.new(ao.outputs['Color'], mul.inputs[7])
    links.new(mul.outputs[2], bsdf.inputs['Base Color'])
    if 'normal' in info:
        nm = nodes.new('ShaderNodeTexImage'); nm.image = bpy.data.images.load(os.path.join(KIT, info['normal']))
        nm.image.colorspace_settings.name = 'Non-Color'
        links.new(mp.outputs['Vector'], nm.inputs['Vector'])
        nn = nodes.new('ShaderNodeNormalMap'); nn.inputs['Strength'].default_value = 0.6
        links.new(nm.outputs['Color'], nn.inputs['Color']); links.new(nn.outputs['Normal'], bsdf.inputs['Normal'])
    met, rough = {'conc': (0, 0.9), 'concedge': (0, 0.9), 'steel': (0.3, 0.6), 'galv': (0.7, 0.4)}[name]
    bsdf.inputs['Metallic'].default_value = met; bsdf.inputs['Roughness'].default_value = rough
    return m


RMAT = {n: tex_mat(n, i) for n, i in KJ['materials'].items()}


def flat_mat(name, col, rough=0.9):
    m = bpy.data.materials.new(name); b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough
    return m


GRASS = flat_mat('grass', (0.10, 0.16, 0.05)); ASPH = flat_mat('asph', (0.06, 0.06, 0.065))
BALL = flat_mat('ballast', (0.16, 0.15, 0.14)); RAIL = flat_mat('rail', (0.12, 0.10, 0.09), 0.5)
LABEL = flat_mat('label', (0.02, 0.02, 0.02))

# ------------------------------------------------------------------ load modules: SRC[lod][part.node] = mesh arrays
SRC = [{} for _ in range(3)]
for lod in range(3):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(KIT, f'bridges_lod{lod}.glb'))
    for ob in set(bpy.data.objects) - before:
        if ob.type != 'MESH':
            continue
        me = ob.data
        mw = ob.matrix_world
        co = np.array([tuple(mw @ v.co) for v in me.vertices])
        polys = [list(p.vertices) for p in me.polygons]
        mi = [me.materials[p.material_index].name.split('.')[0] for p in me.polygons]
        sm = [p.use_smooth for p in me.polygons]
        ca = me.color_attributes[0] if len(me.color_attributes) else None
        if ca is not None and ca.domain == 'POINT':
            aov = np.array([c.color[0] for c in ca.data]); ao = [[aov[v] for v in pv] for pv in polys]
        elif ca is not None:
            aoc = np.array([c.color[0] for c in ca.data]); ao = [[aoc[li] for li in p.loop_indices] for p in me.polygons]
        else:
            ao = [[1.0] * len(pv) for pv in polys]
        SRC[lod][ob.name.split('.')[0] + '.' + ob.name.split('.')[1]] = (co, polys, mi, sm, ao)
    for ob in set(bpy.data.objects) - before:
        bpy.data.objects.remove(ob, do_unlink=True)


# ------------------------------------------------------------------ KIT_CONTRACT v1 deformation
def ax_map(x, sp, A):
    m = sp['mode']
    if m in ('fixed', 'single'):
        return x
    if m == 'scale':
        return x * A / sp['default']
    lo, hi = sp['lo'], sp['hi']; D0, D1 = sp['default']; A0, A1 = A
    if x <= lo:
        return x + A0 - D0
    if x >= hi:
        return x + A1 - D1
    t = (x - lo) / (hi - lo)
    return (lo + A0 - D0) * (1 - t) + (hi + A1 - D1) * t


class Line:
    """polyline [(x, y[, z])] with arc length, point, lateral (left, mitred) and z"""
    def __init__(self, pts):
        self.p = np.array([[*q[:2]] for q in pts], float)
        self.z = np.array([q[2] if len(q) > 2 else 0.0 for q in pts], float)
        seg = np.diff(self.p, axis=0); ln = np.linalg.norm(seg, axis=1)
        self.s = np.concatenate([[0], np.cumsum(ln)]); self.S = self.s[-1]
        t = seg / ln[:, None]; nrm = np.stack([-t[:, 1], t[:, 0]], 1)
        L = [nrm[0]]
        for i in range(1, len(pts) - 1):
            m = nrm[i - 1] + nrm[i]; m /= np.linalg.norm(m); L.append(m / max(0.5, float(m @ nrm[i])))
        L.append(nrm[-1]); self.L = np.array(L)

    def at(self, a):
        a = min(max(a, 0.0), self.S)
        i = int(np.clip(np.searchsorted(self.s, a) - 1, 0, len(self.s) - 2)); f = (a - self.s[i]) / (self.s[i + 1] - self.s[i])
        return self.p[i] * (1 - f) + self.p[i + 1] * f, self.L[i] * (1 - f) + self.L[i + 1] * f, self.z[i] * (1 - f) + self.z[i + 1] * f

    def interp(self, vals, a):
        return float(np.interp(a, self.s, vals))


def emit(out, lod, key, fn, mirror=False):
    """append deformed copy of module key: fn(a, s, h) -> (world xyz, part-local deformed (a', s', h'))"""
    co, polys, mi, sm, ao = SRC[lod][key]
    W = []; Lc = []
    for v in co:
        w, l = fn(*v); W.append(w); Lc.append(l)
    o = len(out['v']); out['v'] += W
    for pv, m, s_, a_ in zip(polys, mi, sm, ao):
        idx = [o + i for i in pv]; aa = list(a_)
        loc = [Lc[i] for i in pv]
        if mirror:
            idx.reverse(); aa.reverse(); loc.reverse()
        # box UV in deformed part coordinates
        n = Vector()
        for k in range(len(loc)):
            p0 = Vector(loc[k]); p1 = Vector(loc[(k + 1) % len(loc)])
            n += Vector(((p0.y - p1.y) * (p0.z + p1.z), (p0.z - p1.z) * (p0.x + p1.x), (p0.x - p1.x) * (p0.y + p1.y)))
        axn = max(range(3), key=lambda i: abs(n[i]))
        uv = [(q[1], q[2]) if axn == 0 else (q[0], q[2]) if axn == 1 else (q[0], q[1]) for q in loc]
        out['f'].append((idx, m, s_, aa, uv))


def place_run(out, lod, part, line, anchors, three_d, mirror_s=False):
    """tiled part along a Line; anchors(arc) -> {'s': A, 'h': A}"""
    sp = P[part]; ta = sp['a']; L = ta['L']; lo = ta['lo']
    n = max(1, round(line.S / L)); l = line.S / n
    if l > ta['max']:
        n += 1
    elif l < ta['min'] and n > 1:
        n -= 1
    l = line.S / n

    def fn_for(i, mirror=False):
        def fn(a, s, h):
            if mirror:
                a2 = line.S - a
            else:
                a2 = i * l + (a if a <= lo else lo + (a - lo) * (l - lo) / (L - lo))
            A = anchors(a2)
            s2 = ax_map(s, sp['s'], A.get('s')); h2 = ax_map(h, sp['h'], A.get('h'))
            p, lat, z = line.at(a2)
            w = (p[0] + lat[0] * s2, p[1] + lat[1] * s2, (z if three_d else 0.0) + h2)
            return w, (a2, s2, h2)
        return fn
    for i in range(n):
        emit(out, lod, part + '.seg', fn_for(i))
    cap = sp.get('cap', {})
    if part + '.cap' in SRC[lod]:
        if cap.get('start'):
            emit(out, lod, part + '.cap', fn_for(0))
        if cap.get('end'):
            emit(out, lod, part + '.cap', fn_for(0, mirror=True), mirror=True)


def place_single(out, lod, part, c, ax, A, node='body'):
    sp = P[part]; ax = np.array(ax, float); ax /= np.linalg.norm(ax); lf = np.array([-ax[1], ax[0]])

    def fn(a, s, h):
        a2 = ax_map(a, sp['a'], A.get('a')); s2 = ax_map(s, sp['s'], A.get('s')); h2 = ax_map(h, sp['h'], A.get('h'))
        p = np.array(c[:2]) + ax * a2 + lf * s2
        return (p[0], p[1], h2 + (c[2] if len(c) > 2 else 0.0)), (a2, s2, h2)
    emit(out, lod, part + '.' + node, fn)


def build_obj(name, out, loc=(0, 0, 0)):
    me = bpy.data.meshes.new(name)
    me.from_pydata(out['v'], [], [f[0] for f in out['f']])
    names = sorted({f[1] for f in out['f']})
    for n in names:
        me.materials.append(RMAT[n])
    me.polygons.foreach_set('material_index', [names.index(f[1]) for f in out['f']])
    me.polygons.foreach_set('use_smooth', [f[2] for f in out['f']])
    ca = me.color_attributes.new('AO', 'FLOAT_COLOR', 'CORNER'); uvl = me.uv_layers.new(name='UVMap')
    aov = []; uvv = []
    for f in out['f']:
        aov += f[3]; uvv += f[4]
    cols = np.ones((len(aov), 4), np.float32); cols[:, 0] = cols[:, 1] = cols[:, 2] = aov
    ca.data.foreach_set('color', cols.ravel()); uvl.data.foreach_set('uv', np.array(uvv, np.float32).ravel())
    ob = bpy.data.objects.new(name, me); ob.location = loc
    bpy.context.scene.collection.objects.link(ob)
    return ob


def new_out():
    return {'v': [], 'f': []}


# ------------------------------------------------------------------ helpers: simple scene meshes
def grid_mesh(name, fz, x0, x1, y0, y1, nx, ny, mat, loc=(0, 0, 0)):
    vs = [(x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny, 0) for j in range(ny + 1) for i in range(nx + 1)]
    vs = [(x, y, fz(x, y)) for x, y, _ in vs]
    fs = [(j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i) for j in range(ny) for i in range(nx)]
    me = bpy.data.meshes.new(name); me.from_pydata(vs, [], fs); me.materials.append(mat)
    ob = bpy.data.objects.new(name, me); ob.location = loc; bpy.context.scene.collection.objects.link(ob); return ob


def boxobj(name, mn, mx, mat, loc=(0, 0, 0)):
    x0, y0, z0 = mn; x1, y1, z1 = mx
    vs = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    fs = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    me = bpy.data.meshes.new(name); me.from_pydata(vs, [], fs); me.materials.append(mat)
    ob = bpy.data.objects.new(name, me); ob.location = loc; bpy.context.scene.collection.objects.link(ob); return ob


def label(text, loc, size=0.55, rot=(math.radians(60), 0, 0)):
    cu = bpy.data.curves.new('lbl', 'FONT'); cu.body = text; cu.size = size; cu.align_x = 'CENTER'
    ob = bpy.data.objects.new('lbl', cu); ob.location = loc; ob.rotation_euler = rot; ob.data.materials.append(LABEL)
    bpy.context.scene.collection.objects.link(ob); return ob


# ------------------------------------------------------------------ scene 1: parts x LODs grid  (x along, cells in rows)
def part_instance(out, lod, part):
    """a compact, representative instance of each part (records as roads_tile.py writes them)"""
    if part == 'deck_conc':
        place_run(out, lod, part, Line([(0, 0, 1.4), (3.0, 0, 1.4)]), lambda a: {'s': [-1.3, 1.3], 'h': [-0.8, 0]}, True)
    elif part == 'deck_steel':
        place_run(out, lod, part, Line([(0, 0, 1.0), (3.0, 0, 1.0)]), lambda a: {'s': [-1.5, 1.5], 'h': [-0.5, 0]}, True)
    elif part == 'girder':
        place_run(out, lod, part, Line([(0, 0, 1.3), (3.0, 0, 1.3)]), lambda a: {'h': [-1.2, 0]}, True)
    elif part == 'railing':
        place_run(out, lod, part, Line([(0, 0, 0), (3.2, 0, 0)]), lambda a: {'h': 1.1}, True)
    elif part == 'screen':
        place_run(out, lod, part, Line([(0, 0, 0), (3.0, 0, 0)]), lambda a: {'h': 2.0}, True)
    elif part == 'abut':   # a -> b with out on the left: run along -x so the face looks at the camera (-y)
        place_run(out, lod, part, Line([(3.0, 0), (0, 0)]), lambda a: {'s': [-1.0, 0], 'h': [0.0, 2.6]}, False)
    elif part in ('wing', 'wall'):
        ln = Line([(0, 0), (1.5, 0), (3.0, 0)])
        top = [2.4, 1.6, 0.6] if part == 'wing' else [1.4, 2.0, 1.6]
        place_run(out, lod, part, ln, lambda a: {'s': [-0.225, 0.225], 'h': [0.0, ln.interp(top, a)]}, False)
    elif part == 'pier':
        place_single(out, lod, part, (1.5, 0), (1, 0), {'a': [-0.4, 0.4], 's': [-1.3, 1.3], 'h': [0.0, 3.4]})
    elif part == 'bearing':
        place_single(out, lod, part, (1.5, 0, 0.21), (1, 0), {})
    elif part == 'mast':
        place_single(out, lod, part, (0.6, 0), (0, -1), {'h': [0.0, 5.0]})
        place_single(out, lod, 'cantilever', (0.7, 0.0, 5.0 - 1.8), (0, -1), {'s': [0, 2.2]})
    elif part == 'cantilever':
        place_single(out, lod, part, (0.2, 0.0, 1.0), (0, -1), {'s': [0, 2.5]})
    elif part == 'beam':
        place_run(out, lod, part, Line([(0, 0, 1.0), (3.0, 0, 1.0)]), lambda a: {}, True)


GRID = ['deck_conc', 'deck_steel', 'girder', 'railing', 'screen', 'abut', 'wing', 'wall', 'pier', 'bearing', 'mast', 'cantilever', 'beam']
COLS = 5; CW = 13.5; CH = 8.0
for k, part in enumerate(GRID):
    cx = (k % COLS) * CW; cy = -(k // COLS) * CH
    for lod in range(3):
        out = new_out(); part_instance(out, lod, part)
        build_obj(f'{part}_L{lod}', out, loc=(cx + lod * 4.0, cy, 0))
    t = P[part]['tris']
    label(f'{part}  {t[0]} / {t[1]} / {t[2]}', (cx + 5.5, cy - 2.4, 0), size=0.75)
grid_mesh('floor', lambda x, y: 0.0, -3, COLS * CW, -3 * CH - 3, 4, 2, 1, flat_mat('floor', (0.33, 0.34, 0.33)))
bpy.data.objects['floor'].location = (0, 0, -0.01)

# ------------------------------------------------------------------ scene 2: assembled bridges, offset far away
OX = 400.0


def scene_a():
    """A: rail over road underbridge. Track along x at z 5.6, road along y in the cut, in-line wing walls."""
    Z = 5.6; d = 1.15; hw = 2.2; eb = 0.45; bt = 0.30; X = 6.0   # abutment faces at x = +-X
    terr = lambda x, y: 0.0 if abs(x) < X + 0.3 else max(0.0, Z - max(0.0, abs(y) - 3.2) / 1.5)   # earth behind the wall line
    grid_mesh('terrA', terr, -30, 30, -22, 22, 120, 88, GRASS, loc=(OX, 0, 0))
    grid_mesh('roadA', lambda x, y: 0.02, -3.5, 3.5, -22, 22, 1, 4, ASPH, loc=(OX, 0, 0))
    out = new_out()
    place_run(out, 0, 'deck_conc', Line([(-X - 1.0, 0, Z), (X + 1.0, 0, Z)]), lambda a: {'s': [-hw, hw], 'h': [-d, 0]}, True)
    for sg in (1, -1):
        y = sg * (hw + eb / 2)
        place_run(out, 0, 'railing', Line([(-X - 1.0, y, Z + bt), (X + 1.0, y, Z + bt)]), lambda a: {'h': 1.0}, True)
    WE = hw + eb + 0.25
    for sgx in (1, -1):   # abutments: out (into the opening) on the left of a -> b
        a_, b_ = ((-X, WE), (-X, -WE)) if sgx < 0 else ((X, -WE), (X, WE))
        place_run(out, 0, 'abut', Line([a_, b_]), lambda a: {'s': [-1.0, 0], 'h': [0.0, Z - d]}, False)
        for sgy in (1, -1):   # in-line wing walls continuing the face, top flush with the embankment behind
            y0 = sgy * WE; y1 = sgy * 9.5
            pts = [(sgx * (X + 0.225), y0 + (y1 - y0) * f) for f in np.linspace(0, 1, 6)]
            ln = Line(pts)
            tops = [max(0.35, terr(sgx * (X + 0.6), p[1])) if i else Z + bt for i, p in enumerate(pts)]
            place_run(out, 0, 'wing', ln, lambda a, ln=ln, tops=tops: {'s': [-0.225, 0.225], 'h': [0.0, ln.interp(tops, a)]}, False)
    # ballast and rails on the deck and the embankment
    boxobj('ballastA', (-30, -1.6, Z - 0.05), (30, 1.6, Z + 0.25), BALL, loc=(OX, 0, 0))
    for y in (-0.5, 0.5):
        boxobj('railA', (-30, y - 0.03, Z + 0.25), (30, y + 0.03, Z + 0.37), RAIL, loc=(OX, 0, 0))
    # catenary portal at the +x end and a single mast with cantilever at -x
    for y in (-3.6, 3.6):
        place_single(out, 0, 'mast', (X + 4.0, y, 0.0), (1, 0), {'h': [Z - 0.1, Z + 7.3]})
    place_run(out, 0, 'beam', Line([(X + 4.0, -3.5, Z + 6.9), (X + 4.0, 3.5, Z + 6.9)]), lambda a: {}, True)
    place_single(out, 0, 'mast', (-X - 9.0, -3.4, 0.0), (1, 0), {'h': [Z - 0.1, Z + 7.3]})
    # mast frame: +s = left of ax (=+y here) = toward the track
    place_single(out, 0, 'cantilever', (-X - 9.0, -3.4 + 0.10, Z + 7.3 - 1.8), (1, 0), {'s': [0, 3.2]})
    build_obj('bridgeA', out, loc=(OX, 0, 0))


BX = 300.0


def scene_b():
    """B: steel trough on two plate girders, two spans on a wall pier, embankments with in-line wing walls."""
    Z = 6.0; hw = 1.8; Dg = 1.1; S = 15.0; ZE = Z - 0.6
    terr = lambda x, y: 0.0 if abs(x) < S + 0.3 else max(0.0, ZE - max(0.0, abs(y) - 3.0) / 1.5)
    grid_mesh('terrB', terr, -40, 40, -20, 20, 160, 80, GRASS, loc=(OX + BX, 0, 0))
    out = new_out()
    place_run(out, 0, 'deck_steel', Line([(-S - 0.8, 0, Z), (S + 0.8, 0, Z)]), lambda a: {'s': [-hw, hw], 'h': [-0.5, 0]}, True)
    for sg in (1, -1):
        place_run(out, 0, 'girder', Line([(-S - 0.6, sg * 0.75, Z - 0.5), (S + 0.6, sg * 0.75, Z - 0.5)]), lambda a: {'h': [-Dg, 0]}, True)
        place_run(out, 0, 'railing', Line([(-S - 0.8, sg * (hw + 0.25), Z + 0.15), (S + 0.8, sg * (hw + 0.25), Z + 0.15)]),
                  lambda a: {'h': 1.1}, True)
    zs = Z - 0.5 - Dg - 0.05
    place_single(out, 0, 'pier', (0, 0), (1, 0), {'a': [-0.7, 0.7], 's': [-1.4, 1.4], 'h': [0.0, zs - 0.21]})
    WE = 2.6
    for sg in (1, -1):
        place_single(out, 0, 'bearing', (0, sg * 0.75, zs), (1, 0), {})
        for x in (-S, S):
            place_single(out, 0, 'bearing', (x + (0.5 if x < 0 else -0.5), sg * 0.75, zs), (1, 0), {})
    for sgx in (1, -1):
        a_, b_ = ((-S, WE), (-S, -WE)) if sgx < 0 else ((S, -WE), (S, WE))
        place_run(out, 0, 'abut', Line([a_, b_]), lambda a: {'s': [-1.4, 0], 'h': [0.0, zs - 0.21]}, False)
        for sgy in (1, -1):
            y0 = sgy * WE; y1 = sgy * 10.0
            pts = [(sgx * (S + 0.2), y0 + (y1 - y0) * f) for f in np.linspace(0, 1, 6)]
            ln = Line(pts)
            tops = [max(0.35, terr(sgx * (S + 0.6), p[1])) if i else Z + 0.15 for i, p in enumerate(pts)]
            place_run(out, 0, 'wing', ln, lambda a, ln=ln, tops=tops: {'s': [-0.2, 0.2], 'h': [0.0, ln.interp(tops, a)]}, False)
    boxobj('ballastB', (-40, -1.4, Z - 0.45), (40, 1.4, Z - 0.05), BALL, loc=(OX + BX, 0, 0))
    for y in (-0.5, 0.5):
        boxobj('railB', (-40, y - 0.03, Z - 0.05), (40, y + 0.03, Z + 0.07), RAIL, loc=(OX + BX, 0, 0))
    build_obj('bridgeB', out, loc=(OX + BX, 0, 0))


scene_a()
scene_b()

# ------------------------------------------------------------------ render
sc = bpy.context.scene
sc.render.engine = 'BLENDER_EEVEE'
try:
    sc.eevee.taa_render_samples = 16
except Exception:
    pass
sc.render.film_transparent = False
w = bpy.data.worlds.new('w'); sc.world = w
bg = w.node_tree.nodes.get('Background'); bg.inputs['Color'].default_value = (0.55, 0.62, 0.72, 1); bg.inputs['Strength'].default_value = 0.9
sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 3.2; sun.angle = math.radians(3)
so = bpy.data.objects.new('sun', sun); so.rotation_euler = (math.radians(50), 0, math.radians(-35)); sc.collection.objects.link(so)
cam = bpy.data.cameras.new('cam'); co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co); sc.camera = co


def look(pos, target, lens=35, ortho=None):
    co.location = pos
    d = Vector(target) - Vector(pos); co.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    if ortho:
        cam.type = 'ORTHO'; cam.ortho_scale = ortho
    else:
        cam.type = 'PERSP'; cam.lens = lens


def shoot(path, rx, ry):
    sc.render.resolution_x = int(rx * SCALE); sc.render.resolution_y = int(ry * SCALE); sc.render.resolution_percentage = 100
    sc.render.filepath = path; bpy.ops.render.render(write_still=True)


tmp = os.path.splitext(OUTPNG)[0]
gx = (COLS - 1) * CW / 2 + 5.5; gy = -CH + 0.6
look((gx, gy - 52, 40), (gx, gy + 1.0, 0.5), ortho=70)
shoot(tmp + '_parts.png', 1800, 480)
V = [('A', (OX + 0.6, -17, 1.9), (OX, 0, 3.6), 22),                      # underpass, along the road
     ('A2', (OX - 22, -21, 12), (OX + 1, 1, 3.6), 28),                   # rail underbridge, oblique
     ('B', (OX + BX + 25, -26, 3.5), (OX + BX - 2, 0, 4.0), 26),         # girder bridge on a pier
     ('D', (OX + 1.5, -9.5, 8.6), (OX + 6.2, -2.6, 6.2), 30),            # deck edge, railing, wing wall cap
     ('E', (OX - 23.5, -0.2, 9.6), (OX - 15.0, -1.9, 10.2), 32),         # mast and cantilever, from the side
     ('F', (OX + BX + 4.0, -6.5, 3.2), (OX + BX + 1.0, 0, 4.6), 24)]     # under the girders: bearings, pier cap
for k, pos, tgt, lens in V:
    look(pos, tgt, lens=lens); shoot(tmp + f'_{k}.png', 600, 400)


def load(p):
    im = bpy.data.images.load(p); a = np.array(im.pixels[:], np.float32).reshape(im.size[1], im.size[0], 4); return a


A = load(tmp + '_parts.png')
r1 = np.concatenate([load(tmp + f'_{k}.png') for k in ('A', 'A2', 'B')], axis=1)
r2 = np.concatenate([load(tmp + f'_{k}.png') for k in ('D', 'E', 'F')], axis=1)
sheet = np.concatenate([r2, r1, A], axis=0)   # pixel rows bottom-up
img = bpy.data.images.new('sheet', sheet.shape[1], sheet.shape[0], alpha=False)
img.pixels.foreach_set(sheet.ravel()); img.filepath_raw = OUTPNG; img.file_format = 'PNG'; img.save()
print('SHEET', OUTPNG, flush=True)
