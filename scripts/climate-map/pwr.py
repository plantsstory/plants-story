# the NASA grids as arrays: grid(p) → (12 months, lat, lon), lon0/lat0 centres, and cell height
import glob,json,numpy as np
def grid(p):
    C={}
    for f in glob.glob(f"pw/{p}_*.json"):
        for (lo,la,z),v in json.load(open(f)): C[(round(la,3),round(lo,3))]=(z,v)
    La=sorted({k[0] for k in C}); Lo=sorted({k[1] for k in C}); A=np.full((12,len(La),len(Lo)),np.nan); Z=np.full((len(La),len(Lo)),np.nan)
    for (a,o),(z,v) in C.items(): i,j=La.index(a),Lo.index(o); A[:,i,j]=[x if x>-900 else np.nan for x in v]; Z[i,j]=z
    return A,Z,np.array(La),np.array(Lo)
def bil(A,La,Lo,la,lo):
    i=int(np.clip(np.searchsorted(La,la)-1,0,len(La)-2)); j=int(np.clip(np.searchsorted(Lo,lo)-1,0,len(Lo)-2)); y=np.clip((la-La[i])/(La[i+1]-La[i]),0,1); x=np.clip((lo-Lo[j])/(Lo[j+1]-Lo[j]),0,1)
    return A[...,i,j]*(1-y)*(1-x)+A[...,i,j+1]*(1-y)*x+A[...,i+1,j]*y*(1-x)+A[...,i+1,j+1]*y*x
