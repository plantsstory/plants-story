# python make.py <CC|ALL> → out/<slug>/{pr,tas,rh,wind}-MM.png, relief.webp, data.json (and what lines.js needs)
import json,math,sys,os,io,collections,urllib.request,time,warnings,re,numpy as np,rasterio; warnings.filterwarnings("ignore")
from concurrent.futures import ThreadPoolExecutor
from rasterio.features import rasterize,sieve
from rasterio.transform import from_bounds as tfb
from rasterio.io import MemoryFile
import field; from field import fix,points,grid
NE="../map/ne/"; J=lambda f:json.load(open(f,encoding="utf-8")); t0=time.time()
RG=json.loads(os.popen('node -p "JSON.stringify(require(\'./regions.js\').pages)"').read()); CC=sys.argv[1]; G=next((g for g in RG if g["cc"]==CC),None)
RAIN=([25,50,100,200,300,400,600],["#F3EBD6","#DDE6DC","#BBD5DA","#8FBCCB","#5F9DB6","#3A7C9C","#235C7D","#143C5A"])
TEMP=([5,10,14,18,22,24,26],["#EEF1EE","#F6EBCB","#F3D9A2","#EBBD78","#DE9A53","#C97438","#A65026","#7A3117"])
RH=([50,60,65,70,75,80,85],["#F4EFDD","#E3E8CC","#C9DBB8","#A6C9A0","#7DB189","#529470","#2F7258","#184F3E"])
WIND=([1,1.5,2,2.5,3,4,5],["#F2F0EC","#E2DEE6","#CDC8DA","#B3ACC9","#968DB4","#786E9C","#594F80","#3B325F"])
out="out/"+(G["slug"] if G else "all"); os.makedirs(out,exist_ok=True)
adm=J(NE+"ne_10m_admin_1_states_provinces.json")["features"]; FR=("Guadeloupe","Martinique"); ALLG=json.loads(os.popen('node -p "JSON.stringify(require(\'./regions.js\'))"').read())
def own(f,g=G): p=f["properties"]; return bool(f["geometry"]) and (p["name"]=="Guyane française" if g["cc"]=="GF" else p["admin"] in g["admin"] or (g["cc"]=="CAR" and p["name"] in FR))
def load(g):   # the island page: the part shown is the island's country
    o=[]
    for c in g["of"]:
        if os.path.exists(f"ev/{c}.json"):
            for e in J(f"ev/{c}.json"):
                if e["lat"]>23.9: continue   # the climate copies end at 24 N (two records of northern Mexico, far from any other)
                if g["cc"]=="CAR": q=next(x for x in ALLG if x["cc"]==c); e["p"],e["pj"]=q["en"],q["ja"]
                e.setdefault("dem",None); e.setdefault("el",None); e.setdefault("h",None); o.append(e)
    return o
evs={g["cc"]:load(g) for g in (RG if CC=="ALL" else [G])}
def ring(g): 
    for P in (g["coordinates"] if g["type"]=="MultiPolygon" else [g["coordinates"]]): yield np.array(P[0])
ev=[e for L in evs.values() for e in L]; la=np.array([e["lat"] for e in ev]); lo=np.array([e["lon"] for e in ev])
if CC=="ALL": b=[-106.5,-28.,-34.2,23.8]
else:
    R=np.concatenate([r for f in adm if own(f) for r in ring(f["geometry"]) if (r[:,0].max()>lo.min()-1.5 and r[:,0].min()<lo.max()+1.5 and r[:,1].max()>la.min()-1.5 and r[:,1].min()<la.max()+1.5)])
    b=[max(R[:,0].min(),lo.min()-1.6),max(R[:,1].min(),la.min()-1.6),min(R[:,0].max(),lo.max()+1.6),min(R[:,1].max(),la.max()+1.6)]; p=max(.12,.03*max(b[2]-b[0],b[3]-b[1])); b=[b[0]-p,b[1]-p,b[2]+p,b[3]+p]
    # not narrower or wider than a phone shows well
    c=math.cos(math.radians((b[1]+b[3])/2)); w,h=(b[2]-b[0])*c,b[3]-b[1]
    if w/h<.72: q=(.72*h-w)/2/c; b[0]-=q; b[2]+=q
    if w/h>1.5: q=(w/1.5-h)/2; b[1]-=q; b[3]+=q
