"""Compose the bush options sheet from build_bush_kit.py cells (system python + PIL).
python compose_bush_sheet.py <bush_out_dir> <out.jpg> <font.ttf> [species,... [title]]  (cells scale down to keep <= 2000 px)"""
import json, os, sys, textwrap
from PIL import Image, ImageDraw, ImageFont

D, OUTF, FONT = sys.argv[1], sys.argv[2], sys.argv[3]
K = json.load(open(os.path.join(D, 'bush.json')))
FILTER = sys.argv[4].split(',') if len(sys.argv) > 4 and sys.argv[4] else None
TITLE = sys.argv[5] if len(sys.argv) > 5 else 'Alpine bushes: options'
CW0, CH0, LW, HH = 380, 300, 220, 44
cols = ['variant a', 'variant b', 'variant c', 'a from behind', 'a: LOD0 | LOD1 | LOD2 card']
sp = [x for x in sorted(K['species'].items(), key=lambda kv: kv[1]['row']) if not FILTER or x[0] in FILTER]
S = min(1.0, (2000 - HH) / (CH0 * len(sp))); CW, CH = int(CW0 * S), int(CH0 * S)
im = Image.new('RGB', (LW + CW * len(cols), HH + CH * len(sp)), (238, 236, 230))
dr = ImageDraw.Draw(im)
f1, f2, f3 = ImageFont.truetype(FONT, 22), ImageFont.truetype(FONT, 15), ImageFont.truetype(FONT, 17)
for i, c in enumerate(cols):
    dr.text((LW + CW * i + 10, 12), c, font=f3, fill=(40, 40, 40))
dr.text((10, 12), TITLE, font=f3, fill=(40, 40, 40))
for r, (name, e) in enumerate(sp):
    y = HH + CH * r
    files = [f'{name}_{v}_q.png' for v in range(3)] + [f'{name}_0_back.png', f'{name}_0_lods.png']
    for i, fn in enumerate(files):
        p = os.path.join(D, 'cells', fn)
        if os.path.exists(p):
            im.paste(Image.open(p).convert('RGB').resize((CW, CH), Image.LANCZOS), (LW + CW * i, y))
    dr.text((10, y + 12), f'{e["row"] + 1}. {e["title"]}', font=f1, fill=(20, 20, 20))
    yy = y + 46
    for line in textwrap.wrap(e['desc'], 26):
        dr.text((10, yy), line, font=f2, fill=(60, 60, 60)); yy += 19
    yy += 8
    for v in e['variants']:
        t = v['tris']; bb = v['bbox']
        dr.text((10, yy), f'{v["name"][-1]}: {t[0]} / {t[1]} / {t[2]} tris', font=f2, fill=(60, 60, 60)); yy += 18
        dr.text((22, yy), f'{bb[1][0] - bb[0][0]:.1f} x {bb[1][1] - bb[0][1]:.1f} x {bb[1][2]:.1f} m', font=f2, fill=(100, 100, 100)); yy += 20
    dr.line([(0, y), (im.width, y)], fill=(200, 198, 190), width=2)
dr.text((10, im.height - 26), 'pole = 1 m (white 0-0.5, red 0.5-1)', font=f2, fill=(80, 80, 80))
im.save(OUTF, quality=90)
print('saved', OUTF, im.size)
