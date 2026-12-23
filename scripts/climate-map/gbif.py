# every Anthurium sheet with a position, one file per country (kept if already there). 6 requests at a time
import json, urllib.request, urllib.parse, time, os, sys
from concurrent.futures import ThreadPoolExecutor
def get(q):
    for i in range(8):
        try:
            with urllib.request.urlopen(urllib.request.Request("https://api.gbif.org/v1/occurrence/search?" + urllib.parse.urlencode(q), headers={"User-Agent": "species-map"}), timeout=90) as r: return json.load(r)
        except Exception: time.sleep(3 * (i + 1))
    raise RuntimeError(str(q))
Q = {"genusKey": 2872218, "hasCoordinate": "true", "basisOfRecord": "PRESERVED_SPECIMEN"}
F = [(x["name"], x["count"]) for x in get({**Q, "limit": 0, "facet": "country", "facetLimit": 200})["facets"][0]["counts"]]
json.dump(F, open("countries.json", "w")); print(F, flush=True)
K = {"key": "key", "species": "species", "lat": "decimalLatitude", "lon": "decimalLongitude", "unc": "coordinateUncertaintyInMeters", "year": "year", "cc": "countryCode", "state": "stateProvince", "label": "elevation", "inst": "institutionCode", "license": "license", "issues": "issues", "rec": "recordedBy", "num": "recordNumber"}
def slim(r): return dict({k: r.get(v) for k, v in K.items()}, em=r.get("establishmentMeans") or r.get("degreeOfEstablishment"), loc=" ".join(str(r.get(k) or "") for k in ("locality", "verbatimLocality", "occurrenceRemarks", "habitat")))
t = time.time(); bio = lambda c, o: [slim(r) for r in get({**Q, "country": c, "limit": 300, "offset": o})["results"]]
with ThreadPoolExecutor(6) as ex:
    for c, n in F:
        f = f"rec/{c}.json"
        if os.path.exists(f): continue
        R = [r for x in ex.map(lambda o: bio(c, o), range(0, n, 300)) for r in x]
        json.dump(R, open(f + ".tmp", "w", encoding="utf-8"), ensure_ascii=False); os.replace(f + ".tmp", f); print(c, n, len(R), round(time.time() - t), flush=True)
print("done", flush=True)
