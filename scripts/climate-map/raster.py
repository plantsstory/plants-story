# the colour of each month (8 classes) as small palette pictures, and one shaded relief that is multiplied over them
import json, math, sys, numpy as np, rasterio
from rasterio.features import rasterize
from rasterio.transform import from_bounds
from rasterio.drivers import raster_driver_extensions
b=json.load(open("w_pr_01.npy.json"))["b"]; W,H=1116,1206
T=from_bounds(b[0],b[1],b[2],b[3],W,H)
land=[f["geometry"] for n in ("ne_10m_land","ne_10m_minor_islands") for f in json.load(open(sys.argv[1]+n+".json",encoding="utf-8"))["features"]]
L=rasterize([(g,1) for g in land],(H,W),transform=T,all_touched=True)
def bil(a,x,y):
    x=np.clip(x,0,a.shape[1]-1.001); y=np.clip(y,0,a.shape[0]-1.001); i=x.astype(int); j=y.astype(int); fx=x-i; fy=y-j
    return a[j,i]*(1-fx)*(1-fy)+a[j,i+1]*fx*(1-fy)+a[j+1,i]*(1-fx)*fy+a[j+1,i+1]*fx*fy
X,Y=np.meshgrid(np.arange(W)+.5,np.arange(H)+.5)
RAIN=([25,50,100,200,300,400,600],["#F3EBD6","#DDE6DC","#BBD5DA","#8FBCCB","#5F9DB6","#3A7C9C","#235C7D","#143C5A"])
TEMP=([5,10,14,18,22,24,26],["#EEF1EE","#F6EBCB","#F3D9A2","#EBBD78","#DE9A53","#C97438","#A65026","#7A3117"])
for v,(B,C) in (("pr",RAIN),("tas",TEMP)):
    cm={0:(0,0,0,0)}; cm.update({i+1:tuple(int(c[k:k+2],16) for k in (1,3,5))+(255,) for i,c in enumerate(C)})
    for m in range(1,13):
        a=np.load(f"w_{v}_{m:02d}.npy"); q=np.digitize(bil(a,X*a.shape[1]/W-.5,Y*a.shape[0]/H-.5),B)+1; q=np.where(L==1,q,0).astype("uint8")
        with rasterio.open(f"img/{v}-{m:02d}.png","w",driver="PNG",width=W,height=H,count=1,dtype="uint8",nodata=0,ZLEVEL=9) as d: d.write(q,1); d.write_colormap(1,cm)
A=np.load("dem_merc.npy"); M=json.load(open("dem_merc.json")); n=2**M["z"]*256
lon=b[0]+(b[2]-b[0])*X/W; lat=b[3]-(b[3]-b[1])*Y/H
E=bil(np.maximum(A,0),(lon+180)/360*n-M["x0"]*256-.5,(1-np.arcsinh(np.tan(np.radians(lat)))/math.pi)/2*n-M["y0"]*256-.5)
px=(b[2]-b[0])/W*111320; gx=np.gradient(E,axis=1)/px; gy=np.gradient(E,axis=0)/px
s=np.clip(1-(gx+gy)*1.5,.55,1.0); s=np.where(L==1,s,1.0)
with rasterio.open("img/relief.webp","w",driver="WEBP",width=W,height=H,count=3,dtype="uint8",QUALITY=72) as d:
    for k in (1,2,3): d.write((s*255).astype("uint8"),k)
json.dump({"b":b,"rain":RAIN,"temp":TEMP,"size":[W,H]},open("meta.json","w"))
