"""New 35 mm Portra exposures of the local rocket, including development and a 1280 px optical print."""
import sys,statistics
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_checks import wait_for_state
with sync_playwright() as pw:
    b=pw.chromium.launch(channel='chrome')
    for path in sys.argv[1:] or ['docs/index.html']:
        p=b.new_page(viewport={'width':1280,'height':900},reduced_motion='reduce')
        p.context.set_offline(True)
        p.goto(Path(path).resolve().as_uri())
        p.click('#beginFilm')
        p.click('#filmSample')
        wait_for_state(p,'!!source && !busy && !queued && token===displayToken')
        # Alternate optimized and reference evaluations of identical seeds.
        results=p.evaluate("""async()=>{
          const timings={},g=lab.g,backend=new Set();
          const cases=typeof dyeCloud==='undefined'?['previous']:['optimized','full'];
          for(let i=0;i<6;i++){
           for(const label of cases){
             const s={...settings,physicalScan:1,seed:7071+i,dyeReference:label==='full'};
             const start=performance.now();
             lab.setSource(lab.hp5Field,lab.field);
             lab.setup(s,stats);
             await lab.scan(s,0,[0,0,1,1],1280,854,()=>{});
             g.bindFramebuffer(g.FRAMEBUFFER,null);
             g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,new Uint8Array(4));
             if(lab.opticalCached)throw Error('cache hit in benchmark');
             backend.add(lab.opticalBackend);
             (timings[label]??=[]).push(Math.round(performance.now()-start));
           }
           cases.reverse();
          }
          return {timings,backend:[...backend],name:stockList[settings.stock].id};
        }""")
        print(path,results,flush=True)
        for label,times in results['timings'].items():
            print(label,'median after warm-up',statistics.median(times[1:]),'ms',flush=True)
        p.close()
    b.close()
