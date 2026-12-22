"""Build the prototype outputs from clean.csv:
- grid cells (0.5 deg) per species, specimen vs observation
- elevation ranges from specimen labels
- accuracy metrics
- PNG map (all species) + Leaflet HTML prototype (cells only, no exact points)
"""
import csv, json, math, statistics, warnings
from collections import defaultdict
from pathlib import Path
warnings.filterwarnings("ignore")
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager
import geopandas as gpd

BASE = Path(__file__).resolve().parent.parent
OUT = BASE / "out"
OUT.mkdir(exist_ok=True)
for f in font_manager.findSystemFonts():
    if "wqy-zenhei" in f:
        font_manager.fontManager.addfont(f)
plt.rcParams["font.family"] = "WenQuanYi Zen Hei"

GRID = 0.5
ORDER = ["crystallinum", "warocqueanum", "veitchii", "forgetii", "carlablackiae"]
rows = list(csv.DictReader(open(BASE / "clean.csv")))

def cell(lat, lon):
    return (math.floor(lat / GRID) * GRID, math.floor(lon / GRID) * GRID)

res = {}
for sp in ORDER:
    rs = [r for r in rows if r["species"] == sp]
    kept = [r for r in rs if not r["exclude"]]
    events = {}
    for r in kept:
        # an event counts as a specimen if any of its records is a preserved specimen
        if r["event"] not in events or r["basis"] == "PRESERVED_SPECIMEN":
            if r["event"] in events and events[r["event"]]["basis"] == "PRESERVED_SPECIMEN":
                continue
            events[r["event"]] = r
    spec_cells, obs_cells = defaultdict(set), defaultdict(set)
    years = defaultdict(list)
    for e, r in events.items():
        c = cell(float(r["lat"]), float(r["lon"]))
        (spec_cells if r["basis"] == "PRESERVED_SPECIMEN" else obs_cells)[c].add(e)
        if r["year"]:
            years[c].append(int(r["year"]))
    # elevation from specimen labels, one value per collection event
    elev = []
    for e, r in events.items():
        if r["basis"] == "PRESERVED_SPECIMEN" and r["elev"]:
            v = float(r["elev"])
            if v > 0:
                elev.append(v)
    elev.sort()
    # observation cells that touch (same or neighbouring) a specimen cell
    def near(c):
        return any((c[0] + dy * GRID, c[1] + dx * GRID) in spec_cells
                   for dy in (-1, 0, 1) for dx in (-1, 0, 1))
    obs_only = [c for c in obs_cells if c not in spec_cells]
    obs_agree = sum(1 for c in obs_cells if near(c))
    # countries check: raw records with usable coordinates (not cultivated, not centroid)
    reasons = defaultdict(int)
    for r in rs:
        if r["exclude"]:
            reasons[r["exclude"].split("(")[0]] += 1
    res[sp] = {
        "records": len(rs), "kept_records": len(kept), "excluded": dict(reasons),
        "specimen_events": sum(len(v) for v in spec_cells.values()),
        "observation_events": sum(len(v) for v in obs_cells.values()),
        "specimen_cells": len(spec_cells), "observation_cells": len(obs_cells),
        "observation_cells_near_specimen": obs_agree,
        "observation_only_cells_far": [list(c) for c in obs_cells if not near(c)],
        "elev_label_n": len(elev),
        "elev_label_range": [elev[0], elev[-1]] if elev else None,
        "elev_label_mid80": [elev[int(len(elev) * 0.1)], elev[min(len(elev) - 1, int(len(elev) * 0.9))]] if len(elev) >= 5 else None,
        "years": [min(sum(years.values(), [])), max(sum(years.values(), []))] if years else None,
        "cells": [{"lat": c[0], "lon": c[1], "kind": "specimen",
                   "years": [min(years[c]), max(years[c])] if years[c] else None}
                  for c in spec_cells] +
                 [{"lat": c[0], "lon": c[1], "kind": "observation",
                   "years": [min(years[c]), max(years[c])] if years[c] else None}
                  for c in obs_only],
    }

