"""Pre-clear the trees offline (PERF.md item 7): trees.glb without the triangles the landmark modules' clearTrees() remove
at runtime, in the map's z scale (stamped zBaked), plus a stamp of which modules (and which versions) did the clearing.

How it works
  1. capture: the real map is loaded in headless Chrome with the ORIGINAL trees.glb served in place of output/trees.glb and
     output/trees_cleared.json answered with 404 (so nothing is skipped), and the final index of every tree mesh is read
     back once everything is in (the runtime clearing is the reference: modules only call setIndex(subset of the original
     triangles, same order)). This is `check_map.py --orig-trees --no-trees-json --dump-trees F`.
  2. rewrite: this script walks the original and the kept index together (order is preserved), writes a new trees.glb from
     the ORIGINAL file with only the kept triangles and the vertices they use (same layout: POSITION, TEXCOORD_0, uint32
     index, same materials and node order), z scaled like bakedscale.js, and stamps it:
        scene extras  zBaked: 1,  cleared: { "<module id>": "<module url as written in app.js LANDMARKS>" }
     (read in the page as gltf.scene.userData.cleared; modules whose url has no ?v= are left out of the stamp, so they still
     run at load: they are the ones edited most and a stale bake could not be noticed) and writes output/trees_cleared.json with the same map.

    python gen/bake_trees.py --capture              # step 1 (needs the chrome.lock, local server on 8765) then step 2
    python gen/bake_trees.py --from-dump F          # step 2 only, from a dump made earlier
Options: --url id=URL,... (stamp these module urls instead of the ones in app.js), --out PATH (default output/trees.glb), --src PATH (original trees.glb; default: extracted from git rev ORIG_REV).
Rule (also in CONTRIBUTING.md): a module whose clearTrees() or KILL list (or the helpers it imports) changes needs its ?v= bumped
in LANDMARKS, and then trees.glb must be baked again or that module simply runs at load as before; a stale stamp never
removes the wrong trees, it only leaves old removals in.
"""
import sys, os, json, re, base64, subprocess, time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import glbio

HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.dirname(HERE); BERK = os.path.dirname(OUT)
ORIG_REV = '06fed3e'            # the commit whose output/ GLBs are the baked originals (before any processing)
args = sys.argv[1:]
arg = lambda k, d=None: args[args.index(k) + 1] if k in args else d
dst = arg('--out', os.path.join(OUT, 'trees.glb'))

def original():
    p = arg('--src')
    if p: return p
    orig_dir = os.path.join(HERE, '_orig'); os.makedirs(orig_dir, exist_ok=True)
    p = os.path.join(orig_dir, 'trees_original.glb')
    if not os.path.exists(p):
        top = subprocess.check_output(['git', 'rev-parse', '--show-toplevel'], cwd=HERE).decode().strip()
        data = subprocess.check_output(['git', 'show', f'{ORIG_REV}:playground/berkeley/output/trees.glb'], cwd=top)
        open(p, 'wb').write(data)
    return p

src = original()
dump_path = arg('--from-dump')
if '--capture' in args:
    dump_path = os.path.join(HERE, '_orig', 'trees_dump.json')
    subprocess.check_call([sys.executable, os.path.join(HERE, 'check_map.py'), os.path.join(HERE, '_orig', 'capture'), '--orig-trees', '--no-trees-json', '--dump-trees', dump_path, '--no-shots'])
assert dump_path, 'give --capture or --from-dump FILE'
dump = json.load(open(dump_path))
cap = json.load(open(os.path.join(os.path.dirname(dump_path), 'capture', 'result.json'))) if os.path.exists(os.path.join(os.path.dirname(dump_path), 'capture', 'result.json')) else {}

