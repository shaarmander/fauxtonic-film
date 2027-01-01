// Film picker. Only commit a selection on import or explicit application.
function initFilms(){
 const gate=$('filmGate'),studio=new URLSearchParams(location.search).get('studio')==='1';
 const first=stockList.findIndex(st=>st.id==='portra400');
 let index=first,active=false,model,fromPicker=false;
 function note(text=''){
   $('gateStatus').hidden=!text;$('gateStatus').textContent=text;
 }
 function show(i){
   const n=stockList.length;
   index=(i+n)%n;
   const st=stockList[index];
   $('gateName').textContent=st.brand+' '+st.name;
   $('toneBadge').hidden=!st.tone;
   // Unpack the baked response for the selected film while choosing a file.
   clearTimeout(gate.warmup);
   gate.warmup=setTimeout(()=>{if(!gate.hidden)calibration(st).catch(()=>{})},140);
   $('gateSpec').textContent=[st.speedLabel||'ISO '+st.iso,st.type,st.process].filter(x=>!['Color','B&W','Silver'].includes(x)).join('  ·  ');
   $('filmIndex').textContent=String((index-first+n)%n+1).padStart(2,'0')+' / '+n;
   $('filmModel').ariaLabel=st.brand+' '+st.name+' film cartridge. Drag to rotate.';
   try{
    model??=makeFilmModel($('filmModel'));
    model.show(index);
   }catch(e){$('turnHint').textContent='3D preview unavailable';console.warn(e)}
 }
 function open(){
   if(busy)return;
   clips.stop();
   document.body.classList.add('inPicker');
   for(const el of all('body > header,body > main'))el.inert=true;
   gate.hidden=false;note();gate.scrollTop=0;
   $('fileSupport').hidden=!!source&&!lab?.frozen;
   $('gateEscape').firstChild.textContent=source?.clip?'Back to video ':source?'Back to photo ':'Full darkroom ';
   $('filmFile').querySelector('span').textContent=source&&!lab?.frozen?'Use this film':'Choose photo or video';
   $('filmSample').textContent=source&&!lab?.frozen?'Choose another file':'Try a sample';
   show(source?settings.stock:first);
   gate.focus({preventScroll:true});
 }
 function close(){
   model?.dispose();model=null;gate.inert=false;gate.hidden=true;document.body.classList.remove('inPicker');
   for(const el of all('body > header,body > main'))el.inert=false;
   window.scrollTo(0,0);$('scroll').scrollTop=0;
 }
 function mode(on){
   active=on;document.body.classList.toggle('filmMode',on);
 }
 function setup(stock=index){
   mode(true);
   settings={...defaults,stock};
   view=0;
 }
 // Self-contained direct sponsorship. No ad SDK, pixels or user identifiers.
 const partner=/*SPONSOR*/null;
 function sponsorship(){
   const today=new Date().toISOString().slice(0,10);
   const live=partner&&location.origin===partner.site&&today>=partner.start&&today<partner.end;
   for(const el of all('.sponsorLine')){
     el.hidden=!live;
     if(!live){el.replaceChildren();continue}
     const a=document.createElement('a');
     a.href=partner.url;a.target='_blank';a.rel='sponsored noopener noreferrer';a.referrerPolicy='no-referrer';
     a.textContent=partner.name+' ↗';
     el.replaceChildren('Sponsored by ',a);
   }
 }
 function init(){
   $('openGuide').onclick=()=>{$('fieldGuide').showModal();$('fieldGuide').scrollTop=0};
   if(partner){
     sponsorship();
     document.addEventListener('visibilitychange',sponsorship);
     setInterval(sponsorship,60000);
   }
   $('toneBadge').onclick=()=>showTone(stockList[index]);
   $('toneDetail').querySelector('.close').onclick=()=>$('toneDetail').close();
   $('filmBrowse').onclick=stockPicker.open;
   $('filmBrowse').append(' · '+stockList.length);
   $('previousFilm').onclick=()=>show(index-1);$('nextFilm').onclick=()=>show(index+1);
   $('turnHint').onclick=()=>model?.rotate();
   $('chooseFilm').onclick=open;
   $('gateEscape').onclick=()=>{if(busy)return;close();if(!source)load('rocket');else $('chooseFilm').focus({preventScroll:true})};
   $('filmFile').onclick=()=>{
    if(!source||lab.frozen){$('file').click();return}
    mode(true);Object.assign(settings,lensDefaults,{stock:index,emulsionVersion:defaults.emulsionVersion,toneVersion:defaults.toneVersion});
    close();view=0;refresh();layout();filmCompare();queue();
   };
   $('filmSample').onclick=()=>{if(source&&!lab.frozen)$('file').click();else load('rocket')};
   gate.onkeydown=e=>{
    if(busy)return;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();show(index+(e.key==='ArrowLeft'?-1:1))}
    if(e.key==='Escape'&&source)$('gateEscape').click();
   };
   if(studio){close();return false}
   open();
   if(location.hash==='#guide')$('openGuide').click();
   return true;
 }
 function pending(status){
   fromPicker=!gate.hidden;
   if(fromPicker){note(status);gate.inert=true}
 }
 function accept(){
   if(lab.frozen)mode(false);
   else if(fromPicker)setup();
   else if(active)view=0;
   if(!lab.frozen&&!studio)Object.assign(settings,lensDefaults);
   if(fromPicker)close();
 }
 function ready(){if(active&&!lab.frozen)filmCompare()}
 function failed(e){gate.inert=false;if(!gate.hidden)note(e.message||String(e))}
 return {init,show,studio,get index(){return index},pending,accept,ready,failed,setup,get active(){return active}};
}

