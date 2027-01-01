"""Check a moving light front, reversible fractional scrolling and lab records."""
from pathlib import Path
import numpy as np
from playwright.sync_api import sync_playwright
from browser_checks import wait_for_state

url=Path('docs/index.html').resolve().as_uri()
errors=[]
with sync_playwright() as sp:
    browser=sp.chromium.launch(channel='chrome')
    for w,h in [(390,844),(1280,720),(568,320),(320,568)]:
        p=browser.new_page(viewport=dict(width=w,height=h),reduced_motion='reduce')
        p.context.set_offline(True)
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(url+'#how-it-works')
        p.evaluate('document.fonts.ready')
        wait_for_state(p,"$('tourCount').textContent==='Digital image' && $('tourPositive').naturalWidth>0")
        assert p.evaluate("""()=>{
          const {grains,hero,dev,fix,curves}=ASSETS.tourPatch;
          const c=curves[hero[6]],inc=(a,s)=>a.every((v,i)=>!i||(v-a[i-1])*s>=0);
          return grains.some(g=>g[7]===hero[7]) && hero[4]>0 && hero[5]===1 &&
           c.Ag.length===dev.length && c.halide.length===fix.length &&
           c.Ag.at(-1)>.1 && c.halide.at(-1)<.03 && inc(c.Ag,1) && inc(c.halide,-1);
        }""")
        def seek(t):
            return np.asarray(p.evaluate("""async v=>{
              const c=$('tourStory').children,k=Math.floor(v),y=c[k].offsetTop;
              $('tour').scrollTop=y-c[0].offsetTop+(v-k)*((c[k+1]||c[k]).offsetTop-y);
              await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
              const src=$('tourArt'),a=document.createElement('canvas');
              a.width=96;a.height=80;
              const g=a.getContext('2d');
              g.drawImage(src,0,0,a.width,a.height);
              return Array.from(g.getImageData(0,0,a.width,a.height).data);
            }""",t),dtype=float)
        for step in [0,1,2,4,6,7,8,9,10]:
            before=seek(step)
            between=seek(step+.22)
            delta=np.abs(before-between).mean()
            rewind=np.abs(before-seek(step)).mean()
            # Bound small antialiasing differences after a transformed scan.
            assert delta>5 and rewind<min(2,.16*delta),(w,step,delta,rewind)
        seek(11)
        assert p.evaluate("$('tour').scrollWidth<=$('tour').clientWidth+1 && $('tourCount').textContent==='Virtual film'")
        seek(2)
        p.emulate_media(reduced_motion='no-preference')
        p.wait_for_timeout(300)
        a=seek(2)
        p.wait_for_timeout(240)
        assert np.abs(a-seek(2)).mean()>.2,(w,'idle light stopped')
        p.keyboard.press('Escape')
        wait_for_state(p,"$('tour').hidden")
        p.close()
    p=browser.new_page()
    p.context.set_offline(True)
    p.on('pageerror',lambda e:errors.append(str(e)))
    for stock in ('hp5','portra400'):
        p.goto(url+'?lab='+stock)
        wait_for_state(p,"!$('splash').hidden")
        assert not p.locator('#hpLab,#hp5Open,#micro,#grainZoom,#loupe').count()
        assert p.evaluate("typeof initializeBench==='undefined' && typeof Portra==='undefined'")
    p.close()
    assert not errors,errors[:3]
    browser.close()
    print('Continuous travel, idle light, reduced motion, rewind and recorded chemistry passed.')
