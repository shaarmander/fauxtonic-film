// Fauxtonic Film • GPL-3.0-or-later
// An analytic radial response shared between the film loupe and the two optical
// readers. See DYE-CLOUD.md for the C-41 measurements and model boundaries.
const dyeCloud=(()=>{
 const decayUm=1.45,cut=4.75,capacity=9.84;
 const radiusUm=decayUm*cut;
 // Truncate the exponential at cut * k, normalizing against the existing
 // factor 3/(pi*R²) so an isolated site's total demand is unchanged.
 const mass=1-(1+cut)*Math.exp(-cut);
 const amp=cut*cut/(6*mass);
 const beta=cut*Math.LOG2E;
 const enabled=s=>s.emulsionVersion>=2&&stockList[s.stock]?.id==='portra400';
 const couple=x=>-capacity*Math.expm1(-x/capacity);
 function plan(s,pitch,model){
   const n=Math.max(1,Math.round(stockList[s.stock].density*pitch**2/(16*model.sizeFactor**2)));
   // Every activated packet retains its full mass and stored first position.
   // Fibonacci lattice order follows packet area in units of cloud size.
   if(s.emulsionVersion>=3 && packetWeights[stockList[s.stock].id]!==undefined && !s.dyeReference){
     let count=3,next=5;
     while((count+next)/2<n)[count,next]=[next,count+next];
     return {count,stride:2*count-next};
   }
   if(!enabled(s)||s.dyeReference||n<24)return {count:n,stride:0};
   let count=8,next=13;
   while((count+next)/2<n*8/30)[count,next]=[next,count+next];
   return {count,stride:2*count-next};
 }
 const parts=(s,pitch,model)=>plan(s,pitch,model).count;
 const glsl=`
uniform float dyeParts,dyeStride;
vec2 dyePoint(uint id,int k,int j){
   if(dyeStride>0.){
     vec2 step2=vec2(1.,(id&1u)==0u?dyeStride:-dyeStride)/dyeParts;
     return fract(pointInCell(id,k)+float(j)*step2);
   }
   return pointInCell(j==0?id:h(id^(0xc8ba9e25u*uint(j))),k);
}
float dyeExtent(float sizeScale,float pitchUm){
   float support=${radiusUm}*sizeScale/pitchUm;
   return clamp(support*support,.0001,.96);
}
vec4 dyeFalloff(vec4 fraction2){
   return (1.-step(vec4(1.),fraction2))*${amp}*exp2(-${beta}*sqrt(fraction2));
}
vec4 dyeFormed(vec4 demand){
   return ${capacity}*(1.-exp2(-${Math.LOG2E/capacity}*demand));
}
`;
 const wgsl=`
fn dyeFalloff(fraction2:vec4f)->vec4f{
   return select(vec4f(0.),${amp}*exp2(-${beta}*sqrt(fraction2)),fraction2<vec4f(1.));
}
fn dyeFormed(demand:vec4f)->vec4f{
   return ${capacity}*(vec4f(1.)-exp2(-${Math.LOG2E/capacity}*demand));
}
`;
 return {enabled,couple,plan,parts,radiusUm,glsl,wgsl,decayUm,capacity,cut,amp,beta};
})();
