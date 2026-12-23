import json, urllib.request, urllib.parse, time
from concurrent.futures import ThreadPoolExecutor
def get(off):
    q = urllib.parse.urlencode({"genusKey": 2872218, "country": "EC", "hasCoordinate": "true", "basisOfRecord": "PRESERVED_SPECIMEN", "limit": 300, "offset": off})
    for i in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request("https://api.gbif.org/v1/occurrence/search?" + q, headers={"User-Agent": "species-map"}), timeout=60) as r: return json.load(r)
        except Exception as e: time.sleep(2 * (i + 1))
    raise RuntimeError(off)
t = time.time(); d = get(0); n = d["count"]; print("count", n, flush=True)
R = list(d["results"])
with ThreadPoolExecutor(6) as ex:
    for d in ex.map(get, range(300, n, 300)): R += d["results"]
K = {"key": "key", "species": "species", "sci": "scientificName", "acc": "acceptedScientificName", "rank": "taxonRank", "lat": "decimalLatitude", "lon": "decimalLongitude", "unc": "coordinateUncertaintyInMeters", "year": "year", "month": "month", "cc": "countryCode", "state": "stateProvince", "label": "elevation", "inst": "institutionCode", "license": "license", "issues": "issues", "rec": "recordedBy", "num": "recordNumber", "ds": "datasetKey"}
out = [dict({k: r.get(v) for k, v in K.items()}, em=r.get("establishmentMeans") or r.get("degreeOfEstablishment"), loc=" ".join(str(r.get(k) or "") for k in ("locality", "verbatimLocality", "occurrenceRemarks", "habitat"))) for r in R]
json.dump(out, open("rec.json", "w", encoding="utf-8"), ensure_ascii=False); print(len(out), len({r["key"] for r in out}), round(time.time() - t), "s")
