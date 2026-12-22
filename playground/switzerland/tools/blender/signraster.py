"""Vector raster core for the Swiss sign faces (system Python: numpy + fontTools; no Blender, no PIL needed).

Everything is a filled path in metres (x right, y up, origin = face centre), rasterised by scanline winding count with
4x4 supersampling. The same three primitives are all a JS port needs (Canvas2D fill(path, 'nonzero'|'evenodd')):
  fill(subpaths, colour, rule)      polygons (curves already flattened)
  Font.outline(text, x, y, cap, sx) glyph outlines from the TTF (no kerning: JS must set ctx.fontKerning = 'none')
  load_svg(path)                    official SSV diagrams (Wikimedia Commons, public domain) as filled paths
"""
import math
import re
import xml.etree.ElementTree as ET

import numpy as np


# ------------------------------------------------------------------ colour helpers
def srgb(h):
    if isinstance(h, str):
        h = int(h.lstrip('#'), 16)
    return np.array([(h >> 16 & 255) / 255.0, (h >> 8 & 255) / 255.0, (h & 255) / 255.0])


# ------------------------------------------------------------------ raster
class Raster:
    """face of W x H metres at ppm px/m; row index grows with y (row 0 = bottom, v up)"""
    def __init__(self, W, H, ppm, bg, ss=4):
        self.W, self.H, self.ppm, self.ss = W, H, ppm, ss
        self.wpx, self.hpx = max(4, int(round(W * ppm))), max(4, int(round(H * ppm)))
        self.nx, self.ny = self.wpx * ss, self.hpx * ss
        self.xs = (np.arange(self.nx) + 0.5) / self.nx * W - W / 2
        self.ys = (np.arange(self.ny) + 0.5) / self.ny * H - H / 2
        self.img = np.ones((self.ny, self.nx, 3)) * np.asarray(bg, float)
        self.cov = np.zeros((self.ny, self.nx), bool)      # painted by a fill (not by the background): the sign shape

    def fill(self, subpaths, col, rule='nonzero'):
        segs = []
        for p in subpaths:
            p = np.asarray(p, float)
            if len(p) < 3:
                continue
            q = np.roll(p, -1, axis=0)
            segs.append(np.concatenate([p, q], 1))
        if not segs:
            return
        E = np.concatenate(segs, 0)                                   # x0 y0 x1 y1
        E = E[E[:, 1] != E[:, 3]]
        if not len(E):
            return
        ymin, ymax = min(E[:, 1].min(), E[:, 3].min()), max(E[:, 1].max(), E[:, 3].max())
        xmin = min(E[:, 0].min(), E[:, 2].min())
        j0 = max(0, int(np.searchsorted(self.ys, ymin))); j1 = min(self.ny, int(np.searchsorted(self.ys, ymax)) + 1)
        i0 = max(0, int(np.searchsorted(self.xs, xmin)) - 1)
        if j1 <= j0:
            return
        Y = self.ys[j0:j1][:, None]
        x0, y0, x1, y1 = (E[:, k][None, :] for k in range(4))
        up = y1 > y0
        lo = np.where(up, y0, y1); hi = np.where(up, y1, y0)
        hit = (Y >= lo) & (Y < hi)
        r, e = np.nonzero(hit)
        if not len(r):
            return
        yy = self.ys[j0 + r]
        xi = E[e, 0] + (yy - E[e, 1]) * (E[e, 2] - E[e, 0]) / (E[e, 3] - E[e, 1])
        d = np.where(E[e, 3] > E[e, 1], 1, -1)
        xw = self.xs[i0:]
        col_ix = np.searchsorted(xw, xi)
        delta = np.zeros((j1 - j0, len(xw) + 1), np.int32)
        np.add.at(delta, (r, col_ix), d)
        w = np.cumsum(delta, axis=1)[:, :len(xw)]
        m = (w != 0) if rule == 'nonzero' else (w % 2 == 1)
        sub = self.img[j0:j1, i0:]
        sub[m] = np.asarray(col, float)
        self.cov[j0:j1, i0:][m] = True

    # convenience shapes (all as paths)
    def poly(self, pts, col, rule='evenodd'):
        self.fill([pts], col, rule)

    def disc(self, cx, cy, r, col, r_in=None, n=None):
        n = n or max(24, int(r * self.ppm * 1.2))
        a = np.linspace(0, 2 * np.pi, n, endpoint=False)
        sp = [np.stack([cx + r * np.cos(a), cy + r * np.sin(a)], 1)]
        if r_in:
            sp.append(np.stack([cx + r_in * np.cos(a), cy + r_in * np.sin(a)], 1)[::-1])
        self.fill(sp, col, 'nonzero')

    def stroke(self, pts, w, col, closed=False, cap='round'):
        self.fill(stroke_paths(pts, w, closed, cap), col, 'nonzero')

    def text(self, font, s, x, y, cap, col, sx=1.0, align='l', rot=0.0, track=0.0):
        """baseline at y; x = left / centre / right of the ink advance box per align"""
        self.fill(font.outline(s, x, y, cap, sx, align, rot, track), col, 'nonzero')

    def done(self):
        ss = self.ss
        return self.img.reshape(self.hpx, ss, self.wpx, ss, 3).mean(axis=(1, 3))

    def alpha(self):
        """coverage of everything filled so far (the sign outline), 0..1 per output pixel"""
        ss = self.ss
        return self.cov.reshape(self.hpx, ss, self.wpx, ss).mean(axis=(1, 3))


