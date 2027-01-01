"""Offline checks for the clean, sponsored and expired launch surfaces."""
from pathlib import Path
from tempfile import TemporaryDirectory
from datetime import date,timedelta
from playwright.sync_api import sync_playwright
from browser_checks import wait_for_state
from sponsor import stage

today=date.today()
campaign={'site':'https://film.example','name':'Studio & Friends','url':'https://partner.example/',
          'start':str(today-timedelta(days=2)),'end':str(today+timedelta(days=2))}
for unsafe in [dict(url='javascript:alert(1)'),dict(name='<img>'),dict(url='https://admin:pass@example.com'),
               dict(site='https://example.com/'),dict(end=campaign['start']),dict(tracking=True)]:
    try:stage({**campaign,**unsafe})
    except ValueError:continue
    raise AssertionError(unsafe)

with TemporaryDirectory() as tmp, sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome',headless=True)
    for case in ['clean','sponsored','wrong origin','expired','offline']:
        page=browser.new_page(viewport={'width':375,'height':800},is_mobile=True,has_touch=True)
        page.context.set_offline(True)
        errors=[]; requests=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        config=dict(campaign)
        if case=='expired':
            config.update(start=str(today-timedelta(days=4)),end=str(today-timedelta(days=2)))
        file=Path('docs/index.html') if case=='clean' else stage(config,output=Path(tmp)/'index.html')
        origin='https://other.example' if case=='wrong origin' else campaign['site']
        def serve(route):
            if route.request.url==origin+'/':
                route.fulfill(path=file,content_type='text/html')
            else:
                requests.append(route.request.url)
                route.abort()
        page.route('https://**',serve)
        page.goto((file.resolve().as_uri() if case=='offline' else origin+'/')+'#guide')
        wait_for_state(page,"!!lab && $('fieldGuide').open")
        assert page.evaluate("Array.from(document.querySelectorAll('.guidePrints img')).every(i=>i.complete && i.naturalWidth===460)")
        live=case=='sponsored'
        assert page.locator('#fieldGuide .sponsorLine').is_visible()==live
        if live:
            link=page.locator('#fieldGuide .sponsorLine a')
            assert link.get_attribute('href')==campaign['url']
            assert set(link.get_attribute('rel').split())=={'sponsored','noopener','noreferrer'}
            assert page.evaluate("document.querySelector('#fieldGuide').scrollWidth<=document.querySelector('#fieldGuide').clientWidth")
            page.screenshot(path='target/guide-phone.png')
        page.click('#fieldGuide .head .close')
        assert page.locator('#cameraGate .sponsorLine').is_visible()==live
        if live:
            page.screenshot(path='target/sponsor-phone.png')
            page.tap('#cameraSample')
            wait_for_state(page,'frameId>0 && !busy')
            assert not page.locator('.sponsorLine:visible').count()
        assert not errors and not requests,(errors,requests)
        page.close()
    browser.close()
    print('Guide, clean build, live placement, expiry, offline and origin isolation passed.')
