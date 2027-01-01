"""C-41 response, full packet integration comparison and fixed-site invariance."""
import sys
from pathlib import Path
import numpy as np
from playwright.sync_api import sync_playwright
from browser_checks import wait_for_state

test="""async({format=36,n=384,stops=[-1.5,0,1.5]}={})=>{
 const field={w:720,h:60,lin:new Float32Array(720*60*3).fill(.18)};
 const stock=stockList.findIndex(st=>st.id==='portra400'),st=stockList[stock];
 const s={...defaults,stock,format,physicalScan:1,emulsionVersion:2};
 const step=4;
 const rect=[.45,.22,n*step/(s.format*1000),0];
 const c=await calibration(st);
 lab.setSource(field,field);lab.setup(s,c);
 rect[3]=n*step/(lab.ny*lab.pitch);
 const scan=(cfg,kind,region=rect,w=n)=>{
    lab.scan(cfg,kind,region,w,w);
    const T=lab.pixels('resolved',w,w);
    return {T};
 };
 const before=checksum(lab.flags(20,20,40,40));
 const result=[];
 for(const ev of stops){
    lab.setup({...s,ev},c);
    const restricted=scan(s,1),full=scan({...s,dyeReference:true},1);
    const copy=scan(s,1);
    if(checksum(copy.T)!==checksum(restricted.T))throw Error('Response differs after reference scan');
    const stats=[];
    for(const {T} of [restricted,full]){
      const out=[];
      for(let y=6;y<n-6;y+=12)for(let x=6;x<n-6;x+=12){
        let k=0,sums=[0,0,0];
        for(let dy=-6;dy<=6;dy++)for(let dx=-6;dx<=6;dx++){
          if(dx*dx+dy*dy>36)continue;
          k++;
          const i=((dy+y)*n+x+dx)*4;
          for(let ch=0;ch<3;ch++)sums[ch]+=T[i+ch];
        }
        out.push(sums.map(t=>-Math.log10(t/k)));
      }
      stats.push(out);
    }
    result.push({ev,stats});
 }
 lab.setup(s,c);
 const after=checksum(lab.flags(20,20,40,40));
 const fast={...s,physicalScan:0},micro=[.51,.4,.0005,.006];
 const v1={...fast,emulsionVersion:1};
 const fixed=lab.revisions,flag=checksum(lab.flags(20,20,40,40));
 const dye=scan(fast,0,micro,96).T;
 for(const kind of [2,3]){
    if(checksum(scan(fast,kind,micro,96).T)!==checksum(scan(v1,kind,micro,96).T))throw Error('Non-dye view changed');
 }
 if(checksum(dye)===checksum(scan(v1,0,micro,96).T))throw Error('No dye effect');
 if(checksum(dye)!==checksum(scan(fast,0,micro,96).T))throw Error('Microscope changed');
 if(before!==after||flag!==checksum(lab.flags(20,20,40,40))||fixed!==lab.revisions)throw Error('Sites changed');
 const {decayUm,cut,capacity,amp,beta}=dyeCloud;
 const activated=stockList.filter((st,stock)=>dyeCloud.enabled({...s,stock})).map(st=>st.id);
 return {result,activated,decayUm,cut,capacity,amp,beta,values:[0,.1,1,3,12].map(x=>dyeCloud.couple(x)),
   count:dyeCloud.parts(s,lab.pitch,stockParams(s)),full:dyeCloud.parts({...s,dyeReference:true},lab.pitch,stockParams(s))};
}"""

def check(r,tolerance=.006):
    assert r['activated']==['portra400']
    assert r['full']>r['count'] and r['count']>=1
    d=np.array([0,.1,1,3,12])
    C=r['capacity']
    assert np.allclose(C*(1-np.exp(-d/C)),r['values'],rtol=1e-10)
    x=(np.arange(20000)+.5)/20000
    compact=r['amp']*np.exp2(-r['beta']*x)
    assert abs(np.mean(6*x*compact)-1)<1e-7
    print(f"Packets {r['count']} vs {r['full']} samples per activation")
    for entry in r['result']:
        a,b=np.asarray(entry['stats'])
        delta=np.abs(a.mean(0)-b.mean(0))
        ratio=a.std(0)/b.std(0)
        print('EV',entry['ev'],'density bias',delta,'sigma48 ratio',ratio)
        assert np.max(delta)<tolerance
        assert np.max(abs(ratio-1))<.03

if __name__=='__main__':
    opts=[arg for arg in sys.argv[1:] if arg!='--gauges']
    path=Path(opts[0] if opts else 'docs/index.html')
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome')
        p=browser.new_page()
        p.context.set_offline(True)
        p.goto(path.resolve().as_uri())
        p.click('#beginFilm')
        wait_for_state(p,'!!lab')
        check(p.evaluate(test,{}))
        if '--gauges' in sys.argv:
            for fmt in [56,120]:
                print('Film long edge, mm',fmt)
                check(p.evaluate(test,dict(format=fmt,n=240,stops=[0])),.012)
        browser.close()
