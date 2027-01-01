"""Refresh guide examples from the bundled sample, using the local scanner."""
from pathlib import Path
from base64 import b64decode
from playwright.sync_api import sync_playwright
from browser_checks import wait_for_state

def main():
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome',headless=True)
        page=browser.new_page()
        page.context.set_offline(True)
        page.goto(Path('docs/index.html').resolve().as_uri()+'?studio=1')
        wait_for_state(page,'frameId>0 && !busy')
        for stock in ('portra400','cinestill800t','hp5plus'):
            url=page.evaluate("""async id=>{
                const stock=stockList.findIndex(item=>item.id===id)
                if(stock<0)throw Error(id);
                settings={...defaults,lens:1,aperture:5.6,stock};
                await render();
                lab.scan(settings,0,[.164,.105,.672,.84],460,384);
                return canvas.toDataURL('image/webp',.91)
            }""",stock)
            assert url.startswith('data:image/webp;base64,')
            Path('web',stock+'.webp').write_bytes(b64decode(url.split(',')[1]))
        browser.close()

if __name__=='__main__':main()
