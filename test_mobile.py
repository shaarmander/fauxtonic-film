"""Phone editor, progressive Optical scan and output sizing. Run against a file or HTTPS."""
import sys,time
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_checks import wait_for_state
url=sys.argv[1] if len(sys.argv)>1 else Path('docs/index.html').resolve().as_uri()
if not url.startswith(('file:','https://')):url=Path(url).resolve().as_uri()
with sync_playwright() as p:
 b=p.chromium.launch(channel='chrome')
 page=b.new_page(viewport=dict(width=390,height=844),has_touch=True,is_mobile=True,device_scale_factor=3,reduced_motion='reduce')
 errors=[];requests=[]
 page.set_default_timeout(8500)
 page.on('pageerror',lambda ex:errors.append(str(ex)))
 page.goto(url)
 page.on('request',lambda r:requests.append(r.url[:100]) if r.url.startswith('http') else None)
 page.context.set_offline(True)
 press=page.tap
 def settled():
    wait_for_state(page,'!busy && !pendingScan && !queued && token===displayToken && frameId>0')
 def fits():
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1 && document.body.scrollHeight<=innerHeight+1 && $('phoneBar').getBoundingClientRect().bottom<=innerHeight+1 && $('scroll').scrollWidth<=$('scroll').clientWidth+1")
 def photo(name):
    page.screenshot(path='target/editor-'+name+'.png',scale='css')
 press('#beginFilm')
 wait_for_state(page,'!!lab')
 page.evaluate("""()=>{window.scans=[];const fn=lab.scan.bind(lab);lab.scan=(s,...a)=>{scans.push([s.physicalScan,lab.revisions,performance.now()]);return fn(s,...a)}}""")
 t=time.monotonic()
 press('#filmSample')
 wait_for_state(page,"frameId && !busy")
 print('First',round(time.monotonic()-t,3))
 settled()
 print('Final',round(time.monotonic()-t,3))
 assert page.evaluate("scans[0][0]===0 && scans.at(-1)[0]===1 && scans[0][1]===scans.at(-1)[1] && settings.physicalScan===1 && lab.exposures===1")
 assert page.evaluate("coverFrame && frame.clientHeight>innerHeight*.83 && frame.clientWidth>=innerWidth-1 && $('ruler').hidden")
 photo('fill');fits()
 press('#fillFrame');settled()
 assert page.evaluate("zoom===1 && !coverFrame && viewport[2]>.9999 && viewport[3]>.9999")
 press('#fillFrame');settled()
 press('#phoneCompare')
 assert page.locator('#line').is_hidden()
 press('#phoneCompare')
 press('#adjust')
 settled();fits();photo('adjust')
 assert page.is_visible('#ev')
 for name in ['develop','print','more','scan']:
    press('[data-pane="'+name+'"]')
    fits();photo(name)
 assert page.is_visible('#scannerType')
 press('#scannerType [data-val="0"]');settled()
 assert page.evaluate("!settings.physicalScan")
 press('[data-pane="light"]')
 page.locator('#ev').evaluate("el=>{el.value='.3';el.dispatchEvent(new Event('input'))}")
 settled()
 assert page.evaluate("settings.ev===0.3 && lab.exposures===2")
 press('[data-pane="more"]')
 assert page.is_visible('#archive') and page.is_visible('#in') and page.is_visible('#astronaut')
 for w,h in [(320,568),(710,390),(844,390),(390,844)]:
    page.set_viewport_size({'width':w,'height':h});page.wait_for_timeout(230)
    fits();photo('more'+str(w))
 press('#adjust')
 press('#save')
 assert page.input_value('#area')=='full'
 press('#exportDialog .close')
 page.wait_for_selector('#exportDialog',state='hidden')
 wait_for_state(page,'!busy')
 press('#phoneFilm')
 page.wait_for_selector('#filmGate')
 press('#gateEscape')
 page.wait_for_selector('#filmGate',state='hidden')
 assert page.evaluate("settings.ev===0.3")
 assert not errors and not requests,(errors,requests)
 print('Phone controls, orientation, progressive scan and export framing passed')
 b.close()
