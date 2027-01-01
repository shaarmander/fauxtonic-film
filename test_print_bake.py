"""Offline measurement and LUT checks. Run python -B test_print_bake.py."""
import base64
import itertools
import numpy as np

from film_sim.print_bake import (
    EnduraPrint, COLOR_REF, MONO_REF, GRAY, SIZE, MGIV, print_tables, mono_print,
)


def unpack(payload):
    return np.frombuffer(base64.b64decode(payload),dtype='<f2').astype(float)


def sample(lut, xyz, low, high):
    """Trilinear reconstruction matching GL xyz texture coordinates."""
    volume = lut.reshape(SIZE, SIZE, SIZE, 3)
    p = (np.clip(xyz, low, high)-low)*(SIZE-1)/(high-low)
    index = np.minimum(SIZE-2, p.astype(int))
    frac = p-index
    out = np.zeros_like(p)
    for delta in itertools.product((0,1), repeat=3):
        weight = np.prod(np.where(delta,frac,1-frac), axis=-1)
        x,y,z = (index+delta).T
        out += volume[z,y,x]*weight[:, None]
    return out


def check():
    lut = print_tables()
    assert lut['size']==25
    exp, ref, mono = [unpack(lut[key]) for key in ('exposure','reflection','mono')]
    assert mono.size==1024*3 and exp.size==ref.size==25**3*3
    assert np.isfinite(exp).all() and 0 <= ref.min() <= ref.max() <= 1
    assert np.all(np.diff(mono.reshape(-1,3),axis=0)>=0)
    np.testing.assert_allclose(mono_print(MONO_REF), GRAY, atol=1e-10)
    x,y = np.asarray(MGIV['pixels']).T
    d = (286-y)/109.
    low,high = np.interp([d.min()+.04,d.min()+.9*np.ptp(d)],d,x)
    guide = (high-low)*100/109
    print('MG IV grade 2 exposure span ×100',round(guide,2),'sheet R110')
    assert abs(guide-110)<5
    model=EnduraPrint()
    np.testing.assert_allclose(model.exposure(np.full(3,COLOR_REF)), 0., atol=1e-12)
    np.testing.assert_allclose(model.reflection(np.zeros(3)), GRAY, atol=1e-10)
    wedge = np.linspace(.02,2.,101)[:,None]*np.ones(3)
    reads=sample(ref,sample(exp,wedge,0,4),-1,1)
    assert np.min(np.diff(reads,axis=0))>-0.0001
    assert reads[-1].mean()>.85 and reads[0].mean()<.07
    two = sample(ref,np.array([[-1,-1,-1],[1,1,1]])*np.log10(2.),-1,1)
    assert (two[0]>GRAY).all() and (two[1]<GRAY).all()
    rng=np.random.default_rng(1343)
    points=np.vstack([wedge,rng.uniform(0,2,(4096,3)),rng.uniform(0,4,(2048,3))])
    # Compare the packed approximation with direct evaluation at novel
    # densities, exposure times and filter packs, including the clamped ends.
    offsets=rng.uniform(-1,1,(len(points),1))*np.log10(2.)-rng.uniform(0,.1,points.shape)
    h=sample(exp,points,0,4)
    readings=sample(ref,h+offsets,-1,1)
    h_exact=model.exposure(points)
    exact=model.reflection(h_exact+offsets)
    diff=np.abs(readings-exact)
    print('Exposure max error',abs(h-h_exact).max())
    print('sRGB RMS, 99th percentile, peak',np.mean(diff**2)**.5,np.quantile(diff,.99),diff.max())
    assert abs(h-h_exact).max()<.01
    assert np.mean(diff**2)**.5<.004 and np.quantile(diff,.99)<.012 and diff.max()<.04


if __name__=='__main__':
    check()
