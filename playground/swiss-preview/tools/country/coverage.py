# Which kilometre tiles exist, one bit per layer -> <data>/coverage.bin (read by datahost.js).   python coverage.py <data folder>
import sys,os,re,gzip; import numpy as np
BIT=dict(relief=1,forest=2,fields=4,roads=8,roadsG=16,bldg=32); DIR=dict(relief='relief',forest='forest/tiles',fields='fields',roads='roads/r',roadsG='roads/g',bldg='bldg')
def main(d):
    g=np.zeros((230,360),np.uint8); n={}
    for k,p in DIR.items():
        q=os.path.join(d,p); T=[m for m in map(re.compile(r'(\d{4})[-_](\d{4})\.(webp|bin|json)$').match,os.listdir(q) if os.path.isdir(q) else []) if m]; n[k]=len(T)
        for m in T: g[int(m[2])-1070,int(m[1])-2480]|=BIT[k]
    open(os.path.join(d,'coverage.bin'),'wb').write(gzip.compress(g.tobytes(),9,mtime=0)); return n
if __name__=='__main__': print(main(sys.argv[1]))
