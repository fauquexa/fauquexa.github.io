"""Review sheet of the Swiss icons kit (Eevee, the app's light balance as render_hero.py: palette x detail / texMean x
AO, decals from the atlas, sun + blue shade fill, Khronos Neutral, exposure 1.15).

One Blender process per view (laptop limits), then a PIL compose step (system Python):
  blender.exe --background --factory-startup --gpu-backend opengl --python render_icons_sheet.py -- <kit_dir> <out_dir> <view>
     view = parts:<i0>:<i1>   LOD0 close-ups of parts i0..i1-1 (kit.json order), one PNG each (run parts: 3 modules)
            farm | slope       the two vignettes
  python -I render_icons_sheet.py compose <kit_dir> <out_dir> <sheet.png> <font.ttf>
"""
import json
import math
import os
import sys

if len(sys.argv) > 1 and sys.argv[1] == 'compose':
    from PIL import Image, ImageDraw, ImageFont
    KIT, OUTD, SHEET, FONT = sys.argv[2:6]
    KJ = json.load(open(os.path.join(KIT, 'kit.json'), encoding='utf-8'))
    F_H = ImageFont.truetype(FONT, 34); F_L = ImageFont.truetype(FONT, 17)
    W = 1920; TW, TH = 314, 270
    names = list(KJ['parts'])
    cols = W // (TW + 6); rows = (len(names) + cols - 1) // cols
    tiles = Image.new('RGB', (W, rows * (TH + 30) + 10), (236, 234, 228)); d = ImageDraw.Draw(tiles)
    for i, n in enumerate(names):
        p = os.path.join(OUTD, f'part_{n}.png')
        x = 6 + (i % cols) * (TW + 6); y = 6 + (i // cols) * (TH + 30)
        if os.path.exists(p):
            tiles.paste(Image.open(p).convert('RGB').resize((TW, TH), Image.LANCZOS), (x, y))
        t = KJ['parts'][n]['tris']
        d.text((x + 2, y + TH + 4), f"{n}  {t[0]} / {t[1]} / {t[2]}", font=F_L, fill=(30, 30, 30))

    def header(text, sub):
        im = Image.new('RGB', (W, 72), (32, 34, 38)); dd = ImageDraw.Draw(im)
        dd.text((16, 6), text, font=F_H, fill=(245, 245, 240)); dd.text((18, 48), sub, font=F_L, fill=(190, 190, 185)); return im
    parts = [header('Swiss icons kit: every part at LOD0', 'labels: part  LOD0 / LOD1 / LOD2 triangles; run parts shown as 3 modules; colour variants in the vignettes'), tiles]
    for v, t in (('farm', 'Vignette 1: farm (bales in all wrap colours, machinery, silo, woodpile, electric fence, milk stand, farm shop)'),
                 ('slope', 'Vignette 2: mountain slope (steel snow bridges on their feet along the contours, summit cross, hut flag)')):
        p = os.path.join(OUTD, f'vig_{v}.png')
        if os.path.exists(p):
            parts += [header(t, ''), Image.open(p).convert('RGB').resize((W, int(W * 9 / 16)), Image.LANCZOS)]
    cl = [os.path.join(OUTD, f'close_{k}.png') for k in ('foot', 'flag_be', 'flag_ch', 'flag_gw')]
    if all(os.path.exists(p) for p in cl):
        cw = (W - 5 * 6) // 4; row = Image.new('RGB', (W, cw * 3 // 4 + 12), (236, 234, 228))
        for i, p in enumerate(cl):
            im = Image.open(p).convert('RGB'); im = im.resize((cw, int(cw * im.height / im.width)), Image.LANCZOS)
            row.paste(im, (6 + i * (cw + 6), 6))
        parts += [header('Close-ups: snow-bridge feet on the 30-42 deg slope (looking up from below), Bern, Swiss and Grindelwald flags',
                         'feet sampled on the terrain and stretched per the contract (TEXCOORD_1 weights); flags = official Wikimedia Commons SVGs (public domain), pole (front) and balcony bracket'), row]
    gp = os.path.join(OUTD, 'close_gas.png'); RA = os.path.join(os.path.dirname(os.path.abspath(SHEET)), 'ref_alain')
    if os.path.exists(gp):
        rr = 330; refs = [Image.open(os.path.join(RA, nm)).convert('RGB') for nm in ('39_gas_marker_tent.webp', '40_gas_marker_flat.png', '41_valve_hydrant_plates.webp')]
        refs = [im.resize((int(im.width * rr / im.height), rr), Image.LANCZOS) for im in refs]
        x = 6; rw = W - 6 - (sum(im.width for im in refs) + 6 * len(refs)) - 6
        g = Image.open(gp).convert('RGB'); g = g.resize((rw, int(g.height * rw / g.width)), Image.LANCZOS)
        row = Image.new('RGB', (W, max(rr, g.height) + 12), (236, 234, 228))
        for im in refs:
            row.paste(im, (x, 6)); x += im.width + 6
        row.paste(g, (x, 6))
        parts += [header('Gas pipeline markers and utility plates: reference photos (Alain) | kit render',
                         'tent marker (main Swiss type), flat marker, Hinweisschild post (Swiss colours: hydrant red border, water valve blue, gas valve yellow), wall plates; no operator wordmarks, generic ids'), row]
    H = sum(im.height for im in parts); out = Image.new('RGB', (W, H)); y = 0
    for im in parts:
        out.paste(im, (0, y)); y += im.height
    out.save(SHEET); print('SHEET', SHEET, out.size)
    sys.exit(0)

import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:]
KIT, OUTD, VIEW = os.path.abspath(argv[0]), os.path.abspath(argv[1]), argv[2]
os.makedirs(OUTD, exist_ok=True)
KJ = json.load(open(os.path.join(KIT, 'kit.json'), encoding='utf-8'))
PAL = KJ['palette']


