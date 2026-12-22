"""SIGN_LAYOUT v1: parametric face generator for Swiss direction signs, street-name plates, business arrows, advance
direction signs, bus stop plates and speed/zone numbers. Reference implementation; the app's runtime text atlas ports
it one to one (see SIGN_LAYOUT.md). Import-light: RULES and the geometry helpers need only math; layout() needs a
signraster.Font for text measurement.

Units: metres on the face, x to the viewer's right, y up, origin = face centre. Every length rule is in units of the
cap height c of the main text unless noted. A face is a list of ops ('fill', [subpaths], colour, rule) painted in order.
Calibrated against the SSV diagrams (Wikimedia Commons, public domain) and Alain's photos; see SIGN_LAYOUT.md.
"""
import math

# ------------------------------------------------------------------ colours (sRGB hex; SSV print values from the diagrams)
COL = {
    'blue': 0x1a67bb, 'green': 0x00975f, 'white': 0xffffff, 'black': 0x231f20, 'red': 0xee2c30, 'yellow': 0xfdd200,
    'orange': 0xf39200, 'brown': 0x6d4129, 'navy': 0x1c2330, 'grey': 0x8d8f91, 'post': 0xfbc900,
    'busblue': 0x0e4a95, 'busgrey': 0x8a8f93, 'pa': 0xf6bb00,
}

