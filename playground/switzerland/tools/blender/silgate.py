"""Silhouette gate: does the outline of a kit part match the outline of its reference photo?

System Python (numpy + Pillow), no Blender and no GPU: the part is read from the kit GLB and rasterised
orthographically, black on white, from the photo's viewing direction and from the front and the side. The photo
outline comes from the spec json: a hand-traced polygon, or an automatic mask (white background / colour range).
Both outlines are scaled to the same height and overlaid; the score is their IoU.

  python silgate.py <kit_dir> <spec.json | spec_dir> <ref_dir> <out_dir> [lod]

spec json (tools/blender/hero_specs/<part>.json):
  part, kit ('street'), ref (file in ref_dir), dims {..}, ratios {name: [photo, model]},
  view {yaw, pitch[, dist]}: camera azimuth from +f toward +s and elevation above the horizon, degrees;
        dist (m, optional): perspective camera that far from the part's box centre (close street photos),
  trace {mode: 'poly', pts: [[x, y], ..], size: [w, h] the image size the points were read at}
        {mode: 'white'} (object on a white / transparent background)
        {mode: 'color', lo: [r, g, b], hi: [r, g, b], crop: [x0, y0, x1, y1] (fractions)}
  clip {f: [a, b], s: [a, b], h: [a, b]} keep only triangles inside (to gate a head on a pole),
  cut {..} same keys: cut the geometry at the box faces (a photo that shows only part of the object),
  mats_exclude [..] materials left out of the model silhouette (the pole behind a box).
A part passes at IoU >= 0.80 for frontal product photos; street photos with perspective are indicative (>= 0.65).
"""
import glob
import json
import math
import os
import struct
import sys

import numpy as np
from PIL import Image, ImageDraw

CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def read_glb(path):
    b = open(path, 'rb').read()
    ln = struct.unpack_from('<I', b, 12)[0]
    J = json.loads(b[20:20 + ln]); bin0 = 20 + ln + 8
    def acc(i):
        a = J['accessors'][i]; v = J['bufferViews'][a['bufferView']]
        off = bin0 + v.get('byteOffset', 0) + a.get('byteOffset', 0); n = NC[a['type']]
        dt = np.dtype(CT[a['componentType']]); st = v.get('byteStride', 0)
        if st and st != dt.itemsize * n:
            raw = np.frombuffer(b, np.uint8, st * a['count'], off).reshape(a['count'], st)[:, :dt.itemsize * n].copy()
            return raw.view(dt).reshape(a['count'], n)
        return np.frombuffer(b, dt, a['count'] * n, off).reshape(a['count'], n)
    out = {}
    for nd in J['nodes']:
        if 'mesh' not in nd:
            continue
        tr = []
        for pr in J['meshes'][nd['mesh']]['primitives']:
            P = acc(pr['attributes']['POSITION']).astype(np.float64)
            I = acc(pr['indices']).reshape(-1, 3) if 'indices' in pr else np.arange(len(P)).reshape(-1, 3)
            mat = J['materials'][pr['material']]['name'] if 'material' in pr else ''
            fsh = np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1)      # glTF (X, Y, Z) -> (f, s, h)
            tr.append((mat, fsh[I]))
        out[nd['name']] = tr
    return out


def part_tris(G, part, spec=None):
    spec = spec or {}
    T = [t for name, prims in G.items() if name.split('.')[0] == part for m, t in prims if m not in spec.get('mats_exclude', [])]
    T = np.concatenate(T) if T else np.zeros((0, 3, 3))
    c = spec.get('clip')
    if c:
        keep = np.ones(len(T), bool)
        for i, k in enumerate('fsh'):
            if k in c:
                keep &= (T[:, :, i].min(1) >= c[k][0]) & (T[:, :, i].max(1) <= c[k][1])
        T = T[keep]
    c = spec.get('cut')
    if c and len(T):          # true cut: clamp the geometry onto the box faces (exact for axis-aligned views)
        T = T.copy()
        for i, k in enumerate('fsh'):
            if k in c:
                T[:, :, i] = np.clip(T[:, :, i], c[k][0], c[k][1])
    return T


