"""Second check: my result per ~25 m piece against 1 m SOLWEIG shadows, 27 June 2026, four areas."""
import os, sys, numpy as np, rasterio, re, glob
P=os.environ['SHADE_DATA'].rstrip('/')+'/SOLWEIG_areas/'
d=np.load(sys.argv[1]); mid=d['mid']; T=list(d['times']); s=d['sunlit']/9; e=np.repeat(np.arange(len(d['L'])),np.diff(d['start'])); tun=(d['flag'][e]&4)>0
res={}
for a in '1234':
    for f in glob.glob(P+f'area{a}/solweig_20260627/Shadow_*D.tif'):
        h=int(re.search(r'_(\d{2})00D',f)[1])
        if not 7<=h<=18: continue
        with rasterio.open(f) as r: A=r.read(1); t=r.transform
        c=((mid[:,0]-t.c)/t.a).astype(int); w=((t.f-mid[:,1])/t.a).astype(int); k=(c>300)&(w>300)&(c<A.shape[1]-300)&(w<A.shape[0]-300)&~tun
        y=np.mean([A[w[k]+i,c[k]+j] for i in(-2,-1,0,1,2) for j in(-2,-1,0,1,2)],0)
        res.setdefault(h,[]).append((np.where(k)[0],y))
for off in(-60,-30,0,30):
    X=[];Y=[]
    for h,l in sorted(res.items()):
        m=h*60+off
        if m not in T: continue
        i=np.concatenate([q[0] for q in l]); y=np.concatenate([q[1] for q in l]); X.append(s[i,T.index(m)]);Y.append(y)
        if off==int(sys.argv[2]) : print(f'  file {h}:00 -> {m//60}:{m%60:02d} CEST mine {X[-1].mean():.3f} SOLWEIG {y.mean():.3f} r {np.corrcoef(X[-1],y)[0,1]:.3f}')
    x,y=np.concatenate(X),np.concatenate(Y); print(f'file label +{off} min: n={len(x)} mine {x.mean():.3f} SOLWEIG {y.mean():.3f} r={np.corrcoef(x,y)[0,1]:.3f}  sun/shade agree {((x>.5)==(y>.5)).mean():.3f}')