RULES = {
    'font': {'file': 'font/FiraSansCondensed-SemiBold.ttf', 'family': 'Fira Sans Condensed', 'weight': 600, 'kerning': False,
             'sxDirection': 0.95, 'note': 'stand-in for ASTRA-Frutiger (direction signs) and Frutiger Condensed (street names); '
                                           'sx 0.95 matches the ink width of the SSV diagram text (Zuerich: 3.45 cap heights)'},
    # 4.31 / 4.32 / 4.33 / 4.34 Wegweiser (arrow arms). Measured on "CH-Hinweissignal-Wegweiser fuer Hauptstrassen.svg".
    'wegweiser': {'cap': 0.20, 'H1': 1.786, 'pitch': 1.45, 'border': 0.107, 'tipOuter': 0.88, 'margin': 1.13, 'gapTip': 1.0,
                  'base1': 0.465, 'quant': 0.10, 'maxLines': 3, 'corner': 0.0,
                  'schemes': {'blue': ('blue', 'white', 'white', 'white'), 'green': ('green', 'white', 'white', 'white'),
                              'white': ('white', 'black', 'black', 'black'), 'orange': ('orange', 'black', 'black', 'black')},
                  'note': 'scheme = (field, text, border, tip); H = H1 + (lines-1)*pitch (in c); border = 0.107c; inner field is an arrow '
                          'with a 90 deg tip; the plate outline tip is 0.88 H long (border colour fills the gap); text left-aligned '
                          '1.13c after the field edge on the tail side, >= 1.0c before the field tip; length rounded up to 0.10 m'},
    # 4.36 / 4.37 Vorwegweiser (advance direction sign): rectangle, junction diagram drawn from the junction geometry
    'advance': {'cap': 0.14, 'margin': 0.6, 'stem': 0.55, 'head': (1.35, 1.0), 'textGap': 0.45, 'border': 0.107, 'corner': 0.25,
                'pitch': 1.45, 'fieldPad': 0.30,
                'note': 'diagram: stem width 0.55c from the bottom centre up to the node at 45% of the diagram height; one arm per exit '
                        'at its real angle snapped to 45 deg; arrow head 1.35c wide, 1.0c long; destination block 0.45c beyond the head, '
                        'aligned outward (left arm: right-aligned, right arm: left-aligned, straight: centred); destinations reached '
                        'via another road class sit in a field of that colour (green / blue / white) padded 0.30c'},
    # street-name plates (municipal, not SSV): measured on Alain's photos 36 / 37 and street views
    'streetname': {'cap': 0.085, 'H': 0.20, 'border': 0.007, 'inset': 0.002, 'margin': 0.40, 'sx': 0.95, 'corner': 0.012, 'classes': [0.6, 0.9, 1.2],
                   'sxMin': 0.80, 'H2': 0.32, 'schemes': {'blue': ('blue', 'white', 'white'), 'brown': ('brown', 'white', 'white'),
                                                          'white': ('white', 'black', 'black')},
                   'note': 'scheme = (field, text, border line); border line 7 mm (3.5 % H, measured on photo 37), 2 mm in from the plate edge; text centred, cap 0.085 m (0.425 H), '
                           'margin 0.40c each side; pick the shortest class that fits at sx 0.95, else condense to >= 0.80, '
                           'else two lines on a 0.32 m plate (split at a space, else before -strasse/-weg/-gasse/-platz)'},
    # business / destination arrows (SSV 4.49 Betriebswegweiser style, photo 36)
    'business': {'cap': 0.100, 'H': 0.22, 'border': 0.010, 'inset': 0.004, 'tip': 0.88, 'tipUse': 0.30, 'margin': 0.45, 'gapTip': 0.5, 'sx': 0.80,
                 'dot': 0.33, 'classes': [0.8, 1.1, 1.4], 'sxMin': 0.82,
                 'schemes': {'white': ('white', 'navy', 'navy'), 'brown': ('brown', 'white', 'white')},
                 'note': 'white plate, dark border line 10 mm (4 mm in from the edge), tip length 0.88 H (measured on photo 36: tip angle ~59 deg, '
                         'same tip as the SSV Wegweiser), black DIN-like condensed text (sx 0.80, cap 0.45 H), optional coloured dot (diameter 0.33 H) '
                         '0.4c after the text; the dot (+ gap) may reach 0.30 x tip length into the tip; brown = tourist/hotel variant with white text'},
    'ortstafel': {'H': 0.60, 'cap1': 0.377, 'capMain': 0.30, 'capCanton': 0.15, 'yName': 0.56, 'yCanton': 0.10, 'margin': 0.40,
                  'rimMain': 0.010, 'rimMinor': 0.012, 'quant': 0.05, 'Lmin': 0.60, 'sx': 0.95, 'sxMin': 0.80,
                  'note': 'measured on the TCS booklet diagrams (4.29 "Maur", 4.27 "Biel/Bienne BE"): the plate is made to measure, '
                          'L = name width + 2 x 0.40 c + 2 x rim, rounded up to 0.05 m (min 0.60): the name nearly fills the plate. '
                          'Minor roads (4.29, black on white, black rim line): one line, cap 0.377 H, vertically centred. Main roads '
                          '(4.27, white on blue, white rim): name cap 0.30 H centred at 0.56 H, canton abbreviation cap 0.15 H with '
                          'its baseline at 0.10 H (omit -> name as on minor roads). Names wider than 3.0 m condense to sx 0.80, '
                          'then split onto two lines (cap 0.22 H, baselines 0.66 / 0.36 H with canton, 0.58 / 0.20 without; bilingual a/b names always 2 lines, as Biel / Bienne)'},
    'busstop': {'W': 0.64, 'H': 0.50, 'bands': (0.16, 0.16, 0.18), 'nameCap': 0.0375, 'nameTop': 0.16, 'smallCap': 0.024,
                'opCap': 0.032, 'margin': 0.030, 'rule': 0.005,
                'note': 'measured on photo 15: header 0.32 H (operator text right, horn left), white name band 0.32 H with the name '
                        'TOP-aligned (cap top 0.16 band below the band top, cap 0.075 H), lower yellow 0.36 H: line number + '
                        'destination as plain black text centred in its upper half, a thin white rule, empty yellow below. '
                        'Yellow pa #f6bb00 (warmer than the letterbox yellow)'},
}


def wegweiser_size(n_lines, c=None):
    R = RULES['wegweiser']; c = c or R['cap']
    H = (R['H1'] + (n_lines - 1) * R['pitch']) * c
    return H