def project(T, yaw, pitch, dist=None):
    """orthographic, or (dist given: camera `dist` metres from the bounding-box centre) perspective, as a close
    street photo is: the near top of an object looks bigger than its far foot"""
    y = math.radians(yaw); p = math.radians(pitch)
    d = np.array([-math.cos(y) * math.cos(p), -math.sin(y) * math.cos(p), -math.sin(p)])
    r = np.array([-math.sin(y), math.cos(y), 0.0]); u = np.cross(r, d)
    if not dist or not len(T):
        return np.stack([T @ r, T @ u], -1)
    P = T.reshape(-1, 3); c = (P.min(0) + P.max(0)) / 2
    Q = T - (c - d * dist)
    z = np.maximum(Q @ d, 1e-3)
    return np.stack([(Q @ r) / z, (Q @ u) / z], -1)


def raster(T2, size=700, pad=10):
    """black-on-white orthographic silhouette as a boolean mask cropped to the bounding box"""
    if not len(T2):
        return np.zeros((8, 8), bool)
    mn = T2.reshape(-1, 2).min(0); mx = T2.reshape(-1, 2).max(0)
    k = (size - 2 * pad) / max(mx - mn)
    W = int((mx[0] - mn[0]) * k) + 2 * pad; H = int((mx[1] - mn[1]) * k) + 2 * pad
    im = Image.new('L', (W, H), 0); dr = ImageDraw.Draw(im)
    for t in T2:
        dr.polygon([(pad + (x - mn[0]) * k, H - pad - (y - mn[1]) * k) for x, y in t], fill=255, outline=255)
    return crop(np.array(im) > 0)


def crop(m):
    ys = np.flatnonzero(m.any(1)); xs = np.flatnonzero(m.any(0))
    return m[ys[0]:ys[-1] + 1, xs[0]:xs[-1] + 1] if len(ys) else m


def photo_mask(img, tr):
    W, H = img.size
    mode = tr['mode']
    if mode == 'poly':
        sw, sh = tr.get('size', [W, H])
        im = Image.new('L', (W, H), 0)
        ImageDraw.Draw(im).polygon([(x * W / sw, y * H / sh) for x, y in tr['pts']], fill=255)
        return np.array(im) > 0
    a = np.array(img.convert('RGB')).astype(np.int32)
    if mode == 'white':
        obj = (255 - a).max(2) > tr.get('thr', 22)
    else:
        lo, hi = np.array(tr['lo']), np.array(tr['hi'])
        obj = ((a >= lo) & (a <= hi)).all(2)
        if 'crop' in tr:
            x0, y0, x1, y1 = tr['crop']; k = np.zeros_like(obj); k[int(y0 * H):int(y1 * H), int(x0 * W):int(x1 * W)] = True; obj &= k
    # keep the largest blob and fill its holes: flood the background from the border
    im = Image.fromarray((obj * 255).astype(np.uint8)).filter(__import__('PIL.ImageFilter', fromlist=['x']).MedianFilter(5))
    big = Image.new('L', (W + 2, H + 2), 0); big.paste(im, (1, 1))
    ImageDraw.floodfill(big, (0, 0), 128)
    m = np.array(big)[1:-1, 1:-1] != 128
    # largest connected component by row-run flood from the densest point
    ys, xs = np.nonzero(m)
    if not len(ys):
        return m
    seed = (int(np.median(xs)), int(np.median(ys)))
    if not m[seed[1], seed[0]]:
        i = np.argmin((xs - seed[0]) ** 2 + (ys - seed[1]) ** 2); seed = (int(xs[i]), int(ys[i]))
    im2 = Image.fromarray((m * 255).astype(np.uint8)).copy(); ImageDraw.floodfill(im2, seed, 100, thresh=10)
    return np.array(im2) == 100


def fit(m, Hn=400):
    m = crop(m)
    w = max(1, int(round(m.shape[1] * Hn / m.shape[0])))
    return np.array(Image.fromarray((m * 255).astype(np.uint8)).resize((w, Hn), Image.BILINEAR)) > 127


def iou(a, b):
    """both masks at the same height, aligned on their bounding-box centres"""
    W = max(a.shape[1], b.shape[1]) + 2
    A = np.zeros((a.shape[0], W), bool); B = np.zeros_like(A)
    xa = (W - a.shape[1]) // 2; xb = (W - b.shape[1]) // 2
    A[:, xa:xa + a.shape[1]] = a; B[:, xb:xb + b.shape[1]] = b
    return float((A & B).sum()) / max(1, int((A | B).sum())), A, B


