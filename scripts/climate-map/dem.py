# terrain z8 mosaic for the relief, resampled to the climate window (plate carree)
import math, io, urllib.request, numpy as np, json
from concurrent.futures import ThreadPoolExecutor
from rasterio.io import MemoryFile
W,Sx,E,N=-81.3,-5.1,-75.1,1.6; Z=9; n=2**Z
tx=lambda lo:(lo+180)/360*n; ty=lambda la:(1-math.asinh(math.tan(math.radians(la)))/math.pi)/2*n
x0,x1,y0,y1=int(tx(W)),int(tx(E)),int(ty(N)),int(ty(Sx)); A=np.zeros(((y1-y0+1)*256,(x1-x0+1)*256),"float32")
def go(k):
    for i in range(4):
        try: b=urllib.request.urlopen(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{k[0]}/{k[1]}.png",timeout=30).read(); break
        except Exception: pass
    with MemoryFile(b) as m, m.open() as d: a=d.read().astype("float32")
    return k,a[0]*256+a[1]+a[2]/256-32768
with ThreadPoolExecutor(16) as ex:
    for (x,y),e in ex.map(go,[(x,y) for x in range(x0,x1+1) for y in range(y0,y1+1)]): A[(y-y0)*256:(y-y0+1)*256,(x-x0)*256:(x-x0+1)*256]=e
np.save("dem_merc.npy",A); json.dump({"x0":x0,"y0":y0,"z":Z},open("dem_merc.json","w")); print(A.shape,A.min(),A.max())
