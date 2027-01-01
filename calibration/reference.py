"""Reference observations and acceptance tests for relative neutral response."""
from pathlib import Path
import hashlib
import json
import numpy as np

HERE = Path(__file__).resolve().parent
STOCKS = ('portra400', 'hp5plus')
CHECK_SEEDS = (73013, 125791, 70421)
SOURCES = {
    'portra400': ('portra400-tone.csv','https://kodakprofessional.com/sites/default/files/2025-07/e4050.pdf#page=4'),
    'hp5plus': ('hp5plus.json','https://www.ilfordphoto.com/amfile/file/download/file/1903/product/691/#page=5')
}


def targets(key):
    path = HERE / SOURCES[key][0]
    if key == 'hp5plus':
        data = np.array(json.loads(path.read_text())['points'])
        # ILFORD plots relative exposure. Register the midtone at log H=2.5.
        ev = (data[:,0] - 2.5) / np.log10(2)
        density = data[:,1]
        span = slice(4, 15)
    else:
        data = np.loadtxt(path, delimiter=',', skiprows=1)
        # 0.5 stop below Kodak's plotted reference is about 0.0257 lx s.
        ev = data[:,0] + 0.5
        density = data[:,2:5].mean(axis=1)
        span = slice(2, 19)
    y = (density-density[0]) / (density[ev==0][0]-density[0])
    return ev[span], y[span]


def fingerprint(key, record):
    payload={k:record[k] for k in ('stops','offsets','checks')}
    sig = hashlib.sha256(json.dumps(payload,sort_keys=True).encode())
    for f in (HERE / SOURCES[key][0], HERE/'reference.py', HERE/'measure.py',
              *[HERE.parent / q for q in ['film_sim/catalog.py','film_sim/spectral.py',
              'web/pipeline.js','web/traceWorker.js','web/physical-scanner.js','web/optical-compute.js',
              'web/halide.js','build.py','web/dye-cloud.js','bake_response.cjs',
              'film_sim/spectral_bake.py','film_sim/exposure81.json','film_sim/print_bake.py',
              'film_sim/print_media.json','film_sim/stocks.py','web/enlarger.js']], *sorted((HERE.parent/'trace/src').glob('*.rs'))):
        sig.update(f.read_bytes().replace(b'\r\n', b'\n'))
    return sig.hexdigest()


def passes(key, record):
    # Each run must improve on the unfitted response, including new seeds.
    x,y=targets(key)
    stops, offsets = np.asarray(record['stops']), np.asarray(record['offsets'])
    if not (np.allclose(stops,x[::2],atol=1e-6) and offsets.shape==stops.shape
            and np.max(abs(offsets))<3 and np.all(np.diff(stops+offsets)>0)
            and abs(offsets[stops==0][0])<1e-4):
        return False
    if len(record['checks'])!=len(CHECK_SEEDS):
        return False
    for seed, run in zip(CHECK_SEEDS, record['checks']):
        if run['seed']!=seed:
            return False
        before,after=np.array(run['before']),np.array(run['after'])
        if not (before.shape==after.shape==y[1::2].shape and np.all(np.diff(after)>0)):
            return False
        rms=lambda v: np.mean((v-y[1::2])**2)**.5
        if not (rms(after)<=.04 and np.max(abs(after-y[1::2]))<=.08
                and rms(after)<=.65*rms(before)):
            return False
    return True


def approved_profiles():
    records=json.loads((HERE/'tone.json').read_text())
    out={}
    for key, r in records.items():
        if key not in STOCKS or r.get('approval')!='relative-neutral-v1':
            continue
        if r.get('inputs')!=fingerprint(key,r) or not passes(key,r):
            raise ValueError(f'{key} needs a fresh reference run or withdrawal of approval')
        points=targets(key)[1][1::2]
        residuals=np.array([t['after'] for t in r['checks']])-points
        reference=targets(key)[1]
        actual=np.mean([t['after'] for t in r['checks']],axis=0)
        out[key]=dict(reference=reference.tolist(),levels=targets(key)[0].tolist(),checks=r['checks'],observed=actual.round(4).tolist(),stops=r['stops'],offsets=r['offsets'],source=SOURCES[key][1],
                      count=len(points),runs=len(CHECK_SEEDS),rms=round(float(np.mean(residuals**2)**.5),4))
    return out
