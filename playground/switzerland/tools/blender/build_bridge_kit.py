"""Swiss bridge asset kit (KIT_CONTRACT v1): builds every part at LOD0/1/2 in headless Blender, bakes AO into COLOR_0,
writes box UVs in metres, exports GLB (no Draco) per part and per LOD, the textures, and kit.json.

Run (one Blender process at a time):
  blender.exe --background --factory-startup --python build_bridge_kit.py -- <out_dir>
out_dir default: playground/switzerland/data/kit/bridges (next to this script's repo).
Part frame: x = a (along), y = s (lateral, + left), z = h (up); glTF gets (a, h, -s).
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kitlib as K  # noqa: E402
import method_pass as MP  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(argv[0]) if argv else os.path.normpath(os.path.join(HERE, '..', '..', 'data', 'kit', 'bridges'))

AS = lambda u, v, t: (t, u, v)       # profile (s, h) swept along a
VERT = lambda u, v, t: (u, v, t)     # plan (a, s) extruded along h


def ground_plane(h=0.0, ext=6.0):
    a = K.Acc(); a.poly([(-ext, -ext, h), (ext, -ext, h), (ext, ext, h), (-ext, ext, h)], 'conc'); return a


def shifted(acc, da):
    o = K.Acc(); o.v = [(x + da, y, z) for x, y, z in acc.v]; o.f = list(acc.f); return o


def cap_of(prof, mats):
    """end face at a = 0 facing -a (the profile's own vertices only)"""
    cap = K.Acc(); K.extrude(cap, prof, mats, [0.0, 0.0001], AS, caps=(True, False))
    n = len(K._dedupe(prof)); cap.f = cap.f[-1:]; cap.v = cap.v[:n]
    return cap


def grooved(acc, prof, mat, L, inset, gw=0.024, gd=0.012):
    """extrude prof (s, h) along a in [0, L] with a formwork panel joint at the module start: a V-groove gw wide and
    gd deep in every profile point that inset(s, h) marks (returns the inward (ds, dh) unit, or None)"""
    def ring(a, k):
        out = []
        for (u, v) in prof:
            d = inset(u, v)
            out.append((a, u + (d[0] * gd * k if d else 0.0), v + (d[1] * gd * k if d else 0.0)))
        return out
    K.loft(acc, [ring(0.0, 0), ring(gw / 2, 1), ring(gw, 0), ring(L, 0)], mat, caps=(False, False))


def mirror_half(half):
    return [p for p in half] + [(-s, h) for (s, h) in reversed(half)]


# ===================================================================== parts
# each builder(lod) -> dict node -> Acc ; spec dicts carry the contract data for kit.json

def deck_conc(lod):
    hw, eb, bt, d = 1.0, 0.45, 0.30, 0.6
    c = K.BEVEL_STRUCT if lod == 0 else 0.0
    if lod < 2:
        o = 0.025 if lod == 0 else 0.0          # coping: 2.5 cm outer overhang, 6 cm deep, drip notch under it
        half = [(0.40, -0.05), (hw - 0.2, -0.05), (hw, -0.05), (hw, bt - c), (hw + c, bt), (hw + eb + o - c, bt + 0.01),
                (hw + eb + o, bt + 0.01 - c), (hw + eb + o, bt - 0.05), (hw + eb + 0.01, bt - 0.05), (hw + eb + 0.01, bt - 0.06), (hw + eb, bt - 0.06),
                (hw + eb, -d - 0.12 + c), (hw + eb - c, -d - 0.12), (hw + eb - 0.12, -d - 0.12),
                (hw + eb - 0.12, -d), (hw + eb - 0.42, -d), (0.40, -d)]
    else:
        half = [(hw, -0.05), (hw, bt), (hw + eb, bt), (hw + eb, -d - 0.12), (hw + eb - 0.12, -d)]
    prof = K._dedupe(mirror_half(half))
    mats = []   # edge beam / fascia / drip nose = concedge, slab = conc
    for i, (s0, h0) in enumerate(prof):
        s1, h1 = prof[(i + 1) % len(prof)]
        soffit = abs(h0 + d) < 1e-6 and abs(h1 + d) < 1e-6
        mats.append('concedge' if abs(s0 + s1) / 2 >= hw - 1e-6 and not soffit else 'conc')
    seg = K.Acc(); K.extrude(seg, prof, mats, [0.0, 1.0], AS)
    cap = cap_of(prof, mats)
    return {'seg': seg, 'cap': cap}


def deck_steel(lod):
    hw, eb, bt, d = 1.5, 0.06, 0.15, 0.5
    outer = [(hw + 0.12, bt), (hw + 0.12, bt - 0.012), (hw, bt - 0.012), (hw, -d)] if lod < 2 else [(hw, bt), (hw, -d)]
    # explicit closed U profile, counter-clockwise
    prof = [(-(hw - eb), bt), (-(hw - eb), -d + 0.05), (hw - eb, -d + 0.05), (hw - eb, bt)] + outer + \
           [(-s, h) for (s, h) in reversed(outer)]
    seg = K.Acc(); K.extrude(seg, prof, 'steel', [0.0, 1.5], AS)
    if lod == 0:   # outside stiffener ribs in the kept band a in [0, 0.012]
        for sg in (1, -1):
            K.box(seg, (0.0, min(sg * hw, sg * (hw + 0.11)), -d + 0.02), (0.012, max(sg * hw, sg * (hw + 0.11)), bt - 0.012), 'steel')
    cap = cap_of(prof, 'steel')
    return {'seg': seg, 'cap': cap}


def girder(lod):
    d = 1.0; tw = 0.012
    if lod < 2:
        prof = [(0.2, 0), (-0.2, 0), (-0.2, -0.05), (-tw, -0.05), (-tw, -d), (-0.25, -d), (-0.25, -d - 0.05), (0.25, -d - 0.05),
                (0.25, -d), (tw, -d), (tw, -0.05), (0.2, -0.05)]
    else:
        prof = [(0.2, 0), (-0.2, 0), (-0.2, -d - 0.05), (0.2, -d - 0.05)]
    seg = K.Acc(); K.extrude(seg, prof, 'steel', [0.0, 1.5], AS)
    if lod == 0:
        for sg in (1, -1):
            K.box(seg, (0.0, min(sg * tw, sg * 0.19), -d), (0.015, max(sg * tw, sg * 0.19), -0.05), 'steel')
    cap = cap_of(prof, 'steel')
    return {'seg': seg, 'cap': cap}


def _post(acc, lod, h, w=0.09):
    """90 mm post (rounded square tube) on a 20 x 20 x 2 cm base plate with four anchor nuts"""
    if lod < 2:
        if lod == 0:
            K.rounded_box(acc, (0.0, -w / 2, 0.02), (w, w / 2, h - 0.076), 0.008, 'galv', seg=1, caps=(False, True))
            K.box(acc, (w / 2 - 0.10, -0.10, 0.0), (w / 2 + 0.10, 0.10, 0.02), 'galv', c=0.004)
            for bx in (-0.07, 0.07):
                for by in (-0.07, 0.07):
                    K.box(acc, (w / 2 + bx - 0.013, by - 0.013, 0.02), (w / 2 + bx + 0.013, by + 0.013, 0.042), 'galv')
        else:
            K.box(acc, (0.0, -w / 2, 0.0), (w, w / 2, h - 0.076), 'galv')
            K.box(acc, (w / 2 - 0.10, -0.10, 0.0), (w / 2 + 0.10, 0.10, 0.02), 'galv')
    else:
        K.extrude(acc, [(-w / 2, 0), (w / 2, 0), (w / 2, w), (-w / 2, w)], 'galv', [0.0, h - 0.07],
                  lambda u, v, t: (v, u, t))


def railing(lod):
    h, L = 1.0, 1.6
    seg = K.Acc(); _post(seg, lod, h)
    sides = 8 if lod == 0 else 4
    if lod < 2:
        K.tube(seg, [(0, 0, h - 0.038), (L, 0, h - 0.038)], 0.038, sides, 'galv')
        K.tube(seg, [(0, 0, 0.55 * h), (L, 0, 0.55 * h)], 0.021, sides, 'galv')
        K.tube(seg, [(0, 0, 0.14 * h), (L, 0, 0.14 * h)], 0.021, sides, 'galv')
    else:
        K.extrude(seg, [(-0.035, h - 0.07), (0.035, h - 0.07), (0.035, h), (-0.035, h)], 'galv', [0.0, L], AS)
        K.extrude(seg, [(-0.02, 0.53 * h), (0.02, 0.53 * h), (0.02, 0.57 * h), (-0.02, 0.57 * h)], 'galv', [0.0, L], AS)
    cap = K.Acc(); _post(cap, lod, h)
    if lod < 2:   # post top cap under the rail end
        K.box(cap, (0.0, -0.045, h - 0.076), (0.09, 0.045, h), 'galv')
    return {'seg': seg, 'cap': cap}


def screen(lod):
    h, L = 2.0, 2.0
    seg = K.Acc()
    if lod < 2:
        K.box(seg, (0.0, -0.05, 0.0), (0.10, 0.05, h), 'galv', c=0.004 if lod == 0 else 0.0)
        for z0 in (0.05, h - 0.06):
            K.extrude(seg, [(-0.03, z0), (0.03, z0), (0.03, z0 + 0.05), (-0.03, z0 + 0.05)], 'galv', [0.10, L], AS)
        K.extrude(seg, [(-0.004, 0.10), (0.004, 0.10), (0.004, h - 0.06), (-0.004, h - 0.06)], 'galv', [0.10, L], AS)
        if lod == 0:   # vertical panel stiffeners
            for a in (0.75, 1.40):
                K.box(seg, (a, -0.02, 0.10), (a + 0.03, 0.02, h - 0.06), 'galv')
    else:
        K.extrude(seg, [(-0.03, 0.05), (0.03, 0.05), (0.03, h), (-0.03, h)], 'galv', [0.0, L], AS)
    cap = K.Acc(); K.box(cap, (0.0, -0.05, 0.0), (0.10, 0.05, h), 'galv')
    return {'seg': seg, 'cap': cap}


def abut(lod):
    t, H = 1.0, 3.0
    c = 0.03 if lod == 0 else 0.0
    if lod < 2:
        prof = [(0.0, -0.8), (0.0, 0.0), (0.0, 0.35), (0.0, H - c), (-c, H), (-t, H), (-t, 0.0), (-t, -0.8)]
    else:
        prof = [(0.0, -0.8), (0.0, H), (-t, H), (-t, -0.8)]
    seg = K.Acc()
    if lod == 0:      # formwork panel joint at every module start on the exposed face
        grooved(seg, prof, 'conc', 2.0, lambda u, v: (-1.0, 0.0) if abs(u) < 1e-6 and 0.0 <= v <= H - c + 1e-6 else None)
    else:
        K.extrude(seg, prof, 'conc', [0.0, 2.0], AS)
    cap = cap_of(prof, 'conc')
    return {'seg': seg, 'cap': cap}


def wing(lod):
    t, H = 0.45, 2.0
    c = K.BEVEL_STRUCT if lod == 0 else 0.0
    f = t / 2; o = f + 0.05
    if lod == 0:      # coping 0.30 high, 5 cm overhang, 1.5 cm drip notch underneath, top crowned 1.5 cm
        half = [(f, -0.8), (f, 0.0), (f, 0.25), (f, H - 0.30), (f + 0.02, H - 0.30), (f + 0.02, H - 0.285), (f + 0.035, H - 0.285),
                (f + 0.035, H - 0.30), (o, H - 0.30), (o, H - 0.015 - c), (o - c, H - 0.015), (0.0, H)]
        prof = K._dedupe(half + [(-s, h) for (s, h) in reversed(half)])
    elif lod == 1:
        half = [(f, -0.8), (f, H - 0.30), (o, H - 0.30), (o, H - 0.015), (0.0, H)]
        prof = K._dedupe(half + [(-s, h) for (s, h) in reversed(half)])
    else:
        prof = [(f, -0.8), (f, H), (-f, H), (-f, -0.8)]
    seg = K.Acc()
    if lod == 0:
        grooved(seg, prof, 'conc', 2.0, lambda u, v: (-math.copysign(1.0, u), 0.0) if abs(abs(u) - f) < 1e-6 and v <= H - 0.30 + 1e-6 else None)
    else:
        K.extrude(seg, prof, 'conc', [0.0, 2.0], AS)
    cap = cap_of(prof, 'conc')
    return {'seg': seg, 'cap': cap}


def pier(lod):
    t, w, H = 0.8, 2.0, 5.0
    ch = 0.12 if lod < 2 else 0.0
    plan = [(-t / 2 + ch, -w), (t / 2 - ch, -w), (t / 2, -w + ch), (t / 2, w - ch), (t / 2 - ch, w), (-t / 2 + ch, w),
            (-t / 2, w - ch), (-t / 2, -w + ch)]
    plan = K._dedupe(plan)
    body = K.Acc()
    rings = [-1.0, 0.0, 0.4, H - 0.4] if lod < 2 else [-1.0, H - 0.4]
    K.extrude(body, plan, 'conc', rings, VERT, caps=(True, False))
    if lod < 2:       # cap: 0.25 m upright band over a 0.15 m 45-degree haunch, chamfered 3 cm
        cp = lambda dx, dy: K._dedupe([(-t / 2 - dx + ch, -w - dy), (t / 2 + dx - ch, -w - dy), (t / 2 + dx, -w - dy + ch), (t / 2 + dx, w + dy - ch),
                                      (t / 2 + dx - ch, w + dy), (-t / 2 - dx + ch, w + dy), (-t / 2 - dx, w + dy - ch), (-t / 2 - dx, -w - dy + ch)])
        cc = 0.03 if lod == 0 else 0.0
        rings = [[(x, y, H - 0.4) for x, y in cp(0.0, 0.0)], [(x, y, H - 0.25) for x, y in cp(0.15, 0.2)],
                 [(x, y, H - cc) for x, y in cp(0.15, 0.2)]]
        if cc:
            rings.append([(x, y, H) for x, y in cp(0.15 - cc, 0.2 - cc)])
        K.loft(body, rings, 'conc', caps=(False, True))
    else:
        K.box(body, (-t / 2 - 0.15, -w - 0.2, H - 0.4), (t / 2 + 0.15, w + 0.2, H), 'conc')
    return {'body': body}


def bearing(lod):
    b = K.Acc()
    if lod < 2:
        K.box(b, (-0.3, -0.35, -0.21), (0.3, 0.35, -0.09), 'conc', c=0.015 if lod == 0 else 0.0)
        K.box(b, (-0.175, -0.225, -0.09), (0.175, 0.225, -0.03), 'steel')
        K.box(b, (-0.2, -0.25, -0.03), (0.2, 0.25, 0.0), 'steel')
    else:
        K.box(b, (-0.3, -0.35, -0.21), (0.3, 0.35, 0.0), 'conc')
    return {'body': b}


H_MAST = 7.4


def mast(lod):
    H = H_MAST
    b = K.Acc()
    if lod == 0:      # block foundation, 5 cm chamfer on the top edges, grout bed
        K.loft(b, [[(x, y, -1.0) for x, y in K.rrect(0.8, 0.8, 0.0, 0)], [(x, y, 0.10) for x, y in K.rrect(0.8, 0.8, 0.0, 0)],
                   [(x, y, 0.15) for x, y in K.rrect(0.7, 0.7, 0.0, 0)]], 'conc', caps=(False, True))
        K.box(b, (-0.24, -0.24, 0.15), (0.24, 0.24, 0.165), 'conc')
    else:
        K.box(b, (-0.4, -0.4, -1.0), (0.4, 0.4, 0.15), 'conc')
    if lod == 0:      # gussets: four triangular plates welded to the flanges and the base plate
        for sy in (-1, 1):
            for sx in (-0.05, 0.05):
                K.hull(b, [(sx - 0.006, sy * 0.1, 0.18), (sx + 0.006, sy * 0.1, 0.18), (sx - 0.006, sy * 0.19, 0.18), (sx + 0.006, sy * 0.19, 0.18),
                           (sx - 0.006, sy * 0.1, 0.40), (sx + 0.006, sy * 0.1, 0.40)], 'galv')
    if lod < 2:
        hp = [(-0.08, 0.1), (-0.08, 0.088), (-0.004, 0.088), (-0.004, -0.088), (-0.08, -0.088), (-0.08, -0.1),
              (0.08, -0.1), (0.08, -0.088), (0.004, -0.088), (0.004, 0.088), (0.08, 0.088), (0.08, 0.1)]
        K.extrude(b, hp, 'galv', [0.18, 0.4, H - 0.05, H], VERT)
        K.box(b, (-0.2, -0.2, 0.165), (0.2, 0.2, 0.18), 'galv', c=0.004 if lod == 0 else 0.0)
        K.box(b, (-0.1, -0.11, H), (0.1, 0.11, H + 0.012), 'galv')
        if lod == 0:
            for bx in (-0.15, 0.15):
                for by in (-0.15, 0.15):
                    K.box(b, (bx - 0.022, by - 0.022, 0.18), (bx + 0.022, by + 0.022, 0.21), 'galv')
                    K.tube(b, [(bx, by, 0.21), (bx, by, 0.25)], 0.012, 6, 'galv', caps=True)
            for z in (H - 1.8, H - 0.6):   # cantilever hinge brackets on the +s flange
                K.box(b, (-0.06, 0.1, z - 0.06), (0.06, 0.14, z + 0.06), 'galv')
    else:
        K.extrude(b, [(-0.08, -0.1), (0.08, -0.1), (0.08, 0.1), (-0.08, 0.1)], 'galv', [0.15, H], VERT, caps=(False, True))
    return {'body': b}


R_CANT = 2.5


def cantilever(lod):
    r = R_CANT; lo, hi = 0.7, r - 0.9
    b = K.Acc()
    if lod == 2:
        K.obox(b, (0.0, 0.0, 0.0), (0.0, r + 0.3, 0.45), 0.06, 0.06, 'galv', up=(1, 0, 0))
        K.obox(b, (0.0, 0.0, 1.2), (0.0, r * 0.65, 0.45 * (r * 0.65) / (r + 0.3)), 0.05, 0.05, 'galv', up=(1, 0, 0))
        return {'body': b}
    sides = 8 if lod == 0 else 5
    zt = lambda s: 0.45 * s / (r + 0.3)      # main tube height along s
    main = [(0.0, s, zt(s)) for s in (0.0, 0.6, lo, hi, r - 0.6, r + 0.3)]
    K.tube(b, main, 0.03, sides, 'galv', caps=True)
    s_join = r * 0.65
    K.tube(b, [(0.0, 0.0, 1.2), (0.0, 0.6, 1.2 + (zt(s_join) - 1.2) * 0.6 / s_join), (0.0, lo, 1.2 + (zt(s_join) - 1.2) * lo / s_join),
               (0.0, s_join, zt(s_join))], 0.021, sides, 'galv', caps=True)
    K.tube(b, [(0.0, r - 0.6, zt(r - 0.6)), (0.0, r, -0.30)], 0.015, sides, 'galv', caps=True)   # register arm
    # insulators near the mast (steel slot = dark)
    for (s0, z0, s1, z1, rr) in ((0.08, zt(0.08), 0.5, zt(0.5), 0.045), (0.08, 1.2 + (zt(s_join) - 1.2) * 0.08 / s_join, 0.45,
                                                                       1.2 + (zt(s_join) - 1.2) * 0.45 / s_join, 0.04)):
        K.tube(b, [(0.0, s0, z0), (0.0, s1, z1)], rr, sides, 'steel', caps=True)
        if lod == 0:
            for k in range(1, 6):
                f = k / 6.0
                p = (0.0, s0 + (s1 - s0) * f, z0 + (z1 - z0) * f)
                q = (0.0, p[1] + 0.012, p[2] + 0.012 * (z1 - z0) / (s1 - s0))
                K.tube(b, [p, q], rr + 0.03, sides, 'steel', caps=True)
    K.box(b, (-0.04, r - 0.05, -0.36), (0.04, r + 0.05, -0.27), 'galv')               # contact-wire clamp
    K.box(b, (-0.05, r + 0.12, zt(r + 0.2) - 0.03), (0.05, r + 0.28, zt(r + 0.2) + 0.09), 'galv')   # messenger support
    return {'body': b}


def beam(lod):
    L, w, h = 2.0, 0.18, 0.32
    b = K.Acc()
    if lod == 2:
        K.extrude(b, [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)], 'galv', [0.0, L], AS)
        return {'seg': b}
    cs = 0.045
    for sy in (-1, 1):
        for sz in (-1, 1):
            y0 = sy * w / 2; z0 = sz * h / 2
            if lod == 0:   # L angle chord
                prof = [(y0, z0), (y0 - sy * cs, z0), (y0 - sy * cs, z0 - sz * 0.006), (y0 - sy * 0.006, z0 - sz * 0.006),
                        (y0 - sy * 0.006, z0 - sz * cs), (y0, z0 - sz * cs)]
            else:
                prof = [(y0, z0), (y0 - sy * cs, z0), (y0 - sy * cs, z0 - sz * cs), (y0, z0 - sz * cs)]
            K.extrude(b, prof, 'galv', [0.0, L], AS)
    for sy in (-1, 1):   # zig-zag lacing on both faces
        y = sy * (w / 2 - 0.004)
        for a0, a1, z0, z1 in ((0.0, L / 2, -h / 2 + 0.02, h / 2 - 0.02), (L / 2, L, h / 2 - 0.02, -h / 2 + 0.02)):
            K.obox(b, (a0, y, z0), (a1, y, z1), 0.035, 0.006, 'galv', up=(0, 1, 0))
    if lod == 0:   # lacing on top and bottom
        for z in (-h / 2 + 0.004, h / 2 - 0.004):
            K.obox(b, (0.0, -w / 2 + 0.02, z), (L / 2, w / 2 - 0.02, z), 0.03, 0.006, 'galv', up=(0, 0, 1))
            K.obox(b, (L / 2, w / 2 - 0.02, z), (L, -w / 2 + 0.02, z), 0.03, 0.006, 'galv', up=(0, 0, 1))
    return {'seg': b}


