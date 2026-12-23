# all.npy (see years.py) -> data/gwr/<E10>-<N10>.bin (10 km cells, gzip): 'GWR1', u32 n, then n EGID deltas (LEB128, sorted), n u8 year code, n u8 class<<4|storeys
# year code: 0 unknown, 1..255 -> 1772..2026 (older = 1)
import sys,os,gzip,struct,json,time; import numpy as np
A=np.load(sys.argv[1]); D=sys.argv[2]; os.makedirs(D,exist_ok=True); t0=time.time()
eg,E,N,kat,kl,Y,fl,_=A.T
C={1110:1,1121:1,1122:2,1130:2,1275:2,1211:3,1212:3,1220:4,1230:5,1231:5,1241:6,1242:7,1251:8,1252:8,1261:9,1262:9,1263:9,1264:9,1265:9,1271:10,1276:10,1277:10,1278:10,1272:11,1274:12,1273:12}
c=np.zeros(len(A),np.uint8)
for k,v in C.items(): c[kl==k]=v
c[(c==10)&np.isin(kat,(1030,1040))]=13                       # farm with a dwelling
c[(c==0)&np.isin(kat,(1020,1030))]=1; c[(c==0)&(kat==1010)]=12
yc=np.where(Y>0,np.clip(Y-1771,1,255),0).astype(np.uint8); f=np.minimum(fl,15).astype(np.uint8)
ok=(E>2.4e6)&(N>1.0e6); print('bad place',(~ok).sum()); B=60; tot=0; idx={}
for e in range(248,284):
    m0=ok&(E>=e*1e4-B)&(E<(e+1)*1e4+B); 
    if not m0.any(): continue
    J=np.where(m0)[0]; n10=N[J]
    for n in range(107,130):
        j=J[(n10>=n*1e4-B)&(n10<(n+1)*1e4+B)]
        if not len(j): continue
        j=j[np.argsort(eg[j])]; d=np.diff(np.r_[0,eg[j]]); parts=[]; v=d.astype(np.int64); k=0; out=np.zeros((len(d),5),np.uint8); ln=np.ones(len(d),int)
        for k in range(5): more=(v>>7)>0; out[:,k]=(v&127)|(more*128); ln=np.where(more,k+2,ln); act=v>0; v=v>>7
        s=out[np.arange(5)[None]<ln[:,None]].tobytes()
        b=gzip.compress(b'GWR1'+struct.pack('<I',len(j))+s+yc[j].tobytes()+(c[j]<<4|f[j]).tobytes(),9,mtime=0); open(f'{D}/{e}-{n}.bin','wb').write(b); tot+=len(b); idx[f'{e}-{n}']=len(j)
json.dump(sorted(idx),open(D+'/index.json','w'),separators=(',',':')); print(len(idx),'files',round(tot/1e6,2),'MB, largest',max(idx.items(),key=lambda x:x[1]),round(time.time()-t0),'s')