def dilate_rgb(rgb, a, passes=6):
    """pixels with a < 0.5 take the mean colour of inside neighbours, ring by ring (no dark / bg fringes in bilinear
    filtering and mips when the alpha is ignored); still empty pixels get the mean colour of the shape"""
    rgb = rgb.copy(); inside = a >= 0.5
    if not inside.any():
        return rgb
    for _ in range(passes):
        acc = np.zeros_like(rgb); n = np.zeros(a.shape)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)):
            src = np.roll(np.roll(inside, dy, 0), dx, 1); col = np.roll(np.roll(rgb, dy, 0), dx, 1)
            acc += col * src[..., None]; n += src
        grow = (~inside) & (n > 0)
        rgb[grow] = acc[grow] / n[grow][:, None]; inside = inside | grow
    rgb[~inside] = rgb[a >= 0.5].mean(0)
    return rgb


def _ccw(p):
    p = np.asarray(p, float)
    a = np.sum(p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1])
    return p if a > 0 else p[::-1]


def stroke_paths(pts, w, closed=False, cap='round'):
    pts = [tuple(p) for p in pts]
    segs = list(zip(pts[:-1], pts[1:])) + ([(pts[-1], pts[0])] if closed else [])
    out = []; h = w / 2
    for (x0, y0), (x1, y1) in segs:
        dx, dy = x1 - x0, y1 - y0; L = math.hypot(dx, dy)
        if L < 1e-12:
            continue
        nx, ny = -dy / L * h, dx / L * h
        out.append(_ccw([(x0 + nx, y0 + ny), (x0 - nx, y0 - ny), (x1 - nx, y1 - ny), (x1 + nx, y1 + ny)]))
    joins = pts if (cap == 'round' or closed) else pts[1:-1]
    a = np.linspace(0, 2 * np.pi, 16, endpoint=False)
    for x, y in joins:
        out.append(np.stack([x + h * np.cos(a), y + h * np.sin(a)], 1))
    return out


