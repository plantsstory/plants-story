# the climate of any place or grid: CHELSA v2.1 (1 km) moved to the official normals 1991-2020 (corr.npz), humidity from NASA's dew point
# carried to the height of the place, wind as CHELSA has it
import numpy as np, rasterio, math, functools
import pwr
from cal import es
from rasterio.windows import from_bounds
from rasterio.enums import Resampling
K=np.load("corr.npz"); ZL,LA,LO=K["ZL"],K["LA"],K["LO"]; K={v:K[v] for v in("tasmax","tasmin","tas","pr")}
TD,ZC,PA,PO=pwr.grid("T2MDEW")
def tri(A,la,lo,z):
    z=np.clip(z,0,ZL[-1]-1)/550.; y=np.clip((LA[0]-la)/.25,0,len(LA)-1.001); x=np.clip((lo-LO[0])/.25,0,len(LO)-1.001); a,i,j=(q.astype(int) for q in(z,y,x)); c,t,s=z-a,y-i,x-j; r=0
    for p,wp in((a,1-c),(a+1,c)):
        for q,wq in((i,1-t),(i+1,t)):
            for o,wo in((j,1-s),(j+1,s)): r=r+A[p,q,o]*wp*wq*wo
    return r
def two(A,la,lo):
    y=np.clip((la-PA[0])/.5,0,len(PA)-1.001); x=np.clip((lo-PO[0])/.625,0,len(PO)-1.001); i,j=y.astype(int),x.astype(int); t,s=y-i,x-j
    return A[i,j]*(1-t)*(1-s)+A[i,j+1]*(1-t)*s+A[i+1,j]*t*(1-s)+A[i+1,j+1]*t*s
def fix(m,raw,la,lo,z):
    """raw = dict of CHELSA values; m = 0..11"""
    n=tri(K["tasmin"][m],la,lo,z)+raw["tasmin"]; x=tri(K["tasmax"][m],la,lo,z)+raw["tasmax"]; t=tri(K["tas"][m],la,lo,z)+raw["tas"]; p=np.maximum(np.exp(np.log(np.maximum(raw["pr"],0)+15)+tri(K["pr"][m],la,lo,z))-15,0)
    e=two(es(TD[m]),la,lo)*np.exp(-(z-two(ZC,la,lo))/3500); r=lambda q:np.minimum(100,100*e/es(q)); return {"pr":p,"tmin":n,"tmax":x,"tas":t,"rh":r(t),"day":r(x),"night":r(n),"wind":raw["sfcWind"]}
RAW=("pr","tasmin","tasmax","tas","sfcWind")
def points(m,la,lo):   # the 1 km square each place lies in
    o={}
    for v in RAW:
        with rasterio.open(f"che/{v}_{m+1:02d}.tif") as d:
            T=d.transform; i=((la-T.f)/T.e).astype(int); j=((lo-T.c)/T.a).astype(int); w=rasterio.windows.Window(int(j.min()),int(i.min()),int(j.max()-j.min()+1),int(i.max()-i.min()+1)); a=d.read(1,window=w)[i-i.min(),j-j.min()].astype(float); a[a==d.nodata]=np.nan; o[v]=a*d.scales[0]+d.offsets[0]
    return o
def grid(m,b,W,H):     # the same, on W x H pixels of the window b (west, south, east, north)
    o={}
    for v in RAW:
        with rasterio.open(f"che/{v}_{m+1:02d}.tif") as d:
            px=(b[2]-b[0])/W*120; a=d.read(1,window=from_bounds(*b,d.transform),out_shape=(H,W),boundless=False,resampling=Resampling.average if px>1.5 else Resampling.bilinear).astype("float32"); o[v]=a*d.scales[0]+d.offsets[0]
    return o
