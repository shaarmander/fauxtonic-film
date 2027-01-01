"""Digitize the characteristic curve from a local copy of ILFORD HP5 Plus, Nov 2018.
Usage: python extract_hp5.py path/to/hp5.pdf
Requires PyMuPDF and numpy. Re-extract from the source independently of the app.
"""
import argparse, json, hashlib
from pathlib import Path
import pymupdf
import numpy as np

def read_page(file, page=4, size=(488,344)):
    pdf=pymupdf.open(file)
    rows=pdf[page].get_images()
    images=[r[0] for r in rows if r[2:4]==size]
    assert len(images)==1, 'Expected the November 2018 graphic'
    pix=pymupdf.Pixmap(pdf,images[0])
    return np.frombuffer(pix.samples,np.uint8).reshape(*size[::-1],-1).mean(axis=2)

def trace(data,threshold=128):
    dark=data[:279,:416]<threshold
    grid_x=np.flatnonzero(dark.mean(axis=0)>.86)
    grid_y=np.flatnonzero(dark.mean(axis=1)>.86)
    assert list(grid_x)==[8,53,98,144,189,234,279,324,370,414]
    assert list(grid_y)==[7,53,98,142,186,231,276]
    dark[grid_y]=False
    dark[:,grid_x]=False
    cols=[]
    for x in range(9,380):
        ys=np.flatnonzero(dark[:,x])
        if ys.size<2: continue
        assert np.ptp(ys)<=6
        cols.append((x,0.5*(ys.min()+ys.max())))
    xs,ys=np.transpose(cols)
    exps=np.interp(xs,grid_x,np.arange(10)*.5)
    ods=np.interp(ys,grid_y,np.arange(6,-1,-1)*.5)
    return exps,ods

def sample(exps,ods):
    targets=np.arange(17)/4
    result=[]
    for x in targets:
        near=np.abs(exps-x)<.06
        if x==0:
            result.append(float(np.median(ods[near])))
        else:
            result.append(float(np.polyfit(exps[near]-x,ods[near],1)[1]))
    return np.array(result)

def spectral(file):
    arr=read_page(file,0,(515,264))
    major=np.flatnonzero(arr[190,:420]<140)
    assert list(major)==[72,129,187,244,301,359]
    assert list(np.flatnonzero(arr[:188,422]<140))==[72,129]
    xs=np.arange(21,366)
    ys=[]
    for x in xs:
        y=np.flatnonzero(arr[12:186,x]<128)+12
        ys.append((y.min()+y.max())*.5)
    wave,slope=np.polyfit(major,np.arange(400,651,50),1)
    nm=wave*xs+slope
    rel=(186-np.array(ys))/114
    centers=np.r_[np.arange(360,621,10),np.arange(625,656,5)]
    result=dict(id="hp5plus",page=1,
        source="https://www.ilfordphoto.com/amfile/file/download/file/1903/product/691/#page=1",
        type="Wedge spectrogram in 2850 K tungsten light. Plotted vertical scale only.",
        x="wavelength (nm)",y="sensitivity in graph units",
        notes="No linear vs logarithmic definition or tungsten correction supplied. Compare graph shape, not absolute quantum yield. Approximate wavelength readout allowance 1 nm, vertical 0.025 units on shallow slopes and 0.08 near 650 nm.",
        points=[[int(w),round(float(np.interp(w,nm,rel)),3)] for w in centers])
    Path('hp5-spectrum.json').write_text(json.dumps(result,indent=2)+chr(10),encoding='utf8')
    print('Wedge spectrogram',result['points'])
def main(file):
    spectral(file)
    arr=read_page(file)
    exps,ods=trace(arr)
    density=sample(exps,ods)
    assert np.all(np.diff(density)>-.005)
    exps,ods=exps[exps<=4],ods[exps<=4]
    ref=np.interp(exps,np.arange(17)/4,density)
    print('Centerline interpolation residuals (D), RMS, maximum', np.sqrt(np.mean((ref-ods)**2)),np.max(abs(ref-ods)))
    for t in [94,110,145,166]:
        print('Threshold test',t,'max drift (D)',np.max(abs(sample(*trace(arr,t))-density)))
    print('Approximate straight-line gamma for logH 1.75 through 4',np.polyfit(np.arange(7,17)/4,density[7:],1)[0])
    print('D=base+0.10 at relative log exposure',np.interp(density[0]+.1,density,np.arange(17)/4))
    values=dict(id='hp5plus',source='https://www.ilfordphoto.com/amfile/file/download/file/1903/product/691/#page=5',
        mirror='https://www.polagraph.cz/wp-content/uploads/2024/09/ILFORD-HP5-Plus-400135-36-Data-sheet.pdf#page=5',
        sourceSha256=hashlib.sha256(file.read_bytes()).hexdigest(),date='2018-11',page=5,
        developer='ILFOTEC HC',dilution='1+31',temperatureC=20,timeSeconds=390,agitation='intermittent',
        x='log10 relative exposure, arbitrary origin',y='density as plotted, including baseline',
        readoutAllowanceOD=.025,
        notes='Estimate of chart reading error only. No manufacturer tolerance, no absolute exposure calibration and no crystal measurements.',
        points=[[i/4,round(float(y),3)] for i,y in enumerate(density)])
    print(values['points'])
    Path('hp5plus.json').write_text(json.dumps(values,indent=2)+'\n',encoding='utf8')

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('pdf',type=Path)
    main(parser.parse_args().pdf)