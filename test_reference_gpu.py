"""Offline projection and diffraction checks on real WebGL 2 and CPU paths.

Run python test_reference_gpu.py [target/labs.html]. Requires Chrome with
EXT_color_buffer_float and EXT_float_blend to exercise the strict GPU branch.
"""
import json
from pathlib import Path
import sys

from playwright.sync_api import sync_playwright


def load(page):
    if len(sys.argv) > 1:
        page.goto(Path(sys.argv[1]).resolve().as_uri())
    else:
        from build import catalog
        stocks = [s for s in catalog() if s["id"] in ("hp5plus", "portra400")]
        scripts = ["const stockList=" + json.dumps(stocks) + ";"]
        for name in ("hp5", "portra", "physical-scanner", "reference-gpu"):
            scripts.append(Path(f"web/{name}.js").read_text("utf-8"))
        page.set_content("<script>" + "\n".join(scripts) + "</script>")


def check_solver(page):
    result = page.evaluate("""async () => {
        const params={size:96,sideUm:32,center:[16/36000,16/24000],
            field:{w:3,h:2,lin:new Float32Array(18).fill(.18)}};
        const stock=stockList.find(s=>s.id==='portra400');
        const direct=Portra.reference({...params,stock});
        const raw=await Portra.render({...params,stock,deferProjection:true});
        const gpu={backend:'gpu'},cpu={backend:'cpu'};
        const a=await ReferenceGPU.project(raw,gpu);
        const stats=['meanDensity','integratedDensity','baseDensity'].map(
            key=>Math.abs(a.stats[key]-direct.stats[key]));
        const b=await ReferenceGPU.project(raw,cpu);
        const max=(a,b)=>a.reduce((m,v,i)=>Math.max(m,Math.abs(v-b[i])),0);
        const hp=await HP5.render({...params,stock:stockList.find(s=>s.id==='hp5plus')});
        const size=41,ref=physicalScanner.patch(hp,size);
        // Interleave four concurrent users of the GL device.
        const [h,u,v,w]=await Promise.all([ReferenceGPU.scan(hp,size,gpu),
            ReferenceGPU.scan(a,size,gpu),ReferenceGPU.scan(hp,size,gpu),
            ReferenceGPU.scan(b,size,gpu)]);
        const hcpu=await ReferenceGPU.scan(hp,size,cpu);
        const color=await ReferenceGPU.scan(direct,size,cpu);
        return {
            count:raw.clouds.x.length,sites:hp.stats.sites,stats,
            errors:[max(a.dye,direct.dye),max(a.transmission,direct.transmission),
                    max(h.transmission,ref),max(u.transmission,color.transmission),
                    max(w.transmission,color.transmission)],
            cpu:[max(b.dye,direct.dye),max(b.transmission,direct.transmission),
                 max(hcpu.transmission,ref)],repeat:max(v.transmission,h.transmission),
            devices:[a.backend,b.backend,h.backend,u.backend]
        };
    }""")
    assert result["count"] > 0 and result["sites"] > 0, result
    assert result["devices"] == ["WebGL 2", "CPU", "WebGL 2", "WebGL 2"], result
    assert max(result["errors"] + result["stats"]) < 1e-5, result
    assert max(result["cpu"]) < 1e-7 and result["repeat"] == 0, result
    print("Real Portra 400 and HP5 solver comparisons", result)


def check_integrals(page):
    result = page.evaluate("""async () => {
        const gpu={backend:'gpu'},sideUm=128,size=256;
        const stats={baseRGB:[.1,.3,.5],direct:[1,.03,.08,.04,1,.05,.1,.1,1]};
        const clouds={x:[20,20,0],y:[20,20,72],radius:[6,6,6],
                      mass:[32,8,16],channel:[0,1,2]};
        const a=await ReferenceGPU.project({stats,clouds,sideUm,size},gpu);
        const sum=(arr,c)=>arr.reduce((s,v,i)=>s+(i%3===c?v:0),0);
        const mass=[0,1,2].map(k=>sum(a.dye,k)*(sideUm/size)**2);
        const center=(40*size+40)*3;
        // Average four intensities through two overlapping dye clouds.
        let expected=0;
        for(const dx of [.125,.375])for(const dy of [.125,.375]){
            const B=3/(36*Math.PI)*(1-(dx*dx+dy*dy)/36)**2;
            expected+=.25*10**(-.1-B*(32+.04*8));
        }
        const transmission=new Float32Array(size*size*3);
        const origin=(128*size+128)*3;
        transmission.fill(1,origin,origin+3);
        const t=(await ReferenceGPU.scan({transmission,sideUm,size},64,gpu)).transmission;
        const energy=[0,1,2].map(k=>sum(t,k)*16);
        const peak=[...t.slice((32*64+32)*3,(32*64+32)*3+3)];
        return {mass,energy,peak,overlap:Math.abs(a.transmission[center]-expected)};
    }""")
    for mass, target in zip(result["mass"], (32, 8, 8)):
        assert abs(mass - target) < .001, result
    assert result["overlap"] < 1e-6, result
    assert all(abs(v-1) < 1e-5 for v in result["energy"]), result
    red, green, blue = result["peak"]
    assert 0 < red < green < blue, result
    print("Integrated dye mass, overlapping absorption and spectral impulse", result)


