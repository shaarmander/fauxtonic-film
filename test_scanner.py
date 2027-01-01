"""Physical scanner validation on an offline build, including optical energy."""
from pathlib import Path
import sys

import numpy as np
from playwright.sync_api import sync_playwright

from browser_checks import wait_for_state


def impulse_reference(index):
    """Direct quadrature independent of the JS double-antiderivative method."""
    source = (index + (np.arange(32) + .5) / 32) * .5
    sensor = np.arange(48)[:, None] * 8. + (np.arange(512) + .5) / 64.
    u = (sensor[:, :, None] - source) / (.550 * 16)
    value = (np.sinc(u)**2 * (np.abs(u) < 5)).mean(axis=(1, 2))
    # All energy is captured inside these 48 detectors.
    return value / value.sum() / 16


def check_patch(p):
    r = p.evaluate("""()=>{
        const size=768,sideUm=384,transmission=new Float32Array(size*size);
        const patch={size,sideUm,transmission};
        transmission[384+380*size]=1;
        const t=performance.now(),impulse=physicalScanner.patch(patch,48);
        transmission.fill(.375);
        const flat=physicalScanner.patch(patch,48);
        transmission.fill(0);transmission[size-1]=1;
        const edge=physicalScanner.patch(patch,48);
        return {flat:[Math.min(...flat),Math.max(...flat)],impulse:[...impulse],
                edge:[...edge],ms:(performance.now()-t)/3};
    }""")
    np.testing.assert_allclose(r['flat'], .375, atol=1e-7)
    expected = np.outer(impulse_reference(380), impulse_reference(384))
    impulse = np.array(r['impulse']).reshape(48, 48)
    np.testing.assert_allclose(impulse, expected, atol=1e-8)
    # The detector area is 16² times the source area.
    for field in ('impulse', 'edge'):
        assert abs(sum(r[field]) * 256 - 1) < 1e-6
    print('HP5 768 -> 48, 384 um, %.2f ms. Max impulse error %.3g.' %
          (r['ms'], np.abs(impulse-expected).max()))
    if not p.evaluate("typeof HP5!=='undefined'"):return
    real = p.evaluate("""async ()=>{
        const stock=stockList.find(st=>st.id==='hp5plus');
        const field={w:96,h:64,lin:new Float32Array(96*64*3).fill(.18)};
        const result=await HP5.render({field,settings:defaults,stock,
            sideUm:64,size:128,samples:1,includeGrains:false});
        const T=physicalScanner.patch(result,8);
        const pixels=HP5.image({...result,transmission:T,size:8},'negative');
        return {sites:result.stats.sites,range:[Math.min(...T),Math.max(...T)],
                error:T.reduce((a,b)=>a+b,0)*256-result.transmission.reduce((a,b)=>a+b,0),
                mono:pixels.length===256&&pixels.every((v,i)=>i%4===3?v===255:v===pixels[i-i%4])};
    }""")
    assert real['mono'] and real['sites']>0 and 0<=real['range'][0]<real['range'][1]<=1, real
    assert abs(real['error']) < .002, real
    print('HP5 solver to detector to displayed negative passed.')


