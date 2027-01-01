"""Original vs film, two-finger gestures and phone export in offline Chrome."""
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

from browser_checks import wait_for_state


url = Path(sys.argv[1] if len(sys.argv)>1 else 'docs/index.html').resolve().as_uri()+'?studio=1'
errors=[]


def start(browser, touch):
    page=browser.new_page(viewport=dict(width=390,height=844) if touch else dict(width=1280,height=820),
                          is_mobile=touch,has_touch=touch,accept_downloads=True)
    page.context.set_offline(True)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    page.goto(url)
    wait_for_state(page,'frameId>0 && !busy')
    page.evaluate('filmCompare()')
    wait_for_state(page,"!queued && stage.classList.contains('compare')")
    assert page.locator('#compareHint').is_visible()
    return page


def download(page, path):
    with page.expect_download() as export:
        page.click('#download')
    export.value.save_as(path)
    wait_for_state(page,'!busy')
    return np.asarray(Image.open(path).convert('RGB'))


def touch_gestures(page):
    session=page.context.new_cdp_session(page)
    r=page.locator('#frame').bounding_box()
    cx,cy=r['x']+r['width']/2,r['y']+r['height']/2

    def event(kind,*points):
        session.send('Input.dispatchTouchEvent',dict(
            type='touch'+kind,touchPoints=[dict(x=cx+x,y=cy+y,id=i) for i,(x,y) in enumerate(points)]))

    fixed=page.evaluate('[lab.exposures,lab.revisions]')
    event('Start',(0,0))
    event('Move',(65,0))
    event('End')
    assert page.evaluate('split>.6 && !$("compareHint").offsetWidth')
    page.evaluate('divider(.5)')
    event('Start',(-36,0),(36,0))
    event('Move',(-71,0),(71,0))
    event('Move',(-108,0),(108,0))
    event('End')
    wait_for_state(page,'!queued && pointers.size===0')
    assert page.evaluate('Math.abs(split-.5)<.001 && Math.abs(zoom-3)<.05')
    event('Start',(-105,0))
    event('Move',(-68,17))
    event('End')
    assert page.evaluate('dx>30 && dy>12 && Math.abs(split-.5)<.001')
    event('Start',(0,0))
    event('Move',(-60,0))
    event('End')
    assert page.evaluate('split<.4 && dx>30 && dy>12')
    page.evaluate('fit()')
    wait_for_state(page,'!queued && !busy')
    assert page.evaluate('[lab.exposures,lab.revisions]')==fixed
    session.detach()


