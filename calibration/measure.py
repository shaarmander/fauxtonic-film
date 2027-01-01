"""Measure real browser exposure, development and Optical transmission on a synthetic neutral strip.
Run from the project root. --fit writes an unapproved candidate in target/. No test modifies the app.
"""
from pathlib import Path
import argparse
import json
import numpy as np
from playwright.sync_api import sync_playwright
from reference import CHECK_SEEDS, HERE, STOCKS, fingerprint, passes, targets

READOUT="""async ({key,evs,seed,version,trial})=>{
 const stock=stockList.findIndex(t=>t.id===key),st=stockList[stock];
 if(trial){st.tone=trial;lab.key=null}
 if(version&&!st.tone)throw Error('No fitted response for '+key);
 const stats=await calibration(st);
 const w=720,h=24,field={w,h,lin:new Float32Array(3*w*h).fill(.18)};
 lab.setSource(field,field);
 const result=[];
 for(const ev of evs){
   const s={...defaults,physicalScan:1,stock,ev,seed,toneVersion:version};
   lab.setup(s,stats);
   // Center 1.44 x ~0.60 mm. Average linear transmission FIRST.
   lab.scan(s,1,[.48,.25,.04,.50],96,40);
   const values=lab.pixels('resolved',96,40);
   const rgb=[0,0,0];
   for(let i=0;i<values.length;i+=4)for(let j=0;j<3;j++)rgb[j]+=values[i+j];
   result.push(rgb.map(t=>-Math.log10(t*4/values.length)));
 }
 return result;
}"""


def measure(page,key,evs,seed,version,trial=None):
    q=dict(key=key,evs=[-15.,0.,*evs],seed=seed,version=version,trial=trial)
    d=np.asarray(page.evaluate(READOUT,q)).mean(axis=1)
    if not (np.isfinite(d).all() and d[1]>d[0]+.25):
        raise ValueError('Invalid densitometry')
    return (d[2:]-d[0])/(d[1]-d[0])


def fit(page,key):
    x,y=targets(key)
    # Fit only the even-indexed chart readings, without looking up the others.
    trial=np.arange(-9.,7.501,.25)
    baseline=measure(page,key,trial,17461,0)
    if np.min(np.diff(baseline))<-.001:
        raise ValueError('Ambiguous response')
    stops=x[::2]
    offsets=np.interp(y[::2],np.maximum.accumulate(baseline),trial)-stops
    return dict(stops=stops.round(7).tolist(),offsets=offsets.round(6).tolist())


def evaluate(page,key,trial=None):
    x,y=targets(key)
    checks=[]
    for seed in CHECK_SEEDS:
        before=measure(page,key,x[1::2],seed,0)
        after=measure(page,key,x[1::2],seed,1,trial)
        checks.append(dict(seed=seed,before=before.round(6).tolist(), after=after.round(6).tolist()))
    return checks


def report(key,r):
    x,y=targets(key)
    vals=np.array([[row[k] for k in ('before','after')] for row in r['checks']])
    e=np.abs(vals-y[1::2])
    print(key,'RMS before / after',np.sqrt((e**2).mean(axis=(0,2))).round(5),
          'max errors',e.max(axis=(0,2)).round(5),'pass',passes(key,r),flush=True)


def main(args):
    records={} if args.fit else json.loads((HERE/'tone.json').read_text())
    with sync_playwright() as p:
        b=p.chromium.launch(channel='chrome')
        page=b.new_page()
        page.context.set_offline(True)
        page.goto(Path(args.app).resolve().as_uri())
        page.click('#beginFilm')
        page.wait_for_function("!!lab")
        for key in STOCKS:
            if args.fit:
                records[key]=fit(page,key)
            r=records[key]
            checks=evaluate(page,key,r if args.fit else None)
            fresh={**r,'checks':checks}
            fresh['inputs']=fingerprint(key,fresh)
            report(key,fresh)
            if args.fit:
                records[key]=fresh
            else:
                assert r['inputs']==fingerprint(key,r) and passes(key,fresh)
                for stored,actual in zip(r['checks'],checks):
                    for k in ('before','after'):
                        np.testing.assert_allclose(stored[k], actual[k], atol=.008,rtol=0)
        b.close()
    if args.fit:
        Path('target').mkdir(exist_ok=True)
        Path('target/tone-candidate.json').write_text(json.dumps(records,indent=2)+'\n')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--fit',action='store_true')
    parser.add_argument('--app',default='docs/index.html')
    main(parser.parse_args())
