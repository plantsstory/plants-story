# value at each point: python sample.py dem | bio1 ... ; resumes nothing, writes s_<var>.json {"lat,lon": value}
import json, sys, math, os, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
import rasterio
from rasterio.io import MemoryFile
v = sys.argv[1]
P = sorted({(r["lat"], r["lon"]) for r in json.load(open("rec.json", encoding="utf-8")) if (r["unc"] or 0) <= 10000 and (r["lat"] or r["lon"])}, key=lambda p: (round(p[0], 0), round(p[1], 0), p))
out = {}; t0 = time.time()
if v == "dem":
    Z = 11; n = 2 ** Z; T = {}
    for la, lo in P:
        x = (lo + 180) / 360 * n; y = (1 - math.asinh(math.tan(math.radians(la))) / math.pi) / 2 * n
        T.setdefault((int(x), int(y)), []).append((la, lo, int((x % 1) * 256), int((y % 1) * 256)))
    def go(k):
        u = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{k[0]}/{k[1]}.png"
        for i in range(4):
            try: b = urllib.request.urlopen(u, timeout=30).read(); break
            except Exception: time.sleep(1 + i)
        else: return []
        with MemoryFile(b) as m, m.open() as d: a = d.read()
        return [(la, lo, float(a[0][y][x]) * 256 + float(a[1][y][x]) + float(a[2][y][x]) / 256 - 32768) for la, lo, x, y in T[k]]
    with ThreadPoolExecutor(16) as ex:
        for r in ex.map(go, list(T)):
            for la, lo, e in r: out[f"{la},{lo}"] = round(e)
else:
    os.environ.update(GDAL_HTTP_MAX_RETRY="5", GDAL_HTTP_RETRY_DELAY="2", GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif")
    u = f"/vsicurl/https://os.zhdk.cloud.switch.ch/chelsav2/GLOBAL/climatologies/1981-2010/bio/CHELSA_{v}_1981-2010_V.2.1.tif"
    def part(ps):
        with rasterio.open(u) as s:
            return [(p, (None if x[0] == s.nodata else 65535 if x[0] == 65535 else round(float(x[0]) * s.scales[0] + s.offsets[0], 1))) for p, x in zip(ps, s.sample([(b, a) for a, b in ps]))]
    k = 4; c = [P[i::1][len(P) * i // k: len(P) * (i + 1) // k] if i == 0 else P[len(P) * i // k: len(P) * (i + 1) // k] for i in range(k)]
    with ThreadPoolExecutor(k) as ex:
        for r in ex.map(part, c):
            for (la, lo), x in r: out[f"{la},{lo}"] = x
json.dump(out, open(f"s_{v}.json", "w")); print(v, len(P), len(out), round(time.time() - t0), "s")