# ===================================================================== contract data
SL = lambda lo, hi, d0, d1, a0, a1: {'mode': 'slice', 'lo': lo, 'hi': hi, 'default': [d0, d1], 'anchor': [a0, a1]}
TILE = lambda L, m0, m1, lo=0.0: {'mode': 'tile', 'L': L, 'min': m0, 'max': m1, 'lo': lo}
FIX = {'mode': 'fixed'}
SINGLE = {'mode': 'single'}
FINE = 600

PARTS = {
    'deck_conc': dict(build=deck_conc, record={'k': 'deck', 'style': 'conc'}, poly='3d', ctx='tile',
                      a=TILE(1.0, 0.8, 1.25), s=SL(-0.65, 0.65, -1.0, 1.0, '-hw', 'hw'), h=SL(-0.45, -0.10, -0.6, 0.0, '-d', 0),
                      cap={'start': True, 'end': True},
                      fixed={'eb': 0.45, 'bt': 0.30, 'drip': 0.12, 'slabTop': -0.05},
                      attach={'railingFoot': ['*', '+-(hw+eb/2)', 'bt'], 'soffit': '-d', 'dripNose': '-d-0.12', 'runningSurface': 0},
                      note='concrete slab with edge beams (concedge), fascia drip nose 0.12 below and 0.12 deep, soffit inset 0.12'),
    'deck_steel': dict(build=deck_steel, record={'k': 'deck', 'style': 'steel'}, poly='3d', ctx='tile',
                       a=TILE(1.5, 1.2, 1.8, 0.012), s=SL(-1.2, 1.2, -1.5, 1.5, '-hw', 'hw'), h=SL(-0.40, 0.0, -0.5, 0.0, '-d', 0),
                       cap={'start': True, 'end': True}, fixed={'eb': 0.06, 'bt': 0.15, 'plate': 0.05, 'walkwayLip': 0.12},
                       attach={'railingFoot': ['*', '+-(hw+0.25)', 'bt'], 'girderTop': '-d'},
                       note='steel ballast trough: bottom plate at -d, side plates to bt, outer walkway lip and ribs'),
    'girder': dict(build=girder, record={'k': 'girder'}, poly='3d', ctx='tile',
                   a=TILE(1.5, 1.2, 1.8, 0.015), s=FIX, h=SL(-0.9, -0.1, -1.0, 0.0, '-d', 0),
                   cap={'start': True, 'end': True}, fixed={'web': 0.012, 'topFlange': [0.4, 0.05], 'bottomFlange': [0.5, 0.05], 'stiffener': 1.5},
                   attach={'topFlange': 0, 'bottom': '-d-0.05'},
                   note='plate girder, stiffener pair at each module start'),
    'railing': dict(build=railing, record={'k': 'railing'}, poly='3d', ctx='railing', fine=True,
                    a=TILE(1.6, 1.4, 1.8, 0.09), s=FIX, h={'mode': 'scale', 'default': 1.0, 'anchor': 'h'},
                    cap={'start': False, 'end': True}, fixed={'post': 0.09, 'basePlate': [0.2, 0.2, 0.02], 'rails': [0.076, 0.042, 0.042], 'railH': ['h', '0.55h', '0.14h']},
                    attach={'foot': 0},
                    note='post at each module start; cap = closing post at the end only'),
    'screen': dict(build=screen, record={'k': 'screen'}, poly='3d', ctx='railing', fine=True,
                   a=TILE(2.0, 1.6, 2.4, 0.10), s=FIX, h={'mode': 'scale', 'default': 2.0, 'anchor': 'h'},
                   cap={'start': False, 'end': True}, attach={'foot': 0}, note='touch-protection panel, post at module start'),
    'abut': dict(build=abut, record={'k': 'abut'}, poly='2d', ctx='wall',
                 a=TILE(2.0, 1.0, 3.0), s=SL(-0.9, -0.1, -1.0, 0.0, '-t', 0), h=SL(0.05, 2.9, 0.0, 3.0, 'g', 'z'),
                 cap={'start': True, 'end': True},
                 params={'pts': 'a -> b (out on the LEFT)', 'g': 'lerp ga -> gb', 'z': 'lerp za -> zb (seat = soffit)'},
                 attach={'seat': 'z', 'face': 's = 0', 'foundation': 'g - 0.8'}, minHeight=0.2,
                 note='abutment wall, face at s = 0 facing +s (into the opening), seat edge chamfer'),
    'wing': dict(build=wing, record={'k': 'wing'}, poly='2d', ctx='wall',
                 a=TILE(2.0, 1.0, 3.0), s=SL(-0.1, 0.1, -0.225, 0.225, '-t/2', 't/2'), h=SL(0.05, 1.68, 0.0, 2.0, 'g', 'top'),
                 cap={'start': True, 'end': True}, params={'pts': 'centre line', 'g': 'per point', 'top': 'per point'},
                 fixed={'cap': 0.30, 'capOverhang': 0.05, 'dripNotch': 0.015, 'crown': 0.015, 'panelJoint': [0.024, 0.012], 'foundation': 0.8}, minHeight=0.35,
                 attach={'top': 'cap top = terrain behind (flush)', 'foundation': 'g - 0.8'},
                 note='symmetric wall with cap; top follows the per-point terrain (vertical stretch only)'),
    'pier': dict(build=pier, record={'k': 'pier'}, poly='single', ctx='ground',
                 a=SL(-0.25, 0.25, -0.4, 0.4, '-t/2', 't/2'), s=SL(-1.7, 1.7, -2.0, 2.0, '-w', 'w'), h=SL(0.05, 4.55, 0.0, 5.0, 'g', 'z1'),
                 fixed={'cap': 0.4, 'capHaunch': 0.15, 'capOverhang': [0.15, 0.2], 'foundation': 1.0, 'cornerChamfer': 0.12},
                 attach={'top': 'z1 (soffit or bearing plinth)'}, minHeight=0.9, note='wall pier, chamfered corners, cap'),
    'bearing': dict(build=bearing, record={'k': 'bearing (optional)'}, poly='single', ctx='none', fine=True,
                    a=FIX, s=FIX, h=FIX, attach={'top': 'soffit (h = 0)', 'bottom': -0.21}, note='plinth + elastomer pad + top plate'),
    'mast': dict(build=mast, record={'k': 'mast'}, poly='single', ctx='ground', fine=True,
                 a=FIX, s=FIX, h=SL(0.3, H_MAST - 0.05, 0.0, H_MAST, 'g', 'z1'),
                 params={'a': 'track axis ax', 's': '+s toward the track'},
                 fixed={'section': [0.16, 0.20], 'foundation': [0.8, 0.8, 1.15]},
                 attach={'cantileverHinge': [0, 0.10, 'z1-1.8'], 'cantileverStay': [0, 0.10, 'z1-0.6'], 'portalBeam': 'z1-0.4'},
                 note='H-section mast (flanges 0.16 x 12 mm, web 8 mm) on a chamfered concrete block with grout bed, base plate with four gussets, anchor nuts with bolt ends, cap plate, hinge brackets'),
    'cantilever': dict(build=cantilever, record={'k': 'cant (optional) {c, ax, to, z, r}'}, poly='single', ctx='none', fine=True,
                       a=FIX, s=SL(0.7, R_CANT - 0.9, 0.0, R_CANT, 0, 'r'), h=FIX,
                       params={'origin': 'hinge on the mast flange face, h relative to z (default z1 - 1.8)'},
                       attach={'contactWire': ['0', 'r', -0.30], 'messenger': ['0', 'r+0.2', 0.45]},
                       note='tube cantilever with insulators and register arm'),
    'beam': dict(build=beam, record={'k': 'beam'}, poly='3d', ctx='tile', fine=True,
                 a=TILE(2.0, 1.5, 2.5), s=FIX, h=FIX, cap={'start': False, 'end': False},
                 fixed={'section': [0.18, 0.32]}, attach={'centreLine': 'a -> b'}, note='lattice portal beam'),
}
PARTS['wall'] = dict(PARTS['wing'], record={'k': 'wall'}, note='retaining wall along a road: same module as wing')


