// Fauxtonic Film. Independent spherical triplet designs, GPL-3.0-or-later.
// Coefficients are normalized to nominal focal length. See LENSES.md.
const lensList=[
 {name:'No lens',desc:'Direct exposure',elements:0,focal:0,maxAperture:0},
 {name:'Standard 50 mm',desc:'Balanced field · everyday scenes',elements:3,focal:50,maxAperture:2.8,
  z:[0,.15577486,.19796327,.22296327,.29227456,.36223375],
  r:[.38758014,1.11860726,-.86583632,.39017126,.97018179,-.57728736],
  clear:[.2391,.1709,.2023],entrance:.21343090,back:.81982165},
 {name:'Portrait 85 mm',desc:'Narrow field · smooth edges',elements:3,focal:85,maxAperture:2.8,
  z:[0,.07539835,.16436268,.18936268,.29664477,.34702609],
  r:[.43301714,-3.50314268,-.52705999,.45609842,-4.22561013,-.40791678],
  clear:[.2144,.1482,.1807],entrance:.19494173,back:.78096351},
 {name:'Wide 35 mm',desc:'Wide field · stronger corner character',elements:3,focal:35,maxAperture:2.8,
  z:[0,.07971873,.12678409,.15178409,.21665749,.33539797],
  r:[.35079833,1.05251246,-1.38015856,.37259399,1.10943236,-.68507152],
  clear:[.2394,.2038,.1911],entrance:.22128972,back:.87679837}
];
const opticsModel=(()=>{
 // Schott N-LAK8 / N-SF5 indices at the C, e and F lines, ordered RGB.
 const crown=[1.70897,1.71616,1.72222],flint=[1.66664,1.67763,1.68750];
 const lambda=[.6563,.5461,.4861]; // micrometers
 const bands=3,taps=24,steps=41;
 const select=(s)=>[s.lens,s.aperture??5.6,s.focus??0,s.dispersion??100,s.polish??100,s.format??36].join('/');
 function prescription(s,aspect=1.5){
   const model=lensList[s.lens],scale=(s.format??36)/36;
   const focal=model.focal*scale, aperture=s.aperture??5.6;
   const surfaces=model.z.map((q,j)=>{
     const ng=j%2?[1,1,1]:j===2?flint:crown;
     return {z:q*focal,radius:model.r[j]*focal,clear:model.clear[j>>1]*focal,
       n:ng[1],ior:ng.map(v=>ng[1]+(v-ng[1])*(s.dispersion??100)/100)};
   });
   return {focal,surfaces,aperture,pupil:focal/aperture,elements:model.elements,
     film:surfaces[5].z+focal*model.back+(s.focus??0)*.001,
     entrance:model.entrance*focal,edgeRadius:18*scale*Math.hypot(1,Math.min(aspect,1/aspect)),
     roughness:.010*(s.polish??100)/100};
 }
 // Field direction is (slope,0,1). Pupil coordinates are in millimeters.
 // Intersect each cap in its own vertex coordinates, using the nearer
 // vertex branch. The rational form avoids cancellation for shallow caps.
 function trace(lens,slope,px,py,c,path){
   let x=px-slope*lens.entrance,y=py,z=0;
   let dz=1/Math.sqrt(1+slope*slope),dx=slope*dz,dy=0;
   let n=1,through=1,surfaceVariance=0;
   for(const q of lens.surfaces){
     const k=1/q.radius,l=z-q.z;
     const a=k*(x*x+y*y+l*l)-2*l, b=dz-k*(x*dx+y*dy+l*dz);
     const disc=b*b-k*a;
     if(disc<=0)return null;
     const t=a/(b+Math.sqrt(disc));
     x+=dx*t;y+=dy*t;z+=dz*t;
     if(x*x+y*y>q.clear*q.clear)return null;
     if(path)path.push([z,x]);
     const nx=x*k,ny=y*k,nz=(z-q.z)*k-1;
     const incoming=-(nx*dx+ny*dy+nz*dz);
     const m=q.ior[c],eta=n/m,sin2=eta*eta*(1-incoming*incoming);
     if(incoming<=0||sin2>=1)return null;
     const outgoing=Math.sqrt(1-sin2);
     // Unpolarized Fresnel loss with an assumed 92% reduction in reflection.
     const rs=(n*incoming-m*outgoing)/(n*incoming+m*outgoing);
     const rp=(m*incoming-n*outgoing)/(m*incoming+n*outgoing);
     through*=1-.08*.5*(rs*rs+rp*rp);
     surfaceVariance+=(m*outgoing-n*incoming)**2;
     // Snell refraction with a forward traveling ray.
     const bend=eta*incoming-outgoing;
     dx=eta*dx+bend*nx;dy=eta*dy+bend*ny;dz=eta*dz+bend*nz;
     if(dz<=0)return null;
     n=m;
   }
   const t=(lens.film-z)/dz;
   if(!(t>0))return null;
   // Estimated fraction redistributed into a broad lobe by random surface
   // phase error, independent between the six air/glass interfaces.
   const veil=1-Math.exp(-surfaceVariance*(2*Math.PI*lens.roughness/lambda[c])**2);
   return {x:x+dx*t,y:y+dy*t,through,veil};
 }
 // Three equal-area annuli, with eight azimuthal sectors each. Four incident
 // rays per sector. The pupil is sampled consistently across field positions.
 const pupil=[];
 for(let k=0;k<taps;k++){
   const ring=k>>3,theta=(k%8+.5+ring*.33)*Math.PI/4;
   const samples=[];
   for(const u of [.25,.75])for(const v of [-.25,.25]){
     const r=Math.sqrt((ring+u)/3),a=theta+v*Math.PI/4;
     samples.push([r*Math.cos(a),r*Math.sin(a)]);
   }
   pupil.push(samples);
 }
 function field(lens,h,c){
   const slope=h/lens.focal,rad=lens.pupil*.5;
   const spots=[];
   let energy=0,mx=0,my=0,second=0,veil=0;
   // Gaussian central lobe with the approximate FWHM of the Airy disk.
   const sigma=.001*.437*lambda[c]*lens.aperture;
   for(const sector of pupil){
     let sx=0,sy=0,weight=0;
     for(const [u,v] of sector){
       const ray=trace(lens,slope,u*rad,v*rad,c);
       if(!ray)continue;
       const x=ray.x-h,y=ray.y,w=ray.through;
       sx+=w*x;sy+=w*y;weight+=w;
       second+=w*(x*x+y*y);
       veil+=w*ray.veil;
     }
     mx+=sx;my+=sy;energy+=weight;
     spots.push({x:weight?sx/weight:0,y:weight?sy/weight:0,w:weight});
   }
   if(!energy)throw Error('No rays reached the film for this field angle.');
   // Sum the incident energy across the pupil. Meter only for pupil area,
   // preserving mechanical clipping, cosine-fourth falloff and Fresnel loss.
   const transmission=energy/(taps*4)/(1+slope*slope)**2;
   const avgX=mx/energy,avgY=my/energy;
   const variance=Math.max(0,second/energy-avgX*avgX-avgY*avgY);
   // Compress four rays to each tap, restoring second moment lost to
   // averaging. Add deterministic, paired diffraction offsets on the ring.
   let compressed=0;
   for(const p of spots)compressed+=p.w*((p.x-avgX)**2+(p.y-avgY)**2)/energy;
   const dilation=compressed>1e-18?Math.min(1.6,Math.sqrt(variance/compressed)):1;
   for(let k=0;k<taps;k++){
     const a=(k%8+.5)*Math.PI*.75+(k>>3)*1.91;
     const r=sigma*[.56,1.21,2.055][k>>3];
     const p=spots[k];
     p.x=avgX+(p.x-avgX)*dilation+r*Math.cos(a);
     p.y=avgY+(p.y-avgY)*dilation+r*Math.sin(a);
     p.w*=transmission/energy;
   }
   return {spots,transmission,veil:veil/energy,centroid:avgX,variance:variance+2*sigma*sigma};
 }
 // RMS core spot includes lateral color, excludes the much broader stray
 // light lobe. Keep distortion (common displacement) out of the spot size.
 function radius(measures){
   const energy=measures.reduce((a,b)=>a+b.transmission,0);
   const mx=measures.reduce((a,b)=>a+b.transmission*b.centroid,0)/energy;
   const second=measures.reduce((a,b)=>a+b.transmission*(b.variance+(b.centroid-mx)**2),0);
   return 1000*Math.sqrt(second/energy);
 }
 function summary(s,aspect){
   if(!s.lens)return null;
   const l=prescription(s,aspect);
   const on=lambda.map((_,c)=>field(l,0,c));
   const off=lambda.map((_,c)=>field(l,l.edgeRadius,c));
   return {...l,on,off,center:radius(on),edge:radius(off),transmission:on.reduce((a,b)=>a+b.transmission,0)/bands};
 }
 // Horizontal axis indexes field height, vertical rows contain PSF taps.
 // The last row per channel contains amplitude, stray fraction and centroid.
 function bake(s,aspect){
   const l=prescription(s,aspect);
   const height=bands*(taps+1),data=new Float32Array(steps*height*4);
   for(let i=0;i<steps;i++){
     for(let c=0;c<bands;c++){
       const q=field(l,l.edgeRadius*i/(steps-1),c);
       const offset=(c*(taps+1)*steps+i)*4;
       q.spots.forEach((p,k)=>data.set([p.x,p.y,p.w,0],offset+4*k*steps));
       data.set([q.transmission,q.veil,q.centroid,0],offset+4*taps*steps);
     }
   }
   return {data,w:steps,h:height,edge:l.edgeRadius};
 }
 return {prescription,trace,field,bake,summary,select,taps,steps};
})();
function lensSummary(s,aspect){return opticsModel.summary(s,aspect)}

