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
self.onmessage=async({data:m})=>{
  try{
    if(m.wasm)engine=(await WebAssembly.instantiate(m.wasm)).instance.exports;
    const out=calibrate(m.habit);
    postMessage({...out,id:m.id});
  }catch(e){postMessage({error:String(e),id:m.id})}
};
