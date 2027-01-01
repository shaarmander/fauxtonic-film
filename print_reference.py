"""Derive fixed monochrome print grades from the built-in neutral wedge.

Reads only the ungraded optical transmission, never user images. Build first.
The printed factors belong in physical-scanner.js. The existing fast path
and physics-lab readouts are separate from this virtual paper.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright

from browser_checks import wait_for_state
with sync_playwright() as p:
 b=p.chromium.launch(channel='chrome')
 page=b.new_page()
 page.goto(Path("docs/index.html").resolve().as_uri()+"?studio=1")
 wait_for_state(page,"frameId&&!busy")
 page.evaluate("load('chart')")
 for key in page.evaluate("stockList.filter(st=>st.mono&&!st.reversal).map(st=>st.id)"):
    d=page.evaluate("""async id=>{
      let i=stockList.findIndex(st=>st.id===id),s={...defaults,stock:i},st=stockList[i];
      lab.setup(s,await calibration(st));
      const n=38;
      lab.scan(s,1,[(44+55*9)/720,324/450,34/720,n/450],34,n);
      const a=lab.pixels('resolved',34,n),table=lab.paperTable;
      let lo=0,hi=2;
      const rho=physicalBase();
      function physicalBase(){
        const t=spectral.clear.samples;
        return t.support[t.wavelength.indexOf(550)];
      }
      for(let k=0;k<20;k++){
        const v=(lo+hi)*.5;
        let sum=0;
        for(let j=0;j<a.length;j+=4){
          const d=(-Math.log10(a[j])-rho)*v;
          sum+=table[4*Math.min(1023,Math.max(0,Math.round(d*1023/4)))+3];
        }
        if(sum/(34*n)>.468)hi=v;else lo=v;
      }
      return lo.toFixed(3);
    }""",key)
    print(key+':'+d+',',flush=True)
 b.close()
