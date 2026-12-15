import requests, numpy as np, tifffile, io, sys, os
LAT0, LON0 = 37.87206, -122.25782
M_LAT = 110574.0; M_LON = 111320.0*np.cos(np.radians(LAT0))
R = 44000.0   # half-extent m
west, east = LON0 - R/M_LON, LON0 + R/M_LON
south, north = LAT0 - R/M_LAT, LAT0 + R/M_LAT
print(west, east, south, north)
# tile 3x3 to keep requests small; each tile 2000px
N = 3; PX = 2000; PXW = round(PX*(east-west)/(north-south))
os.makedirs('dem', exist_ok=True)
url = 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage'
for i in range(N):
    for j in range(N):
        w = west + (east-west)*i/N; e = west + (east-west)*(i+1)/N
        s = south + (north-south)*j/N; n = south + (north-south)*(j+1)/N
        fn = f'dem/t_{i}_{j}.tif'
        if os.path.exists(fn): continue
        p = dict(bbox=f'{w},{s},{e},{n}', bboxSR=4326, imageSR=4326, size=f'{PXW},{PX}', format='tiff', pixelType='F32',
                 interpolation='RSP_BilinearInterpolation', noData=-9999, f='image')
        r = requests.get(url, params=p, timeout=180)
        print(i, j, r.status_code, len(r.content), r.headers.get('content-type'))
        if r.status_code == 200 and r.content[:2] in (b'II', b'MM'):
            open(fn, 'wb').write(r.content)
        else:
            print(r.text[:300])
