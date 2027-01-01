// Fauxtonic Film • GPL-3.0-or-later
// Numerical back end for finite, developed film patches. No screen pixels,
// tone curves, synthetic noise or resampling of the worker's grain decisions.
const ReferenceGPU=(()=>{
 // Yield to input and GPU completion without nesting timers. A busy GPU
 // switches to timed polling after a few turns of the event loop.
 const tick=(()=>{
   const channel=new MessageChannel(),pending=[];
   channel.port1.onmessage=()=>pending.shift()();
   return ()=>new Promise(resolve=>{pending.push(resolve);channel.port2.postMessage(0)});
 })();
 let context,queue=Promise.resolve();

 // Serialize GL tasks. Whole-frame workers can finish tiles simultaneously.
 // Keep their chemistry parallel but bound live GL memory to a single tile.
 function run(options,compute){
   const {backend='auto',signal,onProgress}=options;
   if(!['auto','cpu','gpu'].includes(backend))throw Error('Unknown reference backend.');
   let mode,reason='',previous=0,callbackFailed=false;
   function report(stage,fraction,substep,steps,unit){
     signal?.throwIfAborted();
     previous=Math.max(previous,fraction);
     try{onProgress?.({stage,fraction:previous,backend:mode,reason,substep,steps,unit})}
     catch(e){callbackFailed=true;throw e}
     signal?.throwIfAborted();
   }
   async function execute(gpu){
     mode=gpu?'WebGL 2':'CPU';
     signal?.throwIfAborted();
     const dev=gpu?device():null;
     const task={dev,report,signal};
     try{
       const result=await compute(task);
       report('Complete',1);
       return {...result,backend:mode,reason};
     }finally{dev?.release()}
   }
   const job=async()=>{
     if(backend!=='cpu'){
       try{return await execute(true)}
       catch(e){
         signal?.throwIfAborted();
         if(callbackFailed||e.name==='AbortError'||backend==='gpu')throw e;
         reason=e.message||'GPU computation failed';
       }
     }
     return execute(false);
   };
   if(backend==='cpu')return job();
   const ready=queue.then(job);
   queue=ready.then(()=>{},()=>{});
   return ready;
 }

 const vertex=`#version 300 es
 void main(){
   gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);
 }`;
 const header=`#version 300 es
 precision highp float;
 precision highp int;
 precision highp sampler2D;
 `;
 function device(){
   if(!context||context.g.isContextLost()){
     const canvas=typeof OffscreenCanvas==='function'?new OffscreenCanvas(1,1):document.createElement('canvas');
     const g=canvas.getContext('webgl2',{antialias:false,depth:false,stencil:false});
     if(!g||!g.getExtension('EXT_color_buffer_float'))throw Error('Floating-point WebGL 2 unavailable.');
     g.disable(g.DITHER);
     context={g,programs:new Map(),max:g.getParameter(g.MAX_TEXTURE_SIZE)};
   }
   const {g,programs,max}=context,resources=[];
   function check(){
     const error=g.getError();
     if(error!==g.NO_ERROR||g.isContextLost())throw Error('WebGL 2 reference pass failed ('+error+').');
   }
   function release(){
     g.disable(g.BLEND);
     g.bindVertexArray(null);g.bindFramebuffer(g.FRAMEBUFFER,null);
     for(const destroy of resources)destroy();
   }
   function program(fragment,source=vertex){
     if(!programs.has(fragment)){
       const p=g.createProgram();
       try{
         for(const [type,code] of [[g.VERTEX_SHADER,source],[g.FRAGMENT_SHADER,header+fragment]]){
           const shader=g.createShader(type);
           g.shaderSource(shader,code);g.compileShader(shader);g.attachShader(p,shader);g.deleteShader(shader);
           if(!g.getShaderParameter(shader,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(shader));
         }
         g.linkProgram(p);
         if(!g.getProgramParameter(p,g.LINK_STATUS))throw Error(g.getProgramInfoLog(p));
         programs.set(fragment,p);
       }catch(e){g.deleteProgram(p);throw e}
     }
     const p=programs.get(fragment);
     g.useProgram(p);
     return name=>g.getUniformLocation(p,name);
   }
   function texture(w,h,data=null,mono=false){
     if(w>max||h>max)throw Error('Reference patch exceeds GPU texture limit.');
     const tex=g.createTexture();
     resources.push(()=>g.deleteTexture(tex));
     g.bindTexture(g.TEXTURE_2D,tex);
     g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.NEAREST);
     g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.NEAREST);
     g.texImage2D(g.TEXTURE_2D,0,mono?g.R32F:g.RGBA32F,w,h,0,mono?g.RED:g.RGBA,g.FLOAT,data);
     check();
     return tex;
   }
   function use(unit,location,tex){
     g.activeTexture(g.TEXTURE0+unit);
     g.bindTexture(g.TEXTURE_2D,tex);g.uniform1i(location,unit);
   }
   function target(...textures){
     const f=g.createFramebuffer();
     resources.push(()=>g.deleteFramebuffer(f));
     g.bindFramebuffer(g.FRAMEBUFFER,f);
     g.drawBuffers(textures.map((tex,i)=>{
       g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0+i,g.TEXTURE_2D,tex,0);
       return g.COLOR_ATTACHMENT0+i;
     }));
     if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)
       throw Error('Floating-point framebuffer unavailable.');
     return f;
   }
   async function fence(signal){
     const sync=g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE,0);
     if(!sync)throw Error('Reference GPU lost synchronization.');
     g.flush();
     try{
       for(let i=0;;i++){
         if(i<5)await tick();else await new Promise(resolve=>setTimeout(resolve,1));
         signal?.throwIfAborted();
         const status=g.clientWaitSync(sync,0,0);
         if(status===g.WAIT_FAILED||g.isContextLost())throw Error('Reference GPU synchronization failed.');
         if(status!==g.TIMEOUT_EXPIRED)break;
       }
       check();
     }finally{g.deleteSync(sync)}
   }
   function read(out,n,h,offset,channels,attachment,rgba){
     g.readBuffer(g.COLOR_ATTACHMENT0+attachment);
     g.readPixels(0,0,n,h,g.RGBA,g.FLOAT,rgba);
     check();
     for(let i=0,j=offset;i<n*h*4;i+=4){
       out[j++]=rgba[i];
       if(channels===3){out[j++]=rgba[i+1];out[j++]=rgba[i+2]}
     }
   }
   return {g,check,release,resources,program,texture,use,target,fence,read};
 }

 // Both paths sample the same biweight at the four quadrant centers of
 // each source cell. Cloud mass is integrated decadic density × µm².
 const cloudVertex=header+`
 layout(location=0) in vec4 cloud;
 layout(location=1) in float channel;
 uniform vec2 extent;
 uniform float stepUm,yOrigin;
 flat out vec3 centerR2;
 flat out vec3 strength;
 void main(){
   vec2 corner=vec2((gl_VertexID & 1)==0?-1.:1.,gl_VertexID<2?-1.:1.);
   // A conservative quad covers all samples regardless of raster edge rules.
   vec2 p=cloud.xy-vec2(0.,yOrigin)+corner*(cloud.z+stepUm);
   gl_Position=vec4(2.*p/extent-1.,0.,1.);
   centerR2=vec3(cloud.xy,cloud.z*cloud.z);
   strength=vec3(0.);
   strength[int(channel)]=cloud.w*(3./3.141592653589793)/centerR2.z;
 }`;
 const cloudFragment=`
 uniform float stepUm,yOrigin;
 flat in vec3 centerR2;
 flat in vec3 strength;
 out vec4 density;
 void main(){
   vec2 d=gl_FragCoord.xy*stepUm+vec2(0.,yOrigin)-centerR2.xy;
   float t=max(0.,1.-dot(d,d)/centerR2.z);
   density=vec4(strength*(t*t),0.);
 }`;
 const transmitFragment=`
 uniform sampler2D density;
 uniform mat3 direct;
 uniform vec3 base;
 layout(location=0) out vec4 dye;
 layout(location=1) out vec4 transmitted;
 void main(){
   ivec2 pos=2*ivec2(gl_FragCoord.xy);
   vec3 D=vec3(0.),T=vec3(0.);
   for(int y=0;y<2;y++)for(int x=0;x<2;x++){
     vec3 sampleD=texelFetch(density,pos+ivec2(x,y),0).rgb;
     D+=sampleD;
     T+=exp(-2.302585092994046*(base+direct*sampleD));
   }
   dye=vec4(.25*D,1.);
   transmitted=vec4(.25*T,1.);
 }`;

 async function projectGL({size:n,sideUm,clouds:c,stats},dye,transmission,{dev,report,signal}){
   const {g,resources,texture,target,program,use,fence,read}=dev;
   if(!g.getExtension('EXT_float_blend'))throw Error('32-bit floating-point blending unavailable.');
   const b=Math.min(n,Math.floor(1048576/n)),step=sideUm/(2*n);
   const density=texture(n*2,b*2),raw=target(density);
   const result=target(texture(n,b),texture(n,b));
   const rgba=new Float32Array(4*n*b);
   const vao=g.createVertexArray(),buf=g.createBuffer();
   resources.push(()=>g.deleteVertexArray(vao),()=>g.deleteBuffer(buf));
   g.bindVertexArray(vao);
   g.bindBuffer(g.ARRAY_BUFFER,buf);
   const packed=new Float32Array(5*131072);
   g.bufferData(g.ARRAY_BUFFER,packed.byteLength,g.STREAM_DRAW);
   for(let i=0;i<2;i++){
     g.enableVertexAttribArray(i);
     g.vertexAttribPointer(i,i===0?4:1,g.FLOAT,false,20,i*16);
     g.vertexAttribDivisor(i,1);
   }
   for(let row=0;row<n;row+=b){
     const h=Math.min(n-row,b),top=2*row*step,bottom=2*(row+h)*step;
     g.bindVertexArray(vao);
     g.bindFramebuffer(g.FRAMEBUFFER,raw);
     g.viewport(0,0,n*2,h*2);g.clearColor(0,0,0,0);g.clear(g.COLOR_BUFFER_BIT);
     g.enable(g.BLEND);g.blendFunc(g.ONE,g.ONE);
     const p=program(cloudFragment,cloudVertex);
     g.uniform2f(p('extent'),sideUm,bottom-top);
     g.uniform1f(p('stepUm'),step);g.uniform1f(p('yOrigin'),top);
     const count=c.x.length;
     for(let i=0;i<count;){
       let k=0,cost=0;
       // Bound queued fragment work for dense or highly magnified samples.
       while(i<count&&k<packed.length&&cost<64000000){
         const j=i++,r=c.radius[j],y=c.y[j];
         if(y+r<=top||y-r>=bottom)continue;
         packed[k++]=c.x[j];packed[k++]=y;packed[k++]=r;
         packed[k++]=c.mass[j];packed[k++]=c.channel[j];
         cost+=(2*r/step+3)**2;
       }
       if(k){
         g.bufferSubData(g.ARRAY_BUFFER,0,packed,0,k);
         g.drawArraysInstanced(g.TRIANGLE_STRIP,0,4,k/5);
         await fence(signal);
       }
       report('Accumulating overlapping dye clouds',(row+.84*h*i/count)/n*.95,i,count,'clouds');
     }
     g.disable(g.BLEND);g.bindVertexArray(null);
     g.bindFramebuffer(g.FRAMEBUFFER,result);
     g.viewport(0,0,n,h);
     const q=program(transmitFragment);
     use(0,q('density'),density);
     g.uniform3fv(q('base'),stats.baseRGB);g.uniformMatrix3fv(q('direct'),false,stats.direct);
     report('Integrating RGB transmission',(row+.85*h)/n*.95,row,n,'rows');
     g.drawArrays(g.TRIANGLES,0,3);
     await fence(signal);
     read(dye,n,h,3*n*row,3,0,rgba);
     read(transmission,n,h,3*n*row,3,1,rgba);
     report('Integrating RGB transmission',(row+h)/n*.95,row+h,n,'rows');
   }
 }

 async function projectCPU({size:n,sideUm,clouds:c,stats},dye,transmission,{report}){
   const b=Math.min(n,Math.floor(1048576/n)),step=sideUm/(2*n);
   const plane=new Float32Array(12*n*b),{baseRGB:base,direct:m}=stats;
   let start=performance.now();
   for(let row=0;row<n;row+=b){
     const h=Math.min(b,n-row);
     plane.fill(0);
     for(let i=0;i<c.x.length;i++){
       const x=c.x[i],y=c.y[i],r=c.radius[i],inv=1/(r*r),a=3/Math.PI*inv*c.mass[i];
       const x0=Math.max(0,Math.ceil((x-r)/step-.5)),x1=Math.min(2*n-1,Math.floor((x+r)/step-.5));
       const y0=Math.max(2*row,Math.ceil((y-r)/step-.5)),y1=Math.min(2*(row+h)-1,Math.floor((y+r)/step-.5));
       for(let v=y0;v<=y1;v++){
         const line=1-((v+.5)*step-y)**2*inv;
         for(let u=x0,j=3*((v-2*row)*2*n+x0)+c.channel[i];u<=x1;u++,j+=3){
           const t=line-((u+.5)*step-x)**2*inv;
           if(t>0)plane[j]+=a*t*t;
         }
       }
       if((i%128===0&&performance.now()-start>=12)||i+1===c.x.length){
         report('Accumulating overlapping dye clouds',(row+.84*h*(i+1)/c.x.length)/n*.95,i+1,c.x.length,'clouds');
         await tick();start=performance.now();
       }
     }
     report('Integrating RGB transmission',(row+.85*h)/n*.95,row,n,'rows');
     for(let v=0;v<h;v++){
       for(let u=0;u<n;u++){
         const id=3*((row+v)*n+u);
         for(let sy=0;sy<2;sy++)for(let sx=0;sx<2;sx++){
           const j=3*((2*v+sy)*2*n+2*u+sx);
           for(let k=0;k<3;k++){
             dye[id+k]+=.25*plane[j+k];
             transmission[id+k]+=.25*Math.exp(-Math.LN10*(base[k]+m[k]*plane[j]+m[k+3]*plane[j+1]+m[k+6]*plane[j+2]));
           }
         }
       }
       if(performance.now()-start>=12||v+1===h){
         report('Integrating RGB transmission',(row+.85*h+.15*(v+1))/n*.95,row+v+1,n,'rows');
         await tick();start=performance.now();
       }
     }
   }
 }

 function checkInput({size,sideUm}){
   if(!Number.isInteger(size)||size<1||size>4096||!Number.isFinite(sideUm)||sideUm<=0)
     throw Error('Invalid reference film patch.');
 }
 function project(result,options={}){
   checkInput(result);
   const {size,clouds,stats}=result;
   if(!clouds?.x||['y','radius','mass','channel'].some(key=>clouds[key]?.length!==clouds.x.length)||
     stats?.baseRGB?.length!==3||stats.direct?.length!==9)throw Error('Invalid dye cloud records.');
   return run(options,async task=>{
     task.report('Projecting developed dye clouds',0);
     const dye=new Float32Array(3*size*size),transmission=new Float32Array(dye.length);
     await (task.dev?projectGL:projectCPU)(result,dye,transmission,task);
     task.report('Measuring negative density',.95);
     let light=0,od=0,start=performance.now();
     for(let i=0;i<transmission.length;i++){
       const value=transmission[i];
       if(!(value>0)||!Number.isFinite(value))throw Error('Invalid computed film transmission.');
       light+=value;od-=Math.log10(value);
       if((i&65535)===65535&&performance.now()-start>=12){
         task.report('Measuring negative density',.95+.05*(i+1)/transmission.length,
           i+1,transmission.length,'band samples');
         await tick();start=performance.now();
       }
     }
     stats.meanDensity=od/transmission.length;
     stats.integratedDensity=-Math.log10(light/transmission.length);
     stats.baseDensity=(stats.baseRGB[0]+stats.baseRGB[1]+stats.baseRGB[2])/3;
     return {...result,dye,transmission};
   });
 }
 // Build the finite source × detector integrals with the scanner's native
 // double-precision quadrature. Fold reflected edges before GPU conversion.
 // Remember just one small table across a whole-frame run. It depends
 // only on the geometry and wavelengths and contains no image samples.
 let lastTable;
 async function detector({size,sideUm},n,channels,{dev:gl,report}){
   const key=[size,sideUm,n,channels,!!gl].join('/');
   if(lastTable?.key===key)return lastTable;
   const {weights,reach,mirror}=physicalScanner,step=sideUm/size,pixel=sideUm/n;
   const nm=channels===1?[550]:[650,550,450],rad=reach(step,pixel,nm[0]);
   const taps=Math.min(size,2*rad+1);
   const first=new Int32Array(n),line=new Float64Array(2*rad+1),row=new Float64Array(taps);
   const coeff=gl?new Float32Array(n*taps*4):new Float64Array(n*taps*channels);
   let start=performance.now();
   for(let j=0;j<n;j++){
     const center=(j+.5)*size/n-.5,base=Math.floor(center);
     const origin=first[j]=Math.max(0,Math.min(size-taps,base-rad));
     if(gl)coeff[4*j*taps+3]=origin;
     for(let k=0;k<channels;k++){
       weights(line,0,1,rad,center-base,step,pixel,nm[k]);
       row.fill(0);
       for(let i=-rad;i<=rad;i++)row[mirror(base+i,size)-origin]+=line[i+rad];
       if(gl){
         for(let i=0;i<taps;i++)coeff[(j*taps+i)*4+k]=row[i];
       }else coeff.set(row,(j*channels+k)*taps);
     }
     if((j&15)===15&&performance.now()-start>=12){
       report('Integrating aperture and detector footprints',.1*(j+1)/n,j+1,n,'positions');
       await tick();start=performance.now();
     }
   }
   const table={key,first,coeff,taps};
   if(coeff.byteLength<=4194304)lastTable=table;
   return table;
 }

 const scanFragment=`
 uniform sampler2D film,coeff;
 uniform bool vertical;
 uniform int taps;
 out vec4 readout;
 void main(){
   ivec2 p=ivec2(gl_FragCoord.xy);
   int j=vertical?p.y:p.x;
   int first=int(texelFetch(coeff,ivec2(0,j),0).a);
   vec3 sum=vec3(0.);
   for(int k=0;k<taps;k++){
     ivec2 src=vertical?ivec2(p.x,first+k):ivec2(first+k,p.y);
     sum+=texelFetch(film,src,0).rgb*texelFetch(coeff,ivec2(k,j),0).rgb;
   }
   readout=vec4(sum,1.);
 }`;
 const scanLabel=['Integrating horizontal diffraction','Integrating vertical diffraction'];
 async function scanGL({transmission,size},out,n,channels,{coeff,taps},{dev,report,signal}){
   const {g,texture,program,target,use,read,fence}=dev;
   let raw=transmission;
   if(channels===3){
     raw=new Float32Array(4*size*size);
     for(let i=0,j=0;i<raw.length;i+=4){
       raw[i]=transmission[j++];raw[i+1]=transmission[j++];raw[i+2]=transmission[j++];
     }
   }
   const input=texture(size,size,raw,channels===1),lut=texture(taps,n,coeff);
   const tmp=texture(n,size),result=texture(n,n);
   const p=program(scanFragment);
   use(1,p('coeff'),lut);g.uniform1i(p('taps'),taps);
   // Limit the work between GPU fences on slow or shared devices.
   const rows=Math.max(1,Math.floor(64000000/(n*taps)));
   for(let axis=0;axis<2;axis++){
     target(axis?result:tmp);
     use(0,p('film'),axis?tmp:input);
     g.uniform1i(p('vertical'),axis);
     const height=axis?n:size;
     for(let y=0;y<height;y+=rows){
       report(scanLabel[axis],.1+.85*((axis?size:0)+y)/(size+n),y,height,'rows');
       g.viewport(0,y,n,Math.min(rows,height-y));
       g.drawArrays(g.TRIANGLES,0,3);
       await fence(signal);
     }
     report(scanLabel[axis],.1+.85*((axis?size:0)+height)/(size+n),height,height,'rows');
   }
   report('Reading optical detector',.95);
   read(out,n,n,0,channels,0,new Float32Array(4*n*n));
 }
 async function scanCPU({transmission,size},out,n,channels,{first,coeff,taps},{report}){
   // Transposed intermediate for contiguous CPU sweeps along both axes.
   const tmp=new Float32Array(size*n*channels);
   let start=performance.now();
   for(let axis=0;axis<2;axis++){
     const src=axis?tmp:transmission,dst=axis?out:tmp,height=axis?n:size;
     for(let j=0;j<n;j++){
       if(j===0||performance.now()-start>=12){
         report(scanLabel[axis],.1+.85*((axis?size:0)+height*j/n)/(size+n),j,n,axis?'rows':'columns');
         await tick();start=performance.now();
       }
       for(let k=0;k<channels;k++){
         const offset=(j*channels+k)*taps;
         for(let y=0;y<height;y++){
           let light=0;
           for(let i=0,p=(y*size+first[j])*channels+k;i<taps;i++,p+=channels)
             light+=coeff[offset+i]*src[p];
           dst[(j*height+y)*channels+k]=light;
         }
       }
     }
     report(scanLabel[axis],.1+.85*((axis?size:0)+height)/(size+n),n,n,axis?'rows':'columns');
   }
 }
 function scan(result,n=result.size,options={}){
   checkInput(result);
   const {transmission,size,sideUm,stats}=result,channels=transmission.length/(size*size);
   if((channels!==1&&channels!==3)||!Number.isInteger(n)||n<1||n>4096)
     throw Error('Invalid reference detector dimensions.');
   return run(options,async task=>{
     task.report('Integrating aperture and detector footprints',0);
     const table=await detector(result,n,channels,task),out=new Float32Array(n*n*channels);
     await (task.dev?scanGL:scanCPU)(result,out,n,channels,table,task);
     return {transmission:out,size:n,sideUm,stats};
   });
 }
 return Object.freeze({project,scan});
})();
