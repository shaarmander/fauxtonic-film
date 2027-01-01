"""Test the offline color lab, real progress events and local checkpoints in Chrome."""
import json
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright
from browser_checks import wait_for_state

root=next((s for s in sys.argv if s.startswith("https://")),Path("target/labs.html").resolve().as_uri())
with sync_playwright() as pw:
    errors=[]
    b=pw.chromium.launch(channel='chrome')
    for width,height in [(1280,860),(375,812)]:
        page=b.new_page(viewport=dict(width=width,height=height),has_touch=width<600,reduced_motion='reduce')
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('request',lambda r:errors.append(r.url) if r.url.startswith(('http:','https:')) and r.url!=root+'?lab=portra400' else None)
        if root.startswith("file:"):page.context.set_offline(True)
        page.goto(root+'?lab=portra400')
        page.context.set_offline(True)
        wait_for_state(page,"$('hpLab').open||!!$('gateStatus').textContent&&!busy",90000)
        assert page.evaluate("!!source&&!busy&&$('hpLab').open&&stockList[settings.stock].id==='portra400'"),errors
        assert page.evaluate("settings.physicalScan===1&&$('scanEvents').textContent.includes('Optical scan')")
        page.evaluate("""()=>{
            window.measurements=[];
            new MutationObserver(()=>{
                measurements.push([$('hpProgress').value,$('hpStatus').textContent,$('hpWorkers').textContent]);
            }).observe($('hpTrack'),{subtree:true,childList:true,attributes:true});
        }""")
        if '--capture' in sys.argv:page.screenshot(path=f'target/labReady{width}.png')
        if width<600:page.select_option('#hpBackend','cpu')
        page.click('#hpRun')
        wait_for_state(page,"$('hpProgress').value>0||$('hpStop').hidden")
        if '--capture' in sys.argv:page.screenshot(path=f'target/labRun{width}.png')
        wait_for_state(page,"$('hpStop').hidden",120000)
        print(width,page.inner_text('#hpStatus'),page.inner_text('#hpTotals'),errors,flush=True)
        assert page.locator('#hpLayers tr').count()==19
        readings=page.evaluate("measurements")
        assert any(0<t[0]<1 for t in readings)
        assert all(a[0]<=b[0] for a,b in zip(readings,readings[1:])) and readings[-1][0]==1
        steps=page.text_content("#hpHistoryList")
        for key in ['Tracing photons','Developing dyes','Bleaching silver','Fixing silver halide','Washing gelatin','Integrating horizontal diffraction','Integrating vertical diffraction']:
            assert key in steps,(steps,key)
        assert page.evaluate("$('hpLab').scrollWidth<=$('hpLab').clientWidth")
        page.click('#hpScan')
        print(page.inner_text('#hpReadout'),flush=True)
        assert 'Nearest grain' in page.inner_text('#hpReadout')
        if '--capture' in sys.argv:page.screenshot(path=f'target/labDone{width}.png')
        for mode in (1,2):
            page.click(f'#hpViews [data-val="{mode}"]')
            assert page.evaluate("$('hpScan').width===64")
        for locator in ('#hpReport','#hpSave'):
            with page.expect_download() as event:page.click(locator)
            dl=event.value
            if locator=='#hpReport':
                report=json.loads(dl.path().read_text())
                assert report['stock']=='portra400' and report['stats']['c41Seconds']==195
                assert report['processing']['stages'] and report['stats']['packets']>100000
            else:assert dl.path().read_bytes()[:4]==b'\x89PNG'
        page.click('#hpArea [data-val="1"]')
        page.click('#hpRun')
        wait_for_state(page,"$('hpWorkers').textContent.includes('Tile')",20000)
        page.click('#hpStop')
        wait_for_state(page,"$('hpStatus').textContent.startsWith('Stopped')")
        assert page.evaluate("$('hpProgress').value<1&&$('hpSave').disabled")
        page.keyboard.press('Escape')
        wait_for_state(page,"!$('hpLab').open")
        if width>600 and '--frame' in sys.argv:
            result=page.evaluate("""async()=>{
              const args={field:lab.hp5Field,settings:{...settings},stock:stockList[settings.stock],samples:1};
              const geom=hpFrameJob.geometry(args);
              const values={}, stages=new Set();
              const run=async()=>hpFrameJob.run(args,{signal:new AbortController().signal,save:true,indices:[0],
                onTile:(i,v)=>{
                  if(values[i]&&values[i].t.some((p,j)=>p!==v.t[j]))throw Error('changed on replay');
                  values[i]=v;
                },onProgress:s=>s.workers.forEach(p=>stages.add(p.phase))});
              try{
                const first=await run(),second=await run();
                const v=values[0];
                return {first,second,stages:[...stages],pixels:v.t.length,base:v.baseRGB,
                  valid:v.t.every(p=>p>0&&p<=1),devices:v.deviceLog};
              }finally{await hpFrameJob.clear()}
            }""")
            print(result,flush=True)
            assert result['first']['done']==1 and result['second']['restored']==1 and result['valid']
            assert result['pixels']==32*32*3 and len(result['base'])==3
            assert 'Optical scan' in result['stages']
        page.close()
    b.close()
    assert not errors,errors[:4]
    print("Portra 400 detail, progress, inspect, measurements, export and cancellation passed.")
