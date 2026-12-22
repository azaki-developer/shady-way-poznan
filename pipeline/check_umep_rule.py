"""Copy UMEP's own rule (2 m steps; shade if the crown touches the ray anywhere in this step) and see if the gap closes."""
import math, importlib, sys, numpy as np, rasterio
from numba import njit, prange
S=importlib.import_module('1_sun_on_paths')
O=S.P+'nDSM/Poznan_nDSM/UMEP_outputs/'
mid=np.load(sys.argv[1])['mid']; rng=np.random.default_rng(1); mid=mid[rng.choice(len(mid),60000,False)]
with rasterio.open(S.U+'DSM_bldg_2m.tif') as r: dsm=r.read(1); T=r.transform
with rasterio.open(S.U+'CDSM_2m.tif') as r: veg=np.nan_to_num(r.read(1))
c=((mid[:,0]-T.c)/2).astype(int); w=((T.f-mid[:,1])/2).astype(int); g=dsm[w,c]
@njit(parallel=True)
def umep(c,w,g,dsm,veg,az,tan,trunk):
    o=np.zeros(len(c)); s,co=math.sin(az),math.cos(az); m=max(abs(s),abs(co)); ds=2/m
    for i in prange(len(c)):
        k=0; sun=1
        while True:
            z=g[i]+k*ds*tan; zp=g[i]+max(k-1,0)*ds*tan
            if z>185: break
            cc=c[i]+int(round(k*s/m)); r=w[i]-int(round(k*co/m))
            if cc<0 or r<0 or cc>=dsm.shape[1] or r>=dsm.shape[0]: break
            if k>0 and dsm[r,cc]>z: sun=0;break
            v=veg[r,cc]
            if v>0 and dsm[r,cc]+v>zp and dsm[r,cc]+trunk*v<=z and k>0: sun=0;break
            k+=1
        o[i]=sun
    return o
conv=(S.LON-19)*math.sin(math.radians(S.LAT))
for n,ts in dict(morning=range(480,601,30),midday=range(720,901,30),afternoon=range(960,1081,30)).items():
    with rasterio.open(O+f'sunlit_{n}_2m_Poznan.tif') as r: k=r.read(1)[w,c]
    for cv,l in((conv,'grid north'),(0,'as UMEP, no grid correction')):
        m=np.mean([umep(c,w,g,dsm,veg,math.radians(S.sun(t)[1]-cv),math.tan(math.radians(S.sun(t)[0])),.25) for t in ts],0); ok=k>=0
        print(f'{n:9s} {l:28s} diff {m[ok].mean()-k[ok].mean():+.3f} r {np.corrcoef(m[ok],k[ok])[0,1]:.3f}',flush=True)
