// Lathed 135 cassette, light trap and curved, perforated leader in mm.
// The wrapped graphics are original stock identifiers for the simulator.
function makeFilmModel(canvas){
 const gl=canvas.getContext('webgl2',{antialias:true,alpha:true,depth:true});

 if(!gl)throw Error('WebGL 2 is unavailable.');
 const vertex=`#version 300 es
 layout(location=0) in vec3 position;
 layout(location=1) in vec3 normal;
 layout(location=2) in vec3 paint;
 layout(location=3) in vec3 surface;
 uniform mat3 rotation;
 uniform vec3 projection;
 uniform vec3 origin;
 out vec3 point,eye,base,n;
 out vec2 uv;
 flat out int kind;
 void main(){
   point=position;
   vec3 p=rotation*(position-origin);
   eye=vec3(0.,0.,projection.z)-p;
   n=rotation*normal;
   base=paint;
   uv=surface.xy;
   kind=int(surface.z);
   gl_Position=vec4(projection.xy*p.xy,-p.z*2.,eye.z);
 }`;
 const fragment=`#version 300 es
 precision highp float;
 precision highp int;
 in vec3 point,eye,base,n;
 in vec2 uv;
 flat in int kind;
 uniform sampler2D labels;
 uniform mat3 rotation;

 out vec4 color;
 float hash(vec3 p){
   p=fract(p*.1031);
   p+=dot(p,p.yxz+33.33);
   return fract((p.x+p.y)*p.z);
 }
 float noise(vec3 p){
   vec3 q=floor(p),f=fract(p);
   f=f*f*(3.-2.*f);
   vec3 a=vec3(1,0,0),b=a.yxz,c=a.yzx;
   return mix(mix(mix(hash(q),hash(q+a),f.x),mix(hash(q+b),hash(q+a+b),f.x),f.y),
              mix(mix(hash(q+c),hash(q+c+a),f.x),mix(hash(q+c+b),hash(q+c+a+b),f.x),f.y),f.z);
 }
 float panel(vec3 r,vec3 d,float w,float h,float blur){
   vec3 side=normalize(cross(vec3(0,1,0),d)),up=cross(d,side);
   vec2 t=abs(vec2(dot(r,side),dot(r,up)))-vec2(w,h);
   return smoothstep(0.,.32,dot(r,d))*(1.-smoothstep(-blur,blur,max(t.x,t.y)));
 }
 vec3 studio(vec3 r,float blur){
   vec3 illumination=vec3(.08,.08,.105)+vec3(.26,.27,.31)*smoothstep(.0,.8,r.y);
   illumination+=vec3(1.03,1.06,1.13)*panel(r,normalize(vec3(-.58,.72,.47)),.60,.22,blur);
   illumination+=vec3(.82,.63,1.)*panel(r,normalize(vec3(.87,.14,-.48)),.15,.86,blur);
   illumination+=vec3(.78,.91,1.)*panel(r,normalize(vec3(-.88,.06,-.52)),.14,.74,blur);
   illumination+=vec3(.7,.66,.61)*panel(r,normalize(vec3(.54,.35,.94)),.21,.48,blur);
   illumination+=vec3(.21,.22,.26)*panel(r,normalize(vec3(.64,-.67,.3)),.52,.085,blur);
   return illumination;
 }
 void main(){
   vec3 N=normalize(n),V=normalize(eye);
   if(dot(N,V)<0.)N=-N;
   vec3 ink=base;
   float y=abs(point.y),rad=length(point.xz);
   float grain=hash(floor(point*22.))-.5;
   float rough=.15,spec=.21,ao=1.;
   if(kind==1){
     // Powder-coated steel, rolled edge and the concentric recess in each lid.
     float brushed=sin(39.*rad)*.008;
     ink+=grain*.034+brushed;
     spec=.36;rough=.115;
     ao=.57+.43*smoothstep(20.,21.65,y);
     ao*=.5+.5*smoothstep(4.6,6.9,rad);
   }else if(kind==2){
     ink+=grain*.024;
     rough=.31;spec=.105;
     ao=.54+.46*smoothstep(21.1,22.8,y);
     if(rad<3.8)ao*=.12+.88*smoothstep(23.5,26.3,y);
   }else if(kind==3){
     vec3 printInk=texture(labels,uv).rgb;
     ink=printInk+grain*.021;
     float conductive=step(1520./2048.,uv.x)*step(.22,uv.y)*step(uv.y,.79)*step(.55,ink.g);
     spec=.085+.49*conductive;rough=.31-.20*conductive;
     ao=1.-.72*exp(-max(0.,20.1-y)*1.75);
     ao*=1.-.51*exp(-max(0.,length(point.xz-vec2(12.2,1.))-.8)*1.6);
   }else if(kind==4){
     // Perforations and a rounded, die-cut tongue, through both sides.
     float x=uv.x,h=uv.y;
     vec2 hole=abs(vec2(mod(x+.65,4.75)-2.375,abs(h)-15.61))-vec2(1.03,.80);
     if(length(max(hole,0.))+min(max(hole.x,hole.y),0.)<.20)discard;
     float top=17.5-10.2*smoothstep(2.,8.,x);
     if(h>top)discard;
     if(x>18.5 && length(vec2(x-18.5,max(abs(h+5.1)-10.4,0.)))>2.)discard;
     ink=vec3(.258,.138,.102)+grain*.024;
     ink+=vec3(.13,.089,.049)*smoothstep(12.25,12.41,abs(h));
     ink+=vec3(.095,.052,.021)*smoothstep(17.,17.5,abs(h));
     ink+=.045*noise(point*.24);
     spec=.29;rough=.15;ao=.23+.77*smoothstep(0.,5.,x);
   }else if(kind==5){
     ink+=grain*.063;spec=.024;
   }
   float edge=pow(max(0.,1.-abs(dot(V,N))),3.);
   vec3 ref=studio(reflect(-V,N),rough);
   float key=max(dot(normalize(vec3(-.5,.63,.76)),N),0.);
   float bounce=max(dot(normalize(vec3(.81,.25,.25)),N),0.);
   vec3 light=vec3(.33+.26*max(N.z,0.))+key*vec3(.59,.565,.56)+bounce*vec3(.30,.28,.36);
   vec3 rgb=ink*light+ref*(spec+.27*edge)+vec3(.13,.11,.17)*edge;
   if(kind==3)rgb*=.92+.08*smoothstep(-18.,16.,point.y);
   color=vec4(rgb*ao,1.);
 }`;
 const program=gl.createProgram();
 for(const [type,code] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
   const shader=gl.createShader(type);gl.shaderSource(shader,code);gl.compileShader(shader);
   if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){
     const message=gl.getShaderInfoLog(shader);gl.deleteShader(shader);gl.deleteProgram(program);throw Error(message);
   }
   gl.attachShader(program,shader);gl.deleteShader(shader);
 }
 gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS)){
   const message=gl.getProgramInfoLog(program);gl.deleteProgram(program);throw Error(message);
 }
 const texture=gl.createTexture(),buffer=gl.createBuffer(),array=gl.createVertexArray();
 gl.useProgram(program);
 gl.bindVertexArray(array);
 gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
 for(let i=0;i<4;i++){
   gl.vertexAttribPointer(i,3,gl.FLOAT,false,48,12*i);gl.enableVertexAttribArray(i);
 }
 gl.bindTexture(gl.TEXTURE_2D,texture);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
 gl.enable(gl.DEPTH_TEST);
 gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
 const loc=name=>gl.getUniformLocation(program,name);
 const proj=loc('projection'),rot=loc('rotation'),center=loc('origin');
 const pi=Math.PI,tau=2*pi,sin=Math.sin,cos=Math.cos;
 let count=0,selected=-1,yaw=0,pitch=0,disposed=false;
 function label(st){
   const img=document.createElement('canvas');
   img.width=2048;img.height=1120;
   const ctx=img.getContext('2d'),dark='#18171b',ivory='#fff7e2',gold='#ffc321',red='#d52118';
   function rect(x,y,w,h,fill){ctx.fillStyle=fill;ctx.fillRect(x,y,w,h)}
   function band(y,h,c){rect(0,y,2048,h,c)}
   function type(t,x,y,px,w,c,font='900',family='Arial'){
     ctx.font=font+' '+px+'px '+family;
     ctx.fillStyle=c;ctx.textAlign='center';ctx.textBaseline='middle';
     ctx.fillText(t,x,y,w);
   }
   const name=st.name.toUpperCase(),maker=st.brand.toUpperCase(),iso=String(st.iso);
   const kodak=maker==='KODAK',fuji=maker==='FUJIFILM',ilford=maker==='ILFORD';
   const pro=st.id.startsWith('portra'),cine=maker==='CINESTILL';
   const classic=kodak&&!st.mono&&!st.reversal&&!st.id.startsWith('vision');
   const tint={hp5plus:'#00955b',panf50:'#ce7131',fp4plus:'#048bba',xp2super:'#9e3393',delta100:'#4474c6',delta400:'#dd432d',delta3200:'#96458e',ektar100:'#af1525',gold200:'#c21d14',ultramax400:'#1a4b9c',portra160:'#a56c36',portra400:'#8d2555',portra800:'#963126',e100:'#174687'}[st.id]||st.hue;
   const paper=classic?gold:fuji?'#007b48':ilford?'#f9f7f1':maker==='HARMAN'?'#ff5213':cine?'#ede1c7':dark;
   const lettering=classic||ilford||cine||maker==='HARMAN'?dark:ivory;
   const accent=kodak&&!classic?gold:fuji?'#ff3e35':tint;
   // Keep the balance code with the speed (500T, 50D), including E100.
   const badge=name.match(/ (E?\d+[DT]?)$/)?.[1];
   const speed=badge?.replace(/\D/g,'')===iso?badge:iso;
   const clean=name.replace(' '+speed,'').replace(' CLASSIC','').replace(' CREATIVE','').replace(' ACTION','');
   band(0,1120,paper);
   band(14,12,lettering);band(1094,12,lettering);
   if(classic){
     band(44,19,red);band(76,7,red);
     type('Kodak',1024,201,165,516,red,'900');
     type('P R O F E S S I O N A L',1024,317,39,485,dark);
     if(!pro&&st.id!=='ektar100')rect(755,278,538,70,gold);
     band(370,246,tint);band(630,14,tint);
     type(clean,1024,507,158,544,ivory,'900');
     type(iso,1024,786,276,499,dark);
   }else if(ilford){
     band(68,230,dark);band(313,30,accent);
     type(maker,1024,195,175,563,ivory);
     type(clean.split(' ')[0],1024,520,240,550,dark);
     type(clean.split(' ')[1]||iso,1024,720,158,514,dark,'italic 900');
     band(820,82,accent);type('ISO '+iso,1024,865,62,350,'#ffffff');
   }else if(fuji){
     band(70,212,ivory);band(294,14,accent);
     type(maker,1024,192,154,555,dark);
     type('P R O F E S S I O N A L',1024,372,37,500,ivory);
     type(name.split(' ')[0],1024,542,168,535,ivory,'italic 900');
     band(672,207,tint);type(name.split(' ').slice(1).join(' '),1024,789,164,518,dark);
   }else{
     const slug=cine?'CineStill':maker;
     band(68,29,accent);band(320,11,lettering);
     type(slug,1024,210,150,518,kodak?gold:lettering,cine?'italic 900':'900');
     if(cine){
       type(name,1024,505,265,530,dark);band(663,205,tint);
       type('COLOR NEGATIVE',1024,775,75,500,dark);
     }else{
       type(clean,1024,497,154,534,lettering);
       band(635,258,accent);type(speed,1024,780,230,480,dark);
     }
   }
   const line=st.speedLabel||'ISO '+iso;
   rect(763,944,522,99,lettering);
   type('135   /   36 EXP',1024,999,60,463,paper);
   // Batch block and an illustrative contact pattern, never machine-readable.
   rect(18,36,548,1042,'#f8f5ed');
   type(maker,290,152,107,470,dark);
   type(name,290,263,81,472,dark);
   type(line+'  •  '+st.process,290,377,54,456,dark);
   type(st.type.toUpperCase(),290,468,44,469,dark);
   rect(48,538,488,5,dark);
   type('FAUXTONIC   /   135',290,623,43,467,dark);
   let serial=7;
   for(const c of st.id)serial=(Math.imul(serial,37)+c.charCodeAt(0))>>>0;
   for(let x=57;x<512;){
     const n=1+((serial>>>(x%28))&3);
     rect(x,710,n*4,223,dark);x+=n*4+5+(x%9);
   }
   type('F  '+String(serial).padStart(10,'0')+'   36',290,1001,43,458,dark,'700','monospace');
   rect(1524,63,504,997,'#111116');
   for(let row=0;row<2;row++)for(let j=0;j<6;j++){
     rect(1540+row*239,89+j*158,230,148,j===0||((serial>>>(row*7+j))&1)?'#a69f8b':'#19191c');
   }
   for(const x of [636,1433]){
     ctx.save();ctx.translate(x,560);ctx.rotate(-pi/2);
     type('135-36   ▸   '+name+'   •   '+st.process.toUpperCase(),0,0,44,910,lettering);
     ctx.restore();
   }
   return img;
 }

 function build(index){
   const data=[],sheet=label(stockList[index]);
   const steel=[.064,.062,.068,1],spool=[.06,.06,.065,2],wrap=[1,1,1,3];
   const film=[1,1,1,4],felt=[.046,.041,.037,5],black=[.013,.013,.016,0];
   function point(x,y,z,nx,ny,nz,mat,u=0,v=0){
     return [x,y,z,nx,ny,nz,mat[0],mat[1],mat[2],u,v,mat[3]];
   }
   function quad(a,b,c,d){data.push(...a,...b,...c,...a,...c,...d)}
   function join(a,b){
     for(let i=0;i<a.length-1;i++)quad(a[i],a[i+1],b[i+1],b[i]);
   }
   function lathe(path,mat,count=160){
     for(let i=1;i<path.length;i++){
       const [r0,y0]=path[i-1],[r1,y1]=path[i],dr=r1-r0,dy=y1-y0;
       function ring(r,y){
         const row=[];
         for(let j=0;j<=count;j++){
           const a=tau*(j/count-.5),u=sin(a),v=cos(a);
           row.push(point(r*u,y,r*v,dy*u,-dr,dy*v,mat,j/count,.5-y/41));
         }
         return row;
       }
       join(ring(r0,y0),ring(r1,y1));
     }
   }
   function slab(x,y,z,w,h,d,m){
     const radii=[w/2,h/2,d/2],center=[x,y,z];
     for(let i=0;i<3;i++)for(const side of [-1,1]){
       const n=[0,0,0];n[i]=side;
       quad(...[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>{
         const p=[...n];p[(i+1)%3]=a;p[(i+2)%3]=b;
         return point(...p.map((v,j)=>center[j]+v*radii[j]),...n,m);
       }));
     }
   }
   lathe([[12.25,-20.25],[12.25,20.25]],wrap);
   for(const sign of [-1,1]){
     const lid=[[12.15,19.95],[12.52,19.95],[12.77,20.06],[12.87,20.26],[12.87,20.88],
       [12.77,21.15],[12.53,21.30],[12.13,21.30],[11.94,21.22],[11.76,20.95],
       [11.75,20.76],[11.55,20.56],[10.75,20.56],[10.48,20.7],[10.3,20.72],
       [10.1,20.57],[6.38,20.57],[6.12,20.80],[6,21.34],[5.78,21.53],[4.91,21.53],[4.72,21.25]];
     lathe(lid.map(([r,y])=>[r,sign*y]),steel);
   }
   lathe([[3.31,19],[3.31,25.98],[3.42,26.2],[4.51,26.2],[4.7,26.03],[4.7,22.75],
     [4.83,22.62],[4.83,21.48],[4.56,21.07]],spool,96);
   lathe([[0,19.4],[3.5,19.4]],black,80);
   lathe([[0,-21.1],[2.9,-21.1],[3.05,-21.97],[4.65,-21.97],[4.76,-21.8],[4.76,-21.13]],spool,80);
   slab(0,22.62,0,1.1,5.22,6.7,spool);
   for(let side of [-1,1]){
     slab(12.84,0,1.02+side*.79,3.35,39.8,.6,steel);
     slab(13.65,0,1.02+side*.26,1.98,38.7,.5,felt);
     slab(14.4,0,1.02+side*1.10,.38,39.9,.34,spool);
   }
   // Integrate the strip by arc length so the perforations keep their pitch.
   let prev=null,x=13.7,z=1.02;
   for(let j=0;j<=100;j++){
     const t=j/100,theta=.51*sin(t*4.11)+.10*t;
     const next=[-17.5,17.5].map(y=>point(x,y,z,-sin(theta),0,cos(theta),film,t*20.5,y));
     if(prev)join(prev,next);
     prev=next;x+=.205*cos(theta);z+=.205*sin(theta);
   }
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,sheet);
   gl.generateMipmap(gl.TEXTURE_2D);
   gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);
   count=data.length/12;
 }
 let frame=0,spin=null,drag=null;
 const still=matchMedia('(prefers-reduced-motion: reduce)');
 function draw(){
   if(disposed||selected<0||!canvas.clientWidth||!canvas.clientHeight)return;
   const w=Math.min(1160,Math.round(canvas.clientWidth*Math.max(2,devicePixelRatio)));
   const h=Math.round(w*canvas.clientHeight/canvas.clientWidth);
   if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
   const a=yaw,b=pitch,d=168;
   const span=64+3*sin(b)**2+8*sin(a)**2;
   const scale=2*d/span;
   gl.viewport(0,0,w,h);
   gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   gl.uniform3f(proj,scale,w/h*scale,d);
   gl.uniform3f(center,6.9,1.7,1.8);
   gl.uniformMatrix3fv(rot,false,[cos(a),-sin(a)*sin(b),sin(a)*cos(b),
     0,cos(b),sin(b),-sin(a),-cos(a)*sin(b),cos(a)*cos(b)]);
   gl.drawArrays(gl.TRIANGLES,0,count);
 }
 function tick(now){
   frame=0;
   if(spin){
     const t=Math.min(1,(now-spin.start)/spin.duration);
     yaw=spin.from+spin.distance*t*t*(3-2*t);
     if(t>=1)spin=null;else schedule();
   }
   draw();
 }
 function schedule(){if(!frame&&!disposed)frame=requestAnimationFrame(tick)}
 function show(index){
   if(disposed)return;
   if(index!==selected){build(index);selected=index}
   yaw=-.035;pitch=.31;
   drag=spin=null;draw();
 }
 function rotate(){
   if(disposed)return;
   if(still.matches)yaw+=pi/2;
   else spin={from:yaw,distance:tau,start:performance.now(),duration:1450};
   schedule();
 }
 function down(e){
   if(drag||e.button!==0)return;
   spin=null;drag={x:e.clientX,y:e.clientY,yaw,pitch,id:e.pointerId};
   canvas.setPointerCapture(e.pointerId);
 }
 function move(e){
   if(drag?.id!==e.pointerId)return;
   yaw=drag.yaw+(drag.x-e.clientX)*tau/canvas.clientWidth;
   pitch=Math.max(-.69,Math.min(.69,drag.pitch+(e.clientY-drag.y)*2.4/canvas.clientHeight));
   schedule();
 }
 function end(e){
   if(drag?.id!==e.pointerId)return;
   if(e.type==='pointerup'&&Math.hypot(drag.x-e.clientX,drag.y-e.clientY)<4)rotate();
   drag=null;
 }
 const events={pointerdown:down,pointermove:move,pointerup:end,lostpointercapture:end,pointercancel:end};
 for(const [name,callback] of Object.entries(events))canvas.addEventListener(name,callback);
 const observer=new ResizeObserver(schedule);
 observer.observe(canvas);
 function dispose(){
   if(disposed)return;
   disposed=true;observer.disconnect();cancelAnimationFrame(frame);
   for(const [name,callback] of Object.entries(events))canvas.removeEventListener(name,callback);
   gl.bindVertexArray(null);gl.bindBuffer(gl.ARRAY_BUFFER,null);gl.bindTexture(gl.TEXTURE_2D,null);gl.useProgram(null);
   gl.deleteTexture(texture);gl.deleteVertexArray(array);gl.deleteBuffer(buffer);gl.deleteProgram(program);
   canvas.width=1;canvas.height=1;
 }
 return {show,rotate,dispose};
}
