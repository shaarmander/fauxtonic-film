'use strict';
const $=id=>document.getElementById(id),all=q=>Array.from(document.querySelectorAll(q));
const films=initFilms();
const icons={
 info:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18 M12 11v5 M12 7.5v.3',
 folder:'M3 19V5h7l2 3h9v11z M3 11h18',download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
 reset:'M3 10a9 9 0 1 1 2 8 M3 4v6h6',split:'M3 5h18v14H3z M12 2v20M6 9v6M9 9v6',
 loupe:'M10 17a7 7 0 1 0 0-14 7 7 0 1 0 0 14M15 15l6 6M7 9h.2m3.7-2h.2m-1 5h.2m3-2h.2',
 minus:'M5 12h14',plus:'M5 12h14M12 5v14',target:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6M9 9h6v6H9z',
 sun:'M12 17a5 5 0 1 0 0-10 5 5 0 1 0 0 10M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
 bath:'M8 3h8M10 3v7l-6 9q-.8 2 2 2h12q2.8 0 2-2l-6-9V3M8 14h8',
 sliders:'M3 6h8m4 0h6M3 12h3m4 0h11M3 18h11m4 0h3M11 4v4M8 10v4m8 2v4',
 film:'M3 4h18v16H3zM7 4v16M17 4v16M3 9h4m10 0h4M3 15h4m10 0h4',
 iris:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M4.2 5.8h11.3 M19.8 18.2H8.5 M13.5 2.2l5.7 9.9 M10.5 21.8 4.8 12 M21.3 8.2l-5.7 10 M2.7 15.8l5.7-10',
 catalog:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 shuffle:'M3 6h2c6 0 7 12 13 12h3m-3-3 3 3-3 3M3 18h2q2 0 4-3m5-6q2-3 4-3h3m-3-3 3 3-3 3',x:'M6 6l12 12M6 18 18 6'
};
for(let el of all('[data-icon]'))el.insertAdjacentHTML('afterbegin','<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round"><path d="'+icons[el.dataset.icon]+'"/></svg>');
const controls=[
 ['focus','Focus offset',-300,300,1,0,' µm','lensParams','lensFocus'],
 ['dispersion','Dispersion',0,200,1,100,'%','lensParams'],
 ['polish','Surface scatter',0,200,1,100,'%','lensParams'],
 ['age','Time in storage',0,50,1,0,' yr','ageControls'],
 ['storageTemp','Temperature',-18,40,1,21,' °C','conditions'],
 ['humidity','Relative humidity',20,90,1,45,'%','conditions'],
 ['ev','Exposure',-4,4,.1,0,' EV','exposure'],
 ['warmth','Warmth',-100,100,1,0,'','exposure'],
 ['halo','Halation',0,300,1,100,'%','exposure'],
 ['grain','Grain scale',0,250,1,100,'%','exposure'],
 ['coating','Coating variation',0,250,1,100,'%','exposure'],
 ['time','Development time',4,13,.1,8,' min','chemistry'],
 ['agitation','Agitation',0,100,1,50,'%','chemistry'],
 ['diffusion','Diffusion',0,100,1,65,'%','chemistry'],
 ['contrast','Contrast',60,150,1,100,'%','printing'],
 ['color','Saturation',0,175,1,100,'%','printing'],
 ['lift','Brightness',-50,50,1,0,'','printing']
];
const stops=[2.8,4,5.6,8,11,16,22];
const lensDefaults={lens:0,aperture:5.6};
const defaults={physicalScan:1,stock:0,seed:17461,format:36,ei:0,developer:0,...lensDefaults};
$('chemistry').insertAdjacentHTML('beforeend','<div id="developerMode"><label for="developer">Developer</label><select id="developer"><option value="0">Balanced</option><option value="1">Fine grain</option><option value="-1">High acutance</option></select></div>');
$('developer').onchange=e=>{settings.developer=+e.target.value;refresh();queue()};
for(const b of $('agePresets').children)b.onclick=()=>{settings.storageTemp=+b.dataset.temp;refresh();queue()};
function showStorage(s,st){
 const a=storageEffects(st,s);
 $('ageLabel').textContent=s.age?s.age+' yr · '+s.storageTemp+' °C':'Fresh';
 for(const b of $('agePresets').children){
   const on=Number(b.dataset.temp)===s.storageTemp;
   b.classList.toggle('on',on);b.setAttribute('aria-pressed',on);
 }
 const speed=-Math.log2(a.sensitivity[1]);
 const fog=100*(1-Math.exp(-a.ageFog[1]));
 $('ageReadout').textContent=s.age?'Estimated speed loss '+speed.toFixed(2)+' EV · Added fog '+fog.toFixed(2)+'% of sites'+(st.mono?'':' · Green layer'):'Increase the years to age this roll.';
}
const meterIndices=[0,12,25,32,40,50,64,80,100,125,160,200,250,320,400,500,640,800,1000,1250,1600,2000,2500,3200,6400];
$('exposure').insertAdjacentHTML('beforeend','<div id="metering"><label for="ei">Meter at</label><select id="ei" title="Auto matches box speed. A higher exposure index gives the film less light."></select></div>');
for(const n of meterIndices)$('ei').add(new Option(n?'EI '+n:'Auto',n));
$('ei').onchange=e=>{settings.ei=+e.target.value;refresh();queue()};
for(const [key,name,min,max,step,value,unit,group,id=key] of controls){
 defaults[key]=value;
 if(group==='lensParams')lensDefaults[key]=value;
 $(group).insertAdjacentHTML('beforeend','<div class="param" id="row-'+id+'"><label for="'+id+'" title="Double-click to reset">'+name+'</label><output for="'+id+'" id="'+id+'-value"></output><input type="range" id="'+id+'" min="'+min+'" max="'+max+'" step="'+step+'"></div>');
 $(id).oninput=e=>{settings[key]=+e.target.value;refresh();queue()};
 $('row-'+id).querySelector('label').ondblclick=()=>{settings[key]=value;refresh();queue()};
}
const stage=$('stage'),frame=$('frame'),orig=$('original'),canvas=$('image');
let lab,settings={...defaults},view=0,source,stats,preview,zoom=1,dx=0,dy=0,split=.5,fitScale=1;
let busy=false,microPoint=[.5,.5],patch,marker=false,token=0,timer=0,queued=false,frameId=0;
function message(msg,delay=0){
 clearTimeout(timer);$('message').textContent=msg;
 if(delay)timer=setTimeout(()=>message(''),delay);
}
const scanProgress=previewProgress();
function fail(e){scanProgress.clear();console.error(e);message(e.message||String(e),8000)}
function clamp(x,a,b){return Math.max(a,Math.min(b,x))}
function lock(v){busy=v;for(const id of ['archive','save','open','reset','rocket','astronaut','chart','download','loupe','restore'])$(id).disabled=v;$('scroll').inert=v;$('views').inert=v}
function active(seg,val){for(const el of $(seg).children){let on=+el.dataset.val===val;el.classList.toggle('on',on);el.setAttribute('aria-pressed',on)}}
// Draw a meridional section of the same pairs of spherical surfaces used by
// the tracer. Positive radii have their centre of curvature on the right.
function lensSection(info){
 const {surfaces}=info;
 const paths=[];
 const sag=(surface,y)=>surface.z+surface.radius-Math.sign(surface.radius)*
   Math.sqrt(Math.max(0,surface.radius**2-y**2));
 for(let i=0;i<surfaces.length;i+=2){
   const a=surfaces[i],b=surfaces[i+1],h=Math.min(a.clear,b.clear),points=[];
   for(let j=-18;j<=18;j++){const y=j*h/18;points.push([sag(a,y),y])}
   for(let j=18;j>=-18;j--){const y=j*h/18;points.push([sag(b,y),y])}
   paths.push(points);
 }
 const points=paths.flat(),x=points.map(p=>p[0]),lo=Math.min(...x),hi=Math.max(...x);
 const scale=Math.min(124/(hi-lo),34/Math.max(...points.map(p=>p[1])));
 const glass=$('lensGlass'),rays=$('lensRays');
 glass.replaceChildren();rays.replaceChildren();
 function draw(group,path,end){
   const el=document.createElementNS('http://www.w3.org/2000/svg','path');
   const coords=path.map(([x,y])=>[72+(x-(lo+hi)/2)*scale,42+y*scale].map(v=>v.toFixed(2)).join(' '));
   el.setAttribute('d','M'+coords.join('L')+end);group.append(el);
 }
 for(const path of paths)draw(glass,path,'Z');
 // Parallel incident rays at the center wavelength. The diagram clips the
 // outgoing bundle at its frame edge, leaving room to show the glass shapes.
 for(const ratio of [-.90,-.42,.42,.90]){
   const h=ratio*info.pupil/2,path=[[(lo+hi)/2-68/scale,h]];
   const ray=opticsModel.trace(info,0,h,0,1,path);
   if(ray)draw(rays,[...path,[info.film,ray.x]],'');
 }
}
function lensSpots(info){
 // Plot the sampled RGB kernels in the same micrometers per pixel. Remove
 // each field's mean image shift, keeping all lateral color differences.
 const fields=[info.on,info.off].map(bands=>{
   const shift=bands.reduce((a,b)=>a+b.centroid*b.transmission,0)/bands.reduce((a,b)=>a+b.transmission,0);
   return bands.flatMap((b,c)=>b.spots.filter(p=>p.w>0).map(p=>
     ({x:1000*(p.x-shift),y:1000*p.y,weight:p.w/b.transmission,channel:c})));
 });
 const across=10*Math.ceil(.3*Math.max(1,...fields.flat().map(p=>Math.hypot(p.x,p.y))));
 $('spotScale').textContent='Both plots · '+across+' µm across';
 for(const [i,points] of fields.entries()){
   const g=$(i?'spotEdge':'spotCenter').getContext('2d');
   const w=g.canvas.width,h=g.canvas.height;
   g.clearRect(0,0,w,h);g.save();g.translate(w/2,h/2);
   g.strokeStyle='#403848';g.beginPath();g.moveTo(-w/2,0);g.lineTo(w/2,0);g.moveTo(0,-h/2);g.lineTo(0,h/2);g.stroke();
   g.globalCompositeOperation='screen';
   for(const p of points){
     g.fillStyle=['#ff594d','#4aff88','#6591ff'][p.channel];
     g.globalAlpha=Math.min(1,p.weight*16);
     g.beginPath();g.arc(p.x*w/across,-p.y*w/across,2.65,0,2*Math.PI);g.fill();
   }
   g.restore();
 }
}
for(const [i,lens] of lensList.entries())$('lens').add(new Option(lens.name,i));
for(const value of stops)$('aperture').add(new Option('f/'+value,value));
for(const key of ['lens','aperture'])$(key).onchange=e=>{
 settings[key]=+e.target.value;refresh();queue();
};
$('lensReset').onclick=()=>{
 const lens=settings.lens;Object.assign(settings,lensDefaults,{lens});refresh();queue();
};
$('lensMore').onclick=()=>{
 const notes=$('lensNotes');
 notes.hidden=!notes.hidden;
 $('lensMore').setAttribute('aria-expanded',String(!notes.hidden));
 if(!notes.hidden)lensSpots(lensSummary(settings,lab?.aspect));
};
let lensReadoutKey='';
function showOptics(s){
 const key=opticsModel.select(s)+'/'+lab?.aspect;
 if(key===lensReadoutKey)return;
 $('lens').value=s.lens;$('aperture').value=s.aperture;
 $('lensBody').hidden=!s.lens;
 if(s.lens){
   const info=lensSummary(s,lab?.aspect);
   $('lensDesc').textContent=lensList[s.lens].desc;
   $('lensElements').textContent=info.elements;
   $('lensPupil').textContent=info.pupil.toFixed(1)+' mm';
   $('lensLight').textContent=(info.transmission*100).toFixed(1)+'%';
   $('lensCenter').textContent=info.center.toFixed(1)+' µm';
   $('lensEdge').textContent=info.edge.toFixed(1)+' µm';
   lensSection(info);
   if(!$('lensNotes').hidden)lensSpots(info);
 }
 lensReadoutKey=key;
}
function refresh(){
 const s=settings,st=stockList[s.stock];
 $('after').textContent=['Virtual film',st.reversal?'Slide':'Negative','Developer','Silver'][view];
 showStorage(s,st);
 active('scannerType',st.reversal?0:s.physicalScan);
 $('scannerType').lastElementChild.disabled=!!st.reversal;
 $('scanExplain').textContent=st.reversal?'Slides use the fast scanner.':s.physicalScan?
   'Optical preview · Reads representative grains through a finite aperture. Large formats can take minutes.':
   'Optical mode scans transmitted light through a finite aperture.';
 $('hp5Open').hidden=!['hp5plus','portra400'].includes(st.id)||!!lab?.frozen||!!s.lens;
 $('labLabel').textContent=(st.id==='portra400'?'Portra 400':'HP5')+' physics lab';
 $('lensPanel').hidden=!films.studio;
 showOptics(s);
 $('stock').value=s.stock;$('desc').textContent=st.desc;$('chip').style.setProperty('--chip',st.hue);
 stockPicker.describe(st);
 $('metering').hidden=$('row-coating').hidden=!st.model;
 $('row-coating').style.display=st.model?'':'none';
 $('ei').options[0].text='Auto · '+(st.speedLabel||('ISO '+st.iso));
 $('ei').value=settings.ei;
 $('developerMode').hidden=!st.model?.silver;
 $('developer').value=settings.developer;
 $('bathLabel').textContent=!st.model?'':st.process+' · '+(st.model.silver?'Silver':st.reversal?'Reversal':st.mono?'Mono dye':'Color dye');
 const filmView=st.reversal?'Slide':'Negative';
 $('views').querySelector('[data-val="1"]').textContent=filmView;
 $('outputType').options[1].text=filmView;
 $('layer').options[1].text=st.mono?'Monochrome layer':'Green-sensitive layer';
 $('row-coating').querySelector('label').title='Variation in sensitivity, fog and local light scattering. Double-click to reset.';

 $('seed').textContent=s.seed;
 active('formats',s.format);active('views',view);stage.classList.toggle('bath',view===2);
 $('silverLayer').hidden=view!==3||!!st.mono;
 $('row-color').style.display=st.mono?'none':'';
 for(let [key,,min,max,step,base,unit,,id=key] of controls){
   let v=s[key],el=$(id);el.value=v;
   let pos=(v-min)/(max-min)*100,zero=min<0?100*(-min)/(max-min):0;
   el.style.setProperty('--min',Math.min(pos,zero)+'%');el.style.setProperty('--max',Math.max(pos,zero)+'%');
   $('row-'+id).classList.toggle('changed',v!==base);
   $(id+'-value').value=(min<0&&v>0?'+':'')+v.toFixed(step<1?1:0)+unit;
 }
}
function setView(v){view=v;refresh();queue()}
$('silverLayer').onchange=e=>{lab.layer=+e.target.value;queue()};
for(let evt of ['pointerdown','wheel'])$('silverLayer').addEventListener(evt,e=>e.stopPropagation());
// Keep the native selector for quick changes. Both paths use the same indices
// as the saved negative, even when the catalog is grouped or filtered.
const stockPicker=(()=>{
 const dialog=$('stockDialog'),choices=$('stockChoices'),search=$('stockSearch');
 const brand=$('stockBrand'),kind=$('stockType'),browse=$('browseStocks'),select=$('stock');
 function node(tag,text,cls){
   const el=document.createElement(tag);
   if(text)el.textContent=text;
   if(cls)el.className=cls;
   return el;
 }
 function normalize(text){return text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'')}
 function speed(s){return s.speedLabel||'ISO '+s.iso}
 let picking=false;
 const cards=stockList.map((s,i)=>{
   const terms=[s.brand,s.name,s.type,s.grain,s.process,s.desc,speed(s),
     s.mono?'monochrome black and white bw':s.reversal?'slide reversal':''];
   const face=node('button','','stockChoice');
   face.type='button';face.dataset.stock=i;
   const roll=node('span','','stockRoll');
   roll.style.setProperty('--chip',s.hue);
   roll.append(node('span',/^EI\b/.test(speed(s))?'EI':'ISO'),String(s.iso));
   const copy=node('span','','stockCopy'),maker=node('span',s.brand,'stockMaker caps');
   const process=s.process==='Color'||s.process==='B&W'?'':s.process;
   const summary=[s.type,process,s.grain].filter(Boolean).join(' · ');
   copy.append(maker,node('strong',s.name),node('span',summary,'stockKind'),node('small',s.desc));
   face.append(roll,copy);
   face.onclick=()=>{dialog.close();if(picking)films.show(i);else choose(i)};
   return {s,i,face,maker,terms:terms.map(t=>normalize(t||''))};
 });
 let described;
 function describe(s){
   if(described===s)return;
   described=s;
   const facts=$('stockFacts'),m=s.model;
   const specs=[speed(s),s.process].filter(Boolean).join(' · ');
   $('stockSpecs').textContent=specs.length>20?speed(s):specs;
   facts.replaceChildren(node('strong',[s.brand,s.name].filter(Boolean).join(' ')));
   facts.append(node('p',[s.type,s.grain].filter(Boolean).join(' · ')),node('p',specs));
   if(s.evidence)facts.append(node('p',s.evidence));
   if(s.source){
     const link=node('a','Manufacturer reference ↗');
     link.href=s.source;link.target='_blank';link.rel='noopener noreferrer';
     facts.append(link);
   }
   if(!m)return;
   facts.append(node('hr'),node('strong','Estimated grain populations'),
      node('p','Model defaults by crystal diameter and share of sites at 100% grain scale.'));
   m.diameters.forEach((d,i)=>{
     const row=node('div','','population'),bar=node('i'),fill=node('b'),share=100*m.fractions[i];
     fill.style.width=share+'%';bar.append(fill);bar.setAttribute('aria-hidden','true');
     row.append(node('span',d.toFixed(2)+' µm'),bar,node('span',Number(share.toFixed(1))+'%'));
     facts.append(row);
   });
   const optical=node('dl');
   for(const [key,value] of [['Forward scatter',m.scatter.toFixed(2)+' µm'],['Base fog',Number((100*m.fog).toFixed(2))+'%'],['Anti-halation',m.od.toFixed(2)+' OD']]){
     optical.append(node('dt',key),node('dd',value));
   }
   facts.append(optical,node('p','These values are simulation estimates. Actual emulsion formulas vary.'));
 }
 function choose(i){
   if(busy||lab?.frozen||!stockList[i]){select.value=settings.stock;return}
   settings.stock=i;refresh();queue();
 }
 function results(){
   const words=search.value.trim().split(/\s+/).map(normalize).filter(Boolean);
   const list=cards.filter(({s,terms})=>(!brand.value||s.brand===brand.value)&&(!kind.value||s.type===kind.value)&&
     words.every(word=>terms.some(t=>t.includes(word))));
   $('stockCount').textContent=list.length+' of '+cards.length+' stocks';
   $('clearStocks').disabled=!(brand.value||kind.value||search.value);
   choices.replaceChildren();
   const active=list.find(c=>c.i===(picking?films.index:settings.stock));
   for(const card of list){
     const {face,maker,s}=card;
     maker.textContent=s.brand;
     if(card===active){maker.append(node('b',picking?'Selected':'Loaded'));face.setAttribute('aria-current','true')}
     else face.removeAttribute('aria-current');
     face.tabIndex=card===(active||list[0])?0:-1;
     choices.append(face);
   }
   if(!list.length)choices.append(node('p','No matches. Try another name, speed or process.','noStocks'));
   choices.scrollTop=0;
 }
 function clear(){
   search.value=brand.value=kind.value='';
   results();
 }
 function open(){
   picking=!$('filmGate').hidden;
   if(busy||(!picking&&lab?.frozen))return;
   clear();dialog.showModal();
   if(matchMedia('(pointer:fine)').matches)search.focus();
   choices.querySelector('[aria-current]')?.scrollIntoView({block:'nearest'});
 }
 function init(){
   const groups=new Map();
   for(const {s,i} of cards){
     if(!groups.has(s.brand)){
       const group=node('optgroup');group.label=s.brand;
       groups.set(s.brand,group);select.append(group);
     }
     groups.get(s.brand).append(new Option(s.source?s.brand+' '+s.name:s.name,i));
   }
   for(const name of [...groups.keys()].sort())brand.add(new Option(name));
   for(const type of new Set(stockList.map(s=>s.type)))kind.add(new Option(type));
   browse.append(' '+cards.length);
 }
 select.onchange=()=>choose(+select.value);
 $('stockDetails').onkeydown=e=>{if(e.code==='Space')e.stopPropagation()};
 browse.onclick=open;
 $('clearStocks').onclick=()=>{clear();search.focus()};
 search.oninput=brand.onchange=kind.onchange=results;
 search.onkeydown=e=>{
   if(e.isComposing)return;
   const target=choices.querySelector(search.value?'button':'button[tabindex="0"]');
   if(e.key==='Enter'){e.preventDefault();target?.click()}
   if(e.key==='ArrowDown'){e.preventDefault();target?.focus()}
 };
 choices.onfocusin=e=>{
   if(!e.target.matches('button'))return;
   choices.querySelector('[tabindex="0"]').tabIndex=-1;
   e.target.tabIndex=0;
 };
 choices.onkeydown=e=>{
   const rows=Array.from(choices.children),i=rows.indexOf(e.target);
   const cols=matchMedia('(max-width:735px)').matches?1:2;
   const next={Home:0,End:rows.length-1,ArrowLeft:i-1,ArrowRight:i+1,ArrowDown:i+cols,ArrowUp:i-cols}[e.key];
   if(i<0||next===undefined)return;
   e.preventDefault();
   if(e.key==='ArrowUp'&&next<0)search.focus();
   else rows[clamp(next,0,rows.length-1)].focus();
 };
 return {init,describe,open};
})();
for(const b of $('scannerType').children)b.onclick=()=>{settings.physicalScan=+b.dataset.val;refresh();queue()};
for(const b of $('formats').children)b.onclick=()=>{settings.format=+b.dataset.val;refresh();queue()};
for(const b of $('views').children)b.onclick=()=>setView(+b.dataset.val);
$('reset').onclick=()=>{if(films.active){films.setup(settings.stock);setView(0);return}settings=lab.frozen?{...settings,contrast:100,color:100,lift:0}:{...defaults};setView(0)};
$('shuffle').onclick=()=>{settings.seed=1+Math.floor(Math.random()*999999);refresh();queue()};
$('credits').textContent=ASSETS.credits;
$('studio').onclick=$('help').onclick=()=>$('about').showModal();
for(let el of all('.close'))el.onclick=()=>el.closest('dialog').close();
for(const d of all('dialog'))d.onclick=e=>{if(e.target===d&&e.clientX<d.getBoundingClientRect().left)d.close()};
let viewport=[0,0,1,1],screenW=1,screenH=1;
const reference=document.createElement('canvas');
const touchDevice=()=>matchMedia('(pointer: coarse)').matches;
const touchLimits={edge:4096,pixels:8000000};
// Keep the existing scan-input raster for comparison. The smaller reference
// still goes into SILVER2 so its file layout and storage cost stay unchanged.
let originalRaster=reference;
function rememberOriginal(input,src){
 const old=originalRaster;
 originalRaster=input?.raster||reference;
 if(old!==reference&&old!==originalRaster)old.width=old.height=0;
 const scaled=input&&(src.reduced||input.w!==(src.bitmap?.width||src.w)||input.h!==(src.bitmap?.height||src.h));
 $('before').textContent=!input?'Preview':scaled?'Resampled':'Original';
 $('before').title=(input?'Input':'Saved preview')+' · '+originalRaster.width+' × '+originalRaster.height;
}
function drawOriginal(){
 if(!preview||!originalRaster.width)return;
 const {width:w,height:h}=originalRaster;
 if(orig.width!==screenW||orig.height!==screenH){orig.width=screenW;orig.height=screenH}
 const ctx=orig.getContext('2d'),[x,y,u,v]=viewport;
 // Turn off interpolation once source pixels become visible. The film
 // scanner resolves the same region independently in crystal coordinates.
 const pixelView=screenW>=1.5*w*u;
 orig.classList.toggle('pixelView',pixelView);
 ctx.imageSmoothingEnabled=!pixelView;
 ctx.imageSmoothingQuality='high';
 ctx.drawImage(originalRaster,x*w,y*h,u*w,v*h,0,0,screenW,screenH);
}
let compareHintShown=false,hintTimer;
function dismissCompareHint(){
 clearTimeout(hintTimer);$('compareHint').hidden=true;
}
function divider(value){
 split=clamp(value,0,1);
 const width=frame.clientWidth,n=Math.round(split*100);
 frame.style.setProperty('--split',split*100+'%');
 frame.classList.toggle('hideBefore',width*split<82);
 frame.classList.toggle('hideAfter',width*(1-split)<106);
 $('line').setAttribute('aria-valuenow',n);
 $('line').setAttribute('aria-valuetext',n+'% '+$('before').textContent+', '+(100-n)+'% '+$('after').textContent);
}
function layout(){
 if(!preview)return;
 const w=preview.w,h=preview.h,W=stage.clientWidth,H=stage.clientHeight;
 fitScale=Math.max(.001,Math.min((W-(innerWidth>735?48:22))/w,(H-12)/h));
 const fw=w*zoom*fitScale,fh=h*zoom*fitScale;
 const mx=Math.max(0,(fw-W)/2),my=Math.max(0,(fh-H)/2);
 dx=clamp(dx,-mx,mx);dy=clamp(dy,-my,my);
 const sw=Math.min(fw,W),sh=Math.min(fh,H);
 viewport=[(fw-sw-2*dx)/(2*fw),(fh-sh-2*dy)/(2*fh),sw/fw,sh/fh];
 const scale=Math.min(devicePixelRatio||1,2048/Math.max(sw,sh));
 screenW=Math.max(1,Math.round(sw*scale));screenH=Math.max(1,Math.round(sh*scale));
 Object.assign(frame.style,{width:sw+'px',height:sh+'px',left:((W-sw)/2)+'px',top:((H-sh)/2)+'px'});
 divider(split);
 $('fit').textContent=zoom===1?'Fit':zoom.toFixed(zoom<10?1:0)+'×';
 stage.style.cursor=marker?'crosshair':zoom>1?'grab':stage.classList.contains('compare')?'ew-resize':'default';
 const perPixel=settings.format*1000/Math.max(fw,fh);
 const unit=10**Math.floor(Math.log10(perPixel*115));
 const size=[5,2,1].find(n=>n*unit/perPixel<=115)*unit;
 $('ruler').textContent=size>=1000?size/1000+' mm':Number(size.toPrecision(2))+' µm';
 $('ruler').style.setProperty('--bar',size/perPixel+'px');
 $('ruler').hidden=zoom<1.5;
 if(zoom!==1)dismissCompareHint();
 if(stage.classList.contains('compare')||stage.classList.contains('hold'))drawOriginal();
 if(!busy&&source)queue();
}
function fit(){zoom=1;dx=dy=0;layout()}
function changeZoom(m,x=0,y=0){
 const newZoom=clamp(m,.5,30000);
 dx=x+(dx-x)*newZoom/zoom;dy=y+(dy-y)*newZoom/zoom;zoom=newZoom;layout();
}
function jump(x,y,side){
 if(!preview||busy)return;
 const full=Math.max(preview.w,preview.h);
 zoom=clamp(settings.format*1000*Math.min(stage.clientWidth,stage.clientHeight)/(side*full*fitScale),1,30000);
 dx=(.5-x)*preview.w*zoom*fitScale;dy=(.5-y)*preview.h*zoom*fitScale;
 layout();
}
function grainZoom(){
 if(!preview)return;
 if(zoom>60){fit();return}
 jump(viewport[0]+viewport[2]/2,viewport[1]+viewport[3]/2,135);
}
$('grainZoom').onclick=grainZoom;
$('fit').onclick=fit;$('actual').onclick=()=>changeZoom(originalRaster.width/(preview.w*fitScale));
$('in').onclick=()=>changeZoom(zoom*1.6);$('out').onclick=()=>changeZoom(zoom/1.6);
new ResizeObserver(layout).observe(stage);
stage.onwheel=e=>{
 if(!preview||busy||e.target.closest('select'))return;
 e.preventDefault();const b=stage.getBoundingClientRect();
 const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?b.height:1);
 changeZoom(zoom*Math.exp(-clamp(delta,-150,150)*(e.ctrlKey ? .009 : .0024)),e.clientX-b.left-b.width/2,e.clientY-b.top-b.height/2);
};


