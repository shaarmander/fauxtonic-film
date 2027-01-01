// Exposure controls referenced to the supplied image at ISO 400, f/5.6, 1/125 s.
// Each mode uses the existing scanner, recipe and sphere-traced lens engines.
function initCameras(){
 const profiles=[
  {name:'Pentax K1000',type:'Manual',lens:1,stock:'portra400',mode:'M'},
  {name:'Olympus XA',type:'Aperture priority',lens:3,stock:'gold200',mode:'A'},
  {name:'Canon AE-1',type:'Shutter priority',lens:1,stock:'hp5plus',mode:'S'}
 ];
 const gate=$('cameraGate'),a=$('camAperture'),s=$('camShutter'),plus=$('camBacklight');
 let index=0,active=null,model,fromPicker=false;
 function note(text=''){
   $('gateStatus').hidden=!text;$('gateStatus').textContent=text;
 }
 function spec(c){return c.type+'  ·  '+lensList[c.lens].focal+' mm lens  ·  35 mm film'}
 function show(i){
   index=(i+profiles.length)%profiles.length;
   const c=profiles[index];
   $('gateName').textContent=c.name;$('gateSpec').textContent=spec(c);
   Array.from($('cameraDots').children).forEach((el,j)=>el.setAttribute('aria-pressed',j===index));
   try{
    model??=makeCameraModel($('cameraModel'));
    model.show(index);
   }catch(e){$('turnHint').textContent='3D preview unavailable';console.warn(e)}
 }
 function open(){
   if(busy)return;
   if(source)selectPoint(false);
   document.body.classList.add('inPicker');
   for(const el of all('body > header,body > main'))el.inert=true;
   gate.hidden=false;note();gate.scrollTop=0;
   $('fileSupport').hidden=!!source&&!lab?.frozen;
   $('gateEscape').firstChild.textContent=source?'Back to photo ':'Full darkroom ';
   $('cameraFile').querySelector('span').textContent=source&&!lab?.frozen?'Use this camera':'Choose photo';
   $('cameraSample').textContent=source&&!lab?.frozen?'Choose a new photo':'Try a sample';
   show(index);
   gate.focus({preventScroll:true});
 }
 function close(){
   model?.dispose();model=null;gate.inert=false;gate.hidden=true;document.body.classList.remove('inPicker');
   for(const el of all('body > header,body > main'))el.inert=false;
   window.scrollTo(0,0);$('scroll').scrollTop=0;
 }
 function mode(c){
   active=c;
   $('roomTitle').textContent=c?c.name:'Darkroom';
   $('cameraControls').hidden=$('manualRoom').hidden=!c;
   document.body.classList.toggle('cameraMode',!!c);
 }
 function setup(){
   const c=profiles[index];
   mode(c);
   settings={...defaults,stock:stockList.findIndex(st=>st.id===c.stock),lens:c.lens};
   a.replaceChildren();s.replaceChildren();plus.checked=false;
   a.disabled=c.mode==='S';s.disabled=c.mode==='A';$('xaSwitch').hidden=!s.disabled;
   for(const n of stops)if(n<=16||s.disabled)a.add(new Option('f/'+n,n));
   for(const n of [1000,500,250,125,60,30,15,8,4,2,1,.5]){
    if(n<1&&c.mode!=='S')continue;
    s.add(new Option(n>1?'1/'+n+' s':1/n+' s',n));
   }
   s.value=125;a.value=5.6;
   $('camSummary').textContent=spec(c);
   view=0;
 }
 function update(){
   if(!active)return;
   const iso=stockList[settings.stock].iso;
   const metered=clamp(iso,active.mode==='M'?20:25,active.mode==='A'?800:3200);
   let aperture=+a.value,speed=+s.value;
   const ref=125*5.6**2/400;
   if(active.mode==='S'){
    const ideal=Math.sqrt(ref*metered/speed);
    aperture=stops.filter(n=>n<=16).reduce((x,y)=>Math.abs(Math.log(ideal/y))<Math.abs(Math.log(ideal/x))?y:x);
    a.value=aperture;
   }else if(active.mode==='A'){
    speed=clamp(ref*metered/(aperture**2*(plus.checked?2**1.5:1)),.1,500);
    s.replaceChildren(new Option(speed<1?(1/speed).toFixed(1)+' s':'1/'+Math.round(speed)+' s',speed));
   }
   const raw=Math.log2(ref*iso/(speed*aperture**2));
   settings.ev=Math.round(clamp(raw,-4,4)*1000)/1000;
   settings.aperture=aperture;
   $('camEV').textContent=(settings.ev>=.05?'+':'')+(Math.abs(settings.ev)<.05?0:settings.ev).toFixed(1)+' EV';
   $('cameraControls').style.setProperty('--meter',(50+settings.ev*12.5)+'%');
   $('meterNote').textContent='ISO '+iso+(iso!==metered?' · Meter limited to '+metered:'')+
    (Math.abs(raw)>4?' · At simulation limit':a.disabled?' · Automatic aperture':s.disabled?' · Automatic shutter':' · Adjust both dials to change the light');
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
   profiles.forEach((c,i)=>{
    const dot=document.createElement('button');dot.ariaLabel=c.name;
    dot.onclick=()=>show(i);$('cameraDots').append(dot);
   });
   $('previousCamera').onclick=()=>show(index-1);$('nextCamera').onclick=()=>show(index+1);
   $('turnHint').onclick=()=>model?.rotate();
   $('chooseCamera').onclick=open;
   $('gateEscape').onclick=()=>{if(busy)return;close();if(!source)load('rocket');else $('chooseCamera').focus({preventScroll:true})};
   $('cameraFile').onclick=()=>{
    if(!source||lab.frozen){$('file').click();return}
    if(active!==profiles[index])setup();
    close();view=0;refresh();layout();cameraCompare();queue();
   };
   $('cameraSample').onclick=()=>{if(source&&!lab.frozen)$('file').click();else load('rocket')};
   $('manualRoom').onclick=()=>{mode(null);refresh();layout();queue()};
   for(const el of [a,s,plus])el.onchange=()=>{refresh();queue()};
   gate.onkeydown=e=>{
    if(busy)return;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();show(index+(e.key==='ArrowLeft'?-1:1))}
    if(e.key==='Escape'&&source)$('gateEscape').click();
   };
   if(new URLSearchParams(location.search).get('studio')==='1'){close();return false}
   open();
   if(location.hash==='#guide')$('openGuide').click();
   return true;
 }
 function pending(status){
   fromPicker=!gate.hidden;
   if(fromPicker){note(status);gate.inert=true}
 }
 function accept(){
   if(lab.frozen)mode(null);
   else if(fromPicker)setup();
   else if(active)view=0;
   if(fromPicker)close();
 }
 function ready(){if(active&&!lab.frozen)cameraCompare()}
 function failed(e){gate.inert=false;if(!gate.hidden)note(e.message||String(e))}
 return {init,update,pending,accept,ready,failed,setup,get active(){return active}};
}
