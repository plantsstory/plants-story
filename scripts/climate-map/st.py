import json,numpy as np
b=json.load(open("w_pr_01.npy.json"))["b"]; J={"Quito":"キト","Guayaquil":"グアヤキル","Cuenca":"クエンカ"}; D=json.load(open("data.json",encoding="utf-8")); D["st"]=[]
for c in sorted(json.load(open("wmo.json")),key=lambda c:list(J).index(c["n"])):
    g=lambda v,m: float(np.load(f"w_{v}_{m:02d}.npy")[int((b[3]-c["la"])/(b[3]-b[1])*804),int((c["lo"]-b[0])/(b[2]-b[0])*744)])
    D["st"].append({"n":J[c["n"]],"o":[[round(r[k],1) for r in c["m"]] for k in range(3)],"m":[[round(g(v,m),1) for m in range(1,13)] for v in ("pr","tasmin","tasmax")]})
json.dump(D,open("data.json","w",encoding="utf-8"),ensure_ascii=False,separators=(",",":"))
