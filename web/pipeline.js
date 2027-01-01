// Silverroom • GPL-3.0-or-later. GPU full-frame simulation.
// Camera rows start at texture y=0. Flip only in the final display pass.
const stockList=[
 {name:'Daylight 400', band:'generic400', habit:1, density:4.8, sat:1.10, bal:[1.045,1,.94], hue:'#efaa54', desc:'Warm daylight · octahedral grain'},
 {name:'Fine 100', band:'finegrain100', habit:0, density:10.4, sat:1.04, bal:[1,1,1], hue:'#7dcbbb', desc:'Neutral daylight · tabular grain'},
 {name:'Night 800T', band:'remjetfree800', habit:2, density:2.1, sat:1.04, bal:[.79,1,1.28], hue:'#85aafa', desc:'Tungsten · reduced backing · cubic grain'},
 {name:'Silver 400', band:'generic400', habit:2, density:2.9, sat:0, bal:[1,1,1], mono:1,hue:'#d9d9d8',desc:'Panchromatic · cubic silver grain'}
];
// Keep the original four indices and their site geometry for archived frames.
for(const [i,st] of stockList.entries()){
  Object.assign(st,{id:['daylight400','fine100','night800t','silver400'][i],
    brand:'MobiCat',iso:[400,100,800,400][i],type:st.mono?'Black & white':'Color negative',
    process:st.mono?'Silver':'Color',grain:['Medium','Fine','Coarse','Classic'][i],
    evidence:'Original profile with one grain class. Choose a brand-inspired stock to explore three grain populations.',source:''});
}
stockList.push(...ASSETS.catalog);
// Unexposed storage at a constant temperature and internal RH. The rates are
// illustrative, not measured stock data. See AGING.md for units and limits.
function storageEffects(st,s){
 const years=s.age||0;
 const kelvin=(s.storageTemp??21)+273.15;
 const moisture=Math.exp(.019*((s.humidity??45)-45));
 const reaction=Math.exp(65000/8.314*(1/294.15-1/kelvin));
 const thermal=years*moisture*reaction;
 const speed=st.iso/400;
 // A common background dose continues even in cold storage. Susceptibility
 // rises with speed. This is independent of temperature-driven sensitivity loss.
 const background=.0014*years*speed**.79;
 const loss=thermal*(st.mono?.041:.074)*speed**.22;
 const chemical=.0028*thermal*speed**.32;
 const sensitivity=(st.mono?[1,1,1]:[1.14,1,.86]).map(k=>2**(-loss*k));
 const ageFog=(st.mono?[1,1,1]:[.88,1,1.18]).map(k=>background+chemical*k);
 return {sensitivity,ageFog};
}
const spectral=ASSETS.spectral;
function unpack(s){let b=atob(s),u=new Uint8Array(b.length);for(let i=0;i<u.length;i++)u[i]=b.charCodeAt(i);return u}
function makeWorker(code){
 const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
 const w=new Worker(url);URL.revokeObjectURL(url);return w;
}
// The exact 512-sample responses are baked from the worker's Rust tracer.
// No source pixels, thresholds, activation masks or bath state are baked.
const traced=Object.create(null);
async function readResponse(st){
 const baked=ASSETS.responses[st.model?st.id:'habit'+st.habit];
 const stream=new Blob([unpack(baked.curve)]).stream().pipeThrough(new DecompressionStream('gzip'));
 const columns=new Float32Array(await new Response(stream).arrayBuffer());
 if(columns.length!==2048)throw Error('Invalid film response');
 const response=new Float32Array(2048);
 for(let i=0;i<2048;i++)response[i]=columns[(i%4)*512+(i>>2)];
 return {gain:baked.gain,n:baked.n,depth:baked.depth,samples:baked.samples,response};
}
function calibration(st){
 return traced[st.id]??=readResponse(st).catch(e=>{delete traced[st.id];throw e});
}
// Fraction of finite packet fluctuations retained at the calibration aperture.
// The correction is stored inside the negative, independent of reader and zoom.
const packetWeights={tmax100:.195,tmax400:.184,trix400:.025};
function stockParams(s){
 const st=stockList[s.stock],m=st.model;
 return {fractions:m?.fractions||[0,0,0],popMass:m?.mass||[1,1,1],spread:m?.spread||0,
   diameters:m?.diameters||[1,1,1],clouds:s.emulsionVersion>=3&&st.id==='trix400'?m.clouds.map(x=>2.5*x):m?.clouds||[1,1,1],
   kinetics:m?.kinetics||[1,3.6,0],forward:m?.forward||[0,0,0],
   monoWeights:st.monoWeights||[.27,.63,.1],coating:m?s.coating/100:0,
   projection:m?Number(m.silver):Number(!!st.mono),slide:st.reversal?1:0,
   sizeFactor:.45+.55*s.grain/100,seed:s.seed};
}
// Normalized back reflection. Film-Sim's wavelength-dependent width shapes
// the core, Halide's wide return approximates scatter in the support.
function backing(field,sp,format){
 const {lin,w,h}=field;
 const out=new Float32Array(w*h*3),data=new Float32Array(w*h);
 for(let c=0;c<3;c++){
   for(let i=0;i<w*h;i++)data[i]=lin[3*i+c];
   const px=Math.max(w,h)/(format*1000);
   const core=gblur(data,w,h,sp.scatter[c]*px);
   const halo=gblur(data,w,h,220*px),tail=gblur(data,w,h,660*px);
   for(let i=0;i<w*h;i++)out[i*3+c]=.4*core[i]+.6*(.65*halo[i]+.35*tail[i]);
 }
 return out;
}
const vert=`#version 300 es
out vec2 uv;
void main(){vec2 a=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=a;gl_Position=vec4(a*2.-1.,0.,1.);}`;
const frag=`#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
in vec2 uv;
out vec4 o;
uniform sampler2D img,halo,curve,latent,tank,cal,scan;
uniform sampler3D spectrum;
uniform mat3 direct,bounce,unmix;
uniform vec3 gain,monoWeights,fractions,popMass,diameters,clouds,kinetics,forward;
uniform float spread,pitch,coating,sizeFactor,projection,slide,solvent,interlayer;
uniform vec2 pixel;
uniform float count,seed,fog,mono,amount,stepSize,diffuse,stir,radius,cloud,mode,contrast,sat,offset,inspect;
uniform vec2 center,field;
vec3 light(vec2 p){
 vec3 exposed=gain*(direct*texture(img,p).rgb+amount*(bounce*texture(halo,p).rgb));
 return mono>0.?vec3(dot(exposed,monoWeights)):exposed;
}
`;
// A negative is a fixed lattice of jittered sites. One texel contains the
// developed flags of 16 individually exposed crystals per emulsion layer.
// Both the renderer and microscope use the same integer addresses, regardless
// of viewport, resolution, source size or scan order.
const geometry=ASSETS.rng.split('float rnd')[0]+`
uint key(ivec2 c, int k, int ch){
 uint tile=uint(c.x)+uint(c.y)*8192u;
 return h((tile*64u+uint(16*ch+k))^h(uint(seed)));
}
float random01(uint v){return float(h(v)>>8u)/16777216.;}
int species(uint id,ivec2 cell,int k,int ch){
 // Stratify each 16-site draw independently of the activation permutation.
 uint v=h(key(cell,7,ch)^0x03df8359u);
 uint j=uint(k)^(v>>24u);
 j=(j*(v|1u)+(v>>10u))&15u;
 j^=j>>1u;
 float u=(float(j)+random01(id^0x65a831cbu))/16.;
 return u<fractions.x?0:(u<fractions.x+fractions.y?1:2);
}
// Sum three centred uniforms for a bounded, approximately normal log-size.
float sizeRatio(uint id){
 uint r=h(id^0x28eb730au);
 float z=float((r&1023u)+((r>>10u)&1023u)+((r>>20u)&1023u));
 return exp(spread*((z+1.5)/512.-3.));
}
vec2 pointInCell(uint id,int k){
 vec2 jitter=(vec2(id&65535u,id>>16)+.5)/65536.;
 // Modelled stocks can have close neighbours anywhere in the cell.
 return spread>0.?jitter:(vec2(k&3,k>>2)+jitter)*.25;
}
`;
const exposeShader=frag.replace('out vec4 o;','layout(location=0) out highp uvec4 o;')+geometry+`
uniform vec2 grid;
uniform vec3 sensitivity,storageFog;
uniform float useTone,packetWeight;
uniform sampler2D toneGain;
// Low-frequency coating irregularity plus sparse, strongly scattering inclusions.
// Fixed material coordinates make changes of illumination independent of defects.
float structure(ivec2 c){
  return random01((uint(c.x)+8192u*uint(c.y))^h(uint(seed)^0xa08292b1u));
}
float mottling(ivec2 cell){
 vec2 x=vec2(cell)*pitch/92.;
 ivec2 a=ivec2(floor(x));
 vec2 f=smoothstep(vec2(0.),vec2(1.),fract(x));
 return mix(mix(structure(a),structure(a+ivec2(1,0)),f.x),
            mix(structure(a+ivec2(0,1)),structure(a+ivec2(1)),f.x),f.y)-.5;
}
void main(){
 ivec2 cell=ivec2(gl_FragCoord.xy);
 uvec3 flags=uvec3(0u);
 float coat=spread>0.?coating*mottling(cell):0.;
 float coatGain=(packetWeight<1.?.095:.19)*coat;
 float activated=0.;
 // The conditional fgrain response is sampled ONCE per site.
 // No stochastic draws are made by the scanner.
 for(int ch=0;ch<3;ch++){
   if(ch>0 && mono>.5)break;
   uint mask=0u;
   for(int k=0;k<16;k++){
     uint id=key(cell,k,ch);
     vec2 at=(vec2(cell)+pointInCell(id,k))/grid;
     float relative=1.,fogAt=fog;
     int group=0;
     if(spread>0.){
       group=1+species(id,cell,k,ch);
       float z=random01(id^0x5de78b7au);
       float r=sizeRatio(id);
       // Effective small-angle scatter. Use one persistent displaced ray per
       // site to integrate the angular spread across the emulsion.
       uint ray=h(id^0xe199e17bu);
       vec2 v=(vec2(ray&65535u,ray>>16u)+.5)/65536.;
       float phi=v.y*6.2831853;
       float scatter=sqrt(-2.*log(v.x))*forward[ch]*sqrt(.24+1.52*z);
       float impurity=coating*pow(random01(id^0xd72b413bu),128.);
       vec2 displacement=scatter*(1.+.38*coat+17.*impurity)*vec2(cos(phi),sin(phi));
       at+=displacement/(pitch*grid);
       relative=r*r*exp2(coatGain-.95*impurity);
       fogAt=clamp(fog*(1.+.65*coat+6.*impurity),0.,.2);
     }
     float irradiance=light(at)[ch];
     float dose=irradiance*relative*sensitivity[ch];
     if(useTone>0.){
       // The neutral characteristic curve changes exposure probability at
       // each site, before its individual cross section and before development.
       float logDose=clamp((log2(max(irradiance*sensitivity[ch],exp2(-15.)))+15.)/21.,0.,1.);
       dose*=textureLod(toneGain,vec2((logDose*511.+.5)/512.,.5),0.)[ch];
     }
     float t=clamp((log2(max(dose,.00003052))+15.)/21.,0.,1.);
     float p=mix(fogAt,1.,textureLod(curve,vec2((t*511.+.5)/512.,.5),0.)[group]);
     // A keyed permutation assigns each of 16 sites one threshold stratum.
     // Jitter broadens the distribution without correlating repeated scans.
     uint perm=key(cell,13,ch)^0x51e32945u;
     uint rank=(uint(k)^(perm>>16u))&15u;
     rank=((rank*(perm|1u)+(perm>>8u))&15u);
     rank^=rank>>2u;
     float u=fract((float(rank)+float(h(id^0x3bd39e10u)>>8)/16777216.)/16.+
          (float(h(id^0xfb15b6d1u)>>8)/16777216.-.5)*cloud);
     // An independent, fixed threshold models the first storage fog event.
     // Older rolls retain previously fogged sites. A site develops only once.
     bool stored=storageFog[ch]>0. && random01(id^0x8e5b4011u)<storageFog[ch];
     if(stored||u<p){
       mask|=1u<<uint(k);
       if(packetWeight<1.){
         float r=sizeRatio(id);
         activated+=popMass[group-1]*r*r;
       }
     }
   }
   flags[ch]=mask;
 }
 if(mono>.5)flags=flags.rrr;
 // Mean cross section over the stock's entire population. Scale only the
 // silver represented by occupied sites. Empty sites remain empty.
 uint weight=0u;
 if(packetWeight<1. && activated>0.){
   float dose=light((vec2(cell)+.5)/grid).r*sensitivity.r*exp2(coatGain);
   float t=clamp((log2(max(dose,.00003052))+15.)/21.,0.,1.);
   float base=mix(fog,1.,storageFog.r);
   float expectation=16.*mix(base,1.,textureLod(curve,vec2((t*511.+.5)/512.,.5),0.).r);
   float scale=mix(expectation/activated,1.,packetWeight);
   weight=uint(clamp(round(scale*4096.),1.,65535.));
 }
 o=uvec4(flags,weight);
}`;
const packed=frag+geometry+`
uniform highp usampler2D sites;
uniform vec2 grid;
float packetScale(ivec2 p){
 uint v=texelFetch(sites,p,0).a;
 return v==0u?1.:float(v)/4096.;
}
// SWAR population count for three packed uint16 layers on WebGL 2.
vec3 counts(ivec2 p){
 uvec3 a=texelFetch(sites,p,0).rgb;
 if(spread>0.){
   vec3 sum=vec3(0.);
   for(int ch=0;ch<3;ch++){
     if(ch>0 && mono>.5)break;
     for(int k=0;k<16;k++){
       if((a[ch]&(1u<<uint(k)))==0u)continue;
       uint id=key(p,k,ch);
       float r=sizeRatio(id);
       sum[ch]+=popMass[species(id,p,k,ch)]*r*r;
     }
   }
   return mono>.5?sum.rrr*packetScale(p):sum;
 }
 a-=((a>>1u)&0x5555u);
 a=(a&0x3333u)+((a>>2u)&0x3333u);
 a=(a+(a>>4u))&0x0f0fu;
 return vec3((a+(a>>8u))&31u);
}
`;
const countShader=packed+`
void main(){
 ivec2 q=ivec2(gl_FragCoord.xy)*2;
 vec3 n=counts(q)+counts(q+ivec2(0,1))+counts(q+ivec2(1,0))+counts(q+ivec2(1,1));
 o=vec4(n/64.,1.);
}`;

