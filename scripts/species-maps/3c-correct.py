# the climate read by 3b (CHELSA) moved to the official weather stations (12-23, Yuta さん「原種と産地のページも補正して」): the same
# correction as /climate/ (../climate-map/corr.py), from its small copy corr.npz (../climate-map/small.py; within 0.1 ℃ of the full one).
# m_<var>_<mm>.json (as read) -> c_<var>_<mm>.json (moved) and s_bio1|5|6|12.json, the year made from the 12 moved months:
# the mean, the high of the warmest month, the low of the coldest, the rain of all twelve.
import json, os
import numpy as np
K = np.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), "corr.npz")); ZL, LA, LO = K["ZL"], K["LA"], K["LO"]
dem = json.load(open("s_dem.json")); V = ("tasmax", "tasmin", "tas", "pr"); MM = [f"{m:02d}" for m in range(1, 13)]
raw = {v: [json.load(open(f"m_{v}_{m}.json")) for m in MM] for v in V}
P = [k for k in raw["tas"][0] if all(raw[v][m].get(k) is not None for v in V for m in range(12))]   # a place in the sea has no value
la, lo = (np.array([float(k.split(",")[i]) for k in P]) for i in (0, 1)); z = np.array([max(dem[k], 0) for k in P], float)
def tri(A):   # between the squares and the heights of the correction
    s = lambda q, n: np.clip(q, 0, n - 1.001)
    c, y, x = s(z / (ZL[1] - ZL[0]), len(ZL)), s((LA[0] - la) / (LA[0] - LA[1]), len(LA)), s((lo - LO[0]) / (LO[1] - LO[0]), len(LO)); r = 0
    a, i, j = (q.astype(int) for q in (c, y, x)); c, y, x = c - a, y - i, x - j
    for p, u in ((a, 1 - c), (a + 1, c)):
        for q, v in ((i, 1 - y), (i + 1, y)):
            for o, w in ((j, 1 - x), (j + 1, x)): r = r + A[p, q, o] * u * v * w
    return r
out = {}
for v in V:
    a = np.array([[raw[v][m][k] for k in P] for m in range(12)], float); d = np.array([tri(K[v][m]) for m in range(12)])
    out[v] = np.maximum(np.exp(np.log(np.maximum(a, 0) + 15) + d / 200) - 15, 0) if v == "pr" else a + d / 20
    print(v, "moved by", np.round((out[v] - a).mean(), 2), "from", np.round((out[v] - a).min(), 2), "to", np.round((out[v] - a).max(), 2))
W = lambda f, a, nd: json.dump({k: round(float(x), nd) for k, x in zip(P, a)}, open(f, "w"))
for v in V:
    for m in range(12): W(f"c_{v}_{MM[m]}.json", out[v][m], 2)
W("s_bio1.json", out["tas"].mean(0), 1); W("s_bio5.json", out["tasmax"].max(0), 1); W("s_bio6.json", out["tasmin"].min(0), 1); W("s_bio12.json", out["pr"].sum(0), 0)
print("places", len(P), "of", len(raw["tas"][0]))
