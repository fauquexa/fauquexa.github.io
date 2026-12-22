# Draws the two Fliegerstaffel 10 "Mirage Swiss Farewell" (2003) paint schemes for the Mirage IIIRS:
#   data/kit/mirage/mirage_livery.png        R-2110, black-grey on top, pale grey underneath
#   data/kit/mirage/mirage_livery_light.png  R-2116, pale pearl grey on top, anthracite underneath
# Run: python tools/mirage_livery.py
# Vector shapes, drawn by hand from corner positions measured on side / top / bottom views of the real scheme. One artwork
# per side: seen from above, the markings on the fuselage are the same side artwork going over the shoulders, so mirage.js
# projects the side map over the whole fuselage and fin; only the wings use the top map.
#   rows    0..1023  side    x -7.2..9.2 (left->right), y 3.0..-1.2 (top->bottom); alpha 0 = below the belly line (bottom map)
#   rows 1024..1535  top     x as above, |z| 0..4.3 (both wings alike)
#   rows 1536..2047  bottom  x as above, |z| 0..4.3
import math, os
from PIL import Image, ImageDraw, ImageFont

SS = 2
W, H = 4096 * SS, 2048 * SS
X0, X1 = -7.2, 9.2
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'kit', 'mirage')
PAL = {
    'dark': dict(base=(88, 94, 101), mark=(206, 211, 214), fade=(118, 125, 133), under=(206, 209, 211), eye=(112, 118, 126), tan=(212, 206, 170),
                 text=(196, 201, 205), faint=(124, 130, 138), serial='R-2110', disc=None),
    'light': dict(base=(222, 225, 226), mark=(84, 101, 120), fade=(84, 101, 120), under=(50, 52, 56), eye=(104, 122, 140), tan=(200, 192, 164),
                  text=(84, 101, 120), faint=(176, 182, 188), serial='R-2116', disc=(118, 130, 144)),
}

# side-view units: 78.3 / 80 px per metre, fin leading edge and spine as anchors (within ~2 cm of the model's own outline)
def P(px, py): return (-3.70 - (px - 1010) / 78.3, 0.84 - (py - 416) / 80.0)
def E(u, v): return (700 + u / 7.143, 400 + v / 7.143)      # measured on the eye close-up
def T(u, v): return (700 + u / 3.509, 250 + v / 3.509)      # measured on the tail close-up
def N(u, v): return (266 + u / 19.23, 466 + v / 19.23)      # measured on the lettering close-up
def TOP(u, v): return (-3.65 + (u - 333) / 103.0, abs(462 - v) / 103.0)
def BOT(u, v): return (-3.65 + (685 - u) / 132.0, (288 - v) / 132.0)

def sp(pts, n=14):
    """smooth curve through the points (centripetal enough for these gentle arcs)"""
    if len(pts) < 3: return list(pts)
    q = [(2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1])] + list(pts) + [(2 * pts[-1][0] - pts[-2][0], 2 * pts[-1][1] - pts[-2][1])]
    out = []
    for i in range(1, len(q) - 2):
        a, b, c, e = q[i - 1:i + 3]
        for k in range(n):
            t = k / n
            out.append(tuple(0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - e[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + e[j]) * t ** 3) for j in (0, 1)))
    out.append(tuple(pts[-1])); return out

