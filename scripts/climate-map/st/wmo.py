# national normals of the countries the WMO tables lack (World Weather Information Service), and terrain height at every station
import json,re,urllib.request,csv,math,time
from concurrent.futures import ThreadPoolExecutor
from rasterio.io import MemoryFile
def get(u,b=False):
    for i in range(4):
        try: r=urllib.request.urlopen(urllib.request.Request(u,headers={"User-Agent":"species-map"}),timeout=40).read(); return r if b else r.decode("utf-8","replace")
        except Exception: time.sleep(1+i)
C=["Ecuador","Panama","Costa Rica","Nicaragua","Honduras","El Salvador","Guatemala","Bolivia","Belize","Cuba","Haiti","Jamaica","Trinidad","Suriname","Guyana","Venezuela","Dominica","Paraguay","French Guiana","Martinique","Guadeloupe","Puerto Rico","Colombia","Peru","Mexico"]
ids=[]
for l in (get("https://worldweather.wmo.int/en/json/full_city_list.txt") or "").splitlines():
    p=[x.strip('" ') for x in l.split(";")]
    if len(p)==3 and any(p[0].startswith(c) for c in C): ids.append(p)
print(len(ids),flush=True); O=[]
def one(p):
    x=get(f"https://worldweather.wmo.int/en/json/{p[2]}_en.json")
    try: j=json.loads(x)["city"]
    except Exception: return None
    cl=j.get("climate") or {}; M=cl.get("climateMonth") or []
    f=lambda k:[(float(m[k]) if str(m.get(k) or "").replace(".","",1).replace("-","",1).isdigit() else None) for m in M]
    if len(M)<12: return None
    return {"c":j["member"]["memName"],"n":j["cityName"],"la":float(j["cityLatitude"]),"lo":float(j["cityLongitude"]),"per":cl.get("datab"),"pe2":cl.get("datae"),"unit":cl.get("raintype"),"tmax":f("maxTemp"),"tmin":f("minTemp"),"pr":f("rainfall"),"tas":f("meanTemp")}
with ThreadPoolExecutor(8) as ex: O=[x for x in ex.map(one,ids) if x]
json.dump(O,open("st/wmo.json","w",encoding="utf-8"),ensure_ascii=False); print(len(O),sorted({x["c"] for x in O}),flush=True)
P={(x["la"],x["lo"]) for x in O}
for f in("PRCP","TMAX","TMIN","TAVG","MNVP"):
    for r in csv.reader(open(f"st/wmo_normals_9120_{f}.csv",encoding="utf-8",errors="replace")):
        try: la,lo=float(r[4]),float(r[5])
        except Exception: continue
        if r[1].strip() in("3","4") and -30<=la<=23.5 and -117<=lo<=-34.5: P.add((la,lo))
Z=11;n=2**Z;T={}
for la,lo in P:
    x=(lo+180)/360*n; y=(1-math.asinh(math.tan(math.radians(la)))/math.pi)/2*n; T.setdefault((int(x),int(y)),[]).append((la,lo,int(x%1*256),int(y%1*256)))
def go(k):
    b=get(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{k[0]}/{k[1]}.png",True)
    if not b: return []
    with MemoryFile(b) as m,m.open() as d: a=d.read()
    return [(f"{la},{lo}",round(float(a[0][y][x])*256+float(a[1][y][x])-32768)) for la,lo,x,y in T[k]]
with ThreadPoolExecutor(12) as ex: D=dict(q for r in ex.map(go,list(T)) for q in r)
json.dump(D,open("st/dem.json","w")); print("terrain",len(P),len(D))
