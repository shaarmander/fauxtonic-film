"""Offline checks for the 81-band direct exposure bake.

Optionally pass a local copy of the July 2004 Ilford HP5 Plus sheet. The
vector chart check needs PyMuPDF. See SPECTRAL.md for the document link.
"""
from pathlib import Path
import sys

import numpy as np

from film_sim.catalog import CATALOG_STOCKS
from film_sim.spectral import SpectralConfig, build_spectral_model
from film_sim.spectral_bake import bake_direct, spectral_basis


def check_bake():
    from build import profiles
    bands = profiles()['bands']
    samples, incident = spectral_basis()
    daylight = samples[:, 1].copy()
    daylight[[0, -1]] *= .5
    np.testing.assert_allclose(incident.sum(axis=1), daylight, atol=1.e-12, rtol=0)
    assert incident.min() >= 0.
    # Chromaticity error of the smooth spectral lift, before any film response.
    xyz = samples[:, 2:5].T @ incident
    xy = (xyz / xyz.sum(axis=0))[:2, :]
    chromaticity_error = abs(xy - [[.64, .30, .15], [.33, .60, .06]]).max()
    assert chromaticity_error < .001
    patches = np.vstack((np.eye(3), np.zeros(3), [.18]*3, [1.]*3,
                         np.random.default_rng(122).random((2048, 3))*8))
    print(f'Primary xy error {chromaticity_error:.6g}')
    for stock_id, columns in [('portra400', (5, 6, 7)), ('hp5plus', (8, 8, 8))]:
        m = build_spectral_model(CATALOG_STOCKS[stock_id], SpectralConfig())
        d, b = m.direct_absorption[::-1], m.halation_absorption[::-1]
        norm = (d + b).sum(axis=1, keepdims=True)
        old, bounce = d/norm, b/norm
        baked = bake_direct(stock_id, old)
        assert baked.min() >= 0
        np.testing.assert_allclose((baked+bounce).sum(axis=1), 1., atol=2.e-15, rtol=0)
        # Slow reference: reconstruct a spectrum per patch and integrate the
        # trapezoids explicitly, instead of pre-integrating three RGB columns.
        spd = (patches @ (incident/daylight[:, None]).T) * samples[:, 1]
        result = []
        for col in columns:
            y = spd * samples[:, col]
            white = samples[:, 1] * samples[:, col]
            result.append((y[:, 1:]+y[:, :-1]).sum(axis=1) / (white[1:]+white[:-1]).sum())
        direct = np.array(result).T * old.sum(axis=1)
        err = abs(direct - patches @ baked.T).max()
        assert err < 1.e-13
        # GLSL matrix packing is column-major and site irradiance is float32.
        packed = np.array(bands[stock_id]['direct81']).reshape(3, 3, order='F')
        np.testing.assert_array_equal(packed, baked)
        shader = packed.astype('f4')
        gpu_bound = abs(direct - patches.astype('f4') @ shader.T).max()
        assert gpu_bound < 2.e-6
        relative = baked / old.sum(axis=1, keepdims=True)
        if stock_id == 'portra400':
            assert np.argmax(relative, axis=1).tolist() == [0, 1, 2]
        else:
            np.testing.assert_allclose(relative, np.repeat(relative[:1], 3, axis=0))
        print(f'{stock_id} max |dose error| {err:.3g}, float32 {gpu_bound:.3g}')
        print(relative.round(5))
    eye = np.eye(3)
    assert bake_direct('unprofiled', eye) is eye


def check_wedge(pdf_path):
    import pymupdf
    with pymupdf.open(pdf_path) as pdf:
        paths = pdf[0].get_drawings()
    # July 2004, page 1, right column. Locate the chart and calibrate
    # coordinates using the printed 400-650 nm and .5/1.0 tick marks.
    curve = paths[11]['items']
    ticks = paths[13]['items']
    assert len(curve) == 9 and all(c[0] == 'c' for c in curve)
    assert len(ticks) == 8 and all(c[0] == 'l' for c in ticks)
    marks = [c[1].x for c in ticks[:6]][::-1]
    y1, y05 = (c[1].y for c in ticks[-2:])
    t = np.linspace(0, 1, 513)
    basis = np.array([(1-t)**3, 3*t*(1-t)**2, 3*t*t*(1-t), t**3]).T
    xy = np.concatenate([basis @ np.array([tuple(p) for p in c[1:]]) for c in curve])
    assert np.all(np.diff(xy[:, 0]) >= -1.e-6)
    samples, _ = spectral_basis()
    wavelength, hp5 = samples[:, 0], samples[:, 8]
    tungsten = wavelength**-5 / np.expm1(1.438776877e7/(2850*wavelength))
    signal = hp5 * tungsten
    region = (wavelength >= 400) & (wavelength <= 650)
    at = np.interp(wavelength[region], np.arange(400, 651, 50), marks)
    observed = 1 - .5 * (np.interp(at, xy[:, 0], xy[:, 1])-y1)/(y05-y1)
    estimate = 1 + np.log10(signal[region]/signal.max())
    residual = estimate - observed
    rms = np.sqrt((residual**2).mean())
    print(f'HP5 tungsten wedge {residual.size} points, RMS {rms:.5f}, peak {abs(residual).max():.5f}')
    assert rms < .05


if __name__ == '__main__':
    check_bake()
    if len(sys.argv) > 1:
        check_wedge(Path(sys.argv[1]))
