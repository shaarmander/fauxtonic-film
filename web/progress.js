// The stage bar counts finished optical tiles. Work with no observable
// denominator (such as decoding and PNG compression) stays indeterminate.
function previewProgress(){
 let current;
 const panel=$('scanProgress'),bar=$('scanBar');
 function start(kind,immediate=false,continuePreview=false){
   current?.end(false);
   const entries=[];
   const task={step,scan,end};
   current=task;
   const reveal=()=>{if(current===task)panel.hidden=false};
   const timer=setTimeout(reveal,immediate?0:180);
   function step(label,note='',fraction){
     if(current!==task)return;
     const host=$('exportDialog').open?$('exportDialog'):!$('filmGate').hidden?$('filmGate'):$('stage');
     if(panel.parentNode!==host){
       if(host===$('exportDialog'))$('shareNote').after(panel);
       else host.appendChild(panel);
     }
     if(Number.isFinite(fraction))bar.value=fraction;else bar.removeAttribute('value');
     $('scanPhase').textContent=label;
     $('scanUnits').textContent=Number.isFinite(fraction)?Math.floor(100*fraction)+'%':kind;
     $('scanInfo').textContent=note;
     if(entries.at(-1)?.label===label)entries.pop();
     entries.push({label,note});
   }
   function scan(f,tile){
     const note=tile?.cached?'Reusing detector measurement':tile?.total?
       tile.done.toLocaleString()+' / '+tile.total.toLocaleString()+' tiles · Diffraction and detector area':
       tile?.note||'Preparing aperture and detector weights';
     step('Optical scan',tile?.backend?tile.backend+' · '+note:note,f);
   }
   function end(success=true){
     if(current!==task)return;
     clearTimeout(timer);panel.hidden=true;current=null;
     if(!success||kind==='Export')return;
     const list=$('scanEvents');
     if(!continuePreview)list.replaceChildren();
     for(const {label,note} of entries){
       const li=document.createElement('li');
       li.textContent=label+(note?' · '+note:'');list.append(li);
     }
     $('scanLog').hidden=false;
   }
   return task;
 }
 return {start,clear(){current?.end(false)}};
}
