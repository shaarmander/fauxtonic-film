"""Compare a circular-aperture scan of a newly exposed negative to Kodak's density-1 RMS data."""
import argparse
import json
from pathlib import Path
import numpy as np
from time import monotonic
from playwright.sync_api import sync_playwright

TARGET = {'tmax100': 8, 'tmax400': 10, 'trix400': 17}
EVAL = """async ({name,seed,ev,n,grain,step})=>{
 const stock=stockList.findIndex(s=>s.id===name),st=stockList[stock];
 if(!st?.mono)throw Error('Need a silver stock');
 const s={...defaults,stock,physicalScan:1,format:36,seed,ev,grain,scannerStep:step};
 if(window.forceV2)s.emulsionVersion=2;
 const w=720,h=60;
 if(!window.fieldLoaded){
   const field={w,h,lin:new Float32Array(w*h*3).fill(.18)};
   lab.setSource(field,field);window.fieldLoaded=true;
 }
 lab.setup(s,await calibration(st));
 // 48 micrometre apertures. Each output pixel is a finite 2 µm detector.
 const a=24,dim=n*a;
 const cw=dim*2/(lab.nx*lab.pitch),ch=dim*2/(lab.ny*lab.pitch);
 const roi=[(1-cw)/2,(1-ch)/2,cw,ch];
 if(cw>=1||ch>=1)throw Error('Field smaller than scan.');
 lab.scan(s,1,roi,dim,dim);
 const T=lab.pixels('resolved',dim,dim);
 const offsets=[],weights=[];
 let norm=0;
 for(let y=0;y<a;y++)for(let x=0;x<a;x++){
   let k=0;
   for(let j=0;j<8;j++)for(let i=0;i<8;i++){
     const dx=x+(i+.5)/8-a*.5,dy=y+(j+.5)/8-a*.5;
     if(dx*dx+dy*dy<=a*a*.25)k++;
   }
   if(k){offsets.push((y*dim+x)*4);weights.push(k);norm+=k}
 }
 const d=[];
 for(let row=0;row<n;row++)for(let col=0;col<n;col++){
   const origin=4*a*(row*dim+col);
   let sum=0;
   for(let i=0;i<weights.length;i++)sum+=T[origin+offsets[i]]*weights[i];
   d.push(-Math.log10(sum/norm));
 }
 return d;
}"""


def measure(page,stock,seed,ev,grain,step=2,n=32):
    vals=np.asarray(page.evaluate(EVAL,dict(name=stock,seed=seed,ev=ev,n=n,grain=grain,step=step)))
    if len(vals)!=n*n or not np.isfinite(vals).all():raise ValueError('Invalid strip')
    return float(vals.mean()),float(vals.std(ddof=1)*1000)


def match(page,stock,seed,grain=100,n=32):
    d0=measure(page,stock,seed,-24,grain,n=n)[0]
    lo,hi=-6,10
    for _ in range(13):
        ev=(lo+hi)/2
        d,rms=measure(page,stock,seed,ev,grain,n=n)
        if abs(d-d0-1)<.001:break
        if d<d0+1:lo=ev
        else:hi=ev
    return dict(stock=stock,seed=seed,scale=grain,ev=ev,base=d0,net=d-d0,rms=rms,target=TARGET[stock])


def main(opts):
    data=[]
    with sync_playwright() as pw:
        b=pw.chromium.launch(channel='chrome')
        p=b.new_page()
        p.context.set_offline(True)
        p.goto(Path(opts.app).resolve().as_uri())
        p.click('#beginFilm')
        start=monotonic()
        while not p.evaluate('!!lab'):
            if monotonic()-start>30:raise RuntimeError('No active GPU lab')
            p.wait_for_timeout(50)
        if opts.version2:p.evaluate('()=>{window.forceV2=true}')
        for name in opts.stocks:
            for grain in opts.grains:
                for seed in opts.seeds:
                    row=match(p,name,seed,grain,n=opts.n)
                    if abs(row['net']-1)>.005:
                        raise RuntimeError('No matching density for '+name+' in search range')
                    data.append(row)
                    print(row,flush=True)
        b.close()
    for name in opts.stocks:
        for scale in opts.grains:
            selected=[row for row in data if row['stock']==name and row['scale']==scale]
            readings=np.array([row['rms'] for row in selected])
            print(name, 'grain', scale,'measured',round(readings.mean(),3),'target',TARGET[name])
            if opts.verify and (abs(readings.mean()/TARGET[name]-1)>.12 or
                                np.max(abs(readings/TARGET[name]-1))>.2):
                raise AssertionError(name+' falls outside project tolerances')
    if opts.output:Path(opts.output).write_text(json.dumps(data,indent=2)+'\n')


if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--app',default='docs/index.html')
    cli.add_argument('--stocks',nargs='+',choices=TARGET,default=list(TARGET))
    cli.add_argument('--grains',nargs='+',type=int,default=[100])
    cli.add_argument('--n',type=int,default=32)
    cli.add_argument('--seeds',nargs='+',type=int,default=[73013,125791,70421])
    cli.add_argument('--version2',action='store_true',help='Use the legacy activation and projection for a baseline')
    cli.add_argument('--verify',action='store_true',help='Check the 12 percent mean and 20 percent individual error limits')
    cli.add_argument('--output')
    main(cli.parse_args())
