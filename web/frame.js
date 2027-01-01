// One solver and detector path for a selected detail or a whole-frame tile.
// Progress weights partition the *work*, never an estimate of elapsed time.
const referenceRun=(()=>{
 const color=args=>args.stock.id==='portra400';
 const solver=args=>color(args)?Portra:HP5;
 async function render(args,parameters,n,{signal,onProgress},job=null){
   const rgb=color(args),backend=args.backend||'auto',deviceLog=[];
   const solve=job?job.render:solver(args).render;
   const notify=(phase,start,weight)=>p=>{
     signal.throwIfAborted();
     onProgress?.({...p,phase,backend:p.backend||'CPU',fraction:start+weight*p.fraction});
   };
   const compute=notify('Emulsion',0,rgb ? .82 : .93);
   compute({fraction:0,stage:'Preparing film'});
   let raw=await solve({...(job?{}:args),...parameters,deferProjection:rgb},
     {signal,onProgress:p=>{if(p.stage!=='Ready')compute(p)}});
   signal.throwIfAborted();
   if(rgb){
     const onProgress=notify('Dye projection',.82,.11);
     raw=await ReferenceGPU.project(raw,{backend,signal,onProgress});
     deviceLog.push({phase:'Dye projection',backend:raw.backend,reason:raw.reason});
     delete raw.clouds;
   }
   signal.throwIfAborted();
   const scan=await ReferenceGPU.scan(raw,n,{backend,signal,onProgress:notify('Optical scan',.93,.07)});
   deviceLog.push({phase:'Optical scan',backend:scan.backend,reason:scan.reason});
   signal.throwIfAborted();
   const optical={size:n,sideUm:raw.sideUm,stats:raw.stats,transmission:scan.transmission};
   return {raw,optical,deviceLog};
 }
 return {color,solver,render};
})();