def edge(m):
    e = np.zeros_like(m)
    e[1:-1, 1:-1] = m[1:-1, 1:-1] & ~(m[:-2, 1:-1] & m[2:, 1:-1] & m[1:-1, :-2] & m[1:-1, 2:])
    for _ in range(1):
        e[1:, :] |= e[:-1, :]; e[:, 1:] |= e[:, :-1]
    return e


def tile(m, Hn=400, col=(0, 0, 0)):
    m = fit(m, Hn); im = np.full((Hn + 40, max(m.shape[1] + 40, 160), 3), 255, np.uint8)
    x = (im.shape[1] - m.shape[1]) // 2
    im[20:20 + Hn, x:x + m.shape[1]][m] = col
    return im


def gate(G, spec, ref_dir, out_dir):
    part = spec['part']
    T = part_tris(G, part, spec)
    v = spec.get('view', {'yaw': 0, 'pitch': 0})
    mm = raster(project(T, v['yaw'], v['pitch'], v.get('dist')))
    front = raster(project(T, 0, 0)); side = raster(project(T, 90, 0))
    tiles = []; score = None
    ref = os.path.join(ref_dir, spec['ref']) if spec.get('ref') else None
    if ref and os.path.exists(ref) and spec.get('trace'):
        img = Image.open(ref)
        if img.mode in ('RGBA', 'LA', 'P'):
            img = img.convert('RGBA'); bg = Image.new('RGBA', img.size, (255, 255, 255, 255)); img = Image.alpha_composite(bg, img)
        img = img.convert('RGB')
        pm = photo_mask(img, spec['trace'])
        ys = np.flatnonzero(pm.any(1)); xs = np.flatnonzero(pm.any(0))
        ph = np.array(img).copy(); ph[edge(pm)] = (0, 230, 60)
        if len(ys):
            m = 12; ph = ph[max(0, ys[0] - m):ys[-1] + m, max(0, xs[0] - m):xs[-1] + m]
        k = 440 / ph.shape[0]
        tiles.append(np.array(Image.fromarray(ph).resize((max(1, int(ph.shape[1] * k)), 440), Image.LANCZOS)))
        score, A, B = iou(fit(mm), fit(pm))
        ov = np.full((440, max(A.shape[1] + 40, 200), 3), 255, np.uint8); x = (ov.shape[1] - A.shape[1]) // 2
        reg = ov[20:420, x:x + A.shape[1]]
        reg[A & B] = (70, 70, 70); reg[A & ~B] = (40, 90, 220); reg[B & ~A] = (240, 150, 150); reg[edge(B)] = (220, 0, 0)
        tiles.append(ov)
    tiles += [tile(front), tile(side)]
    Wt = sum(t.shape[1] for t in tiles) + 10 * (len(tiles) + 1)
    sheet = Image.new('RGB', (Wt, 470), (236, 234, 228)); x = 10
    for t in tiles:
        sheet.paste(Image.fromarray(t), (x, 26)); x += t.shape[1] + 10
    d = ImageDraw.Draw(sheet)
    d.text((10, 6), f"{part}   silhouette IoU {'n/a' if score is None else '%.2f' % score}   (grey = both, blue = model only, pink = photo only, red = photo outline)   then front, side",
           fill=(20, 20, 20))
    os.makedirs(out_dir, exist_ok=True)
    sheet.save(os.path.join(out_dir, part + '.png'))
    ext = T.reshape(-1, 3).max(0) - T.reshape(-1, 3).min(0) if len(T) else np.zeros(3)
    return {'part': part, 'iou': None if score is None else round(score, 3), 'tris': int(len(T)),
            'extent_fsh': [round(float(x), 3) for x in ext]}


def main():
    kit, sp, ref_dir, out_dir = sys.argv[1:5]
    lod = sys.argv[5] if len(sys.argv) > 5 else '0'
    files = sorted(glob.glob(os.path.join(sp, '*.json'))) if os.path.isdir(sp) else [sp]
    cache = {}; res = []
    for f in files:
        spec = json.load(open(f, encoding='utf-8'))
        k = spec.get('kit', 'street')
        if k not in cache:
            cache[k] = read_glb(os.path.join(kit, k, f'{k}_lod{lod}.glb'))
        r = gate(cache[k], spec, ref_dir, out_dir); res.append(r); print(json.dumps(r), flush=True)
    json.dump(res, open(os.path.join(out_dir, 'gate.json'), 'w'), indent=1)


if __name__ == '__main__':
    main()
