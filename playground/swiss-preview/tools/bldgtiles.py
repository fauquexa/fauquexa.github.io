# tile list of swissBUILDINGS3D for all of Switzerland from its own tileset files (names only, no buildings)
import urllib.request as U, json, re, sys, threading, time
from concurrent.futures import ThreadPoolExecutor as TP
B='https://3d.geo.admin.ch/ch.swisstopo.swissbuildings3d.3d/v1/20261116/'; ts=sys.argv[1]; found=set(); n=[0,0]; L=threading.Lock(); t0=time.time(); ex=TP(12); pend=[0]; done=threading.Event()
def get(u):
    for k in range(4):
        try: r=U.urlopen(U.Request(u,headers={'User-Agent':'python-urllib'}),timeout=40).read(); n[1]+=len(r); return json.loads(r)
        except Exception as e: err=e; time.sleep(.5*(k+1))
    print('miss',u,err); return None
def sub(u):
    with L: pend[0]+=1
    ex.submit(job,u)
def job(u):
    try:
        d=get(u); n[0]+=1
        st=[d['root']] if d else []
        while st:
            q=st.pop(); st+=q.get('children',[])
            for c in ([q['content']] if q.get('content') else [])+q.get('contents',[]):
                v=U.urljoin(u,c.get('uri') or c.get('url')) if hasattr(U,'urljoin') else __import__('urllib.parse').parse.urljoin(u,c.get('uri') or c.get('url'))
                if v.endswith('.json'): sub(v)
                else:
                    m=re.search(rf'{ts}/(\d+)/(\d+)/(\d+)\.b3dm',v)
                    if m: found.add(tuple(map(int,m.groups())))
        if n[0]%500==0: print(n[0],'files',len(found),'tiles',round(n[1]/1e6,1),'MB',round(time.time()-t0),'s',flush=True)
    finally:
        with L: pend[0]-=1; z=pend[0]==0
        if z: done.set()
sub(B+ts+'/tileset.json'); done.wait(1500); json.dump(sorted(found),open(sys.argv[2],'w')); print('end',n,len(found),round(time.time()-t0))