def check_gpu(p):
    r = p.evaluate("""async ()=>{
        const field={w:640,h:427,lin:new Float32Array(640*427*3).fill(.18)};
        const init=async id=>{
          const stock=stockList.findIndex(st=>st.id===id),s={...defaults,stock,physicalScan:1};
          lab.setSource(field,field);lab.setup(s,await calibration(stockList[stock]));
          return s;
        };
        const s=await init('portra400');
        const tag=lab.revisions,exposed=lab.exposures;
        const scan=(config,w,h,roi,v=0)=>{
          lab.scan(config,v,roi,w,h);
          return lab.pixels('resolved',w,h);
        };
        function gray(f){
          scan({...s,physicalScan:f},360,360,[.47,.455,.06,.09]);
          const p=lab.pixels('output',360,360);
          let sum=0,total=0,rgb=[0,0,0],n=p.length/4;
          for(let i=0;i<p.length;i+=4){
             const rg=(p[i]-p[i+1])*255;
             sum+=rg;total+=rg*rg;
             for(let c=0;c<3;c++)rgb[c]+=p[i+c]*255/n;
          }
          return [Math.sqrt(total/n-(sum/n)**2),...rgb];
        }
        const legacy=gray(0),optical=gray(1);
        const refine=step=>scan({...s,scannerStep:step},180,180,[.485,.47,.03,.045]);
        const rms=(a,b)=>{
          let sum=0;
          for(let i=0;i<a.length;i++)if(i%4!==3)sum+=(a[i]-b[i])**2;
          return Math.sqrt(sum*4/(3*a.length));
        };
        const grid=[refine(2),refine(1),refine(.5)];
        const convergence=[rms(grid[0],grid[1]),rms(grid[1],grid[2])];
        const region=[.347,.24,.19,.235],w=588,h=312;
        const a=scan(s,w,h,region),b=scan(s,w*2,h*2,region);
        let discrepancy=0,seam=0,err=0;
        for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let i=0;i<3;i++){
           const q=(x+y*2*w)*8+i;
           const mean=(b[q]+b[q+4]+b[q+8*w]+b[q+8*w+4])*.25;
           const d=Math.abs(mean-a[(x+y*w)*4+i]);
           discrepancy=Math.max(discrepancy,d);
           err+=d*d;
        }
        const cw=251,ch=185,x0=93,y0=82;
        const crop=scan(s,cw,ch,[region[0]+region[2]*x0/w,region[1]+region[3]*y0/h,
             region[2]*cw/w,region[3]*ch/h],1);
        for(let y=0;y<ch;y++)for(let x=0;x<cw;x++)for(let i=0;i<3;i++)
           seam=Math.max(seam,Math.abs(crop[(x+y*cw)*4+i]-a[(x+x0+(y+y0)*w)*4+i]));
        let cancelled=false;
        try{
           await lab.scan(s,0,[0,0,1,1],680,450,f=>{
             if(f>0&&f<1)throw new DOMException('Cancelled','AbortError');
           });
        }catch(e){if(e.name==='AbortError')cancelled=true;else throw e}
        const clean=!Object.keys(lab.tex).some(k=>k.startsWith('ps'));
        const progress=[];
        await lab.scan(s,0,region,w,h,f=>progress.push(f));
        const repeat=checksum(a)===checksum(lab.pixels('resolved',w,h));
        const fixed=lab.revisions===tag&&lab.exposures===exposed;
        // With no developed cells the sensor sees only the measured support.
        const g=lab.g;
        lab.target('sites',lab.nx,lab.ny);
        g.clearBufferuiv(g.COLOR,0,new Uint32Array(4));lab.index(s);
        const clear=scan(s,81,48,[.01,.02,.04,.03],1);
        const spectrum=spectral.samples;
        const base=[650,550,450].map(n=>10**(-spectrum.support[spectrum.wavelength.indexOf(n)]));
        let clearError=0;
        for(let i=0;i<clear.length;i++)if(i%4<3)
          clearError=Math.max(clearError,Math.abs(clear[i]-base[i%4]));
        for(const id of ['hp5plus','xp2super']){
          const m=await init(id),T=scan(m,84,62,[.11,.12,.025,.034],1);
          if(!T.every((v,j)=>j%4===3||v===T[j-j%4]))throw Error('Monochrome split channels');
        }
        return {legacy,optical,discrepancy,rms:Math.sqrt(err/(3*w*h)),seam,convergence,
                cancelled,clean,progress,repeat,fixed,clearError};
    }""")
    assert all(r[k] for k in ('cancelled','clean','repeat','fixed')), r
    assert r['progress'][0]==0 and r['progress'][-1]==1 and r['progress']==sorted(r['progress'])
    assert r['clearError']<.002, r
    assert r['discrepancy']<.003 and r['rms']<.0005 and r['seam']<.002, r
    assert r['convergence'][1]<r['convergence'][0]<.001, r
    assert 0<r['optical'][0]<r['legacy'][0] and min(r['optical'][1:])>70, r
    print('Portra 400 R-G spread at 6 um, %.2f -> %.2f. Linear-light scale RMS %.3g, crop discrepancy %.3g.' %
          (r['legacy'][0],r['optical'][0],r['rms'],r['seam']))
    print('Transmission RMS differences at 2, 1 and 0.5 um integration spacings, %.3g then %.3g.'%
          tuple(r['convergence']))
    print('Narrowband base transmission, mono, cancellation, cleanup and tile repeatability passed.')


if __name__ == '__main__':
    target=Path(sys.argv[1] if len(sys.argv)>1 else 'docs/index.html').resolve()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome',headless=True)
        page=browser.new_page()
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.context.set_offline(True)
        page.goto(target.as_uri()+'?studio=1')
        wait_for_state(page,'frameId>0 && !busy')
        check_patch(page)
        check_gpu(page)
        assert not errors,errors
        browser.close()