// Anchor the solver in dry film space. Crop the guard after detector integration.
const hpFrameJob=(()=>{
 function geometry({field,settings,stock}){
   const {w,h}=field,long=settings.format*1000;
   const W=long*Math.min(1,w/h),H=long*Math.min(1,h/w);
   let pitch=8;
   while(Math.ceil(W/pitch)*Math.ceil(H/pitch)>16500000||long/pitch>5000)pitch*=2;
   const width=Math.ceil(W/pitch),height=Math.ceil(H/pitch);
   const cols=Math.ceil(W/256),rows=Math.ceil(H/256);
   const rgb=stock?.id==='portra400';
   const workers=Math.max(1,Math.min(navigator.maxTouchPoints>0?1:rgb?2:4,
     Math.floor((navigator.hardwareConcurrency||2)/2),
     Math.floor(Math.min(550e6,(navigator.deviceMemory||4)*110e6)/(field.lin.byteLength+(rgb?240e6:100e6)))));
   // The red pupil reaches 52 µm before detector integration, so the
   // largest color detector needs more than the usual 64 µm margin.
   const guard=rgb&&pitch===32?96:64;
   return {W,H,width,height,cols,rows,pitch,workers,guard,side:256/pitch};
 }
 function open(){
   return new Promise((resolve,reject)=>{
     const r=indexedDB.open('fauxtonic-hp5',1);
     r.onupgradeneeded=()=>r.result.createObjectStore('tiles');
     r.onerror=()=>reject(r.error);
     r.onsuccess=()=>resolve(r.result);
   });
 }
 function store(db,value,key){
   return new Promise((resolve,reject)=>{
     const t=db.transaction('tiles','readwrite'),s=t.objectStore('tiles');
     if(value)s.put(value,key);else s.clear();
     t.oncomplete=resolve;t.onabort=()=>reject(t.error);
   });
 }
 async function clear(){const db=await open();try{await store(db)}finally{db.close()}}
 async function signature(args,pitch){
   const {field,settings,stock,samples}=args;
   // Hash the linear input without copying the full-resolution original to storage.
   const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',field.lin));
   const keys=['seed','format','ei','ev','warmth','halo','coating','age','humidity',
     'storageTemp','time','developer','agitation','diffusion'];
   // The default HP5 path can read previous monochrome detector checkpoints.
   if(!referenceRun.color(args)&&(args.backend||'auto')==='auto')
     return JSON.stringify([1,HP5.version,stock.id,pitch,field.w,field.h,Array.from(hash),
       samples,keys.map(k=>settings[k])]);
   keys.push('c41Seconds');
   return JSON.stringify([2,referenceRun.solver(args).version,stock.id,args.backend||'auto',pitch,field.w,field.h,Array.from(hash),
     samples,keys.map(k=>settings[k])]);
 }
 function restore(db,key,total,accept,signal){
   return new Promise((resolve,reject)=>{
     const t=db.transaction('tiles'),r=t.objectStore('tiles').openCursor(IDBKeyRange.bound([key,0],[key,total-1]));
     r.onsuccess=()=>{
       const c=r.result;
       if(signal.aborted){t.abort();return}
       if(!c)return;
       try{accept(c.key[1],c.value)}catch(e){reject(e);t.abort();return}
       c.continue();
     };
     t.oncomplete=resolve;
     t.onabort=()=>reject(signal.aborted?signal.reason:t.error);
   });
 }
 function read(result,pitch,scan,guard=64){
   const n=(256+guard*2)/pitch,side=256/pitch,margin=guard/pitch;
   const pixels=scan||physicalScanner.patch(result,n);
   const channels=pixels.length===3*n*n?3:1;
   const t=new Float32Array(side*side*channels);
   for(let i=0;i<side;i++){
     const a=(i+margin)*n+margin;
     t.set(pixels.subarray(a*channels,(a+side)*channels),i*side*channels);
   }
   return channels===3?{t,base:result.stats.baseDensity,baseRGB:result.stats.baseRGB,direct:result.stats.direct}:{t,base:result.stats.baseDensity};
 }
 // A test or a crop render may schedule a subset with the same physical origin.
 async function run(args,{signal,save=false,onTile,onProgress,indices}){
   const geom=geometry(args),{cols,rows,W,H,workers,pitch,side,guard}=geom;
   const rgb=referenceRun.color(args),span=256+2*guard;
   const remaining=new Set(indices??Array.from({length:cols*rows},(_,i)=>i));
   const total=remaining.size;
   const sessions=[],active=new Map();
   const stop=new AbortController(),cancel=()=>stop.abort();
   signal.throwIfAborted();
   signal.addEventListener('abort',cancel,{once:true});
   let done=0,first=0,begin=0,db,key;
   const state=()=>({done,total,restored:begin?first:done,checking:!begin,workers:[...active.values()],
     seconds:begin&&done>first?(performance.now()-begin)/1000*(total-done)/(done-first):null});
   const accept=(i,tile)=>{
     if(!remaining.has(i)||tile.t?.length!==side*side*(rgb?3:1)||!Number.isFinite(tile.base)||
       (rgb&&(tile.direct?.length!==9||!tile.direct.every(Number.isFinite)||tile.baseRGB?.length!==3||!tile.baseRGB.every(Number.isFinite))))return;
     remaining.delete(i);done++;
     onTile(i,tile,geom);
     if(begin||done%50===0)onProgress(state());
   };
   try{
     if(save){
       key=await signature(args,pitch);
       signal.throwIfAborted();
       db=await open();
       await restore(db,key,cols*rows,accept,signal);
     }
     first=done;begin=performance.now();onProgress(state());
     signal.throwIfAborted();
     const work=Array.from(remaining);
     const count=Math.min(work.length,workers);
     async function batch(k){
       // Contiguous rows retain both the optical guard and chemistry tile cache.
       const job=referenceRun.solver(args).session(args);
       sessions.push(job);
       for(let j=Math.floor(k*work.length/count);j<Math.floor((k+1)*work.length/count);j++){
         signal.throwIfAborted();
         const i=work[j],x=i%cols,y=Math.floor(i/cols);
         const progress=p=>{
           active.set(k,{...p,worker:k+1,index:i});onProgress(state());
         };
         const {raw,optical,deviceLog}=await referenceRun.render(args,
           {center:[(x*256+128)/W,(y*256+128)/H],sideUm:span,size:span*2,
             includeGrains:false,allowOutside:true,samples:args.samples},
           span/pitch,{signal:stop.signal,onProgress:progress},job);
         const tile=read(raw,pitch,optical.transmission,guard);
         tile.deviceLog=deviceLog;
         if(db){
           progress({stage:'Saving tile locally',fraction:1,phase:'Storage',backend:'IndexedDB'});
           await store(db,tile,[key,i]);
         }
         stop.signal.throwIfAborted();
         active.delete(k);
         accept(i,tile);
       }
     }
     await Promise.all(Array.from({length:count},(_,k)=>batch(k)));
     signal.throwIfAborted();
     return state();
   }finally{
     signal.removeEventListener('abort',cancel);
     stop.abort();
     for(const job of sessions)job.close();
     db?.close();
   }
 }
 return {run,geometry,clear,read};
})();