# ------------------------------------------------------------------ font (TrueType outlines via fontTools)
class Font:
    def __init__(self, path):
        from fontTools.ttLib import TTFont
        self.f = TTFont(path)
        self.gs = self.f.getGlyphSet(); self.cmap = self.f.getBestCmap()
        self.upm = self.f['head'].unitsPerEm
        os2 = self.f['OS/2']
        self.cap_h = getattr(os2, 'sCapHeight', 0) or 0.7 * self.upm
        self.x_h = getattr(os2, 'sxHeight', 0) or 0.5 * self.upm
        self.hmtx = self.f['hmtx']; self._cache = {}
        self.path = path

    def glyph(self, ch):
        g = self.cmap.get(ord(ch))
        if g is None:
            g = self.cmap.get(ord('?'))
        return g

    def advance(self, s, cap, sx=1.0, track=0.0):
        """advance width in metres for cap height `cap` (track: extra space per gap, in cap units)"""
        k = cap / self.cap_h
        return sum(self.hmtx[self.glyph(c)][0] for c in s) * k * sx + track * cap * max(0, len(s) - 1)

    def _contours(self, gname):
        if gname in self._cache:
            return self._cache[gname]
        pen = _FlatPen(self.gs)
        self.gs[gname].draw(pen)
        pen._flush()
        self._cache[gname] = pen.contours
        return pen.contours

    def outline(self, s, x, y, cap, sx=1.0, align='l', rot=0.0, track=0.0):
        k = cap / self.cap_h; W = self.advance(s, cap, sx, track)
        ox = {'l': 0.0, 'c': -W / 2, 'r': -W}[align]
        c, sn = math.cos(rot), math.sin(rot)
        out = []; pen_x = 0.0
        for ch in s:
            g = self.glyph(ch)
            for cont in self._contours(g):
                P = np.asarray(cont, float)
                u = (pen_x + P[:, 0] * k * sx) + ox; v = P[:, 1] * k
                out.append(np.stack([x + u * c - v * sn, y + u * sn + v * c], 1))
            pen_x += self.hmtx[g][0] * k * sx + track * cap
        return out


try:
    from fontTools.pens.basePen import BasePen
except ImportError:   # pragma: no cover
    BasePen = object


class _FlatPen(BasePen):
    STEPS = 6

    def __init__(self, gs):
        super().__init__(gs); self.contours = []; self.cur = []

    def _flush(self):
        if len(self.cur) > 2:
            self.contours.append(self.cur)
        self.cur = []

    def _moveTo(self, p):
        self._flush(); self.cur = [p]

    def _lineTo(self, p):
        self.cur.append(p)

    def _curveToOne(self, p1, p2, p3):
        p0 = self.cur[-1]
        for i in range(1, self.STEPS + 1):
            t = i / self.STEPS; mt = 1 - t
            self.cur.append(tuple(mt ** 3 * a + 3 * mt * mt * t * b + 3 * mt * t * t * c + t ** 3 * d for a, b, c, d in zip(p0, p1, p2, p3)))

    def _qCurveToOne(self, p1, p2):
        p0 = self.cur[-1]
        for i in range(1, self.STEPS + 1):
            t = i / self.STEPS; mt = 1 - t
            self.cur.append(tuple(mt * mt * a + 2 * mt * t * b + t * t * c for a, b, c in zip(p0, p1, p2)))

    def _closePath(self):
        self._flush()

    def _endPath(self):
        self._flush()


# ------------------------------------------------------------------ SVG (subset: what the SSV diagrams on Commons use)
_NUM = re.compile(r'[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?')
_CMD = re.compile(r'([MmLlHhVvCcSsQqTtAaZz])([^MmLlHhVvCcSsQqTtAaZz]*)')


def _mat(t):
    M = np.eye(3)
    for name, args in re.findall(r'(\w+)\s*\(([^)]*)\)', t or ''):
        a = [float(v) for v in _NUM.findall(args)]
        if name == 'matrix':
            T = np.array([[a[0], a[2], a[4]], [a[1], a[3], a[5]], [0, 0, 1]])
        elif name == 'translate':
            T = np.array([[1, 0, a[0]], [0, 1, a[1] if len(a) > 1 else 0], [0, 0, 1]])
        elif name == 'scale':
            T = np.diag([a[0], a[1] if len(a) > 1 else a[0], 1.0])
        elif name == 'rotate':
            r = math.radians(a[0]); c, s = math.cos(r), math.sin(r)
            T = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
            if len(a) == 3:
                T = np.array([[1, 0, a[1]], [0, 1, a[2]], [0, 0, 1]]) @ T @ np.array([[1, 0, -a[1]], [0, 1, -a[2]], [0, 0, 1]])
        else:
            continue
        M = M @ T
    return M


