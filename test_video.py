"""Local video import, seek, processing, trim, audio and return to photo."""
from pathlib import Path
import subprocess,sys,json
from playwright.sync_api import sync_playwright
from browser_checks import wait_for_state
url=sys.argv[1] if len(sys.argv)>1 else Path('docs/index.html').resolve().as_uri()
folder=Path('target')
folder.mkdir(exist_ok=True)
fixture=folder/'clip-fixture.mp4'
try:
    from imageio_ffmpeg import get_ffmpeg_exe
    ffmpeg=get_ffmpeg_exe()
except ImportError:
    ffmpeg='ffmpeg'
subprocess.run([ffmpeg,'-y','-loglevel','error','-f','lavfi','-i','testsrc2=size=320x180:rate=6:duration=1.5','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','1.5','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',str(fixture)],check=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome')
    for mobile in (True,False):
        p=browser.new_page(viewport=dict(width=390,height=844) if mobile else dict(width=1280,height=840),has_touch=mobile,is_mobile=mobile,reduced_motion='reduce')
        p.set_default_timeout(6000)
        p.on('pageerror',lambda e:print('error',str(e)[:240],flush=True))
        p.on('console',lambda m:print('console',m.text[:240],flush=True) if m.type=='error' else None)
        p.goto(url)
        requests=[]
        p.on('request',lambda r: requests.append(r.url[:100]) if r.url.startswith('http') else None)
        p.context.set_offline(True)
        p.click('#beginFilm')
        wait_for_state(p,'!!lab',9000)
        p.set_input_files('#file',fixture)
        wait_for_state(p,'!!source?.clip && !busy && frameId>0',11000)
        def shot(name):
            p.screenshot(path=folder/('clip-'+name+str(mobile)+'.png'),scale='css')
        shot('loaded')
        assert p.is_visible('#timeline')
        p.evaluate("()=>{const el=$('clipTime');el.value=.55;el.dispatchEvent(new Event('input'))}")
        wait_for_state(p,'!clips.scrubbing && source.clip.time>.4',6000)
        p.click('#clipPlay')
        wait_for_state(p,'source.clip.time>.7',6000)
        if p.evaluate('clips.scrubbing'):p.click('#clipPlay')
        p.click('#save')
        shot('export')
        if mobile:
            p.fill('#clipStart','0.5')
            p.fill('#clipEnd','1')
        else:
            p.uncheck('#clipAudio')
            p.select_option('#clipMode','1')
            p.click('#clipMake')
            p.click('#clipCancel')
            wait_for_state(p,"!busy && $('clipDialog').dataset.state==='ready'",8000)
            p.fill('#clipEnd','0.5')
        p.click('#clipMake')
        wait_for_state(p,"!busy && ['done','error'].includes($('clipDialog').dataset.state)",45000)
        print('mobile',mobile,p.locator('#clipNote').inner_text(),flush=True)
        shot('ready')
        assert p.is_visible('#clipDownload')
        with p.expect_download() as ev:
            p.click('#clipDownload')
        dest=folder/('clip-'+str(mobile)+Path(ev.value.suggested_filename).suffix)
        ev.value.save_as(dest)
        data=json.loads(subprocess.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-show_format','-of','json',str(dest)]))
        video=next(t for t in data['streams'] if t['codec_type']=='video')
        print(video['codec_name'],video['nb_read_frames'],data['format']['duration'],flush=True)
        assert (.45<float(data['format']['duration'])<.56 and int(video['nb_read_frames'])==3)
        assert any(t['codec_type']=='audio' for t in data['streams'])==mobile
        def frame(path,seconds):
            return subprocess.check_output([ffmpeg,'-v','error','-ss',str(seconds),'-i',str(path),'-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','-'])
        raw=frame(fixture,.5 if mobile else 0)
        processed=frame(dest,0)
        assert len(raw)==len(processed)==320*180*3
        assert max(processed)-min(processed)>120
        assert sum(abs(x-y) for x,y in zip(raw,processed))/len(raw)>4
        p.click('#clipClose')
        p.evaluate("()=>load('rocket')")
        assert p.is_hidden('#timeline') and p.evaluate("!!source && !source.clip")
        assert not requests,requests
        p.close()
    browser.close()
