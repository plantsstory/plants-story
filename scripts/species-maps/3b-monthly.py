# the 12 months at each checked place: points2.json -> m_<var>_<mm>.json {"lat,lon": value}; files already made are skipped
import json, os, sys, time
from concurrent.futures import ThreadPoolExecutor
os.environ.update(GDAL_HTTP_MAX_RETRY="5", GDAL_HTTP_RETRY_DELAY="2", GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif", GDAL_HTTP_MERGE_CONSECUTIVE_RANGES="YES")
import rasterio
P = sorted({(e["lat"], e["lon"]) for e in json.load(open("points2.json", encoding="utf-8")) if e["q"] != "doubt" and e["h"] is True and e.get("bio1") is not None}, key=lambda p: (round(p[0]), round(p[1]), p))
t0 = time.time()
def one(a):
    v, m = a; f = f"m_{v}_{m:02d}.json"
    if os.path.exists(f): return f + " kept"
    u = f"/vsicurl/https://os.zhdk.cloud.switch.ch/chelsav2/GLOBAL/climatologies/1981-2010/{v}/CHELSA_{v}_{m:02d}_1981-2010_V.2.1.tif"
    with rasterio.open(u) as s:
        o = {f"{la},{lo}": (None if x[0] == s.nodata else round(float(x[0]) * s.scales[0] + s.offsets[0], 2)) for (la, lo), x in zip(P, s.sample([(b, a) for a, b in P]))}
        meta = f"{s.scales[0]} {s.offsets[0]} {s.nodata} {s.dtypes[0]} {s.units[0]}"
    json.dump(o, open(f + ".tmp", "w")); os.replace(f + ".tmp", f)
    return f"{f} {len(o)} {meta} {time.time() - t0:.0f}s"
jobs = [(v, m) for m in range(1, 13) for v in ("pr", "tas", "tasmin", "tasmax")]
with ThreadPoolExecutor(10) as ex:
    for r in ex.map(one, jobs): print(r, flush=True)