def _arc(p0, rx, ry, phi, fa, fs, p1, n=16):
    (x1, y1), (x2, y2) = p0, p1
    if rx == 0 or ry == 0:
        return [p1]
    c, s = math.cos(math.radians(phi)), math.sin(math.radians(phi))
    dx, dy = (x1 - x2) / 2, (y1 - y2) / 2
    xp, yp = c * dx + s * dy, -s * dx + c * dy
    rx, ry = abs(rx), abs(ry)
    lam = xp * xp / (rx * rx) + yp * yp / (ry * ry)
    if lam > 1:
        rx *= math.sqrt(lam); ry *= math.sqrt(lam)
    num = rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp
    den = rx * rx * yp * yp + ry * ry * xp * xp
    co = math.sqrt(max(0, num / den)) * (-1 if fa == fs else 1)
    cxp, cyp = co * rx * yp / ry, -co * ry * xp / rx
    cx, cy = c * cxp - s * cyp + (x1 + x2) / 2, s * cxp + c * cyp + (y1 + y2) / 2
    ang = lambda ux, uy, vx, vy: math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)
    t1 = ang(1, 0, (xp - cxp) / rx, (yp - cyp) / ry)
    dt = ang((xp - cxp) / rx, (yp - cyp) / ry, (-xp - cxp) / rx, (-yp - cyp) / ry)
    if not fs and dt > 0:
        dt -= 2 * math.pi
    elif fs and dt < 0:
        dt += 2 * math.pi
    out = []
    for i in range(1, n + 1):
        t = t1 + dt * i / n
        out.append((cx + rx * math.cos(t) * c - ry * math.sin(t) * s, cy + rx * math.cos(t) * s + ry * math.sin(t) * c))
    return out


def parse_path(d, steps=8):
    subs = []; cur = []; x = y = 0.0; sx = sy = 0.0; last_c = None; last_q = None
    for cmd, args in _CMD.findall(d):
        a = [float(v) for v in _NUM.findall(args)]
        rel = cmd.islower(); C = cmd.upper()
        if C == 'Z':
            if cur:
                subs.append(cur)
            cur = []; x, y = sx, sy; last_c = last_q = None; continue
        size = {'M': 2, 'L': 2, 'H': 1, 'V': 1, 'C': 6, 'S': 4, 'Q': 4, 'T': 2, 'A': 7}[C]
        first = True
        for i in range(0, max(len(a), 0) - size + 1, size):
            v = a[i:i + size]
            if C == 'M':
                nx, ny = (x + v[0], y + v[1]) if rel else (v[0], v[1])
                if first:
                    if cur:
                        subs.append(cur)
                    cur = [(nx, ny)]; sx, sy = nx, ny
                else:
                    cur.append((nx, ny))
                x, y = nx, ny; last_c = last_q = None
            elif C == 'L':
                x, y = (x + v[0], y + v[1]) if rel else (v[0], v[1]); cur.append((x, y)); last_c = last_q = None
            elif C == 'H':
                x = x + v[0] if rel else v[0]; cur.append((x, y)); last_c = last_q = None
            elif C == 'V':
                y = y + v[0] if rel else v[0]; cur.append((x, y)); last_c = last_q = None
            elif C in 'CS':
                if C == 'C':
                    p1 = (x + v[0], y + v[1]) if rel else (v[0], v[1]); p2 = (x + v[2], y + v[3]) if rel else (v[2], v[3])
                    p3 = (x + v[4], y + v[5]) if rel else (v[4], v[5])
                else:
                    p1 = (2 * x - last_c[0], 2 * y - last_c[1]) if last_c else (x, y)
                    p2 = (x + v[0], y + v[1]) if rel else (v[0], v[1]); p3 = (x + v[2], y + v[3]) if rel else (v[2], v[3])
                p0 = (x, y)
                for k in range(1, steps + 1):
                    t = k / steps; mt = 1 - t
                    cur.append(tuple(mt ** 3 * q0 + 3 * mt * mt * t * q1 + 3 * mt * t * t * q2 + t ** 3 * q3 for q0, q1, q2, q3 in zip(p0, p1, p2, p3)))
                last_c = p2; last_q = None; x, y = p3
            elif C in 'QT':
                if C == 'Q':
                    p1 = (x + v[0], y + v[1]) if rel else (v[0], v[1]); p2 = (x + v[2], y + v[3]) if rel else (v[2], v[3])
                else:
                    p1 = (2 * x - last_q[0], 2 * y - last_q[1]) if last_q else (x, y); p2 = (x + v[0], y + v[1]) if rel else (v[0], v[1])
                p0 = (x, y)
                for k in range(1, steps + 1):
                    t = k / steps; mt = 1 - t
                    cur.append(tuple(mt * mt * q0 + 2 * mt * t * q1 + t * t * q2 for q0, q1, q2 in zip(p0, p1, p2)))
                last_q = p1; last_c = None; x, y = p2
            elif C == 'A':
                p1 = (x + v[5], y + v[6]) if rel else (v[5], v[6])
                cur += _arc((x, y), v[0], v[1], v[2], int(v[3]), int(v[4]), p1); x, y = p1; last_c = last_q = None
            first = False
            if C == 'M':
                C = 'L'   # implicit lineto after the first pair
    if cur:
        subs.append(cur)
    return subs


