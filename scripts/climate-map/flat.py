# places whose label gives no elevation: the ground is even enough for the climate to be sure (highest - lowest within 5 km <= 300 m,
# the same limit as for the labels) → h true, dem = the ground there. Changes ev/<CC>.json in place
import glob,json,math,os,time,urllib.request,numpy as np,rasterio
from concurrent.futures import ThreadPoolExecutor
Z=9;n=2**Z;os.makedirs("tiles",exist_ok=True)
def tile(k):
    f=f"tiles/{Z}_{k[0]}_{k[1]}.png"
    if not os.path.exists(f):
        for i in range(5):
            try:
                d=urllib.request.urlopen(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{k[0]}/{k[1]}.png",timeout=30).read(); open(f+f".{os.getpid()}","wb").write(d); os.replace(f+f".{os.getpid()}",f); break
            except Exception: time.sleep(1+i)
    with rasterio.open(f) as d: a=d.read().astype("float32")
    return k,np.maximum(a[0]*256+a[1]+a[2]/256-32768,0).astype("int16")
E={f:json.load(open(f,encoding="utf-8")) for f in glob.glob("ev/*.json")}; Q=[e for L in E.values() for e in L if e.get("h") is None]; W=set(); P=[]
for e in Q:
    x=(e["lon"]+180)/360*n*256; y=(1-math.asinh(math.tan(math.radians(e["lat"])))/math.pi)/2*n*256; r=5000/(40075016/n/256*math.cos(math.radians(e["lat"]))); P.append((x,y,r))
    W|={(int(a//256),int(b//256)) for a in(x-r,x+r) for b in(y-r,y+r)}
with ThreadPoolExecutor(12) as ex: T=dict(ex.map(tile,W))
ok=0
for e,(x,y,r) in zip(Q,P):
    v=[int(T[int(a//256),int(b//256)][int(b%256),int(a%256)]) for a in np.arange(x-r,x+r+.1,2) for b in np.arange(y-r,y+r+.1,2) if math.hypot(a-x,b-y)<=r and (int(a//256),int(b//256)) in T]
    if max(v)-min(v)<=300: e["h"]=True; e["dem"]=int(T[int(x//256),int(y//256)][int(y%256),int(x%256)]); ok+=1
for f,L in E.items(): json.dump(L,open(f,"w",encoding="utf-8"),ensure_ascii=False)
print("tiles",len(W),"no elevation",len(Q),"even ground",ok)
