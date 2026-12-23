# the official stations (normals 1991-2020, WMO/NCEI; national normals of the World Weather Information Service where that table has none)
# and how far the computed climate is from them; leave-one-out test of a correction from the stations around
import csv,json,math,os,sys,numpy as np,rasterio
es=lambda t:6.112*np.exp(17.62*t/(243.12+t))
def stations():
    D=json.load(open("st/dem.json")); S={}
    for v,f in (("pr","PRCP"),("tasmax","TMAX"),("tasmin","TMIN"),("tas","TAVG"),("vp","MNVP")):
        for r in csv.reader(open(f"st/wmo_normals_9120_{f}.csv",encoding="utf-8",errors="replace")):
            r=[x.strip() for x in r]
            try: k=f"{float(r[4])},{float(r[5])}"; la,lo,el=map(float,r[4:7]); z=[float(x) if x and abs(float(x))<9000 and float(x)!=-99.9 else None for x in r[9:21]]
            except Exception: continue
            if r[1] in("3","4") and -30<=la<=23.5 and -117<=lo<=-34.5 and k in D and abs(D[k]-el)<=200 and None not in z: S.setdefault((r[7],r[8],r[2]),{"la":la,"lo":lo,"el":D[k],"src":"NCEI","c":r[7],"n":r[8]})[v]=z
    S=list(S.values()); n0=len(S)
    for w in json.load(open("st/wmo.json",encoding="utf-8")):
        k=f"{w['la']},{w['lo']}"; q={"la":w["la"],"lo":w["lo"],"el":D.get(k),"src":"WMO","c":w["c"],"n":w["n"]}
        if q["el"] is None: continue
        for a,b in(("tmax","tasmax"),("tmin","tasmin"),("pr","pr")):
            z=w[a]
            if len(z)==12 and None not in z and (a!="pr" or w["unit"] in("mm",None)) and not any(b in s and math.hypot(s["la"]-w["la"],s["lo"]-w["lo"])<.25 for s in S[:n0]): q[b]=z
        if any(v in q for v in("tasmax","pr")): S.append(q)
    return S
def ch(v,m):
    with rasterio.open(f"che/{v}_{m:02d}.tif") as d: a=d.read(1); T=d.transform; return a,d.nodata,d.scales[0],d.offsets[0],T
def at(g,la,lo):
    a,nd,s,o,T=g; i=int((la-T.f)/T.e); j=int((lo-T.c)/T.a); 
    if not(0<=i<a.shape[0] and 0<=j<a.shape[1]) or a[i,j]==nd: return math.nan
    return float(a[i,j])*s+o
def tc(v,m,P="19912020"):
    with rasterio.open(f"tc/TerraClimate_{P}_{v}.nc") as d:
        w=rasterio.windows.from_bounds(-118,-34,-34,24,d.transform).round_offsets().round_lengths(); a=d.read(m,window=w).astype("float32"); a[a==d.nodata]=np.nan; T=d.window_transform(w); return a*d.scales[m-1]+d.offsets[m-1],(T.c,T.f,T.a)
def bil(g,la,lo):
    A,(c,f,s)=g; x=(lo-c)/s-.5; y=(f-la)/s-.5; i=int(math.floor(y)); j=int(math.floor(x)); q=A[max(i,0):i+2,max(j,0):j+2]
    if q.shape!=(2,2): return math.nan
    q=q.ravel(); w=np.array([(1-(y-i))*(1-(x-j)),(1-(y-i))*(x-j),(y-i)*(1-(x-j)),(y-i)*(x-j)]); z=~np.isnan(q); return float((q[z]*w[z]).sum()/w[z].sum()) if w[z].sum()>.2 else math.nan
if __name__=="__main__":
    S=stations(); M=list(map(int,sys.argv[1].split(","))); print(len(S),{v:sum(v in q for q in S) for v in("tasmax","tasmin","tas","pr","vp")})
    R={v:[] for v in("tasmax","tasmin","tas","pr","rh")}
    for m in M:
        G={v:ch(v,m) for v in("tasmax","tasmin","tas","pr")}; vp,tx,tn=tc("vap",m),tc("tmax",m),tc("tmin",m); rh=(np.minimum(100,1000*vp[0]/es((tx[0]+tn[0])/2)),vp[1])
        for q in S:
            for v in G:
                if v in q:
                    o,x=q[v][m-1],at(G[v],q["la"],q["lo"])
                    if x==x: R[v].append((m,q["la"],q["lo"],q["el"],o,x))
            if "vp" in q and "tas" in q:
                o=100*q["vp"][m-1]/float(es(q["tas"][m-1])); x=bil(rh,q["la"],q["lo"])
                if 25<o<100 and x==x: R["rh"].append((m,q["la"],q["lo"],q["el"],o,x))
    for v,z in R.items():
        z=np.array(z)
        if len(z)<20: continue
        f=(lambda a:np.log(np.maximum(a,0)+15)) if v=="pr" else (lambda a:a); r=f(z[:,4])-f(z[:,5]); med=np.median(r); mad=np.median(np.abs(r-med)); good=np.abs(r-med)<6*mad+(.2 if v=="pr" else .5)
        e=lambda p:(np.mean(p[good]-z[good,4]),np.mean(np.abs(p[good]-z[good,4])))
        print(v,len(z),"kept",good.sum(),"raw bias %.2f abs %.2f"%e(z[:,5]),end=" | "); back=(lambda y:np.maximum(np.exp(y)-15,0)) if v=="pr" else (lambda y:y)
        print("constant bias %.2f abs %.2f"%e(back(f(z[:,5])+np.mean(r[good]))))
        best=[]
        for L in(100,200,400,800):
            for H in(400,1000,4000):
                for k in(.3,1,3):
                    p=np.full(len(z),np.nan)
                    for m in set(z[:,0]):
                        I=np.where(z[:,0]==m)[0]; q=z[I]; d=np.hypot((q[:,1:2]-q[:,1]),(q[:,2:3]-q[:,2])*np.cos(np.radians(q[:,1:2])))*111.2; w=np.exp(-d**2/2/L**2-(q[:,3:4]-q[:,3])**2/2/H**2)*good[I][None,:]; w[d<3]=0
                        b=np.mean(r[I][good[I]]); p[I]=(w@r[I]+k*b)/(w.sum(1)+k)
                    best.append((*e(back(f(z[:,5])+p)),L,H,k))
        best.sort(key=lambda x:x[1]); [print("   L %d H %d k %.1f bias %.2f abs %.2f"%(x[2],x[3],x[4],x[0],x[1])) for x in best[:2]+best[-1:]]
