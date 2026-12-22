"""Review sheet of the chalet kit: imports chalet_lod{0,1,2}.glb, places the modules with the CHALET_CONTRACT rule
(a Python twin of what buildings2.js will do: 9-slice / scale / tile per axis, then tilt / roll, then the wall basis),
and renders with Eevee in the app's light balance (STYLE.md: palette x detail / texMean x AO, sun : blue shade fill,
neutral tone map, exposure 1.15; no haze).
  top: three assembled buildings + two close-ups;  bottom: every part at LOD0 / LOD1 / LOD2.

  blender.exe --background --factory-startup --python render_chalet_sheet.py -- <kit_dir> <out_png> [scale]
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
KIT = os.path.abspath(argv[0]) if argv else os.path.normpath(os.path.join(HERE, '..', '..', 'data', 'kit', 'chalet'))
OUTPNG = os.path.abspath(argv[1]) if len(argv) > 1 else os.path.join(KIT, 'chalet_sheet.png')
SCALE = float(argv[2]) if len(argv) > 2 else 1.0
ONLY = argv[3] if len(argv) > 3 else ''
KJ = json.load(open(os.path.join(KIT, 'kit.json')))
PRT = KJ['parts']; PAL = KJ['palette']; MD = KJ['materials']

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)


def hexlin(h):
    h = h.lstrip('#'); return tuple((int(h[i:i + 2], 16) / 255.0) ** 2.2 for i in (0, 2, 4))


# ------------------------------------------------------------------ materials: palette x (detail / texMean) x AO
_MATS = {}
IMG = {}


def img(rel, noncolor=False):
    if rel not in IMG:
        im = bpy.data.images.load(os.path.join(KIT, rel))
        if noncolor:
            im.colorspace_settings.name = 'Non-Color'
        IMG[rel] = im
    return IMG[rel]


def kit_mat(name, slot=None):
    """name: kit material; slot: palette slot overriding the default (variant colours)"""
    key = (name, slot)
    if key in _MATS:
        return _MATS[key]
    info = MD[name]; slot = slot or info['default']
    m = bpy.data.materials.new(f'K_{name}_{slot}')
    nt = m.node_tree; N = nt.nodes; Lk = nt.links
    bsdf = N.get('Principled BSDF')
    bsdf.inputs['Metallic'].default_value = info['metallic']; bsdf.inputs['Roughness'].default_value = max(0.35, info['roughness'])
    try:
        bsdf.inputs['Specular IOR Level'].default_value = 0.25
    except KeyError:
        pass
    ao = N.new('ShaderNodeVertexColor'); ao.layer_name = 'AO'
    uv = N.new('ShaderNodeUVMap'); uv.uv_map = 'UVMap'
    mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / info['tile'], 1 / info['tile'], 1)
    Lk.new(uv.outputs['UV'], mp.inputs['Vector'])
    if name == 'flora':
        im = N.new('ShaderNodeTexImage'); im.image = img('tex/flora_mask.png', True); Lk.new(mp.outputs['Vector'], im.inputs['Vector'])
        sep = N.new('ShaderNodeSeparateColor'); Lk.new(im.outputs['Color'], sep.inputs['Color'])
        mix = N.new('ShaderNodeMix'); mix.data_type = 'RGBA'
        mix.inputs[6].default_value = (*hexlin(PAL['flora.leaf']), 1); mix.inputs[7].default_value = (*hexlin(PAL['flora.bloom']), 1)
        Lk.new(sep.outputs['Red'], mix.inputs['Factor'])
        mul = N.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1
        Lk.new(mix.outputs[2], mul.inputs[6]); Lk.new(sep.outputs['Green'], mul.inputs[7])
        Lk.new(mul.outputs[2], bsdf.inputs['Base Color'])
        gt = N.new('ShaderNodeMath'); gt.operation = 'GREATER_THAN'; gt.inputs[1].default_value = 0.5
        Lk.new(im.outputs['Alpha'], gt.inputs[0]); Lk.new(gt.outputs[0], bsdf.inputs['Alpha'])
        try:
            m.surface_render_method = 'DITHERED'
        except Exception:
            pass
        _MATS[key] = m; return m
    col = hexlin(PAL[slot])
    base = N.new('ShaderNodeRGB'); base.outputs[0].default_value = (*col, 1)
    cur = base.outputs[0]
    if info.get('detail') and info.get('texMean'):
        im = N.new('ShaderNodeTexImage'); im.image = img(info['detail']); Lk.new(mp.outputs['Vector'], im.inputs['Vector'])
        div = N.new('ShaderNodeMix'); div.data_type = 'RGBA'; div.blend_type = 'MULTIPLY'; div.inputs['Factor'].default_value = 1
        sc = N.new('ShaderNodeMath'); sc.operation = 'DIVIDE'; sc.inputs[1].default_value = info['texMean']
        bw = N.new('ShaderNodeRGBToBW'); Lk.new(im.outputs['Color'], bw.inputs[0]); Lk.new(bw.outputs[0], sc.inputs[0])
        Lk.new(cur, div.inputs[6]); Lk.new(sc.outputs[0], div.inputs[7]); cur = div.outputs[2]
    nm_rel = KJ.get('normalMaps', {}).get(name)
    if nm_rel:
        nm = N.new('ShaderNodeTexImage'); nm.image = img(nm_rel, True); Lk.new(mp.outputs['Vector'], nm.inputs['Vector'])
        nn = N.new('ShaderNodeNormalMap'); nn.inputs['Strength'].default_value = 0.5
        Lk.new(nm.outputs['Color'], nn.inputs['Color']); Lk.new(nn.outputs['Normal'], bsdf.inputs['Normal'])
    mul = N.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1
    Lk.new(cur, mul.inputs[6]); Lk.new(ao.outputs['Color'], mul.inputs[7])
    Lk.new(mul.outputs[2], bsdf.inputs['Base Color'])
    if name == 'glass':
        bsdf.inputs['Roughness'].default_value = 0.08
        try:
            bsdf.inputs['Specular IOR Level'].default_value = 0.6
        except KeyError:
            pass
    _MATS[key] = m
    return m


def flat_mat(name, col, rough=0.9):
    m = bpy.data.materials.new(name); b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough
    try:
        b.inputs['Specular IOR Level'].default_value = 0.2
    except KeyError:
        pass
    return m


GRASS = flat_mat('grass', hexlin('#5e7a35')); LABEL = flat_mat('label', (0.02, 0.02, 0.02))
FLOOR = flat_mat('floor', hexlin('#9a9890')); BACK = flat_mat('back', hexlin('#c9c6bd'))

# ------------------------------------------------------------------ load modules: SRC[lod][part.node]
SRC = [{} for _ in range(3)]
for lod in range(3):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(KIT, f'chalet_lod{lod}.glb'))
    for ob in set(bpy.data.objects) - before:
        if ob.type != 'MESH':
            continue
        me = ob.data; mw = ob.matrix_world
        co = np.array([tuple(mw @ v.co) for v in me.vertices])
        polys = [list(p.vertices) for p in me.polygons]
        mi = [me.materials[p.material_index].name.split('.')[0] for p in me.polygons]
        ca = me.color_attributes[0] if len(me.color_attributes) else None
        uvl = me.uv_layers[0] if len(me.uv_layers) else None
        ao = []; uv = []
        for p in me.polygons:
            if ca is not None and ca.domain == 'POINT':
                ao.append([ca.data[v].color[0] for v in p.vertices])
            elif ca is not None:
                ao.append([ca.data[li].color[0] for li in p.loop_indices])
            else:
                ao.append([1.0] * len(p.vertices))
            uv.append([tuple(uvl.data[li].uv) if uvl else (0, 0) for li in p.loop_indices])
        nm = ob.name.split('.')
        SRC[lod][nm[0] + '.' + nm[1]] = (co, polys, mi, ao, uv)
    for ob in set(bpy.data.objects) - before:
        bpy.data.objects.remove(ob, do_unlink=True)


# ------------------------------------------------------------------ CHALET_CONTRACT placement
def ax_map(x, sp, prm):
    m = sp['mode']
    if m in ('fixed', 'single', 'tile'):
        return x
    S = prm.get(sp['param'], sp['default']); D = sp['default']
    if m == 'scale':
        return x * S / D
    lo, hi = sp['lo'], sp['hi']
    if sp.get('origin') == 'centre':
        s0, s1 = -(S - D) / 2, (S - D) / 2
    else:
        s0, s1 = 0.0, S - D
    if x <= lo:
        return x + s0
    if x >= hi:
        return x + s1
    t = (x - lo) / (hi - lo)
    return (lo + s0) * (1 - t) + (hi + s1) * t


def frame_fn(O, t, tilt=0.0, roll=0.0):
    """part (a, d, h) -> world: roll about d, tilt about a, then basis [t, n, up] at origin O (n = outward)"""
    O = np.array(O, float); t = np.array([t[0], t[1], 0.0]); t /= np.linalg.norm(t)
    n = np.array([t[1], -t[0], 0.0]); z = np.array([0, 0, 1.0])
    cr, sr, cp, sp = math.cos(roll), math.sin(roll), math.cos(tilt), math.sin(tilt)

    def f(a, d, h):
        a, h = a * cr - h * sr, a * sr + h * cr
        d, h = d * cp + h * sp, h * cp - d * sp
        return tuple(O + t * a + n * d + z * h)
    return f


class Out:
    def __init__(self):
        self.v = []; self.f = []

    def emit(self, lod, key, local, world, cols=None, mirror=False):
        """local(a, d, h) -> deformed part coords; world(a', d', h') -> xyz"""
        if key not in SRC[lod]:
            return
        co, polys, mi, ao, uv = SRC[lod][key]
        o = len(self.v)
        self.v += [world(*local(x, -y, z)) for x, y, z in co]
        for pv, m, a_, u_ in zip(polys, mi, ao, uv):
            idx = [o + i for i in pv]; aa = list(a_); uu = list(u_)
            if mirror:
                idx.reverse(); aa.reverse(); uu.reverse()
            self.f.append((idx, (m, (cols or {}).get(m)), aa, uu))


def place_single(out, lod, part, O, t, prm=None, tilt=0.0, roll=0.0, cols=None, nodes=None):
    sp = PRT[part]; prm = prm or {}
    loc = lambda a, d, h: (ax_map(a, sp['a'], prm), ax_map(d, sp['d'], prm), ax_map(h, sp['h'], prm))
    W = frame_fn(O, t, tilt, roll)
    for nd in nodes or sp['nodes']:
        out.emit(lod, f'{part}.{nd}', loc, W, cols)


def place_run(out, lod, part, O, t, S, prm=None, tilt=0.0, roll=0.0, cols=None, perpoint=None, caps=None):
    """tiled run of length S from O along t; perpoint(arc) -> params overriding prm (e.g. plinth top T)"""
    sp = PRT[part]; ta = sp['a']; L = ta['L']; lo = ta.get('lo', 0.0); prm = prm or {}
    n = max(1, round(S / L)); l = S / n
    if l > ta['max']:
        n += 1
    elif l < ta['min'] and n > 1:
        n -= 1
    l = S / n
    W = frame_fn(O, t, tilt, roll)

    def loc_for(i, mirror=False):
        def loc(a, d, h):
            a2 = S - a if mirror else i * l + (a if a <= lo else lo + (a - lo) * (l - lo) / (L - lo))
            q = dict(prm, **(perpoint(a2) if perpoint else {}))
            return (a2, ax_map(d, sp['d'], q), ax_map(h, sp['h'], q))
        return loc
    for i in range(n):
        out.emit(lod, part + '.seg', loc_for(i), W, cols)
    cp = sp.get('cap', {}) if caps is None else caps
    if cp.get('start'):
        out.emit(lod, part + '.cap', loc_for(0), W, cols)
    if cp.get('end'):
        out.emit(lod, part + '.cap', loc_for(0, True), W, cols, mirror=True)


def build_obj(name, out, loc=(0, 0, 0)):
    if not out.f:
        return None
    me = bpy.data.meshes.new(name)
    me.from_pydata(out.v, [], [f[0] for f in out.f])
    keys = sorted({f[1] for f in out.f}, key=str)
    for k in keys:
        me.materials.append(kit_mat(k[0], k[1]) if k[0] in MD else BACK)
    me.polygons.foreach_set('material_index', [keys.index(f[1]) for f in out.f])
    ca = me.color_attributes.new('AO', 'FLOAT_COLOR', 'CORNER'); uvl = me.uv_layers.new(name='UVMap')
    aov = []; uvv = []
    for f in out.f:
        aov += f[2]; uvv += f[3]
    cols = np.ones((len(aov), 4), np.float32); cols[:, 0] = cols[:, 1] = cols[:, 2] = aov
    ca.data.foreach_set('color', cols.ravel()); uvl.data.foreach_set('uv', np.array(uvv, np.float32).ravel())
    ob = bpy.data.objects.new(name, me); ob.location = loc
    bpy.context.scene.collection.objects.link(ob)
    if ONLY == 'count':
        me.calc_loop_triangles(); print('COUNT', name, len(me.loop_triangles), flush=True)
    return ob


# ------------------------------------------------------------------ building bodies (backdrop: what buildings2 draws)
class Body:
    """quads with metre UVs; mats: kit material keys (name, slot)"""
    def __init__(self):
        self.out = Out()

    def quad(self, pts, mat, uvs, ao=None):
        o = len(self.out.v); self.out.v += [tuple(p) for p in pts]
        self.out.f.append((list(range(o, o + len(pts))), mat, ao or [1.0] * len(pts), uvs))

    def wall(self, p0, p1, h0, h1, mat, top=None, logs=False):
        """wall from p0 to p1 (outside on the right of p0 -> p1 seen from above = outward on the -n side? no: outward
        n = (t.y, -t.x)), h0..h1; top: optional apex height at the middle (gable)"""
        p0 = np.array(p0, float); p1 = np.array(p1, float); L = np.linalg.norm(p1 - p0)
        pts = [(*p0, h0), (*p1, h0), (*p1, h1)] + ([(*(p0 + p1) / 2, top)] if top else []) + [(*p0, h1)]
        us = [0, L, L] + ([L / 2] if top else []) + [0]
        uvs = [((p[2] if logs else u), (u if logs else p[2])) for u, p in zip(us, pts)]
        ao = [0.75 if p[2] < h0 + 0.01 and h0 <= 0.01 else 1.0 for p in pts]
        self.quad(pts, mat, uvs, ao)


def gable_house(body, x0, x1, y0, y1, E, pitch, ovE, ovG, ridge_along='y', roofslot=None, th=0.2):
    """roof slab (top roof, soffit wood) over a rectangle; ridge along y: eave walls at x0 / x1"""
    tp = math.tan(math.radians(pitch))
    if ridge_along == 'y':
        cx = (x0 + x1) / 2; hw = (x1 - x0) / 2
        R = E + hw * tp
        for s in (-1, 1):
            xe = cx + s * (hw + ovE); he = E - ovE * tp
            top = lambda x: (x, )
            for (ya, yb) in ((y0 - ovG, y1 + ovG),):
                body.quad([(cx, ya, R + th), (xe, ya, he + th), (xe, yb, he + th), (cx, yb, R + th)][::(-s)], ('roof', roofslot),
                          [(0, 0), (hw + ovE, 0), (hw + ovE, yb - ya), (0, yb - ya)][::(-s)])
                body.quad([(cx, ya, R), (xe, ya, he), (xe, yb, he), (cx, yb, R)][::s], ('wood', None),
                          [(ya, 0), (ya, hw + ovE), (yb, hw + ovE), (yb, 0)][::s], [0.55] * 4)
        return R
    cy = (y0 + y1) / 2; hw = (y1 - y0) / 2
    R = E + hw * tp
    for s in (-1, 1):
        ye = cy + s * (hw + ovE); he = E - ovE * tp
        xa, xb = x0 - ovG, x1 + ovG
        body.quad([(xa, cy, R + th), (xa, ye, he + th), (xb, ye, he + th), (xb, cy, R + th)][::s], ('roof', roofslot),
                  [(0, 0), (0, hw + ovE), (xb - xa, hw + ovE), (xb - xa, 0)][::s])
        body.quad([(xa, cy, R), (xa, ye, he), (xb, ye, he), (xb, cy, R)][::-s], ('wood', None),
                  [(0, 0), (0, hw + ovE), (xb - xa, hw + ovE), (xb - xa, 0)][::-s], [0.55] * 4)
    return R


def ground(name, x0, x1, y0, y1, loc=(0, 0, 0)):
    me = bpy.data.meshes.new(name); me.from_pydata([(x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0)], [], [(0, 1, 2, 3)])
    me.materials.append(GRASS); ob = bpy.data.objects.new(name, me); ob.location = loc
    bpy.context.scene.collection.objects.link(ob); return ob


def win_set(out, O, t, w, wh, kind='timber', shut=None, cols=None):
    """a window as buildings2 would place it: O = opening bottom centre on the wall"""
    prm = {'w': w, 'wh': wh}
    if kind == 'timber':
        place_single(out, 0, 'win_frame', O, t, prm, cols=cols)
    else:
        place_single(out, 0, 'win_frame', O, t, prm, cols=cols, nodes=['sash'])
        place_single(out, 0, 'win_surround', O, t, prm, cols=cols)
    if shut:
        place_single(out, 0, 'shutter_' + shut, O, t, prm, cols=cols)


def P2(O, t, u):
    return (O[0] + t[0] * u, O[1] + t[1] * u)


def balcony(out, O, t, L, D, y, rail='balc_rail_flower', cols=None, brackets=True, wood=True, sides=True):
    """balcony run on a wall: O = wall point at the run start (xy), t along the wall, floor top at y"""
    n = (t[1], -t[0])
    slab = 'balc_slab_wood' if wood else 'balc_slab_conc'
    place_run(out, 0, slab, (*O, y), t, L, {'D': D}, cols=cols)
    front = (O[0] + n[0] * D, O[1] + n[1] * D)
    place_run(out, 0, rail, (*front, y), t, L, {}, cols=cols, caps={'start': False, 'end': False})
    if sides:   # side returns: rails along -n / +n at both ends (a runs from the wall out to the front, outside to the right)
        e = P2(O, t, L)
        place_run(out, 0, rail if wood else 'balc_rail_glass', (*O, y), (n[0], n[1]), D, {}, cols=cols, caps={'start': False, 'end': False})
        place_run(out, 0, rail if wood else 'balc_rail_glass', (e[0] + n[0] * D, e[1] + n[1] * D, y), (-n[0], -n[1]), D, {}, cols=cols,
                  caps={'start': False, 'end': False})
    if wood:
        for u in (0.06, L - 0.06):
            place_single(out, 0, 'balc_post', (*P2(front, t, u), y), t, cols=cols)
    if brackets and wood:
        nb = max(2, round(L / 2.2) + 1)
        for k in range(nb):
            u = 0.3 + (L - 0.6) * k / (nb - 1)
            place_single(out, 0, 'balc_bracket', (*P2(O, t, u), y), t, {'R': D - 0.2}, cols=cols)


# ================================================================== scene A: 3-storey chalet, balconies on two sides
def scene_chalet(OX=0.0):
    out = Out(); body = Body(); C = {'wood': 'wood.dark', 'shutter': 'shutter.green'}
    W, Ld, E, PIT, OVE, OVG = 9.0, 11.0, 6.2, 24.0, 1.2, 1.6
    x0, x1, y0, y1 = -W / 2, W / 2, -Ld / 2, Ld / 2
    tp = math.tan(math.radians(PIT)); R = E + W / 2 * tp
    pl, wd = ('plaster', 'plaster.white'), ('wood', 'wood.dark')
    # walls: ground floor plaster to 2.6, timber above. front gable (y0, faces -y), +x eave wall
    for (pa, pb) in (((x0, y0), (x1, y0)), ((x1, y0), (x1, y1)), ((x1, y1), (x0, y1)), ((x0, y1), (x0, y0))):
        gable = abs(pa[1] - pb[1]) < 1e-6
        body.wall(pa, pb, -0.5, 2.6, pl)
        body.wall(pa, pb, 2.6, E, wd, top=None, logs=True)
        if gable:
            pa2, pb2 = np.array(pa), np.array(pb)
            body.quad([(*pa2, E), (*pb2, E), (*(pa2 + pb2) / 2, R)], wd, [(E, 0), (E, W), (R, W / 2)])
    gable_house(body, x0, x1, y0, y1, E, PIT, OVE, OVG, 'y')
    tF = (1, 0); tE = (0, 1)
    # plinth
    place_run(out, 0, 'plinth', (x0, y0, 0), tF, W, {'T': 0.5})
    place_run(out, 0, 'plinth', (x1, y0, 0), tE, Ld, {'T': 0.5})
    # front gable: ground floor masonry windows + entrance with canopy
    for u, sh in ((1.5, 'open'), (7.5, 'open')):
        win_set(out, (x0 + u, y0, 0.95), tF, 1.0, 1.2, 'masonry', sh, C)
    place_single(out, 0, 'door_entry', (0.0, y0, 0.0), tF, cols=C)
    place_single(out, 0, 'canopy', (0.0, y0, 2.55), tF, cols=C)
    # floor 1: full-width balcony with geraniums, three French windows with open shutters
    balcony(out, (x0 + 0.35, y0), tF, W - 0.7, 1.5, 2.6, cols=C)
    for u in (1.6, 4.5, 7.4):
        win_set(out, (x0 + u, y0, 2.62), tF, 0.9, 2.0, 'timber', 'open' if u != 4.5 else None, C)
    # floor 2: narrower balcony, windows with half-open / closed shutters
    balcony(out, (x0 + 1.6, y0), tF, W - 3.2, 1.3, 5.2, cols=C)
    for u, sh in ((2.6, 'half'), (4.5, None), (6.4, 'closed')):
        win_set(out, (x0 + u, y0, 5.22), tF, 0.8, 1.9 if sh is None else 1.25, 'timber', sh, C)
    win_set(out, (0.0, y0, 7.0), tF, 0.55, 0.7, 'timber', None, C)
    # purlins out of the front gable with brackets, gable boards, eave boards, rafters, gutters, snow guards
    for x in (-4.35, -2.25, 0.0, 2.25, 4.35):
        hz = R - abs(x) * tp
        place_single(out, 0, 'purlin', (x, y0, hz), tF, {'ov': OVG})
        if abs(x) > 1 and abs(x) < 3:
            place_single(out, 0, 'eave_bracket_strut', (x, y0, hz), tF, {'R': 0.95})
        elif abs(x) < 1:
            place_single(out, 0, 'eave_bracket_corbel', (x, y0, hz), tF, {'R': 0.9})
    yv = y0 - OVG; xe = W / 2 + OVE; he = E - OVE * tp; Srake = xe / math.cos(math.radians(PIT))
    place_run(out, 0, 'gable_board', (-xe, yv, he + 0.2), tF, Srake, roll=math.radians(PIT))
    place_run(out, 0, 'gable_board', (0.0, yv, R + 0.2), tF, Srake, roll=-math.radians(PIT))
    place_run(out, 0, 'eave_board', (xe, yv, he + 0.2), tE, Ld + 2 * OVG)
    place_run(out, 0, 'gutter', (xe, yv, he + 0.2), tE, Ld + 2 * OVG)
    for k in range(int(Ld / 0.9) + 1):
        y = y0 + 0.3 + k * 0.9
        if y > y1 - 0.2:
            break
        place_single(out, 0, 'rafter', (x1, y, E), tE, {'ov': OVE / math.cos(math.radians(PIT)) + 0.05}, tilt=math.radians(PIT))
    sx = xe - 0.9 * math.cos(math.radians(PIT)); sz = he + 0.2 + 0.9 * math.sin(math.radians(PIT))
    place_run(out, 0, 'snow_guard', (sx, yv + 0.4, sz), tE, Ld + 2 * OVG - 0.8, tilt=math.radians(PIT))
    # +x eave wall: garage door, windows, balcony on floor 1 (second side), dormer above, chimney
    place_single(out, 0, 'garage_door', (x1, -1.5, 0.0), tE, cols=C)
    win_set(out, (x1, 2.6, 0.95), tE, 1.0, 1.2, 'masonry', 'closed', C)
    balcony(out, (x1, y0 + 0.6), tE, Ld - 1.2, 1.05, 2.6, rail='balc_rail_wood', cols=C)
    for u in (1.5, 4.0, 7.0, 9.5):
        win_set(out, (x1, y0 + u, 2.62), tE, 0.9, 1.95 if u in (4.0, 7.0) else 1.25, 'timber', 'open', C)
    # (no dormer: a 24 deg roof is too shallow for one; the hotel shows them)
    place_single(out, 0, 'chimney', (-1.6, 2.5, R - 1.6 * tp + 0.2), tE, {'s': 0.6, 'H': 1.5})
    build_obj('chalet_body', body.out, loc=(OX, 0, 0)); build_obj('chalet_kit', out, loc=(OX, 0, 0))


# ================================================================== scene B: big hotel block, continuous balconies
def scene_hotel(OX):
    out = Out(); body = Body(); C = {'wood': 'wood.mid', 'shutter': 'shutter.green', 'plaster': 'plaster.cream'}
    L, Dp, SH, NF, PIT, OVE, OVG = 24.0, 13.0, 3.0, 5, 22.0, 1.4, 1.2
    E = SH * NF; x0, x1, y0, y1 = -L / 2, L / 2, -Dp / 2, Dp / 2
    tp = math.tan(math.radians(PIT))
    pl, wd, st = ('plaster', 'plaster.cream'), ('wood', 'wood.mid'), ('stone', None)
    for (pa, pb) in (((x0, y0), (x1, y0)), ((x1, y0), (x1, y1)), ((x1, y1), (x0, y1)), ((x0, y1), (x0, y0))):
        body.wall(pa, pb, -0.5, 0.9, st)
        body.wall(pa, pb, 0.9, SH * 4, pl)
        body.wall(pa, pb, SH * 4, E, wd, logs=True)
        if abs(pa[0] - pb[0]) < 1e-6:   # gable ends (x0 / x1)
            pa2, pb2 = np.array(pa), np.array(pb); Rr = E + Dp / 2 * tp
            body.quad([(*pa2, E), (*pb2, E), (*(pa2 + pb2) / 2, Rr)], wd, [(E, 0), (E, Dp), (Rr, Dp / 2)])
    R = gable_house(body, x0, x1, y0, y1, E, PIT, OVE, OVG, 'x')
    tF = (1, 0); tG = (0, 1)
    for k in range(1, 5):
        place_run(out, 0, 'storey_band', (x0, y0, k * SH), tF, L, cols=C)
        place_run(out, 0, 'storey_band', (x1, y0, k * SH), tG, Dp, cols=C)
    nb = 8; bw = L / nb
    for i in range(nb):
        u = (i + 0.5) * bw
        if i in (3, 4):
            continue
        win_set(out, (x0 + u, y0, 1.0), tF, 1.1, 1.4, 'masonry', 'open', C)
    place_single(out, 0, 'door_entry', (0.0, y0, 0.0), tF, {'w': 1.6, 'H': 2.4}, cols=C)
    place_single(out, 0, 'canopy', (0.0, y0, 3.0 - 0.12), tF, {'w': 3.6}, cols=C)
    for f in (1, 2, 3, 4):
        y = f * SH
        balcony(out, (x0 + 0.5, y0), tF, L - 1.0, 1.6, y, rail='balc_rail_flower' if f < 4 else 'balc_rail_wood', cols=C)
        for i in range(nb):
            win_set(out, (x0 + (i + 0.5) * bw, y0, y + 0.02), tF, 1.0, 2.15, 'timber' if f == 4 else 'masonry', 'open', C)
    # +x gable side: modern renovated balconies (concrete slab, glass)
    for f in (1, 2, 3):
        y = f * SH
        place_run(out, 0, 'balc_slab_conc', (x1, y0 + 2.0, y), tG, Dp - 4.0, {'D': 1.5})
        place_run(out, 0, 'balc_rail_glass', (x1 + 1.5, y0 + 2.0, y), tG, Dp - 4.0)
        for u in (3.2, 6.5, 9.8):
            win_set(out, (x1, y0 + u, y + 0.02), tG, 1.0, 2.15, 'masonry', None, C)
    for u in (3.2, 9.8):
        win_set(out, (x1, y0 + u, 12.02), tG, 1.0, 1.4, 'timber', 'open', C)
    for k in range(int(L / 0.9) + 1):
        x = x0 + 0.3 + k * 0.9
        if x > x1 - 0.2:
            break
        place_single(out, 0, 'rafter', (x, y0, E), tF, {'ov': OVE / math.cos(math.radians(PIT)) + 0.05}, tilt=math.radians(PIT))
    ye = y0 - OVE; he = E - OVE * tp
    place_run(out, 0, 'eave_board', (x0 - OVG, ye, he + 0.2), tF, L + 2 * OVG)
    place_run(out, 0, 'gutter', (x0 - OVG, ye, he + 0.2), tF, L + 2 * OVG)
    sy = ye + 0.9 * math.cos(math.radians(PIT)); sz = he + 0.2 + 0.9 * math.sin(math.radians(PIT))
    place_run(out, 0, 'snow_guard', (x0 - OVG + 0.4, sy, sz), tF, L + 2 * OVG - 0.8, tilt=math.radians(PIT))
    xv = x1 + OVG; Srake = (Dp / 2 + OVE) / math.cos(math.radians(PIT))
    place_run(out, 0, 'gable_board', (xv, ye, he + 0.2), tG, Srake, roll=math.radians(PIT))
    place_run(out, 0, 'gable_board', (xv, 0.0, R + 0.2), tG, Srake, roll=-math.radians(PIT))
    for y in (-Dp / 2 + 0.15, -3.2, 0.0, 3.2, Dp / 2 - 0.15):
        place_single(out, 0, 'purlin', (x1, y, R - abs(y) * tp), tG, {'ov': OVG})
    for x in (-7.5, 0.0, 7.5):
        dy = 2.6; place_single(out, 0, 'dormer', (x, y0 + dy, E + dy * tp + 0.2), tF, {'w': 1.8})
    for x in (-5.0, 6.0):
        place_single(out, 0, 'chimney', (x, 1.5, R - 1.5 * tp + 0.2), tF, {'s': 0.7, 'H': 1.6})
    build_obj('hotel_body', body.out, loc=(OX, 0, 0)); build_obj('hotel_kit', out, loc=(OX, 0, 0))


# ================================================================== scene C: farmhouse with barn under one roof
def scene_farm(OX):
    out = Out(); body = Body(); C = {'wood': 'wood.dark', 'shutter': 'shutter.red'}
    L, Dp, E, PIT, OVE, OVG = 20.0, 10.0, 5.0, 26.0, 1.0, 1.4
    x0, x1, y0, y1 = -L / 2, L / 2, -Dp / 2, Dp / 2; xb = -1.0
    tp = math.tan(math.radians(PIT))
    st, pl, wd = ('stone', None), ('plaster', 'plaster.white'), ('wood', 'wood.dark')
    body.wall((x0, y0), (xb, y0), -0.5, 2.4, pl); body.wall((x0, y0), (xb, y0), 2.4, E, wd, logs=True)
    body.wall((xb, y0), (x1, y0), -0.5, 0.8, st); body.wall((xb, y0), (x1, y0), 0.8, E, ('wood', 'wood.mid'))
    body.wall((x0, y1), (x0, y0), -0.5, 2.4, pl); body.wall((x0, y1), (x0, y0), 2.4, E, wd, logs=True)
    Rr = E + Dp / 2 * tp
    body.quad([(x0, y1, E), (x0, y0, E), (x0, 0, Rr)], wd, [(E, 0), (E, Dp), (Rr, Dp / 2)])
    body.wall((x1, y0), (x1, y1), -0.5, E, ('wood', 'wood.mid')); body.quad([(x1, y0, E), (x1, y1, E), (x1, 0, Rr)], ('wood', 'wood.mid'), [(0, E), (Dp, E), (Dp / 2, Rr)])
    body.wall((x1, y1), (x0, y1), -0.5, E, wd)
    R = gable_house(body, x0, x1, y0, y1, E, PIT, OVE, OVG, 'x')
    tF = (1, 0); tG = (0, -1)
    place_run(out, 0, 'plinth', (x0, y0, 0), tF, xb - x0, {'T': 0.45})
    place_run(out, 0, 'plinth', (x0, y1, 0), tG, Dp, {'T': 0.45})
    for u, sh in ((1.4, 'closed'), (3.6, 'open'), (5.8, 'half')):
        win_set(out, (x0 + u, y0, 0.9), tF, 0.8, 1.0, 'masonry', sh, C)
    place_single(out, 0, 'door_entry', (x0 + 7.8, y0, 0.0), tF, cols=C)
    place_single(out, 0, 'canopy', (x0 + 7.8, y0, 2.55), tF, {'w': 1.5}, cols=C)
    for g0 in (1.2, 4.4):
        for k in range(3):
            win_set(out, (x0 + g0 + k * 0.82, y0, 3.25), tF, 0.7, 0.95, 'timber', 'open' if k != 1 else None, C)
    balcony(out, (x0 + 0.4, y0), tF, 8.0, 0.9, 2.4, rail='balc_rail_flower', cols=C, brackets=True)
    place_single(out, 0, 'barn_door', (4.5, y0, 0.0), tF, cols={'wood': 'wood.mid'})
    win_set(out, (1.0, y0, 1.6), tF, 0.6, 0.5, 'timber', None, {'wood': 'wood.mid'})
    win_set(out, (8.2, y0, 1.6), tF, 0.6, 0.5, 'timber', 'closed', {'wood': 'wood.mid', 'shutter': 'shutter.brown'})
    # left gable end (x0, faces -x): windows, gable balcony, purlins with brackets, gable boards
    for u, sh in ((2.5, 'open'), (7.5, 'open')):
        win_set(out, (x0, y1 - u, 0.9), tG, 0.8, 1.0, 'masonry', sh, C)
    for u in (2.0, 4.0, 6.0, 8.0):
        win_set(out, (x0, y1 - u, 3.25), tG, 0.7, 0.95, 'timber', 'open', C)
    for u in (3.5, 6.5):
        win_set(out, (x0, y1 - u, E + 0.6), tG, 0.6, 0.8, 'timber', 'closed', C)
    for y in (4.85, 2.4, 0.0, -2.4, -4.85):
        hz = R - abs(y) * tp
        place_single(out, 0, 'purlin', (x0, y, hz), tG, {'ov': OVG})
        if 1 < abs(y) < 3:
            place_single(out, 0, 'eave_bracket_strut', (x0, y, hz), tG, {'R': 0.9})
        elif abs(y) < 1:
            place_single(out, 0, 'eave_bracket_corbel', (x0, y, hz), tG, {'R': 0.9})
    xv = x0 - OVG; ye = Dp / 2 + OVE; he = E - OVE * tp; Srake = ye / math.cos(math.radians(PIT))
    place_run(out, 0, 'gable_board', (xv, ye, he + 0.2), tG, Srake, roll=math.radians(PIT))
    place_run(out, 0, 'gable_board', (xv, 0.0, R + 0.2), tG, Srake, roll=-math.radians(PIT))
    for k in range(int(L / 0.9) + 1):
        x = x0 + 0.3 + k * 0.9
        if x > x1 - 0.2:
            break
        place_single(out, 0, 'rafter', (x, y0, E), tF, {'ov': OVE / math.cos(math.radians(PIT)) + 0.05}, tilt=math.radians(PIT))
    yE = y0 - OVE
    place_run(out, 0, 'eave_board', (x0 - OVG, yE, he + 0.2), tF, L + 2 * OVG)
    sy = yE + 0.9 * math.cos(math.radians(PIT)); sz = he + 0.2 + 0.9 * math.sin(math.radians(PIT))
    place_run(out, 0, 'snow_guard', (x0 - OVG + 0.4, sy, sz), tF, L + 2 * OVG - 0.8, tilt=math.radians(PIT))
    place_single(out, 0, 'chimney', (-6.0, 1.2, R - 1.2 * tp + 0.2), tF, {'s': 0.55, 'H': 1.3})
    build_obj('farm_body', body.out, loc=(OX, 0, 0)); build_obj('farm_kit', out, loc=(OX, 0, 0))


# ================================================================== parts grid
def label(text, loc, size=0.3):
    cu = bpy.data.curves.new('lbl', 'FONT'); cu.body = text; cu.size = size; cu.align_x = 'CENTER'
    ob = bpy.data.objects.new('lbl', cu); ob.location = loc; ob.rotation_euler = (math.radians(90), 0, 0); ob.data.materials.append(LABEL)
    bpy.context.scene.collection.objects.link(ob); return ob


def part_instance(out, lod, part):
    f = PRT[part]['frame']; sp = PRT[part]
    if sp['a']['mode'] == 'tile':
        S = 1.8 if sp['a']['L'] < 1.2 else 3.0
        prm = {}
        if part.startswith('balc_rail'):
            place_run(out, lod, 'balc_slab_wood' if 'glass' not in part else 'balc_slab_conc', (0, 0, 0), (1, 0), S, {'D': 1.5})
            place_run(out, lod, part, (0, -1.5, 0), (1, 0), S); return S
        if part == 'gable_board':
            place_run(out, lod, part, (0, 0, 0.3), (1, 0), S, roll=math.radians(20)); return 2.0
        if part == 'snow_guard':
            place_run(out, lod, part, (0, 0, 0.3), (1, 0), S, tilt=math.radians(25)); return S
        place_run(out, lod, part, (0, 0, 0.6 if part in ('storey_band', 'eave_board', 'gutter') else 0.0), (1, 0), S, prm)
        return S
    b = sp['bounds']; w = b[1][0] - b[0][0]
    tilt = math.radians(25) if part == 'rafter' else 0.0
    z = {'rafter': 1.0, 'purlin': 1.0, 'eave_bracket_strut': 1.3, 'eave_bracket_corbel': 1.1, 'balc_bracket': 1.2, 'canopy': 1.0,
         'balc_post': 0.3}.get(part, 0.0)
    place_single(out, lod, part, (-b[0][0], 0, z), (1, 0), {}, tilt=tilt)
    return w


GRID = ['balc_rail_wood', 'balc_rail_flower', 'balc_slab_wood', 'balc_post', 'balc_bracket', 'balc_rail_glass', 'balc_slab_conc',
        'rafter', 'purlin', 'eave_bracket_strut', 'eave_bracket_corbel', 'gable_board', 'eave_board', 'gutter',
        'win_frame', 'win_surround', 'shutter_closed', 'shutter_half', 'shutter_open', 'plinth', 'storey_band',
        'chimney', 'snow_guard', 'dormer', 'garage_door', 'barn_door', 'door_entry', 'canopy']
GX = 2000.0
CH = 4.6
NR = 7


def scene_grid():
    cols = 4; x = 0.0; row = 0; rowx = []
    for k, part in enumerate(GRID):
        if k % cols == 0:
            x = 0.0; row = k // cols
        cy = 0.0; cz = -row * CH
        ws = []
        for lod in range(3):
            out = Out(); w = part_instance(out, lod, part)
            build_obj(f'{part}_L{lod}', out, loc=(GX + x + lod * (max(w, 1.0) + 0.5), cy, cz))
            ws.append(max(w, 1.0) + 0.5)
        t = PRT[part]['tris']
        label(f'{part}  {t[0]}/{t[1]}/{t[2]}', (GX + x + sum(ws) / 2 - 0.25, -0.6, cz - 0.75), size=0.32)
        x += sum(ws) + 0.9
        rowx.append(x)
    me = bpy.data.meshes.new('back'); W = max(rowx) + 2
    me.from_pydata([(GX - 1.5, 0.002, -NR * CH + 1.5), (GX + W, 0.002, -NR * CH + 1.5), (GX + W, 0.002, 4.0), (GX - 1.5, 0.002, 4.0)], [], [(0, 1, 2, 3)])
    me.materials.append(BACK); ob = bpy.data.objects.new('back', me); bpy.context.scene.collection.objects.link(ob)
    return W


# ------------------------------------------------------------------ render
# ONLY: one view per process (A..F, G = parts grid, 'compose' = stitch the saved views), '' = everything in one process
OXB, OXC = 120.0, 240.0
need = lambda keys: ONLY in ('', 'count') or ONLY in keys
if need('ADE'):
    scene_chalet(0.0); ground('gA', -40, 40, -40, 40)
if need('BF'):
    scene_hotel(OXB); ground('gB', OXB - 50, OXB + 50, -50, 50)
if need('C'):
    scene_farm(OXC); ground('gC', OXC - 50, OXC + 50, -50, 50)
GW = scene_grid() if need('G') and ONLY != 'count' else 0

sc = bpy.context.scene
sc.render.engine = 'BLENDER_EEVEE'
try:
    sc.eevee.taa_render_samples = 16
except Exception:
    pass
try:
    sc.view_settings.view_transform = 'Khronos PBR Neutral'
except Exception:
    pass
sc.view_settings.exposure = math.log2(1.15)
w = bpy.data.worlds.new('w'); sc.world = w
bg = w.node_tree.nodes.get('Background'); bg.inputs['Color'].default_value = (0.36, 0.42, 0.56, 1); bg.inputs['Strength'].default_value = 0.55
sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 2.6; sun.angle = math.radians(1.5); sun.color = (1.0, 0.97, 0.92)
so = bpy.data.objects.new('sun', sun); so.rotation_euler = (math.radians(48), 0, math.radians(-38)); sc.collection.objects.link(so)
cam = bpy.data.cameras.new('cam'); co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co); sc.camera = co