BEVEL = {'deck_conc': 0.02, 'abut': 0.02, 'wing': 0.02, 'wall': 0.02, 'pier': 0.03,
         'railing': 0.0, 'cantilever': 0.0, 'beam': 0.0, 'mast': 0.0}   # tiled / thin members: modelled chamfers only (budget)


def context_for(spec, node_acc):
    ctx = spec['ctx']; L = spec['a'].get('L', 0)
    out = []
    if ctx in ('tile', 'railing', 'wall') and L:
        out += [shifted(node_acc, L), shifted(node_acc, -L)]
    if ctx == 'railing':
        a = K.Acc(); a.poly([(-3, -0.25, 0), (5, -0.25, 0), (5, 0.25, 0), (-3, 0.25, 0)], 'conc'); out.append(a)
    if ctx in ('wall', 'ground'):
        out.append(ground_plane(0.0, 8.0))
    if spec['build'] is girder:
        a = K.Acc(); a.poly([(-3, -1, 0.001), (5, -1, 0.001), (5, 1, 0.001), (-3, 1, 0.001)], 'steel'); out.append(a)
    return out


def main():
    os.makedirs(OUT, exist_ok=True)
    K.clear_scene()
    mats = K.materials()
    K.textures(os.path.join(OUT, 'tex'))
    tris = {p: [0, 0, 0] for p in PARTS}
    nodes = {p: [] for p in PARTS}
    bounds = {}
    for lod in range(3):
        K.clear_scene()
        lod_objs = []
        for pname, spec in PARTS.items():
            accs = spec['build'](lod)
            objs = []
            for nname, acc in accs.items():
                if lod == 0 and nname != 'cap':      # method pass: bevel convex edges (struct 3 cm on concrete, 8 mm on steel)
                    MP.bevel(acc, BEVEL.get(pname, 0.008))
                ob = K.to_object(f'{pname}.{nname}', acc, mats)
                K.box_uv(ob)
                MP.finish(ob)
                K.bake_ao(ob, context_for(spec, acc) if nname != 'cap' else [])   # STYLE.md AO (kitlib defaults)
                MP.edge(ob, 1.0)    # arris highlight: bevel faces lifted by 1 / EDGE_BASE (bridgekit.js reads COLOR_0 raw)
                objs.append(ob)
                tris[pname][lod] += K.tri_count(ob)
                if lod == 0:
                    nodes[pname].append(nname)
                    if nname in ('seg', 'body'):
                        xs = [v[0] for v in acc.v]; ys = [v[1] for v in acc.v]; zs = [v[2] for v in acc.v]
                        bounds[pname] = [[round(min(xs), 3), round(min(ys), 3), round(min(zs), 3)], [round(max(xs), 3), round(max(ys), 3), round(max(zs), 3)]]
            K.export_glb(os.path.join(OUT, f'{pname}_lod{lod}.glb'), objs)
            lod_objs += objs
        K.export_glb(os.path.join(OUT, f'bridges_lod{lod}.glb'), lod_objs)
        print('LOD', lod, 'done', flush=True)

    kit = {
        'kit': 'swiss-bridges', 'version': 1, 'contract': 'SCRATCH/swiss/kit/KIT_CONTRACT.md', 'units': 'm',
        'generator': 'playground/switzerland/tools/blender/build_bridge_kit.py',
        'frame': 'part frame (a along, s left, h up) = glTF (X, -Z, Y)',
        'uv': 'metres, box projection on deformed part coords: |n_a| -> (s, h), |n_s| -> (a, h), |n_h| -> (a, s)',
        'aoAttr': 'COLOR_0 (per face corner, linear grey, 1 = open)',
        'files': {'combined': 'bridges_lod{n}.glb', 'perPart': '{part}_lod{n}.glb', 'nodeName': '{part}.{node}'},
        'materials': {
            'conc': {'pal': 44, 'albedo': 'tex/conc_albedo.png', 'normal': 'tex/conc_normal.png', 'tile': 2.0},
            'concedge': {'pal': 44, 'albedo': 'tex/concedge_albedo.png', 'normal': 'tex/conc_normal.png', 'tile': 2.0},
            'steel': {'pal': 45, 'albedo': 'tex/steel_albedo.png', 'tile': 2.0},
            'galv': {'pal': 46, 'albedo': 'tex/galv_albedo.png', 'tile': 1.0},
        },
        'lodDist': K.LOD_DIST, 'style': 'SCRATCH/swiss/kit/STYLE.md',
        'ao': {'dist': K.AO_DIST, 'strength': K.AO_STRENGTH, 'floor': K.AO_FLOOR},
        'edgeLight': {'base': 1.0, 'bevelLift': round(1 / K.EDGE_BASE, 4), 'note': 'method pass 2026-12-17: LOD0 bevels; COLOR_0 = AO on faces, min(1, AO / 0.93) on bevel faces (nothing to divide out)'},
        'parts': {},
    }
    for pname, spec in PARTS.items():
        e = {'record': spec['record'], 'polyline': spec['poly'], 'nodes': nodes[pname],
             'a': spec['a'], 's': spec['s'], 'h': spec['h'], 'tris': tris[pname], 'bounds': bounds.get(pname), 'note': spec['note']}
        for k in ('cap', 'params', 'fixed', 'attach', 'minHeight'):
            if k in spec:
                e[k] = spec[k]
        if spec.get('fine'):
            e['cull'] = FINE
        kit['parts'][pname] = e
    for mname, info in kit['materials'].items():   # STYLE.md: textures are detail maps, applied as tex / texMean x palette colour
        info['texMean'] = K.TEX_MEAN.get(os.path.basename(info['albedo']))
        info['paletteSlot'] = {'conc': 'roads.44', 'concedge': 'roads.44', 'steel': 'roads.45', 'galv': 'roads.46'}[mname]
    with open(os.path.join(OUT, 'kit.json'), 'w') as f:
        json.dump(kit, f, indent=1)
    print('TRIS', json.dumps(tris), flush=True)


main()
