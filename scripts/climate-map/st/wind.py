import json,sys,numpy as np; sys.path.insert(0,".")
from cal import *
G=json.load(open("st/gsod.json"))
def rep(n,o,x):
    o,x=np.array(o),np.array(x); g=~np.isnan(x); o,x=o[g],x[g]; print(f"{n:28} n {len(o)} mean obs {o.mean():.2f} ours {x.mean():.2f} abs {np.abs(x-o).mean():.2f} corr {np.corrcoef(o,x)[0,1]:.2f}")
for m in map(int,sys.argv[1].split(",")):
    c,t,r,tm=ch("sfcWind",m),tc("ws",m),None,ch("tas",m); vp,tx,tn=tc("vap",m),tc("tmax",m),tc("tmin",m); rh=(np.minimum(100,1000*vp[0]/es((tx[0]+tn[0])/2)),vp[1])
    q=[(s,s["m"][m-1]) for s in G.values()]
    for nm,sel in(("all",lambda s:True),("coast -150m",lambda s:s["el"]<150),("above 800m",lambda s:s["el"]>800)):
        z=[(s,a) for s,a in q if a[3]>40 and sel(s)]; o=[a[4]/a[3] for s,a in z]
        rep(f"wind CHELSA {nm}",o,[at(c,s["la"],s["lo"]) for s,a in z]); rep(f"wind Terra {nm}",o,[bil(t,s["la"],s["lo"]) for s,a in z])
        z=[(s,a) for s,a in q if a[0]>40 and sel(s)]; o=[100*float(es(a[2]/a[0])/es(a[1]/a[0])) for s,a in z]; rep(f"humidity Terra {nm}",o,[bil(rh,s["la"],s["lo"]) for s,a in z])