// Port of Filmulator develop.cpp. State = three grain radii plus common bath
// concentration. Reconstruct remaining silver salt from integrated r^2 dr.
// A normalized eight-direction stencil diffuses the developer between steps.
const chemistryShader=frag+`
void main(){
 vec3 a=texture(latent,uv).rgb;
 vec4 old=texture(tank,uv);
 vec2 h=pixel*radius;
 float neighbours=0.;
 for(int i=0;i<8;i++){
   float t=float(i)*.78539816+offset;
   neighbours+=texture(tank,uv+h*vec2(cos(t),sin(t))).a;
 }
 float bath=mix(old.a,neighbours*.125,diffuse);
 bath=mix(bath,1.,stir);
 vec3 r=old.rgb;
 vec3 salt=max(vec3(0.),1.-.42*a*(r*r*r-.027));
 // Higher local conversion releases more restrainer. The diffusion
 // stencil still transports the common developer between adjacent cells.
 vec3 released=max(vec3(0.),1.-salt);
 vec3 dr=stepSize*kinetics.x*bath*salt/(1.+kinetics.z*released);
 // Effective edge inhibition and dye-forming layer interaction. An active
 // neighbouring record can exhaust the developing agent locally.
 if(interlayer>0.){
   vec3 adjacent=.5*(released.gbr+released.brg);
   dr/=1.+interlayer*max(vec3(0.),adjacent-released);
 }
 if(abs(solvent)>.01){
   vec3 ring=(texture(latent,uv+pixel*vec2(1.,0.)).rgb+
              texture(latent,uv-pixel*vec2(1.,0.)).rgb+
              texture(latent,uv+pixel*vec2(0.,1.)).rgb+
              texture(latent,uv-pixel*vec2(0.,1.)).rgb)*.25;
   dr*=1.+solvent*clamp(.53*(ring-a),vec3(-.2),vec3(.2));
 }
 vec3 volume=dr*r*r*a;
 o=vec4(r+dr,max(0.,bath-kinetics.y*dot(volume,vec3(.3333333))));
}`;
// An integrated cell carries exactly the total optical mass of its active
// sites. Its mip chain is an acceleration structure, never a new exposure.
const densityShader=packed+`
void main(){
 ivec2 c=ivec2(gl_FragCoord.xy);
 vec4 fieldValue=texelFetch(tank,c/2,0);
 vec3 r=fieldValue.rgb;
 o=vec4(counts(c)*r*r*(2.46/16.),fieldValue.a);
}`;
// The high-magnification scanner reconstructs the actual developed grains.
// Each radial kernel integrates to one. Aperture broadening conserves mass.
// Coordinates are measured in cells. Kernels can cross cell boundaries.
const rescanShader=packed+dyeCloud.glsl+`
uniform vec2 origin,span;
uniform float footprint,widthFactor,habit;
void main(){
 vec2 q=origin+uv*span;
 vec2 p=q/grid;
 vec4 integrated=textureLod(scan,p,max(0.,log2(footprint)));
 bool dyes=dyeParts>0.&&mode<2.;
 if(footprint>=1.2||mode==2.){
   if(dyes)integrated.rgb=dyeFormed(integrated).rgb;
   o=integrated;return;
 }
 vec3 sum=vec3(0.);
 ivec2 middle=ivec2(floor(q));
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    ivec2 cell=middle+ivec2(x,y);
    // Reflect at film edges to avoid a spurious clear line.
    ivec2 safe=clamp(cell,ivec2(0),ivec2(grid)-1);
    vec2 here=q-vec2(cell);
    if(cell.x!=safe.x)here.x=1.-here.x;
    if(cell.y!=safe.y)here.y=1.-here.y;
    vec2 nearEdge=here-clamp(here,0.,1.);
    if(dot(nearEdge,nearEdge)>.99)continue;
    uvec3 flags=texelFetch(sites,safe,0).rgb;
    vec3 growth=texelFetch(tank,safe/2,0).rgb;
    for(int ch=0;ch<3;ch++){
      if(ch>0 && mono>.5)break;
      uint bits=flags[ch];
      if(bits==0u)continue;
      float r=growth[ch];
      float support=widthFactor*(.67+.33*r);
      float w2=min(.96,support*support+footprint*footprint*.55);
      if(spread==0. && dot(nearEdge,nearEdge)>w2)continue;
      float density=0.;
      for(int k=0;k<16;k++){
        if((bits & (1u<<uint(k)))==0u)continue;
        uint id=key(safe,k,ch);
        vec2 d=here-pointInCell(id,k);
        float mass=1.,extent2=w2;
        float coreWidth=.102+.069*float(h(id^0x28eb730au)>>8)/16777216.;
        if(spread>0.){
          int j=species(id,safe,k,ch);
          float ratio=sizeRatio(id);
          mass=popMass[j]*ratio*ratio;
          // The radial kernel has one-axis variance R^2/8.
          float R=2.82843*clouds[j]*sizeFactor*sqrt(ratio)*(.67+.33*r)/pitch;
          extent2=clamp(R*R+footprint*footprint*.55,.0001,.96);
          coreWidth=.5*diameters[j]*sizeFactor*ratio/pitch;
        }
        if(dyes){
          // The fast reader approximates footprint integration by matching
          // per-axis variance of the broadened compact profile.
          float R2=min(.96,dyeExtent(sizeFactor,pitch)+.70*footprint*footprint);
          vec4 profile=vec4(0.);
          for(int part=0;part<int(dyeParts);part+=4){
            vec4 d2=vec4(1.);
            for(int i=0;i<4;i++){
              int j=part+i;
              if(j>=int(dyeParts))break;
              vec2 v=here-dyePoint(id,k,j);
              d2[i]=dot(v,v)/R2;
            }
            profile+=dyeFalloff(d2);
          }
          density+=mass*dot(profile,vec4(1.))/(R2*dyeParts);
          continue;
        }
        float b=max(0.,1.-dot(d,d)/extent2);
        // Split the unit optical mass between diffuse dye and faceted
        // silver. The projected silver is independently oriented at each site.
        float mixCore=(projection>.5 || mode==3.)?.93:.16;
        mixCore*=1.-smoothstep(.06,.65,footprint);
        coreWidth*=.67+.33*r;
        if(spread>0.)coreWidth=min(.42,sqrt(coreWidth*coreWidth+.20*footprint*footprint));
        float angle=6.2831853*float(h(id^0x5de78b7au)>>8)/16777216.;
        vec2 axis=vec2(cos(angle),sin(angle));
        // Orthographic faceted silhouette. Clip opposite corners and
        // stretch along a local axis, preserving the footprint's area.
        uint facets=h(id^0x86f00231u);
        float stretch=.72+.56*float(facets&65535u)/65536.;
        float cut=(habit<.5?.82:habit<1.5?.6:.08)+.52*float(facets>>16)/65536.;
        vec2 local=vec2(dot(d,axis)/stretch,dot(d,vec2(-axis.y,axis.x))*stretch);
        float dist=max(max(abs(local.x),abs(local.y)),abs(local.x+local.y)/(2.-cut));
        float area=4.-cut*cut;
        float edge=spread>0.?min(.42*coreWidth,.002+footprint*.48):.008+footprint*.48;
        float core=1.-smoothstep(coreWidth-edge,coreWidth+edge,dist);
        if(spread>0.)density+=mass*mix(b*b/extent2,core*3.14159265/(3.*area*coreWidth*coreWidth),mixCore);
        else density+=mix(b*b,core*3.14159265*w2/(3.*area*coreWidth*coreWidth),mixCore);
      }
      if(spread>0.&&mono>.5)density*=packetScale(safe);
      sum[ch]+=density*r*r*(2.46*3./(16.*3.14159265))/(spread>0.?1.:w2);
    }
 }
 if(mono>.5)sum=sum.rrr;
 o=vec4(mix(sum,integrated.rgb,smoothstep(.48,1.2,footprint)),integrated.a);
 if(dyes)o.rgb=dyeFormed(o).rgb;
}`;

