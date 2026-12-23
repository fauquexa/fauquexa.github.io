# relief PNG (RGB) -> one grey WebP per tile and level, three planes one above the other.   python relief_webp.py <relief folder> [keep]
import sys,os,glob; import numpy as np; from PIL import Image; from concurrent.futures import ThreadPoolExecutor
def save(a,p,q=88): os.makedirs(os.path.dirname(p),exist_ok=True); Image.fromarray(np.vstack([a[...,0],a[...,1],a[...,2]])).save(p,'WEBP',quality=q,method=5)
def write(a,d,k):
    im=Image.fromarray(a)
    for lv,s in(('',500),('l1',250),('l2',125)): save(a if s==a.shape[0] else np.asarray(im.resize((s,s),Image.BOX)),os.path.join(d,lv,k+'.webp'))
if __name__=='__main__':
    d=sys.argv[1]; F=glob.glob(d+'/*.png')
    list(ThreadPoolExecutor(6).map(lambda f:write(np.asarray(Image.open(f).convert('RGB')),d,os.path.basename(f)[:-4]),F)); print(len(F))
