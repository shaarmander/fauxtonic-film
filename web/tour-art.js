// Draw only while the tour is visible. Coordinates are shared by the emulsion,
// the moving light front, the microscope and its leaders. Layer spacing and
// ray angles are expanded for clarity. Actual HP5 grain data are in tourPatch.
function makeFilmFlight(canvas,digital,negative,positive){
 const g=canvas.getContext('2d'),patch=ASSETS.tourPatch;
 const {sin,cos,PI,abs,min,max,hypot,exp}=Math,tau=PI*2;
 const limit=x=>clamp(x,0,1),mix=(a,b,t)=>a+t*(b-a);
 function ramp(a,b,v){const t=limit((v-a)/(b-a));return t*t*(3-2*t)}
 let seed=745816;
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const dots=Array.from({length:154},()=>[rand(),rand(),rand(),rand()]);
 const tint=['#fff3cd','#d2baff','#ffca72','#78ebef','#bea3ff','#89e6cb','#ffabb5','#b492dc'];
 const shade=['#643e32','#664989','#994624','#166670','#4d318d','#285e64','#813f64','#171123'];
 const thickness=[3,10,28,6,65,6,17,12];
 const source=patch.center,hero=patch.hero;
 const grains=patch.grains.slice().sort((a,b)=>b[2]-a[2]);
 const selected=hero[7];
 const cached=[];
 let scale,half,p,time,spacing,front,tilt,angle,view,develop,fix,scan,font;
 function path(points){g.beginPath();g.moveTo(...points[0]);for(let i=1;i<points.length;i++)g.lineTo(...points[i])}
 function line(points,col,width=1){path(points);g.strokeStyle=col;g.lineWidth=width;g.stroke()}
 function poly(points,fill,edge,w=1){
   path(points);g.closePath();
   if(fill){g.fillStyle=fill;g.fill()}
   if(edge){g.strokeStyle=edge;g.lineWidth=w;g.stroke()}
 }
 function circle(x,y,r,fill,edge,w=1){
   g.beginPath();g.arc(x,y,r,0,tau);
   if(fill){g.fillStyle=fill;g.fill()}
   if(edge){g.strokeStyle=edge;g.lineWidth=w;g.stroke()}
 }
 function glow(x,y,r,col){
   const v=g.createRadialGradient(x,y,0,x,y,r);
   v.addColorStop(0,col+'de');v.addColorStop(.24,col+'52');v.addColorStop(1,col+'00');
   g.fillStyle=v;g.fillRect(x-r,y-r,2*r,2*r);
 }
 function sheetTexture(i){
   if(cached[i])return cached[i];
   const a=document.createElement('canvas');a.width=900;a.height=600;
   const c=a.getContext('2d');
   const grad=c.createLinearGradient(0,0,860,640);
   for(const [at,color] of [[0,tint[i]],[.17,shade[i]],[.45,tint[i]],[.65,shade[i]],[1,tint[i]]])
     grad.addColorStop(at,color);
   c.fillStyle=i===7?'#1c1227':grad;c.fillRect(0,0,900,600);
   if(i===2){
     for(let n=0;n<6300;n++){
       const x=rand()*900,y=rand()*600,r=1.1+rand()**2*7;
       c.fillStyle=rand()<.6?'#5d250d92':'#ffda82';
       c.beginPath();c.moveTo(x-r,y);c.lineTo(x,y-r);c.lineTo(x+r,y);c.lineTo(x,y+r);
       c.fill();c.fillStyle='#fff2cc9f';c.beginPath();
       c.moveTo(x-r,y);c.lineTo(x,y-r);c.lineTo(x+.5*r,y+.25*r);c.fill();
     }
   }else{
     for(let j=0;j<5300;j++){
       c.fillStyle=rand()<.45?'#fff7ed44':'#18122923';
       c.fillRect(rand()*900,rand()*600,rand()*3,rand()*3);
     }
     if(i===3||i===5||i===6)for(let y=0;y<600;y+=10){
       c.beginPath();c.moveTo(0,y);c.bezierCurveTo(240,y-28,545,y+25,900,y);
       c.strokeStyle=tint[i]+'59';c.lineWidth=2;c.stroke();
     }
   }
   c.strokeStyle=tint[i];c.lineWidth=2;c.strokeRect(12,53,876,494);
   c.globalCompositeOperation='destination-out';
   for(let j=0;j<15;j++)for(const y of [13,560]){
     c.beginPath();c.roundRect(13+59.5*j,y,36,26,5);c.fill();
   }
   return cached[i]=a;
 }
 // Measure each bundle at its own location in the launch photograph.
 let beams=null;
 function illuminate(){
   const a=document.createElement('canvas');a.width=33;a.height=21;
   const c=a.getContext('2d');c.drawImage(digital,0,0,33,21);
   const rgb=c.getImageData(0,0,33,21).data;
   const out=[];
   for(let j=0;j<21;j++)for(let i=0;i<33;i++){
     const k=4*(j*33+i);
     const L=.213*(rgb[k]/255)**2.2+.715*(rgb[k+1]/255)**2.2+.072*(rgb[k+2]/255)**2.2;
     out.push([(i+.5)/33,(j+.5)/21,Math.sqrt(L),rand(),rand()]);
   }
   beams=out;
 }
 // A continuous camera path in exploded layer coordinates. Project a common
 // point on successive coatings with changing azimuth, depth and foreshortening.
 function plane(layer,u,v,depth=0){
   const y=(layer-p)*spacing;
   const k=view*clamp(1-y*.00054,.72,1.32);
   const x=(u-.5)*584*k,z=(v-.5)*390*k;
   const a=angle,b=cos(a),c=sin(a);
   const swell=layer===6?sin(p*2.3+time)*6*(2*u-1)**2:0;
   return [x*b-z*c+tilt*22*sin(.81*layer+.28*p),y+depth+tilt*swell+(x*c+z*b)*(1-.61*tilt)];
 }
 function layer(i,opacity){
   const d=abs(i-p);
   if(d>2.42)return;
   const face=opacity*(1-ramp(.45,2.42,d))*(i?tilt:1);
   if(face<.008)return;
   const pts=[[0,0],[1,0],[1,1],[0,1]].map(uv=>plane(i,...uv));
   const dep=thickness[i]*tilt*view;
   const lower=pts.map(([x,y])=>[x,y+dep]);
   g.save();
   g.globalAlpha=face*(i===0?1:.7);
   if(i){
     for(const j of [2,angle>=0?1:3]){
       const n=(j+1)%4;
       poly([pts[j],pts[n],lower[n],lower[j]],shade[i],tint[i]+'b5',1.5);
     }
     if(i===4){
       for(let j=1;j<6;j++)line([pts[2],pts[3]].map(([x,y])=>[x,y+dep*j/6]),'#dfd2ff5c',1.1);
     }
   }
   g.save();
   const [[x,y],[u,v],,[a,b]]=pts;
   g.transform((u-x)/900,(v-y)/900,(a-x)/600,(b-y)/600,x,y);
   g.globalAlpha=face*(i===0?1:i===2?.91:i===7?.96:.48);
   g.drawImage(i?sheetTexture(i):digital,0,0,900,600);
   if(i>0){
     g.globalCompositeOperation='screen';
     const t=450+440*sin(1.8*p+.55*i+.28*time);
     const shine=g.createLinearGradient(t-180,0,t+70,200);
     shine.addColorStop(0,'#fffaff00');shine.addColorStop(.48,'#fffaff63');shine.addColorStop(1,'#fffaff00');
     g.fillStyle=shine;g.fillRect(0,0,900,600);
   }
   g.restore();
   g.globalAlpha=face*(i?.87:1);
   poly(pts,null,i?tint[i]:'#ffdeb1aa',d<.51?2:1);
   g.restore();
 }
 function beamPoint(u,v,z){
   const b=limit(z/2),drift=limit((z-3.6)/1.6);
   return plane(z,u+.062*b+.075*drift,v-.012*b);
 }
 function waveZ(u,v){
   return front-.21*((2*u-1)**2+(2*v-1)**2)+.035*sin(9*u+4*v+time*2+p*3);
 }
 function light(opacity){
   if(opacity<=0)return;
   const energy=(1-.36*ramp(1.7,2.4,p))*(1-.97*ramp(6.82,7.39,p));
   g.save();g.globalCompositeOperation='lighter';
   // Front surface. The light field is curved and each part advances to the
   // next interface at its own time. Smaller packets pass through while idle.
   for(let h=0;h<4;h++){
     const side=[];
     for(let j=0;j<=26;j++){const u=.035+.93*j/26;side.push(beamPoint(u,.93,waveZ(u,.93)-h*.041))}
     for(let j=26;j>=0;j--){const u=.035+.93*j/26;side.push(beamPoint(u,.07,waveZ(u,.07)-h*.041))}
     g.globalAlpha=opacity*energy*(.078-h*.014);poly(side,'#ffb554');
   }
   for(let j=0;j<9;j++){
     const v=.06+.88*j/8,points=[];
     for(let i=0;i<=28;i++){
       const u=.04+.92*i/28;points.push(beamPoint(u,v,waveZ(u,v)));
     }
     g.globalAlpha=opacity*energy*(j===8?.71:.24);
     line(points,'#ffe2a3',j===8?2.6:1.3);
   }
   for(const [u,v,L,r,f] of beams){
     const z=waveZ(u,v);
     const pt=beamPoint(u,v,z),a=opacity*energy;
     if(r<.13||L>.45){
       const prev=beamPoint(u,v,max(0,z-1.45));
       g.globalAlpha=a*(.12+.39*L);
       line([prev,pt],'#ffc374',.7+L*1.6);
       const head=z-((r*7+f+time*.72+p*.41)%1)*1.43;
       if(head>0){
         const pulse=beamPoint(u,v,head);
         g.globalAlpha=a*(.56+.4*f);
         line([beamPoint(u,v,max(0,head-.081)),pulse],'#fff1bc',1.4+L);
         circle(...pulse,1.25+L*2,'#fffce2');
       }
     }
     g.globalAlpha=a*min(1,.16+L*1.84+.12*sin(f*22+time*2));
     circle(...pt,.86+3.8*L,'#ffd69a');
     if(L>.39||r<.026)glow(...pt,9+L*16,'#ffb03b');
   }
   // A partial reflection travels back toward the lens at the interfaces.
   for(const z of [1,3,4,5,7]){
     const a=1-ramp(.15,1,abs(z-p));if(a<=0)continue;
     const start=beamPoint(.23,.5,z);
     const end=beamPoint(.07,.5,z-.56);
     g.globalAlpha=a*opacity*(z===7?.27:.68);
     line([beamPoint(.33,.5,z-.56),start,end],'#d2c8ff',1.4);
     const s=(time*.83+p*.8)%1;
     glow(mix(start[0],end[0],s),mix(start[1],end[1],s),10,'#a5baff');
   }
   g.restore();
   const origin=beamPoint(...source,front);
   g.save();g.globalAlpha=opacity*energy;
   glow(...origin,35,'#ffac39');circle(...origin,5,'#fff8df');
   line([beamPoint(...source,max(0,front-.36)),origin],'#fffadd',2.3);
   g.restore();
 }
 // Reassemble the film into its gate. The same negative stays under the
 // developing bath, then passes under a moving line scanner.
 function gate(u,v){
   const s=1-ramp(7.32,9.6,p),a=.34*s-.1*sin((p-9.6)*2)*ramp(9.6,10,p)*(1-ramp(10,11,p));
   const w=560+92*sin(PI*ramp(7.55,10.9,p));
   const x=(u-.5)*w,y=(v-.5)*w*2/3;
   return [x*cos(a)-y*sin(a),(x*sin(a)+y*cos(a))*(1-.55*s)+s*110];
 }
 function negativeGate(opacity){
   if(opacity<=0)return;
   const [[x,y],[a,b],[c,d]]=[gate(0,0),gate(1,0),gate(0,1)];
   g.save();g.globalAlpha=opacity;
   g.transform((a-x)/600,(b-y)/600,(c-x)/400,(d-y)/400,x,y);
   const paper=ramp(10.38,10.98,p);
   g.fillStyle='#13111b';g.fillRect(-16,-32,632,464);
   g.strokeStyle='#eddaf690';g.lineWidth=2;g.strokeRect(-16,-32,632,464);
   for(let i=0;i<14;i++)for(const ypos of [-25,406]){
     g.fillStyle='#7e7184';g.beginPath();g.roundRect(8+i*43,ypos,23,18,4);g.fill();
   }
   g.globalAlpha=opacity*paper;g.fillStyle='#fff5dd';g.fillRect(-16,-32,632,464);
   g.globalAlpha=opacity;g.drawImage(negative,0,0,600,400);
   const fog=1-ramp(8.52,9.43,p);
   if(fog>0){
     g.save();g.beginPath();g.rect(0,0,600,400);g.clip();
     g.globalAlpha=opacity*(.36*fog+.63*(1-ramp(7.53,8.48,p)));
     const bath=g.createLinearGradient(0,0,0,400);
     bath.addColorStop(0,'#786375');bath.addColorStop(1,'#bd9a75');
     g.fillStyle=bath;g.fillRect(0,0,600,400);
     for(const [u,v,r,h] of dots){
       const yy=400*((v+.15*p+time*.019*h)%1);
       g.globalAlpha=opacity*fog*(.24+r*.24);
       circle(u*600+4*sin(time*.86+h*41),yy,1+4*h,'#ffdec3');
     }
     for(let k=0;k<3;k++){
       const yy=540*((p<8.49?develop:fix)) -70-k*18;
       const pts=[];
       for(let x=0;x<=600;x+=6)pts.push([x,yy+10*sin(x/81+time*.64)+5*sin(x/29+time)]);
       g.globalAlpha=opacity*(.47-k*.12);
       poly([...pts,[600,0],[0,0]],p<8.49?'#46305a49':'#52cfe031');
       line(pts,p<8.49?'#ebc5ff':'#bcf7ff',2);
     }
     g.restore();
   }
   if(scan>0){
     g.save();g.beginPath();g.rect(0,0,600,400*scan);g.clip();
     g.drawImage(positive,0,0,600,400);g.restore();
   }
   const scanning=ramp(9.34,9.59,p)*(1-ramp(10.51,10.84,p));
   if(scanning){
     const y=scan*400;
     g.globalAlpha=opacity*scanning;
     const bar=g.createLinearGradient(0,y-30,0,y+30);
     bar.addColorStop(0,'#ffcb7200');bar.addColorStop(.5,'#ffe6a9d5');bar.addColorStop(1,'#ffcb7200');
     g.fillStyle=bar;g.fillRect(-5,y-30,610,60);
     line([[-5,y],[605,y]],'#fffcdf',3.6);
     for(let j=0;j<64;j++)circle((j+.5)*600/64,y,1.5+1.1*sin(4*time+j),'#fff');
   }
   g.restore();
 }
 function interpolate(steps,values,t){
   let i=1;while(i<steps.length-1&&steps[i]<t)i++;
   return mix(values[i-1],values[i],limit((t-steps[i-1])/(steps[i]-steps[i-1])));
 }
 // Optical section at the selected grain's depth. Crystal facets and dots are
 // explanatory marks. Their envelopes and chemistry are from the HP5 solve.
 function microscope(radius){
   const exposure=p<5;
   const zoom=exposure?ramp(1.23,2.32,p):.66+.26*sin((p-7.7)*2.51);
   const field=mix(14.2,6.1,zoom);
   const k=2*radius/field;
   const phase=ramp(1.35,2.07,p);
   const focus=hero[2]-(1-zoom)*2.4+.15*sin(time*.7);
   const t=develop*patch.dev.at(-1),ft=patch.fix.at(-1)*fix;
   const state=patch.curves.map(c=>[interpolate(patch.dev,c.Ag,t),
     interpolate(patch.dev,c.bath,t),interpolate(patch.fix,c.halide,ft)]);
   const back=g.createRadialGradient(0,0,0,0,0,radius);
   back.addColorStop(0,exposure?'#645046':'#d6bd9e');back.addColorStop(1,exposure?'#302239':'#644d65');
   g.fillStyle=back;g.fillRect(-radius,-radius,2*radius,2*radius);
   for(const [a,b,z,d,hits,on,cell,id] of grains){
     const dz=z-focus,x=k*(a-hero[0]+dz*.065*(1-zoom)),y=k*(b-hero[1]);
     if(hypot(x,y)>radius+k*d/2||abs(dz)>2.7)continue;
     const [silver,bath,halide]=state[cell];
     const metal=on*silver;
     const salt=(1-metal)*halide;
     if(salt+metal<.002)continue;
     const alpha=(1-ramp(.03,2.7,abs(dz)))*.88+.12;
     const q=id%133;
     const lit=limit(phase*2-(q%10)/10);
     const r=k*d*.5*Math.cbrt(salt+.43*metal);
     const color=bath>.1?'#ffe0a4':'#ffe3aa';
     g.save();g.translate(x,y);g.rotate(q*.76);
     g.globalAlpha*=alpha;
     if(salt>.002){
       g.save();g.globalAlpha*=Math.min(1,salt*2);
       const P=[];
       for(let j=0;j<6;j++)P.push([cos(j*tau/6)*r,sin(j*tau/6)*r]);
       poly(P,color,'#f8c272',.65);
       for(let j=0;j<6;j++)poly([P[j],P[(j+1)%6],[-r*.18,r*.24]],
         ['#ffba5cc7','#ec874c9b','#965939ae','#4a2d396f','#fef5dfa3','#fffcebce'][(q+j)%6]);
       g.restore();
     }
     if(lit&&on){
       if(exposure&&hits&&id===selected){
         g.save();g.globalAlpha*=.28+.25*sin(time*3)**2;
         glow(0,0,r*1.5,'#ffd575');g.restore();
       }
       const size=clamp(r*(metal*.85+lit*.13),.8,r);
       circle(0,0,size,'#201627');
       const n=id===selected?48:9;
       for(let j=0;j<n;j++){
         const f=(q*3.4+j*2.4),l=size*(.28+.75*j/n);
         circle(l*cos(f),l*sin(f),size*(.08+.25*(j%5)/5),j%3?'#15121d':'#39253f');
       }
     }
     g.restore();
   }
   if(exposure){
     const hit=(time*.61+p*1.37)%1;
     const x=(hit-1)*radius*.55,y=(hit-1)*radius;
     line([[x-radius*.22,y-radius*.4],[x,y]],'#fff3bc',2);
     glow(x,y,17,'#ffce69');circle(x,y,3.6,'#fffad3');
   }else{
     const strength=state[hero[6]][1]*(1-fix);
     g.save();g.globalAlpha*=strength*.76;
     for(let j=0;j<35;j++){
       const [x,y,f]=dots[j];
       circle((2*x-1)*radius,(((y+time*.14+develop+fix)%1)*2-1)*radius,1.2+f*1.9,fix?'#76f5ff':'#ccbdff');
     }
     g.restore();
   }
   const approach=exposure?phase:1;
   const r=k*hero[3]*.5+.04*radius;
   g.save();g.globalAlpha*=approach;g.strokeStyle='#fff9eb';g.lineWidth=2.3;
   for(let i=0;i<4;i++){g.beginPath();g.arc(0,0,r,i*PI/2+.18,i*PI/2+1.04);g.stroke()}
   g.restore();
   // Physical scale inside the field of view.
   const bar=field>10?2:1;
   const label=bar+' µm';
   const size=min(radius*.193,font*.94);
   g.font='bold '+size+'px monospace';g.textBaseline='middle';
   const halfLen=(k*bar+g.measureText(label).width+10)/2;
   g.fillStyle='#14101bdb';g.fillRect(-halfLen-7,radius*.53,halfLen*2+14,size*1.45);
   const y=radius*.53+size*.725;
   line([[-halfLen,y],[-halfLen+k*bar,y]],'#fff',3.1);
   g.fillStyle='#fff';g.fillText(label,-halfLen+k*bar+10,y+1);
 }
 function loupe(point,visibility,type){
   if(visibility<.002)return;
   const radius=type==='silver'?132:109;
   const r=radius*(.72+.28*visibility);
   const x=361-r,y=-half+r+12;
   const dx=point[0]-x,dy=point[1]-y,m=hypot(dx,dy)||1;
   g.save();g.globalAlpha=visibility;
   if(m>r){
     const v=[x+dx*r/m,y+dy*r/m];
     line([point,v],'#17121cc2',4.5);line([point,v],'#f7edff',1.75);
     circle(...point,10,'#120b1a78','#fff8df',2);circle(...point,2.8,'#fffdf0');
   }
   g.translate(x,y);
   g.shadowBlur=22*scale;g.shadowColor='#000d';
   circle(0,0,r+6,'#1a1323','#d7bef7',1.6);g.shadowBlur=0;
   g.save();circle(0,0,r);g.clip();
   if(type==='silver')microscope(r);
   else if(type==='pixels'){
     const w=11-4*ramp(0,.66,p);
     g.imageSmoothingEnabled=false;
     const size=2*r/w;
     const [u,v]=source;
     g.drawImage(digital,u*640-w/2,v*427-w/2,w,w,-r,-r,2*r,2*r);
     for(let i=-6;i<=6;i++){
       const l=(i+.5)*size;
       line([[-r,l],[r,l]],'#e5dfff55');line([[l,-r],[l,r]],'#e5dfff55');
     }
     g.strokeStyle='#ffcf8c';g.lineWidth=2.65;g.strokeRect(-size/2,-size/2,size,size);
   }else{
     const u=.5,v=clamp(scan,.13,.87),w=126;
     const edge=limit(.5+(scan-v)*801/w);
     g.drawImage(negative,u*1200-w/2,v*801-w/2,w,w,-r,-r,2*r,2*r);
     g.save();g.beginPath();g.rect(-r,-r,2*r,2*r*edge);g.clip();
     g.drawImage(positive,u*1200-w/2,v*801-w/2,w,w,-r,-r,2*r,2*r);g.restore();
     const my=r*(2*edge-1);
     line([[-r,my],[r,my]],'#ffe9ba',2.8);
     for(let i=-10;i<10;i++)line([[i*r/9,my-6],[i*r/9,my+6]],'#fffced',1.4);
   }
   g.restore();
   circle(0,0,r,null,'#fffdf1',2.4);
   for(let j=0;j<36;j++){
     const q=j*tau/36;
     line([[cos(q)*(r+1),sin(q)*(r+1)],[cos(q)*(r+(j%3?4:7)),sin(q)*(r+(j%3?4:7))]],'#e2c6ffdc',1.45);
   }
   g.restore();
 }
 // Callouts stay in a safe margin while their leaders move with the subject.
 function note(text,anchor,top,opacity,ink){
   if(opacity<.01)return;
   g.save();g.globalAlpha=opacity;
   g.font='500 '+font+'px "DM Sans", sans-serif';g.textBaseline='middle';
   const w=g.measureText(text).width+font*1.24,h=font*1.83;
   const x=top?-357:357-w,y=top?-half+font*1.6:half-font*1.66;
   const join=[top?x+w*.4:x+w*.7,y+(top?1:-1)*h/2];
   const wing=[join[0],mix(join[1],anchor[1],.4)];
   line([join,wing,anchor],'#140e1dbc',4.6);
   line([join,wing,anchor],ink,1.85);
   circle(...anchor,5,ink,'#1f122b',1.45);
   g.fillStyle='#17101eee';g.strokeStyle=ink+'a6';g.lineWidth=1.6;
   g.beginPath();g.roundRect(x,y-h/2,w,h,font*.43);g.fill();g.stroke();
   g.fillStyle=ink;g.fillText(text,x+font*.62,y+.6);
   g.restore();
 }
 function annotate(i,a){
   const plate=(u,v,d=0)=>plane(i,u,v,d);
   const at=(u,v,z)=>beamPoint(u,v,z);
   let first,last;
   switch(i){
     case 0:first=['Source pixels',plane(0,...source)];last=['Bright lamp',plane(0,.59,.93)];break;
     case 1:first=['Reflected light',at(.085,.5,.53)];last=['Wavefront',at(.67,.69,waveZ(.67,.69))];break;
     case 2:first=['Silver halide',plate(.19,.26)];last=[hero[4]+' hits on one grain',at(...source,2)];break;
     case 3:first=['Bond to base',plate(.22,.19)];last=['Light passes through',at(.62,.71,front)];break;
     case 4:first=['Light spreads',at(.24,.42,front)];last=['125 µm support',plate(.7,1,31)];break;
     case 5:first=['Faint reflection',at(.1,.5,4.54)];last=['Rear bond',plate(.76,.78)];break;
     case 6:first=['Gelatin backing',plate(.19,.43)];last=['Balances curl',plate(.83,1,8)];break;
     case 7:first=['Stray light',at(.15,.53,6.52)];last=['Absorbing dye',plate(.8,.81)];break;
     case 8:first=['Developer',gate(.2,clamp(develop,.05,.91))];
       last=[Math.round(100*interpolate(patch.dev,patch.curves[hero[6]].Ag,develop*patch.dev.at(-1)))+'% converted to silver',gate(...source)];break;
     case 9:first=['Fixer',gate(.21,clamp(fix,.07,.88))];last=['Silver remains',gate(...source)];break;
     case 10:first=['Positive scan',gate(.24,min(.13,scan*.5))];last=['Detector line',gate(.85,scan)];break;
     case 11:first=['Developed print',gate(.11,.18)];last=['Lamp detail',gate(.59,.93)];break;
   }
   note(...first,true,a,'#f0ddff');note(...last,false,a,'#ffdc9a');
 }
 function draw(progress,seconds){
   const W=canvas.clientWidth,H=canvas.clientHeight;
   if(!W||!H||![digital,negative,positive].every(im=>im.naturalWidth))return;
   if(!beams)illuminate();
   const px=min(2,devicePixelRatio||1);
   if(canvas.width!==Math.round(W*px)||canvas.height!==Math.round(H*px)){
     canvas.width=Math.round(W*px);canvas.height=Math.round(H*px);
   }
   scale=min(W/760,H/650);half=min(485,H*.427/scale);
   font=clamp(12.7/scale,17,32);
   p=progress;time=seconds;
   const travel=ramp(0,.84,p),end=ramp(7.14,7.97,p);
   tilt=travel;spacing=clamp(half*.77,204,323);
   view=1+travel*(.085+.125*sin(p*2.57-2.4))+.23*exp(-((p-2)**2)/.22);
   angle=tilt*(.245+.255*sin(1.15*p+.5)+.027*sin(time*.66));
   front=p+.126+.052*sin(time*1.89);
   develop=ramp(7.5,8.48,p);fix=ramp(8.48,9.52,p);scan=ramp(9.34,10.66,p);
   g.setTransform(px,0,0,px,0,0);g.clearRect(0,0,W,H);
   g.translate(W/2,H*.445);g.scale(scale,scale);
   g.lineCap='round';g.lineJoin='round';
   g.save();
   const trip=travel*(1-end);
   if(trip>0){
     g.globalAlpha=trip;
     glow(0,0,360,'#482a5a');
     for(const [u,v,q,f] of dots){
       const x=(u-.5)*805+q*29*sin(p+f),y=((v+38-p*(.16+q*.43)+.016*time)%1-.5)*2*half;
       circle(x,y,1+1.6*q,'#ffeed649');
     }
     g.setLineDash([4,9]);
     for(const [u,v] of [[.035,.07],[.965,.93],[.965,.07],[.035,.93]]){
       const coords=[];
       for(let i=0;i<8;i++)coords.push(plane(i,u,v));
       line(coords,'#dab6ff66',1.3);
     }
     g.setLineDash([]);
   }
   g.restore();
   for(let i=7;i>=0;i--)layer(i,1-end);
   light(ramp(.06,.47,p)*(1-end));
   negativeGate(end);
   // Feather only the travelling film. Lens, scales and annotations stay sharp.
   g.save();g.globalCompositeOperation='destination-out';
   const edge=g.createLinearGradient(0,-half,0,half);
   edge.addColorStop(0,'black');edge.addColorStop(.15,'transparent');
   edge.addColorStop(.85,'transparent');edge.addColorStop(1,'black');
   g.fillStyle=edge;g.fillRect(-W/scale,-H/scale,2*W/scale,2*H/scale);g.restore();
   loupe(plane(0,...source),1-ramp(.12,.68,p),'pixels');
   loupe(beamPoint(...source,2),ramp(1.25,1.81,p)*(1-ramp(2.27,2.75,p)),'silver');
   loupe(gate(...source),ramp(7.46,7.97,p)*(1-ramp(9.19,9.58,p)),'silver');
   loupe(gate(.5,clamp(scan,.13,.87)),ramp(9.56,9.91,p)*(1-ramp(10.48,10.96,p)),'scanner');
   // Hand over the same label positions without superimposing two words.
   const scene=Math.round(p);
   annotate(scene,1-.9*ramp(.36,.5,abs(scene-p)));
 }
 return draw;
}
