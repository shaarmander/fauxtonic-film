"""Rebuild the offline application with Python 3.11+, numpy and Rust/WASM."""
from pathlib import Path
import json, base64, subprocess, os, sys, re, hashlib
from film_sim.spectral_bake import bake_direct, profile_info, RECORDS
from film_sim.print_bake import print_tables
import numpy as np
from film_sim.stocks import STOCKS
from film_sim.catalog import CATALOG, CATALOG_STOCKS
from film_sim.spectral import build_spectral_model,SpectralConfig
ROOT=Path(__file__).resolve().parent
os.chdir(ROOT)
def enc(b):return base64.b64encode(b).decode()
def jsfile(name):return Path(name).read_text(encoding="utf8")
def jsval(x):return json.dumps(x,separators=(',',':')).replace('</','<\\/')
# Integrate Film-Sim's scanner on a grid of C/M/Y densities. Store optical density
# instead of transmission for smooth interpolation near the dense end of the negative.
def catalog():
    # Expose numeric population parameters to the solver and the stock information panel.
    rows=[]
    from calibration.reference import approved_profiles
    calibrated=approved_profiles()
    legacy=json.loads(jsfile('calibration/legacy-v1.json'))
    for st in CATALOG:
        stock=CATALOG_STOCKS[st['band']]
        layer=stock.layers[1]
        pops=layer.populations
        assert len(pops)==3 and len({p.name for p in pops})==3
        assert st['id'] not in {row['id'] for row in rows}
        assert len(st['bal'])==3 and 0<st['iso'] and st['habit'] in (0,1,2)
        assert all(pops[i].diameter_um>pops[i+1].diameter_um for i in range(2))
        fractions=[p.areal_density_per_um2/layer.total_crystal_density_per_um2 for p in pops]
        diameters=[p.diameter_um for p in pops]
        spread=[.13,.185,.205][st['habit']]
        # A diameter multiplier exp(spread*Z), Z=sum(three centred uniforms).
        # Correct the mean projected area so a change in polydispersity preserves dose.
        mean_area=(np.sinh(2*spread)/(2*spread))**3
        dye=[p.dye_yield_um2 for p in pops]
        norm=sum(x*y for x,y in zip(fractions,dye))
        assert norm>0
        scatter=layer.forward_scatter_sigma_um
        depth=[8.,12.5,14.][st['habit']]
        mono=bool(st.get('mono'))
        silver=mono and st['process']!='C-41'
        reversal=bool(st.get('reversal'))
        # Relative growth, consumption and inhibition coefficients for the model bath.
        # No processing instructions or manufacturer chemistry enter these values.
        consumption,restraint=(3.85,.25) if silver else (3.32,.13) if reversal else (3.5,.18)
        model=dict(diameters=diameters,fractions=fractions,scatter=scatter,
            forward=[q.forward_scatter_sigma_um for q in stock.layers[::-1]],
            fog=stock.fog_fraction,od=stock.anti_halation_od,depth=depth,
            threshold=[p.threshold_hits for p in pops],spread=spread,
            sensitivities=[p.sensitivity*p.absorption_efficiency for p in pops],
            mass=[y/(norm*mean_area) for y in dye],
            clouds=[p.cloud_sigma_um for p in pops],
            gelatin=min(.1,max(.017,.052*scatter)),silver=silver,
            kinetics=[st['development'],consumption,restraint])
        row=dict(st,model=model)
        if st['id'] in legacy:row['legacyTone']=legacy[st['id']]
        if st['id'] in calibrated:
            row['tone']=calibrated[st['id']]
        rows.append(row)
    return rows

def profiles():
    bands={}
    # Original MobiCat profiles share film bands but have separate sensitivities.
    ids={row['id']:row['band'] for row in CATALOG}
    ids.update(daylight400='generic400',fine100='finegrain100',night800t='remjetfree800',silver400='generic400')
    assert ids.keys()==RECORDS.keys()
    records={}
    for name,stock in (CATALOG_STOCKS | STOCKS).items():
        m=build_spectral_model(stock,SpectralConfig())
        d=m.direct_absorption[::-1]; b=m.halation_absorption[::-1]
        norm=(d+b).sum(axis=1)[:,None]
        bands[name]=dict(direct=(d/norm).T.ravel().tolist(),bounce=(b/norm).T.ravel().tolist(),
            fog=stock.fog_fraction,blur=stock.layers[1].populations[1].cloud_sigma_um,
            scatter=m.halation_sigma_per_channel_um.tolist())
        for stock_id,band in ids.items():
            if band!=name:continue
            direct=bake_direct(stock_id,d/norm).T.ravel().tolist()
            records[stock_id]=dict(direct81=direct,**profile_info(stock_id))
            if stock_id in ('portra400','hp5plus'):
                bands[name]['direct81']=direct
    assert records.keys()==ids.keys()
    from dataclasses import replace
    masked=STOCKS['finegrain100']
    main=scanner(masked)
    main['bands']=bands
    main['records']=records
    main['clear']=scanner(replace(masked,mask_peak_density=0.))
    return main

