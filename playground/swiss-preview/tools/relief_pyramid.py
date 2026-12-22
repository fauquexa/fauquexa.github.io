# Relief pyramid for the Switzerland 3D preview: from the 2 m relief tiles (data/relief/E-N.png, 500 px per km: RG = normal
# x/z, B = curvature) write box-filtered 4 m (data/relief/l1/, 250 px) and 8 m (data/relief/l2/, 125 px) copies.
# terrain.js reliefCanvas() reads the coarsest level that still matches a tile's canvas resolution, so far tiles no
# longer download the 2 m maps (97 MB at startup before; the 4 m and 8 m files are ~1/4 and ~1/16 the size).
#
#   python tools/relief_pyramid.py            (run from playground/swiss-preview; re-run after relief_build.py)
import json, os, sys
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'relief')
LEVELS = {'l1': 250, 'l2': 125}

def main():
    keys = json.load(open(os.path.join(ROOT, 'index.json')))
    for lv, size in LEVELS.items():
        os.makedirs(os.path.join(ROOT, lv), exist_ok=True)
    n = 0
    for k in keys:
        src = os.path.join(ROOT, k + '.png')
        if not os.path.exists(src):
            continue
        im = Image.open(src).convert('RGB')
        for lv, size in LEVELS.items():
            dst = os.path.join(ROOT, lv, k + '.png')
            if os.path.exists(dst) and os.path.getmtime(dst) >= os.path.getmtime(src):
                continue
            # BOX = plain area average: normals and curvature average without the ringing of a sharper kernel
            im.resize((size, size), Image.BOX).save(dst, optimize=True)
        n += 1
    print(f'{n} tiles -> {", ".join(LEVELS)}', file=sys.stderr)

if __name__ == '__main__':
    main()
