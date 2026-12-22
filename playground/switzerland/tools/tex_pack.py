"""Pack the CC0 ground materials (ambientCG, see data/tex/CREDITS.md) into one WebP strip for the terrain array texture.

  python tex_pack.py <cc0 folder>

Output data/tex/ground_col.webp (RGB colour, sRGB) and ground_h.webp (displacement, for the bump and height blending):
N layers of 512 x 512 stacked vertically (layer k at rows k*512..).
Each layer is made tileable-safe (the sources already tile) and its mean colour is written to data/tex/ground.json
so the shader's hint transfer (texture x hint / mean) stays neutral. Layers not listed keep the procedural ones.
"""
import sys, os, json
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, '..', 'data', 'tex'))
S = 512
# layer index in terrain.js MAT -> ambientCG asset
LAYERS = [
    (0, 'Grass004'),     # meadow ground
    (1, 'Ground106'),    # forest floor / dirt
    (4, 'Gravel022'),    # gravel paths
    (5, 'Ground081'),    # scree
    (6, 'Rock051'),      # rock A (limestone)
    (7, 'Snow010A'),     # snow
    (9, 'Rock030'),      # rock B
    (10, 'Rock062'),     # rock C
]


def load(src, name):
    d = os.path.join(src, name)
    col = Image.open(os.path.join(d, f'{name}_1K-JPG_Color.jpg')).convert('RGB').resize((S, S), Image.LANCZOS)
    dp = os.path.join(d, f'{name}_1K-JPG_Displacement.jpg')
    disp = Image.open(dp).convert('L').resize((S, S), Image.LANCZOS) if os.path.exists(dp) else Image.new('L', (S, S), 128)
    a = np.array(disp, np.float32)
    lo, hi = np.percentile(a, [1, 99]); a = np.clip((a - lo) / max(hi - lo, 1) * 255, 0, 255)   # use the full height range
    rgba = np.dstack([np.array(col), a.astype(np.uint8)])
    return rgba


def main():
    src = sys.argv[1]
    os.makedirs(OUT, exist_ok=True)
    n = max(i for i, _ in LAYERS) + 1
    strip = np.zeros((S * n, S, 4), np.uint8); used = []
    means = {}
    for i, name in LAYERS:
        rgba = load(src, name); strip[i * S:(i + 1) * S] = rgba; used.append(i)
        lin = (rgba[..., :3] / 255.0) ** 2.2
        means[i] = [round(float(v), 4) for v in lin.reshape(-1, 3).mean(0)]
    # two opaque strips (a canvas premultiplies alpha, which would corrupt colour where the height is low)
    Image.fromarray(strip[..., :3], 'RGB').save(os.path.join(OUT, 'ground_col.webp'), 'WEBP', quality=88, method=6)
    Image.fromarray(strip[..., 3], 'L').save(os.path.join(OUT, 'ground_h.webp'), 'WEBP', quality=90, method=6)
    json.dump({'size': S, 'layers': n, 'used': used, 'names': {i: nm for i, nm in LAYERS}, 'mean': means}, open(os.path.join(OUT, 'ground.json'), 'w'), indent=1)
    cred = os.path.join(src, 'CREDITS.md')
    if os.path.exists(cred):
        open(os.path.join(OUT, 'CREDITS.md'), 'w', encoding='utf8').write(open(cred, encoding='utf8').read())
    print('wrote', (os.path.getsize(os.path.join(OUT, 'ground_col.webp')) + os.path.getsize(os.path.join(OUT, 'ground_h.webp'))) // 1024, 'KB,', n, 'layers')


if __name__ == '__main__':
    main()
