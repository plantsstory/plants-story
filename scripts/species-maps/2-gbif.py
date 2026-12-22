import json, urllib.request, urllib.parse, time
from concurrent.futures import ThreadPoolExecutor
def get(u):
    for i in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "species-map"}), timeout=40) as r: return json.load(r)
        except Exception: time.sleep(1.5 * (i + 1))
    raise RuntimeError(u)
def one(s):
    out, off = [], 0
    while True:
        q = urllib.parse.urlencode({"taxonKey": s["key"], "hasCoordinate": "true", "basisOfRecord": "PRESERVED_SPECIMEN", "limit": 300, "offset": off})
        d = get("https://api.gbif.org/v1/occurrence/search?" + q)
        for r in d["results"]:
            out.append({"id": s["id"], "key": r["key"], "lat": r["decimalLatitude"], "lon": r["decimalLongitude"], "unc": r.get("coordinateUncertaintyInMeters"), "year": r.get("year"), "cc": r.get("countryCode"), "state": r.get("stateProvince"), "label": r.get("elevation"), "inst": r.get("institutionCode"), "license": r.get("license"), "ds": r.get("datasetKey"), "dsn": r.get("datasetName"), "issues": r.get("issues"), "loc": " ".join(str(r.get(k) or "") for k in ("locality", "verbatimLocality", "occurrenceRemarks", "habitat")), "em": r.get("establishmentMeans") or r.get("degreeOfEstablishment"), "rec": r.get("recordedBy"), "num": r.get("recordNumber"), "type": r.get("typeStatus")})
        off += 300
        if d.get("endOfRecords") or off > 20000: return s, d["count"], out
S = json.load(open("species.json", encoding="utf-8")); R = []
with ThreadPoolExecutor(4) as ex:
    for s, n, o in ex.map(one, S): R += o; print(s["name"], n, len(o))
json.dump(R, open("rec.json", "w", encoding="utf-8"), ensure_ascii=False); print("total", len(R))
