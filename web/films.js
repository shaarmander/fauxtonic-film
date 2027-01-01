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
   if(source)selectPoint(false);
   document.body.classList.add('inPicker');
   for(const el of all('body > header,body > main'))el.inert=true;
   gate.hidden=false;note();gate.scrollTop=0;
   $('fileSupport').hidden=!!source&&!lab?.frozen;
   $('gateEscape').firstChild.textContent=source?'Back to photo ':'Full darkroom ';
   $('filmFile').querySelector('span').textContent=source&&!lab?.frozen?'Use this film':'Choose photo';
   $('filmSample').textContent=source&&!lab?.frozen?'Choose a new photo':'Try a sample';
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
   $('filmBrowse').onclick=stockPicker.open;
   $('filmBrowse').append(' · '+stockList.length);
   $('previousFilm').onclick=()=>show(index-1);$('nextFilm').onclick=()=>show(index+1);
   $('turnHint').onclick=()=>model?.rotate();
   $('chooseFilm').onclick=open;
   $('gateEscape').onclick=()=>{if(busy)return;close();if(!source)load('rocket');else $('chooseFilm').focus({preventScroll:true})};
   $('filmFile').onclick=()=>{
    if(!source||lab.frozen){$('file').click();return}
    mode(true);Object.assign(settings,lensDefaults,{stock:index});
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
