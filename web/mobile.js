// Use the existing controls and listeners in both layouts.
const compactScreen=matchMedia('(max-width:735px), (max-height:520px) and (pointer:coarse)');
function initPhone(){
 const panel=$('scroll'),adjust=$('adjust');
 const groups={
   light:[$('exposure').parentElement],
   print:[$('printing').parentElement],
   develop:[$('chemistry').parentElement,$('storage')],
   scan:[$('phoneView'),$('scannerBox')],
   more:[$('phoneFiles'),$('phoneInfo'),panel.querySelector('.stockbox'),$('lensPanel'),$('seedline').parentElement]
 };
 const restore=[];
 for(const el of [document.querySelector('main .under'),document.querySelector('main footer')]){
   const slot=document.createComment('photo tools');el.before(slot);
   restore.push([el,slot,$('phoneInfo')]);
 }
 for(const [id,target] of [['views','phoneView'],['archive','phoneFiles'],['reset','phoneFiles']]){
   const el=$(id),slot=document.createComment(id);
   el.before(slot);restore.push([el,slot,$(target)]);
 }
 let pane='light';
 function select(name){
   pane=name;
   for(const b of $('phoneTabs').children)b.setAttribute('aria-pressed',String(name===b.dataset.pane));
   for(const [key,boxes] of Object.entries(groups))
     for(const el of boxes)el.classList.toggle('away',key!==name);
   panel.scrollTop=0;
 }
 function toggle(open){
   document.body.classList.toggle('adjusting',open);
   adjust.setAttribute('aria-expanded',String(open));
   adjust.lastChild.textContent=open?'Done':'Adjust';
   if(open)select(lab?.frozen&&['light','develop'].includes(pane)?'print':pane);
 }
 function adapt(){
   document.body.classList.toggle('pocket',compactScreen.matches);
   for(const [el,slot,host] of restore)compactScreen.matches?host.append(el):slot.after(el);
   toggle(false);
   if(compactScreen.matches)window.scrollTo(0,0);
 }
 compactScreen.addEventListener('change',adapt);adapt();
 for(const b of $('phoneTabs').children)b.onclick=()=>select(b.dataset.pane);
 adjust.onclick=()=>toggle(!document.body.classList.contains('adjusting'));
 $('phoneFilm').onclick=()=>{if(!busy){toggle(false);$('chooseFilm').click()}};
 $('phoneCompare').onclick=()=>{if(!busy)compare()};
 $('fillFrame').onclick=()=>{
   if(!preview||busy)return;
   if(zoom!==1||coverFrame){fit();return}
   fit(true);
 };
 window.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&compactScreen.matches&&!document.querySelector('dialog[open]')&&$('filmGate').hidden)toggle(false);
 });
 let y;
 $('phoneTabs').addEventListener('touchstart',e=>{y=e.touches[0].clientY},{passive:true});
 $('phoneTabs').addEventListener('touchend',e=>{if(e.changedTouches[0].clientY-y>36)toggle(false)},{passive:true});
}
function phoneStock(st){
 $('roll').style.setProperty('--stock',st.hue);
 $('rollName').textContent=st.name;
 $('phoneFilm').setAttribute('aria-label','Change film, '+st.brand+' '+st.name);
}
function phoneFrame(){
 $('fillFrame').lastChild.textContent=zoom===1&&!coverFrame?'Fill':'Fit';
 $('phoneCompare').setAttribute('aria-pressed',String(stage.classList.contains('compare')));
}
