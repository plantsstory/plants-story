# the climate at each checked place: points2.json -> s_bio1|5|6|12.json (the year) and m_<var>_<mm>.json (the 12 months),
# {"lat,lon": value}. CHELSA v2.1 1981-2010 (CC0). Only places whose label elevation agrees with the terrain are read.
# Files already made are skipped, so a stopped run goes on where it was. About 10 minutes.
import json, os, time
from concurrent.futures import ThreadPoolExecutor
os.environ.update(GDAL_HTTP_MAX_RETRY="5", GDAL_HTTP_RETRY_DELAY="2", GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif", GDAL_HTTP_MERGE_CONSECUTIVE_RANGES="YES")
import rasterio
P = sorted({(e["lat"], e["lon"]) for e in json.load(open("points2.json", encoding="utf-8")) if e["q"] != "doubt" and e["h"] is True}, key=lambda p: (round(p[0]), round(p[1]), p))
B = "/vsicurl/https://os.zhdk.cloud.switch.ch/chelsav2/GLOBAL/climatologies/1981-2010/"; t0 = time.time()
def read(f, u, nd):
    if os.path.exists(f): return f + " kept"
    for i in range(4):
        try:
            with rasterio.open(B + u) as s:
                # 65535 is the top of the yearly rain file's scale: kept as it is, 7-json.js writes "or more"
                o = {f"{la},{lo}": (None if x[0] == s.nodata else 65535 if u.startswith("bio/CHELSA_bio12") and x[0] == 65535 else round(float(x[0]) * s.scales[0] + s.offsets[0], nd)) for (la, lo), x in zip(P, s.sample([(b, a) for a, b in P]))}
            break
        except Exception as e:
            if i == 3: raise
            print("again", f, e, flush=True); time.sleep(5 * (i + 1))
    json.dump(o, open(f + ".tmp", "w")); os.replace(f + ".tmp", f)
    return f"{f} {len(o)} {time.time() - t0:.0f}s"
jobs = [(f"s_{v}.json", f"bio/CHELSA_{v}_1981-2010_V.2.1.tif", 1) for v in ("bio1", "bio5", "bio6", "bio12")]
jobs += [(f"m_{v}_{m:02d}.json", f"{v}/CHELSA_{v}_{m:02d}_1981-2010_V.2.1.tif", 2) for m in range(1, 13) for v in ("pr", "tas", "tasmin", "tasmax")]
with ThreadPoolExecutor(10) as ex:
    for r in ex.map(lambda a: read(*a), jobs): print(r, flush=True)
