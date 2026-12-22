# Draws data/kit/mirage/mirage_livery.png: the Fliegerstaffel 10 "Swiss Farewell" scheme (R-2116, 2003),
# traced by hand from the side, top and bottom views of the scheme and mapped onto the jet by planar projection.
#   rows    0..1023  side view   x -7.2..9.2 (left->right), y 3.0..-1.2 (top->bottom)
#   rows 1024..1535  top view    x as above, z +4.3..-4.3
#   rows 1536..2047  bottom view x as above, z +4.3..-4.3
# mirage.js samples it by the surface normal (object space).  Run: python tools/mirage_livery.py
import math, os
from PIL import Image, ImageDraw, ImageFont

SS = 2                      # supersampling
W, H = 2048 * SS, 2048 * SS
X0, X1 = -7.2, 9.2
PEARL = (222, 225, 226); MARK = (98, 112, 126); ANTH = (50, 52, 56); EYEB = (146, 160, 172); TAN = (196, 186, 156)
WHITE = (240, 242, 242); ROUND = (128, 138, 148)

img = Image.new('RGB', (W, H), PEARL); d = ImageDraw.Draw(img)

def px_side(x, y): return ((x - X0) / (X1 - X0) * W, (3.0 - y) / 4.2 * (H / 2))
def px_top(x, z, band): return ((x - X0) / (X1 - X0) * W, H / 2 + band * H / 4 + (4.3 - z) / 8.6 * (H / 4))

# --- reference views -> jet coordinates
# side (left view, nose right; screen px at 5x zoom, scroll 660,980), calibrated on the nozzle exit and the fin
def side(sx, sy): return (-6.7 + (sx - 100) / 117.95, 2.8 - (sy - 30) / 120.5)
# top view, in original-image px: wing tips (535.4,332.7)=right wing (-z) and (468.1,525.0)=left (+z), both at x=-3.53
def top_img(ix, iy):
    cx, cy = 501.75, 428.85; dx, dy = ix - cx, iy - cy
    return (-3.53 - (dx * 0.9439 + dy * 0.3303) / 24.79, -(dx * 0.3303 - dy * 0.9439) / 24.79)   # the jet's right wing is -z
def top9(sx, sy): return top_img((sx + 3740) / 9, (sy + 3360) / 9)
# bottom view: tips (223.1,381.5)=+z and (153.8,571.9)=-z at x=-3.53
def bot_img(ix, iy):
    cx, cy = 188.45, 476.7; dx, dy = ix - cx, iy - cy
    return (-3.53 - (dx * -0.9397 + dy * -0.342) / 24.65, -(dx * 0.342 - dy * 0.9397) / 24.65)
def bot6(sx, sy): return bot_img((sx + 1100) / 6, (sy + 2740) / 6)

def stroke(pts, w):
    """thick polyline -> polygon (in the reference's own px, which are near-isotropic)"""
    L, R = [], []
    for i, (x, y) in enumerate(pts):
        a = pts[max(i - 1, 0)]; b = pts[min(i + 1, len(pts) - 1)]
        tx, ty = b[0] - a[0], b[1] - a[1]; n = math.hypot(tx, ty) or 1; nx, ny = -ty / n * w / 2, tx / n * w / 2
        L.append((x + nx, y + ny)); R.append((x - nx, y - ny))
    return L + R[::-1]
def taper(pts, w0, w1):
    L, R = [], []; N = len(pts) - 1
    for i, (x, y) in enumerate(pts):
        a = pts[max(i - 1, 0)]; b = pts[min(i + 1, N)]; w = w0 + (w1 - w0) * i / max(N, 1)
        tx, ty = b[0] - a[0], b[1] - a[1]; n = math.hypot(tx, ty) or 1; nx, ny = -ty / n * w / 2, tx / n * w / 2
        L.append((x + nx, y + ny)); R.append((x - nx, y - ny))
    return L + R[::-1]
def ellipse(cx, cy, rx, ry, rot=0, n=48):
    c, s = math.cos(math.radians(rot)), math.sin(math.radians(rot))
    return [(cx + rx * math.cos(t) * c - ry * math.sin(t) * s, cy + rx * math.cos(t) * s + ry * math.sin(t) * c) for t in (2 * math.pi * i / n for i in range(n))]
def bez(p0, p1, p2, n=16): return [((1-t)**2*p0[0]+2*(1-t)*t*p1[0]+t*t*p2[0], (1-t)**2*p0[1]+2*(1-t)*t*p1[1]+t*t*p2[1]) for t in (i/n for i in range(n+1))]

def poly_side(pts, col):
    d.polygon([px_side(*side(*p)) for p in pts], fill=col)
def poly_top(pts, col, conv=top9, band=0):
    d.polygon([px_top(*conv(*p), band) for p in pts], fill=col)

