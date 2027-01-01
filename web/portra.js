// Fauxtonic Film • GPL-3.0-or-later
// Portra 400 research model, using HP5's deterministic worker, ray traversal
// and diffusion integrator. Dry µm, wet mol/m³, s, log10 optical density.
// PORTRA.md distinguishes published properties from assumed coefficients.
const Portra=(()=>{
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
  const agBr=6473/.1877722; // AgBr-equivalent solid, mol/m³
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


  const layers=[],emulsions=[];
  let totalDepth=0;
  // Optical and swelling parameters are estimates. 'slug' is used for
  // chemistry and spectral dispersion. n is the visible bulk index.
  function add(name,slug,um,n,od,scatter,swelling,perm,E=2.3,strain=.031){
   const l={name,slug,um,n,od,scatter,swelling,perm,E,strain,wetUm:um,
    afterOd:od,top:totalDepth,index:layers.length,record:-1};
   layers.push(l);totalDepth+=um;
   return l;
  }
  function record(c){
   for(let g=0;g<3;g++){
    const um=[1.95,2.36,1.69][g];
    const name=['Red','Green','Blue'][c]+' • '+['fast','medium','slow'][g]+' / '+['cyan','magenta','yellow'][c];
    const l=add(name,'emulsion',um,1.559,.001,.008*model.forward[c]/.78,.66,1);
    // Equal aspect within a coating makes pairwise exclusion exact by
    // stretching z. Larger, faster grains are the most tabular.
    Object.assign(l,{record:c,group:g,aspect:[.115,.144,.19][g],
      density:stock.density*model.fractions[g],order:emulsions.length});
    emulsions.push(l);
   }
  }
  add('Protective gelatin','coat',.96,1.521,.001,.003,.72,.68);
  add('UV absorber','uv',.59,1.527,.001,.002,.71,.75);
  record(2);
  add('Yellow filter','yellow',.78,1.534,2.2,.002,.75,.81);
  add('Oxidation scavenger B/G','trap',.73,1.522,.001,.001,.72,.94);
  record(1);
  add('Oxidation scavenger G/R','trap',.88,1.522,.001,.001,.72,.94);
  record(0);
  const ah=s.halo>0?max(0,model.od-.5*Math.log10(s.halo/100)):8;
  add('Anti-halation undercoat','ah',1.06,1.52,ah,.004,.7,.81);
  add('Front subbing','adhesion',.24,1.51,.0005,.0003,.19,.065,1.8,.01);
  const wetLayers=layers.length;
  add('ESTAR support','base',s.format===120?190:100,1.575,.005,.00018,0,0,4.5,.0005);
  add('Rear subbing','adhesion',.22,1.51,.0005,.0003,.19,0,1.8,.01);
  add('Anti-curl backing','back',3.25,1.52,.001,.0008,.84,0,2.1,.045);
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
   radiusPitchUm:side/size,samples,modelVersion:1,c41Seconds:s.c41Seconds,baseRGB:input.baseRGB.slice(),direct:input.direct.slice(),
   dyeYield:[0,0,0],recordSites:[0,0,0],recordLatent:[0,0,0]};

  // Integrate each of Film-Sim's three Gaussian incident spectra with
  // three-point Gauss-Hermite quadrature. Table weights sum to one per
  // primary. Intrinsic blue sensitivity in lower layers is also filtered.
  const bands=[],peaks=[650,550,450],sigma=[50,45,55].map(v=>v/2.354820045);
  const volume=emulsions.slice(0,3).reduce((sum,l)=>sum+l.density*pi/6*l.aspect*
   model.diameters[l.group]**3*(Math.sinh(3*model.spread)/(3*model.spread))**3,0);
  for(const c of [2,1,0])for(let node=-1;node<=1;node++){
   const nm=peaks[c]+sigma[c]*node*sqrt(3),weight=node?1/6:2/3;
   const f=555/nm,indices=[1],scattering=[],absorption=[],grain=[];
   for(const l of layers){
    indices.push(l.n+.011*(f*f-1));
    scattering.push(l.scatter*f**2);
    const od=l.slug==='yellow'?l.od/(1+Math.exp((nm-495)/12)):
     l.slug==='uv'?l.od+1.4/(1+Math.exp((nm-391)/7)):l.slug==='ah'?l.od*f**.38:l.od;
    absorption.push(ln10*od/l.um);
    const r=l.record;
    let q=r<0?0:Math.exp(-.5*((nm-peaks[r])/sigma[r])**2);
    if(r===0||r===1)q+=.5*Math.exp(-.5*((nm-421)/25)**2);
    // Peak optical depth from film_sim.spectral's Portra catalog model.
    grain.push(q*1.56055713/volume);
   }
   indices.push(1);
   bands.push({nm,c,weight,indices,scattering,absorption,grain});
  }
  stats.wavelengths=bands.map(b=>b.nm);
  const meter=stock.iso/(s.ei||stock.iso),warmth=2**(s.warmth/200);
  // Unit-balanced primary exposures. A gray patch supplies 10/ISO lx·s
  // in 555 nm equivalent photons across all three illuminating bands.
  const photons=(10/stock.iso)/.18/(683*(6.62607015e-34*299792458/555e-9))*1e-12;
  const gains=[warmth,1,1/warmth].map(k=>photons*meter*2**s.ev*k/3);
  const W=field.w,H=field.h,lin=field.lin;
  function incident(x,y,c){
   const u=clamp(x*W/width-.5,0,W-1),v=clamp(y*H/height-.5,0,H-1);
   const i=floor(u),j=floor(v),fx=u-i,fy=v-j;
   const a=(i+j*W)*3+c,b=i+1===W?0:3,d=j+1===H?0:3*W;
   return max(0,(lin[a]*(1-fx)+lin[a+b]*fx)*(1-fy)+(lin[a+d]*(1-fx)+lin[a+d+b]*fx)*fy)*gains[c];
  }


  let energy,layerLoss;
  const totalEnergy=float(5),totalLoss=float(layers.length);
  // Four-colour packing includes lower-priority neighbors across blocks.
  // Within each separate sublayer coordinates are local dry µm.
  const cache=new Map();
  const blockKey=(x,y)=>(y+4096)*32768+x+4096;
  const color=(x,y)=>(x&1)+2*(y&1);
  function pack(bx,by,l){
   const key=blockKey(bx,by)*16+l.order;
   if(cache.has(key))return cache.get(key);
   const priority=color(bx,by),neighbors=[];
   for(let j=by-1;j<=by+1;j++)for(let i=bx-1;i<=bx+1;i++){
    if(color(i,j)<priority)neighbors.push(pack(i,j,l));
   }
   const num=floor(block*block*l.density+rand(hash(bx,by,3127+l.index)));
   const cell={num,x:f32(num),y:f32(num),z:f32(num),r:f32(num),key};
   const grid=new Int32Array(8*8*10),next=new Int32Array(2200);
   const X=f32(2200),Y=f32(2200),Z=f32(2200),R=f32(2200);
   let k=0;
   function insert(x,y,z,r){
    if(x< -3||x>block+3||y< -3||y>block+3)return;
    const idx=floor(x/2)+2+(floor(y/2)+2)*8+floor(z/2)*64;
    k++;next[k]=grid[idx];grid[idx]=k;X[k]=x;Y[k]=y;Z[k]=z;R[k]=r;
   }
   for(const c of neighbors){
    const delta=(c.key-key)/16,dy=Math.round(delta/32768),dx=delta-dy*32768;
    for(let i=0;i<c.num;i++)insert(c.x[i]+dx*block,c.y[i]+dy*block,c.z[i],c.r[i]);
   }
   function overlaps(x,y,z,r){
    const ext=r+1.42;
    const xlo=floor((x-ext)/2)+2,xhi=floor((x+ext)/2)+2;
    const ylo=floor((y-ext)/2)+2,yhi=floor((y+ext)/2)+2;
    const zlo=max(0,floor((z-ext)/2)),zhi=min(9,floor((z+ext)/2));
    for(let t=zlo;t<=zhi;t++)for(let j=ylo;j<=yhi;j++)for(let i=xlo;i<=xhi;i++){
     for(let q=grid[t*64+j*8+i];q;q=next[q]){
      const dx=x-X[q],dy=y-Y[q],dz=z-Z[q],a=R[q]+r;
      if(dx*dx+dy*dy+dz*dz<a*a)return true;
     }
    }
    return false;
   }

   stream=hash(bx,by,0x3af7c82b^mix(l.index));
   const height=l.um/l.aspect;
   for(let i=0;i<num;i++){
    cell.r[i]=.5*model.diameters[l.group]*Math.exp((random()+random()+random()-1.5)*2*model.spread);
   }
   const order=Array.from(cell.r,(_,i)=>i).sort((a,b)=>cell.r[b]-cell.r[a]);
   for(const i of order){
    const r=cell.r[i];
    let x,y,z,attempt=0;
    do{
     x=random()*block;y=random()*block;z=r+random()*(height-2*r);
     if(++attempt>12000)throw Error('Crystal packing did not converge.');
    }while(overlaps(x,y,z,r));
    insert(x,y,z,r);
    cell.x[i]=x;cell.y[i]=y;cell.z[i]=z;
   }
   cache.set(key,cell);
   return cell;
  }

  function populate(left,top){
   const cells=(span/block)**2;
   const cap=emulsions.reduce((n,l)=>n+Math.ceil(block*block*l.density)*cells,0);
   const data={x:f32(cap),y:f32(cap),z:f32(cap),r:f32(cap),layer:u8(cap),id:float(cap),
    dose:float(cap),hits:new Uint32Array(cap),latent:u8(cap),fogged:u8(cap),silver:f32(cap),
    dye:f32(cap),voxel:new Uint32Array(cap)};
   let n=0;
   for(const l of emulsions){
    update('Packing tabular crystals',.17*l.order/9,l.order,9,'layers');
    // Keep at most one coating's neighborhood in memory.
    cache.clear();
    for(let j=0;j<span/block;j++)for(let i=0;i<span/block;i++){
     const b=pack(i+left/block,j+top/block,l);
     for(let k=0;k<b.num;k++){
      data.x[n]=b.x[k]+i*block;data.y[n]=b.y[k]+j*block;data.z[n]=b.z[k]*l.aspect;
      data.r[n]=b.r[k];data.layer[n]=l.index;data.id[n]=b.key*256+k;n++;
     }
    }
   }
   cache.clear();data.n=n;return data;
  }

  function trace(data,left,top){
   const {x:X,y:Y,z:Z,r:R,dose}=data;
   // Bin grain projections into 1 µm columns. A ray walks the XY grid and
   // each exact 3D oblate ellipsoid chord is clipped to the column's finite interval.
   const head=new Int32Array(span*span*9).fill(-1),capacity=data.n*6;
   const next=new Int32Array(capacity),item=new Int32Array(capacity);
   let n=0;
   for(let i=0;i<data.n;i++){
    const x=X[i],y=Y[i],r=R[i];
    for(let b=max(0,floor(y-r));b<=min(span-1,floor(y+r));b++)
     for(let a=max(0,floor(x-r));a<=min(span-1,floor(x+r));a++){
      const j=layers[data.layer[i]].order*span*span+b*span+a;item[n]=i;next[n]=head[j];head[j]=n++;
     }
   }
   if(n>=capacity)throw Error('Insufficient optical bin capacity.');
   const ordered=new Int32Array(128),start=float(128),chord=float(128);
   const reps=samples*4;
   let sx,sy,c,coeff,weight;
   // Periodic continuation in the guard only. After a full span of travel,
   // reevaluate the *source* at its true displaced position, rather than
   // tiling the image. This includes off-patch point lights on rear returns.
   function cross(x,y,z,dx,dy,dz,L,mu,w,l){
    const coat=layers[l],base=coat.order*span*span,scale=1/coat.aspect;
    const uz=dz*scale,inv=1/(dx*dx+dy*dy+uz*uz);
    let last=0,ex=Infinity,ey=Infinity,light=0;
    let t=0,ix=floor(x),iy=floor(y);
    const stepx=dx>=0?1:-1,stepy=dy>=0?1:-1;
    const tx=dx===0?Infinity:abs(1/dx),ty=dy===0?Infinity:abs(1/dy);
    let ax=dx===0?Infinity:((dx>0?ix+1:ix)-x)/dx;
    let ay=dy===0?Infinity:((dy>0?iy+1:iy)-y)/dy;
    for(let step=0;t<L&&w>1e-10&&step<4096;step++){
     const end=min(L,ax,ay),ox=span*floor(ix/span),oy=span*floor(iy/span);
     let nc=0;
     for(let b=head[base+(iy-oy)*span+ix-ox];b>=0;b=next[b]){
      const i=item[b],xx=x-ox-X[i],yy=y-oy-Y[i],zz=(z-Z[i])*scale;
      const mid=-(dx*xx+dy*yy+uz*zz)*inv;
      const disc=(R[i]*R[i]-xx*xx-yy*yy-zz*zz)*inv+mid*mid;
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
      light=incident(sx-ox,sy-oy,c)*weight/reps;ex=ox;ey=oy;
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
   for(let b=0;b<bands.length;b++){
    const band=bands[b];
    const prior=energy.slice(),priorLoss=layerLoss.slice();
    c=band.c;weight=band.weight;
    const indices=band.indices,scatter=band.scattering,absorb=band.absorption;
    const n0=indices[1],roulette=hash(left,top,0x5dd3cda9^mix(b));
    for(let k=0;k<reps;k++)for(let j=0;j<span;j++)for(let i=0;i<span;i++){
     if(!i&&!j)update('Tracing photons',.17+.47*(b+k/reps)/bands.length,
       b*reps+k+1,bands.length*reps,'passes',band.nm);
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
       if((coeff=band.grain[l])>1e-10)w=cross(x,y,z,dx,dy,dz,L,absorb[l],w,l);
       else{
        w*=Math.exp(-absorb[l]*L);
        energy[3]+=initial-w;
       }
       layerLoss[l]+=initial-w;
       x+=dx*L;y+=dy*L;z=clamp(z+dz*L,0,depth);
       if(travel<bound){
        // Henyey–Greenstein phase function in the local ray frame.
        const g=layers[l].record>=0?.82:.65;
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
    // The transport ledger is for an equal-energy, three-primary test
    // source. Normalize each band's share by its quadrature weight.
    for(let i=0;i<5;i++)energy[i]=prior[i]+3*weight*(energy[i]-prior[i]);
    for(let i=0;i<layers.length;i++)layerLoss[i]=priorLoss[i]+3*weight*(layerLoss[i]-priorLoss[i]);
   }

   update('Forming latent image',.64);
   const cFactor=s.coating/100;
   const fogs=storage.ageFog.map(v=>1-(1-model.fog)*Math.exp(-v));
   for(let i=0;i<data.n;i++){
    const id=data.id[i],l=layers[data.layer[i]],c=l.record,g=l.group;
    const key=hash(id,Math.floor(id/4294967296),0x64d74114);
    stream=key;
    const defect=Math.exp(.095*cFactor*(2*rand(key^0xbf58476d)-1));
    const efficiency=min(1,model.sensitivities[g]*defect*storage.sensitivity[c]);
    data.hits[i]=poisson(data.dose[i]*efficiency);
    data.fogged[i]=Number(rand(key^0x547430e3)<fogs[c]);
    data.latent[i]=Number(data.fogged[i]||data.hits[i]>=model.threshold[g]);
   }
  }
  // The front coating is accessible to the baths, the support is a closed
  // boundary. No common z cell is shared between two coatings.
  const dx=8,N=span/dx,A=N*N,depth=input.depthSlices;
  const zLayer=[],dry=[];
  for(const l of layers.slice(0,wetLayers)){
   l.first=zLayer.length;l.slices=l.record>=0?Math.ceil(depth/9):1;
   for(let j=0;j<l.slices;j++){zLayer.push(l);dry.push(l.um/l.slices)}
  }
  const Z=zLayer.length,vox=A*Z;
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

  const steps=[],activity=s.diffusion/65*.75+.25,flow=4+40*s.agitation/100;
  const timeStep=input.stepSeconds;
  const stages=[
   ['Developing dyes',s.c41Seconds,.66,.80],
   ['Bleaching silver',390,.80,.865],
   ['Fixing silver halide',390,.865,.93],
   ['Washing gelatin',180,.93,.96]
  ];
  function schedule(){
   const h=Float64Array.from(dry),water=float(Z);
   const waterD=Float64Array.from(zLayer,l=>l.perm*46);
   for(let phase=0;phase<stages.length;phase++){
    const [stage,duration]=stages[phase];
    let t=0;
    while(t<duration-1e-8){
     // Keep the fast color reaction/split transport interval <= 1 s.
     const dt=min(duration-t,timeStep,t<2?.25:t<12||phase===0?1:timeStep);
     line(water,0,1,vertical(h,waterD,dt,flow*2),1);
     const dil=float(Z),D=float(Z);
     for(let z=0;z<Z;z++){
      const l=zLayer[z],wet=dry[z]*(1+l.swelling*water[z]);
      dil[z]=h[z]/wet;h[z]=wet;
      D[z]=activity*l.perm*(.02+.98*water[z]**2);
     }
     const op=d=>operators(h,D.map(v=>v*d),dt,flow);
     const item={stage,phase,t:t+dt,dt,dil,h:h.slice(),bath:op([156,88,170,250][phase])};
     if(!phase){
      item.oxidized=op(.48);item.inhibitor=op(6);item.bromide=op(202);
     }
     steps.push(item);t+=dt;
    }
   }
   for(const l of layers.slice(0,wetLayers)){
    l.wetUm=h.slice(l.first,l.first+l.slices).reduce((sum,t)=>sum+t,0);
   }
   layers[layers.length-1].wetUm=layers.at(-1).um*(1+layers.at(-1).swelling);
   return h;
  }
  const wet=schedule();
  const metrics=['developer','oxidized','bromide','inhibitor','coupler','dye','conversion','residual'];
  function newProfile(){return Object.fromEntries(metrics.map(k=>[k,float(Z)]))}
  const profile=newProfile();
  profile.layer=Uint8Array.from(zLayer,l=>l.index);
  profile.depth=Float64Array.from(zLayer,(l,i)=>l.top+(i-l.first+.5)*dry[i]);
  profile.wet=wet;
  profile.dry=Float64Array.from(dry);


  // Reacting inventories are concentrations per wet coating volume.
  // Trapped centres select developable AgX. Couplers and silver are
  // immobile. Only soluble material traverses a layer boundary.
  const extinction=[.0061,.0059,.0058]; // base-ten OD / (mol/m³ µm)
  const couplerLoading=[59,63,65];
  const ledgerNames=['silver','reduced','remainingMetal','remainingHalide','removed','coupler',
    'couplerLeft','formed','developerOxidized','bleachConsumed','fixerConsumed','retainedComplex'];
  function develop(data,fields,left,top){
   const silver=float(vox),active=float(vox),metal=float(vox),converted=float(vox);
   const coupler=float(vox),dye=float(vox),remaining=float(vox),clearing=float(vox);
   const developer=float(vox),oxidized=float(vox),bromide=float(vox),inhibitor=float(vox);
   const bleach=float(vox),fixer=float(vox),complex=float(vox);
   const ledger=Object.fromEntries(ledgerNames.map(k=>[k,0]));
   for(let i=0;i<data.n;i++){
    const l=layers[data.layer[i]],r=data.r[i];
    const z=l.first+min(l.slices-1,floor(data.z[i]*l.slices/l.um));
    const j=z*A+min(N-1,floor(data.x[i]/dx))+N*min(N-1,floor(data.y[i]/dx));
    data.voxel[i]=j;
    const amount=4*pi/3*r*r*r*l.aspect*agBr/(dry[z]*dx*dx);
    silver[j]+=amount;
    if(data.latent[i])active[j]+=amount;
   }
   for(let z=0;z<Z;z++){
    const l=zLayer[z];
    for(let j=z*A;j<(z+1)*A;j++){
     remaining[j]=silver[j];ledger.silver+=silver[j]*dry[z];
     if(l.record>=0&&silver[j]>0){
      coupler[j]=couplerLoading[l.record];
      ledger.coupler+=coupler[j]*dry[z];
     }
     if(l.slug==='yellow'||l.slug==='ah')clearing[j]=1;
    }
   }
   for(let i=0;i<steps.length;i++){
    const step=steps[i],{stage,phase,t,dt,h,dil,bath}=step;
    const [_,duration,start,end]=stages[phase],final=t>=duration-1e-8;
    if(i===0||steps[i-1].phase!==phase||final||!(i%6)){
     update(stage,start+(end-start)*(t/duration),t,duration,'s');
    }
    for(let z=0;z<Z;z++){
     const f=dil[z];
     if(f===1)continue;
     for(let j=z*A;j<(z+1)*A;j++){
      silver[j]*=f;active[j]*=f;metal[j]*=f;converted[j]*=f;remaining[j]*=f;
      coupler[j]*=f;dye[j]*=f;developer[j]*=f;oxidized[j]*=f;bromide[j]*=f;
      inhibitor[j]*=f;bleach[j]*=f;fixer[j]*=f;complex[j]*=f;
     }
    }
    if(phase===0){
     disperse(developer,bath,15.4);
     disperse(bromide,step.bromide,0);
     disperse(inhibitor,step.inhibitor,0);
     for(let z=0;z<Z;z++){
      const l=zLayer[z];
      for(let j=z*A;j<(z+1)*A;j++){
       if(clearing[j])clearing[j]*=Math.exp(-.014*dt*developer[j]);
       if(!active[j])continue;
       const rate=.011/(1+.006*bromide[j]+.36*inhibitor[j]);
       const reduced=min(2*developer[j],(active[j]-metal[j])*(-Math.expm1(-dt*rate*developer[j]/15.4)));
       metal[j]+=reduced;remaining[j]-=reduced;
       developer[j]-=.5*reduced;oxidized[j]+=.5*reduced;
       bromide[j]+=reduced;
       ledger.developerOxidized+=.5*reduced*h[z];
      }
     }
     disperse(oxidized,step.oxidized,0);
     for(let z=0;z<Z;z++){
      const l=zLayer[z],decay=l.slug==='trap'?6:.75;
      for(let j=z*A;j<(z+1)*A;j++){
       // Effective two-equivalent coupler. Oxidation scavengers in the
       // spacers reduce interimage coupling. DIR byproduct is mobile.
       const k=.0037*coupler[j],kAll=decay+k;
       const reacted=oxidized[j]*(-Math.expm1(-dt*kAll));
       const paired=min(coupler[j],reacted*k/kAll);
       oxidized[j]-=reacted;coupler[j]-=paired;dye[j]+=paired;
       inhibitor[j]=inhibitor[j]*Math.exp(-.12*dt)+.045*paired;
       if(final){
        converted[j]=metal[j];
        fields.developer[z]+=developer[j];fields.bromide[z]+=bromide[j];
        fields.oxidized[z]+=oxidized[j];fields.inhibitor[z]+=inhibitor[j];
        fields.coupler[z]+=coupler[j];fields.dye[z]+=dye[j];
        fields.conversion[z]+=silver[j]>0?converted[j]/silver[j]:0;
       }
      }
     }
    }else if(phase===1){
     disperse(bleach,bath,160);
     for(let z=0;z<Z;z++)for(let j=z*A;j<(z+1)*A;j++){
      // One ferric ion oxidizes one silver atom. Bromide in excess.
      const n=min(bleach[j],metal[j]*(-Math.expm1(-dt*.0007*bleach[j])));
      metal[j]-=n;remaining[j]+=n;bleach[j]-=n;
      ledger.bleachConsumed+=n*h[z];
      if(clearing[j])clearing[j]*=Math.exp(-.0005*dt*bleach[j]);
     }
    }else{
     disperse(complex,bath,0);
     if(phase===2){
      disperse(fixer,bath,975);
      for(let z=0;z<Z;z++)for(let j=z*A;j<(z+1)*A;j++){
       const n=min(.5*fixer[j],remaining[j]*(-Math.expm1(-dt*.00013*fixer[j])));
       remaining[j]-=n;fixer[j]-=2*n;complex[j]+=n;
       ledger.removed+=n*h[z];ledger.fixerConsumed+=2*n*h[z];
      }
     }
    }
    if(observe&&final)observe({stage,t,left,top,h,developer,bromide,inhibitor,oxidized,
     coupler,dye,metal,remaining,complex,active,silver});
   }
   for(let z=0;z<Z;z++){
    const l=zLayer[z],h=wet[z];
    for(let j=z*A;j<(z+1)*A;j++){
     ledger.reduced+=converted[j]*h;ledger.remainingMetal+=metal[j]*h;
     ledger.remainingHalide+=remaining[j]*h;ledger.couplerLeft+=coupler[j]*h;
     ledger.formed+=dye[j]*h;ledger.retainedComplex+=complex[j]*h;
     fields.residual[z]+=silver[j]?(remaining[j]+metal[j])/silver[j]:0;
     if(j===z*A&&(l.slug==='ah'||l.slug==='yellow')){
      l.afterOd=l.od*clearing[j];
     }
    }
   }
   // Assign the actual quantity coupled in a cell in proportion to
   // activated AgBr volume. In a neighboring cell reached by migrating
   // oxidized developer only, all local sites share the dye instead.
   for(let i=0;i<data.n;i++){
    const j=data.voxel[i],l=layers[data.layer[i]],r=data.r[i];
    if(data.latent[i]&&active[j])data.silver[i]=converted[j]/active[j];
    if(!dye[j]||(!data.latent[i]&&active[j]))continue;
    const amount=4*pi/3*r*r*r*l.aspect*agBr;
    data.dye[i]=amount*dye[j]/(active[j]||silver[j])*extinction[l.record];
   }
   return ledger;
  }


  const guardGrain=7.9,shift=8;
  const firstX=floor((x0+shift-guardGrain)/tile),lastX=floor((x0+shift+side+guardGrain)/tile);
  const firstY=floor((y0+shift-guardGrain)/tile),lastY=floor((y0+shift+side+guardGrain)/tile);
  const count=(lastX-firstX+1)*(lastY-firstY+1);
  stats.tiles=count;stats.cachedTiles=0;
  let done=0;
  function update(stage,partial,substep=0,steps=1,unit='tiles',nm){
   progress({packets:stats.packets,fraction:(.96*done+partial)/count,stage,tile:done+1,tiles:count,substep,steps,unit,nm});
  }
  const maxPerBlock=emulsions.reduce((sum,l)=>sum+Math.ceil(l.density*block*block),0);
  const cap=maxPerBlock*(Math.ceil(side/block)+1)**2;
  const grains=input.includeGrains?{x:f32(cap),y:f32(cap),z:f32(cap),diameter:f32(cap),
   thickness:f32(cap),group:u8(cap),hits:new Uint32Array(cap),latent:u8(cap),fogged:u8(cap),
   silver:f32(cap),id:float(cap),layer:u8(cap),channel:u8(cap),dye:f32(cap)}:null;
  const capacity=maxPerBlock*(Math.ceil((side+2*guardGrain)/block)+1)**2;
  const clouds={x:f32(capacity),y:f32(capacity),radius:f32(capacity),mass:f32(capacity),channel:u8(capacity)};
  let nCloud=0;
  const radii=model.clouds.map(sigma=>clamp(Math.sqrt(8)*sigma,1.25,guardGrain));
  const ledger=Object.fromEntries(ledgerNames.map(k=>[k,0]));
  const cacheable=reuse&&!grains;
  function dryTile(data){
   const ids=[];
   for(let i=0;i<data.n;i++){
    if(data.x[i]>=guard&&data.x[i]<tile+guard&&data.y[i]>=guard&&data.y[i]<tile+guard)ids.push(i);
   }
   const compacted={n:ids.length};
   for(const k of ['x','y','r','silver','latent','fogged','layer','dye']){
    const arr=data[k],out=compacted[k]=new arr.constructor(ids.length);
    for(let j=0;j<out.length;j++)out[j]=arr[ids[j]];
   }
   return compacted;
  }
  function collect(data,left,top){
   for(let i=0;i<data.n;i++){
    if(data.x[i]<guard||data.x[i]>=tile+guard||data.y[i]<guard||data.y[i]>=tile+guard)continue;
    const x=left+data.x[i]-x0,y=top+data.y[i]-y0,l=layers[data.layer[i]];
    const c=l.record,g=l.group,r=data.r[i],mass=data.dye[i],radius=radii[g];
    if(x>=0&&y>=0&&x<side&&y<side){
     const j=stats.sites++;
     if(grains){
      grains.x[j]=x;grains.y[j]=y;grains.z[j]=l.top+data.z[i];grains.id[j]=data.id[i];
      grains.diameter[j]=2*r;grains.thickness[j]=2*r*l.aspect;grains.silver[j]=data.silver[i];
      grains.group[j]=g;grains.hits[j]=data.hits[i];grains.latent[j]=data.latent[i];
      grains.fogged[j]=data.fogged[i];grains.channel[j]=c;grains.layer[j]=l.index;grains.dye[j]=mass;
     }
     stats.recordSites[c]++;stats.recordLatent[c]+=data.latent[i];
     stats.latent+=data.latent[i];stats.fogged+=data.fogged[i];
     stats.developed+=Number(data.silver[i]>=.5);
     stats.dyeYield[c]+=mass/(side*side);
     stats.silverMassMgM2+=agBr*.1078682*data.silver[i]*4*pi/3*r*r*r*l.aspect/(side*side);
    }
    if(!mass||x+radius<=0||y+radius<=0||x-radius>=side||y-radius>=side)continue;
    clouds.x[nCloud]=x;clouds.y[nCloud]=y;clouds.radius[nCloud]=radius;
    clouds.mass[nCloud]=mass;clouds.channel[nCloud]=c;nCloud++;
   }
  }
  for(let y=firstY;y<=lastY;y++)for(let x=firstX;x<=lastX;x++){
   const left=x*tile-guard-shift,top=y*tile-guard-shift;
   const address=[samples,depth,timeStep,x,y].join('/');
   let part=cacheable&&reuse.get(address);
   if(part){
    stats.cachedTiles++;
    stats.packets+=part.packets;
    reuse.delete(address);
    update('Reusing developed dyes',.5);
   }else{
    const data=populate(left,top),fields=newProfile();
    const start=stats.packets;
    energy=float(5);layerLoss=float(layers.length);
    trace(data,left,top);
    const balance=develop(data,fields,left,top);
    part={energy,layerLoss,fields,balance,data:cacheable?dryTile(data):data,packets:stats.packets-start,
     clear:layers.map(l=>l.afterOd)};
   }
   if(cacheable){
    reuse.set(address,part);
    if(reuse.size>42)reuse.delete(reuse.keys().next().value);
   }
   for(let i=0;i<5;i++)totalEnergy[i]+=part.energy[i];
   for(let i=0;i<layers.length;i++){
    totalLoss[i]+=part.layerLoss[i];layers[i].afterOd=part.clear[i];
   }
   for(const k of ledgerNames)ledger[k]+=part.balance[k]/(A*count);
   for(const k of metrics)for(let i=0;i<Z;i++)profile[k][i]+=part.fields[k][i]/(A*count);
   collect(part.data,left,top);done++;
  }
  if(grains)for(const k in grains)grains[k]=grains[k].subarray(0,stats.sites);
  for(const k in clouds)clouds[k]=clouds[k].subarray(0,nCloud);
  stats.chemistry=ledger;
  stats.silverResidual=ledger.remainingMetal/ledger.silver;
  stats.fixResidual=(ledger.remainingHalide+ledger.retainedComplex)/ledger.silver;
  stats.absorbed=totalEnergy[0]/stats.packets;stats.reflected=totalEnergy[1]/stats.packets;
  stats.transmitted=totalEnergy[2]/stats.packets;stats.lost=totalEnergy[3]/stats.packets;
  stats.residual=totalEnergy[4]/stats.packets;
  for(let i=0;i<layers.length;i++)layers[i].absorbed=totalLoss[i]/stats.packets;
  stats.baseDensity=stats.baseRGB.reduce((a,b)=>a+b,0)/3;
  stats.clouds=nCloud;
  const result={size,sideUm:side,center,stats,layers,grains,profile};
  // The accelerated path uses these same centers, radii, masses and
  // four subpixel samples. Integrate in linear light, never in density.
  function project(){
   const res=size*2,pitch=side/res,sub=f32(res*res*3);
   const dye=result.dye=f32(size*size*3),transmission=result.transmission=f32(size*size*3);
   for(let i=0;i<nCloud;i++){
    if(!(i%8192))progress({stage:'Projecting dye clouds',tile:count,tiles:count,
      fraction:.96+.03*i/nCloud,substep:i,steps:nCloud,unit:'clouds'});
    const x=clouds.x[i],y=clouds.y[i],r=clouds.radius[i],c=clouds.channel[i];
    const inv=1/(r*r),k=3/pi*inv*clouds.mass[i];
    const i0=max(0,Math.ceil((x-r)/pitch-.5)),i1=min(res-1,floor((x+r)/pitch-.5));
    const j0=max(0,Math.ceil((y-r)/pitch-.5)),j1=min(res-1,floor((y+r)/pitch-.5));
    for(let b=j0;b<=j1;b++){
     const dy=(b+.5)*pitch-y,t=1-dy*dy*inv;
     for(let a=i0;a<=i1;a++){
      const dx=(a+.5)*pitch-x,v=t-dx*dx*inv;
      if(v>0)sub[3*(b*res+a)+c]+=k*v*v;
     }
    }
   }
   const D=stats.direct,base=stats.baseRGB;
   let total=0,log=0;
   for(let j=0;j<size;j++){
    if(!(j%32))progress({stage:'Reading transmission',tile:count,tiles:count,
     fraction:.99+.01*j/size,substep:j,steps:size,unit:'rows'});
    for(let i=0;i<size;i++){
     const out=(j*size+i)*3;
     for(let a=0;a<4;a++){
      const q=3*((2*j+(a>>1))*res+2*i+(a&1));
      for(let c=0;c<3;c++){
       dye[out+c]+=.25*sub[q+c];
       const od=base[c]+D[c]*sub[q]+D[3+c]*sub[q+1]+D[6+c]*sub[q+2];
       transmission[out+c]+=.25*Math.exp(-ln10*od);
      }
     }
     for(let c=0;c<3;c++){const t=transmission[out+c];total+=t;log-=Math.log10(t)}
    }
   }
   stats.integratedDensity=-Math.log10(total/transmission.length);stats.meanDensity=log/transmission.length;
  }
  if(input.deferProjection)result.clouds=clouds;
  else project();
  stats.seconds=(performance.now()-started)/1000;
  progress({fraction:1,stage:input.deferProjection?'Dyes ready':'Ready',tile:done,tiles:count,
   substep:done,steps:count,unit:'tiles'});
  return result;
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
    const buffers=result.clouds?Object.values(result.clouds).map(a=>a.buffer):[result.dye.buffer,result.transmission.buffer];
    if(result.grains)for(const v of Object.values(result.grains))buffers.push(v.buffer);
    self.postMessage({result},buffers);
   }catch(e){self.postMessage({error:e.message||String(e)})}
  };
 }
 function materials(stock){
  // Use the same readout coefficients as the physical scanner. Fallback
  // entries are exact samples of film_sim.spectral's masked stock table.
  const sample=stock&&typeof scannerFor==='function'?scannerFor(stock).samples:null;
  const indices=sample&&[650,550,450].map(n=>sample.wavelength.indexOf(n));
  const baseRGB=sample?indices.map(i=>sample.support[i]):
   [.08642107351909165,.30549435030149535,.7838316636668248];
  const direct=sample?[2,1,0].flatMap(layer=>indices.map(i=>sample.dyes[layer][i])):
   [.48923359912497044,.2224774980298983,.07721029267478814,
    .04347782030274932,.9614778391901166,.24106614355037084,
    .0003577465396236214,.03311478750178978,.9773645408783199];
  return {baseRGB,direct};
 }
 function source({field,settings,stock}){
  const {w,h,lin}=field||{};
  if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||lin?.length!==w*h*3)
    throw Error('Portra requires a linear RGB field.');
  if(stock?.id!=='portra400'||!stock?.model?.diameters)throw Error('Choose Kodak Portra 400.');
  const s={format:36,ei:0,ev:0,warmth:0,halo:100,coating:100,age:0,humidity:45,storageTemp:21,
   time:8,agitation:50,diffusion:65,seed:17461,...settings};
  s.c41Seconds??=195*s.time/8;
  if(!(s.c41Seconds>0&&s.c41Seconds<=900)||!Number.isFinite(s.time)||s.time<=0||s.time>30||![36,56,120].includes(s.format))
   throw Error('Invalid Portra development settings.');
  const storage=s.age?storageEffects(stock,s):{sensitivity:[1,1,1],ageFog:[0,0,0]};
  return {field:{w,h,lin},settings:s,stock,storage,...materials(stock)};
 }
 function params({center=[.5,.5],sideUm=64,size=256,samples=1,includeGrains=true,allowOutside=false,
                  stepSeconds=4,depthSlices=18,deferProjection=false}={}){
  if(!Number.isInteger(size)||size<32||size>2048||!Number.isFinite(sideUm)||sideUm<32||sideUm>512||
     !Number.isInteger(samples)||samples<1||samples>16||!Number.isInteger(depthSlices)||depthSlices<4||depthSlices>40||
     !Number.isFinite(stepSeconds)||stepSeconds<.25||stepSeconds>8||center.length!==2||!center.every(Number.isFinite))
   throw Error('Invalid Portra patch resolution, coordinates or integration settings.');
  return {center,sideUm,size,samples,includeGrains,allowOutside,stepSeconds,depthSlices,deferProjection};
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
   finish(null,new DOMException('Portra simulation stopped.','AbortError'));
  }
  w.onerror=e=>{finish(null,Error(e.message||'Portra worker failed.'));close()};
  w.onmessage=({data})=>{
   if(data.status){pending?.onProgress?.(data.status);return}
   finish(data.result,data.error?Error(data.error):null);
  };
  try{w.postMessage(src)}catch(e){close();throw e}
  function render(options, {onProgress,signal}={}){
   return new Promise((resolve,reject)=>{
    if(!w||pending)throw Error('This Portra session is closed or busy.');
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
  const {transmission,dye,size,stats}=result;
  if(!transmission)throw Error('Project the dye clouds before readout.');
  // Unmix spectral cross-absorption in base-subtracted OD before the
  // inspection inversion. No patch-level extrema or fitted tone curve.
  const [a,d,g,b,e,h,c,f,j]=stats.direct||materials().direct;
  const det=a*(e*j-f*h)-b*(d*j-f*g)+c*(d*h-e*g);
  const inv=[e*j-f*h,c*h-b*j,b*f-c*e,f*g-d*j,a*j-c*g,c*d-a*f,d*h-e*g,b*g-a*h,a*e-b*d].map(v=>v/det);
  const pixels=new Uint8ClampedArray(size*size*4);
  const od=[0,0,0];
  for(let i=0;i<size*size;i++){
   for(let k=0;k<3;k++)od[k]=-Math.log10(Math.max(1e-16,transmission[i*3+k]))-stats.baseRGB[k];
   for(let c=0;c<3;c++){
    const mass=Math.max(0,od[0]*inv[3*c]+od[1]*inv[3*c+1]+od[2]*inv[3*c+2]);
    const v=mode==='negative'?transmission[i*3+c]:mode==='dye'?10**(-(dye?.[3*i+c]??mass)):
     1-10**(-mass);
    pixels[4*i+c]=255*(v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055);
   }
   pixels[4*i+3]=255;
  }
  return pixels;
 }
 return Object.freeze({version:1,render,session,image,
  reference:(args,progress,observe)=>solve({...source(args),...params(args)},progress,null,observe)});
})();
