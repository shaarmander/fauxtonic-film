// A registered pair of sample scans. No file picker or GPU simulation is needed here.
const filmWelcome=(()=>{
 // Start the sample while the rest of this self-contained file is streaming.
 const $=id=>document.getElementById(id),all=q=>Array.from(document.querySelectorAll(q));
 const clamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi));
 let startEditor,requested=false;
 const splash=$('splash'),wipe=$('demoWipe'),enter=$('beginFilm');

 const motion=matchMedia('(prefers-reduced-motion: reduce)');
 const left=wipe.querySelector('.digital'),right=wipe.querySelector('.film');
 const detail=$('demoDetail'),trace=$('detailTrace'),digital=$('demoDigital');
 let frame=0,pointer=null,value=.5,t0=null,manual=false,resize;
 // Match object-fit:cover, including the horizontal crop on portrait screens.
 function positionDetail(){
   const [x,y,w,h]=detail.dataset.region.split(',').map(Number);
   const W=digital.naturalWidth,H=digital.naturalHeight;
   if(!W||splash.hidden)return;
   const sw=wipe.clientWidth,sh=wipe.clientHeight,k=Math.max(sw/W,sh/H);
   const cx=sw/2+(x+w/2-W/2)*k,top=sh/2+(y-H/2)*k;
   const y0=sh<350?10:14;
   const width=Math.floor(Math.min(270,sw*.46,sw-(sw<325?168:194),(top-y0-16)*w/h));
   const y1=y0+width*h/w;
   Object.assign(detail.style,{left:cx+'px',top:y0+'px',width:width+'px',height:(y1-y0)+'px'});
   const box=trace.querySelector('rect');
   for(const [name,n] of Object.entries({x:cx-w*k/2,y:top,width:w*k,height:h*k}))box.setAttribute(name,n);
   const dx=width/2-10;
   trace.querySelector('path').setAttribute('d',
     'M'+(cx-dx)+' '+y1+' L'+(cx-w*k/2)+' '+top+' M'+(cx+dx)+' '+y1+' L'+(cx+w*k/2)+' '+top);
   draw(value);
 }
 function loadDetail(){
   const [x,y,w,h]=detail.dataset.region.split(',').map(Number);
   const pixels=detail.querySelector('canvas');
   pixels.width=w;pixels.height=h;
   pixels.getContext('2d').drawImage(digital,x,y,w,h,0,0,w,h);
   positionDetail();
 }
 function draw(n){
   value=clamp(n,0,1);
   wipe.style.setProperty('--at',100*value+'%');
   const pct=Math.round(100*value),w=wipe.clientWidth;
   wipe.setAttribute('aria-valuenow',pct);
   wipe.setAttribute('aria-valuetext',pct+'% digital, '+(100-pct)+'% virtual film');
   left.hidden=w*value<(w<460?83:105);
   right.hidden=w*(1-value)<(w<460?87:118);
 }
 function animate(now){
   if(manual||splash.hidden||motion.matches)return;
   t0??=now;
   const amount=Math.min(.32,Math.max(.16,.5-(wipe.clientWidth<460?90:120)/wipe.clientWidth));
   draw(.5+amount*Math.sin((now-t0)*Math.PI/2950));
   frame=requestAnimationFrame(animate);
 }
 function stop(){
   manual=true;cancelAnimationFrame(frame);
 }
 function close(){
   if(splash.hidden)return;
   if(!startEditor){
     requested=true;enter.textContent='Opening films…';enter.setAttribute('aria-busy','true');return;
   }
   stop();resize?.disconnect();motion.onchange=null;
   splash.hidden=true;document.body.classList.remove('welcoming');
   for(const el of all('body > header,body > main'))el.inert=false;
   startEditor();
 }

 if(digital.complete)loadDetail();else digital.onload=loadDetail;
 resize=new ResizeObserver(positionDetail);resize.observe(wipe);
 function follow(e){
   const r=wipe.getBoundingClientRect();draw((e.clientX-r.left)/r.width);
 }
 wipe.onpointerdown=e=>{
   if(e.button!==0||pointer!==null)return;
   stop();pointer=e.pointerId;wipe.setPointerCapture(pointer);follow(e);
 };
 wipe.onpointermove=e=>{if(pointer===e.pointerId)follow(e)};
 wipe.onpointercancel=wipe.onlostpointercapture=wipe.onpointerup=e=>{
   if(pointer===e.pointerId)pointer=null;
 };
 wipe.onkeydown=e=>{
   const n={ArrowLeft:value-.05,ArrowRight:value+.05,ArrowDown:value-.05,ArrowUp:value+.05,Home:0,End:1}[e.key];
   if(n===undefined)return;
   e.preventDefault();stop();draw(n);
 };
 wipe.onfocus=stop;
 motion.onchange=()=>{if(motion.matches){stop();draw(.5)}};
 enter.onclick=close;
 // A fling on the slider can swallow the browser's next synthetic click.
 // Only accept a stationary, single-finger tap that ends inside the button.
 let tap=null;
 enter.ontouchstart=e=>{tap=e.touches.length===1?e.touches[0]:null};
 enter.ontouchcancel=()=>{tap=null};
 enter.addEventListener('touchend',e=>{
   const t=e.changedTouches[0],p=tap;
   tap=null;
   if(!p||e.touches.length||p.identifier!==t.identifier||
      Math.hypot(t.clientX-p.clientX,t.clientY-p.clientY)>12||
      !enter.contains(document.elementFromPoint(t.clientX,t.clientY)))return;
   e.preventDefault();close();
 },{passive:false});
 draw(.5);
 if(!motion.matches)frame=requestAnimationFrame(animate);
 return start=>{
   startEditor=start;
   if(requested||exampleStock||new URLSearchParams(location.search).get('studio')==='1'||location.hash==='#guide'){
     close();return;
   }
   for(const el of all('body > header,body > main'))el.inert=true;
   filmTour({pause:stop,enter:close});
 };
})();
