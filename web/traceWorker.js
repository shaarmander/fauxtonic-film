// fgrain packet tracing plus the four-hit latent-image probability used by Halide.
let engine;
function run(habit,seed,grid,gain,growth){
  const address=engine.grid();
  const src=new Float32Array(engine.memory.buffer,address,1024);
  if(grid)src.set(grid);else src.fill(1);
  const len=engine.trace(habit,seed,gain,growth);
  return new Float32Array(engine.memory.buffer,engine.result(),len).slice();
}
function calibrate(habit){
  const a=run(habit,1247,null,1,1.15);
  const n=(a.length-3)/7,hits=[],weights=new Map();
  let sum=0;
  for(let i=3;i<a.length;i+=7) {
    let h=a[i+4],area=a[i+3]**2;
    weights.set(h,(weights.get(h)||0)+area);sum+=area;hits.push(h);
  }
  hits.sort((x,y)=>x-y);
  const gain=3.35/(0.18*hits[Math.floor(n*.5)]);
  // Five log-spaced speed classes broaden the exposure range. Each class
  // samples the same measured, area-weighted distribution of photon captures.
  const response=new Float32Array(512*4);
  for(let i=0;i<512;i++){
    let e=2**(-15+21*i/511), p=0, v=0;
    for(const [h,wt] of weights){
      for(let k=-2;k<=2;k++){
        const l=Math.min(60,h*gain*e*Math.exp(k*1.15));
        const q=1-Math.exp(-l)*(1+l+l*l/2+l*l*l/6);
        const fraction=wt/sum*[.06,.24,.40,.24,.06][k+2];
        p+=q*fraction;v+=q*(1-q)*fraction;
      }
    }
    response[i*4]=p;
    response[i*4+1]=v;
  }
  return {gain,n,response,depth:a[2]};
}
// Each stock gets a new uniform-field packet trace. Keep the hit histograms
// separate so coarse sites respond to light differently from fine sites.
function calibrateStock(habit,m){
  const input=engine.grid();
  new Float32Array(engine.memory.buffer,input,9).set(
    [...m.diameters,...m.fractions,m.spread,m.gelatin,m.depth]);
  const len=engine.trace_stock(habit,1247);
  const a=new Float32Array(engine.memory.buffer,engine.result(),len);
  const bins=[new Map(),new Map(),new Map()],samples=[0,0,0];
  for(let i=3;i<len;i+=7){
    const j=a[i+6],hits=a[i+4];
    bins[j].set(hits,(bins[j].get(hits)||0)+1);
    samples[j]++;
  }
  // Smooth finite packet noise with a small pseudo-count. Normalize metered
  // exposure at middle grey and preserve the populations' relative speeds.
  const weights=m.fractions.map((x,k)=>x*m.mass[k]);
  const sum=weights.reduce((x,y)=>x+y);
  function probability(e,k){
    let p=0;
    const sens=e*m.sensitivities[k];
    for(const [h,n] of bins[k]){
      const l=Math.min(65,(h+.35)*sens);
      let term=1,cdf=1;
      for(let j=1;j<m.threshold[k];j++){term*=l/j;cdf+=term}
      p+=n*Math.max(0,1-Math.exp(-l)*cdf);
    }
    return p/samples[k];
  }
  if(samples.some(n=>n<1))throw Error('Missing crystal class in the calibration patch.');
  function mean(e){return weights.reduce((a,w,j)=>a+w*probability(e,j),0)/sum}
  let low=-30,high=30;
  for(let step=0;step<34;step++){
    const mid=(low+high)/2;
    if(mean(.18*2**mid)<.43)low=mid;else high=mid;
  }
  const gain=2**((low+high)/2),response=new Float32Array(512*4);
  for(let i=0;i<512;i++){
    const dose=gain*2**(-15+21*i/511);
    for(let k=0;k<3;k++){
      const p=probability(dose,k);
      response[4*i+1+k]=p;
      response[4*i]+=weights[k]*p/sum;
    }
  }
  return {gain,n:(len-3)/7,response,depth:a[2],samples};
}
self.onmessage=async({data:m})=>{
  try{
    if(m.wasm)engine=(await WebAssembly.instantiate(m.wasm)).instance.exports;
    const out=m.model?calibrateStock(m.habit,m.model):calibrate(m.habit);
    postMessage({...out,id:m.id});
  }catch(e){postMessage({error:String(e),id:m.id})}
};