with TemporaryDirectory() as tmp,sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome',headless=True)
    desktop=start(browser,False)
    assert desktop.evaluate("scaled({w:6000,h:4000},8192)")==[6000,4000]
    box=desktop.locator('#frame').bounding_box()
    x,y=box['x']+box['width']/2,box['y']+box['height']/2
    desktop.mouse.move(x,y)
    desktop.mouse.down()
    desktop.mouse.move(x+.21*box['width'],y,steps=4)
    desktop.mouse.up()
    assert desktop.evaluate('Math.abs(split-.71)<.005')
    desktop.press('#line','End')
    assert desktop.get_by_role('slider',name='Original image coverage').get_attribute('aria-valuenow')=='100'
    desktop.press('#line','Home')
    desktop.press('#line','ArrowRight')
    assert desktop.evaluate('Math.abs(split-.01)<.001')
    # One-pixel alternating stripes would disappear in a smoothed thumbnail.
    stripes=np.tile([0,255],(1536,1536)).astype(np.uint8)
    photo=Path(tmp)/'stripes.png'
    Image.fromarray(stripes).save(photo)
    desktop.set_input_files('#file',photo)
    wait_for_state(desktop,"source?.name==='stripes' && !busy")
    desktop.evaluate("filmCompare();jump(.5,.5,135)")
    wait_for_state(desktop,'!queued')
    assert desktop.locator('#compareHint').is_hidden()
    assert desktop.evaluate("""()=>{
        const a=orig.getContext('2d').getImageData(0,0,screenW,1).data;
        const reds=new Set(a.filter((v,i)=>i%4===0));
        return originalRaster.width===3072 && reference.width===1600 &&
            reds.size===2 && reds.has(0) && reds.has(255);
    }""")
    desktop.evaluate('divider(1)')
    wait_for_state(desktop,'!pendingScan && displayToken===token')
    before=desktop.evaluate("""()=>{
        window.previousOutput=lab.tex.output;
        return checksum(lab.pixels('output',screenW,screenH));
    }""")
    desktop.click('#save')
    assert desktop.locator('#sharePhoto').is_hidden()
    scan=download(desktop,Path(tmp)/'film.png')
    assert np.unique(scan[:,:,0]).size>10
    assert desktop.evaluate("previousOutput===lab.tex.output && !busy && displayToken===token")
    assert desktop.evaluate("checksum(lab.pixels('output',screenW,screenH))")==before
    identity="[lab.nx,lab.ny,lab.pitch,checksum(lab.flags(800,300,96,96)),checksum(lab.pixels('bath',lab.nx/2,lab.ny/2))]"
    negative=desktop.evaluate(identity)
    archive=Path(tmp)/'desktop.silver'
    with desktop.expect_download() as result:
        desktop.click('#archive')
    result.value.save_as(archive)
    desktop.close()

    phone=start(browser,True)
    touch_gestures(phone)
    # Exercise secure file sharing without invoking the host's real share sheet.
    phone.evaluate("""()=>{
        window.results=[];window.reply='AbortError';
        navigator.canShare=({files})=>files.length===1 && files[0].type==='image/png';
        navigator.share=async({files})=>{
            const f=files[0];
            results.push([f.name,f.type,f.size,navigator.userActivation.isActive]);
            if(reply)throw new DOMException('Simulated response',reply);
        };
    }""")
    phone.click('#save')
    wait_for_state(phone,"!busy && !!shareFile")
    phone.click('#sharePhoto')
    assert phone.evaluate("exportDialog.open && results[0][2]>1000 && results[0][3]")
    phone.evaluate("reply='NotAllowedError'")
    phone.click('#sharePhoto')
    assert phone.locator('#sharePhoto').is_hidden()
    assert download(phone,Path(tmp)/'fallback.png').shape[:2]==(427,640)
    phone.evaluate("reply=''")
    phone.click('#save')
    wait_for_state(phone,"!busy && !!shareFile")
    phone.click('#sharePhoto')
    wait_for_state(phone,'!exportDialog.open')
    assert phone.evaluate("results.length===3 && results.every(([name,type])=>name.endsWith('.png') && type==='image/png')")
    for w,h in [(6000,4000),(4000,6000),(10000,1000)]:
        x,y=phone.evaluate(f"scaled({{w:{w},h:{h}}},8192)")
        assert max(x,y)<=4096 and x*y<=8000000
    panorama=Path(tmp)/'panorama.png'
    Image.new('L',(6000,750),160).save(panorama)
    phone.set_input_files('#file',panorama)
    wait_for_state(phone,"source.name==='panorama' && !busy")
    assert phone.evaluate("originalRaster.width===4096 && $('before').textContent==='Resampled'")
    phone.click('#save')
    wait_for_state(phone,"!busy && !!shareFile")
    assert phone.input_value('#quality')=='2560x320'
    phone.select_option('#quality','6000x750')
    assert phone.locator('#sharePhoto').is_hidden()
    assert phone.locator('#download').is_enabled()
    phone.click('#exportDialog .close')
    phone.set_input_files('#file',archive)
    wait_for_state(phone,"lab.frozen && !busy")
    assert phone.evaluate(identity)==negative
    assert phone.evaluate("originalRaster===reference && $('before').textContent==='Preview'")
    phone.evaluate("navigator.canShare=undefined")
    phone.click('#save')
    assert phone.locator('#sharePhoto').is_hidden()
    assert phone.locator('#download').is_enabled()
    assert not errors,errors
    browser.close()
    print('Comparison, crisp source pixels, pinch, pan, native share mock and downloads passed.')
