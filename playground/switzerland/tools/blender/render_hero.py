"""Hero sheet renders (Eevee, the app's light balance as in render_street_sheet.py). One view per process:

  blender.exe --background --factory-startup --gpu-backend opengl --python render_hero.py -- <kit_root> <out_dir> <view>

  view = close:<part>   LOD0 close-up, orthographic, from the reference photo's direction (hero_specs/<part>.json)
         scene:G1 | scene:G2   street parts in a row on a pavement, camera about 10 m away at eye height
         scene:CH       chalet gable corner (roof edge, purlin heads, Gwaett) from about 10 m
Each scene view also writes <view>.json with the pixel box of every part (for compose_hero_sheet.py).
"""
import json
import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index('--') + 1:]
ROOT, OUT, VIEW = os.path.abspath(argv[0]), os.path.abspath(argv[1]), argv[2]
os.makedirs(OUT, exist_ok=True)
KJ = {k: json.load(open(os.path.join(ROOT, k, 'kit.json'), encoding='utf-8')) for k in ('street', 'chalet')}
G1 = ['hydrant_classic', 'hydrant_blue', 'hydrant_dark', 'letterbox', 'letterbox_tall', 'bin_steel', 'bin_steel_slim', 'robidog']
G2 = ['bus_stop', 'signal_ped', 'signal_pole', 'lamp_box', 'lamp_village', 'lamp_led']


def hexlin(h):
    h = h.lstrip('#'); return tuple((int(h[i:i + 2], 16) / 255.0) ** 2.2 for i in (0, 2, 4))


_M = {}


def kit_mat(kit, name):
    if (kit, name) in _M:
        return _M[(kit, name)]
    kj = KJ[kit]; info = kj['materials'][name]; slot = info.get('default') or info['slot']
    m = bpy.data.materials.new(f'K_{kit}_{name}')
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree; N = nt.nodes; Lk = nt.links
    bsdf = N.get('Principled BSDF')
    bsdf.inputs['Metallic'].default_value = info['metallic'] * 0.5; bsdf.inputs['Roughness'].default_value = max(0.3, info['roughness'])
    ao = N.new('ShaderNodeVertexColor')
    tc = N.new('ShaderNodeTexCoord')
    if name == 'face':
        im = N.new('ShaderNodeTexImage'); im.image = bpy.data.images.load(os.path.join(ROOT, kit, 'tex', 'signs_atlas.png'), check_existing=True)
        Lk.new(tc.outputs['UV'], im.inputs['Vector']); cur = im.outputs['Color']
    else:
        base = N.new('ShaderNodeRGB'); base.outputs[0].default_value = (*hexlin(kj['palette'].get(slot, '#808080')), 1); cur = base.outputs[0]
        if info.get('detail') and info.get('texMean') and os.path.exists(os.path.join(ROOT, kit, info['detail'])):
            mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / info['tile'], 1 / info['tile'], 1)
            Lk.new(tc.outputs['UV'], mp.inputs['Vector'])
            im = N.new('ShaderNodeTexImage'); im.image = bpy.data.images.load(os.path.join(ROOT, kit, info['detail']), check_existing=True)
            Lk.new(mp.outputs['Vector'], im.inputs['Vector'])
            bw = N.new('ShaderNodeRGBToBW'); Lk.new(im.outputs['Color'], bw.inputs[0])
            sc = N.new('ShaderNodeMath'); sc.operation = 'DIVIDE'; sc.inputs[1].default_value = info['texMean']; Lk.new(bw.outputs[0], sc.inputs[0])
            div = N.new('ShaderNodeMix'); div.data_type = 'RGBA'; div.blend_type = 'MULTIPLY'; div.inputs['Factor'].default_value = 1
            Lk.new(cur, div.inputs[6]); Lk.new(sc.outputs[0], div.inputs[7]); cur = div.outputs[2]
    mul = N.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1
    Lk.new(cur, mul.inputs[6]); Lk.new(ao.outputs['Color'], mul.inputs[7]); Lk.new(mul.outputs[2], bsdf.inputs['Base Color'])
    if name in ('lamp', 'lens_r', 'lens_y', 'lens_g'):
        bsdf.inputs['Emission Color'].default_value = (*hexlin(kj['palette'][slot]), 1)
        bsdf.inputs['Emission Strength'].default_value = {'lamp': 0.6, 'lens_r': 1.2}.get(name, 0.25)
    _M[(kit, name)] = m
    return m


def flat(name, col, rough=0.9):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    b = m.node_tree.nodes.get('Principled BSDF'); b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough
    return m


def quad(name, pts, mat):
    me = bpy.data.meshes.new(name); me.from_pydata(pts, [], [list(range(len(pts)))]); me.materials.append(mat)
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); return ob


for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
SRC = {}


