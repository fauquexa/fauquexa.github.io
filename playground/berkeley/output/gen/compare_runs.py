"""Compare two check_map.py runs: per-layer triangle counts and geometry hashes (layers sums are by material, so a zone merge
compares equal), draw calls per view, and the rendered views pixel by pixel.

    python gen/compare_runs.py CONTROL_DIR PROCESSED_DIR
"""
import sys, os, json
import numpy as np
from PIL import Image

a, b = sys.argv[1], sys.argv[2]
ra, rb = json.load(open(os.path.join(a, 'result.json'))), json.load(open(os.path.join(b, 'result.json')))
bad = 0
for layer in ra['layers']:
    A, B = ra['layers'][layer], rb['layers'][layer]
    ta, tb = sum(v['tris'] for v in A.values()), sum(v['tris'] for v in B.values())
    ma, mb = sum(v['meshes'] for v in A.values()), sum(v['meshes'] for v in B.values())
    diff = [k for k in set(A) | set(B) if (A.get(k) or {}).get('hash') != (B.get(k) or {}).get('hash') or (A.get(k) or {}).get('tris') != (B.get(k) or {}).get('tris')]
    bad += bool(diff)
    print(f'{layer:8s} tris {ta:8d} vs {tb:8d}   meshes {ma:4d} vs {mb:4d}   materials differing: {sorted(diff) if diff else "none (identical geometry)"}')
print()
for v in ra['views']:
    ia, ib = ra['views'][v], rb['views'][v]
    pa, pb = os.path.join(a, v + '.png'), os.path.join(b, v + '.png')
    msg = ''
    if os.path.exists(pa) and os.path.exists(pb):
        x, y = np.asarray(Image.open(pa).convert('RGB')).astype(int), np.asarray(Image.open(pb).convert('RGB')).astype(int)
        d = np.abs(x - y).max(2)
        msg = f'pixels differing >8: {100 * (d > 8).mean():.3f} %  >40: {100 * (d > 40).mean():.3f} %  max {d.max()}'
        if (d > 40).any():
            ys, xs = np.nonzero(d > 40); msg += f'  box x {xs.min()}-{xs.max()} y {ys.min()}-{ys.max()}'
            Image.fromarray(np.clip(d * 4, 0, 255).astype(np.uint8)).save(os.path.join(b, v + '_diff.png'))
    print(f'{v:16s} calls {ia["calls"]:5d} -> {ib["calls"]:5d}   tris {ia["tris"]:8d} -> {ib["tris"]:8d}   {msg}')
print('\nGEOMETRY', 'IDENTICAL' if not bad else 'DIFFERENT')
