"""Forest texture atlas -> data/tex/forest_atlas.webp (+ .json, CREDITS.md). Run once (seconds); inputs are CC0 sets
from ambientCG in SCRATCH/swiss/tex/cc0 (LeafSet009 broadleaf leaves, LeafSet019 conifer sprays, Bark014, Bark004).

  python forest_tex.py [CC0_DIR]

Atlas: 2048 x 1536, 4 x 3 cells of 512 px, RGBA (alpha = leaf opacity), sRGB:
  0 beech twig cluster     1 maple cluster (big leaves)   2 ash cluster (pinnate)     3 shrub/hazel cluster (dense)
  4 spruce branch          5 fir branch (flat, dense)     6 larch branch (sparse)     7 spruce top leader
  8 rough bark (Bark014)   9 smooth bark (Bark004)       10 twig/branch bark          11 (unused)
Leaf and branch cards are composed here from the single-leaf / single-spray scans (random but seeded, so reruns match).
The json lists each cell's uv rectangle and the mean linear colour of its opaque pixels (forest.js tints every
species so that its mean equals the species colour, whatever the scan's own colour).
"""
import sys, os, json, math, random, shutil
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '_cc0')   # ambientCG downloads
OUT = os.path.normpath(os.path.join(HERE, '..', 'data', 'tex'))
C = 512


def rgba(name, f):
    c = Image.open(os.path.join(SRC, name, f + '_Color.jpg')).convert('RGB')
    a = Image.open(os.path.join(SRC, name, f + '_Opacity.jpg')).convert('L')
    im = c.copy(); im.putalpha(a); return im


def sprites(im, min_area):
    a = np.array(im)[..., 3] > 100
    lab, n = ndi.label(ndi.binary_closing(a, iterations=2))
    out = []
    for sl in ndi.find_objects(lab):
        if sl is None: continue
        h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
        if h * w < min_area: continue
        out.append(im.crop((sl[1].start, sl[0].start, sl[1].stop, sl[0].stop)))
    return out


def tone(sp, k):
    a = np.array(sp).astype(np.float32); a[..., :3] *= k
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def paste(canvas, sp, cx, cy, length, ang_deg, squash=1.0, k=1.0):
    """sprite scaled so its long axis is `length` px, rotated so it points along ang_deg (0 = right, 90 = up)"""
    w, h = sp.size
    s = length / max(w, h)
    sp = sp.resize((max(1, int(w * s * (squash if h > w else 1))), max(1, int(h * s * (squash if w >= h else 1)))), Image.LANCZOS)
    base = 90 if sp.size[1] > sp.size[0] else 0                  # the sprite's own long axis: up (leaves) or right (sprays)
    sp = tone(sp, k).rotate(ang_deg - base, resample=Image.BICUBIC, expand=True)
    x0, y0 = int(cx - sp.size[0] / 2), int(cy - sp.size[1] / 2)
    # keep every sprite fully inside the cell (a clipped leaf shows as a straight card edge)
    a = np.array(sp)[..., 3] > 20
    if a.any():
        ys, xs = np.nonzero(a)
        if x0 + xs.min() < 6 or y0 + ys.min() < 6 or x0 + xs.max() > C - 6 or y0 + ys.max() > C - 6: return False
    canvas.alpha_composite(sp, (x0, y0)); return True


def twig(dr, pts, w, col=(70, 52, 38, 255)):
    dr.line([tuple(map(int, p)) for p in pts], fill=col, width=max(1, int(w)))