# ================= SIDE =================
# dark belly band (the anthracite underside showing in profile)
belly = [(-7.3, -0.33), (-5.0, -0.38), (-3.0, -0.45), (0, -0.5), (3, -0.52), (5.5, -0.5), (7, -0.38), (8.2, -0.27), (9.3, -0.1)]
d.polygon([px_side(x, y) for x, y in belly] + [px_side(9.3, -1.3), px_side(-7.3, -1.3)], fill=ANTH)
# tan fin cap
poly_side([(30, 28), (172, 28), (217, 56), (52, 74)], TAN)
# fin feathers: three bands from the fin trailing edge sweeping down to the eye
poly_side(taper([(40, 82), (300, 168), (520, 240), (650, 276)], 30, 16), MARK)
poly_side(taper([(70, 158), (300, 220), (520, 270)], 26, 12), MARK)
poly_side(taper([(110, 238), (300, 262), (490, 283)], 24, 10), MARK)
# rear-fuselage "Z": top arm, diagonal and the long bottom line
poly_side(taper([(96, 296), (300, 292), (492, 286)], 14, 11), MARK)
poly_side(stroke([(108, 393), (300, 343), (494, 290)], 14), MARK)
poly_side(stroke([(110, 389), (500, 386), (852, 384)], 11), MARK)
# the hawk eye: brow arch, beak wedge, almond eye with pupil, tear bar
arch = bez((502, 380), (488, 290), (580, 278)) + bez((580, 278), (700, 270), (760, 296))[1:] + bez((760, 296), (835, 330), (852, 390))[1:]
poly_side(stroke(arch, 14), MARK)
poly_side([(533, 294), (680, 306), (668, 354)], MARK)
poly_side(ellipse(700, 332, 43, 31), MARK)
poly_side(ellipse(691, 332, 22, 25), PEARL)
poly_side(ellipse(700, 330, 21, 27), MARK)
poly_side(ellipse(696, 331, 7, 22, 12), PEARL)
poly_side([(758, 304), (768, 304), (768, 372), (758, 372)], MARK)
# serial on the rear fuselage
vpm = (H / 2) / 4.2; hpm = W / (X1 - X0)          # px per metre (the side map is anisotropic)
f = ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf', int(0.12 * vpm))
tmp = Image.new('L', (int(1.2 * vpm), int(0.2 * vpm)), 0); ImageDraw.Draw(tmp).text((0, 0), 'R-2116', fill=255, font=f)
tmp = tmp.resize((int(tmp.width * hpm / vpm), tmp.height), Image.LANCZOS)
img.paste((70, 74, 80), tuple(int(v) for v in px_side(*side(150, 333))), tmp)

# ================= TOP =================
# roundels: grey disc, white Swiss cross
for ix, iy, r in ((518.1, 349.2, 7.7), (465.8, 493.3, 7.5)):
    x, z = top_img(ix, iy); rr = r / 24.79
    d.polygon([px_top(x + rr * math.cos(t), z + rr * math.sin(t), 0) for t in (2 * math.pi * i / 48 for i in range(48))], fill=ROUND)
    a, b = rr * 0.62, rr * 0.2
    for (u0, v0, u1, v1) in ((-a, -b, a, b), (-b, -a, b, a)):
        d.polygon([px_top(x + u, z + v, 0) for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))], fill=WHITE)
# right (upper in the view) wing root group
poly_top(ellipse(625, 138, 52, 48), MARK); poly_top([(515, 160), (585, 108), (600, 180)], MARK)
poly_top([(590, 130), (618, 112), (650, 116), (656, 130), (636, 124), (610, 127), (596, 140)], PEARL)
poly_top(taper([(180, 74), (420, 210), (640, 340)], 24, 18), MARK)
poly_top(stroke([(268, 118), (302, 200)], 18), MARK)
poly_top(ellipse(372, 180, 48, 26, 25), MARK); poly_top(ellipse(380, 184, 9, 21, -20), PEARL)
poly_top([(430, 236), (494, 198), (632, 344)], MARK)
poly_top(stroke(bez((736, 298), (712, 360), (640, 380)), 22), MARK)
# left (lower) wing root group
poly_top(taper([(55, 383), (200, 358), (420, 370), (600, 395), (700, 386)], 22, 18), MARK)
poly_top(stroke([(168, 412), (198, 360)], 20), MARK)
poly_top(stroke([(216, 370), (266, 446)], 18), MARK)
poly_top(ellipse(312, 437, 13, 28), MARK)
poly_top([(365, 423), (590, 470), (395, 497)], MARK)
poly_top(stroke(bez((590, 398), (660, 450), (632, 572)), 24), MARK)
poly_top(ellipse(432, 625, 55, 52), MARK); poly_top([(380, 535), (400, 600), (470, 585)], MARK)
poly_top([(400, 630), (420, 655), (450, 650), (462, 628), (445, 640), (420, 641)], PEARL)
# feather fan running to the tail
for a, b, e in (((690, 370), (985, 400), (1350, 640)), ((700, 400), (985, 515), (1352, 660)), ((660, 470), (985, 560), (1355, 672)),
                ((650, 500), (985, 630), (1358, 684)), ((760, 540), (985, 685), (1360, 696)), ((750, 410), (985, 450), (1350, 650))):
    poly_top(taper([a, b, e], 17, 8), MARK)

# ================= BOTTOM =================
d.rectangle([0, H * 3 // 4, W, H], fill=ANTH)
B = lambda pts: poly_top(pts, EYEB, conv=bot6, band=1)
B([(95, 125), (200, 100), (320, 92), (430, 95), (520, 108), (600, 140), (660, 190), (710, 250), (745, 305), (762, 365),
   (735, 360), (712, 312), (678, 252), (628, 197), (568, 157), (500, 132), (420, 120), (320, 118), (220, 128), (150, 145)])
B([(85, 155), (150, 220), (230, 300), (320, 372), (420, 432), (520, 462), (620, 452), (700, 422), (748, 395),
   (740, 388), (700, 400), (620, 426), (520, 436), (432, 410), (342, 350), (262, 286), (182, 212), (112, 160)])
B([(205, 180), (335, 170), (300, 272)])
B([(515, 240), (552, 250), (525, 350), (485, 345)])
B([(622, 250), (655, 285), (680, 330), (688, 368), (568, 398), (598, 365), (612, 315)])

out = os.path.join(os.path.dirname(__file__), '..', 'data', 'kit', 'mirage', 'mirage_livery.png')
img.resize((W // SS, H // SS), Image.LANCZOS).save(out, optimize=True)
print('wrote', os.path.abspath(out))
