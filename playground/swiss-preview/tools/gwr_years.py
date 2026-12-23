# building register (GWR) -> compact year/type/storeys per building: gwr10/<E10>-<N10>.bin
import csv,io,sys,zipfile,collections,time; import numpy as np
z=zipfile.ZipFile(sys.argv[1]); t0=time.time(); PER={8011:1905,8012:1932,8013:1953,8014:1965,8015:1975,8016:1983,8017:1988,8018:1993,8019:1998,8020:2003,8021:2008,8022:2013,8023:2020}
o=[];st=collections.Counter();kl=collections.Counter();yr=collections.Counter()
with z.open('gebaeude_batiment_edificio.csv') as f:
    h=f.readline().decode('utf-8-sig').rstrip('\r\n').split('\t'); I={k:h.index(k) for k in('EGID','GKODE','GKODN','GSTAT','GKAT','GKLAS','GBAUJ','GBAUP','GASTW')}; a,b,c,d,e,g,y,p,w=I.values(); q=lambda s:int(float(s)) if s else 0
    for l in f:
        r=l.decode('utf8').rstrip('\r\n').split('\t'); s=r[d]; st[s]+=1
        if s!='1004': continue
        Y=q(r[y]); P=q(r[p]); yr['year' if Y else 'period' if P in PER else 'none']+=1; k=q(r[g]); kl[k or -q(r[e])]+=1
        o.append((q(r[a]),q(r[b]),q(r[c]),q(r[e]),k,Y or PER.get(P,0),min(q(r[w]),63),1 if Y else 0))
A=np.array(o,np.int64); np.save(sys.argv[2],A); print(A.shape,round(time.time()-t0),'s',st.most_common(6),yr); print(kl.most_common(45)); print('no coord',(A[:,1]==0).sum(),'period codes used')
