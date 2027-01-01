"""Offline checks for enlarger, archival compatibility and the mobile print controls."""
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright
from browser_checks import wait_for_state

PAPER="""async id=>{
 const stock=stockList.findIndex(st=>st.id===id),st=stockList[stock],cal=await calibration(st);
 const w=480,h=42,lin=new Float32Array(w*h*3).fill(.18),field={w,h,lin};
 lab.setSource(field,field);
 settings={...defaults,stock,seed:7391,paper:1};
 source={w,h,name:'Neutral strip'};preview={w,h};reference.width=w;reference.height=h;
 lab.setup(settings,cal);
 const flags=checksum(lab.flags(0,0,lab.nx,lab.ny)),revision=lab.revisions;
 const results=[];
 if(st.mono&&id!=='hp5plus'){
   const rect=[0,0,1,1],s={...settings,physicalScan:1};
   await lab.scan(s,1,rect,w,h,()=>{});
   const x=lab.pixels('resolved',w,h),backend=lab.opticalBackend;
   lab.scan(s,1,rect,w,h);
   const y=lab.pixels('resolved',w,h);
   let peak=0,sum=0;
   for(let i=0;i<x.length;i++){let d=Math.abs(x[i]-y[i]);peak=Math.max(d,peak);sum+=d*d}
   const rms=Math.sqrt(sum/x.length);
   if(!(rms<.00015&&peak<.002))throw Error('Silver detector mismatch '+JSON.stringify({peak,rms}));
   results.push({backend,rms,peak});
 }
 async function scan(opts,view=0){
   const s={...settings,...opts};
   lab.setup(s,cal);
   await lab.scan(s,view,[.48,.3,.04,.4],144,120,()=>{});
   const rgb=lab.pixels('output',144,120);
   const means=[0,1,2].map(c=>rgb.filter((_,i)=>i%4===c).reduce((a,b)=>a+b,0)/17280);
   return {means,hash:checksum(rgb)};
 }
 for(const physicalScan of [0,1]){
   const test=opts=>scan({physicalScan,...opts});
   const grey=await test({}),minus=await test({paperEV:-1}),plus=await test({paperEV:1});
   if(physicalScan&&!lab.opticalCached)throw Error('Lost detector result');
   if(!grey.means.every((g,i)=>g>.18&&g<.8&&minus.means[i]>g+.06&&plus.means[i]<g-.06))
       throw Error(id+' bad paper response '+JSON.stringify([physicalScan,minus,grey,plus]));
   const filtered=await test({filterM:25});
   if((filtered.hash===grey.hash)!==!!st.mono)throw Error('Filter availability');
   const standard=await test({paper:0});
   if(standard.hash===grey.hash)throw Error('No print change');
   for(const v of [1,2,3]){
     if((await scan({physicalScan,paper:0},v)).hash!==(await scan({physicalScan,paperEV:1},v)).hash)
       throw Error('Print controls affect other views');
   }
   results.push(grey.means.map(v=>+v.toFixed(3)));
 }
 if(lab.revisions!==revision||checksum(lab.flags(0,0,lab.nx,lab.ny))!==flags)throw Error('Changed negative');
 settings.filterM=12;settings.paperEV=.3;
 const check=(await scan({})).hash;
 await thaw(freezeNegative());
 if(settings.paper!==1||settings.paperEV!==.3||settings.filterM!==12||!lab.frozen)throw Error('Lost print settings');
 if((await scan({})).hash!==check)throw Error('Archive print mismatch');
 return results;
}"""

def test(path):
    with sync_playwright() as pw:
        b=pw.chromium.launch(channel='chrome')
        for mobile in (True,False):
            p=b.new_page(viewport=dict(width=390,height=844) if mobile else dict(width=1320,height=920),
                         has_touch=mobile,is_mobile=mobile,reduced_motion='reduce')
            errors=[]
            p.on('pageerror',lambda exc:errors.append(str(exc)))
            p.set_default_timeout(9500)
            p.goto(path)
            p.context.set_offline(True)
            p.click('#beginFilm')
            p.click('#filmSample')
            def settle():
                wait_for_state(p,'!busy&&!queued&&displayToken===token&&!!source',45000)
            settle()
            if mobile:
                p.click('#adjust')
                p.click('#phoneTabs [data-pane=print]')
            p.select_option('#paper','1')
            settle()
            assert p.is_visible('#paperEV') and p.is_visible('#filterM')
            p.locator('#paper').scroll_into_view_if_needed()
            p.screenshot(path='target/print-controls-'+str(mobile)+'.png',scale='css')
            assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+1&&$('scroll').scrollWidth<=$('scroll').clientWidth+1")
            if not mobile:
                for id in ('portra400','hp5plus','trix400','tmax400'):
                    print(id,p.evaluate(PAPER,id),flush=True)
                assert p.evaluate("withProfile({stockId:'hp5plus',emulsionVersion:2}).paper===0&&!enlarger.active({...defaults,paper:1,stock:stockList.findIndex(s=>s.reversal)},0)")
            assert not errors,errors
            p.close()
        b.close()

if __name__=='__main__':
    target=sys.argv[1] if len(sys.argv)>1 else 'docs/index.html'
    test(target if target.startswith('https://') else Path(target).resolve().as_uri())
