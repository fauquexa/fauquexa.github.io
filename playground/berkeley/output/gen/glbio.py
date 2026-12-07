"""Small GLB reader/writer shared by bake_z.py, bake_trees.py, merge_zones.py (numpy only).

All campus GLBs share one layout: one node per mesh, one triangle primitive per mesh (POSITION + TEXCOORD_0 + uint32
index, no node transforms, one bufferView per accessor), written by trimesh.
"""
import json, struct, os
import numpy as np

BAKED_Z = 110574 / 111320          # same constant as bakedscale.js
COMP = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8, 5122: np.int16, 5120: np.int8}
NCOMP = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def read_glb(src):
    d = src if isinstance(src, (bytes, bytearray)) else open(src, 'rb').read()
    assert d[:4] == b'glTF'
    jl = struct.unpack('<I', d[12:16])[0]
    j = json.loads(d[20:20 + jl])
    off = 20 + jl
    bl = struct.unpack('<I', d[off:off + 4])[0]
    return j, bytearray(d[off + 8:off + 8 + bl])


def pack_glb(j, binb):
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * ((4 - len(js) % 4) % 4)
    binb = bytes(binb) + b'\0' * ((4 - len(binb) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(binb)
    return b'glTF' + struct.pack('<II', 2, total) + struct.pack('<I', len(js)) + b'JSON' + js + struct.pack('<I', len(binb)) + b'BIN\0' + binb


def write_glb(path, j, binb):
    j['buffers'][0]['byteLength'] = len(binb)
    tmp = path + '.tmp'
    with open(tmp, 'wb') as f:
        f.write(pack_glb(j, binb))
    os.replace(tmp, path)


def check_layout(j):
    seen = set()
    for a in j['accessors']:
        assert a['bufferView'] not in seen, 'accessors share a bufferView'
        seen.add(a['bufferView'])
    for n in j['nodes']:
        assert not any(k in n for k in ('translation', 'rotation', 'scale', 'matrix')), 'node transforms not supported'
    assert not j.get('extensionsUsed'), 'extensions not supported: %s' % j.get('extensionsUsed')


def acc_view(j, b, ai):
    """Writable (count, ncomp) strided view of an accessor inside bytearray b."""
    a = j['accessors'][ai]; bv = j['bufferViews'][a['bufferView']]
    n = NCOMP[a['type']]; dt = np.dtype(COMP[a['componentType']])
    o = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    st = bv.get('byteStride') or dt.itemsize * n
    return np.ndarray((a['count'], n), dtype=dt, buffer=b, offset=o, strides=(st, dt.itemsize))


def prim_list(j):
    out = []
    for mi, m in enumerate(j['meshes']):
        for pi, p in enumerate(m['primitives']):
            assert p.get('mode', 4) == 4
            out.append((mi, pi, p))
    return out


def stamp(j, **extra):
    s = j['scenes'][j.get('scene', 0)]
    ex = s.setdefault('extras', {}); ex['zBaked'] = 1; ex.update(extra)
    j['asset'].setdefault('extras', {})['zBaked'] = 1


def is_stamped(j):
    return bool(j['scenes'][j.get('scene', 0)].get('extras', {}).get('zBaked'))


def scale_z(arr):
    """Exactly what bakedscale.js does per vertex: float32 z -> double * BAKED_Z -> float32."""
    arr[:, 2] = (arr[:, 2].astype(np.float64) * BAKED_Z).astype(np.float32)


def set_minmax(a, arr):
    mn, mx = arr.min(0), arr.max(0)
    if arr.dtype == np.float32:
        a['min'] = [float(v) for v in mn]; a['max'] = [float(v) for v in mx]
    else:
        a['min'] = [int(v) for v in mn]; a['max'] = [int(v) for v in mx]


def bake_z_inplace(j, b):
    """Scale every vertex z (and the normals' z) in the bytearray b; update accessor bounds. Returns False if already stamped."""
    if is_stamped(j):
        return False
    check_layout(j)
    done = set()
    for _, _, p in prim_list(j):
        for name, ai in p['attributes'].items():
            if ai in done or name not in ('POSITION', 'NORMAL'):
                continue
            done.add(ai)
            v = acc_view(j, b, ai)
            assert v.dtype == np.float32 and v.shape[1] == 3
            if name == 'POSITION':
                scale_z(v)
                set_minmax(j['accessors'][ai], v)
            else:
                x, y, z = v[:, 0].astype(np.float64), v[:, 1].astype(np.float64), v[:, 2].astype(np.float64) / BAKED_Z
                l = np.sqrt(x * x + y * y + z * z); l[l == 0] = 1
                v[:, 0] = x / l; v[:, 1] = y / l; v[:, 2] = z / l
                set_minmax(j['accessors'][ai], v)
    stamp(j)
    return True


def rebuild_bin(j, chunks):
    """chunks: {accessor index: ndarray}. Rewrites every listed accessor/bufferView (tight, 4-byte aligned) and returns the
    new bin bytes; accessors not listed must not exist."""
    assert len(chunks) == len(j['accessors'])
    out = bytearray()
    for ai in sorted(chunks, key=lambda i: j['accessors'][i]['bufferView']):
        arr = np.ascontiguousarray(chunks[ai]); a = j['accessors'][ai]; bv = j['bufferViews'][a['bufferView']]
        while len(out) % 4: out.append(0)
        bv['byteOffset'] = len(out); bv['byteLength'] = arr.nbytes; bv.pop('byteStride', None)
        a['byteOffset'] = 0; a['count'] = int(arr.shape[0])
        a['componentType'] = {np.dtype(np.float32): 5126, np.dtype(np.uint32): 5125, np.dtype(np.uint16): 5123}[arr.dtype]
        arr2 = arr if arr.ndim > 1 else arr[:, None]
        if len(arr2):
            set_minmax(a, arr2)
        out += arr.tobytes()
    while len(out) % 4: out.append(0)
    return out