// Only profiles with approved measurements enter the bundle with a tone record.
function showTone(st){
 const t=st.tone,portra=st.id==='portra400';
 if(!t)return;
 const title=st.brand+' '+st.name;
 $('toneHeading').textContent=title;
 $('toneReference').textContent=portra
    ?'We matched the shape of Kodak’s daylight curve by adjusting how the virtual negative responds to neutral light. Color accuracy is unverified.'
    :'We matched the shape of Ilford’s exposure curve for ILFOTEC HC 1+31 at 20 °C for 6½ minutes. The app uses a simplified developer.';
 $('toneChecks').textContent='We held back '+t.count+' exposure levels for testing and checked each with '+t.runs+' grain patterns. The average error (RMS) was '+t.rms.toFixed(3)+' on a scale where middle gray is 1.';
 const svg=$('toneCurve'),n=t.reference.length;
 svg.replaceChildren();
 function add(tag,attrs,txt){
   const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
   for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
   if(txt)el.textContent=txt;
   svg.append(el);
 }
 const x=i=>30+i*296/(n-1),y=v=>131-v*65;
 for(const d of [0,1,1.8]){
   add('line',{x1:30,x2:326,y1:y(d),y2:y(d),stroke:'#46404c'});
   add('text',{x:24,y:y(d)+4,'text-anchor':'end'},String(d));
 }
 add('polyline',{points:t.reference.map((d,i)=>x(i)+','+y(d)).join(' '),fill:'none',stroke:'#d9b7f0','stroke-width':2.5});
 t.observed.forEach((d,i)=>add('circle',{cx:x(i*2+1),cy:y(d),r:4.4,fill:'#92e6b7',stroke:'#19161d','stroke-width':1.5}));
 for(const [i,label,anchor] of [[0,'Less exposure','start'],[n-1,'More exposure','end']]){
    add('text',{x:x(i),y:152,'text-anchor':anchor},label);
 }
 $('allResults').href='#calibration/'+st.id;
 $('toneSource').href=t.source;
 $('toneSource').textContent=portra?'Kodak E-4050 · page 4 ↗':'Ilford HP5 Plus · page 5 ↗';
 $('toneDetail').showModal();
 $('toneDetail').scrollTop=0;
}