# ---------------------------------------------------------------- shapes (view px): (kind, polygon); kind m = marking, b = base
def eye_and_fan():
    e = lambda *p: [E(*q) for q in p]; t = lambda *p: [T(*q) for q in p]
    S = []
    # brow: outer edge from the front foot over the top to the rear foot, and back along the inner edge
    outer = sp(e((92, 725), (128, 640), (200, 517), (290, 410), (400, 322), (520, 262), (700, 228), (900, 195), (1200, 155), (1400, 138), (1540, 140), (1660, 172), (1760, 232),
                 (1835, 315), (1874, 400), (1880, 470), (1866, 560), (1838, 660)))
    inner = sp(e((1752, 660), (1782, 560), (1800, 470), (1796, 405), (1758, 330), (1690, 262), (1600, 208), (1500, 182), (1400, 183), (1200, 200), (900, 245), (700, 285), (590, 312)))
    S.append(('m', outer + inner + e((593, 622), (222, 608), (190, 682), (176, 725))))
    S.append(('b', e((222, 608)) + sp(e((222, 608), (300, 500), (380, 425), (450, 372), (508, 345))) + sp(e((508, 345), (489, 410), (485, 480), (492, 550), (508, 620)))))
    S.append(('b', sp(e((597, 311), (572, 400), (567, 460), (574, 530), (595, 622))) + e((1752, 655)) + inner))
    # the long bar under the eye, running aft to the point of the fan
    S.append(('m', e((222, 608), (590, 622), (1750, 655)) + t((905, 848), (1530, 860), (1600, 862), (1778, 902), (1200, 889), (640, 877), (88, 862))))
    # eyeball: white with a round iris (base colour) and a slit
    S.append(('m', e((607, 330), (865, 305)) + sp(e((865, 305), (800, 341), (757, 415), (772, 482), (815, 550), (882, 612))) + sp(e((882, 612), (800, 582), (730, 522), (668, 440), (607, 330)))))
    S.append(('m', e((935, 308), (1660, 245), (1400, 420), (1200, 545)) + sp(e((1200, 545), (1100, 590), (1010, 616), (938, 625))) + sp(e((938, 625), (1010, 556), (1062, 490), (1087, 418), (1068, 362), (1010, 322), (935, 308)))))
    S.append(('m', sp(e((875, 325), (918, 395), (940, 470), (941, 545), (920, 612))) + sp(e((920, 612), (868, 540), (838, 470), (832, 420), (846, 370), (875, 325)))))
    # fan: four feathers and the diagonal, all growing out of the back of the brow
    f1 = sp(t((680, 595), (1000, 463), (1400, 308), (1816, 146))) + t((1945, 143), (1905, 194)) + sp(t((1880, 197), (1500, 338), (1100, 488), (787, 598)))
    f2 = t((826, 608), (960, 597)) + sp(t((960, 598), (1150, 528), (1500, 412), (1850, 300))) + sp(t((1814, 380), (1500, 480), (1200, 562), (940, 630)))
    f3 = sp(t((1030, 645), (1200, 625), (1420, 580), (1768, 486))) + sp(t((1734, 584), (1500, 617), (1300, 641), (1082, 668)))
    f4 = sp(t((1195, 703), (1350, 686), (1550, 668), (1700, 662), (1875, 663))) + sp(t((1810, 692), (1650, 698), (1450, 716), (1290, 739)))
    diag = t((826, 608), (940, 630), (1030, 645), (1082, 668), (1195, 703), (1290, 739), (1778, 902), (1690, 876), (1530, 860), (1150, 735), (888, 644))
    S.append(('m', t((760, 600), (787, 598), (826, 608), (960, 600), (940, 630), (888, 646), (872, 650), (800, 605))))   # where the brow runs into the fan
    S += [('f', f1), ('f', f2), ('f', f3), ('m', f4), ('m', diag)]
    return S

SCRIPT = [   # 'Mirage III RS' lettering: brush strokes (width, points)
    (26, [(98, 300), (160, 225), (235, 165), (300, 138)]), (30, [(285, 170), (215, 270), (150, 380), (110, 480)]), (22, [(110, 480), (190, 400), (270, 260), (330, 200)]),
    (30, [(335, 190), (330, 280), (270, 390), (220, 492)]), (22, [(220, 492), (300, 400), (380, 290), (440, 245)]), (30, [(445, 245), (430, 320), (370, 410), (315, 482)]), (18, [(315, 482), (390, 420), (440, 350), (470, 310)]),
    (30, [(530, 270), (505, 340), (492, 405), (520, 432), (565, 380), (600, 290)]), (30, [(532, 216), (536, 222)]),
    (28, [(585, 225), (640, 240), (690, 248)]), (30, [(640, 250), (625, 320), (622, 400), (660, 412), (700, 380)]),
    (28, [(800, 255), (730, 290), (695, 360), (712, 412), (770, 370), (810, 270)]), (28, [(812, 262), (790, 340), (782, 400), (830, 395)]),
    (28, [(960, 245), (880, 280), (840, 350), (860, 395), (920, 350), (965, 250)]), (28, [(965, 250), (930, 370), (850, 490), (760, 550), (690, 560)]), (22, [(690, 560), (740, 500), (840, 440), (900, 428), (960, 444)]),
    (30, [(990, 345), (1080, 290), (1110, 240), (1060, 238), (990, 310), (985, 385), (1030, 402), (1110, 365), (1180, 325), (1320, 285), (1450, 245)]),
    (32, [(1215, 150), (1190, 290), (1160, 425)]), (32, [(1295, 150), (1270, 290), (1240, 425)]), (32, [(1380, 150), (1350, 290), (1320, 425)]), (18, [(1170, 148), (1410, 148)]), (18, [(1125, 427), (1360, 427)]),
    (34, [(1530, 150), (1495, 290), (1460, 425)]), (18, [(1475, 146), (1560, 146)]), (18, [(1410, 427), (1500, 427)]),
    (28, [(1535, 148), (1610, 160), (1625, 215), (1580, 268), (1510, 285)]), (32, [(1540, 285), (1575, 360), (1610, 427)]), (18, [(1590, 427), (1640, 427)]), (22, [(1650, 242), (1690, 242)]),
    (32, [(1825, 165), (1770, 148), (1705, 175), (1700, 230), (1760, 290), (1790, 350), (1760, 410), (1700, 425), (1655, 395)]), (16, [(1830, 145), (1820, 185)]), (16, [(1650, 360), (1648, 420)]),
    (24, [(1795, 265), (1860, 285), (1900, 330), (1890, 365), (1850, 370)]),
]
BELLY = [(0, 500), (108, 507), (250, 511), (428, 511), (600, 513), (700, 517.5), (800, 522), (960, 527), (1048, 528.5), (1070, 515), (1140, 513), (1210, 511), (1330, 509)]
EYE_OUT = [(82, 274), (130, 226), (190, 179), (270, 135), (330, 114), (390, 109), (440, 117), (500, 140), (590, 188), (680, 238), (750, 274)]
EYE_OUT_IN = [(685, 274), (600, 226), (520, 184), (455, 152), (390, 139), (330, 144), (270, 165), (200, 206), (150, 246), (120, 274)]
ALMOND = [(135, 288), (200, 229), (280, 188), (370, 173), (460, 189), (560, 236), (672, 288)]

