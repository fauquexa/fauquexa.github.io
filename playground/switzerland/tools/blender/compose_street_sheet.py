"""Stitch the street kit review sheet (system Python + PIL): scene views, "v2 vs Alain's photos", "generated vs reference",
part grids.   python -I compose_street_sheet.py <view_prefix> <out_png> <ref_photo_dir> <validation_dir> <font_ttf>
<view_prefix>_X.png are the Blender renders (render_street_sheet.py); _P*.json hold the model rects for the photo pairs."""
import json
import os
import sys

from PIL import Image, ImageDraw, ImageFont

PRE, OUT, REF, VAL, FONT = sys.argv[1:6]
W = 1920
F_H = ImageFont.truetype(FONT, 34); F_L = ImageFont.truetype(FONT, 20); F_S = ImageFont.truetype(FONT, 16)


def view(k):
    p = f'{PRE}_{k}.png'
    return Image.open(p).convert('RGB') if os.path.exists(p) else None


def header(text, sub=''):
    im = Image.new('RGB', (W, 70 if sub else 52), (32, 34, 38)); d = ImageDraw.Draw(im)
    d.text((16, 8), text, font=F_H, fill=(245, 245, 240))
    if sub:
        d.text((18, 46), sub, font=F_S, fill=(190, 190, 185))
    return im


def flow(tiles, gap=10, bg=(236, 234, 228)):
    rows = []; cur = []; x = gap
    for t in tiles:
        if cur and x + t.width + gap > W:
            rows.append(cur); cur = []; x = gap
        cur.append(t); x += t.width + gap
    if cur:
        rows.append(cur)
    out = []
    for r in rows:
        h = max(t.height for t in r) + 2 * gap
        im = Image.new('RGB', (W, h), bg); x = gap
        for t in r:
            im.paste(t, (x, gap)); x += t.width + gap
        out.append(im)
    return out


def labelled(imgs, text, H):
    ims = [i.resize((max(1, round(i.width * H / i.height)), H), Image.LANCZOS) for i in imgs]
    w = sum(i.width for i in ims) + 6 * (len(ims) - 1)
    t = Image.new('RGB', (max(w, 160), H + 28), (255, 255, 255)); x = 0
    for i in ims:
        t.paste(i, (x, 0)); x += i.width + 6
    ImageDraw.Draw(t).text((4, H + 4), text, font=F_L, fill=(20, 20, 20))
    return t


parts = []
rows = [[view(k) for k in r] for r in (('A', 'B', 'C'), ('D', 'E', 'F'))]
parts.append(header('Swiss street kit v2', 'scenes: A village street, B mountain road, C junction with direction signs  |  D road edge, E bus stop, F hiking post'))
for r in rows:
    r = [i for i in r if i]
    if r:
        im = Image.new('RGB', (W, max(i.height for i in r)), 'white'); x = 0
        for i in r:
            im.paste(i, (x, 0)); x += i.width
        parts.append(im)

# ---- v2 vs Alain's photos
rects = {}; src = {}
for k in ('P1', 'P2', 'P3', 'P4'):
    j = f'{PRE}_{k}.json'
    if os.path.exists(j):
        for key, rc in json.load(open(j)).items():
            rects[key] = rc; src[key] = k
PHOTO = {'15': '15.webp', '16': '16.webp', '18': '18.png', '19': '19.webp', '20': '20.webp', '21': '21.png', '22': '22.png',
         '23': '23.webp', '24': '24.webp', '25': '25.png', '26': '26.webp', '27': '27.webp', '28': '28.webp', '29': '29.webp',
         '30': '30.png', '31': '31_bin.png', '32': '32_bin.png', '33': '33_bin.png', '34': '34_abstimmung.webp', '35': '35_abfall.png',
         '36': '36_business_arrow.webp', '37': '37_streetname_blue.webp'}
NAME = {'15': 'bus_stop', '16': 'bus_stop_blue', '18': 'letterbox', '19': 'letterbox_tall', '20': 'hydrant_classic', '21': 'hydrant_blue',
        '22': 'hydrant_dark', '23': 'signal_ped', '24': 'signal_pole', '25': 'signal_mast', '26': 'shelter_red', '27': 'lamp_led',
        '28': 'lamp_village + business arrows', '29': 'lamp_box', '30': 'robidog', '31': 'bin_steel', '32': 'bin_steel_slim', '33': 'bin_steel',
        '34': 'vote_sign', '35': 'litter_sign (own cartoon)', '36': 'business_white_R + streetname_brown', '37': 'streetname_blue'}
tiles = []
cache = {}
for key, fn in PHOTO.items():
    rk = {'33': '31'}.get(key, key)
    p = os.path.join(REF, fn)
    if rk not in rects or not os.path.exists(p):
        continue
    if src[rk] not in cache:
        cache[src[rk]] = view(src[rk])
    V = cache[src[rk]]
    x0, y0, x1, y1 = rects[rk]
    x0, y0 = max(0, x0), max(0, y0); x1, y1 = min(V.width, x1), min(V.height, y1)
    model = V.crop((x0, y0, x1, y1))
    ph = Image.open(p).convert('RGB')
    tiles.append(labelled([ph, model], f'{key}  ->  {NAME[key]}', 300))
parts.append(header("v2 vs Alain's photos", 'reference photo (left) next to the kit model at LOD0 (right); app lighting, palette materials'))
parts += flow(tiles)

# ---- generated vs reference (sign faces)
pj = os.path.join(VAL, 'pairs.json')
if os.path.exists(pj):
    tiles = []
    for pr in json.load(open(pj, encoding='utf-8')):
        a = Image.open(os.path.join(VAL, pr['ref'])).convert('RGB'); b = Image.open(os.path.join(VAL, pr['gen'])).convert('RGB')
        tiles.append(labelled([a, b], f"{pr['label']}: reference | generated", 150))
    parts.append(header('generated vs reference', 'left: SSV diagram (Wikimedia Commons, public domain), TCS booklet or Alain\'s photo; right: signface.py output with the same text'))
    parts += flow(tiles)

# ---- grids
for g, t in (('G1', 'small parts'), ('G2', 'signs: danger, priority, information'), ('G2b', 'signs: regulatory, zones, additional panel'),
             ('G3', 'runs'), ('G4', 'large parts'), ('G5', 'direction signs, street names, business arrows (sample faces)'), ('G6', 'advance direction signs')):
    im = view(g)
    if im:
        parts.append(header(f'{g}: {t}', 'LOD0 / LOD1 / LOD2 with triangle counts'))
        if im.width != W:
            im = im.resize((W, round(im.height * W / im.width)), Image.LANCZOS)
        parts.append(im)

H = sum(p.height for p in parts)
sheet = Image.new('RGB', (W, H), 'white'); y = 0
for p in parts:
    sheet.paste(p, (0, y)); y += p.height
sheet.save(OUT)
print('SHEET', OUT, sheet.size)
