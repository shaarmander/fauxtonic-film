"""Build smaller display-only renditions using Chromium's WebP encoder.
Full-resolution simulation inputs and the microscope crop are unchanged.
Run after regenerating launch artwork. No outside connections.
"""
from base64 import b64decode
from pathlib import Path
from playwright.sync_api import sync_playwright
web=Path('web')
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome')
    page=b.new_page()
    page.context.set_offline(True)
    for name,width,out,quality in [('mobicat.png',384,'mark',.97),('mobicat.png',96,'tab',.99),('daylight400.webp',960,'launch',.87)]:
        page.goto((web/name).resolve().as_uri())
        data=page.evaluate("""async ([w,q])=>{
            const img=document.images[0];await img.decode();
            const c=document.createElement('canvas');
            c.width=w;c.height=Math.round(w*img.naturalHeight/img.naturalWidth);
            const ctx=c.getContext('2d');
            ctx.imageSmoothingQuality='high';ctx.drawImage(img,0,0,c.width,c.height);
            return c.toDataURL('image/webp',q).split(',')[1]
        }""",[width,quality])
        (web/(out+'.webp')).write_bytes(b64decode(data))
    b.close()
