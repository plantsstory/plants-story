# CHELSA v2.1 1981-2010 (CC0), tropical America (118W-34W, 34S-24N): local copies. The files are one row per strip, so the
# rows wanted are one run of bytes: read it in pieces side by side, unpack only the columns wanted
import os, time, sys, zlib, urllib.request, numpy as np, rasterio, threading
from concurrent.futures import ThreadPoolExecutor
os.environ.update(GDAL_HTTP_MAX_RETRY="6",GDAL_HTTP_RETRY_DELAY="3",GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif")
U="https://os.zhdk.cloud.switch.ch/chelsav2/GLOBAL/climatologies/1981-2010/"; t=time.time(); pool=ThreadPoolExecutor(20)
def rng(u,a,b):
    for i in range(8):
        try:
            with urllib.request.urlopen(urllib.request.Request(u,headers={"Range":f"bytes={a}-{b}","User-Agent":"species-map"}),timeout=120) as r:
                d=r.read()
                if len(d)==b-a+1: return d
        except Exception: pass
        time.sleep(2*(i+1))
    raise RuntimeError("range")
def go(a):
    v,m=a; f=f"che/{v}_{m:02d}.tif"
    if os.path.exists(f): return f+" kept"
    n=f"{v}/CHELSA_{v}_{m:02d}_1981-2010_V.2.1.tif"
    with rasterio.open("/vsicurl/"+U+n) as s:
        assert s.block_shapes==[(1,s.width)],s.block_shapes
        r0,c0=s.index(-118+1e-6,24-1e-6); r1,c1=s.index(-34+1e-6,-34-1e-6); T=s.transform; meta=(s.crs,s.nodata,s.scales,s.offsets,s.dtypes[0]); pred=s.tags(ns="IMAGE_STRUCTURE").get("PREDICTOR","1"); W=s.width
        g=lambda k,i: int(s.get_tag_item(f"BLOCK_{k}_0_{i}","TIFF",bidx=1))
        rows=list(range(r0,r1)); off=[g("OFFSET",i) for i in rows]; siz=[g("SIZE",i) for i in rows]
    a,b=min(off),max(o+z for o,z in zip(off,siz)); assert b-a<2*sum(siz)
    P=8<<20; buf=b"".join(pool.map(lambda q:rng(U+n,q,min(b,q+P)-1),range(a,b,P))); out=np.empty((len(rows),c1-c0),meta[4])
    for k,(o,z) in enumerate(zip(off,siz)):
        r=np.frombuffer(zlib.decompress(buf[o-a:o-a+z]),dtype="<"+np.dtype(meta[4]).str[1:])
        if pred=="2": r=np.cumsum(r,dtype=meta[4])
        out[k]=r[c0:c1]
    p=dict(driver="GTiff",width=out.shape[1],height=out.shape[0],count=1,dtype=meta[4],crs=meta[0],transform=T*rasterio.Affine.translation(c0,r0),nodata=meta[1],compress="deflate",predictor=2,tiled=True,blockxsize=256,blockysize=256)
    with rasterio.open(f+".tmp","w",**p) as d: d.write(out,1); d.scales=meta[2]; d.offsets=meta[3]
    os.replace(f+".tmp",f); return f"{f} {out.shape} {(b-a)>>20}MB {time.time()-t:.0f}s"
V=("tasmax","tasmin","tas","pr")
with ThreadPoolExecutor(2) as ex:
    for r in ex.map(go,[(v,m) for m in (1,7,4,10,2,3,5,6,8,9,11,12) for v in V]): print(r,flush=True)
print("done",flush=True)