def arrow_outline(L, H, tip, right=True):
    """plate outline (centre origin): rectangle + tip of length `tip`; right = points to +x"""
    m = 1 if right else -1
    x0, x1 = -L / 2, L / 2
    pts = [(x0, -H / 2), (x1 - tip, -H / 2), (x1, 0.0), (x1 - tip, H / 2), (x0, H / 2)]
    return [(m * x, y) for x, y in pts] if right else [(m * x, y) for x, y in pts][::-1]


def _rect(x0, y0, x1, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def _rrect(x0, y0, x1, y1, r, n=5):
    if r <= 0:
        return _rect(x0, y0, x1, y1)
    pts = []
    for cx, cy, a0 in ((x1 - r, y0 + r, -90), (x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180)):
        for k in range(n + 1):
            a = math.radians(a0 + 90 * k / n); pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def _ring(outer, inner):
    return [outer, inner[::-1]]


class Face:
    def __init__(self, W, H):
        self.W, self.H, self.ops, self.meta = W, H, [], {}

    def fill(self, subpaths, col, rule='nonzero'):
        if getattr(self, '_content', False):
            return self.text_like(subpaths, col, rule)
        self.ops.append(('fill', [list(map(tuple, p)) for p in subpaths], COL[col] if isinstance(col, str) else col, rule))

    def text_like(self, subpaths, col, rule='nonzero'):
        op = ('fill', [list(map(tuple, p)) for p in subpaths], COL[col] if isinstance(col, str) else col, rule)
        self.ops.append(op); self.content_ops = getattr(self, 'content_ops', []) + [op]

    def text(self, font, s, x, y, cap, col, sx=1.0, align='l'):
        op = ('fill', [list(map(tuple, p)) for p in font.outline(s, x, y, cap, sx, align)], COL[col], 'nonzero')
        self.ops.append(op); self.content_ops = getattr(self, 'content_ops', []) + [op]

    def paint(self, rs):
        from signraster import srgb
        for _, sp, col, rule in self.ops:
            rs.fill(sp, srgb(col), rule)


# ------------------------------------------------------------------ pictograms used inside direction signs
def shield(face, font, kind, num, x, yc, h):
    """road-number shields: 'main' = white number on a blue rectangle with white rim (4.57), 'motorway' = white on red (4.58)"""
    face._content = True
    cap = 0.58 * h
    w = shield_width(font, num, h)
    bg = 'blue' if kind == 'main' else 'red'
    face.fill([_rrect(x, yc - h / 2, x + w, yc + h / 2, 0.08 * h)], 'white')
    b = 0.07 * h
    face.fill([_rrect(x + b, yc - h / 2 + b, x + w - b, yc + h / 2 - b, 0.05 * h)], bg)
    face._content = False
    face.text(font, num, x + w / 2, yc - cap / 2, cap, 'white', align='c')
    return w


def shield_width(font, num, h):
    return max(h * 1.1, font.advance(num, 0.58 * h) + 0.5 * h)


def train_picto(face, x, yc, h, col):
    """generic train front in a square (no operator mark): body, windscreen, two lamps, buffer line"""
    face._content = True
    u = h / 10.0; X = lambda a: x + a * u; Y = lambda b: yc - h / 2 + b * u
    face.fill([_rrect(X(1.6), Y(1.4), X(8.4), Y(9.0), 1.2 * u)], col)
    bg = 'white' if col != 'white' else 'blue'
    face.fill([_rrect(X(2.6), Y(5.4), X(7.4), Y(8.0), 0.5 * u)], bg)
    face.fill([[(X(2.8 + dx) + 0.7 * u * math.cos(k * math.pi / 8), Y(3.2) + 0.7 * u * math.sin(k * math.pi / 8)) for k in range(16)] for dx in (0.0, 4.4)], bg)
    face.fill([[(X(2.0), Y(0.2)), (X(3.4), Y(1.4)), (X(4.2), Y(1.4)), (X(2.8), Y(0.2))], [(X(8.0), Y(0.2)), (X(6.6), Y(1.4)), (X(5.8), Y(1.4)), (X(7.2), Y(0.2))]], col)
    face._content = False
    return h


def motorway_picto(face, x, yc, h, field='green'):
    """4.01 motorway symbol in a white square (as used inside 4.31 / 4.36)"""
    face._content = True
    face.fill([_rect(x, yc - h / 2, x + h, yc + h / 2)], 'white')
    u = h / 10.0; X = lambda a: x + a * u; Y = lambda b: yc - h / 2 + b * u
    face.fill([[(X(1.2), Y(0.8)), (X(3.9), Y(0.8)), (X(4.5), Y(5.6)), (X(3.9), Y(5.6))],
               [(X(8.8), Y(0.8)), (X(6.1), Y(0.8)), (X(5.5), Y(5.6)), (X(6.1), Y(5.6))],
               _rect(X(1.0), Y(5.9), X(9.0), Y(6.8)),
               [(X(4.2), Y(6.8)), (X(4.7), Y(6.8)), (X(4.85), Y(9.3)), (X(4.55), Y(9.3))],
               [(X(5.8), Y(6.8)), (X(5.3), Y(6.8)), (X(5.15), Y(9.3)), (X(5.45), Y(9.3))]], field)
    face._content = False
    return h


# ------------------------------------------------------------------ families
def wegweiser(font, scheme, lines, right=True, c=None, L=None, pictos=None):
    """4.31-4.34. lines: up to 3 destinations; pictos: list of ('main'|'motorway', '8') shields or 'motorway' (picto),
    placed after the first line. Returns a Face (W = plate length incl. tip)."""
    R = RULES['wegweiser']; c = c or R['cap']; fld, txt, bord, tipc = R['schemes'][scheme]
    lines = lines[:R['maxLines']] or ['']
    n = len(lines); H = wegweiser_size(n, c); b = R['border'] * c
    sx = RULES['font']['sxDirection']
    tw = max(font.advance(s, c, sx) for s in lines)
    pw = 0.0
    for p in pictos or []:
        pw += (c * 1.3 if p in ('motorway', 'train') else shield_width(font, p[1], 1.25 * c)) + 0.4 * c
    hi = H / 2 - b                                   # inner half height = inner tip length (90 deg)
    tipO = R['tipOuter'] * H
    need = b + R['margin'] * c + tw + pw + R['gapTip'] * c + hi + (tipO - hi - b)
    Lp = L or math.ceil(need / R['quant'] - 1e-6) * R['quant']
    F = Face(Lp, H)
    m = 1 if right else -1
    out = arrow_outline(Lp, H, tipO, right)
    F.fill([out], bord)
    # inner field: arrow with 90 deg tip ending b + (tipO - hi - b)... at x_tip_in
    x_tip_in = Lp / 2 - (tipO - hi - b) - b * 1.0
    x_tail_in = -Lp / 2 + b
    inner = [(x_tail_in, -hi), (x_tip_in - hi, -hi), (x_tip_in, 0.0), (x_tip_in - hi, hi), (x_tail_in, hi)]
    F.fill([[(m * x, y) for x, y in inner]], fld)
    if tipc != bord:
        F.fill([[(m * x, y) for x, y in [(x_tip_in, 0.0), (Lp / 2 - tipO, -H / 2), (Lp / 2, 0.0), (Lp / 2 - tipO, H / 2)]]], tipc)
    # text block: aligned to the tail side (left aligned on a right arrow, right aligned on a left arrow)
    base = -H / 2 + R['base1'] * c + (n - 1) * R['pitch'] * c
    x_tail_txt = x_tail_in + R['margin'] * c
    for i, s in enumerate(lines):
        yb = base - i * R['pitch'] * c
        F.text(font, s, m * x_tail_txt, yb, c, txt, sx, 'l' if right else 'r')
    # pictograms after the first line (toward the tip)
    w0 = font.advance(lines[0], c, sx) + 0.4 * c
    px = x_tail_txt + w0
    for p in pictos or []:
        yc = base + 0.5 * c
        if p == 'motorway':
            w = 1.3 * c; motorway_picto(F, m * px if right else -(px + w), yc, w, 'green')
        elif p == 'train':
            w = 1.3 * c; train_picto(F, m * px if right else -(px + w), yc, w, txt)
        else:
            w = shield_width(font, p[1], 1.25 * c)
            shield(F, font, p[0], p[1], m * px if right else -(px + w), yc, 1.25 * c)
        px += w + 0.4 * c
    x0 = m * x_tail_txt
    F.meta = {'family': 'wegweiser', 'scheme': scheme, 'dir': 'R' if right else 'L', 'lines': lines, 'L': Lp, 'H': H,
              'tip': tipO, 'textRect': [round(x0, 4), round(-H / 2 + b, 4), round(x_tip_in - hi, 4), round(H / 2 - b, 4)]}
    return F


def fit_text(font, s, cap, width, sx0=1.0, sx_min=0.8):
    w = font.advance(s, cap, sx0)
    if w <= width:
        return sx0, w
    sx = sx0 * width / w
    return (sx, width) if sx >= sx_min else (None, w)


def split_name(s):
    if ' ' in s.strip():
        i = s.rfind(' ', 0, len(s) // 2 + 4)
        i = i if i > 0 else s.find(' ')
        return [s[:i], s[i + 1:]]
    low = s.lower()
    for suf in ('strasse', 'weg', 'gasse', 'platz', 'rain', 'matte', 'acker'):
        k = low.rfind(suf)
        if k > 2:
            return [s[:k] + '-', s[k:]]
    return [s[:len(s) // 2] + '-', s[len(s) // 2:]]


def streetname(font, scheme, name, L=None):
    R = RULES['streetname']; c = R['cap']; fld, txt, line = R['schemes'][scheme]
    lines = [name]; H = R['H']; s0 = R['sx']; sx = s0
    if L is None:
        for Lc in R['classes']:
            if font.advance(name, c, s0) + 2 * R['margin'] * c + 2 * R['inset'] <= Lc:
                L = Lc; break
    if L is None:
        L = R['classes'][-1]
        sx, _ = fit_text(font, name, c, L - 2 * R['margin'] * c - 2 * R['inset'], s0, R['sxMin'])
        if sx is None:
            lines = split_name(name); H = R['H2']
            sx = min(s0, min(fit_text(font, s, c, L - 2 * R['margin'] * c, s0, 0.5)[0] or 0.5 for s in lines))
    else:
        sx = fit_text(font, name, c, L - 2 * R['margin'] * c - 2 * R['inset'], s0, 0.5)[0] or 0.5
    F = Face(L, H)
    F.fill([_rrect(-L / 2, -H / 2, L / 2, H / 2, R['corner'])], fld)
    o = R['inset']; w = R['border']
    F.fill(_ring(_rrect(-L / 2 + o, -H / 2 + o, L / 2 - o, H / 2 - o, max(0.0, R['corner'] - o)),
                 _rrect(-L / 2 + o + w, -H / 2 + o + w, L / 2 - o - w, H / 2 - o - w, max(0.0, R['corner'] - o - w))), line)
    pitch = 1.45 * c
    y0 = -c / 2 + (len(lines) - 1) * pitch / 2
    for i, s in enumerate(lines):
        F.text(font, s, 0.0, y0 - i * pitch, c, txt, sx, 'c')
    F.meta = {'family': 'streetname', 'scheme': scheme, 'L': L, 'H': H, 'sx': round(sx, 3), 'lines': lines}
    return F


def business(font, scheme, text, right=True, dot=None, L=None):
    R = RULES['business']; c = R['cap']; H = R['H']; fld, txt, line = R['schemes'][scheme]
    tip = R['tip'] * H; d = R['dot'] * H if dot else 0.0
    dz = d + 0.4 * c if dot else 0.0
    avail = lambda Lc: Lc - tip - 2 * R['margin'] * c - dz + min(dz, R['tipUse'] * tip) - R['inset']
    s0 = R['sx']
    if L is None:
        for Lc in R['classes']:
            if font.advance(text, c, s0) <= avail(Lc):
                L = Lc; break
    if L is None:
        L = R['classes'][-1]
    sx = fit_text(font, text, c, avail(L), s0, 0.5)[0] or 0.5
    F = Face(L, H); m = 1 if right else -1
    out = arrow_outline(L, H, tip, right)
    F.fill([out], fld)
    o, w = R['inset'], R['border']
    beta = math.atan2(H / 2, tip)   # slant of the tip edges against the long edges
    def inner(off):
        cx = L / 2 - tip - off * math.tan(beta / 2)
        pts = [(-L / 2 + off, -H / 2 + off), (cx, -H / 2 + off), (L / 2 - off / math.sin(beta), 0.0),
               (cx, H / 2 - off), (-L / 2 + off, H / 2 - off)]
        return [(m * x, y) for x, y in pts] if right else [(m * x, y) for x, y in pts][::-1]
    F.fill(_ring(inner(o), inner(o + w))[:1] + [inner(o + w)[::-1]], line)
    x_text = -L / 2 + R['inset'] + R['margin'] * c
    if right:
        F.text(font, text, x_text, -c / 2, c, txt, sx, 'l')
        if dot:
            dx = x_text + font.advance(text, c, sx) + 0.4 * c + d / 2
            _disc(F, dx, 0.0, d / 2, dot)
    else:
        xr = L / 2 - R['inset'] - R['margin'] * c
        F.text(font, text, xr, -c / 2, c, txt, sx, 'r')
        if dot:
            _disc(F, xr - font.advance(text, c, sx) - 0.4 * c - d / 2, 0.0, d / 2, dot)
    F.meta = {'family': 'business', 'scheme': scheme, 'dir': 'R' if right else 'L', 'L': L, 'H': H, 'sx': round(sx, 3)}
    return F


def _disc(F, cx, cy, r, col, n=40):
    F.fill([[(cx + r * math.cos(2 * math.pi * k / n), cy + r * math.sin(2 * math.pi * k / n)) for k in range(n)]], col)


def advance_sign(font, scheme, arms, c=None):
    """4.36 / 4.37. arms: [{'angle': deg (0 = ahead, -90 = left, 90 = right, snapped to 45), 'lines': [...],
    'field': None | 'green' | 'blue' | 'white', 'shield': None | ('main', '8')}]"""
    R = RULES['advance']; c = c or R['cap']; sx = RULES['font']['sxDirection']
    fld = 'blue' if scheme == 'blue' else 'white'; txt = 'white' if scheme == 'blue' else 'black'
    stem = R['stem'] * c; hw, hl = R['head'][0] * c, R['head'][1] * c
    # diagram in a unit frame: node at (0, 0), stem from (0, -D) ; arm length A
    D, A = 2.6 * c, 2.2 * c
    blocks = []
    for a in arms:
        ang = round(a['angle'] / 45.0) * 45.0; t = math.radians(ang)
        ex, ey = A * math.sin(t), A * math.cos(t)
        nlines = len(a['lines']); bh = c + (nlines - 1) * R['pitch'] * c
        bw = max(font.advance(s, c, sx) for s in a['lines']) + (font.advance(a['shield'][1], c * 0.72) + 0.9 * c if a.get('shield') else 0)
        g = R['textGap'] * c + hl
        if abs(ang) < 1:
            bx0, by0 = -bw / 2, ey + g
        elif ang < 0:
            bx0, by0 = ex - g - bw, ey - bh / 2
        else:
            bx0, by0 = ex + g, ey - bh / 2
        blocks.append((a, ang, ex, ey, bx0, by0, bw, bh))
    xs = [0] + [b[2] for b in blocks] + [b[4] for b in blocks] + [b[4] + b[6] for b in blocks]
    ys = [-D] + [b[3] for b in blocks] + [b[5] for b in blocks] + [b[5] + b[7] for b in blocks]
    pad = R['margin'] * c + R['border'] * c
    x0, x1, y0, y1 = min(xs) - pad, max(xs) + pad, min(ys) - pad * 0.6, max(ys) + pad
    W, H = x1 - x0, y1 - y0; cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    F = Face(W, H)
    P = lambda x, y: (x - cx, y - cy)
    F.fill([_rrect(-W / 2, -H / 2, W / 2, H / 2, R['corner'] * c)], 'white' if scheme == 'blue' else 'black')
    b = R['border'] * c
    F.fill([_rrect(-W / 2 + b, -H / 2 + b, W / 2 - b, H / 2 - b, max(0.0, R['corner'] * c - b))], fld)
    F.fill([[P(-stem / 2, y0 + b), P(stem / 2, y0 + b), P(stem / 2, 0), P(-stem / 2, 0)]], txt)
    F.fill([[P(x, y) for x, y in [(stem / 2 * math.cos(k * math.pi / 8), stem / 2 * math.sin(k * math.pi / 8)) for k in range(16)]]], txt)
    for a, ang, ex, ey, bx0, by0, bw, bh in blocks:
        t = math.radians(ang); ux, uy = math.sin(t), math.cos(t); nx, ny = -uy, ux
        sx_, sy_ = ex - ux * hl * 0.2, ey - uy * hl * 0.2
        F.fill([[P(nx * stem / 2, ny * stem / 2), P(sx_ + nx * stem / 2, sy_ + ny * stem / 2), P(sx_ - nx * stem / 2, sy_ - ny * stem / 2), P(-nx * stem / 2, -ny * stem / 2)]], txt)
        F.fill([[P(ex + nx * hw / 2, ey + ny * hw / 2), P(ex + ux * hl, ey + uy * hl), P(ex - nx * hw / 2, ey - ny * hw / 2)]], txt)
        tc = txt
        if a.get('field') and a['field'] != fld:
            fp = R['fieldPad'] * c
            F.fill([_rrect(*P(bx0 - fp, by0 - fp), *P(bx0 + bw + fp, by0 + bh + fp), 0.15 * c)], a['field'])
            tc = 'black' if a['field'] == 'white' else 'white'
        for i, s in enumerate(a['lines']):
            yb = by0 + bh - c - i * R['pitch'] * c
            F.text(font, s, *P(bx0, yb), c, tc, sx, 'l')
        if a.get('shield'):
            shield(F, font, a['shield'][0], a['shield'][1], P(bx0 + font.advance(a['lines'][0], c, sx) + 0.3 * c, 0)[0], P(0, by0 + bh - c / 2)[1], 1.25 * c)
    F.meta = {'family': 'advance', 'scheme': scheme, 'W': W, 'H': H}
    return F


def ortstafel(font, kind, name, canton=None):
    """4.27 (kind 'main': white on blue) / 4.29 ('minor': black on white); plate width made to measure"""
    R = RULES['ortstafel']; H = R['H']; main = kind == 'main'
    fld, txt = ('blue', 'white') if main else ('white', 'black')
    rim = R['rimMain'] if main else R['rimMinor']
    lines = [name]
    c = (R['capMain'] if (main and canton) else R['cap1']) * H
    sx = R['sx']; w = font.advance(name, c, sx)
    Lmax = 3.0
    if w + 2 * R['margin'] * c + 2 * rim > Lmax:
        sx = max(R['sxMin'], sx * (Lmax - 2 * R['margin'] * c - 2 * rim) / w); w = font.advance(name, c, sx)
        if w + 2 * R['margin'] * c + 2 * rim > Lmax and (' ' in name.strip() or '/' in name):
            lines = [x.strip() for x in name.split('/', 1)] if '/' in name else split_name(name)
            c = 0.22 * H; sx = R['sx']; w = max(font.advance(l, c, sx) for l in lines)
    elif '/' in name:   # bilingual names (Biel/Bienne) always on two lines
        lines = [x.strip() for x in name.split('/', 1)]; c = 0.22 * H; w = max(font.advance(l, c, sx) for l in lines)
    L = max(R['Lmin'], math.ceil((w + 2 * R['margin'] * c + 2 * rim) / R['quant'] - 1e-6) * R['quant'])
    F = Face(L, H)
    F.fill([_rect(-L / 2, -H / 2, L / 2, H / 2)], txt if not main else 'white')     # rim colour
    F.fill([_rect(-L / 2 + rim, -H / 2 + rim, L / 2 - rim, H / 2 - rim)], fld)
    if len(lines) == 1:
        yc = (R['yName'] if (main and canton) else 0.5) * H - H / 2
        F.text(font, name, 0.0, yc - c / 2, c, txt, sx, 'c')
    else:
        y1, y2 = (0.66, 0.36) if (main and canton) else (0.58, 0.20)    # baselines (TCS 4.27 Biel / Bienne)
        F.text(font, lines[0], 0.0, y1 * H - H / 2, c, txt, sx, 'c'); F.text(font, lines[1], 0.0, y2 * H - H / 2, c, txt, sx, 'c')
    if main and canton:
        cc = R['capCanton'] * H
        F.text(font, canton, 0.0, R['yCanton'] * H - H / 2, cc, txt, R['sx'], 'c')
    F.meta = {'family': 'ortstafel', 'kind': kind, 'L': round(L, 3), 'H': H, 'sx': round(sx, 3), 'lines': lines}
    return F


def busstop_plate(font, variant, name, line='', dest='', operator='PostAuto'):
    """three bands (photos 15 / 16): header (PostAuto yellow with the operator right-aligned, or a blue operator strip),
    white stop-name band (name top-aligned), yellow line / destination band. Plain text only: no logo."""
    R = RULES['busstop']; W, H = R['W'], R['H']; hb, nb, lb = R['bands']; m = R['margin']
    F = Face(W, H)
    F.fill([_rect(-W / 2, -H / 2, W / 2, H / 2)], 'pa')
    y_nb0 = H / 2 - hb - nb; y_nb1 = H / 2 - hb
    if variant == 'blue':
        F.fill([_rect(-W / 2, y_nb1, W / 2, H / 2)], 'white')
        F.fill([_rect(-W / 2, H / 2 - 0.06, W / 2, H / 2)], 'busblue')
        F.text(font, operator if operator != 'PostAuto' else 'Bus', -W / 2 + m, y_nb1 + 0.03, R['opCap'], 'black', 1.0, 'l')
    else:
        F.text(font, operator, W / 2 - m, H / 2 - hb / 2 - R['opCap'] / 2, R['opCap'], 'black', 1.0, 'r')
        # generic horn: a plain ring (not the trademark)
        _disc(F, -W / 2 + m + 0.03, H / 2 - hb / 2, 0.026, 'black'); _disc(F, -W / 2 + m + 0.03, H / 2 - hb / 2, 0.018, 'pa')
    F.fill([_rect(-W / 2, y_nb0, W / 2, y_nb1)], 'white')
    c = R['nameCap']
    sx = fit_text(font, name, c, W - 2 * m, 1.0, 0.6)[0] or 0.6
    F.text(font, name, -W / 2 + m, y_nb1 - R['nameTop'] * nb - c, c, 'black', sx, 'l')
    # lower band: upper half carries line + destination, then a thin white rule
    y_mid = y_nb0 - lb / 2
    F.fill([_rect(-W / 2, y_mid - R['rule'] / 2, W / 2, y_mid + R['rule'] / 2)], 'white')
    sc = R['smallCap']; yb = (y_nb0 + y_mid) / 2 - sc / 2; x = -W / 2 + m
    if line:
        F.text(font, line, x, yb, sc, 'black', 1.0, 'l'); x += font.advance(line, sc) + 0.8 * sc
    if dest:
        F.text(font, dest, x, yb, sc, 'black', 1.0, 'l')
    F.meta = {'family': 'busstop', 'variant': variant, 'nameBand': [-W / 2 + m, y_nb0, W / 2 - m, y_nb1]}
    return F


def speed_digits(font, v, cap, sx=0.86):
    """2.30 / zone numbers: digits from the sign font, condensed to the SSV digit width"""
    return (v, cap, sx)
