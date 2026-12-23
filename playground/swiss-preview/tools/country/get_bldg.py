# swissBUILDINGS3D tiles of all Switzerland from swisstopo (about 4 GB), Niederamt / Aarau / Olten first, then outwards.
# Resumable; stops at 7 GB, below 15 GB free disk, on repeated refusals, or when work/STOP exists.
import json,gzip,struct,os,sys,time,shutil,urllib.request,threading
from concurrent.futures import ThreadPoolExecutor
IX,OUT,STOP=sys.argv[1:4]; BASE='https://3d.geo.admin.ch/ch.swisstopo.swissbuildings3d.3d/v1/'
b=gzip.open(IX).read(); n=struct.unpack('<I',b[:4])[0]; jobs=[]
def lv(lon,lat):
    p=(lat*3600-169028.66)/1e4; l=(lon*3600-26782.5)/1e4
    return 2600072.37+211455.93*l-10938.51*l*p-.36*l*p*p, 1200147.07+308807.95*p+3745.25*l*l+76.63*p*p
for s in json.loads(b[4:4+n]):
    bits=b[4+n+s['o']:4+n+s['o']+s['n']]; k=s['path'].split('/')[1]
    for i,v in enumerate(bits):
        if not v: continue
        for q in range(8):
            if v>>q&1:
                j=i*8+q; x,y=s['x0']+j%s['w'],s['y0']+j//s['w']; E,N=lv(s['lon0']+(x+.5)*s['dlon'],s['lat0']+(y+.5)*s['dlat']); jobs.append((max(abs(E-2643000)/1.5,abs(N-1247000)),k,s['path'],x,y))
jobs.sort(); have=set(os.listdir(OUT)); tot=[0,0]; bad=[]; halt=threading.Event(); L=threading.Lock(); t0=time.time()
def get(j):
    d0,k,p,x,y=j; f=f'{k}_{x}_{y}.b3dm'
    if f in have or halt.is_set(): return
    err=''
    for a in range(4):
        if halt.is_set(): return
        try:
            d=urllib.request.urlopen(urllib.request.Request(f'{BASE}{p}{x}/{y}.b3dm',headers={'User-Agent':'python-urllib'}),timeout=30).read()
            if d[:4]!=b'b3dm': raise ValueError('no b3dm')
            open(f'{OUT}/{f}.t','wb').write(d); os.replace(f'{OUT}/{f}.t',f'{OUT}/{f}')
            with L:
                tot[0]+=1; tot[1]+=len(d)
                if tot[0]%500==0:
                    print(tot[0],'new, at',round(d0/1000),'km',round(tot[1]/1e6),'MB',round(time.time()-t0),'s',flush=True)
                    if os.path.exists(STOP) or tot[1]>7e9 or shutil.disk_usage(OUT).free<15e9: halt.set(); print('stopped')
            return
        except Exception as e: err=str(e); time.sleep(1.5*2**a)
    with L:
        bad.append((f,err))
        if len(bad)>300: halt.set(); print('too many failures, stopped')
print(len(jobs),'tiles,',len(have),'here',flush=True)
with ThreadPoolExecutor(8) as ex: list(ex.map(get,jobs))
print('finished',tot,len(bad),'failed',bad[:5])
