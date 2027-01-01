"""Cross-check ILFORD's 2018 scan against the 2004 vector artwork.
The artwork appears to depict the same experiment. No extra emulsion sample.
Usage: python verify_2004.py old_sheet.pdf
"""
from pathlib import Path
import json, sys
import numpy as np
import pymupdf

def series(path):
    doc=pymupdf.open(path)
    d=doc[4].get_drawings()
    grid=d[84]['items']
    curve=d[87]['items']
    assert len(curve)==3 and all(row[0]=='c' for row in curve)
    box=grid[0][1]
    xg=sorted([box.x0,box.x1]+[row[1].x for row in grid[6:14]])
    yg=sorted([box.y0,box.y1]+[row[1].y for row in grid[1:6]])
    t=np.linspace(0,1,10001)
    basis=np.stack(((1-t)**3,3*t*(1-t)**2,3*t*t*(1-t),t**3),axis=1)
    x,y=np.vstack([basis @ np.array(c[1:]) for c in curve]).T
    assert np.min(np.diff(x))>=0
    logh=np.arange(33)/8
    px=np.interp(logh,np.arange(10)/2,xg)
    py=np.interp(px,x,y)
    return np.interp(py,yg,np.arange(6,-1,-1)/2)

values=series(Path(sys.argv[1]))
reference=np.array(json.loads(Path("hp5plus.json").read_text())["points"])
error=values[::2]-reference[:,1]
between=values[1::2]-np.interp(np.arange(1,33,2)/8,*reference.T)
print("Maximum and RMS difference vs 2018 points",abs(error).max(),np.sqrt(np.mean(error**2)))
print("Maximum and RMS difference vs 2018 interpolated midpoints",abs(between).max(),np.sqrt(np.mean(between**2)))
print("2004 artwork midpoints",np.round(values[1::2],3))
Path('hp5-cross-check.json').write_text(json.dumps(dict(
    source='https://125px.com/docs/film/ilford/HP5%2B-200407.pdf#page=5',
    type='Independent reading of older artwork for the same reference curve. Not a separate physical test.',
    points=[[i/8,round(float(values[i]),3)] for i in range(1,33,2)]),indent=2)+'\n',encoding='utf8')