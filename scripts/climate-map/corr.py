# the correction fields: official stations minus CHELSA, spread over 0.25 degree squares at 11 heights (Gauss 200 km, 800 m; without stations near,
# the mean of the whole region). corr.npz: d[var][month, height, lat, lon]
import numpy as np,json,sys
import cal
L,H,k=200.,800.,1.; S=cal.stations(); ZL=np.arange(0,5501,550.); LA=np.arange(24.25,-30.6,-.25); LO=np.arange(-118.25,-33.6,.25); f=lambda a:np.log(np.maximum(a,0)+15); out={}; info={}
for v in("tasmax","tasmin","tas","pr"):
    F=np.zeros((12,len(ZL),len(LA),len(LO)),"float32"); E=[]
    for m in range(1,13):
        G=cal.ch(v,m); z=np.array([(q["la"],q["lo"],q["el"],q[v][m-1],cal.at(G,q["la"],q["lo"])) for q in S if v in q]); z=z[~np.isnan(z[:,4])]
        r=(f(z[:,3])-f(z[:,4])) if v=="pr" else z[:,3]-z[:,4]; md=np.median(r); mad=np.median(np.abs(r-md)); g=np.abs(r-md)<6*mad+(.2 if v=="pr" else .5); z,r=z[g],r[g]; b=r.mean()
        c=np.cos(np.radians(LA)); dx=(LO[None,:,None]-z[None,None,:,1])*111.2*c[:,None,None]; dy=(LA[:,None,None]-z[None,None,:,0])*111.2; W=np.exp(-(dx**2+dy**2)/2/L**2)
        for i,h in enumerate(ZL): w=W*np.exp(-(h-z[:,2])**2/2/H**2); F[m-1,i]=(w@r+k*b)/(w.sum(-1)+k)
        # leave one out, for the numbers we state
        d=np.hypot(z[:,1:2]-z[:,1],0)*111.2*np.cos(np.radians(z[:,0:1])); d=np.hypot(d,(z[:,0:1]-z[:,0])*111.2); w=np.exp(-d**2/2/L**2-(z[:,2:3]-z[:,2])**2/2/H**2); w[d<3]=0; p=(w@r+k*b)/(w.sum(1)+k)
        q=np.maximum(np.exp(f(z[:,4])+p)-15,0) if v=="pr" else z[:,4]+p; E.append((len(z),(z[:,4]-z[:,3]).mean(),np.abs(z[:,4]-z[:,3]).mean(),(q-z[:,3]).mean(),np.abs(q-z[:,3]).mean(),z[:,3].mean()))
    out[v]=F; e=np.array(E); info[v]=[round(float(x),2) for x in e.mean(0)]; print(v,"stations %d | before: bias %.2f abs %.2f | after (each station left out): bias %.2f abs %.2f | mean %.1f"%tuple(e.mean(0)),flush=True)
np.savez("corr.npz",ZL=ZL,LA=LA,LO=LO,**out); json.dump(info,open("corr.json","w"))
