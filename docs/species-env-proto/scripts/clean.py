"""Clean GBIF records (pipe-separated, transcribed from the GBIF API) for the
species-environment map prototype. Writes clean.csv and a per-species summary.
"""
import csv, json, re, sys, warnings
from pathlib import Path
warnings.filterwarnings("ignore")
import geopandas as gpd
from shapely.geometry import Point

BASE = Path(__file__).resolve().parent.parent
RAW = BASE / "raw"
FIELDS = ["key", "basis", "lat", "lon", "unc", "year", "cc", "state", "elev",
          "inst", "catalog", "recordedBy", "typeStatus", "license", "dataset",
          "issues", "locality"]

# Native countries per Kew POWO / WCVP (checked 2026-12-22), ISO A3 for Natural Earth
NATIVE = {
    "crystallinum": {"COL", "PAN"},
    "warocqueanum": {"COL"},
    "veitchii": {"COL"},
    "forgetii": {"COL"},
    "carlablackiae": {"PAN", "COL"},
}
CULTIVATED = re.compile(
    r"cultiv|greenhouse|invernadero|botanic|jard[ií]n bot|jardin bot|garden|"
    r"ex situ|ex-situ|vivero|nursery|trädgård|tradgard|\bcult\.|arboretum|"
    r"phipps|conservatory", re.I)

URBAN = re.compile(r"\b(carrera|calle|barrio|avenida|urbana)\b", re.I)

world = gpd.read_file(gpd.datasets.get_path("naturalearth_lowres"))
world = world.to_crs(4326)

def country_of(lat, lon):
    p = Point(lon, lat)
    hit = world[world.contains(p)]
    if len(hit):
        return hit.iloc[0]["iso_a3"]
    # coarse 110m outlines miss coastal points: take nearest within ~0.3 deg
    d = world.distance(p)
    i = d.idxmin()
    return world.loc[i, "iso_a3"] if d[i] < 0.3 else "SEA"

def num(x):
    try:
        return float(x)
    except Exception:
        return None

rows = []
for f in sorted(RAW.glob("*.psv")):
    sp = f.stem
    if sp not in NATIVE:
        continue
    for line in f.read_text().splitlines():
        if not line.strip():
            continue
        parts = [p.strip() for p in line.split(" | ")]
        if len(parts) != len(FIELDS):
            print("bad line", sp, line[:80], file=sys.stderr)
            continue
        r = dict(zip(FIELDS, parts))
        r["species"] = sp
        rows.append(r)

out = []
for r in rows:
    lat, lon, unc = num(r["lat"]), num(r["lon"]), num(r["unc"])
    reason = ""
    if lat is None or lon is None:
        reason = "no_coord"
    elif lat == 0 and lon == 0:
        reason = "zero_coord"
    elif r["basis"] == "LIVING_SPECIMEN":
        reason = "living_collection"
    elif CULTIVATED.search(r["locality"] + " " + r["dataset"]):
        reason = "cultivated_text"
    elif unc is not None and unc > 10000:
        reason = "uncertainty_gt_10km"
    elif not r["locality"] and (not r["year"] or r["basis"] == "PRESERVED_SPECIMEN"):
        reason = "no_locality_text"
    elif not r["locality"] and "COUNTRY_COORDINATE_MISMATCH" in r["issues"]:
        reason = "country_mismatch_no_locality"
    elif URBAN.search(r["locality"] + " " + r["dataset"]):
        reason = "urban_address"
    else:
        c = country_of(lat, lon)
        r["iso3"] = c
        if c not in NATIVE[r["species"]]:
            reason = "outside_native_countries(%s)" % c
    r["exclude"] = reason
    out.append(r)

# Manual checks (2026-12-22): label elevation contradicts the locality text
MANUAL = {"4601937497": "label_contradiction", "4601944519": "label_contradiction"}
for r in out:
    if not r["exclude"] and r["key"] in MANUAL:
        r["exclude"] = MANUAL[r["key"]]

# Collection events: same species, ~1 km (0.01 deg) and same year = one event
for r in out:
    if r["exclude"]:
        continue
    r["event"] = "%s|%.2f|%.2f|%s" % (r["species"], float(r["lat"]), float(r["lon"]), r["year"])

# If any copy of the same collection (same species, ~1 km, same year) says it was
# cultivated, drop the other copies too.
cult = {"%s|%.2f|%.2f|%s" % (r["species"], float(r["lat"]), float(r["lon"]), r["year"])
        for r in out if r["exclude"] == "cultivated_text" and num(r["lat"]) is not None}
for r in out:
    if not r["exclude"] and r.get("event") in cult:
        r["exclude"] = "cultivated_other_copy"
        r["event"] = ""

with open(BASE / "clean.csv", "w", newline="") as fh:
    w = csv.DictWriter(fh, fieldnames=["species"] + FIELDS + ["iso3", "exclude", "event"])
    w.writeheader()
    for r in out:
        w.writerow({k: r.get(k, "") for k in w.fieldnames})

summary = {}
for sp in NATIVE:
    rs = [r for r in out if r["species"] == sp]
    kept = [r for r in rs if not r["exclude"]]
    reasons = {}
    for r in rs:
        if r["exclude"]:
            k = r["exclude"].split("(")[0]
            reasons[k] = reasons.get(k, 0) + 1
    ev_spec = {r["event"] for r in kept if r["basis"] == "PRESERVED_SPECIMEN"}
    ev_obs = {r["event"] for r in kept if r["basis"] != "PRESERVED_SPECIMEN"}
    summary[sp] = {
        "records": len(rs), "kept": len(kept), "excluded": reasons,
        "specimen_events": len(ev_spec), "observation_events": len(ev_obs),
        "years": [min((int(r["year"]) for r in kept if r["year"]), default=None),
                  max((int(r["year"]) for r in kept if r["year"]), default=None)],
    }
(BASE / "clean_summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=1))
print(json.dumps(summary, ensure_ascii=False, indent=1))
for r in out:
    if r["exclude"].startswith("outside"):
        print("OUTSIDE", r["species"], r["key"], r["lat"], r["lon"], r["cc"], r["locality"][:50])
