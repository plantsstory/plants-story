# the elevation of the terrain at each place: python 3-sample.py → s_dem.json {"lat,lon": metres} (Terrain Tiles z11)
import json, math, os, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
import rasterio
from rasterio.io import MemoryFile
P = sorted({(r["lat"], r["lon"]) for r in json.load(open("rec.json", encoding="utf-8")) if (r["unc"] or 0) <= 10000 and (r["lat"] or r["lon"])}, key=lambda p: (round(p[0], 0), round(p[1], 0), p))
out = {}; t0 = time.time()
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
json.dump(out, open("s_dem.json", "w")); print("dem", len(P), len(out), round(time.time() - t0), "s")
