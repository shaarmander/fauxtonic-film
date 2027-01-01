// Original interactive camera studies. Units are approximately millimetres.
// This display mesh is separate from the lens ray tracer in lens.js.
function makeCameraModel(canvas){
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
 uniform vec4 barrel;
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
 vec3 optic(vec2 p,vec3 v){
   float rad=length(p);
   vec2 a=p+.46*v.xy;
   float rho=length(a);
   float angle=atan(a.y,a.x);
   float sector=6.283185/6.;
   float edge=rho*cos(mod(angle+.5*sector,sector)-.5*sector);
   float iris=smoothstep(.34,.355,edge);
   float blades=fract((angle+rho*.7)/sector);
   vec3 glass=vec3(.013,.012,.03)+iris*vec3(.045,.036,.05)*(1.+blades);
   glass+=vec3(.012,.14,.11)*smoothstep(-.05,.77,-p.y);
   glass+=vec3(.08,.066,.17)*smoothstep(-.4,.5,p.y);
   glass+=vec3(.22,.11,.19)*exp(-pow(abs(rho-.77)*18.,2.));
   vec3 ray=reflect(-v,normalize(vec3(p*.8,1)));
   glass+=studio(ray,.04)*vec3(.58,.63,.87)*(.14+rad*.47);
   vec2 highlight=(p+vec2(.21,-.28)-v.xy*.42)*vec2(.85,1.46);
   glass+=vec3(.49,.62,.87)*exp(-dot(highlight,highlight)*84.);
   glass+=vec3(.12,.19,.55)*exp(-dot(highlight,highlight)*8.);
   glass+=vec3(.8,.34,.14)*exp(-length(p-vec2(.17,.22)+v.xy*.5)*33.);
   glass*=1.-.84*smoothstep(.76,1.,rad);
   glass+=vec3(.28,.6,.58)*exp(-pow(abs(rad-.925)*64.,2.));
   return glass;
 }
 void main(){
   vec3 N=normalize(n),V=normalize(eye);
   if(kind==5){color=vec4(base*optic(uv,transpose(rotation)*V),1.);return;}
   if(kind==6){
     vec4 tex=texture(labels,uv);
     if(tex.a<.10)discard;
     color=vec4(tex.rgb,tex.a);
     return;
   }
   vec3 c=base;
   float rough=.19,spec=.11;
   vec3 local=transpose(rotation)*N;
   float grain=hash(floor(point*13.))-.5;
   float softbox=exp(-pow(abs(point.x+32.)*.029,2.))*.76
                 +.37*exp(-pow(abs(point.x-41.)*.049,2.));
   float top=smoothstep(-27.,37.,point.y);
   if(kind==1||kind==8){
     rough=.23;spec=.56;
     c+=grain*.046+.023*(hash(vec3(floor(point.xy*vec2(.035,21.)),.3))-.5);
     c*=.73+.42*softbox+.26*top;
   }
   if(kind==2){
     vec3 t=point*2.85;
     float bump=noise(t)*.66+noise(2.1*t)*.34;
     c+=.113*(bump-.5)+grain*.043;
     N=normalize(N+rotation*(vec3(noise(t+.42),bump,noise(t-.71))-.5)*1.3);
     rough=.26;spec=.135;
   }
   if(kind==3){spec=.18;rough=.14;c+=grain*.018;}
   if(kind==4||kind==8){
     float stripe=sin(uv.x);
     float tooth=kind==8?stripe:stripe*sin(uv.y*3.8);
     c+=.038*tooth;
     N=normalize(N+rotation*vec3(local.z-local.y,local.x-local.z,local.y-local.x)*.23*tooth);
     rough=.12;
   }
   float rim=pow(max(0.,1.-abs(dot(V,N))),3.);
   float softReflection=(.38*softbox+.43*top)*max(N.z,.0);
   c+=softReflection*(kind==1?.085:.027);
   vec3 ref=studio(reflect(-V,N),rough);
   float fill=.21+.22*max(N.y,0.)+.35*max(N.z,0.);
   float key=max(dot(normalize(vec3(-.42,.72,.65)),N),0.);
   float bounce=max(dot(normalize(vec3(.58,.25,.21)),N),0.);
   vec3 light=vec3(fill)+key*vec3(.72,.72,.76)+bounce*vec3(.23,.21,.22);
   vec3 rgb=c*light+ref*(spec+.32*rim)+vec3(.15,.15,.19)*rim;
   rgb+=vec3(.032,.037,.058)*smoothstep(.01,.99,N.x)*top;
   if(kind==4)rgb+=vec3(.033,.035,.038)*max(N.y,.0);
   if(kind==2)rgb*=.68+.41*top+.12*softbox;
   float dx=length(point.xy-barrel.xy)-barrel.z;
   float shade=1.-.56*exp(-max(dx,0.)*.145);
   float z=point.z-barrel.w;
   float front=smoothstep(-6.,-2.,z)*(1.-smoothstep(.05,4.,z));
   float occlusion=length(point.xy-barrel.xy-vec2(8.,-6.))-barrel.z;
   rgb*=mix(1.,shade*mix(.56,1.,smoothstep(-6.,14.,occlusion)),front);
   float lensMask=smoothstep(barrel.w+6.,barrel.w+7.,point.z)*(1.-smoothstep(3.5,4.5,abs(dx)));
   rgb*=mix(1.,.75+.3*smoothstep(barrel.w+6.,barrel.w+30.,point.z),lensMask);
   color=vec4(rgb,1.);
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
 const proj=loc('projection'),rot=loc('rotation'),center=loc('origin'),barrel=loc('barrel');
 const pi=Math.PI,tau=2*pi,sin=Math.sin,cos=Math.cos;
 let count=0,selected=-1,yaw=0,pitch=0,disposed=false;
 function build(index){
   const data=[];
   const silver=[.45,.45,.455,1],chrome=[.33,.335,.345,1],steel=[.24,.245,.25,1],
    leather=[.063,.065,.073,2],ink=[.036,.037,.045,3],black=[.021,.022,.027,0],
    matte=[.074,.076,.082,0],rubber=[.047,.048,.055,4],milled=[.32,.33,.34,8],
    red=[.85,.072,.045,0],white=[.73,.74,.75,0],glass=index===1?[.75,1.23,.87,5]:index===2?[1.16,1.0,.69,5]:[1,1,1,5],decal=[1,1,1,6];
   // Every solid is a sequence of profile loops. The same machinery handles
   // barrel shoulders, machined bevels and the rounded cast body panels.
   function point(x,y,z,nx,ny,nz,mat,u=0,v=0){
     return [x,y,z,nx,ny,nz,mat[0],mat[1],mat[2],u,v,mat[3]];
   }
   function quad(a,b,c,d){data.push(...a,...b,...c,...a,...c,...d)}
   function join(a,b){
     for(let i=0;i<a.length-1;i++)quad(a[i],a[i+1],b[i+1],b[i]);
   }
   function axis(x,y,z,plane,mat){
     if(plane==='y')return (a,b,c,i,j,k,u,v)=>point(x+a,y+c,z-b,i,k,-j,mat,u,v);
     if(plane==='x')return (a,b,c,i,j,k,u,v)=>point(x+c,y+b,z-a,k,j,-i,mat,u,v);
     if(plane==='back')return (a,b,c,i,j,k,u,v)=>point(x-a,y+b,z-c,-i,j,-k,mat,u,v);
     return (a,b,c,i,j,k,u,v)=>point(x+a,y+b,z+c,i,j,k,mat,u,v);
   }
   function box(x,y,z,w,h,d,m,r=1,b=.35,plane='z'){
     const p=axis(x,y,z,plane,m);
     r=Math.min(r,w*.5,h*.5);b=Math.min(b,d*.49,r*.96);
     const ring=(q,inset,rad,ax)=>{
       const loop=[];
       for(let k=0;k<4;k++)for(let j=0;j<=5;j++){
         const a=pi*.5*(k+j/5),i=cos(a),l=sin(a);
         loop.push(p((k===0||k===3?1:-1)*(w/2-r)+(r-inset)*i,(k<2?1:-1)*(h/2-r)+(r-inset)*l,
           q,i*rad,l*rad,ax));
       }
       loop.push(loop[0]);return loop;
     };
     join(ring(-d/2+b,0,1,0),ring(d/2-b,0,1,0));
     for(const s of [-1,1]){
       const cap=ring(s*d/2,b,0,s);
       let last=ring(s*(d/2-b),0,1,0);
       const steps=b>1.3?5:1;
       for(let j=1;j<=steps;j++){
         const a=.5*pi*j/steps;
         const next=j===steps?cap:ring(s*(d/2-b+b*sin(a)),b*(1-cos(a)),cos(a),s*sin(a));
         join(last,next);last=next;
       }
       for(let i=1;i<cap.length-2;i++)data.push(...cap[0],...cap[i],...cap[i+1]);
     }
   }
   function drum(x,y,z,r,d,m,plane='z',b=.3,ticks=0){
     const p=axis(x,y,z,plane,m);
     const n=Math.max(r>12?80:r>4?36:18,ticks*2);
     b=Math.min(b,r*.35,d*.42);
     function ring(radius,q,norm,along){
       const loop=[];
       for(let k=0;k<=n;k++){
         const a=tau*k/n,i=cos(a),l=sin(a);
         loop.push(p(radius*i,radius*l,q,norm*i,norm*l,along,
             m===glass?i:Math.abs(along)===1?0:a*ticks,m===glass?l:q));
       }
       return loop;
     }
     join(ring(r,-d/2+b,1,0),ring(r,d/2-b,1,0));
     for(const s of [-1,1]){
       const cap=ring(r-b,s*d/2,0,s);
       join(ring(r,s*(d/2-b),1,0),cap);
       const mid=p(0,0,s*d/2,0,0,s);
       for(let i=0;i<n;i++)data.push(...mid,...cap[i],...cap[i+1]);
     }
   }
   // Labels are packed at build time for this model into one local texture.
   const sheet=document.createElement('canvas');
   sheet.width=2048;sheet.height=1024;
   const pen=sheet.getContext('2d');
   let sx=5,sy=5,maxHeight=0;
   function print(x,y,z,w,h,draw,plane='z',scale=10){
     const p=axis(x,y,z,plane,decal);
     const W=Math.ceil(w*scale),H=Math.ceil(h*scale);
     if(sx+W+5>sheet.width){sx=5;sy+=maxHeight+10;maxHeight=0}
     pen.save();pen.translate(sx+W/2,sy+H/2);pen.scale(scale,scale);
     pen.textAlign='center';pen.textBaseline='middle';
     draw(pen);pen.restore();
     const vertex=(i,j)=>p(w*(i-.5),h*(.5-j),0,0,0,1,(sx+W*i)/sheet.width,(sy+H*j)/sheet.height);
     if(typeof plane==='number'){
       const q=(i,j)=>{
         const a=(i-.5)*w/plane;
         return p(plane*sin(a),plane*cos(a),h*(.5-j),sin(a),cos(a),0,(sx+W*i)/sheet.width,(sy+H*j)/sheet.height);
       };
       for(let i=0;i<80;i++)quad(q(i/80,0),q((i+1)/80,0),q((i+1)/80,1),q(i/80,1));
     }else quad(vertex(0,0),vertex(1,0),vertex(1,1),vertex(0,1));
     sx+=W+10;maxHeight=Math.max(maxHeight,H);
   }
   function label(x,y,z,w,h,name,color='#f2f1ec',plane='z',font='Arial'){
     print(x,y,z,w,h,p=>{
       p.fillStyle=color;p.font='bold '+h*.92+'px '+font;
       p.scale(w*.97/p.measureText(name).width,1);
       p.fillText(name,0,.055*h);
     },plane,12);
   }
   function screw(x,y,z,r=1,plane='z'){
     drum(x,y,z,r,.33,steel,plane,.08);
     const p=axis(x,y,z,plane,black);
     quad(p(-r*.7,-r*.15,.19,0,0,1),p(r*.7,-r*.15,.19,0,0,1),
       p(r*.7,r*.15,.19,0,0,1),p(-r*.7,r*.15,.19,0,0,1));
   }
   function objective(x,y,z,r,canon,xa=false){
     const face=(d,size,material,w=.8,b=.16,ticks=0)=>drum(x,y,z+d-w/2,size*r,w,material,'z',b,ticks);
     // Focus ring, depth-of-field index and stepped filter thread.
     if(!xa){
       face(3,1.02,ink,4,.5);face(4,1,canon?chrome:silver,1);
       face(11,.974,rubber,7,.35,72);face(13,.979,ink,2);
       face(15,.951,black,2);face(17,.95,matte,2);face(20,.949,black,3);
       face(20.7,.966,canon?ink:chrome,.7);
       face(38,.995,rubber,17.3,.52,116);
       face(39,.996,ink,1);face(40,.97,canon?matte:chrome,1);
       face(42,.966,ink,2);face(43,.957,black,1);
       for(let i=-4;i<=4;i++){
         const a=i*.17;
         box(x+r*.95*sin(a),y+r*.95*cos(a),z+15,.54,2,Math.abs(i)<2?4:2,i===0?red:white,.18,.08);
       }
       print(x,y,z+18.35,105,3.85,p=>{
         p.font='bold 2.7px Arial';
         p.fillStyle='#f5ede0';
         ['∞','10','5','3','2','1.5','1.2','1','0.9','0.8','0.7','0.6','0.5','m'].forEach((s,i)=>p.fillText(s,7.55*(i-6.5),0));
       },r*.956,7);
       print(x,y,z+9.7,85,3.2,p=>{
         p.font='bold 2.45px Arial';
         p.fillStyle='#eec170';
         ['22','16','11','8','5.6','4','2.8','2'].forEach((s,i)=>p.fillText(s,9*(i-3.5),0));
       },r*.981,7);
       z+=43;
     }else{
       face(2,1,black,3);face(3,.972,ink,1);face(4,.915,black,1);
       z+=4;r*=.94;
     }
     face(.82,.927,matte,1);face(1,.886,ink,.26);
     face(1.3,.835,black,.4);
     const outer=xa?'F.ZUIKO   1:2.8   f=35mm':canon?'CANON LENS   FD  50mm  1:1.8':'smc  PENTAX-M  1:2  50mm';
     const inner=xa?'OLYMPUS   JAPAN':canon?'CANON   LENS   MADE   IN   JAPAN':'ASAHI   OPTICAL   CO.    JAPAN';
     print(x,y,z+1.39,r*1.77,r*1.77,p=>{
       p.fillStyle='#eeeae2';p.font='bold '+.093*r+'px Arial';
       for(const [s,d] of [[outer,0],[inner,pi]]){
         for(let i=0;i<s.length;i++){
           p.save();p.rotate(d+.088*(i-(s.length-1)/2));
           p.fillText(s[i],0,-.755*r);p.restore();
         }
       }
     });
     for(let k=0;k<7;k++)face(1.55+.21*k,.68-k*.027,k%2?matte:ink,.25,.06);
     face(3,.50,black,.48);
     face(3.3,.48,glass,.4);
   }
   function prism(x,m){
     const profile=[[-26,23],[26,23],[24,31],[13,47],[11,48],[-11,48],[-13,47],[-24,31]];
     // The prism narrows at the shoe. A bevel catches the key along its rim.
     for(let i=0;i<profile.length;i++){
       const [a,b]=profile[i],[c,d]=profile[(i+1)%profile.length];
       const len=Math.hypot(c-a,d-b),nx=(d-b)/len,ny=(a-c)/len;
       const q=(u,v,z,inset,normal)=>point(x+u*(1-inset*.042),v-inset*(v-35)*.08,z,...normal,m);
       const up=[nx,ny,0],front=[0,0,1],back=[0,0,-1];
       const mid=[nx*.7,ny*.7,.707],q1=q(a,b,28.7,0,up),q2=q(c,d,28.7,0,up);
       quad(q(a,b,-19,0,up),q(c,d,-19,0,up),q2,q1);
       quad(q(a,b,28.7,0,mid),q(c,d,28.7,0,mid),q(c,d,30,1,mid),q(a,b,30,1,mid));
       const f=q(0,35,30,1,front),g=q(0,35,-19,0,back);
       data.push(...f,...q(a,b,30,1,front),...q(c,d,30,1,front),
         ...g,...q(a,b,-19,0,back),...q(c,d,-19,0,back));
     }
     box(x,48.8,0,21,22,2,black,1,.3,'y');
     box(x,49.9,0,18,20,1,steel,.7,.22,'y');
     box(x,50.5,0,13,19,1,black,.7,.22,'y');
     drum(x,51,1,2,.7,silver,'y');
     for(const i of [-1,1])box(x+i*8,51.4,0,4.5,20,2.2,chrome,.65,.3,'y');
   }
   function speedDial(x,y,z,m){
     drum(x,y,z,11,2.6,black,'y');
     drum(x,y+3,z,10.7,5,m,'y',.4,55);
     drum(x,y+5.55,z,9.72,.74,black,'y');
     drum(x,y+6,z,4.7,.38,steel,'y',.1);
     drum(x,y+6.3,z,3.7,.25,ink,'y',.1);
     print(x,y+6.58,z,22,22,p=>{
       p.font='bold 2.1px Arial';
       for(let i=0;i<12;i++){
         p.save();p.rotate(tau*i/12);
         p.fillStyle=i===5?'#ff6b38':'#fff';
         p.fillText(['B','1','2','4','8','15','30','60','125','250','500','1000'][i],0,-7.6);
         p.restore();
       }
       p.font='bold 2.35px Arial';p.fillStyle='#fff';p.fillText('400',0,0);
     },'y');
   }
   function slr(canon){
     const x=3,y=-7,top=canon?matte:silver,trim=canon?ink:chrome;
     gl.uniform4f(barrel,x,y,31,24);
     // Die-cast chassis with a recessed leatherette wrap and separate back.
     box(0,-5,-1,141,43,58,black,12,1.1,'y');
     box(0,-8,0,140,44,50,leather,11,.7,'y');
     box(0,-34,0,141,44.6,3,ink,12,.75,'y');
     box(0,-38,0,141.6,45,6,top,12,.85,'y');
     box(0,17.3,0,141,44.7,1.1,trim,12,.22,'y');
     box(0,25.2,0,141.8,45,14.8,top,12,1,'y');
     box(0,32.6,0,141.8,45,.95,trim,12,.4,'y');
     box(x,-3,24,62,63,6,trim,6,.8);
     box(x,-4,26.9,60,58,1.3,canon?ink:matte,5,.52);
     for(const i of [-1,1]){
       box(x+i*29,-9,26.8,2.5,46,2.4,trim,1,.3);
       screw(x+i*26,20,28,1.28);screw(x+i*26,-30,28,1.25);
       box(i*69,11,6,5.5,8,8,trim,1.8,.88);
       drum(i*72.4,11,6,3.4,3.2,chrome,'x');
       drum(i*74.1,11,6,1.9,.5,black,'x');
       screw(i*60,24,22.7);
       screw(i*48,-37.7,22.6);
     }
     prism(x,top);
     if(canon){
       label(x,36.8,30.15,31,10.7,'Canon','#f6f3ef','z','Georgia');
       label(44.7,25.1,22.68,21,7.5,'AE-1');
       box(-44,-7,22.95,18,45,2.3,ink,2.1,.45);
       box(-44,-7,24.1,15,41,.8,leather,1.8,.2);
       box(-44,10,25,9,4,1.3,black,1,.2);
       box(-44,10,25.85,6,1.6,.5,white,.4,.2);
       for(const j of [2,10]){
         drum(37,j,23.5,3,3,black);drum(37,j,25,2.2,.7,chrome);
       }
     }else{
       label(x,34.6,30.16,32,8.65,'PENTAX','#17161a');
       label(x,41.8,30.16,13.5,4.1,'ASAHI','#17161a');
       label(45,25.1,22.68,22,7.3,'K1000','#19171c');
       drum(38.5,7,23.2,4.13,3.7,chrome);drum(38.5,7,25.2,3,.48,ink);
       drum(38.5,7,25.55,1.65,.5,steel);drum(38.5,7,25.84,.87,.24,black);
     }
     drum(-31.1,-22,25,3.7,6,chrome);drum(-31.1,-22,28.5,3.1,1.4,ink);
     drum(x,y,29,31.6,4.8,chrome);drum(x,y,31,30.6,2.5,black);
     drum(x-21,14.5,32.25,1.25,.62,red);
     objective(x,y,31,29.5,canon);
     // Rewind spindle, advance lever, release, hot shoe and counter.
     speedDial(canon?-48:-35,34,-1,canon?rubber:milled);
     drum(52,34,0,11,2,black,'y');drum(52,37,0,10.4,5,canon?rubber:milled,'y',.35,58);
     drum(52,39.55,0,8.8,.68,trim,'y');
     box(52,40.35,0,14.2,3.8,1.46,top,1.2,.29,'y');
     drum(57,41.25,0,1.6,.8,black,'y');
     const bx=canon?-48:-56;
     drum(bx,35.1,0,8.9,4.1,trim,'y');
     box(bx+9,36.2,-10,28,6,2.6,trim,2.5,.5,'y');
     box(bx+19,36.25,-12,15,7,3.4,black,2,.4,'y');
     drum(bx,canon?41:38,0,5.63,3.5,ink,'y');
     drum(bx,canon?43:40,0,4.6,3.5,silver,'y');
     drum(bx,canon?44.9:41.9,0,1.53,.68,black,'y');
     for(const i of [-1,1]){
       screw(i*63,33.28,7.7,1.06,'y');
       screw(i*58,-40.95,-4,1.3,'y');
     }
     // Rear door, eyepiece, hinge, memo holder and tripod socket.
     box(-2,-8,-22.4,113,50,1.6,ink,2,.54);
     box(-2,-8,-23.3,110,46,1.13,leather,1.54,.35);
     box(x,28,-22.5,26,16.5,9.4,ink,2.6,1.12);
     box(x,28,-27.3,19.5,12.4,1.6,black,1.6,.5);
     box(x,28,-28.3,14.5,8.4,.76,[.065,.105,.15,3],1,.34);
     drum(-58,-8,-20.6,3.7,47,ink,'y');
     box(x,-7,-24.5,34,31,1.73,black,1.4,.4);
     box(x,-7,-25.35,30,27,.5,matte,1,.17);
     label(x,-7,-25.86,19,5,canon?'Canon':'PENTAX','#a7a7aa','back');
     label(x+37,25,-22.74,21,3.2,'MADE IN JAPAN',canon?'#c5c5c6':'#232323','back');
     drum(x,-41,0,7,1.2,chrome,'y');drum(x,-41.75,0,3.5,.62,black,'y');
     drum(-46,-41,0,9,1.2,steel,'y');
   }
   function rangefinder(){
     const shell=[.08,.082,.095,3],cover=[.1,.102,.117,0];
     gl.uniform4f(barrel,0,-4,14.5,12.4);
     box(0,0,0,102,64,24,ink,8,3.3);
     box(0,0,1,101.8,63.3,22.4,shell,7.6,3.8);
     box(0,0,-6.7,101.8,62.5,12.2,black,7.9,2.85);
     box(0,-2,-8.5,100.6,53,9.5,shell,7.5,2.6);
     // The clamshell slides to the viewer's right to uncover the lens.
     box(33,0,6.4,37,63.7,31.8,ink,7,6.7);
     box(33,0,7.2,36.25,62.8,31.75,cover,7.25,6.8);
     for(let i=0;i<3;i++)box(19.4+2.2*i,-1,22.8,.78,42,.8,ink,.38,.22);
     label(34.55,18,23.25,19.6,4.55,'OLYMPUS');
     label(40.6,13.7,23.2,6.5,3.65,'XA','#cfced5');
     box(-10,21,12.3,46,12,2.3,black,1.2,.33);
     box(-10,21,13.4,44,10,.54,[.08,.105,.122,3],.78,.21);
     box(3,21,13.74,13,8,.5,[.054,.075,.08,3],.7,.2);
     box(-19,21,13.77,9.2,7.25,.5,steel,.65,.16);
     box(-19,21,14.1,7.7,6,.51,[.07,.12,.15,3],.6,.18);
     box(-26,21,13.72,2.3,2.3,.58,black,.61,.16);
     box(-39,-5,12,14,42,5.4,ink,4,2.1);
     box(-39,-5,14.75,12,40,1,matte,3,.41);
     for(let i=-3;i<=3;i++)box(-39+i*1.35,-5,15.3,.74,34,.87,black,.29,.23);
     box(-23,-5,12.48,13,37,1.8,black,2.66,.65);
     box(-25.7,-5,13.6,1.6,30,.63,matte,.68,.21);
     print(-20.58,-5,13.56,6.7,33,p=>{
       p.font='bold 2.85px Arial';
       ['2.8','4','5.6','8','11','16','22'].forEach((s,i)=>{
         p.fillStyle=i===2?'#ff8140':'#fff';p.fillText(s,0,i*4.37-13);
       });
     });
     box(-26.5,-.8,15.5,4.7,3.4,4.2,matte,.7,.55);
     box(-25.9,-.8,17.65,3.5,.67,.47,white,.17,.08);
     objective(0,-4,12.5,14.4,false,true);
     box(-.9,-23,12.6,28,6,2.3,ink,1.8,.45);
     label(-.9,-22.6,13.9,25,2.35,'25   50   100   200   400   800');
     box(1,-25.65,14.5,6,2,3.8,matte,.38,.27);
     box(1,-25.65,16.45,1,1.2,.56,red,.27,.1);
     box(-31,31.62,-1,22,11,1.58,black,2.75,.55,'y');
     box(-31,32.31,-1,18.7,8.8,1.29,red,2.3,.53,'y');
     drum(-13,32.17,-1,4.18,.76,black,'y');
     drum(-13,32.61,-1,2.92,.42,steel,'y');
     label(-13,32.99,-1,3,2.8,'24','#141314','y');
     box(22,20,-13.1,16.65,10.2,2.46,black,2,.54);
     box(22,20,-14.4,12,7.2,.48,[.045,.098,.125,3],1.2,.2);
     for(let i=0;i<11;i++)box(-33+1.54*i,20,-13.6,.84,12,1.21,matte,.27,.22);
     label(0,-12,-13.5,21,3,'MADE IN JAPAN','#d9d8d9','back');
     drum(-19,-31.7,0,7.75,1.37,matte,'y');
     drum(33,-31.9,0,5,1.28,chrome,'y');drum(33,-32.59,0,2.6,.38,black,'y');
   }
   if(index===1)rangefinder();else slr(index===2);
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
   const a=yaw,b=pitch,compact=selected===1;
   const d=compact?340:505;
   // Keep the near corner and lens within the frame even when looking down
   // at a side view. Use a smooth bound to avoid snapping between corners.
   const span=(compact?121:170)*(1+Math.abs(sin(b))*(compact ? .88 : .74)*(.68+.32*sin(a)**2));
   const scale=2*d/span;
   gl.viewport(0,0,w,h);
   gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   gl.uniform3f(proj,scale,w/h*scale,d);
   gl.uniform3f(center,0,compact?0:2-9*sin(b),compact?2:7);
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
   yaw=index===1?-.29:.405;pitch=index===1?.20:.19;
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
