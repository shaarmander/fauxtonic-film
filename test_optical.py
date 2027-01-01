"""Production-only scanner and GPU checks. Run offline with a real browser."""
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright
from browser_checks import wait_for_state

target = sys.argv[1] if len(sys.argv)>1 else "docs/index.html"
url = target if target.startswith("https://") else Path(target).resolve().as_uri()


def check(browser, mode):
    page = browser.new_page(viewport={"width":1280,"height":860},reduced_motion="reduce")
    errors = []
    page.on("pageerror",lambda err:errors.append(str(err)))
    if mode == "missing":
        page.add_init_script("Object.defineProperty(navigator,'gpu',{value:undefined})")
    if mode == "rejected":
        page.add_init_script("""Object.defineProperty(navigator,'gpu',{value:{
            requestAdapter:async()=>{throw Error("no suitable adapter")}
        }})""")
    if url.startswith('file:'):
        page.context.set_offline(True)
    page.goto(url+'?lab=portra400')
    page.context.set_offline(True)
    page.on("request",lambda r:errors.append(r.url) if r.url.startswith(("http:","https:")) else None)
    assert not page.locator('#micro,#loupe,#grainZoom,#hp5Open,#hpLab').count()
    assert page.evaluate("typeof initializeBench==='undefined' && typeof Portra==='undefined' && typeof HP5==='undefined'")
    page.click('#beginFilm')
    page.click('#filmSample')
    wait_for_state(page,"!!source && !busy && displayToken===token && !queued",90000)
    assert page.evaluate("settings.physicalScan===1 && stockList[settings.stock].id==='portra400'")
    assert page.locator("#scannerType button").all_text_contents()==["Fast","Optical"]
    page.keyboard.press('m')
    page.keyboard.press('g')
    assert page.evaluate("zoom===1 && !document.querySelector('dialog[open]')")
    result=page.evaluate("""async (mode)=>{
        const timings={},g=lab.g;
        const check=(val,msg)=>{if(!val)throw Error(msg)};
        const w=screenW,h=screenH,rect=[...viewport],before=[lab.exposures,lab.revisions];
        const pixels=()=>lab.pixels('resolved',w,h);
        const original=pixels();
        const backend=lab.opticalBackend;
        const scan=async(label,cfg,view=0,roi=rect)=>{
          const t=performance.now();
          const progress=[];
          await lab.scan(cfg,view,roi,w,h,f=>progress.push(f));
          g.bindFramebuffer(g.FRAMEBUFFER,null);
          g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,new Uint8Array(4));
          timings[label]=Math.round((performance.now()-t)*10)/10;
          check(progress[0]===0&&progress.at(-1)===1&&progress.every((x,i)=>!i||x>=progress[i-1]),'progress');
        };
        function compare(a,b){
          let max=0,sum=0;
          for(let i=0;i<a.length;i++){
            const d=a[i]-b[i];sum+=d*d;max=Math.max(max,Math.abs(d));
          }
          return {max,rms:Math.sqrt(sum/a.length)};
        }
        const print=lab.pixels('output',w,h);
        await scan('contrast',{...settings,contrast:133});
        check(lab.opticalCached&&compare(original,pixels()).max===0,'contrast must reuse detector');
        check(compare(print,lab.pixels('output',w,h)).max>.01,'print did not change');
        await scan('negative',settings,1);
        check(lab.opticalCached&&compare(original,pixels()).max===0,'negative measurement');
        const gl=performance.now();
        lab.scan(settings,0,rect,w,h);
        const reference=pixels();
        timings.webGL=Math.round(performance.now()-gl);
        const delta=compare(original,reference);
        check(delta.rms<.00015&&delta.max<.002,'detector error '+JSON.stringify(delta));
        if(mode==='auto'){
          const shifted=[.025,.03,.94,.96];
          let aborted=false;
          try{await lab.scan(settings,0,shifted,w,h,f=>{if(f>0&&f<1)throw new DOMException('Stopped','AbortError')})}
          catch(e){if(e.name!=='AbortError')throw e;aborted=true}
          check(aborted,'missing cancellation');
          await scan('newArea',settings,0,shifted);
          check(!lab.opticalCached,'aborted result retained');
          const patch=pixels();
          lab.scan(settings,0,shifted,w,h);
          const areaError=compare(patch,pixels());
          check(areaError.rms<.00015&&areaError.max<.002,'shifted area error '+JSON.stringify(areaError));
          await scan('fit',settings);
          check(lab.opticalCached&&compare(original,pixels()).max===0,'lost full view');
        }
        check(before[0]===lab.exposures&&before[1]===lab.revisions,'altered negative');
        const altered={...settings,ev:settings.ev+.5};
        const start=performance.now();
        lab.setup(altered,stats);
        await scan('newScan',altered);
        timings.newExposure=Math.round(performance.now()-start);
        check(!lab.opticalCached&&lab.exposures>before[0]&&lab.revisions>before[1],'stale exposure');
        check(compare(original,pixels()).max>.01,'stale detector');
        return {backend,reason:lab.opticalReason,delta,timings,log:$('scanEvents').textContent.slice(-110)};
    }""",mode)
    print(mode,result,flush=True)
    if mode!='auto':
        assert result["backend"]=="WebGL 2"
    if '--require-webgpu' in sys.argv and mode=='auto':
        assert result["backend"]=="WebGPU",result
    assert not errors,errors[:3]
    page.close()


with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="chrome")
    for case in ('auto','missing','rejected'):
        check(browser,case)
    browser.close()
