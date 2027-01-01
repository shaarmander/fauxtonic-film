"""Check the offline walkthrough, HP5 detail, recovery and whole-image scheduler."""
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright
from browser_checks import wait_for_state

root=Path('target/labs.html').resolve().as_uri()
errors=[]
with sync_playwright() as a:
    b=a.chromium.launch(channel='chrome')
    for w,h in [(390,844),(1280,800)]:
        p=b.new_page(viewport={'width':w,'height':h},reduced_motion="reduce",has_touch=w==390)
        p.context.set_offline(True)
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.on('request',lambda r:errors.append(r.url) if r.url.startswith(('http:','https:')) else None)
        p.goto(root)
        p.click('#learnFilm',timeout=3000)
        wait_for_state(p,"!$('tour').hidden&&$('tourCaption').textContent")
        for i in range(12):
            if i:p.keyboard.press("ArrowDown")
            wait_for_state(p,f"$('tourCount').textContent===$('tourStory').children[{i}].dataset.tag",3000)
            assert p.evaluate("document.querySelector('#tour').scrollWidth<=innerWidth")
        p.click("#tourHP5",timeout=3000)
        p.click("#filmSample",timeout=5000)
        wait_for_state(p,"source&&!busy")
        assert p.evaluate("stockList[settings.stock].id==='hp5plus'")
        p.click('#hp5Open',timeout=3500)
        p.locator('#hpWidth').select_option('64')
        p.click('#hpMap')
        p.click('#hpRun')
        wait_for_state(p,"$('hpStop').hidden",90000)
        print(w,p.inner_text('#hpStatus'),p.inner_text('#hpTotals'),flush=True)
        assert p.locator('#hpLayers tr').count()==7
        assert p.evaluate("$('hpLab').scrollWidth<=$('hpLab').clientWidth")
        p.click('#hpScan')
        assert 'Nearest grain' in p.inner_text('#hpReadout')
        if '--capture' in sys.argv:p.screenshot(path=f'target/lab{w}.png')
        for j in ('Negative','Positive'):
            p.locator('#hpViews button',has_text=j).click()
            assert p.evaluate("$('hpScan').width===128")
        with p.expect_download() as dl:p.click('#hpSave')
        assert dl.value.suggested_filename.endswith('positive.png')
        with p.expect_download() as dl:p.click('#hpReport')
        assert dl.value.suggested_filename.endswith('.json')
        p.locator('#hpArea button').last.click()
        p.click('#hpRun');p.wait_for_timeout(310);p.click('#hpStop')
        wait_for_state(p,"$('hpStatus').textContent.startsWith('Stopped')")
        p.keyboard.press('Escape')
        wait_for_state(p,"!$('hpLab').open")
        if w==1280 and '--frame' in sys.argv:
            result=p.evaluate("""async()=>{
              const args={field:lab.hp5Field,settings:{...settings},stock:stockList[settings.stock],samples:1};
              const geom=hpFrameJob.geometry(args);
              let values={};
              const run=async indices=>hpFrameJob.run(args,{signal:new AbortController().signal,save:true,indices,
                onTile:(i,v)=>{if(values[i]&&values[i].t.some((p,j)=>p!==v.t[j]))throw Error('changed on replay');values[i]=v},
                onProgress:s=>{}});
              const last=geom.cols*geom.rows-1;
              const first=await run([0,last]);
              const second=await run([0,1,last]);
              const third=await run([1,0,last]);
              const reset=await run([0]);
              const avg=values[0].t.reduce((a,b)=>a+b,0)/values[0].t.length;
              await hpFrameJob.clear();
              return {first,second,third,reset,avg};
            }""")
            print(result,flush=True)
            assert [result[k]['restored'] for k in ('first','second','third','reset')]==[0,2,3,1]
            assert 0<result['avg']<1
        p.close()
    b.close()
    assert not errors,errors[:3]
    print("Tour, HP5 selection, measured detail, export and cancellation OK.")