(OUT / "summary.json").write_text(json.dumps(res, ensure_ascii=False, indent=1))

# ---------- PNG ----------
world = gpd.read_file(gpd.datasets.get_path("naturalearth_lowres"))
from global_land_mask import globe
import numpy as np
from matplotlib.colors import ListedColormap
LATS = np.linspace(10.0, 2.5, 600)
LONS = np.linspace(-80.5, -72.0, 680)
LG, AG = np.meshgrid(LONS, LATS)
LAND = globe.is_land(AG, LG).astype(float)
fig, axs = plt.subplots(2, 3, figsize=(15, 11.4), dpi=130)
axes = axs.flatten()
xmin, xmax, ymin, ymax = -80.5, -72.0, 2.5, 10.0
elev_vals = {}
for sp in ORDER:
    vals = []
    ev = {}
    for r in rows:
        if r["species"] == sp and not r["exclude"] and r["basis"] == "PRESERVED_SPECIMEN" and r["elev"]:
            ev.setdefault(r["event"], float(r["elev"]))
    elev_vals[sp] = sorted(v for v in ev.values() if v > 0)
for ax, sp in zip(axes, ORDER):
    ax.imshow(LAND, extent=[-80.5, -72.0, 2.5, 10.0], cmap=ListedColormap(["#dfeaf2", "#f3efe6"]),
              interpolation="nearest", zorder=0)
    world.boundary.plot(ax=ax, color="#b0a89a", linewidth=0.6, linestyle=(0, (3, 2)), zorder=1)
    for c in res[sp]["cells"]:
        col = "#2f6b3a" if c["kind"] == "specimen" else "#a9c9a4"
        ax.add_patch(plt.Rectangle((c["lon"], c["lat"]), GRID, GRID, facecolor=col,
                                   edgecolor="white", linewidth=0.6))
    ax.set_xlim(xmin, xmax); ax.set_ylim(ymin, ymax)
    ax.set_aspect("equal"); ax.set_xticks([]); ax.set_yticks([])
    r = res[sp]
    er = r["elev_label_range"]
    lines = [f"標本 {r['specimen_events']}地点（{r['specimen_cells']}マス）"]
    if er:
        lines.append(f"標高 {int(er[0])} m" if er[0] == er[1] else f"標高 {int(er[0])}〜{int(er[1])} m")
    if r["years"]:
        y = r["years"]
        lines.append(f"採取年 {y[0]}" if y[0] == y[1] else f"採取年 {y[0]}〜{y[1]}")
    ax.set_title(f"Anthurium {sp}", fontsize=17, style="italic", pad=8)
    ax.set_xlabel("\n".join(lines), fontsize=14, labelpad=8)
    ax.text(-80.2, 8.0, "パナマ", fontsize=11, color="#777")
    ax.text(-74.2, 3.0, "コロンビア", fontsize=11, color="#777")
# 6th panel: elevation ranges from specimen labels
ax = axes[5]
for i, sp in enumerate(ORDER):
    v = elev_vals[sp]
    yy = len(ORDER) - 1 - i
    if v:
        ax.plot([v[0], v[-1]], [yy, yy], color="#2f6b3a", lw=6, alpha=0.35, solid_capstyle="round")
        ax.scatter(v, [yy] * len(v), s=30, color="#2f6b3a", zorder=3)
ax.set_yticks(range(len(ORDER)))
ax.set_yticklabels([sp for sp in reversed(ORDER)], fontsize=12, style="italic")
ax.set_xlim(0, 3500)
ax.set_xlabel("標本ラベルの標高（m）　点＝採取1回", fontsize=13)
ax.set_title("見つかった高さの幅", fontsize=16, pad=8)
ax.grid(axis="x", color="#ddd"); ax.set_axisbelow(True)
for sp_ in ("top", "right"):
    ax.spines[sp_].set_visible(False)
