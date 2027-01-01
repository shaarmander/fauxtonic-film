// The scroll position is the playhead. The photograph and both end plates
// are registered scans. The expanded coating stack is a scale illustration.
function filmTour({pause,enter}){
 const root=$('tour'),canvas=$('tourArt');
 const chapters=all('#tourStory>div'),end=chapters.length-1;
 const digital=$('demoDigital'),negative=$('tourNeg'),print=$('tourPositive');
 let pending=0,idx=0,positions=[],current=-1;
 const motion=matchMedia('(prefers-reduced-motion: reduce)');
 const draw=makeFilmFlight(canvas,digital,negative,print);
 let phase=0,clock=0,last=0,dirty=true;
 function paint(now){
   pending=0;
   if(root.hidden||document.hidden||!positions.length)return;
   const elapsed=last?Math.min(75,now-last):0;
   // Keep the idle stream modest on small devices. Manual scrubbing always
   // gets a fresh frame, including with reduced motion enabled.
   if(elapsed&&elapsed<32&&!dirty){redraw(false);return}
   last=now;
   if(!motion.matches)clock+=elapsed/1000;
   let i=0;
   const y=root.scrollTop;
   while(i<end-1&&positions[i+1]<=y)i++;
   const target=i+clamp((y-positions[i])/Math.max(1,positions[i+1]-positions[i]),0,1);
   phase=motion.matches||!elapsed?target:target+clamp(phase-target,-.45,.45)*Math.exp(-elapsed/62);
   if(Math.abs(target-phase)<.0008)phase=target;
   idx=Math.round(target);
   root.style.setProperty('--progress',((phase+1)/(end+1)*100)+'%');
   if(current!==Math.round(phase)){
     current=Math.round(phase);
     $('tourCount').textContent=chapters[current].dataset.tag;
     $('tourCaption').textContent=chapters[current].dataset.number;
   }
   draw(phase,clock);
   dirty=phase!==target;
   if(dirty||(!motion.matches&&phase>.01&&phase<10.94))redraw(false);
 }
 function redraw(force=true){
   if(force)dirty=true;
   if(!pending&&!root.hidden&&!document.hidden)pending=requestAnimationFrame(paint);
 }
 function restart(){last=0;redraw()}
 motion.addEventListener('change',restart);
 document.addEventListener('visibilitychange',restart);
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
   if(open){pause();phase=clock=last=0;root.scrollTop=0;root.focus({preventScroll:true});measure()}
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
