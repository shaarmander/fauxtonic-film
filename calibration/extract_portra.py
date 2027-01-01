"""Reproduce numeric reference measurements from Kodak E-4050 (Jan 2025), page 4.

Usage: python -B extract_portra.py /path/to/e4050.pdf
Dependencies: pymupdf and numpy. The PDF is obtained independently.
"""
import csv,sys,hashlib,math
from pathlib import Path
import numpy as np
import pymupdf

src=Path(sys.argv[1] if len(sys.argv)>1 else 'kodak-ref.pdf')
assert hashlib.sha256(src.read_bytes()).hexdigest()=='70b15171673c5d01505f58ace448995ad72acbe5e401d1966563a61ac0712838'
doc=pymupdf.open(src)
paths=doc[3].get_drawings()
def sample(index):
    pts=[]
    for item in paths[index]['items']:
        typ=item[0]
        v=[np.array(tuple(p)) for p in item[1:]]
        if pts:assert np.max(abs(pts[-1]-v[0]))<0.005
        if typ=='l':
            pts.extend(v)
        elif typ=='c':
            a,b,c,d=v
            for t in np.linspace(0.,1.,129):
                pts.append(a*(1-t)**3+b*3*(1-t)**2*t+c*3*(1-t)*t*t+d*t**3)
        else:raise ValueError(typ)
    x,y=np.asarray(pts).T
    assert np.all(np.diff(x)>-1e-5)
    return x,y

def save(file,headers,rows):
    with Path(file).open('w',newline='',encoding='utf8') as f:
        out=csv.writer(f,lineterminator='\n')
        out.writerow(headers)
        out.writerows(rows)

# Characteristic curves (daylight, Status M). Coordinate limits read from graph frame paths 23–25 and 29.
cx,cy=81.163,287.368
xstep,ystep=(265.626-cx)/5,(cy-102.853)/4
def status(i,log_h):
    x,y=sample(i)
    return round(float(np.interp(log_h,(x-cx)/xstep-4,(cy-y)/ystep,left=np.nan,right=np.nan)),3)
ev=np.arange(-6.5,6.51,.5)
obs=[[round(s,1),round(-1.44+s*math.log10(2),6)]+[status(i,-1.44+s*math.log10(2)) for i in (36,35,34)] for s in ev]
assert np.isfinite(obs).all() and .77<status(36,math.log10(10/400))<.87
save('portra400-tone.csv',['EV_relative_to_logH_ref','log10_lux_s','red_M_OD','green_M_OD','blue_M_OD'],obs)
# MTF (daylight, C-41). Logarithmic scales x=(1,600), y=(1,200) in plot 114.
def mtf(i,f):
    x,y=sample(i)
    return round(float(10**np.interp(np.log10(f),(x-348.42935)*np.log10(600)/203.23612,(511.23102-y)*np.log10(200)/165.80741,left=np.nan,right=np.nan)),1)
resp=[[f]+[mtf(i,f) for i in (117,116,115)] for f in [3,4,5,8,10,15,20,25,30,40,50,60,70,75]]
assert np.isfinite(resp).all()
save('portra400-mtf.csv',['cycles_per_mm','red_percent','green_percent','blue_percent'],resp)
# Diffuse spectral density, wavelength 400–700 nm, paths 62 and 68–69.
def dye(i,nm):
    x,y=sample(i)
    return round(float(np.interp(nm,(x-357.123)*300/184.641+400,(288.06-y)*2.5/184.346,left=np.nan,right=np.nan)),3)
spectra=[[nm,dye(69,nm),dye(68,nm)] for nm in range(400,701,10)]
assert np.isfinite(spectra).all()
save('portra400-dye.csv',['nm','Dmin_diffuse_OD','midscale_neutral_diffuse_OD'],spectra)
# Spectral sensitivity, Status M at Dmin+0.2, 1/50 s daylight. Traces terminate at different
# wavelengths. Only round x to a 10 nm knot where the drawn endpoint is within 0.1 nm.
def sensitive(i,nm):
    x,y=sample(i)
    wave=(x-76.21)*500/200.52+250
    if nm<wave[0]-.1 or nm>wave[-1]+.1:return ''
    return round(float(np.interp(nm,wave,(494.55-y)*4/151.49)),3)
sens=[[nm]+[sensitive(i,nm) for i in (53,54,52)] for nm in range(380,681,10)]
save('portra400-sensitivity.csv',['nm','cyan_forming_logS','magenta_forming_logS','yellow_forming_logS'],sens)
# Densitometry check at the film engine's 10/ISO reference exposure.
print('18 percent gray at 10/ISO', [status(i,math.log10(10/400)) for i in (36,35,34)])
print('Cross-check interpolation at half stops from integer steps, maximum OD discrepancy per channel')
o=np.array(obs)
print([max(abs(np.interp(o[2:-2:2,0],o[1::2,0],o[1::2,i])-o[2:-2:2,i])) for i in (2,3,4)])
