"""Run a local smoke test against a built Fauxtonic Film HTML file in Chrome."""
import base64
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
import numpy as np
from PIL import Image
import tifffile
from playwright.sync_api import sync_playwright
from browser_checks import wait_for_state

with TemporaryDirectory() as tmp, sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True, args=['--enable-unsafe-swiftshader'])
    page = browser.new_page(accept_downloads=True)
    page.set_default_timeout(180000)
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.context.set_offline(True)
    page.goto(Path(sys.argv[1] if len(sys.argv)>1 else 'docs/index.html').resolve().as_uri()+'?studio=1')
    wait_for_state(page, 'frameId>0 && !busy')

    assert page.title() == 'Fauxtonic Film by MobiCat Studios'
    def brand_image(name, width):
        asset=Path(__file__).parent / 'web' / name
        with Image.open(asset) as image:
            assert image.size==(width,width) and 'A' in image.getbands()
        return 'data:image/webp;base64,' + base64.b64encode(asset.read_bytes()).decode()
    logo = brand_image('mark.webp',384)
    tab = brand_image('tab.webp',96)
    icon = page.locator('link[rel="icon"]').get_attribute('href')
    assert icon.startswith('data:image/svg+xml;base64,')
    assert f'href="{tab}"' in base64.b64decode(icon.split(',', 1)[1]).decode()
    viewport = page.viewport_size
    for width in (320, 375, 735, 736, 1280):
        page.set_viewport_size(dict(width=width, height=760))
        assert page.locator('#studio').evaluate(
            "(el, src) => getComputedStyle(el, '::before').backgroundImage.includes(src)", logo)
    page.set_viewport_size(viewport)
    page.click('#studio')
    assert page.locator('#about').is_visible()
    page.click('#about .close')
    assert not page.locator('#about').is_visible()
    def run(js):
        before = page.evaluate('frameId')
        page.evaluate(js)
        # A 120 mm optical scan integrates billions of film samples.
        wait_for_state(page, f'frameId>{before} && !busy',180000)

    def output(fmt, view=0):
        page.click('#save')
        page.select_option('#outputType', str(view))
        page.select_option('#encoding', fmt)
        with page.expect_download() as result:
            page.click('#download')
        file = Path(tmp)/('scan.' + fmt)
        result.value.save_as(file)
        wait_for_state(page, '!busy')
        if fmt == 'png':
            with Image.open(file) as im:
                return np.array(im.convert('RGB'))
        return tifffile.imread(file)

    assert page.locator('#loupe,#micro,#grainZoom').count()==0
    # Inspect the saved lattice directly and verify the projected silver deposits.
    active,misses,overlap = page.evaluate("""()=>{
        const patch=lab.inspect(.5,.5,1,settings,lab.pitch*6);
        if(patch.grains.length<100||!patch.active||patch.active===patch.grains.length)throw Error('Invalid field');
        const [x,y,w,h]=patch.rect;
        lab.scan(settings,3,patch.rect,720,720);
        const whole=lab.pixels('resolved',720,720);
        const misses=patch.grains.filter(c=>c.on && whole[
          4*(Math.floor(c.y*720)*720+Math.floor(c.x*720))+patch.channel]<.7).length;
        lab.scan(settings,3,[x+w/4,y+h/4,w/2,h/2],360,360);
        const crop=lab.pixels('resolved',360,360);
        let err=0;
        for(let j=0;j<360;j++)for(let i=0;i<360;i++)
           err+=Math.abs(whole[((j+180)*720+i+180)*4]-crop[(j*360+i)*4]);
        return [patch.active,misses,err/(360*360)]
    }""")
    print('Projected sites, misses, mean overlap error',active,misses,overlap)
    assert misses==0 and overlap<.005
    before=page.evaluate('[lab.exposures,lab.revisions]')
    run("lab.layer=1;view=3;jump(.5,.5,lab.pitch*6)")
    closeup=output('png',3)
    ids=page.evaluate("lab.inspect(.5,.5,1,settings,50).grains.map(c=>[c.id,c.on,c.growth])")
    run('changeZoom(zoom*2)')
    run('changeZoom(zoom/2)')
    assert np.array_equal(closeup,output('png',3))
    assert page.evaluate('[lab.exposures,lab.revisions]')==before
    with page.expect_download() as result:
        page.click('#archive')
    path=Path(tmp)/'saved.silver'
    result.value.save_as(path)
    run("load('astronaut')")
    count=page.evaluate('lab.exposures')
    page.set_input_files('#file',path)
    wait_for_state(page, 'lab.frozen && !busy')
    assert page.evaluate("lab.inspect(.5,.5,1,settings,50).grains.map(c=>[c.id,c.on,c.growth])")==ids
    run("lab.layer=1;view=3;jump( .5,.5,lab.pitch*6)")
    assert np.array_equal(closeup,output('png',3))
    assert page.evaluate('lab.exposures')==count
    print('Grain IDs and scan pixels identical on reopening',path.stat().st_size,'bytes')
    run("setView(0)")
    run("load('chart')")
    base = output('png')
    # Rescanning for TIFF must reuse the exact exposed masks and bath.
    counters = page.evaluate('[lab.exposures,lab.revisions]')
    page.evaluate("""()=>{
        window.baselineSites=lab.flags(0,0,lab.nx,lab.ny);
        window.baselineBath=lab.pixels('bath',lab.nx/2,lab.ny/2);
    }""")
    tiff = output('tiff')
    assert page.evaluate('[lab.exposures,lab.revisions]') == counters
    assert page.evaluate("""()=>{
        const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
        const ok=same(baselineSites,lab.flags(0,0,lab.nx,lab.ny))&&
            same(baselineBath,lab.pixels('bath',lab.nx/2,lab.ny/2));
        delete window.baselineBath;
        return ok;
    }""")
    assert tiff.dtype==np.float32 and np.isfinite(tiff).all()
    assert np.max(np.abs(base-tiff*255))<=1.1
    assert np.diff([base[650:740,x:x+60].mean() for x in range(525,1390,110)]).min()>0
    for view in [1,2]:
        assert np.mean(np.abs(base.astype(float)-output('png',view)))>10
    for key,value in [('ev',1),('time',11),('diffusion',0),('agitation',100),('grain',0),('halo',300),('format',120),('seed',8692)]:
        run(f'settings={{...defaults,{key}:{value}}};refresh();queue()')
        assert np.any(base!=output('png')), key
    run('settings={...defaults};refresh();queue()')
    # Changing seed and format forces a fresh exposure. At sharp wedge edges
    # a fractional texel near a hardware interpolation boundary can toggle
    # a site threshold. Bound the actual site changes and the exported bytes.
    changed,sites = page.evaluate("""()=>{
        const a=window.baselineSites,b=lab.flags(0,0,lab.nx,lab.ny);
        delete window.baselineSites;
        if(a.length!==b.length)throw Error('Unexpected grid size after reset');
        let n=0;
        for(let i=0;i<a.length;i++)for(let v=a[i]^b[i];v;v&=v-1)n++;
        return [n,lab.nx*lab.ny*48];
    }""")
    delta=np.abs(base.astype(np.int16)-output('png'))
    summary=(changed,sites,np.count_nonzero(delta),delta.max(),delta.mean())
    print('Re-exposed chart, changed sites / total, changed bytes, max and mean delta',*summary)
    assert changed/sites < 5e-7, summary
    assert np.count_nonzero(delta)/delta.size < 1e-4, summary
    assert delta.max()<=5 and delta.mean()<1e-4, summary
    for i in [1,2,3]:
        run(f'settings.stock={i};refresh();queue()')
        pic = output('png')
        assert np.any(pic!=base)
        if i==3:
            assert np.array_equal(pic[:,:,0],pic[:,:,2])
    test_file = Path(tmp)/'input.png'
    Image.fromarray(base).save(test_file)
    page.set_input_files('#file',test_file)
    wait_for_state(page, "source.name==='input' && !busy")
    if len(sys.argv)>2:
        page.set_input_files('#file',Path(sys.argv[2]).resolve())
        wait_for_state(page, '!!source.raw && !busy')
        dims=page.evaluate('scaled(source,8192)')
        photo=output('png')
        assert photo.shape[:2]==(dims[1],dims[0]) and photo.std()>5
        print('RAW scan',dims)
    assert not errors,errors
    print('Offline simulation, optical views, controls, grain projection, repeatability, imports and exports passed.')
    browser.close()
