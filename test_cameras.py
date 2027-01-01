"""Guided camera startup, local import, metering, switches and sample, offline."""
import io
import math
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

from browser_checks import wait_for_state


url=Path(sys.argv[1] if len(sys.argv)>1 else 'docs/index.html').resolve().as_uri()
errors=[]
remote=[]


def open_picker(browser, touch=False):
    page=browser.new_page(viewport=dict(width=390,height=844) if touch else dict(width=1280,height=830),
                          is_mobile=touch,has_touch=touch)
    page.context.set_offline(True)
    page.on('request',lambda r:remote.append(r.url) if r.url.startswith(('https:','http:')) else None)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    page.goto(url)
    assert page.locator('#beginFilm').is_visible()
    assert page.locator('#splash button').count()==1
    assert page.locator('#cameraGate').is_hidden()
    page.click('#beginFilm')
    wait_for_state(page,"!!lab && !$('cameraGate').hidden && !busy")
    assert page.locator('#cameraModel').is_visible()
    assert page.inner_text('#gateName')=='Pentax K1000'
    assert page.locator('#cameraDots button').count()==3
    assert page.evaluate("!source && frameId===0 && document.querySelector('main').inert")
    return page


def update(action):
    frame=page.evaluate('frameId')
    action()
    wait_for_state(page,f'!busy && !queued && frameId>{frame}')


def select(control,value):
    update(lambda:page.select_option('#'+control,str(value)))


def camera_image():
    png=page.locator('#cameraModel').screenshot()
    image=np.asarray(Image.open(io.BytesIO(png)).convert('RGB'),dtype=np.float32)
    assert image.std()>10, 'Camera viewport is blank'
    return image


def check_camera(name,stock,lens,aperture,shutter,ev):
    assert page.inner_text('#roomTitle')==name
    assert page.locator('#cameraControls').is_visible()
    assert page.locator('#cameraGate').is_hidden()
    assert page.locator('#camAperture').is_enabled()==aperture
    assert page.locator('#camShutter').is_enabled()==shutter
    assert page.evaluate('[stockList[settings.stock].id,settings.lens]')==[stock,lens]
    assert abs(page.evaluate('settings.ev')-ev)<.002
    assert page.evaluate("stage.classList.contains('compare') && $('compare').getAttribute('aria-pressed')==='true'")
    assert page.evaluate("source.name==='ramp' && originalRaster.width===384 && !lab.frozen")


with TemporaryDirectory() as tmp,sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome',headless=True)
    page=open_picker(browser)
    pentax=camera_image()
    box=page.locator('#cameraModel').bounding_box()
    x,y=box['x']+box['width']/2,box['y']+box['height']/2
    page.mouse.move(x,y)
    page.mouse.down()
    page.mouse.move(x+.25*box['width'],y+20,steps=3)
    page.mouse.up()
    assert np.mean(np.abs(camera_image()-pentax))>3
    page.click('#nextCamera')
    assert page.inner_text('#gateName')=='Olympus XA'
    olympus=camera_image()
    page.keyboard.press('ArrowRight')
    assert page.inner_text('#gateName')=='Canon AE-1'
    canon=camera_image()
    for a,b in [(pentax,olympus),(pentax,canon),(olympus,canon)]:
        assert np.mean(np.abs(a-b))>2
    page.click('#cameraDots button:first-child')
    assert page.inner_text('#gateName')=='Pentax K1000'
    ramp=Path(tmp)/'ramp.png'
    Image.fromarray(np.tile(np.linspace(45,180,384,dtype=np.uint8),(256,1))).save(ramp)
    with page.expect_file_chooser() as chooser:
        page.click('#cameraFile')
    update(lambda:chooser.value.set_files(ramp))
    check_camera('Pentax K1000','portra400',1,True,True,0)
    digest="checksum(lab.pixels('output',lab.w,lab.h))"
    baseline=page.evaluate(digest)
    select('camAperture',8)
    assert abs(page.evaluate('settings.ev')-2*math.log2(5.6/8))<.002
    assert page.evaluate(digest)!=baseline
    select('camShutter',60)
    manual_ev=math.log2(125/60*(5.6/8)**2)
    assert abs(page.evaluate('settings.ev')-manual_ev)<.002
    select('stock',page.evaluate("stockList.findIndex(s=>s.id==='portra800')"))
    assert abs(page.evaluate('settings.ev')-manual_ev-1)<.002
    assert 'ISO 800' in page.inner_text('#meterNote')
    page.click('#chooseCamera')
    page.click('#nextCamera')
    update(lambda:page.click('#cameraFile'))
    check_camera('Olympus XA','gold200',3,True,False,0)
    select('camAperture',8)
    assert abs(float(page.input_value('#camShutter'))-125*.5*(5.6/8)**2)<.002
    update(lambda:page.check('#camBacklight'))
    assert abs(page.evaluate('settings.ev')-1.5)<.002
    page.click('#chooseCamera')
    page.click('#nextCamera')
    update(lambda:page.click('#cameraFile'))
    check_camera('Canon AE-1','hp5plus',1,False,True,0)
    select('camShutter',500)
    assert page.evaluate('settings.aperture===2.8 && settings.ev===0')
    select('camShutter',1000)
    assert page.evaluate('settings.aperture===2.8 && settings.ev===-1')
    update(lambda:page.click('#manualRoom'))
    assert page.locator('#cameraControls').is_hidden()
    assert page.locator('#exposure').is_visible()
    assert page.evaluate("!cameras.active && source.name==='ramp' && settings.ev===-1")
    page.close()

    phone=open_picker(browser,True)
    for w,h in [(320,650),(690,380),(390,844)]:
        phone.set_viewport_size(dict(width=w,height=h))
        assert phone.evaluate("[$('cameraGate'),document.documentElement].every(el=>el.scrollWidth<=el.clientWidth+1)")
    phone.tap('#previousCamera')
    assert phone.inner_text('#gateName')=='Canon AE-1'
    phone.tap('#cameraSample')
    wait_for_state(phone,"!busy && source?.sample==='rocket' && frameId>0")
    assert phone.locator('#line').is_visible()
    assert phone.locator('#compareHint').is_visible()
    assert phone.evaluate("settings.lens===1 && stockList[settings.stock].mono===1")
    assert not remote,remote
    assert not errors,errors
    browser.close()
    print('Offline camera picker, local import, three meter modes, stock, sample and darkroom passed.')
