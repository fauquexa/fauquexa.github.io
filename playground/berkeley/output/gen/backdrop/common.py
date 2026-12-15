import numpy as np
from scipy import ndimage as ndi
LAT0, LON0 = 37.87206, -122.25782
M_LAT = 110574.0; M_LON = 111320.0*np.cos(np.radians(LAT0))
R = 44000.0
def ll2xz(lat, lon): return (np.asarray(lon)-LON0)*M_LON, -(np.asarray(lat)-LAT0)*M_LAT
SEA = -50.0
_dem = None
def dem():
    global _dem
    if _dem is None: _dem = np.load('dem_full.npy')
    return _dem
def dem_at(x, z):
    d = dem(); H, W = d.shape
    col = (np.asarray(x)+R)/(2*R)*W - 0.5; row = (np.asarray(z)+R)/(2*R)*H - 0.5
    return ndi.map_coordinates(d, [row.ravel(), col.ravel()], order=1, mode='nearest').reshape(np.shape(x))
# existing terrain heights (y), 8 m grid
_E = None
def ex():
    global _E
    if _E is None:
        a = np.load('E.npy'); x0, z0, st = -950.0, -1120.0, 8.0
        valid = a > -900
        valid = ndi.binary_closing(valid, iterations=3)
        valid = ndi.binary_fill_holes(valid)
        # fill invalid-by-holes values from nearest valid raw
        raw = a > -900
        idx = ndi.distance_transform_edt(~raw, return_indices=True, return_distances=False)
        filled = a[idx[0], idx[1]]
        # pad
        P = 160
        pa = np.pad(filled, P, mode='edge'); pm = np.pad(valid, P, mode='constant', constant_values=False)
        PX0 = x0 - P*st; PZ0 = z0 - P*st
        # outside distance (m) and inside distance
        d_out, idx2 = ndi.distance_transform_edt(~pm, sampling=st, return_indices=True)
        d_in = ndi.distance_transform_edt(pm, sampling=st)
        _E = dict(h=pa, mask=pm, x0=PX0, z0=PZ0, st=st, d_out=d_out, d_in=d_in, idx=idx2)
    return _E
def _px(E, x, z):
    return (np.asarray(z)-E['z0'])/E['st'], (np.asarray(x)-E['x0'])/E['st']
def ex_h(x, z):
    E = ex(); r, c = _px(E, x, z)
    return ndi.map_coordinates(E['h'], [r.ravel(), c.ravel()], order=1, mode='nearest').reshape(np.shape(x))
def ex_sdist(x, z):
    """signed distance in m to the existing-terrain footprint: >0 outside, <0 inside"""
    E = ex(); r, c = _px(E, x, z)
    do = ndi.map_coordinates(E['d_out'], [r.ravel(), c.ravel()], order=1, mode='nearest').reshape(np.shape(x))
    di = ndi.map_coordinates(E['d_in'], [r.ravel(), c.ravel()], order=1, mode='nearest').reshape(np.shape(x))
    out = np.where(do > 0.01, do, -di)
    # beyond the padded grid: everything is outside
    ob = (r < 0) | (c < 0) | (r > E['h'].shape[0]-1) | (c > E['h'].shape[1]-1)
    if ob.any():
        # distance to padded rectangle
        x0, z0, st = E['x0'], E['z0'], E['st']; xm = x0 + (E['h'].shape[1]-1)*st; zm = z0 + (E['h'].shape[0]-1)*st
        dx = np.maximum(np.maximum(x0-x, x-xm), 0); dz = np.maximum(np.maximum(z0-z, z-zm), 0)
        out = np.where(ob, 160*st*0 + np.hypot(dx, dz) + 160*st, out)
    return out
def ex_edge_delta(x, z):
    """(E - dem_y) at the nearest footprint-boundary point, for points outside"""
    E = ex(); r, c = _px(E, x, z)
    ri = np.clip(np.rint(r).astype(int), 0, E['h'].shape[0]-1); ci = np.clip(np.rint(c).astype(int), 0, E['h'].shape[1]-1)
    nr = E['idx'][0][ri, ci]; nc = E['idx'][1][ri, ci]
    nx = E['x0'] + nc*E['st']; nz = E['z0'] + nr*E['st']
    eh = E['h'][nr, nc]
    return eh - (dem_at(nx, nz) - 50.0)
def smooth(a, b, x):
    t = np.clip((x-a)/(b-a), 0, 1); return t*t*(3-2*t)
WATER_Y = -49.7   # waterline in the terrain shader (0.3 m above sea level)
WATER_V = -50.6   # height given to water vertices
BLEND = 900.0
def height(x, z):
    """final backdrop terrain y at (x, z): DEM, bent onto the existing terrain at its edge, lowered under it"""
    x = np.asarray(x, float); z = np.asarray(z, float)
    dm = dem_at(x, z)
    dy = dm - 50.0
    s = ex_sdist(x, z)
    delta = np.where(s > 0, ex_edge_delta(x, z), 0.0)
    w = 1.0 - smooth(0, BLEND, np.maximum(s, 0))
    h = dy + delta*w
    land = dm > 0.2
    # inside the footprint: sit under the real terrain (0.15 m at the edge, 2.5 m deeper in)
    ins = s <= 0
    if ins.any():
        eh = ex_h(x, z)
        h = np.where(ins, eh - (0.15 + 2.4*smooth(0, 40, -s)), h)
        land = land | ins
    # water: only where the dem says water and we are outside the footprint blend
    h = np.where(land, np.maximum(h, WATER_Y + 0.35), WATER_V)
    return h, s, land
