"""Review sheet of the Swiss street furniture kit: imports street_lod{0,1,2}.glb, places parts with the STREET_CONTRACT
rules (a Python twin of what the roads layer will do: point parts by yaw, run parts tiled and bent along a polyline,
slice / scale per axis), renders with Eevee in the app's light balance (STYLE.md: palette x detail / texMean x AO, sign
faces from the atlas, sun : blue shade fill, Khronos Neutral, exposure 1.15; no haze).

  top: A village street (bus stop, crossing, lamps, fountain), B mountain road (delineators, guardrail, snow poles,
       hiking signpost), C junction (signals, stop sign, mirror);  middle: close-ups D (signs), E (bus stop), F (hiking);
  bottom: every part at LOD0 / LOD1 / LOD2 with triangle counts (G1 small parts, G2 large parts).

One view per process (laptop limits):
  blender.exe --background --factory-startup --gpu-backend opengl --python render_street_sheet.py -- <kit> <out_png> <scale> <view>
  view: A B C D E F G1 G2, or 'compose' to stitch the saved views into <out_png>.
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
KIT = os.path.abspath(argv[0]) if argv else os.path.normpath(os.path.join(HERE, '..', '..', 'data', 'kit', 'street'))
OUTPNG = os.path.abspath(argv[1]) if len(argv) > 1 else os.path.join(KIT, 'street_sheet.png')
SCALE = float(argv[2]) if len(argv) > 2 else 1.0
ONLY = argv[3] if len(argv) > 3 else 'compose'
KJ = json.load(open(os.path.join(KIT, 'kit.json'), encoding='utf-8'))
AJ = json.load(open(os.path.join(KIT, 'tex', 'atlas.json'), encoding='utf-8'))
PRT = KJ['parts']; PAL = KJ['palette']; MD = KJ['materials']
tmp = os.path.splitext(OUTPNG)[0]


def load(p):
    im = bpy.data.images.load(p); return np.array(im.pixels[:], np.float32).reshape(im.size[1], im.size[0], 4)


if ONLY == 'compose':
    def row(keys, w=1920):
        ims = [load(tmp + f'_{k}.png') for k in keys]
        return np.concatenate(ims, axis=1)
    rows = [row(['A', 'B', 'C']), row(['D', 'E', 'F'])] + [load(tmp + f'_{g}.png') for g in ('G1', 'G2', 'G3', 'G4')]
    W = max(r.shape[1] for r in rows)
    rows = [np.concatenate([r, np.ones((r.shape[0], W - r.shape[1], 4), np.float32)], 1) if r.shape[1] < W else r for r in rows]
    sheet = np.concatenate(rows[::-1], axis=0)   # pixel rows bottom-up: scenes on top
    img_ = bpy.data.images.new('sheet', sheet.shape[1], sheet.shape[0], alpha=False)
    img_.pixels.foreach_set(sheet.ravel()); img_.filepath_raw = OUTPNG; img_.file_format = 'PNG'; img_.save()
    print('SHEET', OUTPNG, sheet.shape, flush=True)
    sys.exit(0)

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)


def hexlin(h):
    h = h.lstrip('#'); return tuple((int(h[i:i + 2], 16) / 255.0) ** 2.2 for i in (0, 2, 4))


# ------------------------------------------------------------------ materials: palette x (detail / texMean) x AO; atlas faces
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
    key = (name, slot)
    if key in _MATS:
        return _MATS[key]
    info = MD[name]; slot = slot or info['slot']
    m = bpy.data.materials.new(f'K_{name}_{slot}')
    nt = m.node_tree; N = nt.nodes; Lk = nt.links
    bsdf = N.get('Principled BSDF')
    bsdf.inputs['Metallic'].default_value = info['metallic'] * 0.5; bsdf.inputs['Roughness'].default_value = max(0.3, info['roughness'])
    try:
        bsdf.inputs['Specular IOR Level'].default_value = 0.25
    except KeyError:
        pass
    ao = N.new('ShaderNodeVertexColor'); ao.layer_name = 'AO'
    uv = N.new('ShaderNodeUVMap'); uv.uv_map = 'UVMap'
    if name == 'face':
        im = N.new('ShaderNodeTexImage'); im.image = img('tex/signs_atlas.png'); im.interpolation = 'Linear'
        Lk.new(uv.outputs['UV'], im.inputs['Vector']); cur = im.outputs['Color']
    else:
        mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / info['tile'], 1 / info['tile'], 1)
        Lk.new(uv.outputs['UV'], mp.inputs['Vector'])
        base = N.new('ShaderNodeRGB'); base.outputs[0].default_value = (*hexlin(PAL[slot]), 1); cur = base.outputs[0]
        if info.get('detail') and info.get('texMean'):
            im = N.new('ShaderNodeTexImage'); im.image = img(info['detail']); Lk.new(mp.outputs['Vector'], im.inputs['Vector'])
            div = N.new('ShaderNodeMix'); div.data_type = 'RGBA'; div.blend_type = 'MULTIPLY'; div.inputs['Factor'].default_value = 1
            sc = N.new('ShaderNodeMath'); sc.operation = 'DIVIDE'; sc.inputs[1].default_value = info['texMean']
            bw = N.new('ShaderNodeRGBToBW'); Lk.new(im.outputs['Color'], bw.inputs[0]); Lk.new(bw.outputs[0], sc.inputs[0])
            Lk.new(cur, div.inputs[6]); Lk.new(sc.outputs[0], div.inputs[7]); cur = div.outputs[2]
    mul = N.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1
    Lk.new(cur, mul.inputs[6]); Lk.new(ao.outputs['Color'], mul.inputs[7])
    Lk.new(mul.outputs[2], bsdf.inputs['Base Color'])
    if name == 'glass':
        bsdf.inputs['Alpha'].default_value = info.get('opacity', 0.25); bsdf.inputs['Roughness'].default_value = 0.05
        try:
            m.surface_render_method = 'BLENDED'
        except Exception:
            pass
    if name in ('lamp', 'lens_r', 'lens_y', 'lens_g', 'refl'):
        try:
            bsdf.inputs['Emission Color'].default_value = (*hexlin(PAL[slot]), 1)
            bsdf.inputs['Emission Strength'].default_value = {'lamp': 0.6, 'refl': 0.15}.get(name, 0.25 if name != 'lens_r' else 1.2)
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


FLAT = {'grass': flat_mat('grass', hexlin('#5e7a35')), 'asph': flat_mat('asph', hexlin('#56575a')),
        'pave': flat_mat('pave', hexlin('#a39f96')), 'label': flat_mat('label', (0.02, 0.02, 0.02)),
        'back': flat_mat('back', hexlin('#c9c6bd')), 'plaster': flat_mat('plaster', hexlin('#e2ded4')),
        'plaster2': flat_mat('plaster2', hexlin('#e0d6be')), 'woodwall': flat_mat('woodwall', hexlin('#684c34')),
        'roofm': flat_mat('roofm', hexlin('#606062')), 'yline': flat_mat('yline', hexlin('#e8b400'), 0.6),
        'wline': flat_mat('wline', hexlin('#e8e8e2'), 0.6), 'rock': flat_mat('rock', hexlin('#8d8a80')),
        'window': flat_mat('window', hexlin('#1c2024'), 0.3)}

# ------------------------------------------------------------------ load modules: SRC[lod][part.node]
SRC = [{} for _ in range(3)]
for lod in range(3):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(KIT, f'street_lod{lod}.glb'))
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


# ------------------------------------------------------------------ STREET_CONTRACT placement (Python twin)
class Out:
    def __init__(self):
        self.v = []; self.f = []


AXI = {'f': 0, 'a': 0, 's': 1, 'h': 2}


def ax_map(x, sp, prm):
    m = sp.get('mode', 'fixed')
    if m == 'scale':
        P = prm.get(sp['param'], sp['default']); return x * P / sp['default']
    if m == 'slice':
        P = prm.get(sp['param'], sp['default']); D = sp['default']; o = sp.get('origin', 'min')
        s0, s1 = {'min': (0.0, P - D), 'centre': (-(P - D) / 2, (P - D) / 2), 'max': (-(P - D), 0.0)}[o]
        lo, hi = sp['lo'], sp['hi']
        if x <= lo:
            return x + s0
        if x >= hi:
            return x + s1
        return x + s0 + (s1 - s0) * (x - lo) / (hi - lo)
    return x


def deform(co, part, prm):
    sp = PRT[part]; out = co.copy()
    for k in ('f', 'a', 's', 'h'):
        if k in sp and sp[k].get('mode') in ('scale', 'slice'):
            i = AXI[k]; out[:, i] = [ax_map(x, sp[k], prm) for x in co[:, i]]
    return out


def emit(out, src, pts, flip=False):
    co, polys, mi, ao, uv = src
    o = len(out.v); out.v += [tuple(p) for p in pts]
    for p, m, a, u in zip(polys, mi, ao, uv):
        if flip:
            out.f.append(([o + i for i in p[::-1]], m, a[::-1], u[::-1]))
        else:
            out.f.append(([o + i for i in p], m, a, u))


def nodes_of(part, lod):
    return [k for k in SRC[lod] if k.split('.')[0] == part]


def face_remap(src, co, cellname, hmin=None):
    """dynamic-text plates: planar UVs over the (deformed) face polygons into an atlas cell (kit.json attach.face.uv)"""
    co0, polys, mi, ao, uv = src
    fi = [i for i, m in enumerate(mi) if m == 'face' and (hmin is None or co[polys[i], 2].mean() > hmin)]
    if not fi:
        return src
    vs = sorted({v for i in fi for v in polys[i]})
    P = co[vs]; s0, s1 = P[:, 1].min(), P[:, 1].max(); h0, h1 = P[:, 2].min(), P[:, 2].max(); fmax = P[:, 0].max()
    x0, y0, w, h = AJ['cells'][cellname]; N = AJ['size']
    uv = list(uv)
    for i in fi:
        back = co[polys[i][0], 0] < fmax - 0.004
        uu = []
        for v in polys[i]:
            u = (co[v, 1] - s0) / max(s1 - s0, 1e-6); u = 1 - u if back else u
            vv = (co[v, 2] - h0) / max(h1 - h0, 1e-6)
            uu.append(((x0 + u * w) / N, (y0 + vv * h) / N))
        uv[i] = uu
    return (co0, polys, mi, ao, uv)


def place(out, lod, part, O, yaw, prm=None, nodes=None):
    """point part: world = O + Rz(yaw) (f, s, h); prm['face'] = atlas cell for a dynamic-text plate"""
    prm = prm or {}; c, s = math.cos(yaw), math.sin(yaw)
    if prm.get('face') and 'L' not in prm and prm['face'] in AJ.get('samples', {}):
        L = AJ['samples'][prm['face']].get('L')
        if L and PRT[part].get('s', {}).get('mode') == 'slice':
            prm = dict(prm, L=L)
    if prm.get('face') and 'L' not in prm and prm['face'] in AJ.get('presets', {}):
        prm = dict(prm, L=AJ['presets'][prm['face']]['L'])
    for key in nodes_of(part, lod):
        if nodes and key.split('.')[1] not in nodes:
            continue
        co = deform(SRC[lod][key][0], part, prm)
        src = face_remap(SRC[lod][key], co, prm['face'], prm.get('faceMinH')) if prm.get('face') else SRC[lod][key]
        pts = np.stack([O[0] + co[:, 0] * c - co[:, 1] * s, O[1] + co[:, 0] * s + co[:, 1] * c, O[2] + co[:, 2]], 1)
        emit(out, src, pts)


class Path:
    def __init__(self, pts):
        self.p = np.asarray(pts, float)
        d = np.diff(self.p, axis=0); self.L = np.hypot(d[:, 0], d[:, 1]); self.cum = np.concatenate([[0], np.cumsum(self.L)])
        self.S = self.cum[-1]

    def at(self, t):
        i = int(np.clip(np.searchsorted(self.cum, t) - 1, 0, len(self.L) - 1))
        tg = (self.p[i + 1] - self.p[i]) / self.L[i]
        q = self.p[i] + tg * (t - self.cum[i])
        return q, np.array([-tg[1], tg[0]])    # point, left normal


def place_run(out, lod, part, path, zf, prm=None, t0=0.0, t1=None, single=False, mirror=False, dh=0.0):
    """run part along path from arc t0 to t1: tile copies (or one 'single' copy at t0 / mirrored ending at t1)"""
    prm = prm or {}; sp = PRT[part]['a']; t1 = path.S if t1 is None else t1; S = t1 - t0
    if single or sp.get('mode') != 'tile':
        copies = [(t0 if not mirror else t1, None)]
    else:
        L = sp['L']; n = max(1, round(S / L)); l = S / n
        if l < sp['min'] and n > 1:
            n -= 1
        elif l > sp['max']:
            n += 1
        l = S / n; copies = [(t0 + i * l, l) for i in range(n)]
    for key in nodes_of(part, lod):
        co0 = deform(SRC[lod][key][0], part, prm)
        for start, l in copies:
            a = co0[:, 0].copy()
            if l is not None:
                lo, L = sp['lo'], sp['L']
                a = np.where(a <= lo, a, lo + (a - lo) * (l - lo) / (L - lo))
            t = start - a if mirror else start + a
            pts = []
            for k in range(len(co0)):
                q, nrm = path.at(t[k])
                if mirror:
                    nrm = nrm   # mirrored about the normal plane: s keeps its side (traffic side)
                x, y = q + nrm * co0[k, 1]
                pts.append((x, y, zf(x, y) + co0[k, 2] + dh))
            emit(out, SRC[lod][key], pts, flip=mirror)


def build_obj(name, out, loc=(0, 0, 0)):
    if not out.f:
        return None
    me = bpy.data.meshes.new(name)
    me.from_pydata(out.v, [], [f[0] for f in out.f])
    keys = sorted({f[1] for f in out.f})
    for k in keys:
        me.materials.append(kit_mat(k) if k in MD else FLAT.get(k, FLAT['back']))
    me.polygons.foreach_set('material_index', [keys.index(f[1]) for f in out.f])
    ca = me.color_attributes.new('AO', 'FLOAT_COLOR', 'CORNER'); uvl = me.uv_layers.new(name='UVMap')
    aov = []; uvv = []
    for f in out.f:
        aov += f[2]; uvv += f[3]
    cols = np.ones((len(aov), 4), np.float32); cols[:, 0] = cols[:, 1] = cols[:, 2] = aov
    ca.data.foreach_set('color', cols.ravel()); uvl.data.foreach_set('uv', np.array(uvv, np.float32).ravel())
    ob = bpy.data.objects.new(name, me); ob.location = loc
    bpy.context.scene.collection.objects.link(ob)
    return ob


# ------------------------------------------------------------------ backdrop helpers (plain surfaces in palette colours)
class Body:
    def __init__(self):
        self.out = Out()

    def quad(self, pts, mat, ao=None):
        o = len(self.out.v); self.out.v += [tuple(p) for p in pts]
        self.out.f.append((list(range(o, o + len(pts))), mat, ao or [1.0] * len(pts), [(p[0], p[2]) for p in pts]))

    def box(self, x0, x1, y0, y1, z0, z1, mat, top=None):
        P = lambda x, y, z: (x, y, z)
        self.quad([P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1)], mat, [0.7, 0.7, 1, 1])
        self.quad([P(x1, y1, z0), P(x0, y1, z0), P(x0, y1, z1), P(x1, y1, z1)], mat, [0.7, 0.7, 1, 1])
        self.quad([P(x0, y1, z0), P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1)], mat, [0.7, 0.7, 1, 1])
        self.quad([P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], mat, [0.7, 0.7, 1, 1])
        self.quad([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], top or mat)


def house(B, x0, x1, y0, y1, z0, E, ridge='x', wood_from=None, mat='plaster'):
    """plain house: walls to eave E, gable roof with 0.8 m overhang, a few dark windows"""
    if wood_from:
        B.box(x0, x1, y0, y1, z0, z0 + wood_from, mat); B.box(x0, x1, y0, y1, z0 + wood_from, z0 + E, 'woodwall')
    else:
        B.box(x0, x1, y0, y1, z0, z0 + E, mat)
    ov = 0.8; Ht = z0 + E + (min(x1 - x0, y1 - y0) / 2) * 0.55
    if ridge == 'x':
        ym = (y0 + y1) / 2
        B.quad([(x0 - ov, y0 - ov, z0 + E - 0.4), (x1 + ov, y0 - ov, z0 + E - 0.4), (x1 + ov, ym, Ht), (x0 - ov, ym, Ht)], 'roofm')
        B.quad([(x1 + ov, y1 + ov, z0 + E - 0.4), (x0 - ov, y1 + ov, z0 + E - 0.4), (x0 - ov, ym, Ht), (x1 + ov, ym, Ht)], 'roofm')
        for x in (x0, x1):
            B.quad([(x, y0, z0 + E), (x, y1, z0 + E), (x, ym, Ht)], 'woodwall' if wood_from else mat)
    else:
        xm = (x0 + x1) / 2
        B.quad([(x0 - ov, y1 + ov, z0 + E - 0.4), (x0 - ov, y0 - ov, z0 + E - 0.4), (xm, y0 - ov, Ht), (xm, y1 + ov, Ht)], 'roofm')
        B.quad([(x1 + ov, y0 - ov, z0 + E - 0.4), (x1 + ov, y1 + ov, z0 + E - 0.4), (xm, y1 + ov, Ht), (xm, y0 - ov, Ht)], 'roofm')
        for y in (y0, y1):
            B.quad([(x0, y, z0 + E), (x1, y, z0 + E), (xm, y, Ht)], 'woodwall' if wood_from else mat)
    for fl in range(int(E // 2.8)):
        z = z0 + 1.0 + fl * 2.8
        for x in np.arange(x0 + 1.2, x1 - 1.0, 2.6):
            for y, d in ((y0, -0.01), (y1, 0.01)):
                B.quad([(x, y + d, z), (x + 1.0, y + d, z), (x + 1.0, y + d, z + 1.3), (x, y + d, z + 1.3)], 'window')


def ground(B, x0, x1, y0, y1, zf, mat='grass', step=2.0):
    xs = np.arange(x0, x1 + 1e-6, step); ys = np.arange(y0, y1 + 1e-6, step)
    for i in range(len(xs) - 1):
        for j in range(len(ys) - 1):
            pts = [(xs[i], ys[j]), (xs[i + 1], ys[j]), (xs[i + 1], ys[j + 1]), (xs[i], ys[j + 1])]
            B.quad([(x, y, zf(x, y)) for x, y in pts], mat)


def strip(B, path, w0, w1, zf, mat, dz=0.0, step=1.0):
    """ribbon between lateral offsets w0..w1 (left normal) along a path"""
    ts = np.arange(0, path.S + 1e-6, step)
    if ts[-1] < path.S:
        ts = np.append(ts, path.S)
    for k in range(len(ts) - 1):
        pts = []
        for t, w in ((ts[k], w0), (ts[k + 1], w0), (ts[k + 1], w1), (ts[k], w1)):
            q, n = path.at(t); x, y = q + n * w; pts.append((x, y, zf(x, y) + dz))
        B.quad(pts, mat)


def flat0(x, y):
    return 0.0


# ================================================================== scene A: village street
def scene_A(OX=0.0):
    B = Body(); out = Out(); L0 = 0
    z = flat0
    B.quad([(OX - 40, -3.25, 0), (OX + 40, -3.25, 0), (OX + 40, 3.25, 0), (OX - 40, 3.25, 0)], 'asph')
    for y0, y1 in ((-7.5, -3.25), (3.25, 7.5)):
        B.quad([(OX - 40, y0, 0.12), (OX + 40, y0, 0.12), (OX + 40, y1, 0.12), (OX - 40, y1, 0.12)], 'pave')
    B.quad([(OX - 8, 7.5, 0.12), (OX + 20, 7.5, 0.12), (OX + 20, 18, 0.12), (OX - 8, 18, 0.12)], 'pave')   # square
    for x0 in np.arange(OX - 40, OX + 40, 6.0):   # centre line dashes
        B.quad([(x0, -0.06, 0.005), (x0 + 3, -0.06, 0.005), (x0 + 3, 0.06, 0.005), (x0, 0.06, 0.005)], 'wline')
    for k in range(6):   # Swiss yellow zebra: bars along the road, 0.5 m wide
        y = -3.0 + k * 1.05
        B.quad([(OX + 2, y, 0.006), (OX + 6, y, 0.006), (OX + 6, y + 0.5, 0.006), (OX + 2, y + 0.5, 0.006)], 'yline')
    house(B, OX - 34, OX - 22, -17, -7.6, 0.12, 6.5, 'x', wood_from=3.0)
    house(B, OX - 20, OX - 5, -16, -7.6, 0.12, 8.0, 'x', mat='plaster2')
    house(B, OX - 3, OX + 12, -16, -7.6, 0.12, 6.0, 'x', wood_from=2.8)
    house(B, OX + 14, OX + 30, -17, -7.6, 0.12, 8.5, 'x')
    house(B, OX - 30, OX - 10, 7.6, 16, 0.12, 7.0, 'x', mat='plaster2')
    house(B, OX + 21, OX + 34, 7.6, 17, 0.12, 6.5, 'y', wood_from=3.0)
    # kerbs: right edge (y = -3.25) runs +x; left edge runs -x (traffic on +s)
    for path in (Path([(OX - 40, -3.25), (OX + 40, -3.25)]), Path([(OX + 40, 3.25), (OX - 40, 3.25)])):
        place_run(out, L0, 'kerb_granite', path, flat0)
    # lamps (right side, head over the road), span-wire lamp across the street at the west end
    for x in (-24, -4, 16, 34):
        place(out, L0, 'lamp_village', (OX + x, -3.65, 0.12), math.pi)
    # street name + business arrows on the lamp at the square corner (pole r 0.054: plates sit 0.024 further out)
    lx, ly = OX + 16, -3.65
    place(out, L0, 'streetname_blue', (lx, ly + 0.024, 0.12 + 2.95), math.pi / 2, {'face': 'smp_st_blue'})
    place(out, L0, 'business_white_R', (lx + 0.024, ly, 0.12 + 2.62), math.pi, {'face': 'smp_biz_a'})
    place(out, L0, 'business_white_R', (lx + 0.024, ly, 0.12 + 2.36), math.pi, {'face': 'smp_biz_b'})
    place(out, L0, 'hydrant_classic', (OX - 6.0, -3.75, 0.12), math.pi / 2)
    place(out, L0, 'hydrant_dark', (OX + 24.0, 3.75, 0.12), -math.pi / 2)
    wire = Path([(OX - 17, -7.6), (OX - 17, 7.6)])
    place_run(out, L0, 'span_wire', wire, lambda x, y: 6.4, {'L': wire.S}, single=True)
    place(out, L0, 'lamp_span', (OX - 17, 0.0, 6.15), 0.0)
    # bus stop (right side, faces approaching +x traffic: yaw pi) with a glass shelter behind
    place(out, L0, 'bus_stop', (OX - 10.5, -3.7, 0.12), math.pi, {'face': 'smp_busstop', 'faceMinH': 2.0})
    place(out, L0, 'shelter_glass', (OX - 14.5, -4.3, 0.12), math.pi)
    # crossing: 4.11 on both sides before the zebra
    for (x, y, yaw) in ((OX + 1.0, -3.75, math.pi), (OX + 7.0, 3.75, 0.0)):
        place(out, L0, 'sign_post', (x, y, 0.12), yaw, {'H': 2.75})
        place(out, L0, 'sign_crossing', (x, y, 0.12 + 2.35), yaw)
    place(out, L0, 'sign_post', (OX - 30, -3.75, 0.12), math.pi, {'H': 2.9})
    place(out, L0, 'sign_zone30', (OX - 30, -3.75, 0.12 + 2.35), math.pi)
    # square: fountain, bench, bin, flag, bollards
    place(out, L0, 'fountain_stone', (OX + 3.0, 11.5, 0.12), 0.0)
    place(out, L0, 'bench', (OX + 3.0, 14.6, 0.12), -math.pi / 2)
    place(out, L0, 'bin_steel', (OX + 0.7, 14.8, 0.12), -math.pi / 2)
    place(out, L0, 'vote_sign', (OX + 12.0, 9.0, 0.12), -math.pi / 2 - 0.5)
    place(out, L0, 'bin_steel_slim', (OX - 9.0, -3.9, 0.12), math.pi / 2)
    place(out, L0, 'flagpole', (OX + 9.0, 14.5, 0.12), math.radians(-20))
    for x in np.arange(-7.0, 20.5, 1.6):
        place(out, L0, 'bollard_steel', (OX + x, 7.3, 0.12), 0.0)
    place(out, L0, 'letterbox', (OX + 14.5, 7.1, 0.12), -math.pi / 2)
    place(out, L0, 'letterbox_tall', (OX - 6.0, 7.2, 0.12), -math.pi / 2)
    place(out, L0, 'robidog', (OX - 18, 7.2, 0.12), -math.pi / 2)
    place(out, L0, 'bench', (OX - 23, 7.0, 0.12), -math.pi / 2)
    ground(B, OX - 60, OX + 60, -40, 40, lambda x, y: -0.02, step=40)
    build_obj('A_body', B.out); build_obj('A_kit', out)


# ================================================================== scene B: mountain road (bend, slope)
CB = (140.0, 34.0); RB = 30.0; HW = 2.75


def zB(x, y):
    r = math.hypot(x - CB[0], y - CB[1]); ang = math.atan2(y - CB[1], x - CB[0])
    road = 0.06 * (ang + math.pi / 2) * RB
    if r < RB - HW - 0.6:
        return road + (RB - HW - 0.6 - r) * 0.55 + 0.05
    if r > RB + HW + 0.6:
        return road - (r - RB - HW - 0.6) * 0.75 - 0.05
    return road


def arcpath(r, a0, a1, n=60):
    return Path([(CB[0] + r * math.cos(a), CB[1] + r * math.sin(a)) for a in np.linspace(a0, a1, n)])


def scene_B():
    B = Body(); out = Out(); L0 = 0
    a0, a1 = math.radians(-165), math.radians(-15)
    ground(B, CB[0] - 50, CB[0] + 50, CB[1] - 70, CB[1] + 10, zB, step=1.0)
    centre = arcpath(RB, a0, a1)
    strip(B, centre, -HW, HW, zB, 'asph', dz=0.03)
    strip(B, centre, -HW + 0.2, -HW + 0.32, zB, 'wline', dz=0.04)     # edge lines
    strip(B, centre, HW - 0.32, HW - 0.2, zB, 'wline', dz=0.04)
    # outside of the bend (r > RB, the drop): guardrail run, direction = driving direction on that side
    # path at r = RB + HW + 0.45 running from a1 back to a0? Left normal of a ccw arc points to the centre (road): +s = traffic ok
    g = arcpath(RB + HW + 0.30, math.radians(-140), math.radians(-40))
    place_run(out, L0, 'guardrail_end', g, zB, single=True, t0=0.0)
    place_run(out, L0, 'guardrail', g, zB, t0=4.0, t1=g.S - 4.0)
    place_run(out, L0, 'guardrail_end', g, zB, single=True, t1=g.S, mirror=True)
    t = 4.0
    while t < g.S - 4.0:     # reflector caps on every 4th post
        q, n = g.at(t + 0.05); x, y = q + n * 0.03
        tg = np.array([n[1], -n[0]])
        place(out, L0, 'delineator_rail', (x, y, zB(x, y) + 0.74), math.atan2(-tg[1], -tg[0]))
        t += 8.0
    # old guard stones beyond the rail (older section)
    w = arcpath(RB + HW + 0.35, math.radians(-38), math.radians(-17))
    tt = 0.0
    while tt <= w.S:
        q, n = w.at(tt); place(out, L0, 'wehrstein', (q[0], q[1], zB(*q)), math.atan2(n[1], n[0])); tt += 2.6
    # inside edge: delineators every 12 m, snow poles behind them and between
    ins = arcpath(RB - HW - 0.5, a1, a0)   # runs clockwise: driving direction on the inner lane
    tt = 3.0; k = 0
    while tt < ins.S - 2:
        q, n = ins.at(tt); tg = (ins.at(tt + 0.1)[0] - q); tg /= np.linalg.norm(tg)
        yaw = math.atan2(-tg[1], -tg[0])
        place(out, L0, 'delineator', (q[0], q[1], zB(*q)), yaw)
        x, y = q - n * 0.18
        place(out, L0, 'snow_pole', (x, y, zB(x, y)), yaw, {'H': 2.5})
        tt += 12.0; k += 1
    # hiking signpost at the trail junction, arrows along three trails
    hp = (CB[0] + (RB - HW - 2.2) * math.cos(math.radians(-100)), CB[1] + (RB - HW - 2.2) * math.sin(math.radians(-100)))
    zh = zB(*hp)
    place(out, L0, 'hike_post', (hp[0], hp[1], zh), math.radians(-60))
    for i, (part, yaw) in enumerate((('hike_arrow', math.radians(160)), ('hike_arrow_mtn', math.radians(75)), ('hike_arrow_alp', math.radians(40)), ('hike_arrow', math.radians(-15)))):
        place(out, L0, part, (hp[0], hp[1], zh + 2.43 - i * 0.17), yaw)
    # wooden fountain and alp bench by the trail, Schraeghag fence along the meadow above
    fp = (hp[0] + 4.5, hp[1] + 5.0)
    place(out, L0, 'fountain_wood', (fp[0], fp[1], zB(*fp) - 0.05), math.radians(10))
    bp = (hp[0] - 3.5, hp[1] + 3.0); place(out, L0, 'bench_alp', (bp[0], bp[1], zB(*bp)), math.radians(-80))
    fence = arcpath(RB - HW - 7.5, math.radians(-160), math.radians(-112))
    place_run(out, L0, 'fence_diag', fence, zB)
    fence2 = arcpath(RB - HW - 7.5, math.radians(-88), math.radians(-30))
    place_run(out, L0, 'fence_rail', fence2, zB)
    # cattle grid across the road at the east end (run across the width), gate beside it
    ag = math.radians(-24); c = np.array([CB[0] + RB * math.cos(ag), CB[1] + RB * math.sin(ag)]); rad = np.array([math.cos(ag), math.sin(ag)])
    cg = Path([c - rad * HW, c + rad * HW])
    place_run(out, L0, 'cattle_grid', cg, zB, dh=0.03)
    gate = Path([c - rad * (HW + 7.6), c - rad * (HW + 4.3)])
    place_run(out, L0, 'gate_wood', gate, zB, single=True, prm={'w': gate.S})
    # rural bus stop with a timber shelter on the inside of the bend, wooden lamp
    sp = (CB[0] + (RB - HW - 0.7) * math.cos(math.radians(-128)), CB[1] + (RB - HW - 0.7) * math.sin(math.radians(-128)))
    tg = np.array([math.sin(math.radians(-128)), -math.cos(math.radians(-128))])   # clockwise tangent
    yaw = math.atan2(-tg[1], -tg[0])
    place(out, L0, 'bus_stop', (sp[0], sp[1], zB(*sp)), yaw, {'face': 'smp_busstop', 'faceMinH': 2.0})
    shp = (CB[0] + (RB - HW - 1.0) * math.cos(math.radians(-136)), CB[1] + (RB - HW - 1.0) * math.sin(math.radians(-136)))
    place(out, L0, 'shelter_wood', (shp[0], shp[1], zB(*shp)), yaw - math.radians(8))
    lp = (CB[0] + (RB - HW - 0.8) * math.cos(math.radians(-150)), CB[1] + (RB - HW - 0.8) * math.sin(math.radians(-150)))
    place(out, L0, 'lamp_wood', (lp[0], lp[1], zB(*lp)), yaw)
    # robidog at the trail start, the farmers' litter sign on the meadow side
    rp = (hp[0] + 1.6, hp[1] + 1.4); place(out, L0, 'robidog', (rp[0], rp[1], zB(*rp)), math.radians(-100))
    la = math.radians(-60); lq = (CB[0] + (RB + HW + 2.2) * math.cos(la), CB[1] + (RB + HW + 2.2) * math.sin(la))
    place(out, L0, 'litter_sign', (lq[0], lq[1], zB(*lq) - 0.1), la + math.pi + 0.35)
    # a chalet uphill
    hx, hy = CB[0] - 2, CB[1] - 12
    house(B, hx - 6, hx + 6, hy - 4, hy + 4, zB(hx, hy) - 0.5, 5.5, 'y', wood_from=2.6)
    build_obj('B_body', B.out); build_obj('B_kit', out)


# ================================================================== scene C: junction with signals, stop sign, mirror
def scene_C(OX=280.0):
    B = Body(); out = Out(); L0 = 0
    B.quad([(OX - 45, -3.5, 0), (OX + 45, -3.5, 0), (OX + 45, 3.5, 0), (OX - 45, 3.5, 0)], 'asph')
    B.quad([(OX - 3.0, 3.5, 0), (OX + 3.0, 3.5, 0), (OX + 3.0, 40, 0), (OX - 3.0, 40, 0)], 'asph')       # side road N
    B.quad([(OX + 14.0, -16, 0), (OX + 17.0, -16, 0), (OX + 17.0, -3.5, 0), (OX + 14.0, -3.5, 0)], 'asph')   # lane S
    for (x0, x1, y0, y1) in ((-45, -3.0, 3.5, 6.0), (3.0, 45, 3.5, 6.0), (-45, 14.0, -6.0, -3.5), (17.0, 45, -6.0, -3.5),
                             (-5.5, -3.0, 6.0, 40), (3.0, 5.5, 6.0, 40)):
        B.quad([(OX + x0, y0, 0.12), (OX + x1, y0, 0.12), (OX + x1, y1, 0.12), (OX + x0, y1, 0.12)], 'pave')
    # stop lines, centre line, refuge island east
    B.quad([(OX - 8.2, -3.3, 0.006), (OX - 7.7, -3.3, 0.006), (OX - 7.7, -0.1, 0.006), (OX - 8.2, -0.1, 0.006)], 'wline')
    B.quad([(OX + 7.7, 0.1, 0.006), (OX + 8.2, 0.1, 0.006), (OX + 8.2, 3.3, 0.006), (OX + 7.7, 3.3, 0.006)], 'wline')
    B.quad([(OX + 0.1, 8.0, 0.006), (OX + 2.8, 8.0, 0.006), (OX + 2.8, 8.5, 0.006), (OX + 0.1, 8.5, 0.006)], 'wline')
    B.quad([(OX + 14.2, -4.3, 0.006), (OX + 16.8, -4.3, 0.006), (OX + 16.8, -3.8, 0.006), (OX + 14.2, -3.8, 0.006)], 'wline')
    for x0 in np.arange(OX - 45, OX - 9, 6.0):
        B.quad([(x0, -0.06, 0.005), (x0 + 3, -0.06, 0.005), (x0 + 3, 0.06, 0.005), (x0, 0.06, 0.005)], 'wline')
    B.box(OX + 24, OX + 30, -0.9, 0.9, 0.0, 0.14, 'pave')
    for k in range(5):   # zebra on the side road
        x = OX - 2.7 + k * 1.1
        B.quad([(x, 11.0, 0.006), (x + 0.5, 11.0, 0.006), (x + 0.5, 14.5, 0.006), (x, 14.5, 0.006)], 'yline')
    house(B, OX - 30, OX - 7, 6.5, 18, 0.12, 9.0, 'x', mat='plaster2')
    house(B, OX + 7, OX + 22, 6.5, 17, 0.12, 7.0, 'y', wood_from=3.0)
    house(B, OX - 25, OX - 10, -18, -6.5, 0.12, 8.0, 'x')
    # signals: mast arm for +x traffic (right side, arm over the road), poles for the others
    place(out, L0, 'signal_mast', (OX - 9.0, -4.1, 0.12), math.pi, {'arm': 5.2})
    place(out, L0, 'signal_pole', (OX + 9.0, 4.1, 0.12), 0.0)
    place(out, L0, 'signal_pole', (OX - 3.6, 9.0, 0.12), math.pi / 2)
    place(out, L0, 'signal_pole', (OX + 3.6, -4.1, 0.12), -math.pi / 2 + math.pi)   # far-side repeater
    # lane S: STOP for traffic coming north out of the lane, mirror across the main road
    place(out, L0, 'sign_post', (OX + 17.6, -4.6, 0.12), -math.pi / 2, {'H': 2.7})
    place(out, L0, 'sign_stop', (OX + 17.6, -4.6, 0.12 + 2.3), -math.pi / 2)
    place(out, L0, 'mirror', (OX + 15.5, 4.2, 0.12), -math.pi / 2)
    # main road signs: 50 + main road, keep-right on the island, crossing box at the zebra, Ortstafel far west
    place(out, L0, 'sign_post', (OX - 24, -4.2, 0.12), math.pi, {'H': 3.2})
    place(out, L0, 'sign_mainroad', (OX - 24, -4.2, 0.12 + 2.75), math.pi)
    place(out, L0, 'sign_speed50', (OX - 24, -4.2, 0.12 + 2.0), math.pi)
    place(out, L0, 'island_post', (OX + 24.4, 0.0, 0.14), 0.0)
    place(out, L0, 'island_post', (OX + 29.6, 0.0, 0.14), math.pi)
    place(out, L0, 'crossing_box', (OX + 3.9, 12.6, 0.12), math.pi / 2)
    place(out, L0, 'sign_post', (OX - 3.9, 16.5, 0.12), -math.pi / 2, {'H': 2.6})
    place(out, L0, 'sign_oneway', (OX - 3.9, 16.5, 0.12 + 2.25), 0.0)
    place(out, L0, 'ortstafel_main', (OX - 44, -4.4, 0.12), math.pi, {'face': 'smp_ort_main'})
    place(out, L0, 'sign_post', (OX + 36, 4.2, 0.12), 0.0, {'H': 2.6})
    place(out, L0, 'sign_parking', (OX + 36, 4.2, 0.12 + 2.25), -math.pi / 2)
    for x in (-36, -16, 20, 40):
        place(out, L0, 'lamp_led', (OX + x, 4.0, 0.12), 0.0)
    # direction signs for +x traffic before the junction, advance sign further back, pedestrian signal at the zebra
    place(out, L0, 'sign_post', (OX - 14.0, -4.5, 0.12), math.pi, {'H': 3.6})
    place(out, L0, 'wegweiser_blue_R1', (OX - 14.0, -4.5, 0.12 + 3.25), math.pi, {'face': 'smp_weg_a'})
    place(out, L0, 'wegweiser_blue_L2', (OX - 14.0, -4.5, 0.12 + 2.68), math.pi, {'face': 'smp_weg_b'})
    place(out, L0, 'wegweiser_white_R1', (OX - 14.0, -4.5, 0.12 + 2.15), math.pi, {'face': 'smp_weg_c'})
    place(out, L0, 'advance_blue', (OX - 33.0, -5.6, 0.12), math.pi, {'face': 'smp_adv'})
    place(out, L0, 'signal_ped', (OX - 3.6, 10.6, 0.12), 0.0)
    for x in np.arange(-2.4, 3.0, 1.2):
        place(out, L0, 'bollard_stone', (OX + x, 40.0, 0.0), 0.0)
    ground(B, OX - 60, OX + 60, -40, 50, lambda x, y: -0.02, step=50)
    build_obj('C_body', B.out); build_obj('C_kit', out)


# ================================================================== parts grid (LOD0 / LOD1 / LOD2 + tri counts)
def label(text, loc, size=0.3, rot=(90, 0, 0)):
    cu = bpy.data.curves.new('lbl', 'FONT'); cu.body = text; cu.size = size; cu.align_x = 'CENTER'
    ob = bpy.data.objects.new('lbl', cu); ob.location = loc; ob.rotation_euler = tuple(math.radians(r) for r in rot)
    ob.data.materials.append(FLAT['label'])
    bpy.context.scene.collection.objects.link(ob); return ob


def part_instance(out, lod, part, O):
    """one demo instance at O; returns its width along x"""
    sp = PRT[part]; yaw = math.radians(-120) - math.pi   # (+ pi below): faces look toward the camera (-y), turned 30 deg
    if sp['frame'] == 'run':
        if part == 'span_wire':
            p = Path([(O[0], O[1]), (O[0] + 6.0, O[1])]); place_run(out, lod, part, p, lambda x, y: O[2] + 2.2, {'L': 6.0}, single=True); return 6.0
        if part == 'cattle_grid':
            p = Path([(O[0] + 1.2, O[1] - 1.5), (O[0] + 1.2, O[1] + 1.5)]); place_run(out, lod, part, p, lambda x, y: O[2]); return 2.4
        if part in ('guardrail_end', 'guardrail_cap', 'gate_wood'):
            L = {'guardrail_end': 4.0, 'guardrail_cap': 0.6, 'gate_wood': 3.2}[part]
            x0 = O[0] + (0.4 if part == 'guardrail_cap' else 0.0)
            p = Path([(x0 + L, O[1]), (x0 + L - 6, O[1])]); place_run(out, lod, part, p, lambda x, y: O[2], single=True, prm={'w': 3.15}); return L
        L = {'guardrail': 4.0, 'guardrail_wood': 4.0, 'kerb_granite': 2.0, 'fence_rail': 4.0, 'fence_diag': 3.0}[part]
        p = Path([(O[0] + L, O[1]), (O[0], O[1])]); place_run(out, lod, part, p, lambda x, y: O[2]); return L + (0.8 if part == 'fence_diag' else 0)
    b = sp['bounds']; w = max(b[1][0] - b[0][0], b[1][1] - b[0][1])
    if part.startswith('sign_') and part != 'sign_post':
        place(out, lod, 'sign_post', (O[0] + 0.5, O[1], O[2]), yaw + math.pi, {'H': 2.0 + sp['attach']['plate']['h'] / 2 + 0.3 + 0.1})
        place(out, lod, part, (O[0] + 0.5, O[1], O[2] + 2.0 + sp['attach']['plate']['h'] / 2), yaw + math.pi)
        return max(1.0, sp['attach']['plate']['w'] + 0.2)
    if part.startswith('hike_arrow'):
        place(out, lod, 'hike_post', (O[0] + 0.3, O[1], O[2]), math.pi / 2)
        place(out, lod, part, (O[0] + 0.3, O[1], O[2] + 2.43), math.radians(-25)); return 0.9
    if part == 'delineator_rail':
        place(out, lod, part, (O[0] + 0.2, O[1], O[2] + 0.74), yaw + math.pi)
        bpy_post = Out(); return 0.6
    if part == 'lamp_span':
        place(out, lod, part, (O[0] + 0.6, O[1], O[2] + 1.2), yaw); return 1.6
    if part == 'signal_mast':   # heads toward the camera, arm to the left
        place(out, lod, part, (O[0] + 6.0, O[1], O[2]), math.radians(-80), {'arm': 6.5}); return 6.4
    if part in DYN_SAMPLE or part.startswith(('wegweiser_', 'streetname_', 'business_')):
        fc = DYN_SAMPLE.get(part)
        prm = {'face': fc} if fc else {}
        if part.startswith('advance_'):
            place(out, lod, part, (O[0] + PRT[part]['bounds'][1][1] + 0.1, O[1], O[2]), yaw + math.pi, prm)
            return PRT[part]['bounds'][1][1] * 2 + 0.2
        L = (AJ['samples'].get(fc, {}).get('L') if fc else None) or PRT[part]['s'].get('default', 1.0)
        right = not part.endswith(('_L1', '_L2', '_L'))
        x0 = O[0] + (0.3 if right else L)
        place(out, lod, 'sign_post', (x0, O[1], O[2]), math.pi, {'H': 2.9})
        place(out, lod, part, (x0, O[1], O[2] + 2.4), math.pi, prm)
        return L + 0.5
    if part in ('lamp_led', 'lamp_wood', 'lamp_conc', 'lamp_village', 'lamp_box'):
        place(out, lod, part, (O[0] + 0.2, O[1], O[2]), math.radians(-90 - 25) + math.pi, {'arm': 4.0} if part == 'signal_mast' else None)
        return {'signal_mast': 4.4, 'lamp_led': 1.3, 'lamp_box': 0.8, 'lamp_village': 1.0}.get(part, 1.6)
    cx = -(b[0][0] + b[1][0]) / 2
    ORT = {'ortstafel_main': 'smp_ort_main', 'ortstafel_minor': 'smp_ort_minor'}
    if part in ORT:
        w = AJ['samples'][ORT[part]]['L'] + 0.1
    place(out, lod, part, (O[0] + w / 2 + 0.1, O[1], O[2]), yaw + math.pi, {'face': ORT[part]} if part in ORT else None)
    return w + 0.2


DYN_SAMPLE = {'wegweiser_blue_R1': 'smp_weg_a', 'wegweiser_blue_L2': 'smp_weg_b', 'wegweiser_white_R1': 'smp_weg_c', 'wegweiser_green_R2': 'smp_weg_d',
              'advance_blue': 'smp_adv', 'advance_white': 'smp_adv_w', 'streetname_blue': 'smp_st_blue', 'streetname_brown': 'smp_st_brown',
              'streetname_white': 'smp_st_white', 'business_white_R': 'smp_biz_a', 'business_brown_L': 'smp_biz_c', 'business_white_L': 'smp_biz_d'}
SIGN_KEYS = [p[5:] for p in PRT if p.startswith('sign_') and p != 'sign_post']
_reg = [k for k in SIGN_KEYS if PRT['sign_' + k]['attach']['plate']['ssv'].startswith(('2.', '5.'))]
GRIDS = {
    'G1': (['delineator', 'delineator_rail', 'snow_pole', 'wehrstein', 'bollard_steel', 'bollard_stone', 'island_post',
            'letterbox', 'letterbox_tall', 'hydrant_classic', 'hydrant_blue', 'hydrant_dark', 'bin_steel', 'bin_steel_slim',
            'bin', 'robidog', 'bench', 'bench_alp', 'mirror', 'crossing_box', 'sign_post',
            'hike_post', 'hike_arrow', 'hike_arrow_mtn', 'hike_arrow_alp'], 7, 4.0),
    'G2': (['sign_' + k for k in SIGN_KEYS if k not in _reg] + ['ortstafel_main', 'ortstafel_minor'], 6, 4.2),
    'G2b': (['sign_' + k for k in _reg], 6, 4.2),
    'G3': (['guardrail', 'guardrail_end', 'guardrail_cap', 'guardrail_wood', 'kerb_granite', 'fence_rail', 'fence_diag',
            'gate_wood', 'cattle_grid', 'span_wire'], 3, 3.4),
    'G4': (['bus_stop', 'bus_stop_blue', 'shelter_glass', 'shelter_wood', 'shelter_red', 'fountain_stone', 'fountain_wood', 'vote_sign', 'litter_sign',
            'lamp_led', 'lamp_village', 'lamp_box', 'lamp_wood', 'lamp_conc', 'lamp_span', 'signal_pole', 'signal_ped', 'signal_mast', 'flagpole'], 5, 10.2),
    'G5': ([p for p in PRT if p.startswith(('wegweiser_', 'business_', 'streetname_'))], 4, 4.2),
    'G6': (['advance_blue', 'advance_white'], 2, 4.2),
}


EL = 14.0
# (key, [(part, dx, dy, dz, yaw deg, prm)], slot width): the model next to each reference photo
_Y = -120 + 180   # three-quarter front view (faces turned 30 deg off the camera)
PVIEWS = {
    'P1': [('15', [('bus_stop', 0.9, 0, 0, -60, {'face': 'smp_busstop', 'faceMinH': 2.0})], 2.0),
           ('16', [('bus_stop_blue', 0.9, 0, 0, -60, {'face': 'smp_busstop_blue', 'faceMinH': 2.0})], 2.0),
           ('26', [('shelter_red', 1.2, 0, 0, -60, {})], 2.6),
           ('34', [('vote_sign', 0.6, 0, 0, -60, {})], 1.4), ('35', [('litter_sign', 0.6, 0, 0, -60, {})], 1.4),
           ('23', [('signal_ped', 0.5, 0, 0, -60, {})], 1.1), ('24', [('signal_pole', 0.5, 0, 0, -75, {})], 1.3)],
    'P2': [('18', [('letterbox', 0.4, 0, 0, -60, {})], 0.9), ('19', [('letterbox_tall', 0.4, 0, 0, -60, {})], 0.9),
           ('20', [('hydrant_classic', 0.3, 0, 0, -60, {})], 0.65), ('21', [('hydrant_blue', 0.3, 0, 0, -60, {})], 0.65),
           ('22', [('hydrant_dark', 0.3, 0, 0, -60, {})], 0.65), ('30', [('robidog', 0.35, 0, 0, -60, {})], 0.8),
           ('31', [('bin_steel', 0.35, 0, 0, -60, {})], 0.75), ('32', [('bin_steel_slim', 0.3, 0, 0, -60, {})], 0.6)],
    'P3': [('27', [('lamp_led', 0.3, 0, 0, -60, {})], 1.6), ('28', [('lamp_village', 0.2, 0, 0, -60, {}),
                                                                       ('business_white_L', 0.2 + 0.024, 0, 2.62, -90, {'face': 'smp_biz_d'}),
                                                                       ('business_brown_L', 0.2 + 0.024, 0, 2.36, -90, {'face': 'smp_biz_c'})], 1.8),
           ('29', [('lamp_box', 0.3, 0, 0, -60, {})], 1.0), ('25', [('signal_mast', 6.6, 0, 0, -80, {'arm': 6.5})], 7.2)],
    'P4': [('36', [('sign_post', 0.15, 0, 0, -90, {'H': 2.0}), ('business_white_R', 0.15, 0, 1.75, -90, {'face': 'smp_biz_a'}),
                   ('streetname_brown', 0.15 + 0.45, 0, 1.48, -90, {'face': 'smp_st_brown'})], 1.8),
           ('37', [('sign_post', 0.6, 0, 0, -90, {'H': 2.0}), ('streetname_blue', 0.6, 0, 1.85, -90, {'face': 'smp_st_blue'})], 1.4)],
}


def scene_grid(parts, OX, cols, RH):
    x = 0.0; rowx = []; NR = (len(parts) + cols - 1) // cols
    for k, part in enumerate(parts):
        if k % cols == 0:
            x = 0.0
        row = k // cols; cz = -row * RH
        ws = []
        for lod in range(3):
            out = Out(); O = (OX + x + sum(ws), 0.0, cz)
            w = part_instance(out, lod, part, O)
            build_obj(f'{part}_L{lod}', out)
            ws.append(max(w, 0.8) + 0.35)
        t = PRT[part]['tris']
        label(f'{part}   {t[0]} / {t[1]} / {t[2]}', (OX + x + sum(ws) / 2, -2.2, cz - 0.55), size=0.24 if RH < 6 else 0.40, rot=(90 - EL, 0, 0))
        x += sum(ws) + 0.8
        rowx.append(x)
    W = max(rowx)
    B = Body()
    for r in range(NR):
        cz = -r * RH
        B.quad([(OX - 2, -2.6, cz), (OX + W + 2, -2.6, cz), (OX + W + 2, 3.0, cz), (OX - 2, 3.0, cz)], 'back')
    ob = build_obj('grid_floor', B.out)
    ob.visible_shadow = False   # stacked rows: the upper floors must not shade the rows below
    return W, NR


# ------------------------------------------------------------------ build the requested view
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
wd = bpy.data.worlds.new('w'); sc.world = wd
bg = wd.node_tree.nodes.get('Background'); bg.inputs['Color'].default_value = (0.36, 0.42, 0.56, 1); bg.inputs['Strength'].default_value = 0.55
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
    cam.clip_end = 3000


def shoot(path, rx, ry):
    sc.render.resolution_x = int(rx * SCALE); sc.render.resolution_y = int(ry * SCALE); sc.render.resolution_percentage = 100
    sc.render.filepath = path; bpy.ops.render.render(write_still=True)
    print('SHOT', path, flush=True)


V = ONLY
if V in ('A', 'E'):
    scene_A(0.0)
    if V == 'A':
        look((-27.0, -1.5, 8.0), (0.0, 3.0, 0.5), 24)
    else:
        look((-19.0, 0.8, 2.3), (-12.0, -4.6, 1.7), 30)
    shoot(tmp + f'_{V}.png', 640, 420)
elif V in ('B', 'F', 'D'):
    scene_B()
    if V == 'D':   # road edge close-up: delineator front reflector, snow pole, guardrail with reflector caps
        a = math.radians(-60); cp = (CB[0] + 28.6 * math.cos(a), CB[1] + 28.6 * math.sin(a))
        b = math.radians(-73.5); tp = (CB[0] + 27.5 * math.cos(b), CB[1] + 27.5 * math.sin(b))
        look((cp[0], cp[1], zB(*cp) + 1.5), (tp[0], tp[1], zB(*tp) + 0.7), 30)
    elif V == 'B':
        look((CB[0] - 13, CB[1] - 41, 5.5), (CB[0] - 10, CB[1] - 23, 0.5), 26)
    else:
        hp = (CB[0] + (RB - HW - 2.2) * math.cos(math.radians(-100)), CB[1] + (RB - HW - 2.2) * math.sin(math.radians(-100)))
        look((hp[0] - 1.2, hp[1] - 4.2, zB(*hp) + 2.3), (hp[0] + 0.3, hp[1], zB(*hp) + 1.9), 32)
    shoot(tmp + f'_{V}.png', 640, 420)
elif V == 'C':
    scene_C(280.0)
    look((285.0, -16.0, 6.0), (289.0, 3.0, 1.6), 22)
    shoot(tmp + f'_{V}.png', 640, 420)
elif V in PVIEWS:
    # "v2 vs Alain's photos": LOD0 models in a row, front three-quarter view; pixel rects per item for the composer
    from bpy_extras.object_utils import world_to_camera_view
    items = PVIEWS[V]; x = 0.0; objs = []
    B = Body()
    for key, insts, wd in items:
        out = Out()
        for part, dx, dy, dz, yawd, prm in insts:
            place(out, 0, part, (2000 + x + dx, dy, dz), math.radians(yawd), prm)
        ob = build_obj(f'pv_{key}', out); objs.append((key, ob)); x += wd
    B.quad([(1996, -6, 0), (2004 + x, -6, 0), (2004 + x, 8, 0), (1996, 8, 0)], 'back')
    fl = build_obj('pv_floor', B.out)
    hmax = max(max((o.matrix_world @ vv.co).z for vv in o.data.vertices) for k, o in objs)
    hmin = min(min((o.matrix_world @ vv.co).z for vv in o.data.vertices) for k, o in objs)
    el = math.radians(8); tgt = Vector((2000 + x / 2, 0.0, (hmax + hmin) / 2))
    pos = tgt + Vector((0.0, -math.cos(el), math.sin(el))) * 300
    hmax = hmax - hmin
    hgt = hmax + 0.6; wid = x + 0.6
    look(tuple(pos), tuple(tgt), ortho=max(wid, hgt * 1920 / 640))
    rx, ry = 1920, 640
    sc.render.resolution_x = rx; sc.render.resolution_y = ry
    bpy.context.view_layer.update()
    rects = {}
    for key, ob in objs:
        P = [world_to_camera_view(sc, co, ob.matrix_world @ v.co) for v in ob.data.vertices]
        xs = [p.x for p in P]; ys = [p.y for p in P]
        rects[key] = [int(min(xs) * rx * SCALE) - 6, int((1 - max(ys)) * ry * SCALE) - 6, int(max(xs) * rx * SCALE) + 6, int((1 - min(ys)) * ry * SCALE) + 6]
    json.dump(rects, open(tmp + f'_{V}.json', 'w'))
    shoot(tmp + f'_{V}.png', rx, ry)
elif V in GRIDS:
    parts, cols, RH = GRIDS[V]
    W, NR = scene_grid(parts, 2000.0, cols, RH)
    el = math.radians(EL); dist = 300
    top = RH - 0.9; bot = -(NR - 1) * RH - 1.0
    tgt = Vector((2000 + W / 2, 0.0, (top + bot) / 2))
    pos = tgt + Vector((0, -math.cos(el), math.sin(el))) * dist
    hgt = (top - bot) * math.cos(el) + 0.5; wid = W + 1.0
    look(tuple(pos), tuple(tgt), ortho=max(wid, hgt))
    shoot(tmp + f'_{V}.png', 1920, int(1920 * hgt / wid) if wid >= hgt else 1920)