# modules that have a clearTrees(): ids from the capture, urls from app.js
app = open(os.path.join(BERK, 'app.js'), encoding='utf-8').read()
urls = dict(re.findall(r"\{\s*id:\s*'([\w-]+)',\s*url:\s*'([^']+)'", app))
mods = arg('--modules')
mods = mods.split(',') if mods else cap.get('clearing_modules') or json.load(open(os.path.join(os.path.dirname(dump_path), 'modules.json')))
for kv in (arg('--url') or '').split(','):      # --url trees=./landmarks/trees/model.js?v=1,gilman=...: stamp the url app.js WILL have
    if kv: urls[kv.split('=', 1)[0]] = kv.split('=', 1)[1]
cleared = {m: urls[m] for m in mods if '?v=' in urls[m]}      # modules without a ?v= (gilman, trees...) are baked in but not stamped: they run at load, on top (idempotent)
print('stamped:', sorted(cleared), '| baked in but run at load anyway (no ?v=):', sorted(set(mods) - set(cleared)))

j, b = glbio.read_glb(src)
glbio.check_layout(j)
assert not glbio.is_stamped(j), 'source trees.glb is already baked; use the original'
prims = glbio.prim_list(j)
assert len(prims) == len(dump), (len(prims), len(dump))
chunks, tot_in, tot_out, v_in, v_out = {}, 0, 0, 0, 0
for (mi, pi, p), d in zip(prims, dump):
    assert j['nodes'][mi]['name'] == d['name'], (j['nodes'][mi]['name'], d['name'])
    pos = np.array(glbio.acc_view(j, b, p['attributes']['POSITION']))
    uv = np.array(glbio.acc_view(j, b, p['attributes']['TEXCOORD_0']))
    O = np.array(glbio.acc_view(j, b, p['indices'])).reshape(-1, 3).astype(np.int64)
    F = np.frombuffer(base64.b64decode(d['b64']), np.uint32).reshape(-1, 3).astype(np.int64)
    assert O.max() < 1 << 21
    ko, kf = (O[:, 0] << 42) | (O[:, 1] << 21) | O[:, 2], (F[:, 0] << 42) | (F[:, 1] << 21) | F[:, 2]
    mask = np.zeros(len(O), bool); i = 0; ok = True
    for f in kf.tolist():
        while i < len(ko) and ko[i] != f: i += 1
        if i == len(ko): ok = False; break
        mask[i] = True; i += 1
    if not ok:      # not an ordered subsequence: fall back to a multiset match (kept triangles = those still present)
        print('  note: %s is not an ordered subset, matching as a set' % d['name'])
        mask = np.isin(ko, kf)
    assert mask.sum() == len(F), (d['name'], mask.sum(), len(F))
    keep = O[mask]
    used = np.zeros(len(pos), bool); used[keep.ravel()] = True
    remap = np.cumsum(used) - 1
    npos = pos[used].copy(); glbio.scale_z(npos)
    chunks[p['attributes']['POSITION']] = npos
    chunks[p['attributes']['TEXCOORD_0']] = uv[used]
    chunks[p['indices']] = remap[keep].ravel().astype(np.uint32)
    tot_in += len(O); tot_out += len(keep); v_in += len(pos); v_out += int(used.sum())
    print(f"  {d['name']:28s} tris {len(O):7d} -> {len(keep):7d}   verts {len(pos):7d} -> {int(used.sum()):7d}")
nb = glbio.rebuild_bin(j, chunks)
glbio.stamp(j, cleared=cleared, clearedBy='gen/bake_trees.py')
glbio.write_glb(dst, j, nb)
json.dump({'note': 'written by gen/bake_trees.py; the same map is in trees.glb (scene extras, gltf.scene.userData.cleared)', 'modules': cleared},
          open(os.path.join(OUT, 'trees_cleared.json') if dst == os.path.join(OUT, 'trees.glb') else dst + '.cleared.json', 'w'), indent=1)
print(f'trees: {tot_in} -> {tot_out} triangles ({tot_in - tot_out} removed by {len(cleared)} modules), {v_in} -> {v_out} vertices, {os.path.getsize(src) / 1e6:.1f} -> {os.path.getsize(dst) / 1e6:.1f} MB')
