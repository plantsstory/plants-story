# corr.npz (157 MB, this work folder) → a small copy for the maps on the species and places pages: python small.py <repo>/scripts/species-maps/corr.npz
# every fourth square (1 degree), whole numbers: 1/20 ℃, rain (log) 1/200. Checked 12-23 on 617 places: at most 0.08 ℃ and 1.3 % of the rain away
import numpy as np, sys
K=np.load("corr.npz"); o={"ZL":K["ZL"],"LA":K["LA"][::4],"LO":K["LO"][::4]}
for v,n in(("tasmax",20),("tasmin",20),("tas",20),("pr",200)): a=np.round(K[v][:,:,::4,::4]*n); o[v]=a.astype("int8" if abs(a).max()<127 else "int16")
np.savez_compressed(sys.argv[1],**o)
