"""Exercise the live picker, the approval gate and the legacy recipe compatibility path."""
from copy import deepcopy
import json
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright
from calibration.reference import HERE, passes, fingerprint, STOCKS

local=Path('docs/index.html').resolve().as_uri()
url=sys.argv[1] if len(sys.argv)>1 else local
if not url.startswith(('https://','file://')):
    url=Path(url).resolve().as_uri()
records=json.loads((HERE/'tone.json').read_text())
for k in STOCKS:
    r=records[k]
    assert passes(k,r) and fingerprint(k,r)==r['inputs']
    bad=deepcopy(r)
    bad['checks'][0]['after'][0]+=.5
    assert not passes(k,bad) and fingerprint(k,bad)!=bad['inputs']
    bad=deepcopy(r)
    bad['offsets'][0]+=.1
    assert fingerprint(k,bad)!=bad['inputs']

with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome')
    for width,height in [(390,844),(1280,830),(360,640),(320,568)]:
        page=b.new_page(viewport=dict(width=width,height=height),reduced_motion='reduce')
        errors=[]
        page.on('pageerror',lambda e:errors.append(e))
        if url.startswith('file:'):page.context.set_offline(True)
        page.goto(url)
        page.context.set_offline(True)
        page.click('#beginFilm')
        page.wait_for_selector('#toneBadge:visible')
        assert page.evaluate('stockList.filter(s=>s.tone).map(s=>s.id).sort()')==sorted(STOCKS)
        assert page.evaluate("validSettings(withProfile({...defaults,stock:0,toneVersion:undefined,stockId:'hp5plus'}))===false")
        assert page.evaluate("withProfile({stockId:'hp5plus'}).toneVersion===0 && defaults.toneVersion===1")
        assert page.evaluate("$('filmGate').scrollWidth<=innerWidth+1")
        assert page.locator('#filmFile').bounding_box()['y']<height
        page.wait_for_timeout(280)
        page.screenshot(path=f'target/gate-{width}.png')
        page.click('#toneBadge')
        assert page.is_visible('#toneDetail') and 'Kodak' in page.inner_text('#toneHeading')
        assert page.locator('#toneCurve circle').count()==8
        assert page.evaluate("$('toneDetail').scrollWidth<=$('toneDetail').clientWidth+1")
        page.screenshot(path=f'target/tone-{width}.png')
        page.keyboard.press("Escape")
        assert page.is_hidden('#toneDetail')
        page.click('#nextFilm')
        assert page.is_hidden('#toneBadge')
        page.click('#filmBrowse')
        page.fill('#stockSearch','calibrated')
        assert page.locator('#stockChoices .toneMark').count()==2
        page.fill('#stockSearch','hp5')
        page.click('#stockChoices button')
        assert page.is_visible('#toneBadge')
        page.click('#toneBadge')
        assert 'HP5' in page.inner_text('#toneHeading')
        assert 'ilfordphoto' in page.get_attribute('#toneSource','href')
        assert page.locator('#toneCurve circle').count()==5
        page.click('#toneDetail .close')
        assert not errors,errors
        page.close()
        print(width,'passed')
    b.close()
