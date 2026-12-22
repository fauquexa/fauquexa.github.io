"""Method pass (STYLE.md section 6) for parts that are not modelled as hero parts: the same finish the hero parts get,
applied to an existing builder's accumulator without changing its outline, names, frames or attach points.

  bevel(acc, width, angle)   LOD0 only: bevel every convex edge sharper than `angle` on the faces that use box UVs.
                             Faces with explicit (atlas) UVs and faces that duplicate another face's corners
                             (double-sided cards) are kept as they are, so sign faces and thin cards survive.
  finish(ob)                 weld (only if it loses no face) + face-area-weighted normals, before the AO bake.
  edge(ob, base)             after the AO bake: COLOR_0 x base on faces, x 1 on bevel faces (kitlib.edge_light).
                             base = kitlib.EDGE_BASE for kits whose app code divides it out (kit.json edgeLight);
                             base = 1.0 lifts bevel faces by 1 / EDGE_BASE instead (kits whose loader reads AO raw).
"""
import math

import bmesh
import numpy as np

import kitlib as K


def bevel(acc, width=0.008, angle=50.0, segments=1):
    if width <= 0:
        return acc
    keep, rest = [], []
    seen = set()
    uv = getattr(acc, 'uv', None)
    for i, (idx, m, s) in enumerate(acc.f):
        key = frozenset(tuple(round(c, 5) for c in acc.v[j]) for j in idx)
        if (uv is not None and uv[i] is not None) or key in seen or len(idx) < 3:
            keep.append(i)
        else:
            rest.append(i)
        seen.add(key)
    if not rest:
        return acc
    sub = type(acc)()
    remap = {}
    for i in rest:
        idx, m, s = acc.f[i]
        ids = []
        for j in idx:
            if j not in remap:
                remap[j] = sub.vert(acc.v[j])
            ids.append(remap[j])
        sub.f.append((tuple(ids), m, s))
        if hasattr(sub, 'uv'):
            sub.uv.append(None)
    nf = len(sub.f)
    try:
        K.bevel_acc(sub, width, segments, angle)
    except Exception as e:          # never lose a part to a bevel failure
        print('method_pass.bevel skipped:', e)
        return acc
    if len(sub.f) < nf:             # bmesh refused faces (overlaps): keep the original
        return acc
    out = type(acc)()
    for p in sub.v:
        out.v.append(p)
    if hasattr(out, '_ix'):
        out._ix = {}
    out.f = list(sub.f)
    if hasattr(out, 'uv'):
        out.uv = [None] * len(out.f)
    base = len(out.v)
    vm = {}
    for i in keep:
        idx, m, s = acc.f[i]
        ids = []
        for j in idx:
            if j not in vm:
                vm[j] = len(out.v); out.v.append(acc.v[j])
            ids.append(vm[j])
        out.f.append((tuple(ids), m, s))
        if hasattr(out, 'uv'):
            out.uv.append(uv[i] if uv is not None else None)
    acc.v[:] = out.v; acc.f[:] = out.f
    if hasattr(acc, 'uv'):
        acc.uv[:] = out.uv
    if hasattr(acc, '_ix'):
        acc._ix = {}
    return acc


def finish(ob, crease=K.CREASE):
    n0 = len(ob.data.polygons)
    bm = bmesh.new(); bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    if len(bm.faces) == n0:
        bm.to_mesh(ob.data); ob.data.update()
    bm.free()
    K.weighted_normals(ob, crease)


def edge(ob, base=K.EDGE_BASE):
    if base >= 0.999:
        attr = ob.data.color_attributes.get('AO')
        if attr is None:
            return
        n = len(ob.data.loops)
        before = np.zeros(n * 4, np.float32); attr.data.foreach_get('color', before)
        K.edge_light(ob, base=K.EDGE_BASE)
        after = np.zeros(n * 4, np.float32); attr.data.foreach_get('color', after)
        b = before.reshape(-1, 4); a = after.reshape(-1, 4)
        lit = np.abs(a[:, 0] - b[:, 0]) < 1e-6          # bevel faces were left at x 1
        a[:, :3] = np.where(lit[:, None], np.minimum(1.0, b[:, :3] / K.EDGE_BASE), b[:, :3])
        attr.data.foreach_set('color', a.ravel())
    else:
        K.edge_light(ob, base=base)
