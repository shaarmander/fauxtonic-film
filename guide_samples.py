"""Refresh guide examples from the bundled sample, using the local scanner."""
from pathlib import Path
import json
from base64 import b64decode
from playwright.sync_api import sync_playwright
from browser_checks import wait_for_state

def main():
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome',headless=True)
        page=browser.new_page()
        page.context.set_offline(True)
        page.goto(Path('target/labs.html').resolve().as_uri()+'?studio=1')
        wait_for_state(page,'frameId>0 && !busy')
        for stock in ('portra400','cinestill800t','hp5plus','daylight400'):
            url=page.evaluate("""async id=>{
                const stock=stockList.findIndex(item=>item.id===id)
                if(stock<0)throw Error(id);
                settings={...defaults,stock};
                if(id==='daylight400'){
                    settings={...defaults,stock,format:36,ev:-.5,warmth:77,grain:250,time:6.5,halo:166,
                              agitation:100,diffusion:51,seed:39427,physicalScan:1};
                    await render();
                    lab.scan(settings,0,[0,0,1,1],1440,961);
                    return canvas.toDataURL('image/webp',.945)
                }
                await render();
                lab.scan(settings,0,[.164,.105,.672,.84],460,384);
                return canvas.toDataURL('image/webp',.91)
            }""",stock)
            assert url.startswith('data:image/webp;base64,')
            Path('web',stock+'.webp').write_bytes(b64decode(url.split(',')[1]))
            if stock=='daylight400':
                # Scan the very same negative. The region is in digital image pixels.
                detail=page.evaluate("""()=>{
                    const [x,y,w,h]=$('demoDetail').dataset.region.split(',').map(Number);
                    const {naturalWidth:W,naturalHeight:H}=$('demoDigital');
                    lab.scan(settings,0,[x/W,y/H,w/W,h/H],600,Math.round(600*h/w));
                    return canvas.toDataURL('image/webp',.99)
                }""")
                Path('web/grainDetail.webp').write_bytes(b64decode(detail.split(',')[1]))
        # Two registered plates for the scroll-driven HP5 cutaway.
        plates=page.evaluate("""async()=>{
            settings={...defaults,stock:stockList.findIndex(s=>s.id==='hp5plus'),physicalScan:1};
            await render();
            return [0,1].map(k=>{
                lab.scan(settings,k,[0,0,1,1],1200,801);
                return canvas.toDataURL('image/webp',.93).split(',')[1];
            });
        }""")
        for name,plate in zip(('tourPrint','tourNegative'),plates):
            Path('web',name+'.webp').write_bytes(b64decode(plate))
        loupe=page.evaluate(Path('guide_loupe.js').read_text(encoding='utf-8-sig'))
        Path('web/loupe.json').write_text(json.dumps(loupe,separators=(',',':'))+'\n')
        browser.close()

if __name__=='__main__':main()
