// Fauxtonic Film • GPL-3.0-or-later
// Optical readout of the persistent WebGL negative on capable WebGPU adapters.
// Addressing, compact mass kernels and spectral transmission match physical-scanner.js.
// The paper response stays in WebGL, shared by both backends and cached scans.
const opticalCompute=(()=>{
 const code=`
override eightPoint:bool=false;
struct Params {
 grid: vec4f,   // nx, ny, pitch, step / pitch
 stock: vec4f,  // seed, spread, size factor, width factor
 mass: vec4f,   // mass by class, mono
 cloud: vec4f,  // cloud radius by class, volume samples
 split: vec4f,  // population fractions and C-41 dye response flag
 gain: vec4f, c0: vec4f, c1: vec4f, c2: vec4f,
 origin: vec4f, // tile origin + samples including the full PSF halo
 dest: vec4f,   // output offset and tile dimensions
 sweep: vec4f,  // source coordinate of first pixel, x & y increments
 stride: vec4f, // x and y filter widths, detector width, y weight offset
};
@group(0) @binding(0) var<uniform> p:Params;
@group(0) @binding(1) var<storage,read> mask:array<vec2u>;
@group(0) @binding(2) var<storage,read> bath:array<vec2u>;
@group(0) @binding(3) var<storage,read_write> field:array<vec2u>;
@group(0) @binding(4) var<storage,read> weights:array<vec4f>;
@group(0) @binding(5) var<storage,read_write> rows:array<vec2u>;
@group(0) @binding(6) var<storage,read_write> result:array<vec2u>;

fn hash(v:u32)->u32{
 var x=v;
 x=(x^(x>>16u))*0x7feb352du;
 x=(x^(x>>15u))*0x846ca68bu;
 return x^(x>>16u);
}
fn hash4(v:vec4u)->vec4u{
 var x=v;
 x=(x^(x>>vec4u(16u)))*0x7feb352du;
 x=(x^(x>>vec4u(15u)))*0x846ca68bu;
 return x^(x>>vec4u(16u));
}
fn point(id:u32,k:u32,mirror:vec2<bool>)->vec2f{
 var pt=(vec2f(vec2u(id&65535u,id>>16u))+0.5)/65536.;
 if(!eightPoint&&p.stock.y==0.){pt=(vec2f(vec2u(k&3u,k>>2u))+pt)*.25;}
 return select(pt,1.-pt,mirror);
}
fn encode(a:vec3f)->vec2u{
 return vec2u(pack2x16float(a.xy),pack2x16float(vec2f(a.z,1.)));
}
fn decode(a:vec2u)->vec3f{
 return vec3f(unpack2x16float(a.x),unpack2x16float(a.y).x);
}

${dyeCloud.wgsl}
// Evaluate the same 2 by 2 block as the fragment path. Enumerate just
// the exposed bits of each channel in ascending site order.
@compute @workgroup_size(8,8)
fn transmit(@builtin(global_invocation_id) gid:vec3u){
 let at=gid.xy*2u;
 let extent=vec2u(p.origin.zw);
 if(any(at>=extent)){return;}
 let step=p.grid.w;
 let q=(p.origin.xy+vec2f(at)+1.)*step;
 let lo=vec2i(floor(q-.5*step))-1;
 let hi=vec2i(floor(q+.5*step))+1;
 let dx=step*vec4f(-.5,.5,-.5,.5);
 let dy=step*vec4f(-.5,-.5,.5,.5);
 let grid=vec2i(p.grid.xy);
 let seeded=hash(u32(p.stock.x));
 let mono=!eightPoint&&p.mass.w>0.;
 let dyes=eightPoint||p.split.w>0.;
 let cloudRadius=${dyeCloud.radiusUm}*p.stock.z/p.grid.z;
 let cloudRadius2=clamp(cloudRadius*cloudRadius,.0001,.96);
 var volume:array<vec4f,3>;
 for(var y=lo.y;y<=hi.y;y++){
  for(var x=lo.x;x<=hi.x;x++){
   let cell=vec2i(x,y);
   let here=q-vec2f(cell);
   let near=max(vec2f(0.),abs(here-.5)-.5-step*.5);
   let d2=dot(near,near);
   if(d2>.96 || (dyes&&d2>cloudRadius2)){continue;}
   let safe=min(max(cell,-cell-1),2*grid-1-cell);
   let mirror=safe!=cell;
   let bits=mask[u32(safe.y*grid.x+safe.x)];
   if((bits.x|(bits.y&65535u))==0u){continue;}
   let bi=u32((safe.y/2)*(grid.x/2)+(safe.x/2));
   var growth:vec3f;
   if(p.c0.w>0.){growth=bitcast<vec4f>(vec4u(bath[2u*bi],bath[2u*bi+1u])).rgb;}
   else{growth=decode(bath[bi]);}
   let flags=vec3u(bits.x&65535u,bits.x>>16u,bits.y&65535u);
   let key=u32(safe.x+safe.y*8192)*64u;
   for(var ch=0u;ch<select(3u,1u,mono);ch++){
    var activeBits=flags[ch];
    if(activeBits==0u){continue;}
    let r=growth[ch];
    let scale=.67+.33*r;
    let base=key+ch*16u;
    let v=hash(hash((base+7u)^seeded)^0x03df8359u);
    var accumulated=vec4f(0.);
    while(activeBits!=0u){
     let k=firstTrailingBit(activeBits);
     activeBits=activeBits&(activeBits-1u);
     let id=hash((base+k)^seeded);
     var mass=1.;
     var support=p.stock.w*scale;
     if(eightPoint||p.stock.y>0.){
      var j=((k^(v>>24u))*(v|1u)+(v>>10u))&15u;
      j=j^(j>>1u);
      let u=(f32(j)+f32(hash(id^0x65a831cbu)>>8u)/16777216.)/16.;
      let species=select(select(2u,1u,u<p.split.x+p.split.y),0u,u<p.split.x);
      let h=hash(id^0x28eb730au);
      let z=f32((h&1023u)+((h>>10u)&1023u)+((h>>20u)&1023u));
      let ratio=exp(p.stock.y*((z+1.5)/512.-3.));
      mass=p.mass[species]*ratio*ratio;
      support=2.82842712*p.cloud[species]*p.stock.z*sqrt(ratio)*scale/p.grid.z;
     }
     let rr=select(clamp(support*support,.0001,.96),cloudRadius2,dyes);
     if(d2>rr){continue;}
     var profile=vec4f(0.);
     // Hash four neighboring population samples together, then sum in the
     // same order as the reference. Process the remainder individually.
     let count=select(u32(p.cloud.w),8u,eightPoint);
     var n=0u;
     for(;n+4u<=count;n+=4u){
       let indices=vec4u(n)+vec4u(0u,1u,2u,3u);
       var px:vec4f;
       var py:vec4f;
       if(eightPoint||p.gain.w>0.){
         let step2=vec2f(1.,select(-p.gain.w,p.gain.w,(id&1u)==0u))/p.cloud.w;
         px=fract((f32(id&65535u)+.5)/65536.+vec4f(indices)*step2.x);
         py=fract((f32(id>>16u)+.5)/65536.+vec4f(indices)*step2.y);
       }else{
         let hv=select(hash4(vec4u(id)^(0xc8ba9e25u*indices)),vec4u(id),indices==vec4u(0u));
         px=(vec4f(hv&vec4u(65535u))+.5)/65536.;
         py=(vec4f(hv>>vec4u(16u))+.5)/65536.;
       }
       if(!eightPoint&&p.stock.y==0.){
         px=(f32(k&3u)+px)*.25;
         py=(f32(k>>2u)+py)*.25;
       }
       let deltaX=here.x-select(px,1.-px,mirror.x);
       let deltaY=here.y-select(py,1.-py,mirror.y);
       for(var j=0u;j<4u;j++){
         let ax=dx+deltaX[j];
         let ay=dy+deltaY[j];
         let t=(ax*ax+ay*ay)/rr;
         if(dyes){profile+=dyeFalloff(t);}
         else{let b=max(vec4f(0.),1.-t);profile+=b*b;}
       }
     }
     for(;n<count;n++){
      var pos:vec2f;
      if(eightPoint||p.gain.w>0.){
        let step2=vec2f(1.,select(-p.gain.w,p.gain.w,(id&1u)==0u))/p.cloud.w;
        let xy=fract(point(id,k,vec2<bool>(false))+f32(n)*step2);
        pos=select(xy,1.-xy,mirror);
      }else{
        let h=select(hash(id^(0xc8ba9e25u*n)),id,n==0u);
        pos=point(h,k,mirror);
      }
      let delta=here-pos;
      let ax=dx+delta.x;
      let ay=dy+delta.y;
      let t=(ax*ax+ay*ay)/rr;
      if(dyes){profile+=dyeFalloff(t);}
      else{let b=max(vec4f(0.),1.-t);profile+=b*b;}
     }
     accumulated+=mass*profile/(rr*p.cloud.w);
    }
    let weight=bits.y>>16u;
    let scaleMass=select(1.,f32(weight)/4096.,mono&&weight!=0u);
    volume[ch]+=accumulated*scaleMass*r*r*(2.46*3./(16.*3.14159265));
   }
  }
 }
 if(dyes){
   for(var j=0u;j<3u;j++){volume[j]=dyeFormed(volume[j]);}
 }
 let stride=(extent.x+1u)&0xfffffffeu;
 for(var k=0u;k<4u;k++){
  let d=select(p.gain.xyz+p.c0.xyz*volume[0][k]+p.c1.xyz*volume[1][k]+p.c2.xyz*volume[2][k],
    vec3f(p.gain.x+volume[0][k]),mono);
  field[(at.y+(k>>1u))*stride+at.x+(k&1u)]=encode(exp(-2.302585093*d));
 }
}

// Share the original finite-aperture integral and the 257 phases. Convert
// to the same precision as the WebGL floating-point filter textures.
fn tap(base:u32,width:u32,k:u32,phase:f32)->vec3f{
 let f=phase*256.;
 let off=base+u32(floor(f))*width+k;
 return mix(quantizeToF16(weights[off].xyz),quantizeToF16(weights[off+width].xyz),fract(f));
}
@compute @workgroup_size(8,8)
fn horizontal(@builtin(global_invocation_id) gid:vec3u){
 if(gid.x>=u32(p.dest.z)||gid.y>=u32(p.origin.w)){return;}
 let center=p.sweep.x+f32(gid.x)*p.sweep.z;
 let width=u32(p.stride.x);
 let stride=(u32(p.origin.z)+1u)&0xfffffffeu;
 let first=gid.y*stride+u32(floor(center))-width/2u;
 var light=vec3f(0.);var sum=vec3f(0.);
 for(var k=0u;k<width;k++){
  let w=tap(0u,width,k,fract(center));
  light+=w*decode(field[first+k]);sum+=w;
 }
 rows[gid.y*u32(p.dest.z)+gid.x]=encode(light/sum);
}
@compute @workgroup_size(8,8)
fn vertical(@builtin(global_invocation_id) gid:vec3u){
 if(any(gid.xy>=vec2u(p.dest.zw))){return;}
 let center=p.sweep.y+f32(gid.y)*p.sweep.w;
 let width=u32(p.stride.y);
 let first=u32(floor(center))-width/2u;
 var light=vec3f(0.);var sum=vec3f(0.);
 for(var k=0u;k<width;k++){
  let w=tap(u32(p.stride.w),width,k,fract(center));
  light+=w*decode(rows[(first+k)*u32(p.dest.z)+gid.x]);sum+=w;
 }
 result[(gid.y+u32(p.dest.y))*u32(p.stride.z)+gid.x+u32(p.dest.x)]=encode(light/sum);
}
`;

 const snapshots=new WeakMap();
 let pending,unavailable='';
 function invalidate(lab){
   const old=snapshots.get(lab);
   if(!old)return;
   old.mask.destroy();old.bath.destroy();snapshots.delete(lab);
 }
 async function initialize(){
   if(!navigator.gpu)return null;
   const adapter=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});
   if(!adapter||adapter.info?.isFallbackAdapter||adapter.isFallbackAdapter)return null;
   const maximum=Math.min(adapter.limits.maxStorageBufferBindingSize,
     adapter.limits.maxBufferSize,5120*5120*8);
   const device=await adapter.requestDevice({requiredLimits:{maxStorageBufferBindingSize:maximum}});
   device.lost.then(()=>{unavailable='Compute device lost'});
   const module=device.createShaderModule({code,label:'Optical transmission and detector'});
   const passes=await Promise.all(['transmit','horizontal','vertical'].map(entryPoint=>
     device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint},label:entryPoint})));
   // Specialize the most common rank-1 lattice. The general shader still
   // handles all formats, non-lattice profiles and the reference integrator.
   const optimized=device.createComputePipelineAsync({layout:'auto',
     compute:{module,entryPoint:'transmit',constants:{eightPoint:1}},label:'Portra 8-point transmission'}).catch(()=>passes[0]);
   return {device,passes,optimized};
 }
 function start(){
   if(unavailable||!navigator.gpu)return null;
   return pending??=initialize().catch(e=>{unavailable=e.message||'WebGPU unavailable';return null});
 }
 function storage(device,size,usage=GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST){
   return device.createBuffer({size,usage});
 }
 function negative(lab,device){
   const previous=snapshots.get(lab);
   if(previous?.revision===lab.revisions&&previous.device===device)return previous;
   invalidate(lab);
   const w=lab.nx,h=lab.ny;
   // Read the existing integer masks and half-precision bath without
   // recalculating exposure. Reuse these on every rescan of this revision.
   const g=lab.g;
   // Transfer the stored half-float bath directly. The shader unpacks the
   // exact bits rather than expanding every component to float32 on the CPU.
   lab.target('bath',w/2,h/2);
   const wide=g.getParameter(g.IMPLEMENTATION_COLOR_READ_TYPE)!==g.HALF_FLOAT;
   const mask=storage(device,w*h*8),bath=storage(device,w*h*(wide?4:2));
   try{
     const small=navigator.maxTouchPoints>0||navigator.deviceMemory<=4;
     const band=Math.min(h,small?512:2048);
     const scratch=new Uint16Array(w*band*4);
     // Keep each attachment bound for its entire transfer and reuse the
     // staging array once queue.writeBuffer has copied its contents.
     for(const [name,buffer,bytes,divisor] of [['sites',mask,8,1],['bath',bath,wide?4:2,2]]){
       lab.target(name,w/divisor,h/divisor);
       const sites=name==='sites';
       const short=g.getParameter(g.IMPLEMENTATION_COLOR_READ_TYPE)===g.UNSIGNED_SHORT;
       for(let y=0;y<h;y+=band){
         const n=Math.min(h-y,band);
         const src=wide&&!sites?new Float32Array(scratch.buffer,0,w*n):scratch.subarray(0,w*n*bytes/2);
         if(sites&&!short)src.set(lab.flags(0,y,w,n));
         else g.readPixels(0,y/divisor,w/divisor,n/divisor,sites?g.RGBA_INTEGER:g.RGBA,
           sites?g.UNSIGNED_SHORT:wide?g.FLOAT:g.HALF_FLOAT,src);
         lab.check();
         device.queue.writeBuffer(buffer,y*w*bytes,src);
       }
     }
   }catch(e){mask.destroy();bath.destroy();throw e}
   const entry={mask,bath,device,wide,revision:lab.revisions};
   snapshots.set(lab,entry);
   return entry;
 }
 async function run(ctx,state,keep){
   const {lab,s,st,model,rect,w,h,parts,optics,axis,progress}=ctx;
   const {device}=state,g=lab.g;
   const passes=state.passes.slice();
   if(dyeCloud.enabled(s)&&parts===8&&dyeCloud.plan(s,lab.pitch,model).stride>0)
     passes[0]=await state.optimized;
   const queue=device.queue,buf=(size,usage)=>keep(storage(device,size,usage));
   const pitch=lab.pitch,step=2,mono=st.mono||0;
   const spanX=pitch*lab.nx,spanY=pitch*lab.ny;
   const budget=Math.max(256,Math.floor(1088*Math.sqrt(64/parts)));
   const ax=axis(null,'x',mono,spanX*rect[2],spanX*rect[0],w,step,budget);
   const ay=axis(null,'y',mono,spanY*rect[3],spanY*rect[1],h,step,budget);
   const total=ax.chunks.length*ay.chunks.length;
   const stride=Math.max(256,device.limits.minUniformBufferOffsetAlignment);
   const data=new Float32Array(total*stride/4);
   const tiles=[];
   const {mask,bath,wide}=negative(lab,device);
   for(const y of ay.chunks)for(const x of ax.chunks){
     data.set([lab.nx,lab.ny,pitch,step/pitch,
       s.seed,model.spread,model.sizeFactor,widthFor(s),
       ...model.popMass,mono,...model.clouds,parts,...model.fractions,Number(dyeCloud.enabled(s)),
       ...optics.gain,dyeCloud.plan(s,pitch,model).stride,...optics.direct.slice(0,3),Number(wide),...optics.direct.slice(3,6),0,...optics.direct.slice(6),0,
       x.lower,y.lower,x.cells,y.cells,x.i,y.i,x.n,y.n,
       x.params.start,y.params.start,x.params.stepSample,y.params.stepSample,
       ax.width,ay.width,w,ax.samples.length/4],tiles.length*stride/4);
     tiles.push([[Math.ceil(x.cells/16),Math.ceil(y.cells/16)],
        [Math.ceil(x.n/8),Math.ceil(y.cells/8)],[Math.ceil(x.n/8),Math.ceil(y.n/8)]]);
   }
   const uniform=buf(data.byteLength,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);
   queue.writeBuffer(uniform,0,data);
   const kernel=buf(ax.samples.byteLength+ay.samples.byteLength);
   queue.writeBuffer(kernel,0,ax.samples);queue.writeBuffer(kernel,ax.samples.byteLength,ay.samples);
   const scratch=buf((ax.extent+1)*(ay.extent+1)*8);
   const rows=buf(ax.length*ay.extent*8);
   const dest=buf(w*h*8,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC);
   const read=buf(w*h*8,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST);
   const buffers=[uniform,mask,bath,scratch,kernel,rows,dest];
   const used=[[1,2,3],[3,4,5],[4,5,6]];
   const layouts=passes.map(pass=>pass.getBindGroupLayout(0));
   let batch=parts>96?1:4,done=0;
   while(done<total){
     const t=performance.now();
     const encoder=device.createCommandEncoder();
     const stop=Math.min(total,done+batch);
     const pass=encoder.beginComputePass();
     for(;done<stop;done++){
       for(let k=0;k<3;k++){
         const entries=[{binding:0,resource:{buffer:uniform,offset:done*stride,size:208}},
           ...used[k].map(binding=>({binding,resource:{buffer:buffers[binding]}}))];
         pass.setPipeline(passes[k]);
         pass.setBindGroup(0,device.createBindGroup({layout:layouts[k],entries}));
         pass.dispatchWorkgroups(...tiles[done][k]);
       }
     }
     pass.end();
     if(done===total)encoder.copyBufferToBuffer(dest,0,read,0,w*h*8);
     queue.submit([encoder.finish()]);
     await queue.onSubmittedWorkDone();
     if(done<total)progress(done/total,{done,total});
     const ms=performance.now()-t;
     batch=ms>60?Math.max(1,batch>>1):ms<25?Math.min(64,batch*2):batch;
   }
   await read.mapAsync(GPUMapMode.READ);
   try{
     const values=new Uint16Array(read.getMappedRange());
     if(values[3]!==0x3c00||values.at(-1)!==0x3c00)throw Error('Incomplete detector readout');
     g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,lab.tex.resolved);
     g.texSubImage2D(g.TEXTURE_2D,0,0,0,w,h,g.RGBA,g.HALF_FLOAT,values);
     lab.check();
   }finally{read.unmap()}
   progress(1,{done,total});
 }
 async function tryScan(ctx){
   const {lab,s,w,h,rect,progress,parts}=ctx;
   // A small crop is already resident in WebGL. Avoid copying a large
   // negative for a small zoomed area. Guard large allocations as well.
   const area=lab.pitch**2*lab.nx*lab.ny*rect[2]*rect[3];
   if(!navigator.gpu||unavailable||s.scannerStep&&s.scannerStep!==2||
       area<80e6||w*h>24e6||parts>512||
       (navigator.deviceMemory&&navigator.deviceMemory<=4))return false;
   progress(0,{note:'Preparing the optical detector'});
   const state=await start();
   if(!state||unavailable)return false;
   if(Math.max(w*h,lab.nx*lab.ny)*8>state.device.limits.maxStorageBufferBindingSize)return false;
   if((navigator.maxTouchPoints>0||navigator.deviceMemory<=8)&&
      (lab.nx*lab.ny>16e6||w*h>8e6||parts>96))return false;
   const {device}=state,buffers=[];
   device.pushErrorScope('out-of-memory');
   device.pushErrorScope('validation');
   let failure;
   try{
     progress(0,{note:'Reading developed grains'});
     await run(ctx,state,b=>{buffers.push(b);return b});
   }catch(e){failure=e}
   finally{
     const errors=await Promise.all([device.popErrorScope(),device.popErrorScope()]);
     for(const b of buffers)b.destroy();
     failure??=errors.find(Boolean);
   }
   if(failure?.name==='AbortError')throw failure;
   if(failure||unavailable){
     invalidate(lab);
     unavailable=lab.opticalReason=failure?.message||unavailable;
     console.warn('WebGPU optical readout unavailable. Using WebGL 2.',unavailable);
     return false;
   }
   return true;
 }
 return {start,tryScan,invalidate};
})();
