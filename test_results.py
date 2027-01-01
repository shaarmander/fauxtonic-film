"""Check direct links, picker return, local CSV and the readings behind the chart."""
import csv,sys,json,statistics
from pathlib import Path
from playwright.sync_api import sync_playwright
from calibration.reference import approved_profiles
records=approved_profiles()
def grain(path):
 rows=json.loads(Path('calibration/field/'+path+'.json').read_text(encoding='utf8'))
 return {key:format(statistics.mean(r['rms'] for r in rows if r['stock']==key),'.2f')
         for key in ('tmax100','tmax400','trix400')}
prior,current=grain('baseline'),grain('held-out')
url=sys.argv[1] if len(sys.argv)>1 else Path('docs/index.html').resolve().as_uri()
with sync_playwright() as p:
 b=p.chromium.launch(channel='chrome')
 for w,h in [(390,844),(1280,880),(320,568)]:
  page=b.new_page(viewport={'width':w,'height':h},reduced_motion='reduce')
  errors=[]
  page.on('pageerror',lambda ex:errors.append(str(ex)))
  page.set_default_timeout(7000)
  page.goto(url+('#calibration' if w!=320 else '#calibration/hp5plus'))
  page.context.set_offline(True)
  page.wait_for_selector('#results[open]')
  def fits():
   assert page.evaluate("!Array.from(document.querySelectorAll('#results, #results article, #results figure, #results table')).some(e=>e.scrollWidth>e.clientWidth+1)")
  fits()
  page.screenshot(path=f'target/report{w}.png')
  assert page.locator('#results article').count()==2
  rows=page.locator('#grainResults tbody tr')
  assert rows.count()==3
  for i,(key,target) in enumerate(zip(prior,('8','10','17'))):
   row=rows.nth(i)
   assert row.locator('td').all_text_contents()==[target,prior[key],current[key]]
   assert 'kodakprofessional.com/' in row.locator('a').get_attribute('href')
  if w==390:
   page.locator('#grainResults').screenshot(path='target/grain-results-mobile.png')
  for key,t in records.items():
   card=page.locator(f'#results [data-stock="{key}"]')
   assert card.locator('.resultSource').get_attribute('href')==t['source']
   assert card.locator('circle').count()==t['count']
   card.locator('summary').click()
   fits()
   with page.expect_download() as info:
    card.locator('button').click()
   data=list(csv.reader(info.value.path().read_text().splitlines()))[1:]
   assert len(data)==t['runs']*t['count']
   for j,row in enumerate(data):
    i,s=divmod(j,t['runs'])
    run=t['checks'][s]
    assert list(map(float,row[1:6]))==[t['levels'][2*i+1],t['reference'][2*i+1],run['seed'],run['before'][i],run['after'][i]]
    assert row[6]==t['source']
  page.keyboard.press('Escape')
  page.wait_for_url(url)
  page.screenshot(path=f'target/links{w}.png')
  page.click('#readResults')
  page.wait_for_selector('#results[open]')
  page.go_back()
  page.wait_for_selector('#results',state='hidden')
  page.click('#beginFilm')
  page.click('#toneBadge')
  page.click('#allResults')
  page.wait_for_selector('#results[open]')
  assert page.url.endswith('#calibration/portra400')
  page.click('#results .close')
  assert page.locator('#toneDetail').is_visible()
  page.click('#toneDetail .close')
  page.click('#openGuide')
  page.click('.guideResults')
  page.wait_for_selector('#results[open]')
  assert not errors,errors
  print(w,'passed',flush=True)
  page.close()
 b.close()
