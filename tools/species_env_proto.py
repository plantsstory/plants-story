"""Prototype (not used by the site): fetch GBIF records for a few Anthurium
species and sample CHELSA V2.1 (CC0) climate + Copernicus DEM elevation
(via Open-Meteo) at each record. Writes data/species-env-proto/out.json.
"""
import json, os, sys, time, urllib.request, urllib.parse
import rasterio

SPECIES = {
    "crystallinum": 2872232, "warocqueanum": 2873559, "veitchii": 2873417,
    "forgetii": 2873656, "carlablackiae": 8041151,
}
CHELSA = "https://os.zhdk.cloud.switch.ch/chelsav2/GLOBAL/climatologies/1981-2010/bio/CHELSA_{v}_1981-2010_V.2.1.tif"
VARS = ["bio1", "bio5", "bio6", "bio12", "bio14", "bio15"]
UA = {"User-Agent": "species-env-prototype"}

def get_json(url, tries=4):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except Exception as e:
            print("retry", url, e, file=sys.stderr)
            time.sleep(3 * (i + 1))
    raise RuntimeError(url)

records = []
for sp, key in SPECIES.items():
    off = 0
    while True:
        q = urllib.parse.urlencode({"taxonKey": key, "hasCoordinate": "true", "limit": 300, "offset": off})
        d = get_json("https://api.gbif.org/v1/occurrence/search?" + q)
        for r in d["results"]:
            records.append({
                "species": sp, "key": r.get("key"), "basis": r.get("basisOfRecord"),
                "lat": r.get("decimalLatitude"), "lon": r.get("decimalLongitude"),
                "unc": r.get("coordinateUncertaintyInMeters"), "year": r.get("year"),
                "cc": r.get("countryCode"), "state": r.get("stateProvince"),
                "elev_label": r.get("elevation"), "inst": r.get("institutionCode"),
                "catalog": r.get("catalogNumber"), "recordedBy": r.get("recordedBy"),
                "typeStatus": r.get("typeStatus"), "license": r.get("license"),
                "dataset": r.get("datasetName"), "issues": r.get("issues"),
                "locality": r.get("locality") or r.get("verbatimLocality"),
                "establishmentMeans": r.get("establishmentMeans"),
            })
        if d.get("endOfRecords"):
            break
        off += 300
    print(sp, "count", d.get("count"), file=sys.stderr)

# DEM elevation (Copernicus GLO-90 through Open-Meteo), 100 points per call
for i in range(0, len(records), 100):
    chunk = records[i:i + 100]
    q = urllib.parse.urlencode({
        "latitude": ",".join(str(r["lat"]) for r in chunk),
        "longitude": ",".join(str(r["lon"]) for r in chunk)})
    try:
        d = get_json("https://api.open-meteo.com/v1/elevation?" + q)
        for r, e in zip(chunk, d["elevation"]):
            r["elev_dem"] = e
    except Exception as e:
        print("dem failed", e, file=sys.stderr)
    time.sleep(1)

meta = {}
for v in VARS:
    url = CHELSA.format(v=v)
    path = "/vsicurl/" + url
    try:
        src = rasterio.open(path)
    except Exception as e:
        print("vsicurl failed, downloading", v, e, file=sys.stderr)
        os.system(f"curl -sSL -o /tmp/{v}.tif '{url}'")
        src = rasterio.open(f"/tmp/{v}.tif")
    meta[v] = {"scales": list(src.scales), "offsets": list(src.offsets),
               "nodata": src.nodata, "dtype": src.dtypes[0], "res": list(src.res),
               "tags": src.tags(), "band_tags": src.tags(1), "url": url}
    vals = list(src.sample([(r["lon"], r["lat"]) for r in records]))
    for r, val in zip(records, vals):
        raw = val[0].item() if hasattr(val[0], "item") else val[0]
        r[v + "_raw"] = raw
    src.close()
    print("sampled", v, file=sys.stderr)

os.makedirs("data/species-env-proto", exist_ok=True)
with open("data/species-env-proto/out.json", "w") as fh:
    json.dump({"generated": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
               "meta": meta, "records": records}, fh, ensure_ascii=False)
print("records", len(records), file=sys.stderr)