def load_kit(kit):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, kit, f'{kit}_lod0.glb'))
    for o in set(bpy.data.objects) - before:
        if o.type != 'MESH':
            bpy.data.objects.remove(o, do_unlink=True); continue
        for sl in o.material_slots:
            nm = sl.material.name.split('.')[0]
            if nm in KJ[kit]['materials']:
                sl.material = kit_mat(kit, nm)
        SRC.setdefault((kit, o.name.split('.')[0]), []).append(o)
        o.hide_render = True


def inst(kit, part, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    out = []
    for s in SRC[(kit, part)]:
        o = bpy.data.objects.new(s.name + '_i', s.data); bpy.context.scene.collection.objects.link(o)
        o.location = loc; o.rotation_euler = rot; o.scale = scale; out.append(o)
    return out


sc = bpy.context.scene
sc.render.engine = 'BLENDER_EEVEE'
try:
    sc.view_settings.view_transform = 'Khronos PBR Neutral'
except Exception:
    sc.view_settings.view_transform = 'Standard'
sc.view_settings.exposure = math.log2(1.15)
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


def sun_from(v):
    sun.rotation_euler = (-Vector(v)).to_track_quat('-Z', 'Y').to_euler()


def look(pos, target, lens=50, ortho=None):
    co.location = pos; co.rotation_euler = (Vector(target) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
    if ortho:
        cam.type = 'ORTHO'; cam.ortho_scale = ortho
    else:
        cam.type = 'PERSP'; cam.lens = lens


def shoot(name, rx, ry):
    sc.render.resolution_x = rx; sc.render.resolution_y = ry; sc.render.resolution_percentage = 100
    sc.render.filepath = os.path.join(OUT, name + '.png'); sc.render.image_settings.file_format = 'PNG'
    bpy.ops.render.render(write_still=True); print('SHOT', sc.render.filepath, flush=True)


def boxes(parts_objs, rx, ry):
    from bpy_extras.object_utils import world_to_camera_view
    bpy.context.view_layer.update(); out = {}
    for name, objs in parts_objs.items():
        xs = []; ys = []
        for o in objs:
            for c in o.bound_box:
                v = world_to_camera_view(sc, co, o.matrix_world @ Vector(c)); xs.append(v.x); ys.append(v.y)
        out[name] = [max(0, int(min(xs) * rx)), max(0, int((1 - max(ys)) * ry)), min(rx, int(max(xs) * rx)), min(ry, int((1 - min(ys)) * ry))]
    return out


ASPH = flat('asph', (0.10, 0.10, 0.11)); PAVE = flat('pave', (0.30, 0.29, 0.27)); WALLM = flat('wall', (0.62, 0.59, 0.52)); GRASS = flat('grass', (0.10, 0.18, 0.05))
kind, arg = VIEW.split(':')
if kind == 'close':
    sp_ = os.path.join(HERE, 'hero_specs', arg + '.json')
    spec = json.load(open(sp_)) if os.path.exists(sp_) else {'part': arg, 'kit': 'street', 'view': {'yaw': -35, 'pitch': 15}}
    kit = spec.get('kit', 'street'); load_kit(kit)
    objs = inst(kit, arg)
    b = KJ[kit]['parts'][arg]['bounds']; mn = list(b[0]); mx = list(b[1])
    if kit == 'chalet':
        mn[1], mx[1] = -b[1][1], -b[0][1]
    for src in ('clip', 'cut'):
        for i, k in enumerate('fsh'):
            if k in spec.get(src, {}):
                mn[i] = max(mn[i], spec[src][k][0]); mx[i] = min(mx[i], spec[src][k][1])
    c = Vector([(a + b_) / 2 for a, b_ in zip(mn, mx)]); ext = max(mx[i] - mn[i] for i in range(3))
    v = spec.get('view') or {'yaw': -35, 'pitch': 15}
    y = math.radians(v['yaw']); p = math.radians(v['pitch'])
    d = Vector((math.cos(y) * math.cos(p), math.sin(y) * math.cos(p), math.sin(p)))
    if kit == 'street':
        quad('g', [(-6, -6, 0), (6, -6, 0), (6, 6, 0), (-6, 6, 0)], PAVE)
    else:
        d = Vector((0.55, -0.6, 0.35)).normalized()
        quad('wall', [(-3, 0.001, -3), (3, 0.001, -3), (3, 0.001, 3), (-3, 0.001, 3)], WALLM)
    look(c + d * 20, c, ortho=ext * 1.45)
    r = Vector((-math.sin(y), math.cos(y), 0)) if kit == 'street' else Vector((0.7, 0.7, 0))
    sun_from(d * 0.55 + r * 0.55 + Vector((0, 0, 0.62)))
    shoot('close_' + arg, 520, 640)
elif arg in ('G1', 'G2'):
    load_kit('street')
    parts = G1 if arg == 'G1' else G2
    sp = 1.25 if arg == 'G1' else 2.6
    po = {}
    for i, pnm in enumerate(parts):
        po[pnm] = inst('street', pnm, (0, (i - (len(parts) - 1) / 2) * sp, 0.12))
    W = sp * len(parts) / 2 + 3
    quad('road', [(1.2, -W - 8, 0), (30, -W - 8, 0), (30, W + 8, 0), (1.2, W + 8, 0)], ASPH)
    quad('kerb', [(1.2, -W - 8, 0), (1.2, W + 8, 0), (1.2, W + 8, 0.12), (1.2, -W - 8, 0.12)], PAVE)
    quad('pave', [(-2.5, -W - 8, 0.12), (1.2, -W - 8, 0.12), (1.2, W + 8, 0.12), (-2.5, W + 8, 0.12)], PAVE)
    quad('grass', [(-30, -W - 8, 0.12), (-2.5, -W - 8, 0.12), (-2.5, W + 8, 0.12), (-30, W + 8, 0.12)], GRASS)
    quad('wall', [(-2.5, -W - 8, 0.12), (-2.5, W + 8, 0.12), (-2.5, W + 8, 1.1 if arg == 'G1' else 0.6), (-2.5, -W - 8, 1.1 if arg == 'G1' else 0.6)], WALLM)
    sun_from((0.5, -0.45, 0.74))
    if arg == 'G1':
        look((10.0, 0.0, 1.6), (0.0, 0.0, 0.85), lens=36); rx, ry = 2200, 620
    else:
        look((11.5, 0.0, 1.6), (0.0, 0.0, 1.6), lens=28); cam.shift_y = 0.30; rx, ry = 1700, 1500   # shifted lens: poles stay vertical
    shoot('scene_' + arg, rx, ry)
    json.dump(boxes(po, rx, ry), open(os.path.join(OUT, 'scene_' + arg + '.json'), 'w'))
else:   # chalet gable corner
    load_kit('chalet')
    pitch = math.radians(22); tp = math.tan(pitch); OVE, OVG = 1.2, 1.4; HW = 4.0; ZE = 5.0
    wood = kit_mat('chalet', 'wood'); stone = kit_mat('chalet', 'stone'); roofm = flat('roof', (0.09, 0.09, 0.10), 0.8)
    zr = lambda x: ZE + (x if x <= HW else 2 * HW - x) * tp
    quad('gable', [(0, 0, 0.6), (2 * HW, 0, 0.6), (2 * HW, 0, ZE), (HW, 0, zr(HW)), (0, 0, ZE)], flat('woodw', hexlin('#56402e')))
    quad('side', [(0, 9, 0.6), (0, 0, 0.6), (0, 0, ZE), (0, 9, ZE)], flat('woodw2', hexlin('#56402e')))
    quad('pl1', [(0, -0.03, 0), (2 * HW, -0.03, 0), (2 * HW, -0.03, 0.6), (0, -0.03, 0.6)], flat('st', hexlin('#999487')))
    quad('pl2', [(-0.03, 9, 0), (-0.03, -0.03, 0), (-0.03, -0.03, 0.6), (-0.03, 9, 0.6)], flat('st2', hexlin('#999487')))
    quad('ground', [(-40, -40, 0), (40, -40, 0), (40, 40, 0), (-40, 40, 0)], GRASS)
    for sg, x0 in ((1, 0.0), (-1, 2 * HW)):
        xe = x0 - sg * OVE
        quad('roof', [(xe, -OVG + 0.05, zr(0) - OVE * tp + 0.06), (x0 + sg * HW, -OVG + 0.05, zr(HW) + 0.06), (x0 + sg * HW, 9, zr(HW) + 0.06), (xe, 9, zr(0) - OVE * tp + 0.06)], roofm)
        quad('soffit', [(xe, -OVG + 0.05, zr(0) - OVE * tp), (x0 + sg * HW, -OVG + 0.05, zr(HW)), (x0 + sg * HW, 9, zr(HW)), (xe, 9, zr(0) - OVE * tp)], flat('sof', hexlin('#684c34')))
        for k in range(6):     # verge boards up the rake
            a = k * 1.0
            inst('chalet', 'gable_board', (xe + sg * a * math.cos(pitch), -OVG, ZE - OVE * tp + a * math.sin(pitch)), (0, -sg * pitch, 0), (sg, 1, 1))
        for xp in (0.09, 2.0):
            inst('chalet', 'purlin', (x0 + sg * xp, 0, zr(xp)), (0, 0, 0), (sg, 1, 1))
        for k in range(10):    # Gwaett up the corner
            inst('chalet', 'log_corner', (x0, 0, 0.6 + k * 0.44), (0, 0, 0), (sg, 1, 1))
    inst('chalet', 'purlin', (HW, 0, zr(HW)))
    for k in range(9):         # eave fascia along the left side wall (a runs toward -y after the -90 deg turn)
        inst('chalet', 'eave_board', (-OVE, 9 - k, ZE - OVE * tp), (0, 0, math.radians(-90)))
    sun_from((-0.35, -0.6, 0.72))
    look((-6.5, -8.5, 2.0), (1.2, -0.4, 4.3), lens=40)
    shoot('scene_CH', 1300, 1000)