def hexlin(h):
    h = h.lstrip('#'); return tuple((int(h[i:i + 2], 16) / 255.0) ** 2.2 for i in (0, 2, 4))


_M = {}


def kit_mat(name, slot=None):
    key = (name, slot)
    if key in _M:
        return _M[key]
    info = KJ['materials'][name]; slot = slot or info['slot']
    m = bpy.data.materials.new(f'I_{name}_{slot}')
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree; N = nt.nodes; Lk = nt.links
    bsdf = N.get('Principled BSDF')
    bsdf.inputs['Metallic'].default_value = info['metallic'] * 0.5; bsdf.inputs['Roughness'].default_value = max(0.3, info['roughness'])
    ao = N.new('ShaderNodeVertexColor'); tc = N.new('ShaderNodeTexCoord')
    if name == 'face':
        im = N.new('ShaderNodeTexImage'); im.image = bpy.data.images.load(os.path.join(KIT, 'tex', 'icons_atlas.png'), check_existing=True)
        Lk.new(tc.outputs['UV'], im.inputs['Vector']); cur = im.outputs['Color']
        Lk.new(im.outputs['Alpha'], bsdf.inputs['Alpha'])
    else:
        base = N.new('ShaderNodeRGB'); base.outputs[0].default_value = (*hexlin(PAL.get(slot, '#808080')), 1); cur = base.outputs[0]
        if info.get('detail') and info.get('texMean') and os.path.exists(os.path.join(KIT, info['detail'])):
            mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / info['tile'], 1 / info['tile'], 1)
            Lk.new(tc.outputs['UV'], mp.inputs['Vector'])
            im = N.new('ShaderNodeTexImage'); im.image = bpy.data.images.load(os.path.join(KIT, info['detail']), check_existing=True)
            Lk.new(mp.outputs['Vector'], im.inputs['Vector'])
            bw = N.new('ShaderNodeRGBToBW'); Lk.new(im.outputs['Color'], bw.inputs[0])
            sc_ = N.new('ShaderNodeMath'); sc_.operation = 'DIVIDE'; sc_.inputs[1].default_value = info['texMean']; Lk.new(bw.outputs[0], sc_.inputs[0])
            div = N.new('ShaderNodeMix'); div.data_type = 'RGBA'; div.blend_type = 'MULTIPLY'; div.inputs['Factor'].default_value = 1
            Lk.new(cur, div.inputs[6]); Lk.new(sc_.outputs[0], div.inputs[7]); cur = div.outputs[2]
    mul = N.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1
    Lk.new(cur, mul.inputs[6]); Lk.new(ao.outputs['Color'], mul.inputs[7]); Lk.new(mul.outputs[2], bsdf.inputs['Base Color'])
    if name == 'glass':
        bsdf.inputs['Roughness'].default_value = 0.1
    _M[key] = m
    return m


def flat(name, col, rough=0.9):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    b = m.node_tree.nodes.get('Principled BSDF'); b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough
    return m


def mesh(name, verts, faces, mat):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.materials.append(mat)
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); return ob


