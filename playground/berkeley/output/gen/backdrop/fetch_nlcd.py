import requests, numpy as np, io
from PIL import Image
west, east, south, north = -122.75853593200591, -121.75710406799408, 37.47413643749887, 38.269983562501125
u='https://www.mrlc.gov/geoserver/mrlc_display/wms'
W,H=3000,2385
for lay,fn in (('NLCD_2021_Land_Cover_L48','nlcd_lc.png'),('NLCD_2021_Impervious_L48','nlcd_imp.png')):
    p=dict(service='WMS',version='1.1.1',request='GetMap',layers=lay,styles='',srs='EPSG:4326',bbox=f'{west},{south},{east},{north}',width=W,height=H,format='image/png')
    r=requests.get(u,params=p,timeout=300); print(lay,r.status_code,r.headers.get('content-type'),len(r.content))
    if r.status_code==200 and r.headers.get('content-type','').startswith('image'): open(fn,'wb').write(r.content)
    else: print(r.text[:300])