const printShader=frag+`
uniform float selectedLayer;
vec3 encode(vec3 a){return mix(12.92*a,1.055*pow(max(vec3(0.),a),vec3(1./2.4))-.055,step(vec3(.0031308),a));}
float at(float x){return (.5+1023.*clamp(x/4.,0.,1.))/1024.;}
void main(){
 vec4 state=texture(scan,uv);
 vec3 d=min(vec3(4.),state.rgb);
 if(mode==3.){
    float silver=exp(-1.1*(selectedLayer<0.?dot(d,vec3(.3333333)):d[int(selectedLayer)]));
    o=vec4(mix(vec3(.065,.064,.06),vec3(.96,.916,.83),silver),1.);return;
 }
 vec3 optical=mono>0.?d+.07:texture(spectrum,(d*8.+.5)/33.).rgb;
 if(mode==1. && slide<.5){o=vec4(encode(exp(-2.30258509*optical)),1.);return;}
 if(mode==2.){
   float c=clamp(state.a,0.,1.);
   vec3 v=mix(vec3(.125,.081,.071),vec3(.94,.485,.19),smoothstep(.1,.75,c));
   o=vec4(mix(v,vec3(.99,.953,.803),smoothstep(.75,1.,c)),1.);return;
 }
 vec3 est=mono>0.?d:vec3(texture(cal,vec2(at(optical.r),.5)).r,
       texture(cal,vec2(at(optical.g),.5)).g,texture(cal,vec2(at(optical.b),.5)).b);
 if(mono<.5)est=mix(est,unmix*est,.80);
 vec3 rgb=vec3(texture(cal,vec2(at(est.r),.5)).a,texture(cal,vec2(at(est.g),.5)).a,texture(cal,vec2(at(est.b),.5)).a);
 // Reversal view is the positive transparency under a fixed illuminant.
 // Projected print controls are downstream of the slide.
 if(slide>.5){
   // A complementary dye-density curve models the second development. A
   // clear-support spectral scan returns positive transmission, not orange base.
   vec3 trans=mix(rgb/12.92,pow(max((rgb+.055)/1.055,vec3(0.)),vec3(2.4)),step(vec3(.04045),rgb));
   vec3 dye=clamp(-log(max(trans,vec3(.0001)))/2.30258509,0.,4.);
   vec3 od=texture(spectrum,(dye*8.+.5)/33.).rgb;
   vec3 corrected=vec3(texture(cal,vec2(at(od.r),.5)).r,
      texture(cal,vec2(at(od.g),.5)).g,texture(cal,vec2(at(od.b),.5)).b);
   rgb=encode(exp(-2.30258509*max(vec3(0.),mix(corrected,unmix*corrected,.76))));
   if(mode==1.){o=vec4(clamp(rgb,0.,1.),1.);return;}
 }
 rgb=mix(vec3(dot(rgb,vec3(.24,.68,.08))),rgb,sat);
 rgb=(rgb-.465)*contrast+.465+offset;
 o=vec4(clamp(rgb,0.,1.),1.);
}`;
const displayShader=frag+`
void main(){o=texture(scan,vec2(uv.x,1.-uv.y));}`;
// A fixed neutral sensitometric wedge defines the paper response. It stays
// fixed during changes to time, exposure, agitation, and scene composition.
function paper(response,fog,model,scanner,s){
 const [speed,cost,inhibit]=model?.kinetics||[1,3.6,0];
 const dev=(e)=>{
  const u=Math.max(0,Math.min(511,511*(Math.log2(e)+15)/21));
  const i=Math.floor(u),p=response[i*4]*(1-u+i)+response[Math.min(511,i+1)*4]*(u-i);
  const a=fog+(1-fog)*p;
  let r=.3,b=1;
  for(let j=0;j<10;j++){
   b+=(1-b)*.065;
   const released=.42*a*(r**3-.027);
   const dr=.079*speed*b*Math.max(0,1-released)/(1+inhibit*released);
   b=Math.max(0,b-cost*dr*r*r*a);r+=dr;
  }
  const demand=a*r*r*2.46;
  return s&&dyeCloud.enabled(s)?dyeCloud.couple(demand):demand;
 };
 const points=[.00004,.003,.012,.04,.18,.48,1,2.4,10].map(dev);
 if(model)for(let i=1;i<points.length;i++)points[i]=Math.max(points[i-1]+.0001,points[i]);
 const values=[.019,.043,.096,.202,.468,.734,.907,.979,1.];
 // Monotone cubic interpolation with flat ends at the toe and shoulder.
 const slopes=points.map((x,i)=>i&&i<points.length-1?(values[i+1]-values[i-1])/(points[i+1]-points[i-1]):0);
 const lut=new Float32Array(4096),T=scanner.neutral;
 for(let i=0;i<1024;i++){
   const d=4*i/1023;
   for(let k=0;k<3;k++){
     let j=1;while(j<255&&T[j][k]<d)j++;
     lut[i*4+k]=4/255*(j-1+Math.max(0,Math.min(1,(d-T[j-1][k])/(T[j][k]-T[j-1][k]))));
   }
   let j=0;while(j<points.length-2&&points[j+1]<d)j++;
   const width=points[j+1]-points[j],t=Math.max(0,Math.min(1,(d-points[j])/width));
   lut[i*4+3]=values[j]+(values[j+1]-values[j])*t*t*(3-2*t)
       +t*(1-t)*width*((1-t)*slopes[j]-t*slopes[j+1]);
 }
 return lut;
}
// Piecewise-linear log-dose calibration. The end correction stays fixed
// outside the tested interval. Stock balance is already included in light().
function doseTable(st){
 const table=new Float32Array(512*3).fill(1);
 if(!st.tone)return table;
 const {stops,offsets}=st.tone;
 for(let c=0;c<3;c++){
   const middle=Math.log2(.18*(st.mono?1:st.bal[c]));
   for(let i=0;i<512;i++){
     const ev=-15+21*i/511-middle;
     let j=1;
     while(j<stops.length-1&&ev>stops[j])j++;
     const t=Math.max(0,Math.min(1,(ev-stops[j-1])/(stops[j]-stops[j-1])));
     table[3*i+c]=2**(offsets[j-1]*(1-t)+offsets[j]*t);
   }
 }
 return table;
}
class Lab {
 constructor(canvas){
   this.canvas=canvas;
   const g=this.g=canvas.getContext('webgl2',{preserveDrawingBuffer:true,alpha:false,antialias:false,depth:false});
   if(!g||!g.getExtension('EXT_color_buffer_float'))throw Error('Enable hardware acceleration in Chrome or Edge. WebGL 2 and float render targets are required.');
   g.bindVertexArray(g.createVertexArray());g.disable(g.DITHER);
   this.fbo=g.createFramebuffer();this.tex={};this.cache={};
   // Specialize the original one-population kernel to keep its arithmetic
   // and avoid per-grain model branches when inspecting existing negatives.
   const classic=rescanShader.replace('uniform float spread,','const float spread=0.; uniform float ');
   // Submit all links first. Avoid serializing every shader on a status read.
   const vs=g.createShader(g.VERTEX_SHADER);
   g.shaderSource(vs,vert);g.compileShader(vs);
   this.programs=[exposeShader,chemistryShader,densityShader,printShader,displayShader,countShader,rescanShader,classic,lensShader,lensReduceShader,frag+enlarger.glsl].map(source=>{
     const p=g.createProgram(),fs=g.createShader(g.FRAGMENT_SHADER);
     g.shaderSource(fs,source);g.compileShader(fs);
     g.attachShader(p,vs);g.attachShader(p,fs);g.linkProgram(p);g.deleteShader(fs);
     return p;
   }).map(p=>{
     if(!g.getProgramParameter(p,g.LINK_STATUS))throw Error(g.getProgramInfoLog(p));
     const count=g.getProgramParameter(p,g.ACTIVE_UNIFORMS);
     let u={};for(let i=0;i<count;i++){
       let name=g.getActiveUniform(p,i).name;u[name]=g.getUniformLocation(p,name);
     }
     return {p,u};
   });
   g.deleteShader(vs);
   this.alloc('spectrum',33,33,new Uint16Array(unpack(spectral.volume).buffer),33);
   this.alloc('clear',33,33,new Uint16Array(unpack(spectral.clear.volume).buffer),33);

 }
 alloc(name,w,h,data=null,depth=0){
   const g=this.g,t=depth?g.TEXTURE_3D:g.TEXTURE_2D;
   if(this.tex[name])g.deleteTexture(this.tex[name]);
   const texture=g.createTexture();this.tex[name]=texture;
   g.activeTexture(g.TEXTURE0);g.bindTexture(t,texture);
   for(const k of [g.TEXTURE_MIN_FILTER,g.TEXTURE_MAG_FILTER])g.texParameteri(t,k,g.LINEAR);
   for(const k of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T,g.TEXTURE_WRAP_R])g.texParameteri(t,k,g.CLAMP_TO_EDGE);
   g.pixelStorei(g.UNPACK_ALIGNMENT,1);
   if(depth)g.texImage3D(t,0,g.RGB16F,w,h,depth,0,g.RGB,g.HALF_FLOAT,data);
   else{
     const rgb=data?.length===w*h*3;
     g.texImage2D(t,0,rgb?g.RGB16F:g.RGBA16F,w,h,0,rgb?g.RGB:g.RGBA,data instanceof Uint16Array?g.HALF_FLOAT:g.FLOAT,data);
   }
   if(g.getError()!==g.NO_ERROR)throw Error('GPU allocation failed. Try a smaller scan.');
 }
 target(name,w=this.w,h=this.h){
   let g=this.g;g.bindFramebuffer(g.FRAMEBUFFER,name?this.fbo:null);g.viewport(0,0,w,h);
   if(name){
    g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,this.tex[name],0);
    if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw Error('GPU framebuffer unavailable.');
   }
 }
 pass(id,out,inputs,params,w,h){
   this.target(out,w,h);
   const {p,u}=this.programs[id],g=this.g;g.useProgram(p);
   let i=0;
   for(const [key,loc] of Object.entries(u)){
     if(key in inputs){
       g.activeTexture(g.TEXTURE0+i);
       g.bindTexture(['spectrum','paperLight','paperColor'].includes(key)?g.TEXTURE_3D:g.TEXTURE_2D,this.tex[inputs[key]]);
       g.uniform1i(loc,i++);continue;
     }
     const v=params[key];
     if(v==null)throw Error('Missing shader parameter '+key);
     if(v.length===9)g.uniformMatrix3fv(loc,false,v);
     else if(v.length===3)g.uniform3fv(loc,v);
     else if(v.length===2)g.uniform2fv(loc,v);
     else g.uniform1f(loc,v);
   }
   g.drawArrays(g.TRIANGLES,0,3);
 }
 setSource({lin,w,h},field){
   this.frozen=false;
   this.sourceSize=Math.max(w,h);
   this.hp5Field={w,h,lin};
   this.releaseLens();
   this.alloc('img',w,h,lin);this.field=field;
   this.cache={};this.aspect=w/h;
 }
 releaseLens(){
   for(const k of ['lensAtlas','veil','optical','lensField']){
     if(this.tex[k])this.g.deleteTexture(this.tex[k]);
     delete this.tex[k];
   }
   this.lightField=null;
   delete this.cache.optical;
 }
 opticalInput(s){
   const key=s.lens?opticsModel.select(s):'direct';
   if(this.cache.optical===key)return key;
   if(!s.lens){
     this.releaseLens();
     this.imaging='img';this.lightField=this.field;
   }else{
     // The source image is a rectilinear angular field. Apply lens losses
     // and the spatially varying PSF once, before sampling any crystal.
     const table=opticsModel.bake(s,this.aspect),g=this.g;
     const {w,h}=this.field;
     this.alloc('lensAtlas',table.w,table.h,table.data);
     if(!this.tex.veil)this.alloc('veil',w,h,lensVeil(this.field));
     const side=clamp(this.sourceSize,1280,3840);
     const extent=[Math.min(1,this.aspect),Math.min(1,1/this.aspect)];
     const [ow,oh]=extent.map(q=>Math.max(1,Math.round(q*side)));
     this.alloc('optical',ow,oh);
     this.pass(8,'optical',{img:'img',lensAtlas:'lensAtlas',veil:'veil'},
        {frame:extent.map(q=>q*s.format),edge:table.edge},ow,oh);
     // The lower-resolution backing calculation must see the same
     // projected optical field, including focus, clipping and falloff.
     g.bindFramebuffer(g.FRAMEBUFFER,null);
     g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,this.tex.optical);
     g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR_MIPMAP_LINEAR);
     g.generateMipmap(g.TEXTURE_2D);
     if(!this.tex.lensField)this.alloc('lensField',w,h);
     this.pass(9,'lensField',{img:'optical'},{},w,h);
     const pixels=this.pixels('lensField',w,h),lin=new Float32Array(w*h*3);
     for(let i=0;i<w*h;i++)for(let c=0;c<3;c++)lin[3*i+c]=pixels[4*i+c];
     this.imaging='optical';this.lightField={w,h,lin};
   }
   this.cache.optical=key;return key;
 }
 allocateSites(w,h,data=null){
   const g=this.g;
   if(this.tex.sites)g.deleteTexture(this.tex.sites);
   this.nx=w;this.ny=h;
   g.activeTexture(g.TEXTURE0);
   g.bindTexture(g.TEXTURE_2D,this.tex.sites=g.createTexture());
   for(const k of [g.TEXTURE_MIN_FILTER,g.TEXTURE_MAG_FILTER])g.texParameteri(g.TEXTURE_2D,k,g.NEAREST);
   g.texImage2D(g.TEXTURE_2D,0,g.RGBA16UI,w,h,0,g.RGBA_INTEGER,g.UNSIGNED_SHORT,data);
   this.alloc('mass',w,h);
   this.alloc('bath',w/2,h/2);
   this.alloc('latent',w/2,h/2);
   this.alloc('temp',w/2,h/2);
 }
 setup(s,stats,report){
   if(this.frozen)return;
   const st=stockList[s.stock],sp=spectral.bands[st.band];
   const legacy=!(s.emulsionVersion>=2);
   const tone=legacy?st.legacyTone:st.tone;
   if(this.key!==s.stock||this.legacy!==legacy||this.toneRecord!==tone){
     this.legacy=legacy;this.toneRecord=tone;
     this.alloc('curve',512,1,stats.response);
     this.alloc('toneGain',512,1,doseTable({...st,tone}));
     this.paperTable=paper(stats.response,sp.fog,st.model,scannerFor(st),s);this.alloc('cal',1024,1,this.paperTable);this.key=s.stock;
   }
   const shape=st.band+'-'+s.format+'-'+this.opticalInput(s);
   if(this.cache.shape!==shape){
     report?.('Calculating backscatter','Light reflected by the film support');
     const h=this.lightField;
     this.alloc('halo',h.w,h.h,backing(h,sp,s.format));this.cache.shape=shape;
   }
   // Grid is fixed in film coordinates. Rendering resolution never enters here.
   const long=clamp(Math.round(3840*(st.density/4.8)**.27*(s.format/36)**.38*
      (2/(1+s.grain/100))**.85/16)*16,2048,5120);
   const w=Math.max(2,2*Math.round(long*Math.min(1,this.aspect)/2));
   const h=Math.max(2,2*Math.round(long*Math.min(1,1/this.aspect)/2));
   if(w!==this.nx||h!==this.ny)this.allocateSites(w,h);
   const temp=2**(s.warmth/200);
   const meter=st.model&&s.ei?st.iso/s.ei:1;
   const gain=st.bal.map((x,i)=>x*[temp,1,1/temp][i]*2**s.ev*meter);
   const {sensitivity,ageFog}=storageEffects(st,s);
   const params={...stockParams(s),pitch:s.format*1000/long,direct:s.emulsionVersion>=3?spectral.records[st.id].direct81:(!legacy&&sp.direct81)||sp.direct,bounce:sp.bounce,amount:s.halo/100,gain,mono:st.mono||0,
      useTone:tone&&s.toneVersion===1?1:0,
      packetWeight:s.emulsionVersion>=3?(packetWeights[st.id]??1):1,
      sensitivity,storageFog:ageFog.map(d=>-Math.expm1(-d)),
      seed:s.seed,cloud:(s.grain/100)**2*.19,fog:sp.fog,grid:[w,h]};
   const exposureKey=JSON.stringify([shape,s.stock,legacy,params]);
   const solvent=st.model?.silver?s.developer:0;
   const devKey=JSON.stringify([exposureKey,s.time,s.agitation,s.diffusion,solvent]);
   this.pitch=s.format*1000/long;
   if(this.cache.exposure!==exposureKey){
     report?.('Exposing the preview',st.mono?'One silver record':'Three color records');
     this.pass(0,'sites',{img:this.imaging,halo:'halo',curve:'curve',toneGain:'toneGain'},params,w,h);
     this.pass(5,'latent',{sites:'sites'},params,w/2,h/2);
     this.cache.exposure=exposureKey;
     this.exposures=(this.exposures||0)+1;
   }
   if(this.cache.dev!==devKey){
     report?.('Developing the preview','10 diffusion passes · WebGL 2');
     let a='bath',b='temp',g=this.g;
     this.target(a,w/2,h/2);g.clearColor(.3,.3,.3,1);g.clear(g.COLOR_BUFFER_BIT);
     for(let i=0;i<10;i++){
       this.pass(1,b,{tank:a,latent:'latent'},{kinetics:params.kinetics,solvent,
         interlayer:st.model&&!st.mono?(st.reversal?.48:st.process==='ECN-2'?.22:.32):0,
         pixel:[2/w,2/h],stepSize:.079*s.time/8,
         diffuse:s.diffusion*.0078*(1.+.14*solvent),stir:s.agitation*.0013,
         radius:Math.max(.5,135/(2*this.pitch))*[.64,1.1,.82,1.45][i%4]*Math.sqrt(s.time/8),offset:i*2.4},w/2,h/2);
       [a,b]=[b,a];
     }
     this.index(s);this.cache.dev=devKey;
   }
 }
 index(s){
   physicalScanner.reset(this);
   const g=this.g;
   this.pass(2,'mass',{sites:'sites',tank:'bath'},{...stockParams(s),mono:stockList[s.stock].mono||0},this.nx,this.ny);
   g.bindFramebuffer(g.FRAMEBUFFER,null);g.activeTexture(g.TEXTURE0);
   g.bindTexture(g.TEXTURE_2D,this.tex.mass);
   g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR_MIPMAP_LINEAR);
   g.generateMipmap(g.TEXTURE_2D);
   this.revisions=(this.revisions||0)+1;
   this.check();
 }
 check(){
   const g=this.g;
   if(g.isContextLost()||g.getError()!==g.NO_ERROR)throw Error('GPU render failed. Reload the page and try a smaller scan.');
 }
 // Keep a completed preview while exporting a separate scan. This avoids
 // re-integrating the entire film a second time to redisplay the same view.
 holdPreview(){
   const {w,h,tex,g}=this,{resolved,output}=tex;
   if(!output||!resolved||w*h>4e6)return null;
   delete tex.output;delete tex.resolved;
   this.w=this.h=0;
   return ()=>{
     if(tex.output)g.deleteTexture(tex.output);
     if(tex.resolved)g.deleteTexture(tex.resolved);
     tex.output=output;tex.resolved=resolved;
     this.canvas.width=this.w=w;this.canvas.height=this.h=h;
     this.pass(4,null,{scan:'output'},{},w,h);
     this.check();
   };
 }
 scan(s,view,rect,w,h,progress=null){
   const st=stockList[s.stock],grid=[this.nx,this.ny];
   const origin=[rect[0]*this.nx,rect[1]*this.ny],span=[rect[2]*this.nx,rect[3]*this.ny];
   const footprint=Math.max(span[0]/w,span[1]/h);
   if(this.w!==w||this.h!==h){
     this.w=this.canvas.width=w;this.h=this.canvas.height=h;
     this.alloc('resolved',w,h);this.alloc('output',w,h);this.output='output';
   }
   if(s.physicalScan && view<2 && !st.reversal){
     const finish=()=>{
       this.pass(4,null,{scan:'output'},{},w,h);
       this.check();
     };
     if(progress)return physicalScanner.scanAsync(this,s,view,rect,w,h,progress).then(finish);
     physicalScanner.scan(this,s,view,rect,w,h);
     finish();return;
   }
   const mono=st.mono||0;
   const model=stockParams(s);
   const {count:dyeParts,stride:dyeStride}=dyeCloud.enabled(s)?dyeCloud.plan(s,this.pitch,model):{count:0,stride:0};
   this.pass(st.model?6:7,'resolved',{scan:'mass',tank:'bath',sites:'sites'},
      {...model,dyeParts,dyeStride,pitch:this.pitch,grid,origin,span,footprint,seed:s.seed,mono,mode:view,habit:st.habit,widthFactor:widthFor(s)},w,h);
   if(enlarger.active(s,view))enlarger.print(this,s,w,h);
   else this.pass(3,'output',{scan:'resolved',cal:'cal',spectrum:scannerFor(st)===spectral?'spectrum':'clear'},
     {mode:view,mono,slide:st.reversal?1:0,selectedLayer:mono?-1:(this.layer??-1),unmix:scannerFor(st).inverse,contrast:s.contrast/100*(st.gamma||1),
       sat:st.sat*s.color/100,offset:s.lift*.003},w,h);
   this.pass(4,null,{scan:'output'},{},w,h);
   this.check();
 }
 pixels(name,w,h,x=0,y=0){
   const g=this.g;this.target(name,w,h);
   const dest=new Float32Array(w*h*4);g.readPixels(x,y,w,h,g.RGBA,g.FLOAT,dest);
   this.check();return dest;
 }
 flags(x,y,w,h){
   const g=this.g;this.target('sites',this.nx,this.ny);
   const short=g.getParameter(g.IMPLEMENTATION_COLOR_READ_TYPE)===g.UNSIGNED_SHORT;
   const a=short?new Uint16Array(w*h*4):new Uint32Array(w*h*4);
   g.readPixels(x,y,w,h,g.RGBA_INTEGER,short?g.UNSIGNED_SHORT:g.UNSIGNED_INT,a);
   this.check();return short?a:new Uint16Array(a);
 }
 restore(meta,flags,bath){
   this.frozen=true;this.hp5Field=null;
   this.aspect=meta.width/meta.height;
   this.releaseLens();
   this.allocateSites(meta.nx,meta.ny,flags);
   this.alloc('bath',meta.nx/2,meta.ny/2,bath);
   this.pitch=meta.settings.format*1000/Math.max(meta.nx,meta.ny);
   this.index(meta.settings);this.cache={};
 }
 // Read the very same masks and development field sampled by rescanShader.
 inspect(x,y,channel,s,side){
   if(stockList[s.stock].mono)channel=0;
   const w=this.nx,h=this.ny,field=side/this.pitch;
   const ox=clamp(x*w-field/2,0,Math.max(0,w-field)),oy=clamp(y*h-field/2,0,Math.max(0,h-field));
   const x0=Math.floor(ox),y0=Math.floor(oy),x1=Math.min(w,Math.ceil(ox+field)),y1=Math.min(h,Math.ceil(oy+field));
   const bits=this.flags(x0,y0,x1-x0,y1-y0);
   const ax=x0>>1,ay=y0>>1,bw=Math.ceil(x1/2)-ax,bh=Math.ceil(y1/2)-ay;
   const bath=this.pixels('bath',bw,bh,ax,ay);
   const st=stockList[s.stock],depth=st.model?.depth||[8,12.5,14][st.habit];
   let grains=[],n=0;
   for(let j=y0;j<y1;j++)for(let i=x0;i<x1;i++){
     const mask=bits[((j-y0)*(x1-x0)+i-x0)*4+channel];
     const growth=bath[(((j>>1)-ay)*bw+(i>>1)-ax)*4+channel];
     for(let k=0;k<16;k++){
       let id=siteId(i,j,k,channel,s.seed),f=siteXY(id,k,st.model),px=i+f[0]-ox,py=j+f[1]-oy;
       if(px<0||py<0||px>=field||py>=field)continue;
       const on=(mask>>k)&1;n+=on;
       const info=properties(st,s,id,this.pitch,channel,i,j,k);
       const weight=bits[((j-y0)*(x1-x0)+i-x0)*4+3];
       if(weight&&st.mono)info.mass*=weight/4096;
       grains.push({...info,id,x:px/field,y:py/field,z:hash(id^0x5de78b7a)/4294967296*depth,
        on,growth,cell:[i,j,k],r:widthFor(s)*(.67+.33*growth)/field});
     }
   }
   return {grains,active:n,depth,side,channel,rect:[ox/w,oy/h,field/w,field/h]};
 }
}
function scannerFor(st){return st.maskless||st.reversal?spectral.clear:spectral}
function widthFor(s){
 return ([.48,.54,.51,.33][s.stock]??.45)*clamp(1+(100-s.grain)*.0015,.78,1.15);
}
function hash(a){
 a^=a>>>16;a=Math.imul(a,0x7feb352d);a^=a>>>15;a=Math.imul(a,0x846ca68b);return (a^(a>>>16))>>>0;
}
function siteId(x,y,k,ch,seed){return hash(((x+y*8192)*64+16*ch+k)^hash(seed))}
function siteXY(id,k,model){
 const x=((id&65535)+.5)/65536,y=((id>>>16)+.5)/65536;
 return model?[x,y]:[((k&3)+x)/4,((k>>2)+y)/4];
}


