# CHELSA v2.1 1981-2010 (CC0): Ecuador's mainland as 48 windows, and Tokyo at one point from the same data
import os, time, json
from concurrent.futures import ThreadPoolExecutor
os.environ.update(GDAL_HTTP_MAX_RETRY="5", GDAL_HTTP_RETRY_DELAY="2", GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif", GDAL_HTTP_MERGE_CONSECUTIVE_RANGES="YES")
import numpy as np, rasterio
from rasterio.windows import from_bounds
B = "/vsicurl/https://os.zhdk.cloud.switch.ch/chelsav2/GLOBAL/climatologies/1981-2010/"; t0 = time.time(); BB = (-81.3, -5.1, -75.1, 1.6)
def go(a):
    v, m = a; f = f"w_{v}_{m:02d}.npy"
    if os.path.exists(f) and os.path.exists(f + ".json"): return f + " kept"
    for i in range(4):
        try:
            with rasterio.open(B + f"{v}/CHELSA_{v}_{m:02d}_1981-2010_V.2.1.tif") as s:
                w = from_bounds(*BB, s.transform).round_offsets().round_lengths(); d = s.read(1, window=w).astype("float32"); nd = s.nodata
                if nd is not None: d[d == nd] = np.nan
                d = d * s.scales[0] + s.offsets[0]; tk = next(s.sample([(139.75, 35.69)]))[0] * s.scales[0] + s.offsets[0]
                np.save(f, d); json.dump({"b": list(s.window_bounds(w)), "tokyo": float(tk), "shape": d.shape}, open(f + ".json", "w")); return f"{f} {d.shape} {np.nanmin(d):.1f}..{np.nanmax(d):.1f} tokyo {tk:.1f} {time.time()-t0:.0f}s"
        except Exception as e:
            if i == 3: raise
            time.sleep(4 * (i + 1))
with ThreadPoolExecutor(12) as ex:
    for r in ex.map(go, [(v, m) for v in ("pr", "tas", "tasmin", "tasmax") for m in range(1, 13)]): print(r, flush=True)