def look(pos, target, lens=35, ortho=None):
    co.location = pos
    d = Vector(target) - Vector(pos); co.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    if ortho:
        cam.type = 'ORTHO'; cam.ortho_scale = ortho
    else:
        cam.type = 'PERSP'; cam.lens = lens
    cam.clip_end = 2000


def shoot(path, rx, ry):
    sc.render.resolution_x = int(rx * SCALE); sc.render.resolution_y = int(ry * SCALE); sc.render.resolution_percentage = 100
    sc.render.filepath = path; bpy.ops.render.render(write_still=True)


tmp = os.path.splitext(OUTPNG)[0]
V = [('A', (13.0, -23.0, 5.0), (-0.9, 0.0, 4.6), 30),                       # chalet: gable front + balcony side
     ('B', (OXB - 18.0, -40.0, 7.0), (OXB + 1.0, 0.0, 8.5), 30),           # hotel block
     ('C', (OXC - 24.0, -24.0, 4.0), (OXC - 2.0, 0.0, 3.6), 26),           # farmhouse with barn
     ('D', (-2.6, -11.5, 4.4), (0.6, -6.2, 3.9), 28),                       # close-up: balcony, shutters, windows
     ('E', (-7.6, -10.6, 4.6), (-3.6, -6.0, 6.9), 30),                      # close-up: purlins, brackets, gable board (from below)
     ('F', (OXB + 6.0, -16.0, 4.5), (OXB + 2.0, -6.5, 6.0), 26)]           # hotel balconies close