def scanner(stock):
    m=build_spectral_model(stock,SpectralConfig())
    n=33
    # x = cyan, y = magenta, z = yellow. Each stock shares dye and support spectra.
    coeff=m.scanner_response*m.weights_nm
    def read(dyes):
        return -np.log10(np.power(10.,-m.mask_density-dyes@m.dye_spectra)@coeff.T)
    pts=np.indices((n,n,n)).reshape(3,-1).T*4/(n-1)
    table=read(pts)
    base=table[0]; mid=np.ones(3)
    jac=(read(mid+np.eye(3)[::-1]*.01)-read(mid))/.01
    neutral=read(np.ones((256,3))*np.linspace(0,4,256)[:,None])
    inv=np.linalg.inv(jac/jac.sum(axis=0))
    return {'samples':dict(wavelength=m.lam_nm.tolist(),dyes=m.dye_spectra.tolist(),
                           support=m.mask_density.tolist(),response=coeff.tolist()),
        'base':base.tolist(),'inverse':inv.ravel().tolist(),'neutral':neutral.tolist(),
        'size':n,'volume':enc(table.astype('<f2').tobytes())}
def bake_responses(rows, wasm):
    # Only the stock geometry, trace code and WASM enter the table, never a user's image.
    params=jsval([{k:r[k] for k in ('id','habit','model')} for r in rows]).encode()
    digest=hashlib.sha256(params+wasm.read_bytes()+jsfile('bake_response.cjs').encode()
                          +jsfile('web/traceWorker.js').encode()).hexdigest()
    path=Path('target',f'response-{digest}.json')
    if not path.exists():
        data=subprocess.check_output(['node','bake_response.cjs'],input=params)
        path.parent.mkdir(exist_ok=True)
        path.write_bytes(data)
    return json.loads(path.read_bytes())