for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
SRC = {}
NODE = {}
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=os.path.join(KIT, 'icons_lod0.glb'))
for o in set(bpy.data.objects) - before:
    if o.type != 'MESH':
        bpy.data.objects.remove(o, do_unlink=True); continue
    for sl in o.material_slots:
        nm = sl.material.name.split('.')[0]
        if nm in KJ['materials']:
            sl.material = kit_mat(nm)
    o.matrix_world = Matrix.Identity(4)       # importer puts Y-up -> Z-up already in the mesh? keep the object transform neutral below
    SRC.setdefault(o.name.split('.')[0], []).append(o)
    NODE[o.name] = o.name.split('.')[1] if '.' in o.name else 'main'
    o.hide_render = True
    o.hide_viewport = True


def inst(part, loc=(0, 0, 0), yaw=0.0, variant=None, M=None, nodes=('main',)):
    out = []
    for s in SRC[part]:
        if NODE.get(s.name, 'main') not in nodes:
            continue
        me = s.data
        if variant:
            me = s.data.copy()
            for i, m in enumerate(me.materials):
                nm = m.name.split('_')[1] if m.name.startswith('I_') else None
                for vm, slot in variant.items():
                    if nm == vm:
                        me.materials[i] = kit_mat(vm, slot)
        o = bpy.data.objects.new(s.name + '_i', me); bpy.context.scene.collection.objects.link(o)
        T = Matrix.Translation(loc) @ Matrix.Rotation(yaw, 4, 'Z')
        o.matrix_world = (M @ T) if M is not None else T
        out.append(o)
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
cam.clip_end = 2000
GRASS = flat('grass', (0.10, 0.17, 0.05)); PAVE = flat('pave', (0.30, 0.29, 0.27)); WALL = flat('wall', (0.20, 0.13, 0.08), 0.8)
ROCK = flat('rockg', (0.11, 0.13, 0.07)); SNOW = flat('snow', (0.80, 0.82, 0.86), 0.6)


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
    bpy.ops.render.render(write_still=True); print('SHOT', path, flush=True)


# glTF (X, Y, Z) -> Blender import (X, -Z, Y): the importer converts Y-up to Z-up, so the part frame (f, s, h) comes back
# as Blender (x, y, z) = (f, s, h). Bounds in kit.json are in that frame.
kind = VIEW.split(':')[0]
names = list(KJ['parts'])
if kind == 'parts':
    i0, i1 = int(VIEW.split(':')[1]), int(VIEW.split(':')[2])
    g = mesh('ground', [(-60, -60, 0), (60, -60, 0), (60, 60, 0), (-60, 60, 0)], [(0, 1, 2, 3)], GRASS)
    for n in names[i0:i1]:
        e = KJ['parts'][n]
        objs = []
        if e['frame'] in ('run', 'slope') and e.get('a', {}).get('mode') == 'tile':
            L = e.get('a', {}).get('L', 2.0)
            for k in range(3):
                objs += inst(n, (k * L, 0, 0))
            if any(NODE.get(o.name) == 'end' for o in SRC[n]):
                objs += inst(n, (3 * L, 0, 0), nodes=('end',))
        else:
            objs += inst(n)
        mn = Vector((1e9, 1e9, 1e9)); mx = Vector((-1e9, -1e9, -1e9))
        bpy.context.view_layer.update()
        for o in objs:
            for c in o.bound_box:
                v = o.matrix_world @ Vector(c); mn = Vector(map(min, mn, v)); mx = Vector(map(max, mx, v))
        c = (mn + mx) / 2; ext = max((mx - mn).length, 0.4)
        y = math.radians(-38); p = math.radians(18)
        d = Vector((math.cos(y) * math.cos(p), math.sin(y) * math.cos(p), math.sin(p)))
        if n.startswith('woodpile_wall') or n in ('treichel', 'hydrant_plate', 'valve_plate') or n.startswith('flag_balcony'):
            d = Vector((0.55, -0.75, 0.3)).normalized() if n.startswith('woodpile') else Vector((0.85, -0.45, 0.25)).normalized()
        look(c + d * (ext * 3.0 + 5), c, ortho=ext * 1.05)
        sun_from(d * 0.4 + Vector((-0.3, -0.6, 0.0)) + Vector((0, 0, 0.75)))
        wall = None
        if n.startswith('woodpile_wall'):
            wall = mesh('w', [(-5, 0.37, 0), (12, 0.37, 0), (12, 0.37, 4), (-5, 0.37, 4)], [(0, 1, 2, 3)], WALL)
        if n in ('treichel', 'hydrant_plate', 'valve_plate') or n.startswith('flag_balcony'):
            wall = mesh('w', [(-0.002, -4, 0), (-0.002, 4, 0), (-0.002, 4, 4), (-0.002, -4, 4)], [(0, 1, 2, 3)], WALL)
            if n.startswith('flag_balcony'):
                for o in objs:
                    o.location.z += 3.0
                look(c + Vector((0, 0, 3)) + d * (ext * 3 + 5), c + Vector((0, 0, 3)), ortho=ext * 1.1)
        shoot(os.path.join(OUTD, f'part_{n}.png'), 628, 540)
        for o in objs:
            bpy.data.objects.remove(o, do_unlink=True)
        if wall:
            bpy.data.objects.remove(wall, do_unlink=True)
