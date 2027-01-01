"""Numerical checks for the glass prescription and offline WebGL projection."""
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright
from browser_checks import wait_for_state

target = Path(sys.argv[1] if len(sys.argv) > 1 else 'docs/index.html').resolve()
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True, args=['--enable-unsafe-swiftshader'])
    page = browser.new_page()
    page.context.set_offline(True)
    page.goto(target.as_uri()+'?studio=1')
    wait_for_state(page, 'frameId>0 && !busy', timeout=60000)
    page.evaluate("""()=>{
      const check=(condition,message)=>{if(!condition)throw Error(message)};
      const near=(a,b,tol,msg)=>check(Math.abs(a-b)<tol,msg+' '+a+' vs '+b);
      const {trace,field,bake}=opticsModel;
      check(lensSummary({lens:0})===null,'Bypass');
      for(let lens=1;lens<lensList.length;lens++){
        const s={lens,aperture:2.8};
        const q=lensSummary(s);
        near(lensSummary(s,1).edgeRadius,Math.hypot(18,18),1e-9,'Square format');
        near(lensSummary(s,2/3).edgeRadius,q.edgeRadius,1e-9,'Portrait format');
        const zAt=(a,h)=>a.z+a.radius*(1-Math.sqrt(1-(h/a.radius)**2));
        const glass=q.surfaces;
        check(glass.length===6,'Element count');
        for(let i=1;i<glass.length;i++){
          const a=glass[i-1],b=glass[i];
          for(let j=0;j<=32;j++){
            const h=Math.min(a.clear,b.clear)*j/32;
            check(zAt(a,h)<zAt(b,h),'Overlapping spherical surfaces');
          }
        }
        const path=[],px=.27*q.pupil,slope=.14;
        const ray=trace(q,slope,px,0,1,path);
        check(ray&&path.length===6,'Valid chief section ray');
        // Reconstruct angles geometrically. Verify n sin(theta)
        // across every interface, independent of the refraction routine.
        path.unshift([-5,px-slope*(q.entrance+5)]);
        path.push([q.film,ray.x]);
        let n=1;
        glass.forEach((a,i)=>{
          const [z,x]=path[i+1];
          near(z,zAt(a,x),1e-10,'Intersection');
          const sine=([u,v])=>Math.abs(((u-z)*x-(v-x)*(z-a.z-a.radius))/
            (a.radius*Math.hypot(u-z,v-x)));
          near(n*sine(path[i]),a.n*sine(path[i+2]),1e-10,'Snell');
          n=a.n;
        });
        check(!trace(q,0,glass[0].clear*1.1,0,1),'Clipping');
        const mirror=trace(q,-slope,-px,0,1);
        near(mirror.x,-ray.x,1e-10,'Symmetry');
        const axis=trace(q,0,0,0,1);
        near(axis.x,0,1e-10,'Axial focus');
        let f=1;
        n=1;
        for(const a of glass){
          f*=1-.08*((n-a.n)/(n+a.n))**2;
          n=a.n;
        }
        near(axis.through,f,1e-10,'Fresnel transmission');
        check(q.center<lensSummary({...s,focus:300}).center,'Far focus');
        check(q.center<lensSummary({...s,focus:-300}).center,'Near focus');
        const ideal=lensSummary({...s,dispersion:0,polish:0});
        const r=trace(ideal,slope,px,0,0),b=trace(ideal,slope,px,0,2);
        near(r.x,b.x,1e-10,'Dispersion disabled');
        check(r.veil===0&&b.veil===0,'Surface scatter disabled');
        check(Math.abs(q.off[0].centroid-q.off[2].centroid)>.001,'Lateral color');
        check(axis.veil>0&&axis.veil<trace(lensSummary({...s,polish:200}),0,0,0,1).veil,'Roughness');
        for(const format of [36,56,120])for(const aperture of [2.8,4,5.6,8,11,16,22]){
          const params={lens,format,aperture,dispersion:format===56?200:100,focus:format===120?-300:0};
          const info=lensSummary(params),atlas=bake(params);
          near(info.pupil,info.focal/aperture,1e-10,'Pupil size');
          check(info.edge>0&&info.center>0&&atlas.data.every(Number.isFinite),'Finite values');
          check(info.off[1].transmission<info.on[1].transmission,'Edge falloff');
          for(let c=0;c<3;c++)for(let i=0;i<atlas.w;i++){
            const row=(k)=>(i+(c*(opticsModel.taps+1)+k)*atlas.w)*4;
            let mass=0;
            for(let k=0;k<opticsModel.taps;k++){
              const w=atlas.data[row(k)+2];
              check(w>=0,'Negative energy');mass+=w;
            }
            const t=row(opticsModel.taps);
            near(mass,atlas.data[t],1e-6,'Tap normalization');
            check(mass>0&&mass<=1&&atlas.data[t+1]>=0&&atlas.data[t+1]<1,'Light budget');
          }
        }
      }

      // Flat-field projection must reproduce model transmission, even when
      // scattered light is redistributed. Then check a high-contrast edge.
      const w=1280,h=854;
      const lin=new Float32Array(3*w*h).fill(1);
      const feed=()=>lab.setSource({lin,w,h},resample(lin,w,h,3,1,720));
      feed();
      for(let lens=1;lens<lensList.length;lens++){
        const s={lens,format:36,aperture:2.8,polish:200},q=lensSummary(s);
        lab.opticalInput(s);
        check(lab.imaging==='optical','Lens enabled');
        for(const [x,y] of [[640,427],[1160,160],[21,835]]){
          const p=lab.pixels('optical',1,1,x,y);
          const radius=Math.hypot(x+.5-w/2,y+.5-h/2)*36/w;
          for(let c=0;c<3;c++)near(p[c],field(q,radius,c).transmission,.012,'Flat field');
        }
        const tex=lab.tex.optical;
        lab.opticalInput({...s,contrast:110,stock:2});
        check(tex===lab.tex.optical,'Cache reuse');
      }
      for(let i=0;i<h;i++)lin.fill(0,i*w*3,(i*w+w/2)*3);
      feed();
      const profile=params=>{
        lab.opticalInput({lens:1,format:36,aperture:2.8,polish:0,...params});
        return lab.pixels('optical',48,1,w/2-24,h/2);
      };
      const clear=profile({}),hazy=profile({polish:200}),blur=profile({focus:-300});
      check(hazy[4*16+1]>clear[4*16+1]+.01,'Veil crosses dark edge');
      check(blur[4*22+1]>clear[4*22+1]+.03,'Defocus broadens edge');
      lab.opticalInput({lens:0});
      check(lab.imaging==='img'&&!lab.tex.optical&&lab.lightField===lab.field,'Direct path');
      lab.check();
    }""")
    browser.close()
print('Passed spherical geometry, refraction, light budgets, GPU projection and bypass.')
