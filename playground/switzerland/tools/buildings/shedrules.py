"""Validation of small-structure detections (sheds, huts, garages not in swissBUILDINGS3D), shared by analyse.py and
refilter_sheds.py. Playtest 2026-12-17: the nDSM detector put dozens of boxes on the forested, rocky base of the
Mettenberg (shaded spruce crowns and boulders pass the height / compactness tests).

A detection is kept when
  cadastre-confirmed (centre inside an AV building polygon): terrain slope <= 35 deg;
  otherwise (nDSM only), all of:
    - AV land cover at the centre is not forest / wooded / rock / scree / glacier / water;
    - median terrain slope over the footprint <= 30 deg;
    - tall canopy (nDSM > 6 m) covers < 30 % of a 10 m ring around it;
    - its median photo colour is not dark (luma >= 60) and not green;
    - access: within 80 m of a building (LOD2 / record centroid or AV building) or 40 m of an AV road / path,
      or a GWR building point within 6 m.
Inputs are LV95; det = dict(E, N, l, w, col, av) (av = True when the detector took it from the AV cadastre)."""
import math
import numpy as np
from collections import Counter
from shapely.geometry import Point
from shapely.strtree import STRtree

NO_LAND = {'geschlossener_Wald', 'uebrige_bestockte', 'Wytweide_dicht', 'Fels', 'Geroell_Sand', 'Gletscher_Firn',
           'Gewaesser_stehendes', 'Gewaesser_fliessendes', 'Schilfguertel'}
ROAD = {'Strasse_Weg', 'Trottoir', 'uebrige_befestigte', 'Bahn', 'Verkehrsinsel'}

class Context:
    """DSM / DTM 0.5 m grids (north-up, top-left x0, y0), AV land cover, building points, GWR points."""
    def __init__(self, DSM, DTM, gt, AVALL, bldg_pts, gwr_pts=()):
        self.DSM, self.DTM, self.x0, self.y0 = DSM, DTM, gt[0], gt[1]
        self.nd = DSM - DTM
        gy, gx = np.gradient(DTM, 0.5)
        self.slope = np.degrees(np.arctan(np.hypot(gx, gy)))
        polys = [a for a in AVALL if a['poly'] is not None and not a['poly'].is_empty]
        self.av = polys; self.avtree = STRtree([a['poly'] for a in polys])
        self.roads = [a['poly'] for a in polys if a['art'] in ROAD]; self.roadtree = STRtree(self.roads) if self.roads else None
        avb = [a['poly'].centroid for a in polys if a['art'] == 'Gebaeude']
        self.bpts = np.array([(p.x, p.y) for p in avb] + list(bldg_pts), float).reshape(-1, 2)
        self.gpts = np.array(list(gwr_pts), float).reshape(-1, 2)

    def win(self, E, N, r):
        H, W = self.DTM.shape
        i0, i1 = int((E - r - self.x0) / 0.5), int((E + r - self.x0) / 0.5) + 1
        j0, j1 = int((self.y0 - N - r) / 0.5), int((self.y0 - N + r) / 0.5) + 1
        i0, j0 = max(i0, 0), max(j0, 0); i1, j1 = min(i1, W), min(j1, H)
        if i1 <= i0 or j1 <= j0: return None
        xs = self.x0 + (np.arange(i0, i1) + 0.5) * 0.5; ys = self.y0 - (np.arange(j0, j1) + 0.5) * 0.5
        d = np.hypot(xs[None, :] - E, ys[:, None] - N)
        return (slice(j0, j1), slice(i0, i1)), d

    def land(self, p):
        for k in self.avtree.query(p):
            a = self.av[int(k)]
            if a['poly'].contains(p): return a['art']
        return None

    def check(self, det):
        E, N = det['E'], det['N']; p = Point(E, N); R = max(det['l'], det['w']) / 2
        w = self.win(E, N, R + 10)
        if w is None: return 'outside'
        sl, d = w
        foot = d <= R + 1
        slope = float(np.nanmedian(self.slope[sl][foot])) if foot.any() else 0.0
        art = self.land(p)
        if det.get('av') or art == 'Gebaeude':
            return 'ok' if slope <= 35 else 'slope>35'
        if art in NO_LAND: return 'landcover:' + art
        if slope > 30: return 'slope>30'
        ring = (d > R + 1) & (d <= R + 10)
        nd = self.nd[sl][ring]; nd = nd[np.isfinite(nd)]
        if nd.size and (nd > 6).mean() >= 0.3: return 'canopy'
        r, g, b = det['col']
        if 0.299 * r + 0.587 * g + 0.114 * b < 60: return 'dark'
        if g - (r + b) / 2 > 6: return 'green'
        near = False
        if len(self.bpts) and (np.hypot(self.bpts[:, 0] - E, self.bpts[:, 1] - N) < 80).any(): near = True
        if not near and self.roadtree is not None:
            for k in self.roadtree.query(p.buffer(40)):
                if self.roads[int(k)].distance(p) < 40: near = True; break
        if not near and len(self.gpts) and (np.hypot(self.gpts[:, 0] - E, self.gpts[:, 1] - N) < 6).any(): near = True
        return 'ok' if near else 'no access'

def validate(dets, ctx):
    keep, why = [], Counter()
    for det in dets:
        r = ctx.check(det); why[r] += 1
        if r == 'ok': keep.append(det)
    return keep, why

def parse_av_file(path):
    """AV land-cover surfaces (geodienste.ch WFS LCSF) -> [{poly, art, egid}] (same as analyse.parse_av)."""
    import xml.etree.ElementTree as ET
    from shapely.geometry import Polygon
    g32 = 'http://www.opengis.net/gml/3.2'; ms = 'http://mapserver.gis.umn.edu/mapserver'; out = []
    for f in ET.parse(path).getroot().iter('{%s}LCSF' % ms):
        art = f.findtext('{%s}Art' % ms) or ''
        pl = f.find('.//{%s}exterior//{%s}posList' % (g32, g32))
        if pl is None: continue
        c = np.array(pl.text.split(), float).reshape(-1, 2)
        eg = f.findtext('{%s}GWR_EGID' % ms)
        try: poly = Polygon(c).buffer(0)
        except Exception: continue
        out.append({'poly': poly, 'art': art, 'egid': int(eg) if eg and eg.strip().isdigit() else None})
    return out