b=[round(float(x),3) for x in b]; b[3]=min(b[3],23.99); c=math.cos(math.radians((b[1]+b[3])/2)); asp=(b[2]-b[0])*c/(b[3]-b[1])
W=int(min(1000,(b[2]-b[0])*190)); H=int(round(W/asp))
if H>1300: H=1300; W=int(round(H*asp))
T=tfb(*b,W,H); X,Y=np.meshgrid(b[0]+(b[2]-b[0])*(np.arange(W)+.5)/W,b[3]-(b[3]-b[1])*(np.arange(H)+.5)/H)
land=rasterize([(f["geometry"],1) for n in("ne_10m_land","ne_10m_minor_islands") for f in J(NE+n+".json")["features"]],(H,W),transform=T,all_touched=True)
PICS=not os.environ.get("DATA")   # DATA=1: only the numbers, the pictures stay as they are
# terrain
if PICS:
    Z=min(9,max(4,int(math.ceil(math.log2(360/256*W/(b[2]-b[0])))))); n=2**Z; tx=lambda q:(q+180)/360*n; ty=lambda q:(1-np.arcsinh(np.tan(np.radians(q)))/math.pi)/2*n
    x0,x1,y0,y1=int(tx(b[0])),int(tx(b[2])),int(ty(b[3])),int(ty(b[1])); A=np.zeros(((y1-y0+1)*256,(x1-x0+1)*256),"float32")
    def tile(k):
        f=f"tiles/{Z}_{k[0]}_{k[1]}.png"; os.makedirs("tiles",exist_ok=True)
        if not os.path.exists(f):
            for i in range(5):
                try: d=urllib.request.urlopen(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{k[0]}/{k[1]}.png",timeout=30).read(); open(f,"wb").write(d); break
                except Exception: time.sleep(1+i)
        with rasterio.open(f) as d: a=d.read().astype("float32")
        return k,a[0]*256+a[1]+a[2]/256-32768
    with ThreadPoolExecutor(10) as ex:
        for (x,y),e in ex.map(tile,[(x,y) for x in range(x0,x1+1) for y in range(y0,y1+1)]): A[(y-y0)*256:(y-y0+1)*256,(x-x0)*256:(x-x0+1)*256]=e
    def bil(a,x,y):
        x=np.clip(x,0,a.shape[1]-1.001); y=np.clip(y,0,a.shape[0]-1.001); i=x.astype(int); j=y.astype(int); u=x-i; v=y-j; return a[j,i]*(1-u)*(1-v)+a[j,i+1]*u*(1-v)+a[j+1,i]*(1-u)*v+a[j+1,i+1]*u*v
    E=bil(np.maximum(A,0),(tx(X)-x0)*256-.5,(ty(Y)-y0)*256-.5)
    px=(b[2]-b[0])/W*111320*c; gx=np.gradient(E,axis=1)/px; gy=np.gradient(E,axis=0)/px; k=1.5*max(1,(px/600)**.6); s=np.where(land==1,np.clip(1-(gx+gy)*k,.55,1.),1.)
    with rasterio.open(out+"/relief.webp","w",driver="WEBP",width=W,height=H,count=3,dtype="uint8",QUALITY=68) as d:
        for i in(1,2,3): d.write((s*255).astype("uint8"),i)
    for m in range(12):
        F=fix(m,grid(m,b,W,H),Y,X,E)
        for v,(B,C) in(("pr",RAIN),("tas",TEMP),("rh",RH),("wind",WIND)):
            q=np.where(land==1,sieve((np.digitize(F[v],B)+1).astype("uint8"),30 if v=="wind" else 14),0); cm=np.zeros((9,4),"uint8"); cm[1:]=[[int(h[z:z+2],16) for z in(1,3,5)]+[255] for h in C]
            with rasterio.open(f"{out}/{v}-{m+1:02d}.webp","w",driver="WEBP",width=W,height=H,count=4,dtype="uint8",LOSSLESS=True) as d: d.write(np.moveaxis(cm[q],2,0))
S={"rain":RAIN,"temp":TEMP,"rh":RH,"wind":WIND}
# the climate of every checked place
def places(ev):
    P=sorted({(e["lat"],e["lon"],e["dem"]) for e in ev if e["h"] is True and e["dem"] is not None}); a=np.array(P,float); o=[]
    for m in range(12): o.append(fix(m,points(m,a[:,0],a[:,1]),a[:,0],a[:,1],np.maximum(a[:,2],0)))
    return {p:{v:[float(o[m][v][i]) for m in range(12)] for v in o[0]} for i,p in enumerate(P)}
def squares(ev,CL):
    D=collections.defaultdict(list); [D[(math.floor(e["lon"]*10+1e-9),math.floor(e["lat"]*10+1e-9))].append(e) for e in ev]; R=[]
    for (x,y),L in D.items():
        q=[CL[p] for p in {(e["lat"],e["lon"],e["dem"]) for e in L} if p in CL and not any(z!=z for v in CL[p].values() for z in v)]; R.append((x,y,L,{v:[float(np.mean([z[v][m] for z in q])) for m in range(12)] for v in q[0]} if q else None))
    return R
VV=("pr","tas","rh","wind"); r5=lambda q:int(round(q/5)*5)
row=lambda Q:{"pr":[r5(np.mean([q["pr"][m] for q in Q])) for m in range(12)],"tas":[round(float(np.mean([q["tas"][m] for q in Q])),1) for m in range(12)],"rh":[int(round(np.mean([q["rh"][m] for q in Q]))) for m in range(12)],"wind":[round(float(np.mean([q["wind"][m] for q in Q])),1) for m in range(12)]}
if CC=="ALL":
    O=[]; dots=set()
    for g in RG:
        if g["cc"] not in evs or not evs[g["cc"]]: continue
        R=squares(evs[g["cc"]],places(evs[g["cc"]])); Q=[r[3] for r in R if r[3]]; dots|={(math.floor(r[0]/5),math.floor(r[1]/5)) for r in R}
        if Q: O.append({"cc":g["cc"],"slug":g["slug"],"ja":g["ja"],"en":g["en"],"places":len(R),"species":len({e["n"] for e in evs[g["cc"]]}),"times":len(evs[g["cc"]]),"n":len(Q),"el":[int(q) for q in np.percentile([e["dem"] for e in evs[g["cc"]] if e["dem"] is not None],[10,90])],"at":[round(float(np.median([r[0]/10+.05 for r in R])),2),round(float(np.median([r[1]/10+.05 for r in R])),2)],**row(Q)})
    json.dump(sorted(dots),open(out+"/dots.json","w")); json.dump({"b":b,"w":W,"h":H,"asp":round(asp,4),"s":S,"c":O,"dots":len(dots),"tokyo":[[round(v,1) for v in q] for q in zip(*J("st/tokyo.json"))],"species":len({e["n"] for e in ev})},open(out+"/data.json","w",encoding="utf-8"),ensure_ascii=False,separators=(",",":")); print("ALL",W,H,len(O),round(time.time()-t0),"s"); sys.exit()
CL=places(ev); R=squares(ev,CL); names=sorted({e["n"] for e in ev}); I={q:i for i,q in enumerate(names)}
pl=[f for f in J(NE+"ne_10m_populated_places.json")["features"]]
clean=lambda s:(lambda t:"".join(chr(ord(c)+96) if "ぁ"<=c<="ん" else c for c in t))(re.sub(r"(県|州|郡)$","",re.sub(r"[（(].*?[)）]","",s or "").strip()))
FIX={"Urubamba":"ウルバンバ","Tucano":"トゥカーノ","Coro":"コロ","Coro Coro":"コロコロ","Saint Ann's Bay":"セント・アンズ・ベイ","Porlamar":"ポルラマル","Roatán":"ロアタン"}   # the source has the bird, the mine, the island … in the place of the town
kana=lambda f:FIX.get(f["properties"]["NAME"]) or kana0(f)
kana0=lambda f:clean(f["properties"]["NAME_JA"]) if re.fullmatch(r"[ァ-ヶー・＝=ぁ-ん一-龥々 ]+",clean(f["properties"]["NAME_JA"])) else None
city=[(kana(f) or f["properties"]["NAME"],f["properties"]["NAME"],*f["geometry"]["coordinates"],f["properties"]["SCALERANK"],f["properties"]["ADM0CAP"],f["properties"]["POP_MAX"]) for f in pl if f["properties"]["ISO_A2"] in G["of"]]
if not city: city=[(G["ja"],G["en"],*np.mean([[lo.mean(),la.mean()]],0),9,0,0)]
CI={};PR={}
def near(x,y):
    d,i=min((math.hypot((x-q[2])*math.cos(math.radians(y)),y-q[3])*111.2,i) for i,q in enumerate(city)); a=math.degrees(math.atan2((x-city[i][2])*math.cos(math.radians(y)),y-city[i][3]))%360; return [CI.setdefault(i,len(CI)),None if d<9 else int((a+22.5)//45)%8,int(round(d/5)*5)]
cells=[]
for x,y,L,q in R:
    p=collections.Counter((e["pj"],e["p"]) for e in L).most_common(1)[0][0]; el=sorted(e["el"] for e in L if e["el"] is not None)
    cells.append([x,y,PR.setdefault(p,len(PR)),near(x/10+.05,y/10+.05),[int(round(el[0],-1)),int(round(el[-1],-1))] if el else 0,[[r5(v) for v in q["pr"]]]+[[int(round(v)) for v in q[k]] for k in("tmin","tmax","day","night")]+[[round(v,1) for v in q["wind"]]] if q else 0,sum(([I[k],v] for k,v in sorted(collections.Counter(e["n"] for e in L).items(),key=lambda z:(-z[1],z[0]))),[])])
cells.sort(key=lambda z:-len(z[6]))
B=[]
for a,z in((0,500),(500,1000),(1000,2000),(2000,9000)):
    # by height of the places themselves, one vote per 11 km square and band
    D=collections.defaultdict(dict)
    for (yy,xx,h),v in CL.items():
        if a<=max(0,h)<z and not any(q!=q for w in v.values() for q in w): D[(math.floor(xx*10),math.floor(yy*10))][(yy,xx)]=v
    if len(D)>=3: B.append({"z":[a,z],"n":len(D),**row([{v:[np.mean([q[v][m] for q in P.values()]) for m in range(12)] for v in VV} for P in D.values()])})
# names on the map: towns, then the neighbours
lab=[]; far=lambda x,y,d:all(math.hypot((x-q[2])/(b[2]-b[0])*asp,(y-q[3])/(b[3]-b[1]))>d for q in lab)
for q in sorted([q for q in city if b[0]+.02*(b[2]-b[0])<q[2]<b[2]-.16*(b[2]-b[0]) and b[1]<q[3]<b[3]],key=lambda q:(-q[5],-q[6])):
    if far(q[2],q[3],.03) and len(lab)<45: lab.append([q[0],q[1],round(q[2],2),round(q[3],2),0])
XJ={"Chile":"チリ","Argentina":"アルゼンチン","Uruguay":"ウルグアイ","United States of America":"アメリカ合衆国","Guyane":"フランス領ギアナ"}; RJ={g["en"]:g["ja"] for g in RG}; nbs=[]; nb=collections.defaultdict(list)
for f in adm:
    if f["geometry"] and not own(f):
        nm=f["properties"]["admin"]; nm="French Guiana" if f["properties"]["name"]=="Guyane française" else nm; nb[nm].append(f["geometry"])
for nm,g in nb.items():
    if nm not in RJ and nm not in XJ: continue
    try: M=rasterize([(q,1) for q in g],(H//8,W//8),transform=tfb(*b,W//8,H//8))
    except Exception: continue
    if M.mean()<.03: continue
    i,j=np.nonzero(M); q=np.argmin((i-i.mean())**2+(j-j.mean())**2); x=b[0]+(j[q]+.5)*8/W*(b[2]-b[0]); y=b[3]-(i[q]+.5)*8/H*(b[3]-b[1])
    if .1<(x-b[0])/(b[2]-b[0])<.9 and .03<(y-b[1])/(b[3]-b[1])<.97: nbs.append([RJ.get(nm) or XJ[nm],nm,round(x,2),round(y,2),1])
lab=lab[:4]+nbs+lab[4:]   # the order is the order of who keeps its place
inst=collections.Counter(e["inst"] for e in ev if e.get("inst"))
D={"cc":CC,"slug":G["slug"],"ja":G["ja"],"en":G["en"],"b":b,"w":W,"h":H,"asp":round(asp,4),"s":S,"names":names,"cells":cells,"city":[[city[i][0],city[i][1]] for i in CI],"prov":[list(p) for p in PR],"bands":B,"lab":lab,"times":len(ev),"inst":[k for k,_ in inst.most_common(60)],"tokyo":[[round(v,1) for v in q] for q in zip(*J("st/tokyo.json"))]}
json.dump(D,open(out+"/data.json","w",encoding="utf-8"),ensure_ascii=False,separators=(",",":"))
print(CC,b,W,H,"squares",len(cells),"no climate",sum(not c[5] for c in cells),"species",len(names),"bands",[(q["z"][0],q["n"]) for q in B],"KB",os.path.getsize(out+"/data.json")//1024,sum(os.path.getsize(f"{out}/{f}") for f in os.listdir(out) if f.endswith("webp"))//1024,round(time.time()-t0),"s")