if ONLY:
    V = [v for v in V if v[0] == ONLY]
for k, pos, tgt, lens in V:
    look(pos, tgt, lens=lens); shoot(tmp + f'_{k}.png', 640, 420)
if GW:
    gz = (3.3 - (NR - 1) * CH - 0.85) / 2
    look((GX + GW / 2 - 1.0, -60, gz), (GX + GW / 2 - 1.0, 0, gz), ortho=GW + 1.0)
    shoot(tmp + '_parts.png', 1920, int(1920 * (NR * CH + 0.4) / (GW + 1.0)) + 1)


def load(p):
    im = bpy.data.images.load(p); return np.array(im.pixels[:], np.float32).reshape(im.size[1], im.size[0], 4)


if ONLY in ('', 'compose'):
    r1 = np.concatenate([load(tmp + f'_{k}.png') for k in ('A', 'B', 'C')], axis=1)
    r2 = np.concatenate([load(tmp + f'_{k}.png') for k in ('D', 'E', 'F')], axis=1)
    A = load(tmp + '_parts.png')
    if A.shape[1] != r1.shape[1]:
        A = A[:, :r1.shape[1]] if A.shape[1] > r1.shape[1] else np.concatenate([A, np.ones((A.shape[0], r1.shape[1] - A.shape[1], 4), np.float32)], 1)
    sheet = np.concatenate([A, r2, r1], axis=0)   # pixel rows bottom-up: buildings on top, parts at the bottom
    img_ = bpy.data.images.new('sheet', sheet.shape[1], sheet.shape[0], alpha=False)
    img_.pixels.foreach_set(sheet.ravel()); img_.filepath_raw = OUTPNG; img_.file_format = 'PNG'; img_.save()
    print('SHEET', OUTPNG, flush=True)
