"""Film library, direct input, storage effects, roll persistence and mobile sample."""
import io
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
    assert page.locator('#filmGate').is_hidden()
    page.click('#beginFilm')
    wait_for_state(page,"!!lab && !$('filmGate').hidden && !busy")
    assert page.locator('#filmModel').is_visible()
    assert page.inner_text('#gateName')=='Kodak Portra 400'
    assert page.evaluate('stockList.length')==44
    assert page.evaluate("!source && frameId===0 && document.querySelector('main').inert")
    return page


def update(action):
    frame=page.evaluate('frameId')
    action()
    wait_for_state(page,f'!busy && !queued && frameId>{frame}')


def film_image():
    png=page.locator('#filmModel').screenshot()
    image=np.asarray(Image.open(io.BytesIO(png)).convert('RGB'),dtype=np.float32)
    assert image.std()>10, 'Film viewport is blank'
    return image


def control(key,value):
    update(lambda:page.evaluate("([k,v])=>{const el=$(k);el.value=v;el.dispatchEvent(new Event('input'))}",[key,value]))


with TemporaryDirectory() as tmp,sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome',headless=True)
    page=open_picker(browser)
    first=film_image()
    box=page.locator('#filmModel').bounding_box()
    x,y=box['x']+box['width']/2,box['y']+box['height']/2
    page.mouse.move(x,y)
    page.mouse.down()
    page.mouse.move(x+.25*box['width'],y+20,steps=3)
    page.mouse.up()
    assert np.mean(np.abs(film_image()-first))>3
    page.click('#nextFilm')
    assert page.inner_text('#gateName')=='Kodak Portra 800'
    page.keyboard.press('ArrowRight')
    assert page.inner_text('#gateName')=='Kodak Ektar 100'
    assert np.mean(np.abs(film_image()-first))>2
    assert page.evaluate("""()=>{
        const names=new Set();
        for(let i=0;i<stockList.length;i++){
          films.show(i);names.add($('gateName').textContent);
          if($('filmModel').getContext('webgl2').getError())return false;
        }
        return names.size===44;
    }""")
    page.click('#filmBrowse')
    page.fill('#stockSearch','portra 400')
    page.click('#stockChoices button')
    assert page.inner_text('#gateName')=='Kodak Portra 400'
    ramp=Path(tmp)/'ramp.png'
    Image.fromarray(np.tile(np.linspace(0,255,384,dtype=np.uint8),(256,1))).save(ramp)
    with page.expect_file_chooser() as chooser:
        page.click('#filmFile')
    update(lambda:chooser.value.set_files(ramp))
    assert page.evaluate("stage.classList.contains('compare') && lab.imaging==='img' && settings.lens===0 && !settings.age")
    assert page.locator('#lensPanel').is_hidden()
    digest="checksum(lab.flags(250,250,256,128))"
    baseline=page.evaluate(digest)
    page.click('#storage summary')
    control('age',15)
    aged=page.evaluate(digest)
    assert aged!=baseline
    assert page.evaluate("""()=>{
      const effect=(id,storageTemp=21,humidity=45,age=15)=>storageEffects(stockList.find(st=>st.id===id),{storageTemp,humidity,age});
      const low=effect('portra400',-18),normal=effect('portra400'),hot=effect('portra400',35);
      const mono=effect('hp5plus');
      const old=savedSettings();
      delete old.age;delete old.storageTemp;delete old.humidity;
      return validSettings(withProfile(old))&&withProfile(old).age===0&&
         !validSettings({...old,age:1,storageTemp:21,humidity:101})&&
         low.ageFog[0]>0&&low.ageFog[0]<normal.ageFog[0]&&normal.ageFog[0]<hot.ageFog[0]&&
         low.sensitivity[0]>normal.sensitivity[0]&&normal.sensitivity[1]>hot.sensitivity[1]&&
         effect('portra400',21,70).ageFog[1]>normal.ageFog[1]&&
         effect('portra800',-18).ageFog[1]>effect('portra160',-18).ageFog[1]&&
         new Set(mono.sensitivity).size===1&&new Set(mono.ageFog).size===1&&
         new Set(normal.sensitivity).size===3&&new Set(normal.ageFog).size===3;
    }""")
    update(lambda:page.click('#agePresets button:first-child'))
    assert page.evaluate(digest) not in (aged,baseline)
    control('storageTemp',21)
    assert page.evaluate(digest)==aged
    with page.expect_download() as rec:
        page.click('#recipe')
    control('age',0)
    assert page.evaluate(digest)==baseline
    update(lambda:page.set_input_files('#recipefile',rec.value.path()))
    assert page.evaluate(digest)==aged
    # A stored negative must keep its aged grain flags even after changing
    # controls and reading a file in a fresh load cycle.
    frozen=page.evaluate('lab.exposures')
    page.evaluate('''async ()=>{
       const blob=freezeNegative();
       await load(new File([blob],"aged.silver"));
    }''')
    assert page.evaluate("lab.frozen && $('storage').inert && settings.age===15")
    assert page.evaluate('lab.exposures')==frozen and page.evaluate(digest)==aged
    update(lambda:page.set_input_files('#file',ramp))
    assert page.evaluate("!lab.frozen && !$('storage').inert")
    page.click('#chooseFilm')
    page.click('#filmBrowse')
    page.fill('#stockSearch','hp5')
    page.click('#stockChoices button')
    update(lambda:page.click('#filmFile'))
    assert page.evaluate("stockList[settings.stock].id==='hp5plus' && source.name==='ramp' && settings.age===15")
    assert page.evaluate("""()=>{
        const bits=lab.flags(200,200,32,32);
        return bits.every((v,i)=>i%4===3||v===bits[i-i%4]);
    }""")
    update(lambda:page.click('#reset'))
    assert page.evaluate("stockList[settings.stock].id==='hp5plus' && settings.age===0")
    page.close()
    phone=open_picker(browser,True)
    for w,h in [(320,650),(690,380),(390,844)]:
        phone.set_viewport_size(dict(width=w,height=h))
        assert phone.evaluate("[$('filmGate'),document.documentElement].every(el=>el.scrollWidth<=el.clientWidth+1)")
    phone.tap('#previousFilm')
    assert phone.inner_text('#gateName')=='Kodak Portra 160'
    phone.tap('#filmSample')
    wait_for_state(phone,"!busy && source?.sample==='rocket' && frameId>0")
    assert phone.locator('#line').is_visible()
    assert phone.locator('#compareHint').is_visible()
    assert phone.evaluate("settings.lens===0 && stockList[settings.stock].id==='portra160'")
    assert not remote,remote
    assert not errors,errors
    browser.close()
    print('44 film models, picker, import, direct exposure, storage, recipe, mono and mobile passed.')
