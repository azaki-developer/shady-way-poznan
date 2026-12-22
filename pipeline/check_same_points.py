"""Why is my result sunnier than UMEP? Same 2 m pixels, one setting changed at a time."""
import math, importlib, numpy as np, rasterio
from numba import njit, prange
S=importlib.import_module('1_sun_on_paths')
import sys
O=S.P+'nDSM/Poznan_nDSM/UMEP_outputs/'
mid=np.load(sys.argv[1])['mid']; rng=np.random.default_rng(1); mid=mid[rng.choice(len(mid),60000,False)]
with rasterio.open(S.U+'DSM_bldg_2m.tif') as r: dsm=r.read(1); T=r.transform
with rasterio.open(S.U+'CDSM_2m.tif') as r: veg0=np.nan_to_num(r.read(1))
c=((mid[:,0]-T.c)/2).astype(int); w=((T.f-mid[:,1])/2).astype(int)
x=T.c+c*2+1.; y=T.f-w*2-1.; g=dsm[w,c]
@njit
def ray(x,y,z0,dsm,veg,x0,y0,sx,sy,tan,h,trunk,own):
    d=0. if own else 1.
    while True:
        z=z0+h+d*tan
        if z>185: return 1
        c=int((x+sx*d-x0)/2); r=int((y0-(y+sy*d))/2)
        if c<0 or r<0 or c>=dsm.shape[1] or r>=dsm.shape[0]: return 1
        if dsm[r,c]>z+1e-3: return 0
        v=veg[r,c]
        if v>0 and z>dsm[r,c]+trunk*v and z<dsm[r,c]+v: return 0
        d+=1.
@njit(parallel=True)
def cast(x,y,z,dsm,veg,x0,y0,sx,sy,tan,h,trunk):
    o=np.zeros(len(x))
    for i in prange(len(x)): o[i]=ray(x[i],y[i],z[i],dsm,veg,x0,y0,sx,sy,tan,h,trunk,False)
    return o
conv=(S.LON-19)*math.sin(math.radians(S.LAT))
ref={}
for n in('morning','midday','afternoon'):
    with rasterio.open(O+f'sunlit_{n}_2m_Poznan.tif') as r: ref[n]=r.read(1)[w,c]
W=dict(morning=range(480,601,30),midday=range(720,901,30),afternoon=range(960,1081,30))
v25=np.where(veg0>=2.5,veg0,0).astype('float32'); under=veg0[w,c]>0
print('points under a tree crown',under.mean().round(3))
for lab,h,tr,veg,sh in(('mine: 1 m up, trunk 25%, trees>=2.5',1,.25,v25,0),('from the ground (0 m)',0,.25,v25,0),('all trees',1,.25,veg0,0),('no trunk gap',1,0,veg0,0),('ground, no trunk gap',0,0,veg0,0),('ground, all trees, no gap, clock -60',0,0,veg0,-60),('clock +60',0,0,veg0,60)):
    out=[]
    for n,ts in W.items():
        m=np.zeros(len(x))
        for t in ts:
            al,az=S.sun(t+sh); a=math.radians(az-conv)
            m+=cast(x,y,g,dsm,veg,T.c,T.f,math.sin(a),math.cos(a),math.tan(math.radians(al)),h,tr)
        m/=len(ts); k=ref[n]; ok=k>=0
        out.append(f'{n} {m[ok].mean()-k[ok].mean():+.3f} r{np.corrcoef(m[ok],k[ok])[0,1]:.3f}')
        if n=='midday': ex=f'crown {m[ok&under].mean()-k[ok&under].mean():+.3f} open {m[ok&~under].mean()-k[ok&~under].mean():+.3f}'
    print(f'{lab:38s}',' | '.join(out),'|',ex,flush=True)