fig.suptitle("原種の採取地のおおまかな地図（試作）\n0.5°マス＝約55km四方　濃い緑：標本あり　薄い緑：観察記録だけ", fontsize=18)
fig.text(0.5, 0.012, "出典：GBIF.org（各国の標本館・iNaturalist ほか。CC0 / CC BY / CC BY-NC）、分布の国：Kew POWO。栽培株・国の中心点・誤差10km超などを除外。本番には未公開。",
         ha="center", fontsize=11, color="#555")
plt.tight_layout(rect=[0, 0.025, 1, 0.965])
fig.savefig(OUT / "map_5species.png")

# ---------- HTML prototype (cells only, never exact points) ----------
cells_js = {sp: res[sp]["cells"] for sp in ORDER}
info_js = {sp: {k: res[sp][k] for k in ("specimen_events", "specimen_cells", "elev_label_range", "years")} for sp in ORDER}
html = """<!doctype html><html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>原種の採取地マップ（試作）</title>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
<style>body{font-family:system-ui,sans-serif;margin:0;color:#222}
header{padding:12px 16px}h1{font-size:18px;margin:0 0 6px}
.tabs button{border:1px solid #2f6b3a;background:#fff;color:#2f6b3a;border-radius:16px;padding:6px 12px;margin:2px;font-style:italic}
.tabs button.on{background:#2f6b3a;color:#fff}#map{height:60vh}
.info{padding:10px 16px;font-size:14px;line-height:1.7}.note{color:#666;font-size:12px;padding:0 16px 16px}
.lg span{display:inline-block;width:12px;height:12px;margin:0 4px 0 10px;vertical-align:-1px}</style></head><body>
<header><h1>原種の採取地（おおまかなマス目）</h1><div class="tabs" id="tabs"></div></header>
<div id="map"></div>
<div class="info" id="info"></div>
<div class="note"><span class="lg"><span style="background:#2f6b3a"></span>標本あり<span style="background:#a9c9a4"></span>観察記録だけ</span><br>
マスは約55km四方。正確な地点は載せていません。地点はその年に見つかった場所です。<br>
出典：GBIF.org（各国の標本館・iNaturalist ほか）。栽培株や位置の誤差が大きい記録は除いています。</div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
const CELLS=__CELLS__, INFO=__INFO__, G=0.5;
const map=L.map('map',{scrollWheelZoom:false}).setView([6,-76],6);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:8,attribution:'&copy; OpenStreetMap contributors'}).addTo(map);
let layer=L.layerGroup().addTo(map);
function show(sp){layer.clearLayers();
 document.querySelectorAll('.tabs button').forEach(b=>b.classList.toggle('on',b.dataset.sp===sp));
 const pts=[];
 CELLS[sp].forEach(c=>{const b=[[c.lat,c.lon],[c.lat+G,c.lon+G]];pts.push(...b);
  L.rectangle(b,{color:'#fff',weight:1,fillColor:c.kind==='specimen'?'#2f6b3a':'#a9c9a4',fillOpacity:.85})
   .bindPopup(c.years?('採取年 '+(c.years[0]===c.years[1]?c.years[0]:c.years[0]+'〜'+c.years[1])):'採取年 不明').addTo(layer);});
 if(pts.length)map.fitBounds(pts,{padding:[30,30],maxZoom:7});
 const i=INFO[sp],e=i.elev_label_range,y=i.years;
 document.getElementById('info').innerHTML='<b><i>Anthurium '+sp+'</i></b><br>標本 '+i.specimen_events+'地点（'+i.specimen_cells+'マス）'+
  (e?'<br>標本ラベルの標高 '+(e[0]===e[1]?e[0]:e[0]+'〜'+e[1])+' m':'')+(y?'<br>採取年 '+(y[0]===y[1]?y[0]:y[0]+'〜'+y[1]):'');}
const tabs=document.getElementById('tabs');
Object.keys(CELLS).forEach(sp=>{const b=document.createElement('button');b.textContent=sp;b.dataset.sp=sp;b.onclick=()=>show(sp);tabs.appendChild(b);});
show(Object.keys(CELLS)[0]);
</script></body></html>"""
html = html.replace("__CELLS__", json.dumps(cells_js)).replace("__INFO__", json.dumps(info_js))
(OUT / "map_prototype.html").write_text(html)
