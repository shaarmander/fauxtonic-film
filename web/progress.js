

// The stage bar counts finished optical tiles. Work with no observable
// denominator (such as decoding and PNG compression) stays indeterminate.
function previewProgress(){
 let current;
 const panel=$('scanProgress'),bar=$('scanBar');
 function start(kind,immediate=false){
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
     step('Optical scan',tile?tile.done.toLocaleString()+' / '+tile.total.toLocaleString()+
       ' tiles · Diffraction and detector area':'Preparing aperture and detector weights',f);
   }
   function end(success=true){
     if(current!==task)return;
     clearTimeout(timer);panel.hidden=true;current=null;
     if(!success||kind==='Export')return;
     const list=$('scanEvents');
     list.replaceChildren();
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

// The same physical stages recur for each guarded region. Keep one bounded
// history per run, even when many thousands of tiles are being processed.
function labProgress(){
 const seen=new Map(),devices=new Set(),warnings=new Set();
 const elapsed=()=>(performance.now()-started)/1000;
 let started,timer,whole,duration;
 const explain={
   'Preparing film':'Loading the linear image and setting up the film layers.',
   'Placing crystals':'Placing silver halide grains at fixed locations in the emulsion.',
   'Packing tabular crystals':'Placing thin grains at different depths in the nine sensitive coatings.',
   'Tracing light':'Following light through the film and counting absorption in silver halide.',
   'Tracing photons':'Following reflection, scattering and absorption through the layer stack.',
   'Forming latent image':'Counting which grains received enough light to develop.',
   'Developing silver':'Diffusing developer through swollen gelatin and growing metallic silver.',
   'Developing dyes':'Tracking developer oxidation, local inhibition and dye formation.',
   'Bleaching silver':'Oxidizing metallic silver so the fixer can remove it.',
   'Fixing silver halide':'Binding the remaining silver halide into soluble complexes.',
   'Washing gelatin':'Diffusing residual chemicals out of the wet layers.',
   'Projecting metallic silver':'Adding optical depth along paths through developed silver.',
   'Dyes ready':'Passing the developed dye clouds to the projection step.',
   'Projecting developed dye clouds':'Reading cloud positions, sizes and dye content.',
   'Accumulating overlapping dye clouds':'Combining cyan, magenta and yellow densities where clouds overlap.',
   'Integrating RGB transmission':'Measuring how much light passes through the dye and film base.',
   'Measuring negative density':'Calculating optical density from transmitted light.',
   'Integrating aperture and detector footprints':'Computing diffraction weights and the area of each detector pixel.',
   'Integrating horizontal diffraction':'Spreading transmitted light across the detector columns.',
   'Integrating vertical diffraction':'Combining the light across detector rows.',
   'Reading optical detector':'Transferring the integrated light values from the GPU.'
 };
 const bar=$('hpProgress');
 const number=x=>x.toLocaleString(undefined,{maximumFractionDigits:1});
 const text=p=>p.stage+(p.nm?' · '+number(p.nm)+' nm':'');
 const counter=p=>[p.tile&&('Region '+p.tile+' / '+p.tiles),p.steps&&(
   number(p.substep)+' / '+number(p.steps)+(p.unit==='s'?' simulated s':' '+(p.unit||'steps')))].filter(Boolean).join(' · ');
 function clock(){
   const s=elapsed();
   $('hpElapsed').textContent=s<60?s.toFixed(1)+' s':Math.floor(s/60)+'m '+Math.floor(s%60)+'s';
 }
 function clear(){
   clearInterval(timer);seen.clear();devices.clear();warnings.clear();
   $('hpTrack').hidden=$('hpHistory').hidden=$('hpLive').hidden=true;
   $('hpHistory').open=false;
   for(const id of ['hpHistoryList','hpWorkers','hpStepList'])$(id).replaceChildren();
   bar.value=0;
 }
 function meter(f,final=false){
   bar.value=final?1:Math.min(.99999,Math.max(bar.value,f));
   $('hpPercent').textContent=final?'100% complete':(bar.value<.01&&bar.value>0?'<1':Math.floor(100*bar.value))+'% of work · est.';
 }
 function start(frame){
   whole=frame;started=performance.now();
   $('hpTrack').hidden=$('hpHistory').hidden=false;
   $('hpPlaceholder').hidden=true;$('hpLive').hidden=whole;
   $('hpDevices').textContent='Steps repeat for each film region. The bar estimates work completed. The clock shows elapsed time.';
   clock();timer=setInterval(clock,200);meter(0);
 }
 function record({phase,backend,reason}){
   if(backend)devices.add(phase+' · '+backend);
   if(reason)warnings.add(String(reason));
 }
 function visit(p){
   record(p);
   if(p.stage==='Complete')return;
   const key=text(p)+' · '+p.backend;
   if(!seen.has(key)){
     const li=document.createElement('li');li.textContent=key;
     $('hpHistoryList').append(li);seen.set(key,li);
   }
 }
 function detail(p){
   meter(p.fraction);
   visit(p);
   if(p.stage==='Complete')return;
   const label=text(p);
   $('hpWorkers').textContent=p.phase+' · '+p.backend;
   $('hpStatus').textContent=counter(p)||p.phase;
   $('hpNow').textContent=label;
   $('hpDetailInfo').textContent=[explain[p.stage],p.packets&&p.packets.toLocaleString()+' packets traced',p.reason].filter(Boolean).join(' ');
   const list=$('hpStepList');
   if(list.lastElementChild?.textContent===label)return;
   list.lastElementChild?.classList.remove('current');
   const el=document.createElement('div');el.textContent=label;el.className='current';
   list.append(el);if(list.children.length>5)list.firstElementChild.remove();
 }
 function frame({done,total,restored,seconds,workers,checking}){
   const partial=workers.reduce((v,p)=>v+p.fraction,0);
   meter((done+partial)/total);
   const rows=[];
   for(const p of workers.sort((a,b)=>a.worker-b.worker)){
     visit(p);
     const div=document.createElement('div'),note=document.createElement('span');
     div.textContent='Worker '+p.worker+' · Tile '+number(p.index+1)+' · '+p.backend;
     note.textContent=[text(p),counter(p)].filter(Boolean).join(' · ');
     div.append(note);rows.push(div);
   }
   $('hpWorkers').replaceChildren(...rows);
   const eta=seconds>0&&done-restored>=Math.max(2,2*workers.length)?' · ~'+(seconds<3600?Math.ceil(seconds/60)+' min':(seconds/3600).toFixed(1)+' h')+' left':'';
   $('hpStatus').textContent=(checking?'Checking storage · ':'')+number(done)+' / '+number(total)+' tiles'+(restored?' · '+number(restored)+' restored':'')+eta;
 }
 function finish(ok){
   clearInterval(timer);clock();duration=elapsed();
   if(ok)meter(1,true);
   $('hpWorkers').replaceChildren();
   $('hpLive').hidden=true;
   $('hpDevices').textContent=[...devices,...warnings].join('  /  ')||'No new processing stages recorded.';
 }
 function report(){return {elapsedSeconds:duration,stages:Array.from(seen.keys()),devices:[...devices],warnings:[...warnings]}}
 return {start,clear,detail,frame,finish,report};
}
