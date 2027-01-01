// Fauxtonic Film • GPL-3.0-or-later
// Transmitted light through an incoherent, square-pupil, 1:1 copy relay.
// Integrate in film micrometres before subtracting the base or making a print.
// A thin f/8 lens at 1:1 has working f/16. The 3 passes illuminate the film
// successively with ideal narrow bands. Green only for neutral silver and XP2.
const physicalScanner=(()=>{
 const lines=[650,550,450],workingF=16,limit=5,phases=256;
 const firstZero=nm=>workingF*nm/1000;
 // Two antiderivatives of sinc² for double integration over finite source
 // cells and finite detector pixels. A truncation at a zero of the pupil PSF
 // removes distant tails; normalize by the retained energy, never image data.
 const samples=4096,last=limit*samples;
 const integral=new Float64Array(last+1),primitive=new Float64Array(last+1);
 for(let i=1;i<=last;i++){
   const z=Math.PI*(i-.5)/samples;
   integral[i]=integral[i-1]+(Math.sin(z)/z)**2/samples;
   primitive[i]=primitive[i-1]+(integral[i]+integral[i-1])/(2*samples);
 }
 function antiderivative(x){
   x=Math.abs(x);
   if(x>=limit)return primitive[last]+(x-limit)*integral[last];
   const j=Math.floor(x*samples),f=x*samples-j;
   return primitive[j]+(integral[j]+.5*f*(integral[j+1]-integral[j]))*f/samples;
 }
 // Distances and pixel widths are on the film, not in screen coordinates.
 // 'result' can be a strided spectral texture or one scalar row of weights.
 function weights(result,start,stride,radius,phase,step,detector,nm){
   const zero=firstZero(nm),a=step/zero,b=detector/zero;
   const wide=.5*(a+b),narrow=.5*(a-b);
   let total=0;
   for(let j=-radius,i=start;j<=radius;j++,i+=stride){
     const z=(j-phase)*a;
     const v=Math.abs(z)>=limit+wide?0:Math.max(0,
       antiderivative(z+wide)-antiderivative(z+narrow)-
       antiderivative(z-narrow)+antiderivative(z-wide));
     result[i]=v;total+=v;
   }
   if(!(total>0))throw Error('Invalid detector integration window.');
   for(let j=-radius,i=start;j<=radius;j++,i+=stride)result[i]/=total;
 }
 const reach=(step,pixel,nm)=>Math.ceil((limit*firstZero(nm)+.5*(step+pixel))/step);
 function mirror(i,n){
   i=((i%(2*n))+2*n)%(2*n);
   return i<n?i:2*n-i-1;
 }
 // One monochrome physical patch. The HP5 solver supplies projected linear
 // intensity including the film base and surfaces. No extra base is applied.
 function patch({transmission,size,sideUm},outputSize=size){
   if(!Number.isInteger(size)||size<1||!Number.isInteger(outputSize)||outputSize<1||
      !Number.isFinite(sideUm)||!(sideUm>0)||transmission.length!==size*size)
     throw Error('Invalid film patch.');
   const n=outputSize,step=sideUm/size,pixel=sideUm/n,rad=reach(step,pixel,550);
   const line=new Float64Array(2*rad+1),rows=[];
   for(let j=0;j<n;j++){
     const center=(j+.5)*size/n-.5,base=Math.floor(center);
     weights(line,0,1,rad,center-base,step,pixel,550);
     // At a crop boundary assume a reflected continuation of the film.
     const first=Math.max(0,base-rad),end=Math.min(size,base+rad+1);
     const coeff=new Float64Array(end-first);
     for(let k=-rad;k<=rad;k++)coeff[mirror(base+k,size)-first]+=line[k+rad];
     rows.push({first,coeff});
   }
   const tmp=new Float32Array(n*size),out=new Float32Array(n*n);
   // Store the intermediate transposed so both sweeps read consecutive values.
   for(let j=0;j<n;j++){
     const {first,coeff}=rows[j];
     for(let y=0;y<size;y++){
       let light=0;
       for(let k=0,i=y*size+first;k<coeff.length;k++)light+=coeff[k]*transmission[i+k];
       tmp[j*size+y]=light;
     }
   }
   for(let y=0;y<n;y++){
     const {first,coeff}=rows[y];
     for(let x=0;x<n;x++){
       let light=0;
       for(let k=0,i=x*size+first;k<coeff.length;k++)light+=coeff[k]*tmp[i+k];
       out[y*n+x]=light;
     }
   }
   return out;
 }
 function materials(st){
   // The spectral model stores Y/M/C. The site masks are C/M/Y.
   const table=(st.mono?spectral.clear:scannerFor(st)).samples;
   const indices=lines.map(nm=>table.wavelength.indexOf(st.mono?550:nm));
   if(indices.includes(-1))throw Error('Missing scanner wavelengths.');
   const gain=indices.map(i=>table.support[i]);
   // A traditional silver image is a neutral absorber. A chromogenic
   // monochrome profile uses the single neutral dye record from the model.
   const direct=st.mono?[1,0,0,0,1,0,0,0,1]:
      [2,1,0].flatMap(layer=>indices.map(i=>table.dyes[layer][i]));
   return {gain,direct};
 }
 // Standardize the *print* grade with a simulated 18% gray exposure
 // (print_reference.py). Finite-area transmission lowers apparent density
 // most for small, opaque silver clumps. Never modify the measured negative.
 const paperGrade={
   silver400:1.373,doublex:1.067,tmax100:1.053,tmax400:1.054,trix400:1.103,
   acros100ii:1.055,panf50:1.044,fp4plus:1.035,hp5plus:1.050,delta100:1.054,
   delta400:1.045,delta3200:1.065,ortho80:1.046,sfx200:1.069,xp2super:1.020,
   kentmere100:1.045,kentmere200:1.034,kentmere400:1.090,
   fomapan100:1.058,fomapan200:1.055,fomapan400:1.081
 };
 // Re-measured with print_reference.py after the v3 silver yield adjustment.
 // Keep the original paper grades for existing negatives and recipes.
 const silverGrade={tmax100:1.001,tmax400:1.000,trix400:1.006};
 function sources(dyes,grid){
   // Reproject the existing developed masks. The color projection only has
   // dye clouds. The mono projection only has its developed clumps. No lens
   // pass, resampling of site activation or silver cores in the color scan.
   const density=packed.replace('out vec4 o;',[
     'layout(location=0) out vec4 red;',
     'layout(location=1) out vec4 green;',
     'layout(location=2) out vec4 blue;'
   ].join('\n'))+(dyes?'\n#define C41\n'+dyeCloud.glsl:grid?'\n#define SILVER_GRID\nuniform float dyeStride;\n':'')+`
uniform vec2 rasterOrigin,cellStep;
uniform float widthFactor,countParts;
void main(){
 // Each fragment integrates a block of four film samples (2 columns, 2 rows).
 vec2 q=(rasterOrigin+2.*gl_FragCoord.xy)*cellStep;
 ivec2 lo=ivec2(floor(q-.5*cellStep))-1,hi=ivec2(floor(q+.5*cellStep))+1;
 vec4 dx=.5*cellStep.x*vec4(-1,1,-1,1),dy=.5*cellStep.y*vec4(-1,-1,1,1);
 vec4 deposit[3];deposit[0]=deposit[1]=deposit[2]=vec4(0.);
 for(int y=lo.y;y<=hi.y;y++)for(int x=lo.x;x<=hi.x;x++){
   ivec2 cell=ivec2(x,y);
   ivec2 wrapped=ivec2(mod(vec2(cell),2.*grid));
   ivec2 safe=min(wrapped,2*ivec2(grid)-1-wrapped);
   vec2 here=q-vec2(cell);
   vec2 nearest=max(vec2(0.),abs(here-.5)-.5-cellStep*.5);
   if(dot(nearest,nearest)>1.)continue;
   uvec3 flags=texelFetch(sites,safe,0).rgb;
   vec3 growth=texelFetch(tank,safe/2,0).rgb;
   for(int ch=0;ch<3;ch++){
     if(mono>.5&&ch>0)break;
     uint bits=flags[ch];
     if(bits==0u)continue;
     float r=growth[ch],scale=.67+.33*r;
     vec4 fieldMass=vec4(0.);
     for(int k=0;k<16;k++){
       if((bits & (1u<<uint(k)))==0u)continue;
       uint id=key(safe,k,ch);
       vec2 pt=pointInCell(id,k);
       if(wrapped.x!=safe.x)pt.x=1.-pt.x;
       if(wrapped.y!=safe.y)pt.y=1.-pt.y;
       vec2 delta=here-pt;
       float mass=1.,support=widthFactor*scale;
       if(spread>0.){
         int j=species(id,safe,k,ch);
         float ratio=sizeRatio(id);
         mass=popMass[j]*ratio*ratio;
         support=2.82842712*clouds[j]*sizeFactor*sqrt(ratio)*scale/pitch;
       }
       // This is the normalized compact mass kernel of the stored roll,
       // independent of output resolution. No synthetic RGB attenuation.
#ifdef C41
       float radius2=dyeExtent(sizeFactor,pitch);
#else
       float radius2=clamp(support*support,.0001,.96);
#endif
       if(dot(nearest,nearest)>radius2)continue;
       // A stored site represents a population, not one giant absorber.
       // Resolve the same fixed mass into volume samples. The first stays
       // on the stored site. Every sample shares its activation and growth.
       // No new exposure, hidden RGB texture or stochastic redraw occurs.
       vec4 profile=vec4(0.);
       for(int part=0;part<int(countParts);part++){
         if(part>0){
#ifdef C41
           vec2 p=dyePoint(id,k,part);
#else
           uint extra=h(id^(0xc8ba9e25u*uint(part)));
           vec2 p=pointInCell(extra,k);
#ifdef SILVER_GRID
           if(dyeStride>0.){
             vec2 offsets=vec2(1.,(id&1u)==0u?dyeStride:-dyeStride)/countParts;
             p=fract(pointInCell(id,k)+float(part)*offsets);
           }
#endif
#endif
           if(wrapped.x!=safe.x)p.x=1.-p.x;
           if(wrapped.y!=safe.y)p.y=1.-p.y;
           delta=here-p;
         }
         vec4 ax=dx+delta.x,ay=dy+delta.y;
#ifdef C41
         profile+=dyeFalloff((ax*ax+ay*ay)/radius2);
#else
         vec4 b=max(vec4(0.),1.-(ax*ax+ay*ay)/radius2);
         profile+=b*b;
#endif
       }
       fieldMass+=mass*profile/(radius2*countParts);
     }
     deposit[ch]+=fieldMass*(mono>.5?packetScale(safe):1.)*r*r*(2.46*3./(16.*3.14159265));
   }
 }
 // Oxidized developer competes for couplers within each color record.
#ifdef C41
 for(int j=0;j<3;j++)deposit[j]=dyeFormed(deposit[j]);
#endif
 // Decadic absorption at each illumination wavelength precedes integration.
 if(mono>.5){
   red=exp(-2.302585093*(gain.r+deposit[0]));
   green=blue=red;
 }else{
   red=exp(-2.302585093*(gain.r+direct[0].r*deposit[0]+direct[1].r*deposit[1]+direct[2].r*deposit[2]));
   green=exp(-2.302585093*(gain.g+direct[0].g*deposit[0]+direct[1].g*deposit[1]+direct[2].g*deposit[2]));
   blue=exp(-2.302585093*(gain.b+direct[0].b*deposit[0]+direct[1].b*deposit[1]+direct[2].b*deposit[2]));
 }
}`;
   const sweep=frag+`
uniform sampler2D kernel;
uniform float start,stepSample,windowSize;
vec3 tap(int index,float phase){
 return textureLod(kernel,vec2((float(index)+.5)/windowSize,(.5+phase*256.)/257.),0.).rgb;
}
`;
   const xPass=sweep+`
uniform sampler2D redTex,greenTex,blueTex;
void main(){
 float centerX=start+(gl_FragCoord.x-.5)*stepSample;
 int first=int(floor(centerX))-(int(windowSize)-1)/2;
 int row=int(gl_FragCoord.y),j=row>>1,offset=2*(row&1);
 float phase=fract(centerX);
 vec3 value=vec3(0.),sum=vec3(0.);
 for(int k=0;k<int(windowSize);k++){
   int x=first+k,lane=offset+(x&1);
   ivec2 at=ivec2(x>>1,j);
   vec3 T=vec3(texelFetch(redTex,at,0)[lane],texelFetch(greenTex,at,0)[lane],texelFetch(blueTex,at,0)[lane]);
   vec3 w=tap(k,phase);
   value+=w*T;sum+=w;
 }
 o=vec4(value/sum,1.);
}`;
   const yPass=sweep+`
void main(){
 float centerY=start+(gl_FragCoord.y-.5)*stepSample;
 int first=int(floor(centerY))-(int(windowSize)-1)/2;
 float phase=fract(centerY);
 vec3 value=vec3(0.),sum=vec3(0.);
 for(int k=0;k<int(windowSize);k++){
   vec3 T=texelFetch(scan,ivec2(int(gl_FragCoord.x),first+k),0).rgb;
   vec3 w=tap(k,phase);
   value+=w*T;sum+=w;
 }
 o=vec4(value/sum,1.);
}`;
   const output=frag+`
uniform float grade;
float paperValue(float d){
 return texture(cal,vec2((.5+1023.*clamp(d/4.,0.,1.))/1024.,.5)).a;
}
void main(){
 vec3 T=texelFetch(scan,ivec2(gl_FragCoord.xy),0).rgb;
 if(mode==1.){
   o=vec4(mix(12.92*T,1.055*pow(T,vec3(1./2.4))-.055,step(vec3(.0031308),T)),1.);
   return;
 }
 // Invert the same spectral absorption matrix used by the detector.
 // The existing paper curve is deliberately downstream of this measurement.
 vec3 density=-log(max(T,vec3(1.e-7)))/2.302585093-gain;
 vec3 d=inverse(direct)*density*grade;
 vec3 rgb=vec3(paperValue(d.r),paperValue(d.g),paperValue(d.b));
 rgb=mix(vec3(dot(rgb,vec3(.24,.68,.08))),rgb,sat);
 rgb=(rgb-.465)*contrast+.465+offset;
 o=vec4(clamp(rgb,0.,1.),1.);
}`;
   return [density,xPass,yPass,output];
 }
 function compile(lab,code){
   const g=lab.g,p=g.createProgram();
   for(const [type,src] of [[g.VERTEX_SHADER,vert],[g.FRAGMENT_SHADER,code]]){
     const shader=g.createShader(type);
     g.shaderSource(shader,src);g.compileShader(shader);
     if(!g.getShaderParameter(shader,g.COMPILE_STATUS)){
       const error=g.getShaderInfoLog(shader);g.deleteShader(shader);g.deleteProgram(p);
       throw Error(error);
     }
     g.attachShader(p,shader);g.deleteShader(shader);
   }
   g.linkProgram(p);
   if(!g.getProgramParameter(p,g.LINK_STATUS)){
     const error=g.getProgramInfoLog(p);g.deleteProgram(p);throw Error(error);
   }
   const u={};
   for(let i=0;i<g.getProgramParameter(p,g.ACTIVE_UNIFORMS);i++){
     const key=g.getActiveUniform(p,i).name;u[key]=g.getUniformLocation(p,key);
   }
   return lab.programs.push({p,u})-1;
 }
 // Emit tiles on a single global film lattice. The complete support of
 // both filters is present even at a tile border and in partial exports.
 // Immutable detector integrals depend only on the pixel footprint, not position,
 // seed, source pixels or the film's state of development. Reuse across frames.
 const detectorTables=new Map();
 function detectorTable(mono,step,pixel,rad){
   const id=[!!mono,step,pixel,rad].join('/');
   let samples=detectorTables.get(id);
   if(samples){detectorTables.delete(id);detectorTables.set(id,samples);return samples}
   const width=2*rad+1;
   samples=new Float32Array(width*(phases+1)*4);
   for(let j=0;j<=phases;j++)for(let c=0;c<3;c++)
     weights(samples,j*width*4+c,4,rad,j/phases,step,pixel,mono?550:lines[c]);
   let bytes=samples.byteLength;
   for(const table of detectorTables.values())bytes+=table.byteLength;
   const limit=4*1024*1024;
   if(samples.byteLength<=limit){
     while(bytes>limit||detectorTables.size>=8){
       const oldest=detectorTables.keys().next().value;
       bytes-=detectorTables.get(oldest).byteLength;detectorTables.delete(oldest);
     }
     detectorTables.set(id,samples);
   }
   return samples;
 }
 function axis(lab,key,mono,span,offset,count,step,budget){
   const pixel=span/count,rad=reach(step,pixel,mono?550:650),width=2*rad+1;
   const detectorStep=pixel/step,origin=(offset+.5*pixel)/step-.5;
   // Reserve the halo and at least a few detector pixels per tile. Dense
   // 4×5 material can be much more expensive per draw than a 35 mm frame.
   const tile=Math.min(1088,Math.max(budget,Math.ceil(2*rad+6+4*detectorStep)));
   const length=Math.min(count,tile,Math.floor((tile-2*rad-6)/detectorStep)+1);
   if(length<1)throw Error('Use a larger output resolution for this film format.');
   const extent=Math.ceil((length-1)*detectorStep)+2*rad+6;
   const samples=detectorTable(mono,step,pixel,rad);
   if(lab)lab.alloc(key,width,phases+1,samples);
   const chunks=[];
   for(let i=0;i<count;i+=length){
     const center=origin+i*detectorStep;
     const lower=Math.floor(center)-rad-2,n=Math.min(count-i,length);
     const cells=Math.ceil((n-1)*detectorStep)+2*rad+6;
     chunks.push({i,n,lower,cells,params:{start:center-lower,stepSample:detectorStep,windowSize:width}});
   }
   return {length,extent,chunks,samples,width};
 }
 const resources=new WeakMap();
 // Compile only the active density kernel. Reuse the same aperture and
 // paper passes when changing films or reopening a prior emulsion.
 function programs(lab,s){
   const dyes=dyeCloud.enabled(s);
   let entry=resources.get(lab);
   if(!entry){
     const [,x,y,paper]=sources(dyes);
     entry={shared:[x,y,paper].map(src=>compile(lab,src)),kernels:[]};
     resources.set(lab,entry);
   }
   const grid=!dyes&&s.emulsionVersion>=3&&packetWeights[stockList[s.stock].id]!==undefined;
   const id=entry.kernels[grid?2:Number(dyes)]??=compile(lab,sources(dyes,grid)[0]);
   return [id,...entry.shared];
 }
 function paperPass(lab,s,view,w,h){
   const st=stockList[s.stock];
   if(enlarger.active(s,view))enlarger.print(lab,s,w,h,materials(st));
   else lab.pass(programs(lab,s)[3],'output',{scan:'resolved',cal:'cal'},{
     ...materials(st),mode:view,grade:(s.emulsionVersion>=3&&silverGrade[st.id])||paperGrade[st.id]||1,contrast:s.contrast/100*(st.gamma||1),sat:st.sat*s.color/100,
     offset:s.lift*.003},w,h);
   lab.check();
 }
 function* render(lab,s,view,rect,w,h){
   const st=stockList[s.stock],mono=st.mono||0;
   if(st.reversal||view>1)throw Error('Select Print or Negative on a negative stock.');
   const [density,xPass,yPass]=programs(lab,s);
   const g=lab.g,optics=materials(st);
   const temp=['psX','psY','psRed','psGreen','psBlue','psRows','psTile'];
   const channels={redTex:'psRed',greenTex:'psGreen',blueTex:'psBlue'};
   try{
     const filmW=lab.pitch*lab.nx,filmH=lab.pitch*lab.ny;
     const step=[.5,1,2].includes(s.scannerStep)?s.scannerStep:2;
     // The catalog sets nominal number density per square micrometre.
     // Scaling each diameter by S scales the number at fixed coverage by 1/S².
     const model=stockParams(s);
     const {count:countParts,stride:dyeStride}=dyeCloud.plan(s,lab.pitch,model);
     const budget=Math.max(256,Math.floor(1088*Math.sqrt(64/countParts)));
     const ax=axis(lab,'psX',mono,filmW*rect[2],filmW*rect[0],w,step,budget);
     const ay=axis(lab,'psY',mono,filmH*rect[3],filmH*rect[1],h,step,budget);
     for(const tex of Object.values(channels))
       lab.alloc(tex,Math.ceil(ax.extent/2),Math.ceil(ay.extent/2));
     lab.alloc('psRows',ax.length,ay.extent);
     lab.alloc('psTile',ax.length,ay.length);
     const params={...model,...optics,mono,grid:[lab.nx,lab.ny],pitch:lab.pitch,
       cellStep:[step/lab.pitch,step/lab.pitch],widthFactor:widthFor(s),countParts,dyeStride,dyeParts:dyeCloud.enabled(s)?countParts:0};
     const total=ax.chunks.length*ay.chunks.length;
     let done=0;
     const a=g.COLOR_ATTACHMENT0,b=g.COLOR_ATTACHMENT1,c=g.COLOR_ATTACHMENT2;
     for(const y of ay.chunks)for(const x of ax.chunks){
       const rw=Math.ceil(x.cells/2),rh=Math.ceil(y.cells/2);
       lab.target('psRed',rw,rh);
       g.framebufferTexture2D(g.FRAMEBUFFER,b,g.TEXTURE_2D,lab.tex.psGreen,0);
       g.framebufferTexture2D(g.FRAMEBUFFER,c,g.TEXTURE_2D,lab.tex.psBlue,0);
       g.drawBuffers([a,b,c]);
       try{
         lab.pass(density,'psRed',{sites:'sites',tank:'bath'},
           {...params,rasterOrigin:[x.lower,y.lower]},rw,rh);
       }finally{
         g.drawBuffers([a]);
         g.framebufferTexture2D(g.FRAMEBUFFER,b,g.TEXTURE_2D,null,0);
         g.framebufferTexture2D(g.FRAMEBUFFER,c,g.TEXTURE_2D,null,0);
       }
       lab.pass(xPass,'psRows',{kernel:'psX',...channels},x.params,x.n,y.cells);
       lab.pass(yPass,'psTile',{kernel:'psY',scan:'psRows'},y.params,x.n,y.n);
       g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,lab.tex.resolved);
       g.copyTexSubImage2D(g.TEXTURE_2D,0,x.i,y.i,0,0,x.n,y.n);
       if(++done<total)yield {done,total,step};
     }
     paperPass(lab,s,view,w,h);
   }finally{
     for(const key of temp){
       if(lab.tex[key])g.deleteTexture(lab.tex[key]);
       delete lab.tex[key];
     }
   }
 }
 function scan(lab,s,view,rect,w,h){
   const it=render(lab,s,view,rect,w,h);
   while(!it.next().done){}
 }
 async function finishBatch(g){
   // A CPU timer alone does not bound queued GPU work. A fence lets the UI
   // service cancellation without submitting the entire scan in advance.
   const fence=g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE,0);
   if(!fence)throw Error('The scanner lost its GPU context.');
   g.flush();
   try{
     for(;;){
       await new Promise(resolve=>setTimeout(resolve,0));
       const status=g.clientWaitSync(fence,0,0);
       if(status===g.WAIT_FAILED)throw Error('Waiting for the scanner failed.');
       if(status!==g.TIMEOUT_EXPIRED)return;
     }
   }finally{g.deleteSync(fence)}
 }
 async function scanGL(lab,s,view,rect,w,h,progress){
   const count=dyeCloud.parts(s,lab.pitch,stockParams(s));
   let batch=Math.max(1,Math.min(16,Math.floor(256/count)));
   let submitted=0,tile,started=performance.now();
   progress?.(0);
   for(tile of render(lab,s,view,rect,w,h)){
     if(++submitted>=batch){
       await finishBatch(lab.g);
       const now=performance.now(),ms=now-started;
       if(ms<22)batch=Math.min(48,2*batch);
       if(ms>65)batch=Math.max(1,Math.floor(batch/2));
       started=now;
       // Throwing AbortError here also closes the generator and releases tiles.
       progress?.(tile.done/tile.total,tile);submitted=0;
     }
   }
   await finishBatch(lab.g);
   progress?.(1,tile?{...tile,done:tile.total}:{done:1,total:1});
 }
 // Cache only completed detector measurements, upstream of the print curve.
 // One small LRU per context. An exposure or bath revision retires every entry.
 const measured=new WeakMap();
 const budget=(navigator.deviceMemory<=4||navigator.maxTouchPoints>0?20:64)*1024*1024;
 function reset(lab){
   const cache=measured.get(lab);
   if(cache)for(const entry of cache.values())lab.g.deleteTexture(entry.tex);
   measured.delete(lab);
   opticalCompute.invalidate(lab);
 }
 function transfer(lab,src,dest,w,h){
   const g=lab.g;
   g.bindFramebuffer(g.FRAMEBUFFER,lab.fbo);
   g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,src,0);
   g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,dest);
   g.copyTexSubImage2D(g.TEXTURE_2D,0,0,0,0,0,w,h);
   lab.check();
 }
 function remember(lab,key,w,h,backend){
   const bytes=w*h*8,g=lab.g;
   if(bytes>budget)return;
   const cache=measured.get(lab)||new Map();
   measured.set(lab,cache);
   let free=budget;
   for(const v of cache.values())free-=v.bytes;
   while(bytes>free||cache.size>=5){
     const [k,v]=cache.entries().next().value;
     cache.delete(k);free+=v.bytes;g.deleteTexture(v.tex);
   }
   const tex=g.createTexture();
   if(!tex)return;
   try{
     g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,tex);
     g.texStorage2D(g.TEXTURE_2D,1,g.RGBA16F,w,h);
     if(g.getError()!==g.NO_ERROR){g.deleteTexture(tex);return}
     transfer(lab,lab.tex.resolved,tex,w,h);
     cache.set(key,{bytes,tex,backend});
   }catch(e){g.deleteTexture(tex);if(g.isContextLost())throw e}
 }
 async function scanAsync(lab,s,view,rect,w,h,progress){
   const key=JSON.stringify([lab.revisions,lab.nx,lab.ny,lab.pitch,s.stock,s.seed,s.grain,s.scannerStep??2,s.emulsionVersion,!!s.dyeReference,...rect,w,h]);
   const cache=measured.get(lab),entry=cache?.get(key);
   lab.opticalReason='';
   if(entry){
     cache.delete(key);cache.set(key,entry);
     lab.opticalBackend=entry.backend;
     lab.opticalCached=true;
     progress(0,{backend:entry.backend,cached:true});
     transfer(lab,entry.tex,lab.tex.resolved,w,h);
     paperPass(lab,s,view,w,h);
     progress(1,{backend:entry.backend,cached:true});
     return;
   }
   lab.opticalCached=false;
   let last=0;
   const report=(fraction,tile,backend)=>{
     lab.opticalBackend=backend;
     last=Math.max(fraction,last);
     progress(last,{...tile,backend});
   };
   const st=stockList[s.stock],model=stockParams(s);
   const parts=dyeCloud.parts(s,lab.pitch,model);
   const used=await opticalCompute.tryScan({lab,s,st,model,rect,w,h,parts,optics:materials(st),axis,
     progress:(f,info)=>report(f,info,'WebGPU')});
   if(used)paperPass(lab,s,view,w,h);
   else await scanGL(lab,s,view,rect,w,h,(f,info)=>report(f,info,'WebGL 2'));
   remember(lab,key,w,h,lab.opticalBackend);
 }
 return {patch,scan,scanAsync,weights,reach,mirror,reset};
})();
