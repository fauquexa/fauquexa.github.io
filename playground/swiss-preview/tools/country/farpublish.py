# copies the finished distant-house cells beside the map tiles and writes their index.   python farpublish.py <cells> <game data folder> [<out folder>]
import os,sys,json,shutil,gzip,struct
A,G=sys.argv[1:3]; O=(sys.argv[3] if len(sys.argv)>3 else G)+'/far'; os.makedirs(O,exist_ok=True); n=0
b=gzip.open(G+'/farhouses.bin').read(); k=struct.unpack('<I',b[:4])[0]; home=set(json.loads(b[4:4+k])['chunks'])
L=[]
for f in sorted(os.listdir(A)):
    b=gzip.open(f'{A}/{f}').read(); k=struct.unpack('<I',b[:4])[0]; h=json.loads(b[4:4+k])
    if all(c in home for c in h['chunks']): continue
    L.append(f[:-4]); shutil.copyfile(f'{A}/{f}',f'{O}/{f}'); n+=h['n']
json.dump(L,open(O+'/index.json','w'),separators=(',',':')); print(len(L),'cells',n,'bodies',sum(os.path.getsize(f'{O}/{f}') for f in os.listdir(O))>>10,'kB')