// CPU twin of the deterministic per-site attributes used by the two GPU paths.
function properties(st,s,id,pitch,channel,x,y,k){
 const m=st.model;
 if(!m)return {};
 const rand=x=>(hash(id^x)>>>8)/16777216;
 const v=hash(siteId(x,y,7,channel,s.seed)^0x03df8359);
 let rank=(Math.imul(k^(v>>>24),v|1)+(v>>>10))&15;
 rank^=rank>>>1;
 const u=(rank+rand(0x65a831cb))/16,j=u<m.fractions[0]?0:u<m.fractions[0]+m.fractions[1]?1:2;
 const r=hash(id^0x28eb730a),z=((r&1023)+((r>>>10)&1023)+((r>>>20)&1023)+1.5)/512-3;
 const ratio=Math.exp(m.spread*z),scale=.45+.55*s.grain/100;
 const diameter=m.diameters[j]*ratio*scale;
 const impurity=s.coating/100*rand(0xd72b413b)**128;
 const ray=hash(id^0xe199e17b);
 const a=x*pitch/92,b=y*pitch/92,ix=Math.floor(a),iy=Math.floor(b);
 const ease=t=>t*t*(3-2*t),u0=ease(a-ix),u1=ease(b-iy);
 const noise=(i,j)=>(hash(((i+8192*j)>>>0)^hash(s.seed^0xa08292b1))>>>8)/16777216;
 const row=j=>noise(ix,j)*(1-u0)+noise(ix+1,j)*u0;
 const coat=s.coating/100*(row(iy)*(1-u1)+row(iy+1)*u1-.5);
 return {population:j,diameter,core:diameter/(2*pitch),impurity,
   mass:m.mass[j]*ratio*ratio,cloud:m.clouds[j]*scale*Math.sqrt(ratio)*(s.emulsionVersion>=3&&st.id==='trix400'?2.5:1),
   deflection:Math.sqrt(-2*Math.log(((ray&65535)+.5)/65536))*m.forward[channel]*
    Math.sqrt(.24+1.52*rand(0x5de78b7a))*(1+.38*coat+17*impurity)};
}
