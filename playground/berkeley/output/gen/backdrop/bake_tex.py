import numpy as np, PIL.Image as I, json, os, sys
from scipy import ndimage as ndi
import common as C
os.makedirs('out', exist_ok=True)
west, east, south, north = -122.75853593200591, -121.75710406799408, 37.47413643749887, 38.269983562501125
lc = np.array(I.open('nlcd_lc.png').convert('RGB')); imp = np.array(I.open('nlcd_imp.png').convert('RGB'))
PAL = {11:(71,107,160),21:(222,197,197),22:(217,146,130),23:(235,0,0),24:(171,0,0),31:(179,172,159),41:(104,171,95),42:(28,95,44),43:(181,197,143),
       52:(204,184,121),71:(223,223,194),81:(220,217,57),82:(171,108,40),90:(184,217,235),95:(108,159,184),0:(255,255,255)}
keys = np.array(list(PAL.keys())); cols = np.array(list(PAL.values()), np.float32)
flat = lc.reshape(-1, 3).astype(np.float32)
cls = np.zeros(len(flat), np.uint8)
for s in range(0, len(flat), 1_000_000):
    d = ((flat[s:s+1_000_000, None, :]-cols[None])**2).sum(2); cls[s:s+1_000_000] = keys[d.argmin(1)]
cls = cls.reshape(lc.shape[:2])
GREEN = {71:(112,134,70),52:(104,116,70),81:(124,140,66),82:(140,128,72),41:(66,98,50),42:(36,66,40),43:(52,82,46),31:(156,148,128),90:(84,112,76),95:(84,112,76),
         21:(100,124,68),22:(112,118,90),23:(136,128,116),24:(150,144,138),11:(60,110,130),0:(112,134,70)}
LUT = np.zeros((256, 3), np.float32)
for k, v in GREEN.items(): LUT[k] = v
impG = imp[:, :, 1].astype(np.float32); impR = imp[:, :, 0].astype(np.float32)
impd = np.clip((255-impG)/255*1.2, 0, 1); impd[(impR > 250) & (impG > 250)] = 0
def bake(name, N, extent, cx, cz, blur):
    S = extent/N
    xs = cx - extent/2 + (np.arange(N)+0.5)*S; zs = cz - extent/2 + (np.arange(N)+0.5)*S
    X, Z = np.meshgrid(xs, zs)
    dm = C.dem_at(X, Z).astype(np.float32)
    lat = C.LAT0 - Z/C.M_LAT; lon = C.LON0 + X/C.M_LON
    col = ((lon-west)/(east-west)*3000 - 0.5).astype(np.float32); row = ((north-lat)/(north-south)*2385 - 0.5).astype(np.float32)
    def samp(a, order): return ndi.map_coordinates(a, [row.ravel(), col.ravel()], order=order, mode='nearest').reshape(N, N)
    cl = samp(cls.astype(np.float32), 0).astype(np.uint8)
    dens = samp(impd, 1)
    img = LUT[cl]
    dev = np.isin(cl, (21, 22, 23, 24))
    lawn = np.array((104,126,70), np.float32); conc = np.array((150,144,132), np.float32)
    dv = np.clip(dens*1.25, 0, 1)[..., None]
    img = np.where(dev[..., None], lawn*(1-dv) + conc*dv, img)
    img = ndi.gaussian_filter(img, (blur, blur, 0)); dens = ndi.gaussian_filter(dens, blur)
    rng = np.random.default_rng(3)
    def noise(scale, amp):
        n = rng.standard_normal((N//scale+2, N//scale+2)).astype(np.float32)
        return ndi.zoom(n, scale, order=3)[:N, :N]*amp
    img *= (1 + noise(max(2, int(N/256)), 0.03) + noise(max(4, int(N/42)), 0.03))[..., None]
    water = dm <= 0.2
    dist_shore = ndi.gaussian_filter(ndi.distance_transform_edt(water)*S, 5*(1 if extent > 20000 else 3))
    sh = np.clip(dist_shore/2500.0, 0, 1)**0.7
    wc = np.array((88,146,150), np.float32)*(1-sh[..., None]) + np.array((40,100,134), np.float32)*sh[..., None]
    img = np.where(water[..., None], wc, img)
    img = np.clip(img, 0, 255).astype(np.uint8)
    h = np.where(water, 0, dm)
    h = ndi.gaussian_filter(h, 0.7 if extent > 20000 else 1.3)
    gz, gx = np.gradient(h, S, S)
    nx = -gx; nz = -gz; ny = np.ones_like(h)
    l = np.sqrt(nx*nx+ny*ny+nz*nz); nx /= l; nz /= l
    nrm = np.zeros((N, N, 3), np.uint8)
    nrm[..., 0] = np.clip((nx*0.5+0.5)*255, 0, 255); nrm[..., 1] = np.clip((nz*0.5+0.5)*255, 0, 255)
    nrm[..., 2] = np.clip(np.where(water, 0, dens)*255, 0, 255)
    I.fromarray(img).save(f'out/{name}_color.webp', quality=84, method=6)
    I.fromarray(nrm).save(f'out/{name}_nrm.webp', quality=90, method=6)
    I.fromarray(img).save(f'prev_{name}_color.png')
    print(name, os.path.getsize(f'out/{name}_color.webp')//1024, os.path.getsize(f'out/{name}_nrm.webp')//1024, 'KB')
    return dens, cl
d, c = bake('far', 2048, 88000.0, 0.0, 0.0, 0.6)
bake('near', 2048, 10000.0, 0.0, -150.0, 2.0)
# 4096 density/class grids for the city generator
S = 88000.0/4096
xs = -44000 + (np.arange(4096)+0.5)*S; X, Z = np.meshgrid(xs, xs)
lat = C.LAT0 - Z/C.M_LAT; lon = C.LON0 + X/C.M_LON
col = ((lon-west)/(east-west)*3000 - 0.5).astype(np.float32); row = ((north-lat)/(north-south)*2385 - 0.5).astype(np.float32)
dd = ndi.map_coordinates(impd, [row.ravel(), col.ravel()], order=1, mode='nearest').reshape(4096, 4096)
cc = ndi.map_coordinates(cls.astype(np.float32), [row.ravel(), col.ravel()], order=0, mode='nearest').reshape(4096, 4096).astype(np.uint8)
dm = C.dem_at(X, Z); dd[dm <= 0.2] = 0
np.save('dens.npy', dd.astype(np.float16)); np.save('cls.npy', cc)
