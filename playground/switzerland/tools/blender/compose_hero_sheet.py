"""Stitch the hero sheet: per object the LOD0 close-up, the silhouette gate (photo + outline overlay + front + side)
and the crop of the in-scene view at about 10 m.   python compose_hero_sheet.py <kit_root> <SCRATCH/swiss/kit>"""
import json
import os
import sys

from PIL import Image, ImageDraw, ImageFont

ROOT, S = sys.argv[1], sys.argv[2]
RD, GD = os.path.join(S, 'hero_render'), os.path.join(S, 'hero_gate')
KJ = json.load(open(os.path.join(ROOT, 'street', 'kit.json')))
gate = {g['part']: g for g in json.load(open(os.path.join(GD, 'gate.json')))}
box = {}
for g in ('G1', 'G2'):
    for k, v in json.load(open(os.path.join(RD, f'scene_{g}.json'))).items():
        box[k] = (g, v)
PARTS = ['hydrant_classic', 'hydrant_blue', 'hydrant_dark', 'letterbox', 'letterbox_tall', 'bin_steel', 'bin_steel_slim', 'robidog',
         'bus_stop', 'signal_pole', 'signal_ped', 'lamp_led', 'lamp_village', 'lamp_box']
H = 400; CW = 1560; PAD = 10
try:
    F = ImageFont.truetype('arial.ttf', 17); FB = ImageFont.truetype('arialbd.ttf', 26)
except Exception:
    F = FB = ImageFont.load_default()


def fit(im, h, wmax=None):
    im = im.resize((max(1, int(im.size[0] * h / im.size[1])), h), Image.LANCZOS)
    return im.crop((0, 0, wmax, h)) if wmax and im.size[0] > wmax else im


def cell(p):
    c = Image.new('RGB', (CW, H + 34), (236, 234, 228)); d = ImageDraw.Draw(c)
    t = KJ['parts'][p]['tris']; g = gate.get(p, {})
    d.text((6, 6), f"{p}    LOD0 / 1 / 2 = {t[0]} / {t[1]} / {t[2]} tris    silhouette IoU {g.get('iou')}", fill=(20, 20, 20), font=F)
    x = 0
    a = fit(Image.open(os.path.join(RD, f'close_{p}.png')).convert('RGB'), H); c.paste(a, (x, 34)); x += a.size[0] + PAD
    sg, b = box[p]; sc = Image.open(os.path.join(RD, f'scene_{sg}.png')).convert('RGB')
    m = 40; b = (max(0, b[0] - m), max(0, b[1] - m), min(sc.size[0], b[2] + m), min(sc.size[1], b[3] + m))
    s = fit(sc.crop(b), H, 300); c.paste(s, (x, 34)); x += s.size[0] + PAD
    gi = Image.open(os.path.join(GD, p + '.png')).convert('RGB'); gi = gi.crop((0, 22, gi.size[0], gi.size[1]))
    c.paste(fit(gi, H, CW - x), (x, 34))
    return c


rows = (len(PARTS) + 1) // 2
ch = [Image.open(os.path.join(RD, n)).convert('RGB') for n in ('scene_CH.png', 'close_log_corner.png', 'close_purlin.png', 'close_eave_board.png', 'close_gable_board.png')]
CHH = 620
sheet = Image.new('RGB', (2 * CW + 3 * PAD, 60 + rows * (H + 34 + PAD) + CHH + 60), (236, 234, 228)); d = ImageDraw.Draw(sheet)
d.text((PAD, 14), 'Hero objects: LOD0 close-up (photo direction)  |  in scene at about 10 m  |  photo with traced outline, outline overlay, front and side silhouettes', fill=(20, 20, 20), font=FB)
for i, p in enumerate(PARTS):
    sheet.paste(cell(p), (PAD + (i % 2) * (CW + PAD), 60 + (i // 2) * (H + 34 + PAD)))
y = 60 + rows * (H + 34 + PAD)
d.text((PAD, y + 4), 'Chalet: roof edge (fascia + cover board + rounded roof edge), chamfered purlin heads, Gwaett (notched log corners) at about 10 m; parts log_corner, purlin, eave_board, gable_board', fill=(20, 20, 20), font=F)
x = PAD
for im in ch:
    im = fit(im, CHH - 10); sheet.paste(im, (x, y + 34)); x += im.size[0] + PAD
sheet.save(os.path.join(S, 'hero_sheet.png'))
sheet.resize((sheet.size[0] // 2, sheet.size[1] // 2), Image.LANCZOS).save(os.path.join(S, 'hero_sheet_half.jpg'), quality=85)
print(sheet.size)
