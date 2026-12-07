"""Merge the generic-building zone GLBs per material (PERF.md item 9): fewer draw calls.

The 10 files in zones/ hold 367 meshes (one per material per zone, the same 48 material names everywhere). This reads them
(the zfix-ed files, z scaled like bakedscale.js: a stamped file is used as is, an unstamped one is scaled in memory), splits
every triangle by the position of its centroid into --cells (1, 2 or 4; default 4: kd split at the median x, then the median
z of each half, rounded to 5 m), and writes ONE mesh per material per cell: `zones_merged/zone_m_<cell>.glb` (stamped zBaked),
plus `zones_merged.json`. POSITION, TEXCOORD_0 and uint32 index as before; vertices are not welded or reordered (each
source mesh keeps its vertex order), triangles keep their winding, the material definitions are identical copies.

    python gen/merge_zones.py [--cells 4] [--out output/zones_merged] [--src output/zones]       # staging: zones_merged/ + zones_merged.json
    python gen/merge_zones.py --install      # what the live map reads: zone_m_*.glb go into zones/ and manifest.json is switched
    python gen/merge_zones.py --uninstall    # back to the 10 original zone files

--install writes the merged files next to the originals in zones/, replaces `zones` in manifest.json by the merged entries
(glb './berkeley/output/zones/zone_m_<cell>.glb', bounds in the map scale), keeps the old list as `zones_src`, and sets
`zones_merged: true` (app.js shares one material per name when it is set). The 10 original zone files stay (they are the input
of this script, and --uninstall needs them); they are not loaded by the map once installed, so they can be deleted from the
deployed folder if size matters. Source files are the zones/*.glb that are not zone_m_*.

zones_merged.json: { zones: [ { id: 'zone_m_nw', name, glb, bounds_xz (map scale), tris, meshes, from: [source zone ids] } ] }
The ids start with `zone_` (app.js tells zone groups apart by that prefix). The bounds are in the map's scale already: do
not run them through unstretchManifest. The old zones/ and manifest.json stay for anything that does not know the merged set
(lab.html). Run `python gen/zfix.py --check zones_merged/*.glb` on the result to see the overlap report is unchanged.
"""
import sys, os, glob, json, time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import glbio

OUT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
args = sys.argv[1:]
arg = lambda k, d=None: args[args.index(k) + 1] if k in args else d
cells_n = int(arg('--cells', 4)); dst = arg('--out', os.path.join(OUT, 'zones_merged')); srcd = arg('--src', os.path.join(OUT, 'zones'))
install = '--install' in args
t0 = time.time()
MAN = os.path.join(OUT, 'manifest.json')
if '--uninstall' in args:
    man = json.load(open(MAN))
    if 'zones_src' in man:
        man['zones'] = man.pop('zones_src')
    man.pop('zones_merged', None)
    json.dump(man, open(MAN, 'w'), indent=2)
    for f in glob.glob(os.path.join(srcd, 'zone_m_*.glb')): os.remove(f)
    print('manifest.json back to the original zones; zone_m_*.glb removed'); sys.exit(0)
if install: dst = srcd

src = []        # per source prim
mat_json, mat_order = {}, []
for f in sorted(glob.glob(os.path.join(srcd, 'zone_[0-9]*.glb'))):
    j, b = glbio.read_glb(f); glbio.check_layout(j); glbio.bake_z_inplace(j, b)
    zid = os.path.basename(f)[:-4]
    for mi, pi, p in glbio.prim_list(j):
        m = j['materials'][p['material']]; name = m['name']
        if name in mat_json:
            assert mat_json[name] == m, f'material {name} differs between zones'
        else:
            mat_json[name] = m; mat_order.append(name)
        pos = np.array(glbio.acc_view(j, b, p['attributes']['POSITION']))
        uv = np.array(glbio.acc_view(j, b, p['attributes']['TEXCOORD_0'])) if 'TEXCOORD_0' in p['attributes'] else None      # some materials (frames, water, lamps) have no UV
        idx = np.array(glbio.acc_view(j, b, p['indices'])).reshape(-1, 3).astype(np.int64)
        c = pos[idx][:, :, [0, 2]].astype(np.float64).mean(1)
        src.append(dict(zone=zid, mat=name, pos=pos, uv=uv, idx=idx, cen=c))
allc = np.concatenate([s['cen'] for s in src]); ntri = len(allc)
rnd = lambda v: float(np.round(v / 5) * 5)
if cells_n == 1:
    cell_names, cut = ['all'], None
elif cells_n == 2:
    cell_names, cut = ['w', 'e'], rnd(np.median(allc[:, 0]))
else:
    xs = rnd(np.median(allc[:, 0]))
    zs = {'w': rnd(np.median(allc[allc[:, 0] < xs, 1])), 'e': rnd(np.median(allc[allc[:, 0] >= xs, 1]))}
    cell_names, cut = ['nw', 'ne', 'sw', 'se'], (xs, zs)


def cell_of(c):
    if cells_n == 1: return np.zeros(len(c), int)
    if cells_n == 2: return (c[:, 0] >= cut).astype(int)
    xs, zs = cut
    east = c[:, 0] >= xs
    south = c[:, 1] >= np.where(east, zs['e'], zs['w'])
    return east.astype(int) + 2 * south.astype(int)        # nw 0, ne 1, sw 2, se 3