def check_controls(page):
    result = page.evaluate("""async () => {
        const size=96,transmission=new Float32Array(size*size).fill(.625);
        const patch={transmission,size,sideUm:64};
        const clouds={x:[1],y:[1],radius:[2],mass:[1],channel:[0]};
        const stats={baseRGB:[.1,.1,.1],direct:[1,0,0,0,1,0,0,0,1]};
        const tasks=[opts=>ReferenceGPU.scan(patch,27,opts),
                     opts=>ReferenceGPU.project({...patch,clouds,stats},opts)];
        const aborted=[],progress=[];
        for(const task of tasks)for(const backend of ['gpu','cpu']){
            const ctl=new AbortController();
            try{
                await task({backend,signal:ctl.signal,
                    onProgress:p=>{if(p.fraction>0)ctl.abort()}});
            }catch(e){aborted.push(e.name)}
            const steps=[];
            await task({backend,onProgress:p=>steps.push(p.fraction)});
            progress.push(steps[0]===0&&steps.at(-1)===1&&steps.length>=4&&
                          steps.every((v,i)=>!i||v>=steps[i-1]));
        }
        // Simulate a browser lacking floating-point blending. Its scanner
        // can still use WebGL even when projection must run on the CPU.
        const proto=WebGL2RenderingContext.prototype,get=proto.getExtension;
        proto.getExtension=function(name){
            return name==='EXT_float_blend'?null:get.call(this,name);
        };
        try{
            const fallback=await tasks[1]({});
            const scan=await tasks[0]({});
            return {aborted,progress,backend:fallback.backend,reason:fallback.reason,
                scan:scan.backend,flat:scan.transmission.every(v=>Math.abs(v-.625)<1e-6)};
        }finally{proto.getExtension=get}
    }""")
    assert result["aborted"] == ["AbortError"]*4 and all(result["progress"]), result
    assert result["backend"] == "CPU" and "blending" in result["reason"], result
    assert result["scan"] == "WebGL 2" and result["flat"], result
    print("Cancellation, retry, progress and fallback", result)


def benchmark(page):
    result = page.evaluate("""async () => {
        const size=1024,sideUm=256,count=480000;
        let seed=12343;
        const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
        const series=f=>Float32Array.from({length:count},f);
        const clouds={x:series(()=>sideUm*rand()),y:series(()=>sideUm*rand()),
            radius:series(()=>rand()*1.4+1.25),mass:series(()=>rand()*.37),
            channel:Uint8Array.from({length:count},()=>Math.floor(rand()*3))};
        const stats={baseRGB:[.12,.35,.55],direct:[1,.03,.08,.04,1,.05,.1,.1,1]};
        const result={};
        let prev;
        for(const backend of ['gpu','cpu']){
            const start=performance.now();
            const p=await ReferenceGPU.project({size,sideUm,clouds,stats},{backend});
            const next=performance.now();
            const s=await ReferenceGPU.scan(p,512,{backend});
            result[backend]=[Math.round(next-start),Math.round(performance.now()-next)];
            if(prev){
                result.error=s.transmission.reduce((m,v,i)=>Math.max(m,Math.abs(v-prev[i])),0);
            }
            prev=s.transmission;
        }
        return result;
    }""")
    assert result["error"] < 1e-5, result
    print("480k synthetic clouds, 1024 -> 512, [projection, detector] ms", result)


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True)
        page = browser.new_page()
        errors, requests = [], []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("request", lambda r: requests.append(r.url) if r.url.startswith("http") else None)
        page.context.set_offline(True)
        load(page)
        check_solver(page)
        check_integrals(page)
        check_controls(page)
        benchmark(page)
        assert not errors and not requests, (errors, requests)
        browser.close()
