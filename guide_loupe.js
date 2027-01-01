// Executed only by guide_samples.py against the bundled sample. Sample the
// actual chemical control volumes and retain a tiny field around one grain.
()=>{
 const field=lab.hp5Field,stock=stockList.find(s=>s.id==='hp5plus');
 const center=[320.5/640,155.5/427];
 const cx=36000*center[0],cy=36000*field.h/field.w*center[1];
 const grains=[],curves=[],lookup=new Map();
 const dev=[0,4,12,24,40,60,92,120,180,240,300,360,420,480];
 const fix=[0,4,8,12,20,32,48,68,96,140,180];
 const q=v=>Math.round(1000*v)/1000;
 let prev,active,t,stageName,cursor;
 function sample({left,top,stage,dt,data,bin,salt,original,metal,target,developer}){
   if(prev!==data){
     prev=data;active=new Map();stageName='';
     for(let i=0;i<data.n;i++){
       const a=data.x[i],b=data.y[i],x=a+left-cx,y=b+top-cy;
       if(a<16||a>=80||b<16||b>=80||Math.hypot(x,y)>9.5)continue;
       const j=bin[i];
       if(!active.has(j)){
         active.set(j,curves.length);
         curves.push({Ag:[0],bath:[0],halide:[1]});
       }
       lookup.set(data.id[i],active.get(j));
     }
   }
   if(stageName!==stage){stageName=stage;t=0;cursor=1}
   t+=dt;
   const times=stage==='develop'?dev:fix;
   if(cursor>=times.length||t+1e-6<times[cursor])return;
   if(Math.abs(t-times[cursor])>1e-6)throw Error('Check integration time step '+t);
   cursor++;
   for(const [j,k] of active){
     const c=curves[k];
     if(stage==='develop'){
       c.Ag.push(q(target[j]?metal[j]/target[j]:0));
       c.bath.push(q(developer[j]/120));
     }else c.halide.push(q(salt[j]/Math.max(1e-16,original[j]-metal[j])));
   }
 }
 const result=HP5.reference({field,stock,center,settings:{...defaults,format:36,time:8},sideUm:32,size:256},undefined,sample);
 const g=result.grains;
 for(let j=0;j<g.id.length;j++){
   if(!lookup.has(g.id[j]))continue;
   const cell=lookup.get(g.id[j]);
   if(Math.abs(g.silver[j]-g.latent[j]*curves[cell].Ag.at(-1))>.001)throw Error('Mismatched silver');
   grains.push([q(g.x[j]-16),q(g.y[j]-16),q(g.z[j]),q(g.diameter[j]),g.hits[j],g.latent[j],cell,g.id[j]]);
 }
 const hero=grains.filter(([x,y,z,d,hits,on])=>Math.hypot(x,y)<2.6&&z>2&&z<8&&hits&&on)
   .sort((a,b)=>b[3]-a[3])[0];
 if(!hero||curves.some(c=>c.Ag.length!==dev.length||c.halide.length!==fix.length))throw Error('Incomplete loupe');
 return {center,hero,grains,curves,dev,fix};
}
