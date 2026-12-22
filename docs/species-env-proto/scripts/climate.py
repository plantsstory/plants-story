"""Join the CHELSA/DEM samples (data/species-env-proto/out.json) to the cleaned records (clean.csv) by GBIF key and
summarise per species. One value per collection event. CHELSA raw -> value*0.1 (+ -273.15 for temperatures), read from
the scale/offset in the files. Writes out/climate.json."""
import csv, json, statistics as st
from pathlib import Path
B = Path(__file__).resolve().parent.parent
j = json.loads((B.parent.parent / "data/species-env-proto/out.json").read_text(encoding="utf-8"))
raw = {str(r["key"]): r for r in j["records"]}
V = {"bio1": "年平均気温", "bio5": "最も暑い月の最高", "bio6": "最も寒い月の最低", "bio12": "年降水量", "bio14": "最も雨の少ない月", "elev_dem": "標高(地形)"}
def val(r, v):
    if v == "elev_dem": return r.get("elev_dem")
    m = j["meta"][v]; return r[v + "_raw"] * m["scales"][0] + m["offsets"][0]
def q(a, p):
    a = sorted(a); k = (len(a) - 1) * p; f = int(k); return a[f] + (a[min(f + 1, len(a) - 1)] - a[f]) * (k - f)
ev, missing, gap = {}, [], []
for r in csv.DictReader(open(B / "clean.csv", encoding="utf-8")):
    if r["exclude"]: continue
    x = raw.get(r["key"])
    if not x: missing.append((r["species"], r["key"])); continue
    e = ev.setdefault(r["species"], {}).setdefault(r["event"], {"spec": False, "x": x, "unc": x.get("unc"), "label": x.get("elev_label")})
    if r["basis"] == "PRESERVED_SPECIMEN": e["spec"] = True
    if e["label"] is None: e["label"] = x.get("elev_label")
out = {}
for sp, es in ev.items():
    out[sp] = {}
    for name, sel in (("specimen", [e for e in es.values() if e["spec"]]),
                      # the point is used only when the label elevation agrees with the terrain there (within 300 m, about 1.6 C);
                      # a specimen with no label elevation cannot be checked and is left out
                      ("specimen_checked", [e for e in es.values() if e["spec"] and e["label"] is not None and e["x"].get("elev_dem") is not None and abs(e["x"]["elev_dem"] - e["label"]) <= 300]),
                      ("all", list(es.values()))):
        if not sel: continue
        d = {"n": len(sel)}
        for v in V:
            a = [val(e["x"], v) for e in sel if val(e["x"], v) is not None]
            d[v] = {"min": round(min(a), 1), "p10": round(q(a, .1), 1), "median": round(st.median(a), 1), "p90": round(q(a, .9), 1), "max": round(max(a), 1)}
        g = [abs(e["x"]["elev_dem"] - e["label"]) for e in sel if e["label"] is not None]
        d["label_vs_dem"] = {"n": len(g), "median_abs_m": round(st.median(g)) if g else None, "over_300m": sum(x > 300 for x in g)}
        out[sp][name] = d
(B / "out/climate.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
print("not in the new API pull:", missing)
for sp in out:
    for k, d in out[sp].items():
        print(sp, k, "n", d["n"], "|", " | ".join(f"{V[v]} {d[v]['p10']}–{d[v]['p90']} (中央 {d[v]['median']}, 全 {d[v]['min']}–{d[v]['max']})" for v in V), "|", d["label_vs_dem"])