def broadleaf_cluster(leaves, rnd, n_tw, n_leaf, size, squash=1.0, pinnate=False, spread=1.0):
    cv = Image.new('RGBA', (C, C), (0, 0, 0, 0)); dr = ImageDraw.Draw(cv)
    ends = []
    for t in range(n_tw):                                          # twigs fanning out from the bottom centre
        a = math.radians(90 + (t / max(n_tw - 1, 1) - 0.5) * 150 * spread + rnd.uniform(-10, 10))
        L = rnd.uniform(0.6, 0.85) * C * 0.62
        p0 = (C / 2 + rnd.uniform(-12, 12), C * 0.97)
        pts = [p0]
        for k in range(1, 5):
            f = k / 4; pts.append((p0[0] + math.cos(a) * L * f + rnd.uniform(-6, 6), p0[1] - math.sin(a) * L * f * 1.25 + rnd.uniform(-6, 6)))
        twig(dr, pts, 5 - 0.5 * t % 3)
        ends.append((pts, a))
    placed = 0
    for i in range(n_leaf * 4):
        if placed >= n_leaf: break
        pts, a = ends[i % len(ends)]
        f = rnd.uniform(0.3, 1.0); k_ = min(int(f * 4), 3); q = f * 4 - k_
        x = pts[k_][0] + (pts[k_ + 1][0] - pts[k_][0]) * q; y = pts[k_][1] + (pts[k_ + 1][1] - pts[k_][1]) * q
        side = 1 if i % 2 else -1
        if pinnate:                                                # ash: leaflets in pairs along the stem
            la = math.degrees(a) + side * rnd.uniform(55, 80)
        else:
            la = math.degrees(a) + side * rnd.uniform(15, 75) + rnd.uniform(-20, 20)
        d = size * 0.45
        placed += bool(paste(cv, rnd.choice(leaves), x + math.cos(math.radians(la)) * d, y - math.sin(math.radians(la)) * d,
                             size * rnd.uniform(0.8, 1.2), la, squash, rnd.uniform(0.62, 1.1)))
    return cv


def conifer_branch(sprays, rnd, n, size, droop, k_lo, k_hi, twig_w=6, gap=0.0):
    cv = Image.new('RGBA', (C, C), (0, 0, 0, 0)); dr = ImageDraw.Draw(cv)
    # main axis from the trunk (left, card u = 0) to the tip (right), drooping
    pts = [(8 + (C - 90) * f, C * 0.40 + droop * C * f * f) for f in np.linspace(0, 1, 9)]
    twig(dr, pts, twig_w)
    for i in range(n):
        f = rnd.uniform(0.08, 1.0)
        if rnd.random() < gap: continue
        k_ = min(int(f * 8), 7); q = f * 8 - k_
        x = pts[k_][0] + (pts[k_ + 1][0] - pts[k_][0]) * q; y = pts[k_][1] + (pts[k_ + 1][1] - pts[k_][1]) * q
        side = 1 if i % 2 else -1
        ang = side * rnd.uniform(25, 60) - droop * 40 * f
        L = size * (1.15 - 0.55 * f) * rnd.uniform(0.8, 1.15)
        paste(cv, rnd.choice(sprays), x + math.cos(math.radians(ang)) * L * 0.45, y - math.sin(math.radians(ang)) * L * 0.45,
              L, ang, 1.0, rnd.uniform(k_lo, k_hi))
    # the tip spray continues the axis
    paste(cv, sprays[0], pts[-1][0] - size * 0.3, pts[-1][1], size * 0.75, -droop * 25, 1.0, 1.0)
    return cv


def leader(sprays, rnd):
    cv = Image.new('RGBA', (C, C), (0, 0, 0, 0)); dr = ImageDraw.Draw(cv)
    twig(dr, [(C / 2, C - 4), (C / 2, 20)], 6)
    for i in range(14):
        f = i / 14; y = C - 30 - f * (C - 70); side = 1 if i % 2 else -1
        L = (1 - f) * 170 + 50
        paste(cv, rnd.choice(sprays), C / 2 + side * L * 0.42, y + 10, L, 90 - side * rnd.uniform(50, 75), 1.0, rnd.uniform(0.8, 1.05))
    paste(cv, sprays[0], C / 2, 50, 90, 90, 1.0, 1.0)
    return cv


