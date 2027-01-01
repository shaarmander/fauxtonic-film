// The scroll position is the playhead. The photograph and both end plates
// are registered scans. The expanded coating stack is a scale illustration.
function filmTour({pause,enter}){
 const root=$('tour'),canvas=$('tourArt'),g=canvas.getContext('2d');
 const chapters=all('#tourStory>div'),end=chapters.length-1;
 const digital=$('demoDigital'),negative=$('tourNeg'),print=$('tourPositive');
 let pending=0,idx=0,positions=[],current=-1;
 const motion=matchMedia('(prefers-reduced-motion: reduce)');
 const names=['Digital image','Protective coat','Emulsion','Adhesion','Acetate','Adhesion','Anti-curl','Anti-halation'];
 const tint=['#f5c987','#d8c9ff','#ffcd78','#a0e6ec','#bda8ff','#b2f5da','#f4bbc0','#b49bce'];
 const shade=['#705337','#654d8b','#ab5b2a','#27636c','#503d8d','#32655c','#854056','#261834'];
 const depth=[4,7,22,4,29,4,11,8];
 let seed=1861;
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const dots=Array.from({length:3200},()=>[random(),random(),random(),random()]);
 const rays=Array.from({length:35},()=>[random(),random(),random()]);
 const ease=x=>{x=clamp(x,0,1);return x*x*(3-2*x)};
 function path(a){g.beginPath();a.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y))}
 function polygon(a,fill,stroke){
   path(a);g.closePath();if(fill){g.fillStyle=fill;g.fill()}
   if(stroke){g.strokeStyle=stroke;g.stroke()}
 }
 function line(a,c,width=1){path(a);g.strokeStyle=c;g.lineWidth=width;g.stroke();g.lineWidth=1}
 function sheet(index,y,tilt,scale,alpha,front){
   const w=540*scale,h=360*scale,angle=.39*tilt;
   // Orthographic projection of a rectangular film gate rotated about two axes.
   const a=Math.cos(angle),b=Math.sin(angle),v=1-.555*tilt;
   const pt=(x,z)=>[a*(x-.5)*w-b*(z-.5)*h,y+v*(b*(x-.5)*w+a*(z-.5)*h)];
   const c=[pt(0,0),pt(1,0),pt(1,1),pt(0,1)],dy=depth[index]*tilt*scale;
   const lower=c.map(([x,t])=>[x,t+dy]);
   const base=shade[index],bright=tint[index];
   g.save();g.globalAlpha=alpha;
   if(dy>0){
     polygon([c[1],c[2],lower[2],lower[1]],base,bright+'88');
     polygon([c[3],c[2],lower[2],lower[3]],base,bright+'88');
     if(index===4)for(let k=1;k<5;k++)line([c[3],c[2]].map(([x,t])=>[x,t+dy*k/5]),bright+'55');
   }
   g.save();g.transform(a*w/540,b*v*w/540,-b*h/360,a*v*h/360,...c[0]);
   if(index===0)g.drawImage(digital,0,0,540,360);
   else{
     const grad=g.createLinearGradient(0,0,510,375);
     grad.addColorStop(0,bright+'b3');grad.addColorStop(.25,base+'ee');
     grad.addColorStop(.56,bright+'91');grad.addColorStop(.73,base+'da');grad.addColorStop(1,bright+'bf');
     if(index===7)g.fillStyle='#150f20';else g.fillStyle=grad;
     g.fillRect(0,0,540,360);
     if(index===2){
       for(const [x,z,r,q] of dots){
         const j=270*2*x,k=z*360,o=1.6+3.9*r*r;
         polygon([[j,k-o],[j+o,k],[j,k+o],[j-o,k]],q<.28?'#ffcf78':q<.78?'#ffd9a081':'#fffced');
         polygon([[j,k-o],[j+o,k],[j,k+o]],'#714733ac');
       }
     }else{
       if(index===3||index===5||index===6){
         for(let j=0;j<360;j+=9){
           g.beginPath();g.moveTo(0,j);g.bezierCurveTo(120,j-12,365,j+12,540,j);
           g.strokeStyle=bright+'55';g.stroke();
         }
       }
       for(const [x,z,r] of dots){
         g.fillStyle=index===7?'#b29bce4f':'#ffffff45';
         g.fillRect(x*540,z*360,1.4*r+.5,1.3);
       }
     }
     for(let j=0;j<14;j++)for(const k of [10,335]){
       g.fillStyle='#140e20a6';g.beginPath();g.roundRect(12+37.7*j,k,23,15,3);g.fill();
     }
     g.lineWidth=1.3;g.strokeStyle=bright+'99';g.strokeRect(7,32,526,296);
   }
   g.restore();g.lineWidth=front?2:1;
   polygon(c,null,bright);g.restore();
   return pt;
 }
 function draw(p){
   const W=canvas.clientWidth,H=canvas.clientHeight;
   const px=Math.min(2,devicePixelRatio||1);
   if(canvas.width!==Math.round(W*px)||canvas.height!==Math.round(H*px)){
     canvas.width=W*px;canvas.height=H*px;
   }
   const k=Math.min(W/770,H/610);
   g.setTransform(px,0,0,px,0,0);g.clearRect(0,0,W,H);
   g.translate(W/2,H*.47);g.scale(k,k);
   const rt=H/k;
   const tilt=ease(p/.88);
   const centers=i=>(i-p)*Math.min(232,rt*.318);
   if(p<8.25){
     const opacity=1-ease((p-7.25)/.98);
     // Guides share exact corners with the planes.
     if(p>0)for(const x of [-226,226]){
       g.setLineDash([4,8]);line([[x,-rt*.37],[x,rt*.38]],'#ebcfff38');g.setLineDash([]);
     }
     for(let i=7;i>=0;i--){
       const d=Math.abs(p-i);
       if(d>2.35)continue;
       const active=1-ease(d);
       const alpha=opacity*(1-ease(d/2.35))*(.53+.47*active)*(i>0?tilt:1);
       const y=centers(i);
       const pt=sheet(i,y,tilt,1-.11*tilt,alpha,d<.51);
       if(i&&d<.88){
         g.save();g.globalAlpha=active*opacity;
         const [x,top]=pt(.84,.9);
         line([[x,top],[x+25,top+37],[x+100,top+37]],'#fff8df',1.6);
         g.fillStyle='#fff8df';g.beginPath();g.arc(x,top,4,0,Math.PI*2);g.fill();
         g.font='600 20px monospace';g.fillText('0'+i,x+107,top+45);
         g.restore();
       }
       if(i<7&&p>.05){
         for(const [x,z,f] of rays){
           const a=pt(.08+.84*x,.14+.72*z);
           const t=(f+p*1.4)%1;
           const slope=(x-.5)*(i>3?36:9);
           const b=[a[0]+slope,a[1]+centers(1)-centers(0)];
           const c=[a[0]+slope*t,a[1]+(b[1]-a[1])*t];
           g.globalAlpha=alpha*tilt;
           line([a,b],i===0?'#ffdea572':'#ffeec83d',1.1);
           line([[c[0]-slope*.12,c[1]-20],c],'#ffe5b2bc',1.75);
           g.fillStyle='#fff5d3';g.beginPath();g.arc(...c,2.65,0,Math.PI*2);g.fill();
           g.globalAlpha=1;
         }
       }
     }
   }
   if(p>7.25){
     g.save();
     const fade=ease((p-7.25)/.94);
     g.globalAlpha=fade;
     const turn=1-ease((p-7.26)/1.3);
     g.translate(0,180*turn);
     g.scale(1,1-.51*turn);g.rotate(.375*turn);
     const frame=[[-286,-206],[286,-206],[286,206],[-286,206]];
     polygon(frame,p>10.6?'#f5eada':'#201b2a','#eed7fc80');
     g.drawImage(negative,-270,-180,540,360);
     const clear=ease((p-8.0)/1.15);
     if(clear<1){
       for(const [x,z,r,q] of dots){
         const j=x*540-270,l=z*360-180;
         if(q>.45+Math.sin(4*x)*.08&&z<clear)continue;
         g.globalAlpha=fade*.68*(1-clear);
         const d=2.2+6*r;
         polygon([[j-d,l],[j,l-d],[j+d,l],[j,l+d]],q<.37?'#211c27':'#fecc82');
       }
     }
     g.globalAlpha=fade;
     const a=ease((p-9.35)/1.37);
     if(a>0){
       g.save();g.beginPath();g.rect(-270,-180,540,360*a);g.clip();g.drawImage(print,-270,-180,540,360);g.restore();
       if(a<1){
         g.shadowBlur=18;g.shadowColor='#ffa151';
         line([[-270,-180+a*360],[270,-180+a*360]],'#fffacb',4);
       }
     }
     g.restore();
   }
   const veil=g.createLinearGradient(0,-rt*.47,0,rt*.53);
   veil.addColorStop(0,'#000');veil.addColorStop(.105,'#0000');veil.addColorStop(.77,'#0000');veil.addColorStop(.925,'#000');
   g.globalCompositeOperation='destination-out';g.fillStyle=veil;
   g.fillRect(-W/k,-rt,W*2/k,rt*2);g.globalCompositeOperation='source-over';
 }
 function paint(){
   pending=0;if(root.hidden)return;
   const y=root.scrollTop;
   let i=0;while(i<end-1&&positions[i+1]<=y)i++;
   const p=i+clamp((y-positions[i])/Math.max(1,positions[i+1]-positions[i]),0,1);
   idx=Math.round(p);
   root.style.setProperty('--progress',((p+1)/(end+1)*100)+'%');
   if(current!==idx){
     current=idx;
     $('tourCount').textContent=chapters[idx].dataset.tag;
     $('tourCaption').textContent=chapters[idx].dataset.number;
   }
   draw(motion.matches?idx:p);
 }
 function redraw(){if(!pending&&!root.hidden)pending=requestAnimationFrame(paint)}
 function measure(){
   if(root.hidden)return;
   const start=chapters[0].offsetTop;
   positions=chapters.map(el=>Math.min(root.scrollHeight-root.clientHeight,el.offsetTop-start));
   redraw();
 }
 function route(){
   const open=location.hash==='#how-it-works'&&!$('splash').hidden;
   if(open===!root.hidden)return;
   root.hidden=!open;$('splash').inert=open;
   if(open){pause();root.scrollTop=0;root.focus({preventScroll:true});measure()}
   else $('learnFilm').focus({preventScroll:true});
 }
 function leave(){
   history.replaceState(null,'',location.pathname+location.search);
   route();
 }
 function jumpTo(i){root.scrollTo({top:positions[clamp(i,0,end)],behavior:motion.matches?'instant':'smooth'})}
 $('tourBack').onclick=leave;
 $('tourStart').onclick=()=>{leave();enter()};
 $('tourHP5').onclick=()=>{leave();enter();films.show(stockList.findIndex(s=>s.id==='hp5plus'))};
 $('tourNext').onclick=()=>jumpTo(1);
 root.onkeydown=e=>{
   if(e.key==='Escape')leave();
   else if(['ArrowUp','ArrowDown','PageDown','PageUp'].includes(e.key)){
      e.preventDefault();jumpTo(idx+(/Down/.test(e.key)?1:-1));
   }
 };
 root.onscroll=redraw;
 const ro=new ResizeObserver(measure);ro.observe(canvas);ro.observe($('tourStory'));
 for(const img of [digital,negative,print])img.addEventListener('load',redraw);
 window.addEventListener('hashchange',route);route();
}
