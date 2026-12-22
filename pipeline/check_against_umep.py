"""Check: my sun result against Zaki's UMEP Shadow Generator rasters (28 June 2026, 2 m) at the same places."""
import os, sys, numpy as np, rasterio
from scipy.stats import spearmanr
P=os.environ['SHADE_DATA'].rstrip('/')+'/nDSM/Poznan_nDSM/UMEP_outputs/'
d=np.load(sys.argv[1]); T=d['times']; s=d['sunlit']/9; mid=d['mid']; e=np.repeat(np.arange(len(d['L'])),np.diff(d['start']))
tun=(d['flag'][e]&4)>0
for n,a,b in(('morning',480,600),('midday',720,900),('afternoon',960,1080)):
    m=s[:,(T>=a)&(T<=b)].mean(1)
    with rasterio.open(P+f'sunlit_{n}_2m_Poznan.tif') as r:
        A=r.read(1); c=((mid[:,0]-r.transform.c)/2).astype(int); w=((r.transform.f-mid[:,1])/2).astype(int)
    k=np.nanmean([np.where(A[w+i,c+j]<-1,np.nan,A[w+i,c+j]) for i in(-1,0,1) for j in(-1,0,1)],0); ok=np.isfinite(k)&~tun
    x,y=m[ok],k[ok]; print(f'{n:10s} n={ok.sum()} mine {x.mean():.3f} UMEP {y.mean():.3f}  r={np.corrcoef(x,y)[0,1]:.3f} rho={spearmanr(x,y)[0]:.3f} mean|diff|={abs(x-y).mean():.3f} within 0.2: {(abs(x-y)<=.2).mean():.3f}')
