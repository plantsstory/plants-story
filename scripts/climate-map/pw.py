# NASA POWER climatology 2001-2025 (MERRA-2, 0.5 x 0.625 degree): mean temperature, dew point, humidity, wind at 10 m
import json,os,time,urllib.request
from concurrent.futures import ThreadPoolExecutor
t=time.time()
def go(a):
    p,x,y=a; f=f"pw/{p}_{x}_{y}.json"
    if os.path.exists(f): return None
    u=f"https://power.larc.nasa.gov/api/temporal/climatology/regional?parameters={p}&community=AG&longitude-min={x}&longitude-max={x+10}&latitude-min={y}&latitude-max={y+10}&format=JSON"
    for i in range(6):
        try:
            j=json.loads(urllib.request.urlopen(urllib.request.Request(u,headers={"User-Agent":"species-map"}),timeout=60).read()); o=[(g["geometry"]["coordinates"],list(g["properties"]["parameter"][p].values())[:12]) for g in j["features"]]; json.dump(o,open(f,"w")); return len(o)
        except Exception as e: err=str(e); time.sleep(3*(i+1))
    return f+" "+err
with ThreadPoolExecutor(5) as ex: R=list(ex.map(go,[(p,x,y) for p in("T2MDEW","T2M","WS10M") for x in range(-118,-34,10) for y in range(-31,29,10)]))
print([r for r in R if isinstance(r,str)][:5],sum(isinstance(r,int) for r in R),round(time.time()-t))
