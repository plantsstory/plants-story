# airports (NOAA GSOD, 2016-2019 and 2021): mean temperature, dew point and wind by month. ONLY to check our numbers, nothing of it is published
import csv,io,json,math,os,time,urllib.request
from concurrent.futures import ThreadPoolExecutor
def get(u):
    for i in range(4):
        try: return urllib.request.urlopen(urllib.request.Request(u,headers={"User-Agent":"species-map"}),timeout=60).read().decode("utf-8","replace")
        except urllib.error.HTTPError as e:
            if e.code==404: return None
        except Exception: pass
        time.sleep(1+i)
import urllib.error
L=[]
for r in csv.DictReader(io.StringIO(get("https://www.ncei.noaa.gov/pub/data/noaa/isd-history.csv"))):
    try: la,lo,el=float(r["LAT"]),float(r["LON"]),float(r["ELEV(M)"])
    except Exception: continue
    if -28<=la<=23.5 and -112<=lo<=-34.5 and r["END"]>="20200101" and r["BEGIN"]<="20160101" and r["CTRY"]!="US" and r["USAF"]!="999999" and (la or lo): L.append((r["USAF"]+r["WBAN"],r["CTRY"],r["STATION NAME"],la,lo,el))
by={}
for x in L: by.setdefault(x[1],[]).append(x)
P=[x for c in by for x in (by[c] if len(by[c])<=45 else by[c][::math.ceil(len(by[c])/45)])]; print(len(L),len(P),{c:len(v) for c,v in by.items()},flush=True)
Y=(2016,2018,2021); t=time.time()
def go(a):
    s,y=a; x=get(f"https://www.ncei.noaa.gov/data/global-summary-of-the-day/access/{y}/{s[0]}.csv"); o=[[0]*6 for _ in range(12)]
    if x:
        for r in csv.DictReader(io.StringIO(x)):
            try: m=int(r["DATE"][5:7])-1; T,D,W=float(r["TEMP"]),float(r["DEWP"]),float(r["WDSP"]); n=int(r["TEMP_ATTRIBUTES"])
            except Exception: continue
            if n<8: continue
            if T<900 and D<900: o[m][0]+=1;o[m][1]+=(T-32)/1.8;o[m][2]+=(D-32)/1.8
            if W<900: o[m][3]+=1;o[m][4]+=W*.514444
    return s[0],o
A={s[0]:{"c":s[1],"n":s[2],"la":s[3],"lo":s[4],"el":s[5],"m":[[0]*6 for _ in range(12)]} for s in P}
with ThreadPoolExecutor(8) as ex:
    for i,(k,o) in enumerate(ex.map(go,[(s,y) for s in P for y in Y])):
        for m in range(12):
            for j in range(6): A[k]["m"][m][j]+=o[m][j]
        if i%200==0: print(i,round(time.time()-t),flush=True)
json.dump(A,open("st/gsod.json","w")); print("done",round(time.time()-t))
