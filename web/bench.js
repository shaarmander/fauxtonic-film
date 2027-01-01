// Separate from the stored preview roll. A lab run always starts from linear light.
function initializeBench(){
 const dialog=$('hpLab'),map=$('hpMap'),canvas=$('hpScan');
 const ctx=canvas.getContext('2d'),status=$('hpStatus'),readout=$('hpReadout');
 let args,geo,where,whole=false,controller=null,detail=null,tiles=null,mode=0;
 let confirmed=0;
 const num=n=>n.toLocaleString(),pct=x=>(100*x).toFixed(2)+'%';
 function lockInputs(running){
   for(const el of dialog.querySelectorAll('.hpOptions :is(select,input,button):not(#hpStop)'))el.disabled=running;
   map.inert=running;
   $('hpRun').hidden=running;$('hpStop').hidden=!running;
   $('hpProgress').hidden=!running;
   $('hpSave').disabled=running||!(detail||tiles?.complete);
   for(const el of $('hpViews').children)el.disabled=(!detail&&!tiles?.complete)||(whole&&+el.dataset.val===0);
 }
 function reset(){
   detail=tiles=null;mode=whole?2:0;
   active('hpViews',mode);
   canvas.hidden=true;canvas.width=canvas.height=1;
   $('hpPlaceholder').hidden=false;
   $('hpPlaceholder').innerHTML=whole?'The scan will appear tile by tile.':'Choose a spot on the photo.<br>Simulate it to inspect the grains.';
   $('hpStats').hidden=true;readout.textContent=status.textContent='';
   lockInputs(false);
 }
 function pick(point){
   if(controller||!args)return;
   reset();
   const side=+$('hpWidth').value;
   where=point.map((p,i)=>{
     const b=side/(2*(i?geo.H:geo.W));
     return b>=.5 ? .5 : clamp(p,b,1-b);
   });
   const {w,h}=args.field;
   const k=Math.min(760/w,450/h);
   map.width=Math.max(1,Math.round(w*k));map.height=Math.max(1,Math.round(h*k));
   const x=where[0]*map.width,y=where[1]*map.height,m=map.height/17;
   const g=map.getContext('2d');g.drawImage(originalRaster,0,0,map.width,map.height);
   for(const [color,line] of [['#17121a',7],['#fff5cf',3]]){
     g.beginPath();g.strokeStyle=color;g.lineWidth=line;
     g.arc(x,y,m*.6,0,Math.PI*2);g.stroke();
     for(const [a,b] of [[0,1],[1,0],[-1,0],[0,-1]]){
       g.beginPath();g.moveTo(x+m*a*.6,y+m*b*.6);g.lineTo(x+m*a,y+m*b);g.stroke();
     }
   }
   $('hpCoord').textContent='Tap to move · '+where.map((p,i)=>(p*(i?geo.H:geo.W)/1000).toFixed(3)).join(' × ')+' mm';
 }
 function area(v){
   whole=!!v;active('hpArea',v);
   $('hpDetail').hidden=whole;$('hpFrame').hidden=!whole;
   $('hpRun').textContent=whole?'Simulate whole frame':'Simulate detail';
   $('hpEstimate').textContent=geo.width+' × '+geo.height+' px · '+geo.pitch+' µm detector · '+num(geo.cols*geo.rows)+' tiles · '+geo.workers+(geo.workers===1?' worker':' workers');
   pick(where);
 }
 function open(whereOnFilm){
   if(controller||!lab?.hp5Field||busy)return;
   args={field:lab.hp5Field,settings:{...settings},stock:stockList[settings.stock]};
   geo=hpFrameJob.geometry(args);
   if(whereOnFilm)$('hpWidth').value='32';
   where=whereOnFilm||[viewport[0]+viewport[2]/2,viewport[1]+viewport[3]/2];
   area(0);dialog.showModal();dialog.scrollTop=0;
   if(whereOnFilm)status.textContent='Rocket nose · Simulate detail to inspect the grain from How it works.';
 }
 $('hp5Open').onclick=()=>open();
 for(const el of $('hpArea').children)el.onclick=()=>area(+el.dataset.val);
 map.onpointerdown=map.onpointermove=e=>{
   if(e.type==='pointermove'&&!(e.buttons&1))return;
   if(e.type==='pointerdown')map.setPointerCapture(e.pointerId);
   const r=map.getBoundingClientRect();
   pick([(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height]);
 };
 map.onkeydown=e=>{
   const step=e.shiftKey ? .05 : .004;
   const move={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[e.key];
   if(move){e.preventDefault();pick(where.map((p,i)=>p+move[i]))}
 };
 for(const id of ['hpWidth','hpSamples','hpCache'])$(id).onchange=()=>pick(where);
 $('hpClear').onclick=async()=>{
   if(Date.now()>confirmed){
     confirmed=Date.now()+5000;
     $('hpClear').textContent='Confirm delete all tiles';
     setTimeout(()=>{if(Date.now()>=confirmed)$('hpClear').textContent='Delete all saved HP5 tiles'},5050);
     return;
   }
   confirmed=0;$('hpClear').textContent='Delete all saved HP5 tiles';
   try{await hpFrameJob.clear();status.textContent='Local HP5 tiles deleted.'}catch(e){status.textContent=e.message}
 };
 function present(width,height){
   $('hpPlaceholder').hidden=true;
   canvas.width=width;canvas.height=height;canvas.hidden=false;
   if(!canvas.getContext('2d')||canvas.width!==width)throw Error('The image is too large for this device.');
 }
 const views=['silver','negative','positive'];
 function tile(i,{t,base}){
   const n=geo.side;
   const pixels=HP5.image({transmission:t,size:n,stats:{baseDensity:base}},views[mode]);
   ctx.putImageData(new ImageData(pixels,n,n),n*(i%geo.cols),n*Math.floor(i/geo.cols));
 }
 function show(){
   active('hpViews',mode);
   if(detail){
     const result=mode?detail.optical:detail.raw;
     const n=result.size;
     present(n,n);
     ctx.putImageData(new ImageData(HP5.image(result,views[mode]),n,n),0,0);
     readout.textContent=mode?'Optical readout · '+(result.sideUm/n).toFixed(2)+' µm per pixel · '+n+' × '+n+' px':
       'Unfiltered silver transmission · '+result.sideUm+' µm wide. Tap a grain for measurements.';
   }else if(tiles?.complete){
     for(const [i,value] of tiles.data)tile(i,value);
   }
 }
 for(const el of $('hpViews').children)el.onclick=()=>{mode=+el.dataset.val;show()};
 canvas.onpointerdown=e=>{
   if(!detail||mode!==0)return;
   const r=canvas.getBoundingClientRect(),{grains:g,sideUm:side}=detail.raw;
   const x=side*(e.clientX-r.left)/r.width,y=side*(e.clientY-r.top)/r.height;
   let k=-1,d=Infinity;
   for(let i=0;i<g.x.length;i++){
     const q=(g.x[i]-x)**2+(g.y[i]-y)**2;
     if(q<d){d=q;k=i}
   }
   if(k<0)return;
   readout.textContent='Nearest grain '+g.id[k].toString(16).toUpperCase()+' · Ø '+g.diameter[k].toFixed(2)+' µm · Depth '+g.z[k].toFixed(2)+' µm · '+num(g.hits[k])+' hits · '+pct(g.silver[k])+' developed';
 };
 function stats(result){
   const s=result.stats;
   $('hpStats').hidden=false;
   $('hpTotals').textContent=num(s.sites)+' grains · '+num(s.latent)+' latent · '+num(s.fogged)+' fogged · '+num(s.packets)+' light packets incl. guard · Mean density '+s.meanDensity.toFixed(3);
   const table=$('hpLayers');table.replaceChildren();
   for(const l of result.layers){
     const r=table.insertRow();
     for(const v of [l.name,l.um.toFixed(2),l.wetUm.toFixed(2),l.n.toFixed(3),pct(l.absorbed)])r.insertCell().textContent=v;
   }
   $('hpEnergy').textContent=pct(s.absorbed)+' absorbed · '+pct(s.reflected)+' reflected · '+pct(s.transmitted)+' transmitted · '+pct(s.lost+s.residual)+' guard and numerical loss. Estimated free curl radius '+Math.abs(s.curlRadiusMm).toFixed(1)+' mm.';
 }
 async function region(signal){
   const sideUm=+$('hpWidth').value,size=Math.max(512,sideUm*4);
   const raw=await HP5.render({...args,center:where,sideUm,size,includeGrains:true},{
     signal,onProgress:({fraction,stage})=>{
       $('hpProgress').value=fraction*.95;
       status.textContent=stage+' · '+Math.round(fraction*95)+'%';
     }});
   signal.throwIfAborted();
   status.textContent='Scanning silver…';
   const n=sideUm*2;
   const optical={transmission:physicalScanner.patch(raw,n),size:n,sideUm,stats:raw.stats};
   detail={raw,optical};
   show();stats(raw);
   if(source.sample==='rocket'){
     const g=raw.grains,i=g.id.indexOf(ASSETS.tourPatch.hero[7]);
     if(i>=0)readout.textContent='Tour grain · Ø '+g.diameter[i].toFixed(2)+' µm · '+g.hits[i]+' hits · '+pct(g.silver[i])+' developed. Tap to inspect other grains.';
   }
   status.textContent='Developed in '+raw.stats.seconds.toFixed(1)+' s';
   if(matchMedia('(max-width:600px)').matches)$('hpResult').scrollIntoView({block:'center'});
 }
 async function frame(signal){
   present(geo.width,geo.height);
   tiles={data:new Map(),complete:false};
   const saved=$('hpCache').checked;
   readout.textContent='Each tile covers 256 × 256 µm. '+(saved?'Completed tiles are saved in this browser.':'This run is in memory only.');
   const report=await hpFrameJob.run(args,{signal,save:saved,
     onTile:(i,value)=>{tiles.data.set(i,value);tile(i,value)},
     onProgress:({done,total,restored,seconds,stage,firstFraction})=>{
       $('hpProgress').value=(done+(firstFraction||0))/total;
       const eta=seconds>0&&done-restored>=geo.workers*2?' · ~'+(seconds<3600?Math.ceil(seconds/60)+' min':(seconds/3600).toFixed(1)+' h')+' left':'';
       status.textContent=num(done)+' / '+num(total)+' tiles'+(restored?' · '+num(restored)+' restored':'')+eta+
         (stage?' · '+stage+' '+Math.round(100*firstFraction)+'%':'');
     }});
   tiles.complete=true;
   status.textContent='Complete · '+num(report.done)+' tiles · '+num(report.restored)+' restored';
 }
 $('hpRun').onclick=async()=>{
   if(controller||!dialog.open)return;
   reset();
   controller=new AbortController();
   const {signal}=controller;
   args.samples=+$('hpSamples').value;
   lockInputs(true);$('hpProgress').value=0;
   status.textContent=whole&&$('hpCache').checked?'Checking saved tiles…':'Preparing the emulsion…';
   try{if(whole)await frame(signal);else await region(signal)}
   catch(e){
     status.textContent=signal.aborted?'Stopped.'+(whole&&$('hpCache').checked?' Saved tiles can be resumed.':''):e.message||'Could not simulate this area.';
     if(whole){tiles=null;readout.textContent='Incomplete scan.'}
   }finally{controller=null;lockInputs(false);if(!dialog.open)release()}
 };
 $('hpStop').onclick=()=>controller?.abort();
 function release(){args=null;reset()}
 dialog.addEventListener('close',()=>{if(controller)controller.abort();else release()});
 $('hpSave').onclick=()=>{
   const name=source.name+' - HP5 '+(whole?'frame':'detail')+' '+views[mode]+'.png';
   canvas.toBlob(blob=>{if(blob)download(blob,name);else status.textContent='Image too large for this browser.'},'image/png');
 };
 $('hpReport').onclick=()=>{
   const {center,sideUm,size,stats,layers,profile}=detail.raw;
   const report={version:HP5.version,stock:args.stock.id,settings:args.settings,samples:args.samples,center,sideUm,size,stats,layers,profile};
   const json=JSON.stringify(report,(k,v)=>ArrayBuffer.isView(v)?Array.from(v):v,2);
   download(new Blob([json],{type:'application/json'}),'HP5-measurements.json');
 };
 return open;
}
