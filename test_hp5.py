"""Offline regression suite for HP5 reference transport, solver and worker."""
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
import json
import sys


def isolated(directory):
    # The optional path checks the actual bundle. A standalone worker test
    # remains available when developing the numerical kernel in isolation.
    from build import catalog
    stock = next(row for row in catalog() if row["id"] == "hp5plus")
    pipeline = Path("web/pipeline.js").read_text("utf-8")
    storage = pipeline[pipeline.index("function storageEffects"):pipeline.index("const spectral")]
    source = Path("web/hp5.js").read_text("utf-8")
    out = Path(directory) / "hp5.html"
    out.write_text("""<!doctype html><meta charset="utf-8">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none';
        script-src 'unsafe-inline'; worker-src blob:"><script>const stockList=["""
        + json.dumps(stock) + "];\n" + storage + source + "</script>", encoding="utf-8")
    return out


def main():
    with TemporaryDirectory() as temp, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True)
        page = browser.new_page()
        errors = []
        requests = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("request", lambda r: requests.append(r.url) if r.url.startswith("http") else None)
        page.context.set_offline(True)
        file = Path(sys.argv[1]) if len(sys.argv) > 1 else isolated(temp)
        page.goto(file.resolve().as_uri())
        result = page.evaluate("""async ()=>{
          const stock=stockList.find(s=>s.id==='hp5plus');
          const check=(value,label)=>{if(!value)throw Error(label)};
          const field={w:3,h:2,lin:new Float32Array(18).fill(.18)};
          const rect=(x,y=0)=>({center:[(x+16)/36000,(y+16)/24000],sideUm:32,size:96});
          const make=(ev=0,extra={})=>({field,settings:{ev,...extra},stock,...rect(0)});
          const progress=[];
          const fresh=await HP5.render(make(),{onProgress:p=>progress.push(p.fraction)});
          const {grains:g,layers,stats,profile}=fresh;
          check(stats.sites===g.id.length && new Set(g.id).size===g.id.length,'unique addresses');
          check(progress[0]===0 && progress.at(-1)===1 && progress.every((v,k)=>!k||v>=progress[k-1]),'progress');
          check(g.id.length>3400&&g.id.length<3800,'physical density');
          check(layers.length===7&&layers[3].um===125&&layers[0].wetUm>layers[0].um,'stack');
          check(layers[6].afterOd<1e-5&&layers[6].absorbed>0,'clearing');
          check(Math.abs(stats.absorbed+stats.reflected+stats.transmitted+stats.lost+stats.residual-1)<1e-9,'packet energy');
          check(Math.abs(layers.reduce((a,l)=>a+l.absorbed,0)-stats.absorbed-stats.lost)<1e-9,'layer energy');
          check(stats.fixResidual<.002&&stats.developed<=stats.latent,'fixing');
          check(stats.integratedDensity<stats.meanDensity&&stats.baseDensity>0,'integrated light');
          check(profile.developer[0]>profile.developer.at(-2)&&profile.bromide[0]<profile.bromide.at(-2),'depth transport');
          check(g.silver.every((f,i)=>f>=0&&f<=1&&(g.latent[i]||f===0)),'metal fraction');
          check(fresh.transmission.every((t,i)=>t>=0&&t<=1&&Math.abs(10**(-fresh.density[i])-t)<2e-7),'OD');
          const idx=Array.from(g.x.keys()).sort((a,b)=>g.x[a]-g.x[b]);
          for(let a=0;a<idx.length;a++){
            const i=idx[a];
            check(g.z[i]>=.5*g.diameter[i]-1e-5&&g.z[i]<=12.5-.5*g.diameter[i]+1e-5,'vertical bounds');
            for(let b=a+1;b<idx.length;b++){
              const j=idx[b],dx=g.x[j]-g.x[i];
              if(dx>2.84)break;
              const distance=Math.hypot(dx,g.y[i]-g.y[j],g.z[i]-g.z[j]);
              check(distance+1e-5>=.5*(g.diameter[i]+g.diameter[j]),'grain collision');
            }
          }
          const session=HP5.session(make());
          const r=await session.render({...rect(0),includeGrains:false});
          check(!r.grains&&r.transmission.every((v,i)=>v===fresh.transmission[i]),'same grain mask');
          const overlap=await session.render({...rect(16),includeGrains:false});
          check(overlap.stats.cachedTiles>0,'reuse');
          for(let j=0;j<96;j++)for(let i=0;i<48;i++)
            check(overlap.transmission[96*j+i]===fresh.transmission[96*j+i+48],'tile overlap');
          const seam=await session.render(rect(40));
          const neighbor=await session.render(rect(48));
          for(let j=0;j<96;j++)for(let i=0;i<72;i++)
            check(seam.transmission[96*j+i+24]===neighbor.transmission[96*j+i],'canonical seam');
          const abort=new AbortController();
          const cancelled=session.render({...rect(0),samples:8},{signal:abort.signal});
          abort.abort();
          check(await cancelled.then(()=>false,e=>e.name==='AbortError'),'cancel');
          session.close();
          const dark=HP5.reference(make(-4)),hot=HP5.reference(make(3));
          check(dark.stats.latent<stats.latent&&hot.stats.latent>stats.latent,'dose response');
          check(dark.stats.integratedDensity<stats.integratedDensity&&hot.stats.integratedDensity>stats.integratedDensity,'wedge');
          const fogged=HP5.reference(make(-4,{age:25,storageTemp:30,humidity:65}));
          check(fogged.stats.fogged>stats.fogged&&fogged.stats.curlRadiusMm!==null,'aging');
          check(fogged.grains.id.every((v,i)=>v===g.id[i]),'stable sites');
          const short=HP5.reference(make(0,{time:4}));
          check(short.stats.silverMassMgM2<stats.silverMassMgM2&&short.stats.latent===stats.latent,'development time');
          const clear=HP5.reference(make(0,{halo:300}));
          check(clear.stats.transmitted>stats.transmitted,'backing attenuation');
          const fine=HP5.reference({...make(),stepSeconds:2,depthSlices:20});
          check(Math.abs(fine.stats.integratedDensity-stats.integratedDensity)<.03,'time/depth convergence');
          const black=HP5.reference({...make(),field:{...field,lin:new Float32Array(18)}});
          check(black.stats.latent===stats.fogged&&black.grains.hits.every(v=>!v),'dark sites only');
          const high=HP5.reference({...make(),samples:2});
          check(high.stats.packets===2*stats.packets&&high.grains.id.every((v,i)=>v===g.id[i]),'packet refinement');
          check(HP5.image(fresh).length===4*96*96,'display projection');
          return {sites:stats.sites,packets:stats.packets,opticalDensity:stats.integratedDensity,refinedOD:fine.stats.integratedDensity,
             residual:stats.residual,absorbed:stats.absorbed,reflected:stats.reflected,transmitted:stats.transmitted,lost:stats.lost};
        }""")
        assert not errors and not requests, (errors, requests)
        browser.close()
        print("HP5 packet budget, grain packing, overlap, transport, aging and worker tests passed.", result)


if __name__ == "__main__":
    main()
