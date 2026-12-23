# ev.json + the monthly climate → data.json: one row per 0.1° square (about 11 km); no position finer than that is written
import json, math, sys, collections, numpy as np
from rasterio.features import rasterize
from rasterio.transform import from_bounds
ev=json.load(open("ev.json",encoding="utf-8")); b=json.load(open("w_pr_01.npy.json"))["b"]; V=("pr","tas","tasmin","tasmax")
C={v:[np.load(f"w_{v}_{m:02d}.npy") for m in range(1,13)] for v in V}; H,W=C["pr"][0].shape
CITY={"Quito":"キト","Guayaquil":"グアヤキル","Cuenca":"クエンカ","Loja":"ロハ","Esmeraldas":"エスメラルダス","Puyo":"プヨ","Tena":"テナ","Macas":"マカス","Zamora":"サモラ","Ibarra":"イバラ","Tulcán":"トゥルカン","Riobamba":"リオバンバ","Ambato":"アンバト","Machala":"マチャラ","Portoviejo":"ポルトビエホ","Latacunga":"ラタクンガ","Babahoyo":"ババオヨ","San Lorenzo":"サン・ロレンソ","Macará":"マカラ","Chone":"チョネ"}
ne=json.load(open(sys.argv[1]+"ne_10m_populated_places_simple.json",encoding="utf-8"))["features"]
P=[(CITY[f["properties"]["name"]],*f["geometry"]["coordinates"]) for f in ne if f["properties"]["iso"]=="EC" and f["properties"]["name"] in CITY]+[("サント・ドミンゴ",-79.17,-0.25),("コカ",-76.99,-0.46),("ヌエバ・ロハ",-76.89,0.09)]
def near(lo,la):
    d,n,cx,cy=min((math.hypot((lo-x)*math.cos(math.radians(la)),la-y)*111.2,n,x,y) for n,x,y in P)
    if d<9: return n+"の近く"
    a=math.degrees(math.atan2(lo-cx,la-cy))%360; return f"{n}の{['北','北東','東','南東','南','南西','西','北西'][int((a+22.5)//45)%8]} {round(d/5)*5} km"
G=collections.defaultdict(list)
for e in ev: G[(math.floor(e["lon"]*10+1e-9),math.floor(e["lat"]*10+1e-9))].append(e)
names=sorted({e["n"] for e in ev}); I={n:i for i,n in enumerate(names)}; cells=[]
for (x,y),L in G.items():
    pv=collections.Counter(e["pj"] for e in L).most_common(1)[0][0]; el=sorted(e["el"] for e in L if e["el"] is not None)
    px={(min(H-1,int((b[3]-e["lat"])/(b[3]-b[1])*H)),min(W-1,int((e["lon"]-b[0])/(b[2]-b[0])*W))) for e in L if e["h"] is True}
    c=None
    if px: c=[[round(float(np.mean([C["pr"][m][p] for p in px]))/5)*5 for m in range(12)]]+[[round(float(np.mean([C[v][m][p] for p in px])),1) for m in range(12)] for v in V[1:]]
    if c and any(v!=v for r in c for v in r): c=None
    cells.append({"x":x,"y":y,"p":pv,"at":near(x/10+.05,y/10+.05),"e":[int(round(el[0],-1)),int(round(el[-1],-1))] if el else None,"n":len(L),"c":c,"s":sorted(([I[k],v] for k,v in collections.Counter(e["n"] for e in L).items()),key=lambda q:(-q[1],names[q[0]]))})
cells.sort(key=lambda c:-len(c["s"]))
# the three sides of the country, inside Ecuador only
adm=json.load(open(sys.argv[1]+"ne_10m_admin_1_states_provinces.json",encoding="utf-8"))["features"]; T=from_bounds(*b,W,H)
E=rasterize([(f["geometry"],1) for f in adm if f["properties"]["admin"]=="Ecuador" and f["properties"]["name"]!="Galápagos"],(H,W),transform=T)
A=np.load("dem_merc.npy"); M=json.load(open("dem_merc.json")); n=2**M["z"]*256; X,Y=np.meshgrid(np.arange(W)+.5,np.arange(H)+.5); lon=b[0]+(b[2]-b[0])*X/W; lat=b[3]-(b[3]-b[1])*Y/H
D=A[((1-np.arcsinh(np.tan(np.radians(lat)))/math.pi)/2*n-M["y0"]*256).astype(int),((lon+180)/360*n-M["x0"]*256).astype(int)]
west=lon<-77.9+(lat-1)*.28; Z={"海側の低地":(E==1)&west&(D<1000),"アンデスの山地":(E==1)&(D>=1000),"アマゾン側の低地":(E==1)&~west&(D<1000)}
zones=[{"n":k,"pr":[int(round(float(np.nanmean(C["pr"][m][q]))/5)*5) for m in range(12)],"t":[round(float(np.nanmean(C["tas"][m][q])),1) for m in range(12)]} for k,q in Z.items()]
tk=lambda v:[json.load(open(f"w_{v}_{m:02d}.npy.json"))["tokyo"] for m in range(1,13)]
tokyo=[[round(v/5)*5 for v in tk("pr")]]+[[round(v,1) for v in tk(v2)] for v2 in V[1:]]
meta=json.load(open("meta.json")); json.dump({"b":b,"rain":meta["rain"],"temp":meta["temp"],"names":names,"cells":cells,"zones":zones,"tokyo":tokyo,"events":len(ev)},open("data.json","w",encoding="utf-8"),ensure_ascii=False,separators=(",",":"))
print(len(cells),"cells, without climate",sum(c["c"] is None for c in cells),"names",len(names)); print(*zones,sep="\n"); print(tokyo); print([(c["p"],c["at"],c["e"],len(c["s"]),c["n"]) for c in cells[:8]])