elif kind == 'farm':
    mesh('ground', [(-120, -120, 0), (120, -120, 0), (120, 120, 0), (-120, 120, 0)], [(0, 1, 2, 3)], GRASS)
    mesh('yard', [(-14, -10, 0.01), (14, -10, 0.01), (14, 6, 0.01), (-14, 6, 0.01)], [(0, 1, 2, 3)], PAVE)
    # a plain barn as context (not a kit part): 16 x 10 m, walls 5 m, roof ridge 8.5 m
    bw = [(-10, 6, 0), (6, 6, 0), (6, 16, 0), (-10, 16, 0), (-10, 6, 5), (6, 6, 5), (6, 16, 5), (-10, 16, 5), (-10.8, 11, 8.5), (6.8, 11, 8.5)]
    mesh('barn', bw, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], WALL)
    mesh('roof', [(-10.8, 5.0, 4.4), (6.8, 5.0, 4.4), (6.8, 11, 8.5), (-10.8, 11, 8.5), (6.8, 17, 4.4), (-10.8, 17, 4.4)], [(0, 1, 2, 3), (3, 2, 4, 5)], flat('roofm', (0.12, 0.12, 0.13)))
    mesh('gab', [(6, 6, 5), (6, 16, 5), (6.8, 11, 8.5)], [(0, 1, 2)], WALL)
    # woodpile under the eaves on the barn front (wall at y = 6, face toward -y): run along x, wall side s = +0.37
    for k in range(4):
        inst('woodpile_wall', (-8 + 2 * k, 6 - 0.37, 0))
    inst('treichel', (-1.0, 6.0, 0), yaw=-math.pi / 2)
    inst('tractor', (-3.0, -3.5, 0), yaw=math.radians(160), variant={'mbody': 'machine.green'})
    inst('loader_wagon', (5.5, -1.5, 0), yaw=math.radians(100))
    inst('slurry_tanker', (11.0, -6.0, 0), yaw=math.radians(120))
    inst('motor_mower', (-8.0, -6.0, 0), yaw=math.radians(30), variant={'mbody': 'machine.red'})
    inst('silo_steel', (10.5, 12.0, 0))
    inst('milk_stand', (-12.0, -9.0, 0), yaw=math.radians(-90))
    inst('farm_shop', (-15.5, -7.5, 0), yaw=math.radians(180))
    inst('flagpole_ch', (-12.5, 3.5, 0))
    # bale rows: two rows of different colours, and loose bales
    for k in range(6):
        inst('bale_row', (16 + k * 1.25, -10, 0), variant={'wrap': 'wrap.white'})
    for k in range(5):
        inst('bale_row', (16 + k * 1.25, -7, 0), variant={'wrap': 'wrap.darkgreen' if k < 3 else 'wrap.black'})
    for i, (x, y, v) in enumerate(((20, -2, 'wrap.lightgreen'), (21.5, -2.3, 'wrap.black'), (23, -1.8, 'wrap.pink'), (20.8, 0.2, 'wrap.white'))):
        inst('bale_round' if i % 2 == 0 else 'bale_round_end', (x, y, 0), yaw=0.3 * i, variant={'wrap': v})
    inst('bale_square_stack', (14.5, 4.0, 0), yaw=math.radians(90))
    for k in range(6):
        inst('silage_tube', (-13 - 3 * k - 3, 14, 0))
    inst('silage_tube_end', (-13, 14, 0))
    # electric fence along a gentle curve around the pasture in the foreground
    pts = [(-26.0, -15.0, 0)]
    for k in range(11):          # 5 m modules along a gentle curve (the app tiles the run the same way)
        a = -0.05 - 0.04 * k
        pts.append((pts[-1][0] + 5.0 * math.cos(a), pts[-1][1] + 5.0 * math.sin(a), 0))
    for i in range(len(pts) - 1):
        (x0, y0, _), (x1, y1, _) = pts[i], pts[i + 1]
        inst('efence', (x0, y0, 0), yaw=math.atan2(y1 - y0, x1 - x0), variant={'fpost': 'fence.white' if i % 3 else 'fence.yellow'})
    inst('efence_energiser_solar', (-26.5, -14.2, 0), yaw=math.radians(-60))
    look((-24, -36, 11), (3, 1, 2), lens=30)
    sun_from((-0.5, -0.7, 0.6))
    shoot(os.path.join(OUTD, 'vig_farm.png'), 1920, 1080)
