import csv,math,numpy as np,rasterio
S={}
for v,f in (("tas","TAVG"),("tmin","TMIN"),("tmax","TMAX"),("vp","MNVP"),("pr","PRCP")):
    for r in csv.reader(open(f"st/wmo_normals_9120_{f}.csv",encoding="utf-8",errors="replace")):
        r=[x.strip() for x in r]
        try: la,lo,el=map(float,r[4:7]); z=[float(x) if x and abs(float(x))<9000 and float(x)!=-99.9 else None for x in r[9:21]]
        except Exception: continue
        if r[1] in("3","4") and -33.5<=la<=23.5 and -117<=lo<=-34.5: S.setdefault((r[7],r[8]),{"la":la,"lo":lo,"el":el})[v]=z
es=lambda t:6.112*math.exp(17.62*t/(243.12+t))
with rasterio.open("che/hurs_01.tif") as d: a=d.read(1).astype(float)*d.scales[0]; T=d.transform
L=[]
for k,q in S.items():
    if q.get("vp") and q["vp"][0] and q.get("tas") and q["tas"][0] is not None:
        t=q["tas"][0]; r=100*q["vp"][0]/es(t); i=int((q["la"]-T.f)/T.e); j=int((q["lo"]-T.c)/T.a); L.append((k,round(q["la"],1),round(t,1),q["vp"][0],round(r),round(a[i,j]),q["pr"][0] if q.get("pr") else None))
L.sort(key=lambda x:x[4]); [print(x) for x in L[::6]]
o=np.array([x[4] for x in L]);m=np.array([x[5] for x in L]);print(np.corrcoef(o,m),np.polyfit(m,o,1), "residual abs after fit",np.abs(np.polyval(np.polyfit(m,o,1),m)-o).mean())