class Sheet:
    def __init__(s, c):
        s.c = c; s.im = Image.new('RGB', (W, H), c['base']); s.d = ImageDraw.Draw(s.im); s.al = Image.new('L', (W, H), 255)
    def xy(s, x, y): return ((x - X0) / (X1 - X0) * W, (3.0 - y) / 4.2 * (H / 2))
    def zz(s, x, z, band): return ((x - X0) / (X1 - X0) * W, H / 2 + band * H / 4 + z / 4.3 * (H / 4))
    def side(s, pts, col): s.d.polygon([s.xy(*P(*p)) for p in pts], fill=col)
    def feather(s, pts):
        """a fin feather: light at the root, fading toward the trailing edge"""
        q = [s.xy(*P(*p)) for p in pts]; x0, y0 = int(min(a for a, _ in q)), int(min(b for _, b in q)); x1, y1 = int(max(a for a, _ in q)) + 1, int(max(b for _, b in q)) + 1
        m = Image.new('L', (x1 - x0, y1 - y0), 0); ImageDraw.Draw(m).polygon([(a - x0, b - y0) for a, b in q], fill=255)
        r = Image.new('RGB', (x1 - x0, 1)); a, b = s.c['mark'], s.c['fade']
        ua, ub = s.xy(*P(*T(1330, 0)))[0], s.xy(*P(*T(1900, 0)))[0]        # the fade runs over the rear half of the fin
        for i in range(x1 - x0):
            t = max(0.0, min(1.0, (i + x0 - ua) / (ub - ua))); t = t * t * (3 - 2 * t); r.putpixel((i, 0), tuple(round(a[k] + (b[k] - a[k]) * t) for k in range(3)))
        s.im.paste(r.resize(m.size), (x0, y0), m)
    def stroke(s, pts, w, col):
        q = sp(pts, 10); r = w / 2
        for (x, y), (x2, y2) in zip(q, q[1:] or q):
            n = max(2, int(math.hypot(x2 - x, y2 - y) / 3))
            for k in range(n + 1):
                a, b = x + (x2 - x) * k / n, y + (y2 - y) * k / n; c0 = s.xy(*P(*N(a - r, b - r))); c1 = s.xy(*P(*N(a + r, b + r)))
                s.d.ellipse([min(c0[0], c1[0]), min(c0[1], c1[1]), max(c0[0], c1[0]), max(c0[1], c1[1])], fill=col)

