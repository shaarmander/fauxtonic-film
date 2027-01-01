// Local files only. Keep the playhead raster separate from the encoder's working frame.
function initClips(){
 const modal=$('clipDialog'),play=$('clipPlay'),time=$('clipTime'),note=$('clipNote');
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const dims=(w,h,max)=>{
   const factor=Math.min(1,max/Math.max(w,h));
   return [w,h].map(n=>2*Math.max(1,Math.round(n*factor/2)));
 };
 const surface=([width,height])=>Object.assign(document.createElement('canvas'),{width,height});
 const stamp=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')+'.'+Math.floor(t*10)%10;
 const accepts=f=>typeof f!=='string'&&(f.type?.startsWith('video/')||/\.(mp4|mov|m4v|webm|mkv)$/i.test(f.name));
 let serial=0,playing=false,seeking=false,seekTimer,photoScan=1,job=null,result=null;
 function frame(s,t){
   const tick=Math.round(t*10000);
   return {...s,seed:tick?1+((Math.imul(tick,0x9e3779b1)^s.seed)>>>0)%999999:s.seed};
 }
 function draw(c,sample){
   sample.draw(c.still.getContext('2d'),0,0,c.still.width,c.still.height);
   c.time=Math.max(0,sample.timestamp-c.first);
   c.step=sample.duration||1/30;
 }
 async function open(file){
   if(!window.VideoDecoder)throw Error('Video needs WebCodecs. Try a recent version of Chrome or Edge.');
   if(typeof FilmMedia==='undefined')await bundledExtras;
   const M=FilmMedia,input=new M.Input({formats:[M.MP4,M.QTFF,M.WEBM,M.MATROSKA],source:new M.BlobSource(file)});
   try{
     const video=await input.getPrimaryVideoTrack();
     if(!video||!await video.canDecode())throw Error('Cannot decode this video. Try H.264 in an MP4 file.');
     const width=await video.getDisplayWidth(),height=await video.getDisplayHeight();
     const first=Math.max(0,await video.getFirstTimestamp()),duration=await video.computeDuration()-first;
     if(!Number.isFinite(duration)||duration<=0)throw Error('The video has no readable frames.');
     const c={input,video,width,height,first,duration,sink:new M.VideoSampleSink(video),
       still:surface(dims(width,height,compactScreen.matches?960:1440)),audio:await input.getPrimaryAudioTrack()};
     const sample=await c.sink.getSample(first);
     if(!sample)throw Error('Could not read the first video frame.');
     try{draw(c,sample)}finally{sample.close()}
     return {clip:c,bitmap:c.still,name:file.name.replace(/\.[^.]+$/,'')};
   }catch(e){input.dispose();throw e}
 }
 function clock(c){
   time.value=c.time;$('clipClock').textContent=stamp(c.time);
 }
 function attach(wasVideo){
   const c=source.clip;
   $('timeline').hidden=!c;
   if(!c){
     if(wasVideo&&!lab.frozen)settings.physicalScan=photoScan;
     return;
   }
   if(!wasVideo)photoScan=settings.physicalScan;
   settings.physicalScan=0;view=0;
   time.max=c.duration;$('clipLength').textContent=stamp(c.duration);clock(c);
   $('clipStart').value=0;$('clipEnd').value=Number(c.duration.toFixed(6));
   $('clipAudio').checked=!!c.audio;$('audioLabel').hidden=!c.audio;
   const size=$('clipSize');size.replaceChildren();
   const used=new Set();
   for(const edge of [720,1280,1920]){
     const [w,h]=dims(c.width,c.height,edge),label=w+' × '+h;
     if(!used.has(label))size.add(new Option(label,edge));
     used.add(label);if(edge===1280)size.selectedIndex=size.length-1;
   }
 }
 function stop(){
   serial++;clearTimeout(seekTimer);
   const refine=(playing||seeking)&&settings.physicalScan;
   playing=seeking=false;play.textContent='▶';play.setAttribute('aria-label','Play silent preview');
   if(source?.clip)clock(source.clip);
   if(refine&&!busy)queue();
 }
 async function display(c,sample,id){
   token++;clearTimeout(refineTimer);await finishScan();
   if(id!==serial||busy)return;
   draw(c,sample);clock(c);mountRaster({bitmap:c.still});
   if(stage.classList.contains('compare'))drawOriginal();
   await render(null,true);
 }
 time.oninput=()=>{
   if(busy)return;
   const c=source.clip,t=time.valueAsNumber;
   stop();const id=serial;seeking=true;
   time.value=t;$('clipClock').textContent=stamp(t);
   seekTimer=setTimeout(async()=>{
     let sample;
     try{
       sample=await c.sink.getSample(c.first+Math.min(t,c.duration*.9999999));
       if(id===serial&&sample)await display(c,sample,id);
     }catch(e){if(id===serial)fail(e)}
     finally{sample?.close();if(id===serial)stop()}
   },55);
 };
 play.onclick=async()=>{
   if(busy)return;
   if(playing){stop();return}
   stop();const c=source.clip,id=serial;
   playing=true;play.textContent='Ⅱ';play.setAttribute('aria-label','Pause preview');
   try{
     const start=c.time+c.step>=c.duration-.00001?0:c.time;
     for await(const sample of c.sink.samples(c.first+start,c.first+c.duration)){
       const t=performance.now();
       try{
         if(id!==serial||busy)break;
         await display(c,sample,id);
       }finally{sample.close()}
       if(id!==serial)break;
       await wait(Math.max(5,c.step*1000-(performance.now()-t)));
     }
   }catch(e){if(id===serial)fail(e)}
   finally{if(id===serial)stop()}
 };
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing)stop()});
 function state(mode,msg){
   modal.dataset.state=mode;note.textContent=msg;
   const running=mode==='running',done=mode==='done';
   $('clipOptions').hidden=$('saveFrame').hidden=$('clipMake').hidden=running||done;
   $('clipClose').disabled=running;$('clipCancel').hidden=!running;
   $('clipWork').hidden=!running&&!done;
   $('clipDownload').hidden=$('clipAgain').hidden=!done;
   $('clipShare').hidden=!done||!canShareScan(result);
 }
 function ready(){
   result=null;
   state('ready','Preview is silent. Video exports the full frame on this device. Keep this tab open. Long clips need more memory. Try a short trim first, especially for Optical.');
 }
 function show(){
   stop();const c=source.clip;
   $('clipMeta').textContent=c.width+' × '+c.height+' · '+stamp(c.duration)+' · '+stockList[settings.stock].name;
   $('clipMode').value=stockList[settings.stock].reversal?0:settings.physicalScan;
   $('clipMode').disabled=!!stockList[settings.stock].reversal;
   ready();modal.showModal();
 }
 modal.onclick=null;
 modal.oncancel=e=>{if(job)e.preventDefault()};
 modal.onclose=()=>{result=null};
 $('clipClose').onclick=()=>modal.close();
 $('markStart').onclick=()=>$('clipStart').value=Number(source.clip.time.toFixed(6));
 $('markEnd').onclick=()=>$('clipEnd').value=Number(Math.min(source.clip.duration,source.clip.time+source.clip.step).toFixed(6));
 $('saveFrame').onclick=()=>{modal.close();showImageExport()};
 $('clipDownload').onclick=()=>download(result,result.name);
 $('clipShare').onclick=async()=>{
   try{await navigator.share({files:[result]})}catch(e){if(e.name!=='AbortError')note.textContent='Sharing unavailable. Download the video instead.'}
 };
 $('clipAgain').onclick=ready;
 $('clipCancel').onclick=()=>{
   if(!job)return;
   job.cancelled=true;note.textContent='Stopping after the current frame…';
   job.conversion?.cancel().catch(()=>{});
 };
 $('clipMake').onclick=async()=>{
   if(busy||job)return;
   const c=source.clip,a=$('clipStart').valueAsNumber,b=$('clipEnd').valueAsNumber;
   if(!(a>=0&&b>a&&b<=c.duration+1e-6))return state('error','Choose a start and end within the clip, in seconds.');
   if(!window.VideoEncoder)return state('error','This browser cannot encode video. Try Chrome or Edge, or export a still frame.');
   const M=FilmMedia,keep=!!c.audio&&$('clipAudio').checked;
   const [w,h]=dims(c.width,c.height,+$('clipSize').value);
   const s={...settings,physicalScan:+$('clipMode').value};
   const proof=$('clipProof'),bar=$('clipProgress');
   [proof.width,proof.height]=dims(w,h,320);
   bar.value=0;state('running','Checking video and audio support…');
   job={cancelled:false};lock(true);token++;clearTimeout(refineTimer);
   const check=()=>{if(job?.cancelled||!job)throw new DOMException('Stopped','AbortError')};
   try{
     await finishScan();
     const cal=await calibration(stockList[s.stock]),raw=surface([w,h]),raster=surface([w,h]),out=surface([w,h]);
     const start=performance.now();
     let count=0,last=0,active;
     async function process(sample){
       check();
       sample.draw(raw.getContext('2d'),0,0,w,h);
       const img=prepare({bitmap:raw},Math.max(w,h),raster);
       lab.setSource(img,resample(img.lin,w,h,3,1,720));
       const current=frame(s,sample.timestamp+a);
       lab.setup(current,cal);
       const report=p=>{
         check();bar.value=Math.min(.999,(sample.timestamp+sample.duration*p)/(b-a));
         const remaining=count>1&&bar.value>0?(performance.now()-start)/1000*(1/bar.value-1):0;
         note.textContent=(s.physicalScan?'Optical':'Fast')+' · Frame '+(count+1)+' · '+Math.floor(bar.value*100)+'% · '+stamp(sample.timestamp)+' / '+stamp(b-a)+(remaining>5?' · ~'+stamp(remaining)+' left':'');
       };
       report(0);await lab.scan(current,0,[0,0,1,1],w,h,report);
       out.getContext('2d').drawImage(canvas,0,0);
       report(1);count++;
       if(performance.now()-last>100){
         proof.getContext('2d').drawImage(out,0,0,proof.width,proof.height);
         last=performance.now();await wait(5);check();
       }
       return out;
     }
     for(const codec of ['avc','vp9','vp8']){
       check();
       const mp4=codec==='avc',output=new M.Output({format:mp4?new M.Mp4OutputFormat():new M.WebMOutputFormat(),target:new M.BufferTarget()});
       const conversion=await M.Conversion.init({input:c.input,output,tracks:'primary',trim:{start:c.first+a,end:c.first+Math.min(b,c.duration)},
         video:{codec,width:w,height:h,fit:'fill',allowTransformationMetadata:false,quality:M.QUALITY_HIGH,
           process:sample=>active=process(sample)},audio:keep?{}:{discard:true},tags:{},showWarnings:false});
       if(!conversion.isValid||!conversion.utilizedTracks.includes(c.video)||(keep&&!conversion.utilizedTracks.includes(c.audio)))continue;
       check();job.conversion=conversion;
       try{await conversion.execute()}finally{await active?.catch(()=>{})}
       check();
       if(!count)throw Error('No frames in that range. Try a longer trim.');
       const ext=mp4?'mp4':'webm';
       result=new File([output.target.buffer],source.name+'-fauxtonic.'+ext,{type:'video/'+ext});
       break;
     }
     if(!result)throw Error('No compatible encoder. Try a smaller size'+(keep?' or turn off Keep original audio':'')+'.');
     bar.value=1;proof.getContext('2d').drawImage(out,0,0,proof.width,proof.height);
     state('done',count+' frames · '+result.type.slice(6).toUpperCase()+' · '+(result.size/1e6).toFixed(2)+' MB · '+((performance.now()-start)/1000).toFixed(1)+'s to process');
   }catch(e){
     if(job.cancelled)ready();
     else state('error',String(e.message||e).slice(0,220)+' Try a shorter clip or smaller size.');
   }finally{
     job=null;lock(false);
     try{mountRaster({bitmap:c.still});await render(null,true)}catch(e){fail(e)}
   }
 };
 return {open,accepts,attach,show,stop,get scrubbing(){return playing||seeking},
   frameSettings:s=>source?.clip?frame(s,source.clip.time):{...s}};
}
