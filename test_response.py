"""Validate the package-time bake and the two persistent-negative readers offline."""
from base64 import b64encode
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright
from browser_checks import wait_for_state

# Use an independent copy of the source worker, running in the browser, so
# the build and the test do not share compression or unpacking code.
TRACE = """async ({worker,wasm})=>{
 const tracer=makeWorker(worker);
 let traceMs=0,bakeMs=0,count=0,maxDelta=0,changed=[];
 for(const st of stockList){
   const start=performance.now();
   const expected=await new Promise((resolve,reject)=>{
     tracer.onmessage=e=>e.data.error?reject(Error(e.data.error)):resolve(e.data);
     tracer.onerror=reject;
     tracer.postMessage({habit:st.habit,model:st.model,wasm:count?null:unpack(wasm)});
   });
   const read=performance.now();
   const actual=await readResponse(st);
   traceMs+=read-start;bakeMs+=performance.now()-read;
   const error=Math.max(...expected.response.map((v,i)=>Math.abs(actual.response[i]-v)));
   if(error>0)changed.push([st.id,error]);
   maxDelta=Math.max(maxDelta,error);
   if(actual.response.length!==2048||!(error<=1e-7)||
      expected.n!==actual.n||expected.depth!==actual.depth||Math.abs(expected.gain-actual.gain)>1e-12||
      JSON.stringify(expected.samples)!==JSON.stringify(actual.samples))throw Error(st.id+' bake differs');
   count++;
 }
 tracer.terminate();
 return {count,traceMs,bakeMs,maxDelta,changed:changed.slice(0,5)};
}"""

# Short-aspect synthetic strip keeps a complete 35 mm negative inexpensive.
# Compare views, flags and bath data including a real SILVER2 round trip.
ARCHIVE="""async ({id,version})=>{
 const stock=stockList.findIndex(s=>s.id===id),st=stockList[stock];
 const w=480,h=32,lin=new Float32Array(w*h*3);
 for(let i=0;i<w*h;i++)lin.set([.22,.08,.5*(i%w)/w],3*i);
 const field={w,h,lin};
 settings={...defaults,stock,physicalScan:1,seed:11783,emulsionVersion:version};
 source={name:'strip',w,h};preview={w,h};
 reference.width=w;reference.height=h;
 lab.setSource(field,field);
 lab.setup(settings,await calibration(st));
 const scan=()=>{
  const out=[checksum(lab.flags(0,0,lab.nx,lab.ny)),checksum(lab.pixels('bath',lab.nx/2,lab.ny/2))];
  for(const physicalScan of [1,0]){
   for(const area of [.032,.0008]){
    lab.scan({...settings,physicalScan},0,[.49,.45,area,area*6],132,88);
    out.push(checksum(lab.pixels('output',132,88)));
   }
  }
  return out;
 };
 const original=scan(),file=freezeNegative();
 await thaw(file);
 if(JSON.stringify(scan())!==JSON.stringify(original)||!lab.frozen)throw Error('Changed on reopen');
 if((settings.emulsionVersion??1)!==version)throw Error('Wrong version');
 return original;
}"""

def open_app(b,path):
    page=b.new_page()
    page.context.set_offline(True)
    page.goto(Path(path).resolve().as_uri())
    page.click('#beginFilm')
    wait_for_state(page,'!!lab')
    return page

if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch(channel='chrome')
        p=open_app(b,sys.argv[1] if len(sys.argv)>1 else 'docs/index.html')
        wasm=Path('trace/target/wasm32-unknown-unknown/release/silver_trace.wasm')
        print(p.evaluate(TRACE,dict(worker=Path('web/traceWorker.js').read_text(encoding='utf8'),
                                    wasm=b64encode(wasm.read_bytes()).decode())),flush=True)
        old=open_app(b,sys.argv[2]) if len(sys.argv)>2 else None
        for stock in ('portra400','hp5plus'):
            q=dict(id=stock,version=1)
            a=p.evaluate(ARCHIVE,q)
            if old:
                legacy=old.evaluate(ARCHIVE,q)
                assert a==legacy,(stock+' version 1 changed',a,legacy)
            new=p.evaluate(ARCHIVE,dict(q,version=2))
            assert a[0]!=new[0],stock+' chromatic exposure did not change'
            print(stock,'preserved both versions, from masks to optical and fast scans',flush=True)
        b.close()
