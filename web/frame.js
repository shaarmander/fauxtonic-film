// Whole-frame HP5 readout. The solver's subtiles are anchored in dry film space.
// Scan a 384 µm field and retain its middle 256 µm. The 64 µm guard
// exceeds the optical support, including half of the largest detector pixel.
const hpFrameJob=(()=>{
 function geometry({field,settings}){
   const {w,h}=field,long=settings.format*1000;
   const W=long*Math.min(1,w/h),H=long*Math.min(1,h/w);
   let pitch=8;
   while(Math.ceil(W/pitch)*Math.ceil(H/pitch)>16500000||long/pitch>5000)pitch*=2;
   const width=Math.ceil(W/pitch),height=Math.ceil(H/pitch);
   const cols=Math.ceil(W/256),rows=Math.ceil(H/256);
   const workers=Math.max(1,Math.min(navigator.maxTouchPoints>0?1:4,
     Math.floor((navigator.hardwareConcurrency||2)/2),
     Math.floor(Math.min(550e6,(navigator.deviceMemory||4)*110e6)/(field.lin.byteLength+100e6))));
   return {W,H,width,height,cols,rows,pitch,workers,side:256/pitch};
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
   return JSON.stringify([1,HP5.version,stock.id,pitch,field.w,field.h,Array.from(hash),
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
 function read(result,pitch){
   const n=384/pitch,side=256/pitch,margin=64/pitch;
   const pixels=physicalScanner.patch(result,n);
   const t=new Float32Array(side*side);
   for(let i=0;i<side;i++){
     const a=(i+margin)*n+margin;
     t.set(pixels.subarray(a,a+side),i*side);
   }
   return {t,base:result.stats.baseDensity};
 }
 // A test or a crop render may schedule a subset with the same physical origin.
 async function run(args,{signal,save=false,onTile,onProgress,indices}){
   const geom=geometry(args),{cols,rows,W,H,workers,pitch,side}=geom;
   const remaining=new Set(indices??Array.from({length:cols*rows},(_,i)=>i));
   const total=remaining.size;
   const sessions=[];
   let done=0,first=0,begin=0,db,key;
   const state=()=>({done,total,restored:first,
     seconds:begin&&done>first?(performance.now()-begin)/1000*(total-done)/(done-first):null});
   const accept=(i,tile)=>{
     if(!remaining.has(i)||tile.t?.length!==side*side||!Number.isFinite(tile.base))return;
     remaining.delete(i);done++;
     onTile(i,tile,geom);
     if(begin||done%50===0)onProgress(state());
   };
   try{
     if(save){
       key=await signature(args,pitch);
       db=await open();
       await restore(db,key,cols*rows,accept,signal);
     }
     first=done;begin=performance.now();onProgress(state());
     signal.throwIfAborted();
     const work=Array.from(remaining);
     const count=Math.min(work.length,workers);
     async function batch(k){
       // Contiguous rows retain both the optical guard and chemistry tile cache.
       const job=HP5.session(args);
       sessions.push(job);
       for(let j=Math.floor(k*work.length/count);j<Math.floor((k+1)*work.length/count);j++){
         signal.throwIfAborted();
         const i=work[j],x=i%cols,y=Math.floor(i/cols);
         const result=await job.render({center:[(x*256+128)/W,(y*256+128)/H],
           sideUm:384,size:768,includeGrains:false,allowOutside:true,samples:args.samples},
           {signal,onProgress:p=>{if(!k&&!done)onProgress({...state(),stage:p.stage,firstFraction:p.fraction})}});
         const tile=read(result,pitch);
         if(db)await store(db,tile,[key,i]);
         signal.throwIfAborted();
         accept(i,tile);
       }
     }
     await Promise.all(Array.from({length:count},(_,k)=>batch(k)));
     signal.throwIfAborted();
     return state();
   }finally{
     for(const job of sessions)job.close();
     db?.close();
   }
 }
 return {run,geometry,clear,read};
})();
