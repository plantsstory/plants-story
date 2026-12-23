# terrain height at every specimen place (z11), one file per country, kept if there
import glob,json,math,os,time,urllib.request,warnings; warnings.filterwarnings("ignore")
from concurrent.futures import ThreadPoolExecutor
from rasterio.io import MemoryFile
Z=11;n=2**Z;os.makedirs("demp",exist_ok=True);t=time.time()
def go(a):
    k,P=a; u=f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{k[0]}/{k[1]}.png"
    for i in range(5):
        try: b=urllib.request.urlopen(u,timeout=30).read(); break
        except Exception: time.sleep(1+i)
    else: return []
    with MemoryFile(b) as m,m.open() as d: a=d.read()
    return [(f"{la},{lo}",round(float(a[0][y][x])*256+float(a[1][y][x])+float(a[2][y][x])/256-32768)) for la,lo,x,y in P]
for f in sorted(glob.glob("rec/*.json")):
    c=os.path.basename(f)[:-5]; o=f"demp/{c}.json"
    if os.path.exists(o): continue
    T={}
    for la,lo in {(r["lat"],r["lon"]) for r in json.load(open(f,encoding="utf-8")) if (r["unc"] or 0)<=5000}:
        x=(lo+180)/360*n; y=(1-math.asinh(math.tan(math.radians(la)))/math.pi)/2*n; T.setdefault((int(x),int(y)),[]).append((la,lo,int(x%1*256),int(y%1*256)))
    with ThreadPoolExecutor(12) as ex: D=dict(q for r in ex.map(go,T.items()) for q in r)
    json.dump(D,open(o,"w")); print(c,len(T),"tiles",len(D),round(time.time()-t),flush=True)
