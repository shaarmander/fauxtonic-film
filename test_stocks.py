"""Exercise the stock library in an offline browser. Requires the smoke test environment."""
from pathlib import Path
import sys
import numpy as np
from playwright.sync_api import sync_playwright
from browser_checks import wait_for_state

target=Path(sys.argv[1] if len(sys.argv)>1 else 'docs/index.html').resolve()
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome',headless=True)
    p=browser.new_page(viewport={'width':1220,'height':850})
    errors=[]
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.on('console',lambda m: errors.append(m.text) if m.type=='error' else None)
    p.context.set_offline(True)
    p.set_default_timeout(60000)
    p.goto(target.as_uri()+'?studio=1')
    wait_for_state(p, 'frameId>0 && !busy')
    profiles=p.evaluate("stockList.map(s=>s.id)")
    assert len(profiles)==len(set(profiles))>=44
    assert profiles[:4]==['daylight400','fine100','night800t','silver400']
    assert p.locator('#stock option').count()==len(profiles)
    assert p.evaluate('ASSETS.catalog.every(s=>s.source.startsWith("https://"))')
    for w,h in [(320,650),(390,844),(768,1024),(1366,768)]:
        p.set_viewport_size({'width':w,'height':h})
        wait_for_state(p,"document.body.classList.contains('pocket')===compactScreen.matches")
        pocket=p.evaluate('compactScreen.matches')
        if pocket:
            p.click('#adjust')
            p.click('#phoneTabs [data-pane=more]')
        p.click('#browseStocks')
        p.select_option('#stockBrand','Kodak')
        p.select_option('#stockType','Color negative')
        p.fill('#stockSearch','portra')
        assert p.locator('#stockChoices button').count()==3
        assert p.evaluate("['stockDialog','stockChoices','stockFilters'].every(k=>{let e=$(k)||document.querySelector('.'+k);return e.scrollWidth<=e.clientWidth+1})")
        p.fill('#stockSearch','invalid brand')
        assert p.locator('.noStocks').is_visible()
        p.click('#clearStocks')
        assert p.locator('#stockChoices button').count()==len(profiles)
        p.keyboard.press('Escape')
        if pocket:p.click('#adjust')
    p.click('#browseStocks')
    p.fill('#stockSearch','portra 400')
    p.keyboard.press('Enter')
    wait_for_state(p, "stockList[lab.key]?.id==='portra400' && !busy")
    p.click('#stockDetails summary')
    assert p.locator('#stockFacts .population').count()==3
    p.click('#stockDetails summary')
    p.evaluate("load('chart')")
    wait_for_state(p, "source.name==='Step wedge' && !busy")
    scan="""async i=>{
       settings={...defaults,stock:i};refresh();await render();
       const st=stockList[i],m=st.model;
       lab.scan(settings,0,[0,0,1,1],720,450);
       const a=lab.pixels('output',720,450);
       const mean=[];
       let chroma=0;
       for(let j=0;j<12;j++){
         let sum=0;
         for(let y=324;y<362;y++)for(let x=44+55*j;x<78+55*j;x++){
           const t=4*(y*720+x);
           sum+=(a[t]+a[t+1]+a[t+2])/3;
         }
         mean.push(sum/(34*38));
       }
       for(let k=0;k<a.length;k+=4)chroma+=Math.abs(a[k]-a[k+2]);
       const stamp=checksum(a);
       if(!m)return {stamp,mean,chroma,mono:!!st.mono};
       const patch=lab.inspect(0.73,.756,1,settings,lab.pitch*30);
       const groups=[0,1,2].map(i=>patch.grains.filter(c=>c.population===i));
       const populations=groups.map((g,i)=>[g.length/patch.grains.length,m.fractions[i],
          g.map(c=>c.diameter).sort((a,b)=>a-b)[Math.floor(g.length/2)],m.diameters[i]]);
       const mass=lab.pixels('mass',1,1,Math.floor(lab.nx*.73),Math.floor(lab.ny*.756));
       const cell=patch.grains.filter(c=>c.cell[0]===Math.floor(lab.nx*.73)&&c.cell[1]===Math.floor(lab.ny*.756));
       const massError=Math.abs(mass[patch.channel]-cell.reduce((n,c)=>n+c.on*c.mass*c.growth*c.growth*(2.46/16),0));
       return {stamp,mean,chroma,mono:!!st.mono,populations,massError,n:cell.length,
          samples:stats.samples,projected:$('views').querySelector('[data-val="1"]').textContent,slide:st.reversal};
    }"""
    stamps=set()
    largest_error=0
    for i,key in enumerate(profiles):
        data=p.evaluate(scan,i)
        steps=np.asarray(data['mean'])
        assert np.all(np.isfinite(steps)) and np.min(np.diff(steps[4:]))>-.002,(key,steps)
        assert steps[-1]-steps[0]>.59 and .35<steps[9]<.62,(key,steps)
        assert (data['chroma']==0)==data['mono'],key
        assert data['stamp'] not in stamps,key
        stamps.add(data['stamp'])
        if i<4:continue
        assert data['projected']==('Slide' if data['slide'] else 'Negative')
        assert data['n']==16 and data['massError']<.004,(key,data['massError'])
        largest_error=max(largest_error,data['massError'])
        assert min(data['samples'])>0
        for freq,goal,diameter,nominal in data['populations']:
            assert abs(freq-goal)<.012,(key,freq,goal)
            assert abs(diameter/nominal-1.)<.06,(key,diameter,nominal)
    print(len(stamps),'distinct stock scans. Largest per-cell optical mass error',round(largest_error,6))
    p.evaluate("""async ()=>{
      window.setTest=async (name,params={})=>{
        settings={...defaults,stock:stockList.findIndex(s=>s.id===name),...params};
        refresh();await render();
        const patch=lab.inspect(.74,.76,1,settings,lab.pitch*22);
        return [lab.exposures,lab.revisions,patch.active,checksum(lab.pixels('output',lab.w,lab.h))];
      };
    }""")
    def sample(name,**kw):
        return p.evaluate("([n,k])=>setTest(n,k)",[name,kw])
    a=sample('hp5plus')
    b=sample('hp5plus',developer=-1)
    c=sample('hp5plus',developer=1)
    assert a[0]==b[0]==c[0] and len({a[3],b[3],c[3]})==3
    a=sample('portra400')
    b=sample('portra400',coating=0)
    assert a[0]!=b[0] and a[3]!=b[3]
    assert sample('portra400',ei=800)[2]<a[2]<sample('portra400',ei=200)[2]
    assert sample('portra400',ei=400)[3]==a[3]
    p.evaluate("""async ()=>{
       const current=stockList[settings.stock];
       window.recipe={...savedSettings(),stock:9999};
       window.legacy={...defaults,stock:0};
       delete legacy.ei;delete legacy.coating;delete legacy.developer;delete legacy.physicalScan;
       window.disk=new File([freezeNegative()],'proof.silver');
       window.digest=()=>{
         const q=lab.inspect(.74,.76,1,settings,lab.pitch*6);
         const ids=JSON.stringify(q.grains.map(c=>[c.id,c.on,c.growth,c.diameter]));
         return [ids,...[0,1,2,3].map(mode=>{
           lab.scan(settings,mode,q.rect,440,440);
           return checksum(lab.pixels('output',440,440));
         })];
       };
       window.saved=digest();
       await load('astronaut');
       await load(disk);
    }""")
    assert p.evaluate("""lab.frozen && $('browseStocks').inert &&
      JSON.stringify(saved)===JSON.stringify(digest()) &&
      withProfile(recipe).stock===settings.stock && validSettings(withProfile(legacy)) && withProfile(legacy).physicalScan===0 && defaults.physicalScan===1 &&
      !validSettings(withProfile({...recipe,stockId:'unknown'}))""")
    assert not errors,errors
    print('Stock search, grain populations, speed, chemistry, coating, profile IDs and negative round trip passed.')
    browser.close()