def draw(name):
    c = PAL[name]; s = Sheet(c); d = s.d
    # ---- side
    for k, poly in eye_and_fan():
        if k == 'f': s.feather(poly)
        else: s.side(poly, c['mark'] if k == 'm' else c['base'])
    s.side([T(*p) for p in ((1545, 138), (1600, 100), (1652, 66), (1690, 57), (1990, 55), (1990, 143), (1700, 141))], c['tan'])                 # dielectric fin tip
    s.side([T(*p) for p in ((1293, 263), (1325, 247), (1355, 231), (1364, 248), (1362, 272), (1328, 275))], c['tan'])                        # antenna patch on the leading edge
    s.side([T(*p) for p in ((1855, 168), (1888, 168), (1888, 187), (1855, 187))], (196, 28, 24))
    for w, pts in SCRIPT: s.stroke(pts, w * 0.84, c['text'])
    tri = [(250 + u / 8, 400 + v / 8) for u, v in ((975, 588), (1162, 588), (1066, 748))]                                                    # ejection seat triangle
    s.d.line([s.xy(*P(*p)) for p in tri + tri[:2]], fill=c['faint'], width=3 * SS)
    s.side([(250 + u / 8, 400 + v / 8) for u, v in ((1015, 600), (1120, 600), (1105, 625), (1030, 625))], c['faint'])
    # serial
    a, b = s.xy(*P(1198.5, 463)), s.xy(*P(1156.5, 474)); w, h = int(b[0] - a[0]), int(b[1] - a[1])
    f = ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf', 400); t = Image.new('L', (2400, 600), 0); ImageDraw.Draw(t).text((20, 20), c['serial'], fill=255, font=f)
    t = t.crop(t.getbbox()).resize((abs(w), h), Image.LANCZOS).transpose(Image.FLIP_LEFT_RIGHT)   # lettering reads forwards on the nose-left side; the shader mirrors it on the other
    s.im.paste(c['text'], (int(min(a[0], b[0])), int(a[1])), t)
    # below the belly line: underside colour, alpha 0 -> the shader takes the bottom map
    q = [s.xy(*P(*p)) for p in BELLY]; q = [(W, q[0][1])] + q + [(0, q[-1][1])] + [(0, H / 2 - 1), (W, H / 2 - 1)]
    d.polygon(q, fill=c['under']); ImageDraw.Draw(s.al).polygon(q, fill=0)
    # ---- top of the wing: teardrop beside the fuselage, roundel near the tip
    d.rectangle([0, H // 2, W, H * 3 // 4 - 1], fill=c['base'])
    tp = lambda pts, col: d.polygon([s.zz(*TOP(*p), 0) for p in pts], fill=col)
    drop = sp([(491, 372), (463, 362), (437, 368), (417, 355), (412, 341), (420, 326), (440, 319), (458, 321), (472, 330), (478, 344)]) + [(491, 372)]
    tp(drop, c['mark'])
    tp(sp([(428, 352), (424, 341), (431, 332), (445, 329), (458, 333), (463, 341)]) + [(463, 341), (450, 339), (437, 343)], c['base'])
    x, z = TOP(367, 143); R = 0.32
    ring = lambda r, col: d.polygon([s.zz(x + r * math.cos(k * math.pi / 60), z + r * math.sin(k * math.pi / 60), 0) for k in range(120)], fill=col)
    if c['disc']: ring(R, c['disc']); cross = (240, 242, 242)
    else: ring(R, c['mark']); ring(R - 0.022, c['base']); cross = c['mark']
    a, b = R * 0.74, R * 0.235
    for A, B in ((a, b), (b, a)): d.polygon([s.zz(x + i * A, z + j * B, 0) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))], fill=cross)
    # ---- underside: the big eye across fuselage and wings
    d.rectangle([0, H * 3 // 4, W, H], fill=c['under'])
    bt = lambda pts, col: d.polygon([s.zz(x, max(z, 0), 1) for x, z in (BOT(*p) for p in pts)], fill=col)
    bt(sp(EYE_OUT) + sp(EYE_OUT_IN), c['eye'])
    bt(sp(ALMOND), c['eye'])
    bt([(172, 288)] + sp([(172, 288), (215, 246), (268, 216)]) + sp([(268, 216), (251, 250), (245, 288)]), c['under'])
    bt(sp([(312, 237), (330, 239), (345, 245)]) + sp([(345, 245), (340, 268), (339, 288)]) + [(302, 288)] + sp([(302, 288), (304, 262), (312, 237)]), c['under'])
    bt([(512, 288), (510, 262), (506, 243), (600, 288)], c['under'])
    return s

if __name__ == '__main__':
    for name, fn in (('dark', 'mirage_livery.png'), ('light', 'mirage_livery_light.png')):
        s = draw(name); im = s.im.resize((W // SS, H // SS), Image.LANCZOS); im.putalpha(s.al.resize((W // SS, H // SS), Image.LANCZOS))
        im.save(os.path.join(OUT, fn), optimize=True); print('wrote', fn, os.path.getsize(os.path.join(OUT, fn)))
