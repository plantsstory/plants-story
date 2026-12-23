import zipfile, io, csv, json, sys, collections
z = zipfile.ZipFile(sys.argv[1]); print([ (i.filename, i.file_size//10**6) for i in z.infolist()])
csv.field_size_limit(10**8)
rd = lambda n: csv.DictReader(io.TextIOWrapper(z.open(n), encoding="utf-8"), delimiter="|", quoting=csv.QUOTE_NONE)
nm = {}
for r in rd("wcvp_names.csv"):
    if r["genus"] == "Anthurium" and r["taxon_status"] == "Accepted" and r["species"]: nm[r["plant_name_id"]] = (r["species"], r["infraspecies"])
R = collections.defaultdict(set)
for r in rd("wcvp_distribution.csv"):
    if r["plant_name_id"] in nm and r.get("introduced", "0") != "1" and r.get("extinct","0") != "1": R[nm[r["plant_name_id"]][0]].add(r["area_code_l3"])
json.dump({k: sorted(v) for k, v in R.items()}, open("range.json", "w")); print(len(nm), len(R), "in Ecuador", sum("ECU" in v for v in R.values()))