def build():
    wasm=Path('trace/target/wasm32-unknown-unknown/release/silver_trace.wasm')
    if not wasm.exists() or '--rust' in sys.argv:
        env=os.environ.copy()
        flags=env.get('CARGO_ENCODED_RUSTFLAGS','')
        mapped=[f'--remap-path-prefix={ROOT}=.',f'--remap-path-prefix={Path.home()}=/home/builder']
        env['CARGO_ENCODED_RUSTFLAGS']='\x1f'.join(([flags] if flags else [])+mapped)
        subprocess.run(['cargo','build','--locked','--target','wasm32-unknown-unknown','--release'],cwd='trace',check=True,env=env)
    html=jsfile('web/index.html')
    halide=jsfile('web/halide.js')
    # Original Halide RNG, sampling helpers, light metering, TIFF exporter.
    rng=halide[halide.index('uint h('):halide.index('float dev(')]
    helpers=halide[halide.index('export const toLin'):halide.index('export function meanD')]+halide[halide.index('// ---------- CPU helpers'):]
    from raw_bindings import adapt_raw_module
    raw=adapt_raw_module(jsfile('raw/libraw.js')).replace('import.meta.url','self.location.href')
    raw=re.sub(r'export\{(\w+) as default\};',r'const Module=\1;',raw)
    worker=raw+'\n'+jsfile('web/decode.js')
    credits='\n\n'.join(p.name+'\n'+jsfile(p) for p in sorted(Path('licenses').glob('*.txt')))
    rows=catalog()
    assets={'papers':print_tables(),'responses':bake_responses(rows,wasm),'spectral':profiles(),'catalog':rows,'raw':enc(Path('raw/libraw.wasm').read_bytes()),
        'worker':worker,'rng':rng,'credits':credits,
        'tourPatch':json.loads(jsfile('web/loupe.json'))}
    for key,file in [('rocket','Falcon 9 v1.1 - DSCOVR.jpg'),('astronaut','astronaut.png')]:
        assets[key]=enc(Path('web',file).read_bytes())
    # Laboratory solvers and dialogs stay in an explicit, local research build.
    labs='--labs' in sys.argv
    modules=('lens','enlarger','dye-cloud','pipeline','physical-scanner','optical-compute','progress','film-model','films','results','mobile','clip','tour-art','how')
    if labs:modules+=('reference-gpu','hp5','portra','frame','bench')
    modules+=('app',)
    # Send the working film picker before RAW and secondary sample data.
    rocket=assets.pop('rocket')
    extras={'raw':assets.pop('raw'),'astronaut':assets.pop('astronaut')}
    code='const ASSETS='+jsval(assets)+';\n'+helpers.replace('export ','')+'\n'
    code+='\n'.join(jsfile('web/'+m+'.js') for m in modules)
    html=html.replace('<!--TOUR-->',jsfile('web/how.html')).replace('<!--BENCH-->',jsfile('web/bench.html') if labs else '')
    html=html.replace('<!--BENCHBUTTON-->',jsfile('web/bench-button.html').strip() if labs else '')
    hero=assets['tourPatch']['hero']
    html=html.replace('__diameter__',f'{hero[3]:.2f}').replace('__hits__',str(hero[4]))
    html=html.replace('<!--FILMS-->',jsfile('web/films.html')+jsfile('web/results.html'))
    html=html.replace('<!--SPLASH-->',jsfile('web/splash.html')+'<script>'+jsfile('web/splash.js')+'</script>').replace('__digital__','data:image/jpeg;base64,'+rocket)
    html=html.replace('<!--CLIPDIALOG-->',jsfile('web/clip.html'))
    # Bundle only file-based media I/O. Run it after the editor and before the optional assets.
    media=jsfile('web/media.min.js')
    assert '</script' not in media.lower()
    late=[media]
    for key,file in [('tourNeg','tourNegative'),('tourPositive','tourPrint')]:
        url='data:image/webp;base64,'+enc(Path('web',file+'.webp').read_bytes())
        late.append(f"document.getElementById('{key}').src={jsval(url)};")
    late.append("document.querySelector('#astronaut img').src='data:image/png;base64,"+extras['astronaut']+"';")
    late.append("ASSETS.raw="+jsval(extras['raw'])+";")
    html=html.replace('</body>', ''.join('<script>'+item+'</script>' for item in late)+'</body>')
    html=html.replace('<!--FIELDGUIDE-->',jsfile('web/guide.html'))
    for name in ('portra400','cinestill800t','hp5plus','launch','grainDetail'):
        html=html.replace('__'+name+'__','data:image/webp;base64,'+enc(Path('web',name+'.webp').read_bytes()))
    html=html.replace('/*STYLE*/',jsfile('web/style.css')+'\n'+jsfile('web/films.css')+'\n'+jsfile('web/splash.css')+'\n'+jsfile('web/how.css')+'\n'+jsfile('web/results.css')+'\n'+jsfile('web/mobile.css')+'\n'+jsfile('web/clip.css')+'\n'+(jsfile('web/bench.css') if labs else '')).replace('/*SCRIPT*/',code)
    for font in ('BarlowCondensed-SemiBold','DMSans-Regular'):
        data = enc(Path('web',font+'.ttf').read_bytes())
        html = html.replace(f'url("{font}.ttf")',f'url("data:font/ttf;base64,{data}")')
    html=html.replace('url("MobiCat-Ink.woff2")','url("data:font/woff2;base64,'+enc(Path('web/MobiCat-Ink.woff2').read_bytes())+'")')
    # A single source for the desktop, mobile, About and offline tab artwork.
    logo='data:image/webp;base64,'+enc(Path('web/mark.webp').read_bytes())
    icon='data:image/webp;base64,'+enc(Path('web/tab.webp').read_bytes())
    tab=jsfile('web/mobicat-tab.svg').replace('href="mobicat.png"',f'href="{icon}"')
    html=html.replace('__CAT_ORIGINAL__',logo)
    html=html.replace('__CAT_TAB__','data:image/svg+xml;base64,'+enc(tab.encode()))
    dest=Path(next((p for p in sys.argv[1:] if p.endswith('.html')),'target/labs.html' if labs else 'docs/index.html'))
    if labs and Path('docs').resolve() in dest.resolve().parents:
        raise ValueError('Build research versions outside the release directory.')
    dest.parent.mkdir(parents=True,exist_ok=True)
    dest.write_text(html,encoding='utf8')
    print(dest,dest.stat().st_size)
if __name__=='__main__':build()