def bark(name, f):
    return Image.open(os.path.join(SRC, name, f + '_Color.jpg')).convert('RGB').resize((C, C), Image.LANCZOS).convert('RGBA')


def fill_rgb(cell):
    """transparent texels take the mean opaque colour (no dark/magenta fringes in the mips)"""
    a = np.array(cell).astype(np.float32)
    m = a[..., 3] > 127
    if m.any() and (~m).any():
        mean = a[m, :3].mean(0)
        a[~m, :3] = mean
    return Image.fromarray(a.astype(np.uint8)), a


def main():
    rnd = random.Random(7)
    leaves = sprites(rgba('LeafSet009', 'LeafSet009_1K-JPG'), 20000)
    sprays = sprites(rgba('LeafSet019', 'LeafSet019_1K-JPG'), 20000)
    sprays.sort(key=lambda s: s.size[0] * s.size[1])               # [0] = the small top spray
    print(len(leaves), 'leaves', len(sprays), 'sprays')
    cells = [
        ('beech', broadleaf_cluster(leaves, rnd, 7, 230, 38)),
        ('maple', broadleaf_cluster(leaves, rnd, 6, 150, 54, spread=1.15)),
        ('ash', broadleaf_cluster(leaves, rnd, 7, 240, 40, squash=0.5, pinnate=True)),
        ('shrub', broadleaf_cluster(leaves, rnd, 9, 260, 34, spread=1.25)),
        ('spruce', conifer_branch(sprays, rnd, 46, 150, 0.30, 0.7, 1.05)),
        ('fir', conifer_branch(sprays, rnd, 52, 135, 0.06, 0.6, 0.85, twig_w=7)),
        ('larch', conifer_branch(sprays, rnd, 40, 80, 0.16, 1.05, 1.35, twig_w=4, gap=0.3)),
        ('leader', leader(sprays, rnd)),
        ('bark_rough', bark('Bark014', 'Bark014_1K-JPG')),
        ('bark_smooth', bark('Bark004', 'Bark004_1K-JPG')),
        ('twig', bark('Bark014', 'Bark014_1K-JPG').resize((C // 2, C // 2)).resize((C, C))),
    ]
    atlas = Image.new('RGBA', (4 * C, 3 * C), (0, 0, 0, 0)); meta = {'size': [4 * C, 3 * C], 'cell': C, 'cells': {}}
    for i, (name, cell) in enumerate(cells):
        cell, a = fill_rgb(cell)
        x, y = (i % 4) * C, (i // 4) * C
        atlas.paste(cell, (x, y))
        m = a[..., 3] > 127
        lin = ((a[m, :3] / 255.0) ** 2.2).mean(0) if m.any() else np.array([0.1, 0.1, 0.1])
        meta['cells'][name] = {'i': i, 'uv': [x / (4 * C), y / (3 * C), C / (4 * C), C / (3 * C)],
                               'mean': [round(float(v), 4) for v in lin], 'cover': round(float(m.mean()), 3)}
    os.makedirs(OUT, exist_ok=True)
    atlas.save(os.path.join(OUT, 'forest_atlas.webp'), 'WEBP', quality=86, method=6)
    json.dump(meta, open(os.path.join(OUT, 'forest_atlas.json'), 'w'), indent=1)
    with open(os.path.join(OUT, 'CREDITS.md'), 'w') as f:
        f.write('# Textures\n\n`forest_atlas.webp` is composed by `tools/forest_tex.py` from CC0 1.0 sets by ambientCG '
                '(https://ambientcg.com): LeafSet009, LeafSet019, Bark014, Bark004. Public domain; credit to ambientCG as courtesy.\n')
    print(os.path.getsize(os.path.join(OUT, 'forest_atlas.webp')) // 1024, 'KB', {k: v['mean'] for k, v in meta['cells'].items()})


if __name__ == '__main__':
    main()