def _style(el, inh):
    st = dict(inh)
    for k in ('fill', 'stroke', 'stroke-width', 'fill-rule', 'opacity', 'fill-opacity', 'display', 'stroke-linejoin', 'stroke-linecap'):
        if el.get(k) is not None:
            st[k] = el.get(k)
    for kv in (el.get('style') or '').split(';'):
        if ':' in kv:
            k, v = kv.split(':', 1); st[k.strip()] = v.strip()
    return st


def _col(v):
    if not v or v == 'none':
        return None
    v = v.strip()
    if v.startswith('#'):
        h = v[1:]
        if len(h) == 3:
            h = ''.join(c * 2 for c in h)
        return srgb(int(h[:6], 16))
    m = re.match(r'rgb\(([^)]*)\)', v)
    if m:
        return np.array([float(t) / 255 for t in m.group(1).split(',')])
    named = {'white': 0xffffff, 'black': 0x000000, 'red': 0xff0000, 'blue': 0x0000ff, 'yellow': 0xffff00}
    return srgb(named[v]) if v in named else None


def load_svg(path):
    """-> (viewbox (x, y, w, h), [(subpaths in user units, y down), colour, rule, stroke_width or None]) in paint order"""
    raw = open(path, 'rb').read()
    if b'<!ENTITY' in raw or b'<!DOCTYPE' in raw.upper()[:2000] and b'ENTITY' in raw:
        raise ValueError('refusing SVG with entity declarations: ' + path)
    root = ET.fromstring(raw)
    ns = lambda t: t.split('}')[-1]
    vb = [float(v) for v in _NUM.findall(root.get('viewBox') or '')] or [0, 0, float(_NUM.findall(root.get('width'))[0]), float(_NUM.findall(root.get('height'))[0])]
    items = []; warn = set()

    def walk(el, M, inh):
        tag = ns(el.tag)
        if tag in ('metadata', 'defs', 'title', 'desc', 'clipPath', 'mask', 'style'):
            return
        st = _style(el, inh)
        if st.get('display') == 'none':
            return
        M = M @ _mat(el.get('transform'))
        subs = None
        if tag == 'path':
            subs = parse_path(el.get('d') or '')
        elif tag == 'rect':
            x, y = float(el.get('x', 0)), float(el.get('y', 0)); w, h = float(el.get('width')), float(el.get('height'))
            rx = float(el.get('rx') or el.get('ry') or 0)
            if rx > 0:
                subs = [_rrect(x, y, w, h, rx)]
            else:
                subs = [[(x, y), (x + w, y), (x + w, y + h), (x, y + h)]]
        elif tag in ('circle', 'ellipse'):
            cx, cy = float(el.get('cx', 0)), float(el.get('cy', 0))
            rx = float(el.get('r') or el.get('rx')); ry = float(el.get('r') or el.get('ry'))
            a = np.linspace(0, 2 * np.pi, 64, endpoint=False)
            subs = [list(zip(cx + rx * np.cos(a), cy + ry * np.sin(a)))]
        elif tag in ('polygon', 'polyline'):
            v = [float(t) for t in _NUM.findall(el.get('points') or '')]
            subs = [list(zip(v[0::2], v[1::2]))]
        elif tag == 'line':
            subs = [[(float(el.get('x1', 0)), float(el.get('y1', 0))), (float(el.get('x2', 0)), float(el.get('y2', 0)))]]
        elif tag in ('text', 'image', 'use'):
            warn.add(tag); return
        if subs is not None:
            tr = []
            for sp in subs:
                P = np.asarray(sp, float)
                if len(P):
                    Q = (M @ np.concatenate([P, np.ones((len(P), 1))], 1).T).T[:, :2]; tr.append(Q)
            if st.get('opacity', '1') not in ('0',) and st.get('fill-opacity', '1') not in ('0',):
                fc = _col(st.get('fill', '#000000'))
                if fc is not None and tag not in ('line', 'polyline'):
                    items.append((tr, fc, 'evenodd' if st.get('fill-rule') == 'evenodd' else 'nonzero', None))
            sc = _col(st.get('stroke'))
            if sc is not None:
                sw = float(_NUM.findall(st.get('stroke-width', '1'))[0]) * math.sqrt(abs(np.linalg.det(M[:2, :2])))
                items.append((tr, sc, 'nonzero', (sw, st.get('stroke-linecap', 'butt'), tag in ('path', 'rect', 'circle', 'ellipse', 'polygon'))))
        for ch in el:
            walk(ch, M, {k: v for k, v in st.items() if k not in ('display',)})
    walk(root, np.eye(3), {})
    return vb, items, warn