for s in src: s['cell'] = cell_of(s['cen'])
print('cut', cut, 'triangles', ntri)

os.makedirs(dst, exist_ok=True)
zones_out, meshes_in, meshes_out = [], len(src), 0
for ci, cname in enumerate(cell_names):
    cid = f'zone_m_{cname}'
    j = {'asset': {'version': '2.0', 'generator': 'berkeley gen/merge_zones.py'}, 'scene': 0, 'scenes': [{'nodes': []}], 'nodes': [], 'meshes': [],
         'materials': [], 'accessors': [], 'bufferViews': [], 'buffers': [{'byteLength': 0}]}
    chunks = {}; tris = 0; froms = set(); bmin = np.full(3, np.inf); bmax = np.full(3, -np.inf)
    for name in mat_order:
        P, U, I, off = [], [], [], 0
        for s in src:
            if s['mat'] != name: continue
            keep = s['idx'][s['cell'] == ci]
            if not len(keep): continue
            used = np.zeros(len(s['pos']), bool); used[keep.ravel()] = True
            remap = np.cumsum(used) - 1
            P.append(s['pos'][used]); U.append(None if s['uv'] is None else s['uv'][used]); I.append((remap[keep] + off).ravel()); off += int(used.sum()); froms.add(s['zone'])
        if not P: continue
        assert all((u is None) == (U[0] is None) for u in U), f'{name}: UV on some source meshes only'
        pos, uv, idx = np.concatenate(P), (None if U[0] is None else np.concatenate(U)), np.concatenate(I).astype(np.uint32)
        assert off < 2**32
        k = len(j['meshes']); a = len(j['accessors']); bv = len(j['bufferViews'])
        nm = f'{cid}_{name}'
        j['materials'].append(dict(mat_json[name]))
        nacc = 2 if uv is None else 3
        j['bufferViews'] += [{'buffer': 0, 'byteOffset': 0, 'byteLength': 0} for _ in range(nacc)]
        j['accessors'] += [{'componentType': 5125, 'type': 'SCALAR', 'bufferView': bv, 'count': len(idx)},
                           {'componentType': 5126, 'type': 'VEC3', 'bufferView': bv + 1, 'count': len(pos)}]
        attrs = {'POSITION': a + 1}
        if uv is not None:
            j['accessors'].append({'componentType': 5126, 'type': 'VEC2', 'bufferView': bv + 2, 'count': len(uv)}); attrs['TEXCOORD_0'] = a + 2
        j['meshes'].append({'name': nm, 'extras': {}, 'primitives': [{'attributes': attrs, 'indices': a, 'mode': 4, 'material': k}]})
        j['nodes'].append({'name': nm, 'mesh': k}); j['scenes'][0]['nodes'].append(k)
        chunks[a], chunks[a + 1] = idx, pos
        if uv is not None: chunks[a + 2] = uv
        tris += len(idx) // 3; bmin = np.minimum(bmin, pos.min(0)); bmax = np.maximum(bmax, pos.max(0))
    glbio.stamp(j)
    nb = glbio.rebuild_bin(j, chunks)
    path = os.path.join(dst, cid + '.glb'); glbio.write_glb(path, j, nb)
    meshes_out += len(j['meshes'])
    zones_out.append({'id': cid, 'name': f'Campus buildings ({cname.upper()})', 'glb': f'./berkeley/output/{os.path.basename(dst)}/{cid}.glb',
                      'bounds_xz': {'xmin': round(float(bmin[0]), 1), 'xmax': round(float(bmax[0]), 1), 'zmin': round(float(bmin[2]), 1), 'zmax': round(float(bmax[2]), 1)},
                      'tris': tris, 'meshes': len(j['meshes']), 'from': sorted(froms)})
    print(f'{cid}: {len(j["meshes"])} meshes, {tris} tris, {os.path.getsize(path) / 1e6:.2f} MB, bounds {zones_out[-1]["bounds_xz"]}')
if install:
    man = json.load(open(MAN))
    man.setdefault('zones_src', man['zones'])
    man['zones'] = [{k: v for k, v in z.items() if k in ('id', 'name', 'glb', 'bounds_xz')} for z in zones_out]
    man['zones_merged'] = True
    json.dump(man, open(MAN, 'w'), indent=2)
    print('installed: manifest.json zones = merged set (old list kept as zones_src), zones_merged = true'); print(f'meshes {meshes_in} -> {meshes_out}; {time.time() - t0:.0f}s'); sys.exit(0)
jp = os.path.join(OUT, 'zones_merged.json') if os.path.abspath(dst) == os.path.join(OUT, 'zones_merged') else dst + '.json'
json.dump({'note': 'written by gen/merge_zones.py; zone ids start with zone_; bounds are in the map scale (do not pass through unstretchManifest)',
           'cells': cells_n, 'zones': zones_out}, open(jp, 'w'), indent=1)
print(f'meshes {meshes_in} -> {meshes_out}; {time.time() - t0:.0f}s')
