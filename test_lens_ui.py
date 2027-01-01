"""Offline UI, recipe, archive and compatibility tests for pre-exposure optics."""
import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright
from browser_checks import wait_for_state


target = Path(sys.argv[1] if len(sys.argv)>1 else 'docs/index.html').resolve()
with TemporaryDirectory() as tmp, sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome',headless=True)
    page = browser.new_page(viewport={'width':1280,'height':870},accept_downloads=True)
    page.context.set_offline(True)
    page.set_default_timeout(60000)
    errors=[]
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type=='error' else None)
    page.goto(target.as_uri()+'?studio=1')
    wait_for_state(page, 'frameId>0 && !busy')
    page.evaluate("""()=>{
        window.scanPixels=()=>{
            lab.scan(settings,0,[0,0,1,1],540,360);
            return lab.pixels('output',540,360);
        };
        window.scanDigest=()=>checksum(scanPixels());
        // A recipe recomputes the entire exposure. GPU rounding can move
        // isolated channels by a code point. A reopened negative must give
        // exactly the same scan as the one that was frozen.
        window.matchesExposure=ref=>{
            const scan=scanPixels();
            let error=0;
            for(let i=0;i<scan.length;i++){
                const d=Math.abs(scan[i]-ref[i]);
                if(d>1/255)return false;
                error+=d;
            }
            return error/scan.length<1e-6;
        };
    }""")
    def update(action):
        before=page.evaluate('frameId')
        action()
        wait_for_state(page, f"""!busy && !queued && frameId>{before} &&
            (lab.frozen || lab.cache.optical===(settings.lens?opticsModel.select(settings):'direct'))""")
    def choose(key,value):
        update(lambda:page.select_option('#'+key,str(value)))
    def upload(key,path):
        update(lambda:page.set_input_files('#'+key,path))
    def save(key,name):
        with page.expect_download() as result:
            page.click('#'+key)
        path=Path(tmp)/name
        result.value.save_as(path)
        wait_for_state(page, '!busy')
        return path

    assert page.locator('#lensBody').is_hidden()
    assert page.locator('#lens option').count()==4
    original=page.evaluate('checksum(window.directScan=scanPixels())')
    # Exercise landscape phones as well as sticky portrait layouts.
    for w,h,i in [(320,650,1),(390,844,2),(680,390,3),(1280,870,1)]:
        page.set_viewport_size({'width':w,'height':h})
        wait_for_state(page, "document.body.classList.contains('pocket')===compactScreen.matches")
        if page.evaluate("compactScreen.matches"):
            if not page.evaluate("document.body.classList.contains('adjusting')"):
                page.click('#adjust')
            page.click('#phoneTabs [data-pane=more]')
        choose('lens',i)
        page.click('#lensMore')
        assert page.locator('#lensNotes').is_visible()
        assert page.evaluate("""['lensPanel','lensBody','lensNotes','lensParams'].every(k=>
            $(k).scrollWidth<=$(k).clientWidth+1)""")
        assert page.evaluate("""$('lensGlass').children.length===3 && $('lensRays').children.length===4 &&
            !$('lensDiagram').innerHTML.includes('NaN') && parseFloat($('lensPupil').textContent)>0""")
        assert page.evaluate("""['spotCenter','spotEdge'].every(id=>{
            const c=$(id),data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
            return data.some((v,k)=>k%4!==3 && v>100);
        })""")
        page.click('#lensMore')
    pupil=page.evaluate("parseFloat($('lensPupil').textContent)")
    choose('aperture',2.8)
    assert abs(page.evaluate("parseFloat($('lensPupil').textContent)")-2*pupil)<.2
    update(lambda:page.click('#formats [data-val="56"]'))
    assert abs(page.evaluate("parseFloat($('lensPupil').textContent)")-2*pupil*56/36)<.25
    update(lambda:page.click('#formats [data-val="36"]'))
    for key,button in [('lensFocus','End'),('dispersion','Home'),('polish','End')]:
        update(lambda:page.press('#'+key,button))
    assert page.evaluate("settings.focus===300 && settings.dispersion===0 && settings.polish===200 && $('lensFocus').value==='300' && !$('focus')")
    modified=page.evaluate('checksum(window.opticalScan=scanPixels())')
    assert original!=modified
    choose('lens',0)
    assert page.evaluate("lab.imaging==='img' && lab.lightField===lab.field")
    assert page.evaluate('scanDigest()')==original
    choose('lens',1)
    # Toggling the lens recomputes exposure, as for a recipe. Capture the
    # actual scan about to be archived for the strict reopen check below.
    assert page.evaluate('matchesExposure(opticalScan)')
    modified=page.evaluate('scanDigest()')
    saved=page.evaluate('safeSettings(settings)')
    recipe=save('recipe','profile.json')
    negative=save('archive','frame.silver')
    update(lambda:page.click('#lensReset'))
    assert page.evaluate('settings.lens===1 && settings.aperture===5.6 && settings.focus===0 && settings.polish===100 && settings.dispersion===100')
    update(lambda:page.click('#reset'))
    assert page.evaluate('settings.lens===0 && matchesExposure(directScan)')
    upload('recipefile',recipe)
    assert page.evaluate('safeSettings(settings)')==saved
    assert page.evaluate('matchesExposure(opticalScan)')
    # Saved settings from before the lens release omit every optical key.
    legacy=json.loads(recipe.read_text('utf8'))
    for key in ['lens','lensVersion','aperture','focus','dispersion','polish']:
        del legacy[key]
    recipe.write_text(json.dumps(legacy),'utf8')
    upload('recipefile',recipe)
    assert page.evaluate('settings.lens===0 && matchesExposure(directScan)')
    assert page.evaluate("""[['lens',99],['focus',301],['dispersion',-1],['aperture',0],['polish',201],
        ['lensVersion',2]].every(([k,v])=>!validSettings(withProfile({...savedSettings(),[k]:v})))""")
    # Use the actual SILVER2 byte layout to exercise a pre-optics header.
    before_freeze=page.evaluate('scanDigest()')
    page.evaluate("""async ()=>{
        const blob=freezeNegative(),raw=await blob.slice(0,4096).text();
        const head=JSON.parse(raw.slice(8,raw.indexOf('\\0')));
        for(const k of [...Object.keys(lensDefaults),'lensVersion'])delete head.settings[k];
        const b=new Uint8Array(4096);
        b.set(new TextEncoder().encode('SILVER2\\n'+JSON.stringify(head)));
        window.previous=new File([b,blob.slice(4096)],'previous.silver');
    }""")
    # The corner readout depends on the image aspect, even with identical
    # controls. Replace the source before opening the frozen negative.
    choose('lens',1)
    corner=page.inner_text('#lensEdge')
    page.evaluate("load('chart')")
    assert page.inner_text('#lensEdge')!=corner
    assert page.evaluate("$('lensEdge').textContent===lensSummary(settings,lab.aspect).edge.toFixed(1)+' µm'")
    count=page.evaluate('lab.exposures')
    upload('file',negative)
    assert page.evaluate("lab.frozen && $('lens').inert && $('lensParams').inert && $('lensStop').inert && $('lensReset').inert")
    assert page.evaluate("lab.aspect===source.w/source.h && $('lensEdge').textContent===lensSummary(settings,lab.aspect).edge.toFixed(1)+' µm'")
    assert page.evaluate('safeSettings(settings)')==saved
    assert page.evaluate('scanDigest()')==modified
    page.click('#lensMore')
    assert page.locator('#lensNotes').is_visible()
    page.evaluate('load(previous)')
    assert page.evaluate('lab.frozen && settings.lens===0 && scanDigest()')==before_freeze
    assert page.evaluate('lab.exposures')==count
    assert not errors,errors
    print('Lens selection, controls, responsive layout, bypass, recipes and saved negatives passed.')
    browser.close()