function compare(){
 const on=stage.classList.toggle('compare');
 dismissCompareHint();$('compare').classList.toggle('on',on);
 $('compare').setAttribute('aria-pressed',on);
 split=.5;layout();
}
function filmCompare(){
 if(!preview||lab.frozen)return;
 if(!stage.classList.contains('compare'))compare();
 else divider(.5);
 if(compareHintShown)return;
 compareHintShown=true;
 const verb=touchDevice()?'Pinch':'Scroll';
 $('compareHint').textContent='Drag to compare. '+verb+' to see pixels and film grain.';
 $('compareHint').hidden=false;
 hintTimer=setTimeout(dismissCompareHint,8000);
}
$('compare').onclick=compare;
$('line').onkeydown=e=>{
 if(busy)return;
 const step=e.shiftKey ? .1 : .01;
 const next={ArrowRight:split+step,ArrowUp:split+step,ArrowLeft:split-step,ArrowDown:split-step,
   PageUp:split+.1,PageDown:split-.1,Home:0,End:1}[e.key];
 if(typeof next!=='number')return;
 e.preventDefault();e.stopPropagation();dismissCompareHint();divider(next);
};
function selectPoint(on=true){
 marker=on;$('loupe').classList.toggle('on',on);dismissCompareHint();
 message(on?'Choose a point on the image to inspect its crystals.':'');layout();
}
$('loupe').onclick=()=>selectPoint(!marker);
$('pick').onclick=()=>{$('micro').close();selectPoint()};
const pointers=new Map();
let drag=null;
function pinchMeasure(){
 const [a,b]=pointers.values(),r=stage.getBoundingClientRect();
 return {x:(a.x+b.x-r.width)/2-r.left,y:(a.y+b.y-r.height)/2-r.top,
   span:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
}
function moveDivider(x){
 const r=frame.getBoundingClientRect();
 divider((x-r.left)/r.width);
}
stage.onpointerdown=e=>{
 if(!preview||busy||e.button!==0||pointers.size>=2||e.target.closest('select,button'))return;
 const r=frame.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
 if(marker){
   if(x<0||x>1||y<0||y>1)return;
   selectPoint(false);microPoint=[viewport[0]+x*viewport[2],viewport[1]+y*viewport[3]];inspectArea();return;
 }
 stage.setPointerCapture(e.pointerId);
 pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
 dismissCompareHint();
 if(pointers.size===2){
   drag={mode:'pinch',...pinchMeasure(),zoom,dx,dy};stage.classList.remove('dividing');return;
 }
 const near=Math.abs(x-split)*r.width<=24;
 const dividing=stage.classList.contains('compare')&&(near||zoom<=1);
 if(dividing){
   // Do not move the split on first contact. A second finger may be about to pinch.
   drag={mode:'split',offset:near?(x-split)*r.width:0};
   stage.classList.add('dividing');
 }else drag={mode:'pan',x:e.clientX-dx,y:e.clientY-dy};
};
stage.onpointermove=e=>{
 if(!drag||busy||!pointers.has(e.pointerId))return;
 pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(drag.mode==='split'){moveDivider(e.clientX-drag.offset);return}
 if(drag.mode==='pinch'){
   const p=pinchMeasure();
   zoom=clamp(drag.zoom*p.span/drag.span,1,30000);
   dx=p.x+(drag.dx-drag.x)*zoom/drag.zoom;
   dy=p.y+(drag.dy-drag.y)*zoom/drag.zoom;
 }else{dx=e.clientX-drag.x;dy=e.clientY-drag.y}
 layout();
};
stage.onpointercancel=stage.onlostpointercapture=stage.onpointerup=e=>{
 if(!pointers.delete(e.pointerId))return;
 if(!busy&&drag?.mode==='split'&&e.type==='pointerup')moveDivider(e.clientX-drag.offset);
 stage.classList.remove('dividing');
 const [p]=pointers.values();
 drag=p?{mode:'pan',x:p.x-dx,y:p.y-dy}:null;
};
window.addEventListener('keydown',e=>{
 if(!$('splash').hidden||!$('filmGate').hidden||document.querySelector('dialog[open]')||busy||e.ctrlKey||e.metaKey||e.target.matches('select,input,textarea'))return;
 if(e.key==='Escape')selectPoint(false);
 if(e.code==='Space'&&!e.target.matches('button:focus-visible')){
   e.preventDefault();if(!e.repeat){drawOriginal();stage.classList.add('hold')}
 }
 if(e.repeat)return;
 if(e.code==='KeyG')grainZoom();if(e.code==='KeyC')compare();if(e.code==='KeyM')selectPoint(!marker);if(e.key==='0')fit();
});
window.addEventListener('keyup',e=>{if(e.code==='Space')stage.classList.remove('hold')});
window.addEventListener('blur',()=>{stage.classList.remove('hold','dividing');pointers.clear();drag=null});
function histogram(){
 const c=$('hist'),g=c.getContext('2d',{willReadFrequently:true}),w=c.width,h=c.height;
 g.globalCompositeOperation='source-over';g.clearRect(0,0,w,h);
 g.drawImage(canvas,0,0,w,h);
 let a=g.getImageData(0,0,w,h).data,bins=Array.from({length:3},()=>new Float32Array(128));
 for(let i=0;i<a.length;i+=4)for(let k=0;k<3;k++)bins[k][a[i+k]>>1]++;
 g.clearRect(0,0,w,h);g.globalCompositeOperation='screen';
 const peak=Math.max(...bins.flatMap(t=>Array.from(t)));
 for(let k=0;k<3;k++){
   g.fillStyle=['#e56655ac','#73cf98ac','#699ef9be'][k];g.beginPath();g.moveTo(0,h);
   for(let i=0;i<128;i++)g.lineTo(i*w/127,h-1-(h-5)*Math.sqrt(bins[k][i]/peak));
   g.lineTo(w,h);g.fill();
 }
}
function queue(){
 token++;
 if(queued||busy)return;
 queued=true;
 requestAnimationFrame(()=>{queued=false;if(!busy)render().catch(fail)});
}
// Keep a yielding optical scan exclusive until its GPU tiles are released.
let pendingScan=null,displayToken=-1;
async function finishScan(){
 if(pendingScan)await pendingScan.catch(()=>{});
}
async function render(task){
 if(!source)return;
 task??=scanProgress.start('Preview');
 try{
   const id=++token,s={...settings},st=stockList[s.stock];
   if(!lab.frozen&&!traced[st.id])task.step('Tracing photons','Calibrating the stock response on this device');
   const cal=lab.frozen?null:await calibration(st);
   if(id!==token)return;
   stats=cal;
   if(pendingScan)await finishScan();
   if(id!==token)return;
   const revision=lab.revisions;
   lab.setup(s,cal,task.step);
   if(revision===lab.revisions)task.step('Reusing developed grains',lab.frozen?'Saved negative':'Unchanged exposure and development');
   if(s.physicalScan&&view<2&&!st.reversal){
     const running=lab.scan(s,view,viewport,screenW,screenH,(fraction,tile)=>{
       if(id!==token)throw new DOMException('Interrupted','AbortError');
       task.scan(fraction,tile);
     });
     pendingScan=running;
     try{await running}catch(err){if(err.name==='AbortError')return;throw err}
     finally{if(pendingScan===running)pendingScan=null}
     if(id!==token)return;
   }else{
     task.step(['Fast print','Fast negative','Developer map','Silver map'][view],'WebGL 2');
     lab.scan(s,view,viewport,screenW,screenH);
   }
   histogram();frameId++;displayToken=id;
   const label=['Virtual film',st.reversal?'Slide':'Negative','Developer','Silver'][view];
   if($('after').textContent!==label){$('after').textContent=label;divider(split)}
   const n=lab.nx*lab.ny*16*(st.mono?1:3);
   $('traceInfo').textContent=n.toLocaleString()+' fixed sites · '+lab.pitch.toFixed(2)+' µm per 16-site cell. Zoom, pan and export scan this same negative.';
   $('grainZoom').textContent=zoom>60?'Fit frame':'Grain zoom';
   if(!marker)message('');
   task.end();
 }finally{task.end(false)}
}
function wedge(){
 const c=document.createElement('canvas');c.width=1440;c.height=900;
 const g=c.getContext('2d');g.fillStyle='#30302f';g.fillRect(0,0,c.width,c.height);
 g.fillStyle='#fff';g.font='24px monospace';g.fillText('SILVERROOM    /    EXPOSURE WEDGE',65,74);
 const colors=['#6d493c','#c49982','#577392','#576d38','#847fa6','#64bdaa','#df7a2b','#4355a2','#ba4a5a','#593661','#9bbc40','#e0a22b','#303c91','#4a8b47','#ae333a','#e7c731','#b04c92','#2485a4'];
 colors.forEach((color,i)=>{g.fillStyle=color;g.fillRect(65+(i%6)*220,120+Math.floor(i/6)*156,210,146)});
 for(let j=0;j<12;j++){
    let v=Math.round(enc(.18*2**(j-9)));
    g.fillStyle='rgb('+v+','+v+','+v+')';g.fillRect(65+j*110,615,100,151);
    g.fillStyle='#ccc';g.fillText((j-9)+' EV',72+j*110,810);
 }
 return c;
}
const rawExtensions=new Set($('file').accept.split(',').filter(ext=>ext.startsWith('.')&&ext!=='.silver'));
rawExtensions.add('.x3f'); // Attempt dropped files without advertising broad X3F support.
function isRawFile(file){
 return typeof file!=='string'&&(rawExtensions.has(file.name.slice(file.name.lastIndexOf('.')).toLowerCase())||
   /^image\/(?:x-)?(?:adobe-dng|dng|(?:sony|canon|nikon|fuji|panasonic|olympus|pentax)-[a-z0-9]+|raw)$/i.test(file.type));
}
async function decode(file){
 if(file==='chart')return {bitmap:wedge(),name:'Step wedge',sample:file};
 if(typeof file==='string')return {bitmap:await createImageBitmap($(file).querySelector('img')),name:$(file).title,sample:file};
 const name=file.name.replace(/\.[^.]+$/,'')||'Photo';
 if(isRawFile(file)){
   const raw=await file.arrayBuffer(),wasm=unpack(ASSETS.raw);
   const result=await new Promise((resolve,reject)=>{
     const w=makeWorker(ASSETS.worker);
     const stop=()=>{clearTimeout(timeout);w.terminate()};
     let timeout=setTimeout(()=>{stop();reject(Error('RAW decoding timed out.'))},100000);
     w.onmessage=({data})=>{stop();data.error?reject(Error(data.error)):resolve(data)};
     w.onerror=e=>{stop();reject(Error(e.message||'Unable to read this RAW image.'))};
     const limits=touchDevice()?touchLimits:{pixels:36000000,edge:8192};
     w.postMessage({raw,wasm,limits},[raw,wasm.buffer]);
   });
   return {...result,name};
 }
 try{return {bitmap:await createImageBitmap(file),name}}
 catch{throw Error('Cannot read this file. Choose a JPEG, PNG, WebP or supported camera RAW.')}
}
function scaled(src,longSide){
 const W=src.bitmap?.width||src.w,H=src.bitmap?.height||src.h;
 // Limit the mobile scan input only. Site geometry, saved flags and
 // development fields use the same addresses as the desktop implementation.
 if(touchDevice()){
   const ratio=Math.min(W,H)/Math.max(W,H);
   longSide=Math.min(longSide,touchLimits.edge,Math.floor(Math.sqrt(touchLimits.pixels/ratio)));
   if(longSide*Math.round(longSide*ratio)>touchLimits.pixels)longSide--;
 }
 const scale=Math.min(1,longSide/Math.max(W,H),Math.sqrt(36000000/(W*H)));
 return [Math.max(1,Math.floor(W*scale+.5)),Math.max(1,Math.floor(H*scale+.5))];
}
function prepare(src,longSide,original){
 const [w,h]=scaled(src,longSide);
 let lin;
 const c=original||document.createElement('canvas');
 c.width=w;c.height=h;
 const g=c.getContext('2d',{willReadFrequently:true});
 if(src.bitmap){
   lin=new Float32Array(w*h*3);
   g.fillStyle='#000';g.fillRect(0,0,w,h);
   g.imageSmoothingQuality='high';g.drawImage(src.bitmap,0,0,w,h);
   // Keep the comparison raster without another full-frame RGBA allocation.
   for(let y=0;y<h;y+=128){
     const b=g.getImageData(0,y,w,Math.min(h-y,128)).data;
     for(let i=0,j=3*y*w;i<b.length;i+=4){lin[j++]=toLin[b[i]];lin[j++]=toLin[b[i+1]];lin[j++]=toLin[b[i+2]]}
   }
 }else{
   const inv=1/(src.bits===16?65535:255);
   if(w===src.w&&h===src.h&&src.channels===3){
     lin=new Float32Array(src.pixels.length);
     for(let i=0;i<lin.length;i++)lin[i]=src.pixels[i]*inv;
   }else lin=resample(src.pixels,src.w,src.h,src.channels,inv,Math.max(w,h)).lin;
   if(src.meter==null)src.meter=meterExpo(lin);
   for(let i=0;i<lin.length;i++)lin[i]*=src.meter;
   if(g)for(let y=0;y<h;y+=128){
     const im=g.createImageData(w,Math.min(h-y,128));
     for(let i=3*y*w,j=0;j<im.data.length;){im.data[j++]=enc(lin[i++]);im.data[j++]=enc(lin[i++]);im.data[j++]=enc(lin[i++]);im.data[j++]=255}
     g.putImageData(im,0,y);
   }
 }
 return {w,h,lin,raster:g?c:null};
}
const later=()=>new Promise(r=>setTimeout(r,25));
// SILVER2 stores activation bits and the developed bath, not a recipe.
// The source preview is used only by Compare. Reopening skips the tracer.
// Use a stable name on disk so the library can be regrouped without remapping
// existing photographs. Older files only knew the four original numeric IDs.
function withProfile(s){
 if(!s||typeof s!=='object')return null;
 const idx=s.stockId===undefined?(Number.isInteger(s.stock)&&s.stock>=0&&s.stock<4?s.stock:-1):
    stockList.findIndex(x=>x.id===s.stockId);
 if(idx<0 || (s.emulsionVersion!==undefined&&s.emulsionVersion!==1))return null;
 if(s.lensVersion!==undefined&&s.lensVersion!==1)return null;
 return {physicalScan:0,age:0,storageTemp:21,humidity:45,coating:100,ei:0,developer:0,...lensDefaults,...s,stock:idx};
}
function savedSettings(){
 return {...safeSettings(settings),stockId:stockList[settings.stock].id,emulsionVersion:1,lensVersion:1};
}
function validSettings(s){
 return !!s&&[0,1].includes(s.physicalScan)&&[36,56,120].includes(s.format)&&Number.isInteger(s.stock)&&!!stockList[s.stock]&&meterIndices.includes(s.ei)&&[-1,0,1].includes(s.developer)&&
    Number.isInteger(s.lens)&&!!lensList[s.lens]&&stops.includes(s.aperture)&&
    Number.isInteger(s.seed)&&s.seed>0&&s.seed<=999999&&
    controls.every(([k,,lo,hi])=>Number.isFinite(s[k])&&s[k]>=lo&&s[k]<=hi);
}
function safeSettings(s){return Object.fromEntries(Object.keys(defaults).map(k=>[k,s[k]]))}
function frozenUI(){
 const frozen=lab.frozen;
 $('lockedNote').hidden=!frozen;
 for(const el of [$('storage'),$('stock'),$('browseStocks'),$('lens'),$('lensStop'),$('lensParams'),$('lensReset'),$('formats'),$('exposure'),$('chemistry'),$('shuffle'),$('restore')]){
   el.inert=frozen;el.classList.toggle('dim',frozen);
 }
 $('reset').title=frozen?'Reset print controls':'Reset all controls';
}
function checksum(a){
 let b=new Uint8Array(a.buffer,a.byteOffset,a.byteLength),crc=0xffffffff;
 const table=Uint32Array.from({length:256},(_,c)=>{
  for(let i=0;i<8;i++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);
  return c;
 });
 for(let v of b)crc=(crc>>>8)^table[(crc^v)&255];
 return (crc^0xffffffff)>>>0;
}
function freezeNegative(){
 const {nx,ny}=lab;
 const bits=lab.flags(0,0,nx,ny);
 const bath=lab.pixels('bath',nx/2,ny/2);
 const context=reference.getContext('2d');
 const ref=context.getImageData(0,0,reference.width,reference.height).data;
 const params={version:2,nx,ny,settings:savedSettings(),w:preview.w,h:preview.h,
      width:source.bitmap?.width||source.w,height:source.bitmap?.height||source.h,name:source.name.slice(0,240)};
 const parts=[bits,bath,ref,lab.paperTable];
 const header=new TextEncoder().encode('SILVER2\n'+JSON.stringify({...params,checks:parts.map(checksum)}));
 const bytes=new Uint8Array(4096);bytes.set(header);
 return new Blob([bytes,...parts],{type:'application/octet-stream'});
}
async function thaw(file){
 const invalid=()=>{throw Error('Invalid or damaged Fauxtonic Film negative.')};
 const head=new Uint8Array(await file.slice(0,4096).arrayBuffer());
 if(head.length!==4096||head.indexOf(0)<0)invalid();
 const txt=new TextDecoder().decode(head.subarray(0,head.indexOf(0)));
 if(!txt.startsWith('SILVER2\n'))invalid();
 let m;try{m=JSON.parse(txt.slice(8))}catch{invalid()}
 if(m?.version!==2)invalid();
 m.settings=withProfile(m.settings);
 if(!validSettings(m.settings)||typeof m.name!=='string'||m.name.length>240||
   ![m.nx,m.ny].every(n=>Number.isInteger(n)&&n>=2&&n<=5120&&n%2===0)||
   ![m.w,m.h].every(n=>Number.isInteger(n)&&n>0&&n<=1600)||
   ![m.width,m.height].every(n=>Number.isInteger(n)&&n>0&&n<=1e6))invalid();
 const n=m.nx*m.ny,count=m.w*m.h;
 if(file.size!==4096+n*12+count*4+16384)invalid();
 let at=4096;
 async function part(C,size,i){
   let end=at+C.BYTES_PER_ELEMENT*size;
   const a=new C(await file.slice(at,end).arrayBuffer());at=end;
   if(checksum(a)!==m.checks?.[i])invalid();
   return a;
 }
 const bits=await part(Uint16Array,n*4,0),bath=await part(Float32Array,n,1);
 const ref=await part(Uint8ClampedArray,count*4,2),lut=await part(Float32Array,4096,3);
 lab.restore(m,bits,bath);
 lab.paperTable=lut;lab.alloc('cal',1024,1,lut);lab.key=null;
 reference.width=m.w;reference.height=m.h;
 reference.getContext('2d').putImageData(new ImageData(ref,m.w,m.h),0,0);
 settings=safeSettings(m.settings);
 return {name:m.name,w:m.width,h:m.height,frozen:true,preview:{w:m.w,h:m.h}};
}
$('archive').onclick=async()=>{
 if(busy||!source)return;
 lock(true);message('Saving developed grains…');token++;
 try{
   await later();await finishScan();await ensureNegative();
   const file=freezeNegative();
   download(file,source.name+' - '+stockList[settings.stock].name+'.silver');
   message('Saved negative · '+Math.ceil(file.size/1e6)+' MB',2700);
 }catch(e){fail(e)}finally{lock(false)}
};
async function ensureNegative(){
 if(lab.frozen)return;
 const s={...settings};stats=await calibration(stockList[s.stock]);
 lab.setup(s,stats);
}


async function load(file){
 if(busy||!lab)return;
 const reading=isRawFile(file)?'Developing RAW on this device…':'Opening on this device…';
 films.pending(reading);lock(true);selectPoint(false);token++;message('');
 const job=scanProgress.start('Import',true);
 job.step(reading,'Local file · No upload');
 let next;
 try{
   await later();await finishScan();
   if(typeof file!=='string'&&/\.silver$/i.test(file.name)){
      next=await thaw(file);preview=next.preview;view=0;rememberOriginal(null);
   }else{
      next=await decode(file);
      job.step('Preparing linear light','Resampling the image and the halo field');
      await later();
      const img=prepare(next,1600,reference);
      const halo=resample(img.lin,img.w,img.h,3,1,720);
      const full=Math.max(next.bitmap?.width||next.w,next.bitmap?.height||next.h);
      const input=full>1600?prepare(next,Math.min(8192,lab.g.getParameter(lab.g.MAX_TEXTURE_SIZE))):img;
      lab.setSource(input,halo);preview={w:img.w,h:img.h};rememberOriginal(input,next);
   }
   source?.bitmap?.close?.();source=next;
   if(source.pixels){source.raw=true;delete source.pixels}
   source.w=source.bitmap?.width||source.w;source.h=source.bitmap?.height||source.h;
   source.bitmap?.close?.();delete source.bitmap;
   const label=source.raw?(source.reduced?'RAW · reduced · ':'RAW · '):'';
   $('fileName').textContent=label+source.name+(lab.frozen?' · saved':'');$('fileName').title=label+source.name;
   $('size').textContent=source.w+' × '+source.h;
   all('.thumb').forEach(b=>b.classList.toggle('on',b.id===source.sample));
   if(stage.classList.contains('compare'))compare();
   lab.layer=-1;$('silverLayer').value=-1;
   films.accept();frozenUI();refresh();fit();await render(job);films.ready();
 }catch(e){films.failed(e);fail(e)}finally{$('filmGate').inert=false;lock(false)}
}


$('open').onclick=()=>$('file').click();
$('file').onchange=e=>{let f=e.target.files[0];if(f)load(f);e.target.value=''};
for(let id of ['rocket','astronaut']){
 let img=new Image();img.src='data:image/'+(id==='rocket'?'jpeg':'png')+';base64,'+ASSETS[id];img.alt='';$(id).prepend(img);
}
$('chart').prepend(document.createElement('i'));
all('.thumb').forEach(b=>b.onclick=()=>load(b.id));
window.ondragover=e=>{e.preventDefault();if(lab&&!document.querySelector("dialog[open]"))document.body.classList.add('drag')};
window.ondragleave=e=>{if(!e.relatedTarget)document.body.classList.remove('drag')};
window.ondrop=e=>{e.preventDefault();document.body.classList.remove('drag');if(lab&&!document.querySelector("dialog[open]")&&e.dataTransfer.files[0])load(e.dataTransfer.files[0])};
function download(blob,name){
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
$('recipe').onclick=()=>download(new Blob([JSON.stringify({silverroom:1,...savedSettings()},null,2)],{type:'application/json'}),'Fauxtonic-Film-recipe.json');
$('restore').onclick=()=>$('recipefile').click();
$('recipefile').onchange=async e=>{
 const f=e.target.files[0];if(!f||lab.frozen)return;e.target.value='';
 try{
   const r=withProfile(JSON.parse(await f.text()));
   if(!validSettings(r)||r.silverroom!==1)throw Error();
   for(const k of Object.keys(defaults))settings[k]=r[k];
   if(!films.studio)Object.assign(settings,lensDefaults);
   refresh();queue();
 }catch{message('Choose a valid Fauxtonic Film recipe.',4000)}
};
function sizes(){
 const q=$('quality');q.replaceChildren();
 const area=$('area').value==='crop'?viewport:[0,0,1,1];
 const ratio=source.w*area[2]/(source.h*area[3]);
 const max=Math.min(8192,lab.g.getParameter(lab.g.MAX_TEXTURE_SIZE),Math.floor(Math.sqrt(36000000*Math.max(ratio,1/ratio))));
 const native=Math.max(source.w,source.h);
 const opt=new Map();
 function item(w,h,label){opt.set(w+'x'+h,w+' × '+h+(label?' · '+label:''))}
 if($('area').value==='crop')item(screenW,screenH,'as displayed');
 else item(preview.w,preview.h,'preview');
 for(let l of [1600,2560,4096,max]){
   const n=Math.min(l,max);
   item(Math.max(1,Math.round(n*Math.min(1,ratio))),Math.max(1,Math.round(n*Math.min(1,1/ratio))),'');
 }
 if(native<=max&&$('area').value==='full')item(source.w,source.h,'source size');
 for(let [value,label] of [...opt.entries()].sort((a,b)=>parseInt(a[0])-parseInt(b[0])))
   q.add(new Option(label,value));
 q.value=$('area').value==='crop'?screenW+'x'+screenH:native<=max?source.w+'x'+source.h:q.lastChild.value;
 if(touchDevice()&&native>2560&&$('area').value==='full'&&max>=2560){
   q.value=Math.max(1,Math.round(2560*Math.min(1,ratio)))+'x'+Math.max(1,Math.round(2560*Math.min(1,1/ratio)));
 }
}
const exportDialog=$('exportDialog'),shareButton=$('sharePhoto');
let shareFile=null,shareRequest=0;
function canShareScan(file){
 if(!touchDevice()||!window.isSecureContext||!navigator.share||!navigator.canShare)return false;
 try{return navigator.canShare({files:[file]})}catch{return false}
}
function shareUI(visible,note=''){
 shareButton.hidden=!visible;
 $('download').classList.toggle('accent',!visible);
 $('download').classList.toggle('outline',visible);
 $('shareNote').textContent=note;
}
async function encodeScan(){
 const fmt=$('encoding').value,[w,h]=$('quality').value.split('x').map(Number),v=+$('outputType').value;
 const crop=$('area').value==='crop',rect=crop?viewport.slice():[0,0,1,1];
 const fresh=displayToken===token&&lab.w===screenW&&lab.h===screenH;
 lock(true);
 const request=++token;
 let restoreView;
 const task=scanProgress.start('Export',true);
 task.step('Preparing the negative',w+' × '+h+' px');
 for(const item of exportDialog.querySelectorAll('select'))item.disabled=true;
 try{
   await later();await finishScan();await ensureNegative();
   if(fresh&&request===token&&w*h<20e6)restoreView=lab.holdPreview();
   task.step('Reading the negative',w+' × '+h+' px');
   await lab.scan(settings,v,rect,w,h,task.scan);
   task.step('Encoding '+fmt.toUpperCase(),w+' × '+h+' px · On this device');
   await later();
   const blob=fmt==='png'?await new Promise(r=>canvas.toBlob(r,'image/png')):
     tiff32(lab.pixels(lab.output,lab.w,lab.h),lab.w,lab.h);
   if(!blob)throw Error('Could not encode scan. Try a smaller resolution.');
   const name=source.name+' - '+stockList[settings.stock].name+' - '+
     ['print',stockList[settings.stock].reversal?'slide':'negative','developer','silver'][v]+(crop?' crop':'')+'.'+fmt;
   return new File([blob],name,{type:blob.type});
 }finally{
   task.end();
   try{
     restoreView?.();
     if(restoreView&&request===token)displayToken=request;
     else await render();
   }finally{
     for(const item of exportDialog.querySelectorAll('select'))item.disabled=false;
     lock(false);
   }
 }
}
async function prepareShare(){
 // The native picker requires a live user gesture. Prepare before the tap
 // so even a long GPU scan or PNG encode cannot consume the activation.
 const id=++shareRequest;shareFile=null;
 if($('encoding').value!=='png'||!canShareScan(new File([''],'scan.png',{type:'image/png'}))){
   shareUI(false);return;
 }
 const [w,h]=$('quality').value.split('x').map(Number);
 if(w*h>touchLimits.pixels||Math.max(w,h)>touchLimits.edge){
   shareUI(false,'Large scans use more memory. Download this size or choose a smaller one to share.');return;
 }
 shareUI(true,'Preparing your image…');shareButton.disabled=true;
 try{
   const file=await encodeScan();
   if(id!==shareRequest)return;
   if(!canShareScan(file)){shareUI(false,'This image can be saved as a download.');return}
   shareFile=file;shareButton.disabled=false;
   $('shareNote').textContent='Choose Save Image or a photos app in the share menu, or download a copy.';
 }catch(e){
   if(id===shareRequest)shareUI(false,e.message||'Try a smaller resolution or download a copy.');
 }
}
$('area').onchange=()=>{sizes();prepareShare()};
for(const key of ['encoding','quality','outputType'])$(key).onchange=prepareShare;
$('save').onclick=()=>{
 if(!source||busy)return;
 $('outputType').value=view;
 $('area').value=!films.active&&zoom>1.2?'crop':'full';sizes();
 exportDialog.showModal();prepareShare();
};
exportDialog.addEventListener('close',()=>{shareRequest++;shareFile=null});
shareButton.onclick=async()=>{
 if(!shareFile||busy)return;
 const id=shareRequest;
 shareButton.disabled=true;
 try{
   await navigator.share({files:[shareFile]});
   if(id===shareRequest)exportDialog.close();
 }catch(e){
   if(id===shareRequest&&e.name!=='AbortError')shareUI(false,'Sharing is unavailable. Download the image instead.');
 }finally{if(id===shareRequest)shareButton.disabled=false}
};
$('download').onclick=async()=>{
 if(busy||!source)return;
 const cached=shareFile;
 exportDialog.close();
 try{
   if(!cached)message('Scanning developed grains…');
   const file=cached||await encodeScan();
   download(file,file.name);message('Scan exported',2000);
 }catch(e){fail(e)}
};
let sampleRun=0;
async function inspectArea(){
 const seq=++sampleRun;
 if(!source)return;
 if(!$('micro').open)$('micro').showModal();
 const st=stockList[settings.stock];
 $('layer').disabled=!!st.mono;
 if(st.mono)$('layer').value=1;
 $('microStats').textContent='Reading stored crystals…';
 try{
  await render();
  if(seq!==sampleRun)return;
  patch=lab.inspect(...microPoint,+$('layer').value,settings,lab.pitch*6);
  patch.grains.sort((a,b)=>b.z-a.z);
  const distribution=$('grainClasses');
  distribution.hidden=!st.model;
  distribution.replaceChildren();
  if(st.model){
    ['Coarse','Medium','Fine'].forEach((name,i)=>{
      const sites=patch.grains.filter(c=>c.population===i);
      const active=sites.reduce((n,c)=>n+c.on,0);
      const box=document.createElement('div'),count=document.createElement('b'),bar=document.createElement('i');
      count.textContent=active+' / '+sites.length;
      bar.style.setProperty('--fraction',100*active/Math.max(1,sites.length)+'%');
      box.title=name+' sites exposed at all depths, nominal diameter '+(st.model.diameters[i]*(.45+.55*settings.grain/100)).toFixed(2)+' µm';
      box.append(name,count,bar);distribution.append(box);
    });
  }
  drawPatch();
 }catch(e){$('microStats').textContent=e.message}
}
function drawPatch(){
 if(!patch)return;
 $('siteRing').hidden=true;
 const p=patch,phase=+$('phase').value,st=stockList[settings.stock];
 const g=$('patch').getContext('2d'),allDepth=$('focus').value==='101';
 const focus=1+(p.depth-2)*$('focus').value/100;
 $('depthValue').value=allDepth?'All depths':focus.toFixed(1)+' µm';
 g.fillStyle=phase===2?'#eee6d5':'#101318';g.fillRect(0,0,720,720);
 for(let c of p.grains){
   c.visible=!((phase===2&&!c.on)||(!allDepth&&Math.abs(c.z-focus)>1));
   if(!c.visible)continue;
   g.save();g.translate(720*c.x,720*c.y);g.rotate(2*Math.PI*c.z/p.depth);
   g.globalAlpha=allDepth?.83:.93-.42*Math.abs(c.z-focus);
   const r=c.core??(.102+.069*(hash(c.id^0x28eb730a)>>>8)/16777216);
   const v=120*r*(phase===2?.67+.33*c.growth:1);
   g.fillStyle=phase===0?(c.impurity>.35?'#f3c16e':(['#a3dcfa','#a3baca','#e1e7e9'][c.population]||'#a7c6d8')):phase===2?'#211915':c.on?'#ffaf50':'#39444e';
   const facets=hash(c.id^0x86f00231),stretch=.72+.56*(facets&65535)/65536;
   const cut=[.82,.60,.08][st.habit]+.52*(facets>>>16)/65536,t=1-cut;
   g.scale(stretch,1/stretch);
   g.beginPath();g.moveTo(-v,-t*v);g.lineTo(-t*v,-v);g.lineTo(v,-v);
   g.lineTo(v,t*v);g.lineTo(t*v,v);g.lineTo(-v,v);g.closePath();
   g.fill();g.restore();
 }
 g.fillStyle='#161617dd';g.fillRect(18,650,245,50);g.fillStyle='#fff';g.fillRect(31,672,120,4);g.font='20px monospace';g.fillText((p.side/6).toFixed(1)+' µm',162,681);
 $('microStats').textContent=p.active+' / '+p.grains.length.toLocaleString()+' active · '+p.side.toFixed(1)+' µm';
 $('microDesc').textContent=(st.model?'Point to a site for size and depth. ':'Move over a crystal to see its ID and depth. ')+[st.model?'Gold marks scattering inclusions.':'All sites in the emulsion.','Orange marks exposed crystals.','Silver deposits in the selected layer.'][phase];
}
$('patch').onpointerdown=$('patch').onpointermove=e=>{
 if(!patch)return;
 const r=$('patch').getBoundingClientRect(),l=Math.min(r.width,r.height);
 const x=(e.clientX-r.left-(r.width-l)/2)/l,y=(e.clientY-r.top-(r.height-l)/2)/l;
 let best=.04**2,site;
 for(let c of patch.grains){
   const d=(x-c.x)**2+(y-c.y)**2;
   if(c.visible&&d<best){best=d;site=c}
 }
 if(!site)return;
 const ring=$('siteRing');
 ring.hidden=false;ring.style.left=((r.width-l)*.5+site.x*l)+'px';ring.style.top=((r.height-l)*.5+site.y*l)+'px';
 $('microDesc').textContent='ID '+site.id.toString(16).padStart(8,'0').toUpperCase()+' · depth '+site.z.toFixed(2)+' µm · '+(site.on?'exposed':'clear')+(site.diameter?
  ' · '+['coarse','medium','fine'][site.population]+' · Ø '+site.diameter.toFixed(2)+' µm · scatter '+site.deflection.toFixed(2)+' µm'+
  (site.impurity>.35?' · scattering inclusion':''):' · cell '+site.cell.join(' / '));
};
$('here').onclick=()=>{
 if(!patch)return;
 const [x,y,w,h]=patch.rect;
 lab.layer=patch.channel;$('silverLayer').value=lab.layer;
 $('micro').close();setView(3);jump(x+w*.5,y+h*.5,patch.side);
};
$('focus').oninput=drawPatch;
$('layer').onchange=inspectArea;$('phase').onchange=drawPatch;


async function start(){
 stockPicker.init();
 const picking=films.init();
 refresh();
 try{
   lab=new Lab(canvas);
   canvas.addEventListener('webglcontextlost',()=>message('GPU context lost. Reload to restart.'));
   await $('rocket').querySelector('img').decode();
   if(exampleStock&&picking){
     films.show(stockList.findIndex(st=>st.id===exampleStock));
     await load('rocket');
     if(source?.sample==='rocket'&&!$('hp5Open').hidden)openLab(ASSETS.tourPatch.center);
   }else if(!picking)await load('rocket');
 }catch(e){films.failed(e);fail(e)}
}
const exampleQuery=new URLSearchParams(location.search).get('lab');
const exampleStock=exampleQuery==='hp5'?'hp5plus':['portra','portra400'].includes(exampleQuery)?'portra400':'';
const openLab=initializeBench();
welcome(start);