def _rrect(x, y, w, h, r, n=6):
    pts = []
    for cx, cy, a0 in ((x + w - r, y + r, -90), (x + w - r, y + h - r, 0), (x + r, y + h - r, 90), (x + r, y + r, 180)):
        for k in range(n + 1):
            a = math.radians(a0 + 90 * k / n); pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def draw_svg(rs, svg, box=None, closed_strokes=True, mirror=False):
    """paint an SVG into raster rs, fitting the viewBox onto box (x0, y0, x1, y1) metres (default: whole face)"""
    vb, items, _ = svg
    x0, y0, x1, y1 = box or (-rs.W / 2, -rs.H / 2, rs.W / 2, rs.H / 2)
    sxf, syf = (x1 - x0) / vb[2], (y1 - y0) / vb[3]
    def tf(P):
        u = (P[:, 0] - vb[0]) * sxf; v = (P[:, 1] - vb[1]) * syf
        X = x0 + u if not mirror else x1 - u
        return np.stack([X, y1 - v], 1)          # SVG y down -> face y up
    for subs, col, rule, stroke in items:
        T = [tf(P) for P in subs]
        if stroke is None:
            rs.fill(T, col, rule)
        else:
            sw = stroke[0] * (sxf + syf) / 2
            for P in T:
                rs.fill(stroke_paths(P, sw, closed=stroke[2] and len(P) > 2 and np.allclose(P[0], P[-1], atol=1e-6) or stroke[2],
                                     cap='round' if stroke[1] == 'round' else 'butt'), col, 'nonzero')


def svg_bbox(svg, pred=None):
    """bounding boxes per item in viewBox units (y down): [(colour hex, (xmin, ymin, xmax, ymax))]"""
    vb, items, _ = svg; out = []
    for subs, col, rule, stroke in items:
        if pred and not pred(col, stroke):
            continue
        P = np.concatenate(subs, 0)
        out.append(('#%02x%02x%02x' % tuple(int(round(c * 255)) for c in col), (P[:, 0].min(), P[:, 1].min(), P[:, 0].max(), P[:, 1].max())))
    return out
