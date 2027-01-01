"""Exercise the actual file picker and RAW worker with the shipped CSP enforced.

python test_raw.py [docs/index.html] [additional local RAW files ...]
The built-in fixture is a generated, uncompressed RGGB sensor ramp.
"""
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
import tifffile
from browser_checks import wait_for_state


def make_ramp(path):
    yy,xx=np.indices((360,540),dtype=np.float32)
    signal=(.02+.85*xx/540)*(.6+.4*yy/360)
    raw=np.round(4095*signal).astype(np.uint16)
    tags=[
        (50706,'B',4,(1,4,0,0),False),(50707,'B',4,(1,1,0,0),False),
        (50708,'s',0,'Fauxtonic Test CFA',False),
        (33421,'H',2,(2,2),False),(33422,'B',4,(0,1,1,2),False),
        (50714,'H',1,0,False),(50717,'I',1,4095,False),
        (50721,'2i',9,(1,1,0,1,0,1,0,1,1,1,0,1,0,1,0,1,1,1),False),
        (50728,'2I',3,(1,1,1,1,1,1),False),(50778,'H',1,21,False)]
    tifffile.imwrite(path,raw,photometric=32803,metadata=None,extratags=tags)


def check(browser,mobile,files):
    page=browser.new_page(viewport=dict(width=390,height=844) if mobile else dict(width=1240,height=810),
                          is_mobile=mobile,has_touch=mobile,accept_downloads=True)
    errors=[];requests=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text[:150]) if 'Content Security Policy' in m.text else None)
    if url.startswith('file:'):page.context.set_offline(True)
    page.goto(url)
    page.on('request',lambda r:requests.append(r.url) if r.url.startswith(('https:','http:')) else None)
    page.context.set_offline(True)
    press=page.tap if mobile else page.click
    press('#beginFilm')
    wait_for_state(page,"!!lab && !$('filmGate').hidden")
    # A damaged file must leave the picker usable for a second attempt.
    page.set_input_files('#file',{'name':'invalid.DNG','mimeType':'image/x-adobe-dng','buffer':b'not a photo'})
    wait_for_state(page,"!busy && !$('gateStatus').hidden && !$('filmGate').inert")
    assert 'RAW' in page.inner_text('#gateStatus') and page.evaluate('!source')
    for i,path in enumerate(files):
        with page.expect_file_chooser() as picker:
            press('#open' if i else '#filmFile')
        picker.value.set_files(path)
        wait_for_state(page,"!busy && (source?.name==="+repr(path.stem)+"||$('message').textContent.includes('could not'))",110000)
        assert page.evaluate('source?.name')==path.stem,(path.name,page.inner_text('#message'))
        assert page.evaluate("source.raw && source.bits===16 && stage.classList.contains('compare') && lab.nx>0 && source.meter>0")
        w,h,lim,short=page.evaluate("[source.w,source.h,source.reduced,$('before').textContent]")
        assert not lim or short=='Resampled'
        assert page.inner_text('#fileName').startswith('RAW')
        if i==0:
            assert [w,h]==[540,360]
            assert page.evaluate("""()=>{
              const g=originalRaster.getContext('2d');
              return g.getImageData(490,145,1,1).data[0]>g.getImageData(50,145,1,1).data[0]+60
            }""")
        if mobile:
            press('#adjust')
            press('[data-pane="more"]')
        for _ in range(9):press('#in')
        if mobile:press('#adjust')
        wait_for_state(page,"!busy && !queued && zoom>60")
        press('#save')
        wait_for_state(page,'exportDialog.open && !busy')
        assert page.input_value('#area')=='full'
        size=tuple(map(int,page.input_value('#quality').split('x')))
        with page.expect_download(timeout=110000) as dl:press('#download')
        with Image.open(dl.value.path()) as image:
            assert image.size==size and np.asarray(image.resize((80,60))).std()>2
        wait_for_state(page,'!busy && !exportDialog.open')
        print(path.suffix,'phone' if mobile else 'desktop',w,h,short,'PNG',size,flush=True)
    assert not requests and not errors,(requests,errors)
    page.close()


if __name__=='__main__':
    address=sys.argv[1] if len(sys.argv)>1 else 'docs/index.html'
    url=address if address.startswith('https://') else Path(address).resolve().as_uri()
    with TemporaryDirectory() as tmp,sync_playwright() as pw:
        ramp=Path(tmp)/'ramp.dNg'
        make_ramp(ramp)
        files=[ramp,*[Path(p).resolve() for p in sys.argv[2:]]]
        browser=pw.chromium.launch(channel='chrome',headless=True)
        check(browser,False,files)
        check(browser,True,files)
        browser.close()
        print('RAW failure recovery, 16-bit import, comparison, grain zoom, PNG export and local-only processing passed.')
