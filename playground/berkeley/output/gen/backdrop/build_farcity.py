"""Adds the 'far' group to output/backdrop/city.bin/json: the East Bay flats beyond the 4.2 km edge of the 'blk' group, out to ~18 km.
Needs only the shipped files (terrain.bin for heights, far_nrm.webp blue = built-up density), not the raw DEM/NLCD downloads.
Blocks sit on a log-polar grid whose spacing grows with distance (and so do the boxes), so the count stays about 300 per ring
and each box covers about the same number of pixels on screen. Run from output/backdrop: python ../gen/backdrop/build_farcity.py"""
import numpy as np, json, PIL.Image as I
from scipy.interpolate import LinearNDInterpolator
rng = np.random.default_rng(11)
T = json.load(open('terrain.json')); tb = open('terrain.bin', 'rb').read()
nv = T['verts']; u = np.frombuffer(tb, np.uint16, nv*3).reshape(nv, 3).astype(np.float64)
P = np.stack([T['x0'] + u[:, 0]*T['unit'], T['z0'] + u[:, 2]*T['unit']], 1); Y = u[:, 1]*T['yscale'] + T['yoff']
H = LinearNDInterpolator(P, Y)
nrm = np.array(I.open('far_nrm.webp').convert('RGB')); N = nrm.shape[0]; S = 88000.0/N
def dens(x, z): return nrm[np.clip(((z+44000)/S).astype(int), 0, N-1), np.clip(((x+44000)/S).astype(int), 0, N-1), 2]/255.0
PAL = [(176,150,128),(196,186,170),(160,146,136),(142,124,110),(206,204,198),(184,168,148),(150,152,140)]
def pack(c): return float(int(c[0]) + 256*int(c[1]) + 65536*int(c[2]))
CX, CZ = 0.0, -150.0
R0, R1, STEP0, RREF = 3300.0, 18500.0, 78.0, 3600.0
g = STEP0/RREF
recs = []
r = R0
while r < R1:
    s = r/RREF
    n = int(2*np.pi*r/(STEP0*s)); a = (np.arange(n) + rng.uniform(-0.35, 0.35, n) + rng.random())*2*np.pi/n
    rr = r*(1 + rng.uniform(-0.35, 0.35, n)*g)
    x = CX + rr*np.cos(a); z = CZ + rr*np.sin(a)
    d = dens(x, z); h = H(x, z)
    # fade in over the 4.2 km edge of the near blocks (their thinning ends in a cut there)
    pin = np.clip((rr - 3300)/1300, 0, 1)**1.3*0.8 + 0.2*np.clip((rr - 4200)/800, 0, 1)
    ok = (d > 0.28) & np.isfinite(h) & (h > -48.5) & (x > -8000) & (rng.random(n) < pin)
    h2 = H(x + 40*s, z); h3 = H(x, z + 40*s)
    ok &= np.isfinite(h2) & np.isfinite(h3) & (np.hypot(h2 - h, h3 - h)/(40*s) < 0.22)
    for xi, zi, di, hi in zip(x[ok], z[ok], d[ok], h[ok]):
        w = (36 + 26*rng.random()*(0.6 + di))*s*0.95; l = (30 + 22*rng.random()*(0.6 + di))*s*0.95
        hh = (6 + 9*di + 6*rng.random())*(0.6 + 0.4*s)
        th = (-0.20 if rng.random() < 0.8 else 1.37) + rng.normal(0, 0.03)
        recs.append((xi, hi - 2.0*s, zi, th, w, hh + 2.0*s, l, pack(PAL[rng.integers(len(PAL))]), 0.2 + 0.8*rng.random()))
    r *= 1 + g
print('far blocks', len(recs))
M = json.load(open('city.json')); buf = bytearray(open('city.bin', 'rb').read())
if any(gr['name'] == 'far' for gr in M['groups']):
    M['groups'] = [gr for gr in M['groups'] if gr['name'] != 'far']; buf = buf[:max(gr['off'] + gr['count']*33 for gr in M['groups'])]
    buf += b'\0'*((4 - len(buf) % 4) % 4)
rr_ = np.array(recs, np.float32).reshape(-1, 9)
A = np.ascontiguousarray(rr_[:, [0, 1, 2, 3]]); B = np.ascontiguousarray(rr_[:, [4, 5, 6, 7]]); G = np.clip(rr_[:, 8]*255, 0, 255).astype(np.uint8)
off = len(buf); buf += A.tobytes() + B.tobytes() + G.tobytes(); buf += b'\0'*((4 - len(buf) % 4) % 4)
M['groups'].append(dict(name='far', count=len(rr_), off=off))
open('city.bin', 'wb').write(buf); json.dump(M, open('city.json', 'w')); print(M['groups'], len(buf)//1024, 'KB')
