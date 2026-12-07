"""Bake the map's north-south scale into the baked GLBs (PERF.md item 10).

The campus GLBs were exported with 111320 m per degree of latitude for z; the map uses 110574. bakedscale.js used to rewrite
every vertex z once per load (unstretchBaked). This script does it once, in the files, with the same arithmetic (float32 z ->
double * BAKED_Z -> float32), and stamps each file (glTF scene extras `zBaked: 1`, read by bakedscale.js through
scene.userData) so unstretchBaked skips it. Stamped files are never scaled twice, so the script is idempotent.

    python gen/bake_z.py [--out DIR] [--check] [files...]     default files: terrain_clean, site_features, props, zones/*.glb

--out DIR writes the results there (mirroring names) instead of in place. trees.glb is handled by bake_trees.py (it also
clears the trees); zones_merged/ by merge_zones.py. The originals are in git (`git show 06fed3e:playground/berkeley/output/<file>`).
"""
import sys, os, glob, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import glbio

OUT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
args = sys.argv[1:]
out_dir = args[args.index('--out') + 1] if '--out' in args else None
check = '--check' in args
files = [a for i, a in enumerate(args) if not a.startswith('--') and (i == 0 or args[i - 1] != '--out')]
if not files:
    files = [os.path.join(OUT, f) for f in ('terrain_clean.glb', 'site_features.glb', 'props.glb')] + sorted(glob.glob(os.path.join(OUT, 'zones', '*.glb')))
for f in files:
    t = time.time()
    j, b = glbio.read_glb(f)
    if check:
        print(os.path.relpath(f, OUT), 'stamped' if glbio.is_stamped(j) else 'NOT baked'); continue
    changed = glbio.bake_z_inplace(j, b)
    dst = os.path.join(out_dir, os.path.relpath(f, OUT)) if out_dir else f
    if changed or out_dir:
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        glbio.write_glb(dst, j, b)
    print(os.path.relpath(f, OUT), 'baked' if changed else 'already baked', f'{os.path.getsize(dst) / 1e6:.2f} MB', f'{time.time() - t:.1f}s')