// One broad, normalized lobe approximates unresolved surface scatter. Unlike
// film halation this is independent of the film stock. Use linear light.
function lensVeil({w,h,lin}){
 const out=new Float32Array(lin.length),channel=new Float32Array(w*h);
 for(let c=0;c<3;c++){
   for(let i=0;i<w*h;i++)channel[i]=lin[3*i+c];
   const blurred=gblur(channel,w,h,.009*Math.max(w,h));
   for(let i=0;i<w*h;i++)out[3*i+c]=blurred[i];
 }
 return out;
}
const lensShader=`#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 o;
uniform sampler2D img,lensAtlas,veil;
uniform vec2 frame;
uniform float edge;
const int T=${opticsModel.taps};
const float columns=${opticsModel.steps}.;
vec3 lookup(float fx,int row){
 return textureLod(lensAtlas,vec2(fx,(float(row)+.5)/float(3*(T+1))),0.).xyz;
}
void main(){
 vec2 p=(uv-.5)*frame;
 float h=length(p);
 vec2 u=h>1e-6?p/h:vec2(1.,0.);
 vec2 v=vec2(-u.y,u.x);
 float fx=(clamp(h/edge,0.,1.)*(columns-1.)+.5)/columns;
 vec3 color=vec3(0.);
 for(int c=0;c<3;c++){
   int row=c*(T+1);
   float total=0.;
   for(int k=0;k<T;k++){
     vec3 d=lookup(fx,row+k);
     total+=d.z*textureLod(img,uv-(u*d.x+v*d.y)/frame,0.)[c];
   }
   vec3 stats=lookup(fx,row+T);
   float stray=textureLod(veil,uv-u*stats.z/frame,0.)[c];
   color[c]=mix(total,stats.x*stray,stats.y);
 }
 o=vec4(color,1.);
}`;
const lensReduceShader=`#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 o;
uniform sampler2D img;
void main(){o=texture(img,uv);}`;
