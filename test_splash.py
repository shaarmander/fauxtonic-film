"""Offline entry point, registered close-up, motion and pointer checks."""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_checks import wait_for_state

url=Path(sys.argv[1] if len(sys.argv)>1 else 'docs/index.html').resolve().as_uri()
errors=[]

def open_page(browser,touch):
    page=browser.new_page(viewport=dict(width=390,height=844),is_mobile=touch,has_touch=touch,
                          reduced_motion='reduce' if touch else 'no-preference')
    page.context.set_offline(True)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda r:errors.append(r.url) if r.url.startswith(('http:','https:')) else None)
    page.on('filechooser',lambda _:errors.append('unexpected file picker'))
    page.goto(url)
    page.evaluate('document.fonts.ready')
    wait_for_state(page,"$('demoDigital').naturalWidth===640 && $('demoDetail').querySelector('img').naturalWidth===600")
    assert page.locator('#learnFilm').is_visible() and page.locator('button:visible').count()==1 and page.locator('#beginFilm').is_visible()
    assert page.locator('#splashHeadline').text_content().strip()=='Convert DIGITAL into VIRTUAL film'
    assert page.locator('#splashHeadline img').count()==0
    assert page.locator('#splashHeadline strong').text_content()=='VIRTUAL'
    assert page.evaluate("""[...document.querySelectorAll('#splashHeadline, #splashHeadline strong, .inkRoll i, #tourStory h1, #tourStory h2')].every(el=>getComputedStyle(el).fontFamily.includes('MobiCat Ink'))""")
    assert page.locator('.splashCopy p').text_content()=='More than a filter, a physics simulation'
    assert page.locator('#filmGate').is_hidden() and page.evaluate('!lab && !source')
    assert not page.locator('.sponsorLine:visible').count()
    return page

def layout(page,w,h):
    page.set_viewport_size(dict(width=w,height=h))
    page.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))')
    check=page.evaluate("""()=>{
        const size=s=>document.querySelector(s).getBoundingClientRect();
        const r=size('#demoWipe'), m=size('#demoDetail'), box=size('#detailTrace rect');
        const s=$('splash'), d=$('demoDigital'), c=document.querySelector('#demoDetail canvas');
        const [x,y,w,h]=$('demoDetail').dataset.region.split(',').map(Number);
        const k=Math.max(r.width/d.naturalWidth,r.height/d.naturalHeight);
        const left=r.left+r.width/2+k*(x-d.naturalWidth/2);
        const top=r.top+r.height/2+k*(y-d.naturalHeight/2);
        const matches=Math.abs(box.left-left)<1.5 && Math.abs(box.top-top)<1.5 && Math.abs(box.width-w*k)<1.5;
        const rgba=c.getContext('2d').getImageData(0,0,w,h).data;
        const copy=document.createElement('canvas').getContext('2d');
        copy.drawImage(d,x,y,w,h,0,0,w,h);
        const original=copy.getImageData(0,0,w,h).data;
        const title=size('#splashHeadline'),strip=size('.inkRoll svg');
        return {legible:title.left>=0 && title.right<=s.clientWidth+1 && strip.bottom<=size('.splashCopy p').top && size('.pixelType svg').width>90,
            fits:s.scrollWidth<=s.clientWidth+1 && s.scrollHeight<=s.clientHeight+1,
            separated:m.left>size('.demoLabel.digital').right && m.right<size('.demoLabel.film').left &&
                     m.bottom<box.top-8 && box.bottom<size('.demoDivider i').top,
            registered:matches, exact:c.width===w && c.height===h && rgba.every((v,i)=>v===original[i]),
            crisp:getComputedStyle(c).imageRendering==='pixelated'};
    }""")
    assert all(check.values()),(w,h,check)

def pct(page):
    return int(page.locator('#demoWipe').get_attribute('aria-valuenow'))

with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome',headless=True)
    page=open_page(browser,True)
    for w,h in [(320,568),(360,640),(375,667),(414,896),(568,320),(812,375),(768,1024),(1280,720),(1440,900),(390,844)]:
        layout(page,w,h)
    assert pct(page)==50
    assert page.evaluate("document.fonts.check('24px MobiCat Ink')")
    page.close()
    # Use a fresh phone for the drag. Multiple consecutive changes to emulated
    # device metrics suppress the next click in Chrome's gesture recognizer.
    page=open_page(browser,True)
    r=page.locator('#demoWipe').bounding_box()
    session=page.context.new_cdp_session(page)
    for event,fraction in [('Start',.5),('Move',.23),('Move',.85),('End',None)]:
        points=[] if fraction is None else [dict(x=r['x']+fraction*r['width'],y=r['y']+r['height']/2,id=1)]
        session.send('Input.dispatchTouchEvent',dict(type='touch'+event,touchPoints=points))
    assert abs(pct(page)-85)<=1
    page.tap('#beginFilm')
    wait_for_state(page,"!!lab && !$('filmGate').hidden && $('splash').hidden",10000)
    assert page.inner_text('#gateName')=='Kodak Portra 400'
    page.close()

    page=open_page(browser,False)
    wait_for_state(page,"+$('demoWipe').getAttribute('aria-valuenow')>68",7500)
    wait_for_state(page,"+$('demoWipe').getAttribute('aria-valuenow')<32",7500)
    r=page.locator('#demoWipe').bounding_box()
    for n in [.4,.75]:
        page.mouse.move(r['x']+n*r['width'],r['y']+r['height']/2)
        if n==.4:page.mouse.down()
    page.mouse.up()
    page.wait_for_timeout(350)
    assert pct(page)==75
    for key,n in [('Home',0),('ArrowRight',5),('End',100),('ArrowLeft',95)]:
        page.locator('#demoWipe').press(key)
        assert pct(page)==n
    page.keyboard.press('Tab')
    assert page.evaluate("document.activeElement.id==='beginFilm'")
    page.keyboard.press('Enter')
    wait_for_state(page,"!!lab && !$('filmGate').hidden && $('splash').hidden",10000)
    assert not errors,errors
    browser.close()
    print('Splash, registered pixel crop, scan, ten layouts, automatic sweep, reduced motion, touch, mouse and keyboard OK.')