else:
    # --------------------------------------------------------------- real sloped terrain + snow bridges on their feet
    def zg(x, y):
        """release slope rising toward +y, 30 deg at y = 0 steepening to 42 deg at y = 40, a ridge at y = 62, gullies"""
        yc = min(max(y, -30.0), 62.0)
        a0, a1 = math.radians(30), math.radians(42)
        k = (math.tan(a1) - math.tan(a0)) / 40.0
        if yc <= 40:
            base = math.tan(a0) * yc + 0.5 * k * max(yc, 0) ** 2 if yc > 0 else math.tan(a0) * yc
        else:
            base = math.tan(a0) * 40 + 0.5 * k * 1600 + math.tan(a1) * (yc - 40)
        if y > 62:
            base -= (y - 62) * 1.2
        return base - 0.006 * x * x + 0.35 * math.sin(x / 4.3 + 0.7) * math.cos(y / 5.1) + 0.18 * math.sin(x / 1.9 + y / 2.7)

    def terrain(x0, x1, y0, y1, step, mat):
        nx = int((x1 - x0) / step); ny = int((y1 - y0) / step); V = []; Fc = []
        for j in range(ny + 1):
            for i in range(nx + 1):
                x = x0 + (x1 - x0) * i / nx; y = y0 + (y1 - y0) * j / ny; V.append((x, y, zg(x, y)))
        for j in range(ny):
            for i in range(nx):
                a = j * (nx + 1) + i; Fc.append((a, a + 1, a + nx + 2, a + nx + 1))
        ob = mesh('terrain', V, Fc, mat)
        for p in ob.data.polygons:
            p.use_smooth = True
        return ob

    def normal(x, y, e=0.25):
        gx = (zg(x + e, y) - zg(x - e, y)) / (2 * e); gy = (zg(x, y + e) - zg(x, y - e)) / (2 * e)
        return Vector((-gx, -gy, 1.0)).normalized()

    def contour(c, xs):
        """feet along the contour z = c: bisection for y at each x"""
        out = []
        for x in xs:
            lo, hi = -30.0, 62.0
            for _ in range(50):
                m = (lo + hi) / 2
                lo, hi = (m, hi) if zg(x, m) < c else (lo, m)
            out.append(Vector((x, (lo + hi) / 2, c)))
        return out

    TL = KJ['parts']['snow_bridge']['a']; SD = -KJ['parts']['snow_bridge']['attach']['footD']['pos'][1]

    def place_bridge(node, U, e_a, e_s, e_h, Lk, stats):
        """the app's placement (ICONS_CONTRACT): rigid slope frame at the uphill foot, tile stretch along a, then each
        vertex moved vertically by wU * dU + wD * dD with dU / dD = terrain under the foot minus the placed foot"""
        Dw = U + e_s * (-SD)
        dU = zg(U.x, U.y) - U.z; dD = zg(Dw.x, Dw.y) - Dw.z
        stats.append((dU, dD))
        out = []
        for s in SRC['snow_bridge']:
            if NODE.get(s.name) != node:
                continue
            me = s.data.copy(); uvf = me.uv_layers[1] if len(me.uv_layers) > 1 else None
            w = [(0.0, 0.0)] * len(me.vertices)
            if uvf:
                for li, lp in enumerate(me.loops):
                    u_, v_ = uvf.data[li].uv; w[lp.vertex_index] = (u_, 1.0 - v_)     # importer flips v back
            lo = TL['lo']
            for i, v in enumerate(me.vertices):
                a, sv, h = v.co
                if node == 'main' and a > lo:
                    a = lo + (a - lo) * (Lk - lo) / (TL['L'] - lo)
                p = U + e_a * a + e_s * sv + e_h * h
                p.z += w[i][0] * dU + w[i][1] * dD
                v.co = p
            o = bpy.data.objects.new('sb', me); sc.collection.objects.link(o); out.append(o)
        return out

    def bridge_rows(levels, x0, x1, stats):
        for c in levels:
            n = int((x1 - x0) / 3.95)
            feet = contour(c, [x0 + (x1 - x0) * i / n for i in range(n + 1)])
            for k, U in enumerate(feet):
                nx_ = normal(U.x, U.y)
                e_a = (feet[k + 1] - U).normalized() if k + 1 < len(feet) else (U - feet[k - 1]).normalized()
                e_h = (nx_ - e_a * nx_.dot(e_a)).normalized(); e_s = e_h.cross(e_a)
                if k + 1 < len(feet):
                    place_bridge('main', U, e_a, e_s, e_h, (feet[k + 1] - U).length, stats)
                else:
                    place_bridge('end', U, e_a, e_s, e_h, TL['L'], stats)

    stats = []
    if kind == 'slope':
        terrain(-60, 60, -24, 78, 0.8, ROCK)
        bridge_rows((zg(0, 12), zg(0, 21), zg(0, 30), zg(0, 39)), -26.0, 26.0, stats)
        tc = (0, 60); inst('summit_cross', (tc[0], tc[1], zg(*tc) - 0.25), yaw=math.radians(-90))
        hf = (-30, 52); inst('hut_flag', (hf[0], hf[1], zg(*hf) - 0.2))
        look((52, -22, 8), (4, 20, 16), lens=24)
        sun_from((0.4, -0.7, 0.55))
        shoot(os.path.join(OUTD, 'vig_slope.png'), 1920, 1080)
    elif kind == 'foot':
        terrain(-14, 14, 4, 30, 0.4, ROCK)
        bridge_rows((zg(0, 14), zg(0, 20)), -10.0, 10.0, stats)
        # side view along the contour (a axis), low: the slope profile is a line, both feet must sit on it
        U = contour(zg(0, 14), [8.0])[0]
        look(U + Vector((9.0, -6.5, 1.2)), U + Vector((-0.5, 0.8, 1.6)), lens=40)
        sun_from((0.6, -0.5, 0.6))
        shoot(os.path.join(OUTD, 'close_foot.png'), 1280, 960)
    elif kind == 'gas':
        mesh('ground', [(-30, -30, 0), (30, -30, 0), (30, 30, 0), (-30, 30, 0)], [(0, 1, 2, 3)], GRASS)
        inst('gas_marker_tent', (0, -2.3, 0))
        inst('gas_marker_flat', (0, -0.4, 0))
        inst('valve_plate_post', (0, 1.2, 0))
        mesh('w', [(-0.6, 2.0, 0), (-0.6, 3.4, 0), (-0.6, 3.4, 3.0), (-0.6, 2.0, 3.0)], [(0, 1, 2, 3)], flat('plaster', (0.55, 0.52, 0.47)))
        inst('hydrant_plate', (-0.6, 2.45, 0)); inst('valve_plate', (-0.6, 3.0, 0))
        look((8.2, -2.6, 2.0), (0.0, 0.35, 1.75), lens=42)
        sun_from((0.7, -0.5, 0.6))
        shoot(os.path.join(OUTD, 'close_gas.png'), 1280, 960)
    elif kind in ('flag_be', 'flag_ch', 'flag_gw'):
        cc = kind
        mesh('ground', [(-30, -30, 0), (30, -30, 0), (30, 30, 0), (-30, 30, 0)], [(0, 1, 2, 3)], GRASS)
        inst('flagpole_' + cc.split('_')[1], (0, -1.2, -1.2))
        inst('flag_balcony_' + cc.split('_')[1], (0, 1.0, 5.0), yaw=math.pi / 2)    # bracket on a wall plane y = 1.0
        mesh('w', [(-3, 0.998, 3.5), (-0.02, 0.998, 3.5), (-0.02, 0.998, 7.5), (-3, 0.998, 7.5)], [(0, 1, 2, 3)], WALL)
        look((14.0, 0.55, 5.6), (0.0, 0.55, 5.45), lens=115)
        sun_from((0.8, -0.3, 0.6))
        shoot(os.path.join(OUTD, f'close_{kind}.png'), 1280, 960)
    if stats:
        print('FOOT_RESIDUALS max |dU| %.3f max |dD| %.3f n %d' % (max(abs(a) for a, b in stats), max(abs(b) for a, b in stats), len(stats)), flush=True)
