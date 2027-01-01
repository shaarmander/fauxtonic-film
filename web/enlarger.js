// One optional reflection print pass shared by the optical detector and
// the fast mass reader. All inputs here are downstream of development.
const enlarger=(()=>{
 const settings={paper:0,paperEV:0,filterC:0,filterM:0,filterY:0};
 const active=(s,view)=>s.paper===1&&view===0&&!stockList[s.stock].reversal;
 const glsl=`
uniform highp sampler3D paperLight,paperColor;
uniform highp sampler2D paperMono;
uniform float detector,paperStops;
uniform vec3 filtration;
void main(){
  vec3 raw=texelFetch(scan,ivec2(gl_FragCoord.xy),0).rgb;
  vec3 d=raw;
  if(detector>.5){
    vec3 density=-log(max(raw,vec3(1.e-7)))/2.302585093-gain;
    d=inverse(direct)*density;
  }
  float shift=paperStops*.301029996;
  vec3 rgb;
  if(mono>.5){
    float x=(clamp(d.r-shift,-1.,4.)*204.6+205.1)/1024.;
    rgb=texture(paperMono,vec2(x,.5)).rgb;
  }else{
    vec3 neg=(clamp(d,0.,4.)*6.+.5)/25.;
    vec3 h=texture(paperLight,neg).rgb+shift-filtration;
    rgb=texture(paperColor,(clamp(h,-1.,1.)*12.+12.5)/25.).rgb;
    rgb=mix(vec3(dot(rgb,vec3(.24,.68,.08))),rgb,sat);
  }
  o=vec4(clamp((rgb-.465)*contrast+.465+offset,0.,1.),1.);
}`;
 function print(lab,s,w,h,optics=null){
   const tables=ASSETS.papers,n=tables.size;
   if(!lab.tex.paperMono){
     if(n!==25)throw Error('Incompatible paper profiles.');
     const half=k=>new Uint16Array(unpack(tables[k]).buffer);
     lab.alloc('paperLight',n,n,half('exposure'),n);
     lab.alloc('paperColor',n,n,half('reflection'),n);
     lab.alloc('paperMono',1024,1,half('mono'));
   }
   const st=stockList[s.stock];
   lab.pass(10,'output',{scan:'resolved',paperLight:'paperLight',paperColor:'paperColor',paperMono:'paperMono'},
     {mono:st.mono||0,detector:optics?1:0,paperStops:s.paperEV,
      filtration:[s.filterC,s.filterM,s.filterY].map(v=>v/100),
      gain:optics?.gain||[0,0,0],direct:optics?.direct||[1,0,0,0,1,0,0,0,1],
      contrast:s.contrast/100,sat:s.color/100,offset:s.lift*.003},w,h);
 }
 return {settings,active,print,glsl};
})();
