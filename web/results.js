// Public readings come only from the same approved records used for exposure.
function initResults(){
 const modal=$('results'),charts=$('resultCharts');
 const sources={
  portra400:['Kodak Portra 400','Kodak E-4050 · Jan 2025 · p. 4','Daylight, Status M. We averaged the red, green and blue densities. Our gray point is half a stop below Kodak’s reference. The lowest reading supplies the baseline.'],
  hp5plus:['Ilford HP5 Plus','Ilford HP5 Plus · Nov 2018 · p. 5','ILFOTEC HC 1+31 at 20 °C for 6½ minutes with intermittent agitation. We set gray at log exposure 2.5 and the baseline at 0. The app uses a simplified developer.']
 };
 const mean=a=>a.reduce((sum,n)=>sum+n,0)/a.length;
 const fmt=n=>n.toFixed(3);
 const ev=x=>(x>0?'+':'')+Number(x.toFixed(2));
 function card({id,tone:t}){
  const [title,cite,desc]=sources[id];
  const tests=t.levels.map((level,i)=>({level,ref:t.reference[i]})).filter((_,i)=>i%2);
  const values=key=>t.checks.flatMap(run=>run[key].map((v,i)=>v-tests[i].ref));
  const rms=key=>Math.sqrt(mean(values(key).map(v=>v*v)));
  const before=rms('before'),after=rms('after');
  const improvement=Math.round(100*(1-after/before));
  const section=document.createElement('article');
  section.dataset.stock=id;
  const x=v=>36+(v+5)*344/8.5,y=v=>180-v*88;
  const line=t.levels.map((v,i)=>x(v)+','+y(t.reference[i])).join(' ');
  const plot=tests.map((q,i)=>{
   q.before=mean(t.checks.map(r=>r.before[i]));
   q.after=mean(t.checks.map(r=>r.after[i]));
   return '<g><title>'+ev(q.level)+' stops · reference '+fmt(q.ref)+' · before '+fmt(q.before)+' · after '+fmt(q.after)+'</title>'+
    '<path transform="translate('+x(q.level)+' '+y(q.before)+')" d="M-3 -3L3 3M-3 3L3 -3" stroke="#ffb778" stroke-width="2.3"/>'+
    '<circle cx="'+x(q.level)+'" cy="'+y(q.after)+'" r="4.4" stroke="#17141b" stroke-width="1.5" fill="#93e8b6"/></g>';
  }).join('');
  const h=[0,.5,1,1.5,2].map(d=>'<path d="M36 '+y(d)+'H383"/><text x="28" y="'+(y(d)+4)+'" text-anchor="end">'+d+'</text>').join('');
  const v=[-5,-4,-3,-2,-1,0,1,2,3].map(d=>'<path d="M'+x(d)+' 4V180"/><text x="'+x(d)+'" y="200" text-anchor="middle">'+ev(d)+'</text>').join('');
  section.innerHTML=`
   <h2>${title}</h2>
   <div class="resultMetric"><strong>${improvement}% lower error</strong><span>RMS &nbsp;${fmt(before)} → ${fmt(after)}</span></div>
   <figure>
    <figcaption>Relative negative density</figcaption>
    <svg viewBox="0 -6 395 216" role="img" aria-label="${title} exposure response. The table below gives all test levels.">
     <g class="resultAxes">${h}${v}</g>
     <polyline points="${line}" fill="none" stroke="#d9b7f0" stroke-linejoin="round" stroke-width="2.6"/>${plot}
    </svg>
    <div class="resultUnit">Exposure in stops from middle gray</div>
    <div class="resultKey"><span>Published</span><span>Before</span><span>Calibrated</span></div>
   </figure>
   <p class="resultRuns">${tests.length} test levels × ${t.runs} grain patterns</p>
   <a class="resultSource" target="_blank" rel="noopener noreferrer">${cite} ↗</a>
   <p>${desc}</p>
   <details><summary>View readings</summary>
    <table><caption>Mean relative density at each test level</caption>
     <thead><tr><th>Stops</th><th>Source</th><th>Before</th><th>After</th></tr></thead>
     <tbody>${tests.map(q=>'<tr><th scope="row">'+ev(q.level)+'</th><td>'+fmt(q.ref)+'</td><td>'+fmt(q.before)+'</td><td>'+fmt(q.after)+'</td></tr>').join('')}</tbody>
    </table>
    <p>Maximum absolute error after calibration across all runs was ${fmt(Math.max(...values('after').map(Math.abs)))}.</p>
    <button class="outline" aria-label="Download ${title} CSV" data-download>Download all runs (.csv)</button>
   </details>`;
  section.querySelector('a').href=t.source;
  section.querySelector('button').onclick=()=>{
   const rows=[['stock','stops_from_gray','reference_net_density_normalized','seed','before','after','source']];
   tests.forEach((q,i)=>t.checks.forEach(run=>rows.push([title,q.level,q.ref,run.seed,run.before[i],run.after[i],t.source])));
   const data=rows.map(row=>row.join(',')).join('\r\n')+'\r\n';
   const a=document.createElement('a');
   a.href=URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8'}));
   a.download='Fauxtonic-'+id+'-tone.csv';a.click();
   setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  };
  return section;
 }
 const stocks=stockList.filter(st=>st.tone&&sources[st.id]);
 const route=()=>{
  const match=/^#calibration(?:\/(portra400|hp5plus))?$/.exec(location.hash);
  if(!match){if(modal.open)modal.close();return}
  const order=[...stocks].sort((a,b)=>Number(b.id===match[1])-Number(a.id===match[1]));
  charts.replaceChildren(...order.map(card));
  if(!modal.open)modal.showModal();
  modal.scrollTop=0;
 };
 if(!stocks.length){
  for(const link of all('a[href^="#calibration"]'))link.hidden=true;
  return;
 }
 modal.addEventListener('close',()=>{
  if(!modal.open&&location.hash.startsWith('#calibration'))history.replaceState(null,'',location.pathname+location.search);
 });
 window.addEventListener('hashchange',route);
 route();
}
