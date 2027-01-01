"""Offline Portra 400 regression checks of worker, chemistry and optical readout."""
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import sys
from playwright.sync_api import sync_playwright


def isolated(directory):
    from build import catalog
    stock = next(row for row in catalog() if row["id"] == "portra400")
    pipeline = Path("web/pipeline.js").read_text("utf-8")
    storage = pipeline[pipeline.index("function storageEffects"):pipeline.index("const spectral")]
    source = Path("web/portra.js").read_text("utf-8")
    out = Path(directory) / "portra.html"
    out.write_text("""<!doctype html><meta charset="utf-8">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none';
        script-src 'unsafe-inline'; worker-src blob:"><script>const stockList=["""
        + json.dumps(stock) + "];\n" + storage + source + "</script>", encoding="utf-8")
    return out


def main():
    with TemporaryDirectory() as temp, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True)
        page = browser.new_page()
        errors, requests = [], []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("request", lambda r: requests.append(r.url) if r.url.startswith("http") else None)
        page.context.set_offline(True)
        file = Path(sys.argv[1]) if len(sys.argv) > 1 else isolated(temp)
        page.goto(file.resolve().as_uri())
        result = page.evaluate("""async ()=>{
          const stock=stockList.find(s=>s.id==='portra400');
          const check=(value,label)=>{if(!value)throw Error(label)};
          const near=(x,y,tol=1e-9)=>Math.abs(x-y)<=tol*Math.max(1,Math.abs(y));
          const field={w:3,h:2,lin:new Float32Array(18).fill(.18)};
          const rect=(x=0,y=0)=>({center:[(x+16)/36000,(y+16)/24000],sideUm:32,size:96});
          const make=(ev=0,extra={})=>({field,settings:{ev,...extra},stock,...rect()});
          const progress=[];
          const fresh=await Portra.render(make(),{onProgress:p=>progress.push(p)});
          const {grains:g,layers,stats:s,profile,dye,transmission}=fresh;
          const stages=[...new Set(progress.map(p=>p.stage))];
          check(progress[0].fraction===0&&progress.at(-1).fraction===1&&
            progress.every((p,k)=>!k||p.fraction>=progress[k-1].fraction),'monotone progress');
          check(stages.join('/')==='Packing tabular crystals/Tracing photons/Forming latent image/'+
            'Developing dyes/Bleaching silver/Fixing silver halide/Washing gelatin/Projecting dye clouds/'+
            'Reading transmission/Ready','worker stages '+stages);
          check(new Set(progress.filter(p=>p.nm).map(p=>p.nm)).size===9,'wavelength updates');
          check(s.sites===g.id.length&&new Set(g.id).size===g.id.length,'unique addresses');
          check(s.sites>19200&&s.sites<19900,'physical density');
          check(layers.length===19&&layers[16].um===100&&layers[0].wetUm>layers[0].um,'stack');
          check(layers.filter(l=>l.record>=0).length===9&&layers[5].afterOd<1e-5&&
             layers[14].afterOd<1e-5&&layers[5].absorbed>0&&layers[14].absorbed>0,'clearing');
          check(near(s.absorbed+s.reflected+s.transmitted+s.lost+s.residual,1),'packet energy');
          check(near(layers.reduce((a,l)=>a+l.absorbed,0),s.absorbed+s.lost),'layer energy');
          const m=s.chemistry;
          check(near(m.silver,m.remainingMetal+m.remainingHalide+m.removed),'Ag balance');
          check(near(m.reduced,2*m.developerOxidized)&&near(m.reduced,m.bleachConsumed+m.remainingMetal),
                'mole balances of developer and bleach');
          check(near(m.removed*2,m.fixerConsumed),'thiosulfate balance');
          check(near(m.coupler,m.couplerLeft+m.formed)&&m.formed>0&&m.formed<m.developerOxidized,
                'coupler balance');
          check(s.fixResidual<1e-4&&s.silverResidual<1e-4&&s.developed<=s.latent,'desilvering');
          check(s.integratedDensity<s.meanDensity&&s.baseDensity>0,'integrated light');
          check(profile.developer[0]>profile.developer[17]&&profile.bromide[0]<profile.bromide[17],
                'depth transport');
          check(profile.dye.every((v,z)=>v>=0&&(layers[profile.layer[z]].record>=0||v===0)),
                'dye limited to coupled layers');
          check(g.silver.every((f,i)=>f>=0&&f<=1&&(g.latent[i]||f===0)),'metal fraction');
          check(dye.length===3*96*96&&dye.every(v=>Number.isFinite(v)&&v>=0),'dye mass');
          check(transmission.length===3*96*96&&transmission.every(t=>t>0&&t<=1),'transmission');
          const idx=Array.from(g.x.keys()).sort((a,b)=>g.x[a]-g.x[b]);
          for(let a=0;a<idx.length;a++){
            const i=idx[a],l=layers[g.layer[i]];
            check(g.z[i]>=l.top+.5*g.thickness[i]-1e-5&&g.z[i]<=l.top+l.um-.5*g.thickness[i]+1e-5,
                  'vertical bounds');
            for(let b=a+1;b<idx.length;b++){
              const j=idx[b],dx=g.x[j]-g.x[i];
              if(dx>2)break;
              if(g.layer[i]!==g.layer[j])continue;
              const distance=Math.hypot(dx,g.y[i]-g.y[j],(g.z[i]-g.z[j])/l.aspect);
              check(distance+3e-5>=.5*(g.diameter[i]+g.diameter[j]),'grain collision');
            }
          }
          const task=Portra.session(make());
          const repeated=await task.render({...rect(),includeGrains:false});
          check(repeated.transmission.every((v,i)=>v===transmission[i]),'worker determinism');
          const shifted=await task.render({...rect(8,8),includeGrains:false});
          check(shifted.stats.cachedTiles===1,'canonical tile reuse');
          for(let y=0;y<72;y++)for(let x=0;x<72;x++)for(let c=0;c<3;c++){
            check(near(shifted.transmission[(96*y+x)*3+c],transmission[(96*(y+24)+x+24)*3+c],2e-6),
               'projection overlap');
          }
          const deferred=await task.render({...rect(),includeGrains:false,deferProjection:true});
          const clouds=deferred.clouds;
          check(!deferred.transmission&&clouds.mass.length===s.clouds&&
            clouds.radius.every(r=>r>=1.25&&r<=7.9)&&clouds.x.some(x=>x<0),'guard clouds');
          const total=[0,0,0];
          for(let i=0;i<clouds.mass.length;i++){
            if(clouds.x[i]>=0&&clouds.x[i]<32&&clouds.y[i]>=0&&clouds.y[i]<32)
              total[clouds.channel[i]]+=clouds.mass[i]/1024;
          }
          check(total.every((v,i)=>near(v,s.dyeYield[i])),'cloud optical mass');
          task.close();
          const cmp=async (settings,opts={})=>(await Portra.render({...make(0,settings),includeGrains:false,
            deferProjection:true,...opts})).stats;
          const dark=await cmp({ev:-3}), bright=await cmp({ev:3}),aged=await cmp({age:15,storageTemp:30});
          check(dark.latent<s.latent&&bright.latent>s.latent&&
            dark.dyeYield.every((v,c)=>v<s.dyeYield[c]&&bright.dyeYield[c]>s.dyeYield[c]),'dose response');
          check(aged.fogged>s.fogged&&aged.storageLossEV>s.storageLossEV,'storage');
          const short=await cmp({c41Seconds:30});
          check(short.latent===s.latent&&short.chemistry.formed<m.formed,'development duration');
          const refined=await cmp({},{stepSeconds:.5,depthSlices:36});
          check(refined.dyeYield.every((v,c)=>Math.abs(v-s.dyeYield[c])<.1*s.dyeYield[c]),'refinement');
          const primaries=[];
          for(let c=0;c<3;c++){
            const lin=Float32Array.from({length:18},(_,i)=>i%3===c?.18:0);
            const p=await cmp({},{field:{w:3,h:2,lin}});
            primaries.push(p.dyeYield);
            check(p.dyeYield.every((v,k)=>k===c||v<p.dyeYield[c]*.2),'spectral selectivity '+c);
          }
          const positive=Portra.image(fresh);
          check(positive.length===96*96*4&&positive.every((v,i)=>i%4!==3||v===255),'display');
          const fake=new Float32Array(3);
          for(let c=0;c<3;c++)fake[c]=10**(-s.baseRGB[c]-.3*s.direct[c]);
          const red=Portra.image({transmission:fake,size:1,stats:s});
          check(red[0]>180&&red[1]===0&&red[2]===0,'inverse spectral matrix');
          const ctrl=new AbortController();
          const stopped=Portra.render({...make(),samples:16},{signal:ctrl.signal});
          ctrl.abort();
          await stopped.then(()=>{throw Error('cancel failed')},e=>check(e.name==='AbortError','cancel'));
          return {stages,sites:s.sites,packets:s.packets,seconds:s.seconds,
            gray:s.dyeYield,refined:refined.dyeYield,primaries};
        }""")
        assert not errors and not requests, (errors, requests)
        print(json.dumps(result, indent=2))
        browser.close()


if __name__ == "__main__":
    main()
