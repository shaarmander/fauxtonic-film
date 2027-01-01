// Fauxtonic Film • GPL-3.0-or-later
// HP5 Plus reference patch. Coordinates are dry µm, concentrations mol/m³,
// time seconds and optical density log10. See HP5.md for sources and limits.
const HP5=(()=>{
 'use strict';
 // Entire numerical kernel is self-contained so it can run in a disposable
 // local worker or, for reproducibility tests, synchronously in Node.
 function solve(input,progress=()=>{},reuse=null,observe=null){
  const started=performance.now();
  const {field,settings:s,stock,sideUm:side,size,samples,storage}=input;
  const model=stock.model;
  const pi=Math.PI,tau=2*pi,ln10=Math.LN10;
  const floor=Math.floor,min=Math.min,max=Math.max,abs=Math.abs,sqrt=Math.sqrt;
  const clamp=(v,lo,hi)=>min(hi,max(lo,v));
  const float=n=>new Float64Array(n);
  const f32=n=>new Float32Array(n);
  const u8=n=>new Uint8Array(n);
  const width=1000*s.format*min(1,field.w/field.h),height=1000*s.format*min(1,field.h/field.w);
  if(!input.allowOutside&&side>min(width,height))throw Error('Choose a smaller patch for this image.');
  // The requested center may land on a submicrometre position. Round only
  // the origin to a nanometre so adjacent UI selections use identical edges.
  function origin(fraction,extent){
   const x=Math.round(1000*(fraction*extent-side/2))/1000;
   return input.allowOutside?x:clamp(x,0,extent-side);
  }
  const x0=origin(input.center[0],width),y0=origin(input.center[1],height);
  const center=[(x0+side/2)/width,(y0+side/2)/height];
  const tile=64,guard=16,span=tile+2*guard,block=8;
  const zMax=model.depth;
  const agBr=6473/.1877722, ag=10490/.1078682; // mol/m³ in solid
  // Hydrogen, oxygen and other elements in the binder are outside the
  // mass balance. One mole AgBr can produce at most one mole of Ag.
  const silverYield=agBr/ag;
  const seed=s.seed|0;
  function mix(v){
   v=Math.imul(v^(v>>>16),0x7feb352d);
   v=Math.imul(v^(v>>>15),0x846ca68b);
   return (v^(v>>>16))>>>0;
  }
  function hash(x,y,key){
   return mix(seed^Math.imul(x,0x9e3779b1)^Math.imul(y,0x85ebca6b)^key);
  }
  function rand(key){return (mix(key)+.5)*2.3283064365386963e-10}
  let stream=0;
  function random(){return rand(stream=stream+0x9e3779b9|0)}
  // Exact inversion at low dose, transformed rejection at high dose.
  // Streams for capture counts, material packing, rays and fog are separate.
  function poisson(lambda){
   if(lambda<=0)return 0;
   if(lambda<30){
    let mass=Math.exp(-lambda),x=random(),k=0;
    while(x>mass&&k<160){x-=mass;mass*=lambda/++k}
    return k;
   }
   const b=.931+2.53*sqrt(lambda),a=-.059+.02483*b;
   const inv=1.1239+1.1328/(b-3.4),vr=.9277-3.6224/(b-2);
   for(;;){
    const u=random()-.5,v=random(),us=.5-abs(u);
    const k=floor((2*a/us+b)*u+lambda+.43);
    if(us>=.07&&v<=vr)return k;
    if(k<0||(us<.013&&v>us))continue;
    let lf=0;
    if(k<20){for(let q=2;q<=k;q++)lf+=Math.log(q)}
    else lf=(k+.5)*Math.log(k)-k+.9189385332046727+1/(12*k)-1/(360*k**3)+1/(1260*k**5);
    if(Math.log(v*inv/(a/(us*us)+b))<=-lambda+k*Math.log(lambda)-lf)return k;
   }
  }

  const roll=s.format===56,sheet=s.format===120;
  // The catalog's OD parameter represents total backing attenuation. Treat
  // the rear coat of 35 mm as an effective absorber, not a literal recipe.
  const ah=s.halo>0?max(0,model.od-.5*Math.log10(s.halo/100)):8;
  const layers=[];
  function layer(name,um,n,od,scatter,swelling,E,strain){
   layers.push({name,um,n,od,scatter,swelling,E,strain,wetUm:um});
  }
  layer('Protective gelatin',1.15,1.52,.001,.004,.91,2.1,.038);
  layer('Silver halide emulsion',zMax,1.56,.003,.010,.68,2.6,.025);
  layer('Front adhesion',.23,1.505,.0005,.0003,.19,1.8,.010);
  layer(sheet?'Polyester base':'Acetate base',sheet?180:roll?110:125,sheet?1.585:1.48,
        sheet?.019:roll?.016:.083,.00015,0,sheet?4.5:3.1,sheet?.0005:.003);
  layer('Rear adhesion',.23,1.505,.0005,.0003,.19,1.8,.010);
  layer('Anti-curl backing',5.2,1.52,.001,.0008,.93,2.1,.046);
  layer('Anti-halation backing',1.6,1.515,ah,.001,.82,2.1,.04);
  // Unit-width bonded laminate, free force and moment. A flat holder
  // constrains the reference patch during exposure and optical readout.
  function curvature(){
   let A=0,B=0,D=0,N=0,M=0,z=0;
   for(const l of layers){
    const t=l.um*1e-6,c=z+.5*t,et=l.E*t;
    const free=l.strain*(s.humidity-45)/100;
    A+=et;B+=et*c;D+=et*(c*c+t*t/12);N+=et*free;M+=et*free*c;z+=t;
   }
   const k=(A*M-B*N)/(A*D-B*B);
   return abs(k)<1e-10?null:1000/k;
  }
  const stats={sites:0,latent:0,fogged:0,developed:0,absorbed:0,reflected:0,transmitted:0,
   lost:0,residual:0,packets:0,meanDensity:0,baseDensity:0,curlRadiusMm:curvature(),
   storageLossEV:-Math.log2(storage.sensitivity[0]),fixResidual:0,silverMassMgM2:0,
   radiusPitchUm:side/size,samples,modelVersion:1};
  let energy,layerLoss;
  const totalEnergy=float(5),totalLoss=float(7);
  // Three narrow-band surrogates for unknown incident spectra. Coefficients
  // S and OD are integrated independently of illustrative display colors.
  const bands=[620,555,460].map((nm,c)=>{
   const f=555/nm,indices=[1],scattering=[],absorption=[];
   for(let k=0;k<7;k++){
    const l=layers[k];
    indices.push(l.n+.011*(f*f-1));
    scattering.push(l.scatter*f**2);
    absorption.push(ln10*l.od*(k===6?[.92,1,1.09][c]:1)/l.um);
   }
   indices.push(1);
   return {nm,c,indices,scattering,absorption,agBrAbsorb:[.39,.53,.73][c]};
  });
  const meter=stock.iso/(s.ei||stock.iso);
  const warmth=2**(s.warmth/200);
  // At box speed, assign 18% gray an equivalent monochromatic exposure
  // of 10 / ISO lx·s at 555 nm. The original scene illuminance is unknown.
  const photons=(10/stock.iso)/.18/(683*(6.62607015e-34*299792458/555e-9))*1e-12;
  const gains=stock.monoWeights.map((w,i)=>photons*meter*2**s.ev*w*[warmth,1,1/warmth][i]);
  const W=field.w,H=field.h,lin=field.lin;
  function incident(x,y,c){
   const u=clamp(x*W/width-.5,0,W-1),v=clamp(y*H/height-.5,0,H-1);
   const i=floor(u),j=floor(v),fx=u-i,fy=v-j;
   const a=(i+j*W)*3+c,b=i+1===W?0:3,d=j+1===H?0:3*W;
   return max(0,(lin[a]*(1-fx)+lin[a+b]*fx)*(1-fy)+(lin[a+d]*(1-fx)+lin[a+d+b]*fx)*fy)*gains[c];
  }

  // Hard spheres are packed in deterministic four-color block order.
  // Neighboring blocks constrain any sphere which straddles their boundary.
  // No block boundary is a wall and a block never depends on evaluation order.
  const cache=new Map(),blockCount=block*block*stock.density;
  const blockKey=(x,y)=>(y+512)*32768+x+512;
  const color=(x,y)=>(x&1)+2*(y&1);
  function pack(bx,by){
   const key=blockKey(bx,by);
   if(cache.has(key))return cache.get(key);
   const priority=color(bx,by),neighbors=[];
   for(let j=by-1;j<=by+1;j++)for(let i=bx-1;i<=bx+1;i++){
    if(color(i,j)<priority)neighbors.push(pack(i,j));
   }
   const num=floor(blockCount+rand(hash(bx,by,3127)));
   const cell={num,x:float(num),y:float(num),z:f32(num),r:f32(num),group:u8(num),key};
   const x0=bx*block,y0=by*block;
   // Two-micrometre bins expanded by the maximum collision distance.
   const grid=new Int32Array(8*8*8),next=new Int32Array(2500),X=f32(2500),Y=f32(2500),Z=f32(2500),R=f32(2500);
   let k=0;
   function insert(x,y,z,r){
    if(x< -3||x>block+3||y< -3||y>block+3)return;
    const idx=floor(x/2)+2+(floor(y/2)+2)*8+floor(z/2)*64;
    k++;next[k]=grid[idx];grid[idx]=k;X[k]=x;Y[k]=y;Z[k]=z;R[k]=r;
   }
   for(const cell of neighbors)for(let i=0;i<cell.num;i++){
    insert(cell.x[i]-x0,cell.y[i]-y0,cell.z[i],cell.r[i]);
   }
   function overlaps(x,y,z,r){
    const ext=r+1.42;
    const xlo=floor((x-ext)/2)+2,xhi=floor((x+ext)/2)+2;
    const ylo=floor((y-ext)/2)+2,yhi=floor((y+ext)/2)+2;
    const zlo=max(0,floor((z-ext)/2)),zhi=min(6,floor((z+ext)/2));
    for(let t=zlo;t<=zhi;t++)for(let j=ylo;j<=yhi;j++)for(let i=xlo;i<=xhi;i++){
     for(let q=grid[t*64+j*8+i];q;q=next[q]){
      const dx=x-X[q],dy=y-Y[q],dz=z-Z[q],a=R[q]+r;
      if(dx*dx+dy*dy+dz*dz<a*a)return true;
     }
    }
    return false;
   }
   stream=hash(bx,by,0x3af7c82b);
   // Stratified population shares. Largest grains settle first, including
   // those in overlapping tails of different size distributions.
   for(let i=0;i<num;i++){
    const f=(i+random())/num;
    const g=f<model.fractions[0]?0:(f<model.fractions[0]+model.fractions[1]?1:2);
    let r=.5*model.diameters[g]*Math.exp((random()+random()+random()-1.5)*2*model.spread);
    cell.r[i]=min(1.42,r);cell.group[i]=g;
   }
   const order=Array.from(cell.r,(_,i)=>i).sort((a,b)=>cell.r[b]-cell.r[a]);
   for(const i of order){
    const r=cell.r[i];
    let x,y,z,attempt=0;
    do{
     x=random()*block;y=random()*block;z=r+random()*(zMax-2*r);
     if(++attempt>12000)throw Error('Crystal packing did not converge.');
    }while(overlaps(x,y,z,r));
    insert(x,y,z,r);
    cell.x[i]=x0+x;cell.y[i]=y0+y;cell.z[i]=z;
   }
   cache.set(key,cell);
   return cell;
  }
  function populate(left,top){
   const cap=Math.ceil(blockCount)*(span/block)**2;
   const data={x:f32(cap),y:f32(cap),z:f32(cap),r:f32(cap),group:u8(cap),id:float(cap),
    dose:float(cap),hits:new Uint32Array(cap),latent:u8(cap),fogged:u8(cap),silver:f32(cap)};
   let n=0;
   for(let j=top/block;j<(top+span)/block;j++)for(let i=left/block;i<(left+span)/block;i++){
    const b=pack(i,j);
    for(let k=0;k<b.num;k++){
     data.x[n]=b.x[k]-left;data.y[n]=b.y[k]-top;data.z[n]=b.z[k];
     data.r[n]=b.r[k];data.group[n]=b.group[k];data.id[n]=b.key*256+k;n++;
    }
   }
   data.n=n;
   return data;
  }

  function trace(data,left,top){
   const {x:X,y:Y,z:Z,r:R,dose}=data;
   // Bin grain projections into 1 µm columns. A ray walks the XY grid and
   // each exact 3D sphere chord is clipped to the column's finite interval.
   const head=new Int32Array(span*span).fill(-1),capacity=data.n*15;
   const next=new Int32Array(capacity),item=new Int32Array(capacity);
   let n=0;
   for(let i=0;i<data.n;i++){
    const x=X[i],y=Y[i],r=R[i];
    for(let b=max(0,floor(y-r));b<=min(span-1,floor(y+r));b++)
     for(let a=max(0,floor(x-r));a<=min(span-1,floor(x+r));a++){
      const j=b*span+a;item[n]=i;next[n]=head[j];head[j]=n++;
     }
   }
   if(n>=capacity)throw Error('Insufficient optical bin capacity.');
   const ordered=new Int32Array(128),start=float(128),chord=float(128);
   const reps=samples*4;
   let sx,sy,c,coeff;
   // Periodic continuation in the guard only. After a full span of travel,
   // reevaluate the *source* at its true displaced position, rather than
   // tiling the image. This includes off-patch point lights on rear returns.
   function cross(x,y,z,dx,dy,dz,L,mu,w){
    let last=0,ex=Infinity,ey=Infinity,light=0;
    let t=0,ix=floor(x),iy=floor(y);
    const stepx=dx>=0?1:-1,stepy=dy>=0?1:-1;
    const tx=dx===0?Infinity:abs(1/dx),ty=dy===0?Infinity:abs(1/dy);
    let ax=dx===0?Infinity:((dx>0?ix+1:ix)-x)/dx;
    let ay=dy===0?Infinity:((dy>0?iy+1:iy)-y)/dy;
    for(let step=0;t<L&&w>1e-10&&step<4096;step++){
     const end=min(L,ax,ay),ox=span*floor(ix/span),oy=span*floor(iy/span);
     let nc=0;
     for(let b=head[(iy-oy)*span+ix-ox];b>=0;b=next[b]){
      const i=item[b],xx=x-ox-X[i],yy=y-oy-Y[i],zz=z-Z[i];
      const mid=-(dx*xx+dy*yy+dz*zz);
      const disc=R[i]*R[i]-xx*xx-yy*yy-zz*zz+mid*mid;
      if(disc<=0)continue;
      const half=sqrt(disc),lo=max(t,mid-half),hi=min(end,mid+half);
      if(hi<=lo)continue;
      let j=nc++;
      while(j>0&&start[j-1]>lo){
       start[j]=start[j-1];ordered[j]=ordered[j-1];chord[j]=chord[j-1];j--;
      }
      start[j]=lo;ordered[j]=i;chord[j]=hi-lo;
     }
     // Competing grain and gelatin absorption along each chord. The
     // light field changes image period only on periodic continuation.
     if(nc&&(ex!==ox||ey!==oy)){
      light=incident(sx-ox,sy-oy,c)/reps;ex=ox;ey=oy;
     }
     for(let j=0;j<nc;j++){
      const before=w;
      w*=Math.exp(-mu*max(0,start[j]-last));
      const dw=w*(-Math.expm1(-(coeff+mu)*chord[j]));
      const captured=dw*coeff/(coeff+mu);
      dose[ordered[j]]+=captured*light;
      w-=dw;energy[0]+=captured;energy[3]+=before-w-captured;
      last=start[j]+chord[j];
     }
     t=end;
     if(ax<=ay){ix+=stepx;ax+=tx}
     else{iy+=stepy;ay+=ty}
    }
    const result=w*Math.exp(-mu*max(0,L-last));
    energy[3]+=w-result;
    return result;
   }
   // Fresnel packets use unpolarized power probabilities. Incoherent
   // interfaces are separated by many wavelengths. There is no thin-film
   // interference. Scattering distances are exponential optical depths.
   for(const band of bands){
    c=band.c;coeff=band.agBrAbsorb;
    const indices=band.indices,scatter=band.scattering,absorb=band.absorption;
    const n0=indices[1],roulette=hash(left,top,0x5dd3cda9^mix(c));
    for(let k=0;k<reps;k++)for(let j=0;j<span;j++)for(let i=0;i<span;i++){
     if(!i&&!j)update('Tracing light',.15+.55*(c+k/reps)/bands.length,
       {nm:band.nm,substep:k+1,steps:reps,unit:'passes'});
     stream=mix(roulette^mix((k*span+j)*span+i));
     let x=i+((k&1)+random())*.5,y=j+(((k>>1)&1)+random())*.5;
     sx=x+left;sy=y+top;
     const az=tau*random(),tilt=sqrt(random()/(1+4*5.6*5.6));
     let dx=tilt*Math.cos(az),dy=tilt*Math.sin(az),dz=sqrt(1-tilt*tilt);
     let w=1,l=-1,z=0;
     stats.packets++;
     for(let step=0;step<128;step++){
      if(w<1e-8){energy[4]+=w;break}
      if(l>=0){
       const depth=layers[l].um;
       const bound=dz>0?(depth-z)/dz:dz<0?-z/dz:Infinity;
       const travel=-Math.log(random())/scatter[l];
       const L=max(0,min(bound,travel));
       const initial=w;
       if(l===1)w=cross(x,y,z,dx,dy,dz,L,absorb[l],w);
       else{
        w*=Math.exp(-absorb[l]*L);
        energy[3]+=initial-w;
       }
       layerLoss[l]+=initial-w;
       x+=dx*L;y+=dy*L;z=clamp(z+dz*L,0,depth);
       if(travel<bound){
        // Henyey–Greenstein phase function in the local ray frame.
        const g=l===1?.82:.65;
        const a=(1-g*g)/(1-g+2*g*random());
        const ct=clamp((1+g*g-a*a)/(2*g),-1,1),st=sqrt(max(0,1-ct*ct));
        const phi=tau*random(),cp=Math.cos(phi),sp=Math.sin(phi),h=sqrt(dx*dx+dy*dy);
        if(h>1e-10){
         const xx=dx,yy=dy;
         dx=ct*xx+st*(dz*xx*cp-yy*sp)/h;
         dy=ct*yy+st*(dz*yy*cp+xx*sp)/h;
         dz=ct*dz-st*h*cp;
        }else{dx=st*cp;dy=st*sp;dz=dz>0?ct:-ct}
        if(step===127)energy[4]+=w;
        continue;
       }
      }
      const direction=dz>0?1:-1,nextLayer=l+direction;
      const n1=indices[l+1],n2=l<0?n0:indices[nextLayer+1];
      const ratio=n1/n2,ci=abs(dz);
      const sin2=ratio*ratio*(dx*dx+dy*dy);
      let reflect=sin2>=1;
      const ct=reflect?0:sqrt(1-sin2);
      if(!reflect){
       const rs=(n1*ci-n2*ct)/(n1*ci+n2*ct),rp=(n2*ci-n1*ct)/(n2*ci+n1*ct);
       reflect=random()<.5*(rs*rs+rp*rp);
      }
      if(reflect){dz=-dz}
      else{
       dx*=ratio;dy*=ratio;dz=direction*ct;l=nextLayer;
       if(l>=0&&l<layers.length)z=direction>0?0:layers[l].um;
      }
      if(l<0||l>=layers.length){energy[l<0?1:2]+=w;break}
      if(step===127)energy[4]+=w;
     }
    }
   }
   const cFactor=s.coating/100,age=storage.sensitivity[0];
   const fog=1-(1-model.fog)*Math.exp(-storage.ageFog[0]);
   for(let i=0;i<data.n;i++){
    const id=data.id[i],g=data.group[i];
    const key=hash(id,Math.floor(id/4294967296),0x64d74114);
    stream=key;
    const sensitivity=model.sensitivities[g];
    // A fixed nanoscale defect field changes carrier trapping probability.
    // The Poisson stream and dark nucleation event have separate addresses.
    const defect=Math.exp(.095*cFactor*(2*rand(key^0xbf58476d)-1));
    data.hits[i]=poisson(dose[i]*min(1,sensitivity*defect*age));
    data.fogged[i]=Number(rand(key^0x547430e3)<fog);
    data.latent[i]=Number(data.fogged[i]||data.hits[i]>=model.threshold[g]);
   }
  }

  // An implicit finite-volume diffusion solve in dry material coordinates.
  // Solutes are diluted as the wet volume changes. The front bath is a
  // finite-rate Robin boundary and the substrate admits no through-flux.
  const dx=8,N=span/dx,A=N*N,coat=2,depth=input.depthSlices,Z=coat+depth+1,vox=Z*A;
  function factor(up,down){
   const L=up.length,inv=float(L),upper=float(L);
   for(let i=0;i<L;i++){
    inv[i]=1/(1+up[i]+down[i]-(i?up[i]*upper[i-1]:0));
    upper[i]=inv[i]*down[i];
   }
   return {up,inv,upper,L};
  }
  function line(v,offset,stride,f,bath){
   const {up,inv,upper,L}=f;
   let at=offset;
   v[at]=(v[at]+up[0]*bath)*inv[0];
   for(let i=1;i<L;i++){
    at+=stride;
    v[at]=(v[at]+up[i]*v[at-stride])*inv[i];
   }
   for(let i=L-2;i>=0;i--){
    at-=stride;
    v[at]+=upper[i]*v[at+stride];
   }
  }
  function vertical(h,D,dt,flow){
   const up=float(Z),down=float(Z);
   let contact=1/(.5*h[0]/D[0]+1/flow);
   for(let i=0;i<Z;i++){
    up[i]=dt*contact/h[i];
    contact=i+1===Z?0:2/(h[i]/D[i]+h[i+1]/D[i+1]);
    down[i]=dt*contact/h[i];
   }
   return factor(up,down);
  }
  function operators(h,D,dt,flow){
   const verticalOp=vertical(h,D,dt,flow),xy=[];
   for(let i=0;i<Z;i++){
    const q=dt*D[i]/(dx*dx),up=float(N).fill(q),down=float(N).fill(q);
    up[0]=0;down[N-1]=0;xy.push(factor(up,down));
   }
   return {verticalOp,xy};
  }
  function disperse(v,op,bath){
   for(let j=0;j<A;j++)line(v,j,A,op.verticalOp,bath);
   for(let k=0;k<Z;k++){
    const p=k*A;
    for(let j=0;j<N;j++)line(v,p+j*N,1,op.xy[k],0);
    for(let j=0;j<N;j++)line(v,p+j,N,op.xy[k],0);
   }
  }
  const dry=float(Z),swelling=float(Z),permeability=float(Z);
  for(let i=0;i<Z;i++){
   const layer=i<coat?0:i<coat+depth?1:2;
   dry[i]=layers[layer].um/[coat,depth,1][layer];
   swelling[i]=layers[layer].swelling;permeability[i]=[.68,1,.065][layer];
  }
  const steps=[],activity=s.diffusion/65*.75+.25,flow=4+40*s.agitation/100;
  const timeStep=input.stepSeconds;
  function chemistrySchedule(){
   const h=dry.slice(),water=float(Z),waterD=permeability.map(v=>v*40);
   let backing=1;
   for(const [stage,duration] of [['develop',s.time*60],['fix',180],['wash',240]]){
    let t=0;
    while(t<duration-1e-8){
     const dt=min(duration-t,timeStep,t<2?.25:t<12?1:timeStep);
     const ww=vertical(h,waterD,dt,flow*2);
     line(water,0,1,ww,1);
     const dil=float(Z),D=float(Z);
     for(let z=0;z<Z;z++){
      const wet=dry[z]*(1+swelling[z]*water[z]);
      dil[z]=h[z]/wet;h[z]=wet;
      D[z]=activity*permeability[z]*(.02+.98*water[z]**2);
     }
     const carrier=operators(h,D.map(v=>v*(stage==='develop'?125:105)),dt,flow);
     const product=operators(h,D.map(v=>v*(stage==='develop'?195:78)),dt,flow);
     steps.push({stage,dt,t,duration,carrier,product,dil,h:h.slice()});
     // Effective rear coating is directly in contact with the bath. Its
     // dye clears by first-order dissolution from the surface inward.
     backing*=Math.exp(-.037*dt*flow/(flow+6));
     t+=dt;
    }
   }
   layers[0].wetUm=h[0]+h[1];
   layers[1].wetUm=h.slice(coat,coat+depth).reduce((a,b)=>a+b,0);
   layers[2].wetUm=h[Z-1];
   for(let i=4;i<7;i++)layers[i].wetUm=layers[i].um*(1+layers[i].swelling);
   let base=0;
   for(let i=0;i<7;i++){
    const l=layers[i];
    l.afterOd=i===6?l.od*backing:l.od;
    base+=l.afterOd;
   }
   // Direct, normal-incidence transmission of clear support at scan time.
   for(let i=0;i<=7;i++){
    const a=i?layers[i-1].n:1,b=i<7?layers[i].n:1;
    base-=Math.log10(1-((a-b)/(a+b))**2);
   }
   return base;
  }
  stats.baseDensity=chemistrySchedule();
  const baseTau=ln10*stats.baseDensity;
  stats.depthSlices=depth;stats.chemistrySteps=steps.length;
  const profile={z:[],developer:float(Z),bromide:float(Z),conversion:float(Z),residual:float(Z)};
  let dz=0;
  for(let k=0;k<Z;k++){profile.z.push(dz+.5*dry[k]);dz+=dry[k]}
  function develop(data,profile,left,top){
   const salt=float(vox),active=float(vox),metal=float(vox),developer=float(vox),bromide=float(vox);
   const bin=new Uint16Array(data.n);
   for(let i=0;i<data.n;i++){
    const z=coat+floor(data.z[i]*depth/zMax);
    const j=bin[i]=z*A+floor(data.y[i]/dx)*N+floor(data.x[i]/dx);
    // Each control volume carries moles in units of mol/m³ × µm. Wet
    // thickness cancels when integrating through the moving mesh.
    const m=(4*pi/3)*data.r[i]**3*agBr/(dx*dx);
    salt[j]+=m;
    if(data.latent[i])active[j]+=m;
   }
   const bath=120,halfRate=30,ki=8;
   const chemical=.011*stock.development*(1-.12*s.developer);
   const target=active.slice(),original=salt.slice();
   let last='',iteration=0;
   const labels={develop:'Developing silver',fix:'Fixing silver halide',wash:'Washing gelatin'};
   for(const step of steps){
    const {stage,dt,carrier,product,h,dil}=step;
    if(stage!==last||iteration%8===0)update(labels[stage],.70+.27*iteration/steps.length,
      {substep:step.t,steps:step.duration,unit:'s'});
    iteration++;
    if(stage!==last&&stage==='fix'){
     for(let k=0;k<Z;k++)for(let j=0;j<A;j++){
      profile.developer[k]+=developer[k*A+j];profile.bromide[k]+=bromide[k*A+j];
      profile.conversion[k]+=target[k*A+j]?metal[k*A+j]/target[k*A+j]:0;
     }
     // Ideal stop and rinse between developer and fixer baths.
     developer.fill(0);bromide.fill(0);
    }
    last=stage;
    for(let k=0;k<Z;k++)if(dil[k]!==1){
     for(let j=k*A;j<(k+1)*A;j++){developer[j]*=dil[k];bromide[j]*=dil[k]}
    }
    disperse(developer,carrier,stage==='develop'?bath:stage==='fix'?1000:0);
    disperse(bromide,product,0);
    if(stage==='wash')continue;
    for(let k=coat;k<coat+depth;k++){
     const vol=h[k];
     for(let j=k*A;j<(k+1)*A;j++){
      const d=developer[j];
      if(stage==='develop'){
       // Effective two-electron donor. Each AgBr reduced leaves one
       // metallic Ag atom plus one mole-equivalent of mobile bromide.
       const rate=chemical*d/(d+halfRate)*ki/(ki+bromide[j]);
       const ds=min(2*d*vol,active[j]*(-Math.expm1(-rate*dt)));
       active[j]-=ds;salt[j]-=ds;metal[j]+=ds;
       developer[j]=max(0,d-.5*ds/vol);bromide[j]+=ds/vol;
      }else{
       // Two thiosulfate ligands per remaining AgBr. Dissolved silver
       // leaves in a mobile complex. Metallic silver stays in place.
       const rate=.068*d/(d+190);
       const ds=min(.5*d*vol,salt[j]*(-Math.expm1(-rate*dt)));
       salt[j]-=ds;
       developer[j]=max(0,d-2*ds/vol);bromide[j]+=ds/vol;
      }
     }
    }
    // The offline guide generator observes the solved time series in place.
    if(observe)observe({left,top,stage,dt,data,bin,salt,original,metal,target,developer});
   }
   for(let j=0;j<vox;j++){
    if(metal[j]<0||salt[j]<0||metal[j]+salt[j]>original[j]+1e-7)throw Error('Silver mass balance failed.');
    profile.residual[floor(j/A)]+=original[j]?salt[j]/original[j]:0;
   }
   for(let i=0;i<data.n;i++){
    const j=bin[i];
    data.silver[i]=data.latent[i]&&target[j]?metal[j]/target[j]:0;
   }
  }

  // Project the retained metal before the scanner. In the grain envelope
  // use unresolved Ag particles with extinction cross section Q πr². Moles
  // and the molar volumes determine their local volume filling fraction.
  const sub=clamp(Math.ceil(side/(size*.145)),1,8),res=size*sub,ppum=res/side;
  const opticalDepth=f32(res*res),extinction=3*1.6/(4*.115)*silverYield;
  const capacity=input.includeGrains?Math.ceil(blockCount)*(Math.ceil(side/block)+2)**2:0;
  const grains=input.includeGrains?{x:f32(capacity),y:f32(capacity),z:f32(capacity),
    diameter:f32(capacity),group:u8(capacity),hits:new Uint32Array(capacity),latent:u8(capacity),
    fogged:u8(capacity),silver:f32(capacity),id:float(capacity)}:null;
  function project(data,left,top){
   for(let i=0;i<data.n;i++){
    if(data.x[i]<guard||data.x[i]>=tile+guard||data.y[i]<guard||data.y[i]>=tile+guard)continue;
    const x=left+data.x[i]-x0,y=top+data.y[i]-y0,r=data.r[i],fraction=data.silver[i];
    if(x>=0&&y>=0&&x<side&&y<side){
     const j=stats.sites++;
     if(grains){
      grains.x[j]=x;grains.y[j]=y;grains.z[j]=data.z[i];grains.id[j]=data.id[i];
      grains.diameter[j]=2*r;grains.silver[j]=fraction;grains.group[j]=data.group[i];
      grains.hits[j]=data.hits[i];grains.latent[j]=data.latent[i];grains.fogged[j]=data.fogged[i];
     }
     stats.latent+=data.latent[i];stats.fogged+=data.fogged[i];
     stats.developed+=Number(fraction>=.5);
     stats.silverMassMgM2+=agBr*.1078682*fraction*(4*pi/3)*r*r*r/(side*side);
    }
    if(!fraction||x+r<=0||y+r<=0||x-r>=side||y-r>=side)continue;
    const leftPx=max(0,Math.ceil((x-r)*ppum-.5)),rightPx=min(res-1,floor((x+r)*ppum-.5));
    const topPx=max(0,Math.ceil((y-r)*ppum-.5)),bottomPx=min(res-1,floor((y+r)*ppum-.5));
    for(let j=topPx;j<=bottomPx;j++){
     const dy=(j+.5)/ppum-y,q=r*r-dy*dy;
     for(let k=leftPx;k<=rightPx;k++){
      const dx=(k+.5)/ppum-x,d=q-dx*dx;
      if(d>0)opticalDepth[j*res+k]+=extinction*fraction*2*sqrt(d);
     }
    }
   }
  }
  // A canonical tile owns all grains whose centers lie inside it, including
  // projected edges outside its footprint. Simulate a neighbor when needed.
  // Offset the global grid by one grain block so aligned 256 µm output
  // tiles need just five solver intervals rather than six at their edges.
  const guardGrain=1.42,shift=8;
  const firstX=floor((x0+shift-guardGrain)/tile),lastX=floor((x0+shift+side+guardGrain)/tile);
  const firstY=floor((y0+shift-guardGrain)/tile),lastY=floor((y0+shift+side+guardGrain)/tile);
  const count=(lastX-firstX+1)*(lastY-firstY+1);
  stats.tiles=count;
  let done=0;
  function update(stage,partial,info={}){
   progress({...info,packets:stats.packets,sites:stats.sites,fraction:(done+partial)/count,stage,tile:done+1,tiles:count});
  }
  // Only batch sessions keep a bounded per-worker LRU. Each entry retains
  // the dry projected state of one solved region at full precision. Resolution
  // and center affect readout only. No photo data outlive the worker.
  const cacheable=reuse&&!grains;
  stats.cachedTiles=0;
  function compact(data){
   const ids=[];
   for(let i=0;i<data.n;i++){
    if(data.x[i]>=guard&&data.x[i]<tile+guard&&data.y[i]>=guard&&data.y[i]<tile+guard)ids.push(i);
   }
   const compacted={n:ids.length};
   for(const k of ['x','y','r','silver','latent','fogged']){
    const arr=data[k],out=compacted[k]=new arr.constructor(ids.length);
    for(let i=0;i<out.length;i++)out[i]=arr[ids[i]];
   }
   return compacted;
  }
  for(let y=firstY;y<=lastY;y++){
   for(let x=firstX;x<=lastX;x++){
    const left=x*tile-guard-shift,top=y*tile-guard-shift;
    const address=[samples,depth,timeStep,x,y].join('/');
    let part=cacheable&&reuse.get(address);
    if(part){
     stats.cachedTiles++;
     stats.packets+=part.packets;
     reuse.delete(address);
     update('Reusing developed silver',.5);
    }else{
     update('Placing crystals',0);
     const data=populate(left,top);
     const fields={developer:float(Z),bromide:float(Z),conversion:float(Z),residual:float(Z)};
     const start=stats.packets;
     energy=float(5);layerLoss=float(7);
     trace(data,left,top);
     develop(data,fields,left,top);
     part={energy,layerLoss,fields,data:cacheable?compact(data):data,packets:stats.packets-start};
    }
    if(cacheable){
     reuse.set(address,part);
     if(reuse.size>56)reuse.delete(reuse.keys().next().value);
    }
    for(let i=0;i<5;i++)totalEnergy[i]+=part.energy[i];
    for(let i=0;i<7;i++)totalLoss[i]+=part.layerLoss[i];
    for(const k of ['developer','bromide','conversion','residual']){
     for(let i=0;i<Z;i++)profile[k][i]+=part.fields[k][i];
    }
    update('Projecting metallic silver',.97);
    project(part.data,left,top);
    done++;
   }
  }
  energy=totalEnergy;layerLoss=totalLoss;
  if(grains)for(const k in grains)grains[k]=grains[k].subarray(0,stats.sites);
  for(let i=0;i<Z;i++){
   for(const key of ['developer','bromide','conversion','residual'])profile[key][i]/=A*count;
  }
  stats.fixResidual=profile.residual.reduce((a,b)=>a+b,0)/depth;
  stats.absorbed=energy[0]/stats.packets;
  stats.reflected=energy[1]/stats.packets;
  stats.transmitted=energy[2]/stats.packets;
  stats.lost=energy[3]/stats.packets;
  stats.residual=energy[4]/stats.packets;
  for(let i=0;i<layers.length;i++)layers[i].absorbed=layerLoss[i]/stats.packets;
  const transmission=f32(size*size),density=f32(size*size);
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
   let t=0;
   for(let b=0;b<sub;b++)for(let a=0;a<sub;a++){
    t+=Math.exp(-opticalDepth[(j*sub+b)*res+i*sub+a]);
   }
   const od=baseTau-Math.log(t/(sub*sub));
   transmission[j*size+i]=Math.exp(-od);
   density[j*size+i]=od/ln10;
   stats.meanDensity+=od/ln10/(size*size);
  }
  stats.integratedDensity=-Math.log10(transmission.reduce((a,b)=>a+b,0)/(size*size));
  stats.seconds=(performance.now()-started)/1000;
  progress({fraction:1,stage:'Ready',tile:done,tiles:count});
  return {density,transmission,size,sideUm:side,center,stats,layers,grains,profile};
 }

 function worker(solve){
  let source;
  const reuse=new Map();
  self.onmessage=({data})=>{
   if(data.field){source=data;return}
   try{
    let sent=-Infinity,lastStage;
    const result=solve({...source,...data},status=>{
     const now=performance.now();
     const key=status.stage+'-'+status.nm;
     if(key!==lastStage||now-sent>100){self.postMessage({status});sent=now;lastStage=key}
    },reuse);
    const buffers=[result.density.buffer,result.transmission.buffer];
    if(result.grains)for(const v of Object.values(result.grains))buffers.push(v.buffer);
    self.postMessage({result},buffers);
   }catch(e){self.postMessage({error:e.message||String(e)})}
  };
 }
 function source({field,settings,stock}){
  const {w,h,lin}=field||{};
  if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||lin?.length!==w*h*3)
    throw Error('HP5 requires a linear RGB field.');
  if(stock?.id!=='hp5plus'||!stock?.model?.silver)throw Error('Choose Ilford HP5 Plus.');
  const s={format:36,ei:0,ev:0,warmth:0,halo:100,coating:100,age:0,humidity:45,storageTemp:21,
   time:8,developer:0,agitation:50,diffusion:65,seed:17461,...settings};
  if(!Number.isFinite(s.time)||s.time<=0||s.time>30||![36,56,120].includes(s.format))
   throw Error('Invalid HP5 development settings.');
  const storage=s.age?storageEffects(stock,s):{sensitivity:[1],ageFog:[0]};
  return {field:{w,h,lin},settings:s,stock,storage};
 }
 function params({center=[.5,.5],sideUm=256,size=512,samples=1,includeGrains=true,allowOutside=false,
                  stepSeconds=4,depthSlices=10}={}){
  if(!Number.isInteger(size)||size<32||size>2048||!Number.isFinite(sideUm)||sideUm<32||sideUm>512||
     !Number.isInteger(samples)||samples<1||samples>16||!Number.isInteger(depthSlices)||depthSlices<4||depthSlices>40||
     !Number.isFinite(stepSeconds)||stepSeconds<.25||stepSeconds>8||center.length!==2||!center.every(Number.isFinite))
   throw Error('Invalid HP5 patch resolution, coordinates or integration settings.');
  return {center,sideUm,size,samples,includeGrains,allowOutside,stepSeconds,depthSlices};
 }
 function session(args){
  const src=source(args);
  const blob=new Blob(['"use strict";(',worker.toString(),')(',solve.toString(),');'],{type:'text/javascript'});
  const url=URL.createObjectURL(blob);
  let w=null,pending=null;
  try{w=new Worker(url)}finally{URL.revokeObjectURL(url)}
  function finish(result,error){
   const job=pending;
   if(!job)return;
   pending=null;job.signal?.removeEventListener('abort',close);
   if(error)job.reject(error);else job.resolve(result);
  }
  function close(){
   w?.terminate();w=null;
   finish(null,new DOMException('HP5 simulation stopped.','AbortError'));
  }
  w.onerror=e=>{finish(null,Error(e.message||'HP5 worker failed.'));close()};
  w.onmessage=({data})=>{
   if(data.status){pending?.onProgress?.(data.status);return}
   finish(data.result,data.error?Error(data.error):null);
  };
  try{w.postMessage(src)}catch(e){close();throw e}
  function render(options, {onProgress,signal}={}){
   return new Promise((resolve,reject)=>{
    if(!w||pending)throw Error('This HP5 session is closed or busy.');
    const request=params(options);
    pending={resolve,reject,signal,onProgress};
    if(signal?.aborted){close();return}
    signal?.addEventListener('abort',close,{once:true});
    try{w.postMessage(request)}catch(e){finish(null,e)}
   });
  }
  return {render,close};
 }
 async function render(args,hooks){
  const job=session(args);
  try{return await job.render(args,hooks)}finally{job.close()}
 }
 function image(result,mode='positive'){
  const {transmission,size,stats}=result;
  const pixels=new Uint8ClampedArray(size*size*4),clear=10**(-stats.baseDensity);
  for(let i=0;i<transmission.length;i++){
   const t=transmission[i],relative=Math.min(1,t/clear);
   // Unit-white inspection inversion. No per-patch normalization or curve.
   const v=mode==='negative'?t:mode==='silver'?relative:1-relative;
   const display=255*(v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055);
   pixels[4*i]=pixels[4*i+1]=pixels[4*i+2]=display;pixels[4*i+3]=255;
  }
  return pixels;
 }
 return Object.freeze({version:1,render,session,image,
  reference:(args,progress,observe)=>solve({...source(args),...params(args)},progress,null,observe)});
})();
