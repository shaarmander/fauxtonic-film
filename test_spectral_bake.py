"""Offline checks for the 81-band direct exposure bake.

Optionally pass a local copy of the July 2004 Ilford HP5 Plus sheet. The
vector chart check needs PyMuPDF. Use --charts FOLDER to verify all 13
digitized responses instead. See SPECTRAL.md for PDF sources and file names.
"""
from pathlib import Path
import hashlib
import sys

import numpy as np

from film_sim.catalog import CATALOG, CATALOG_STOCKS
from film_sim.stocks import STOCKS
from film_sim.spectral import SpectralConfig, build_spectral_model
from film_sim.spectral_bake import RECORDS, bake_direct, profile_info, sensitivities, spectral_basis


def check_bake():
    from build import profiles
    result = profiles()
    bands = result['bands']
    packed_records = result['records']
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
    stock_bands = {s['id']: s['band'] for s in CATALOG}
    stock_bands.update(daylight400='generic400', fine100='finegrain100',
                       night800t='remjetfree800', silver400='generic400')
    assert set(stock_bands) == set(RECORDS) and len(stock_bands) == 44
    assert set(packed_records) == set(stock_bands)
    assert [sum(r['kind'] == k for r in RECORDS.values())
            for k in ('matched','digitized','proxy')] == [22,13,9]
    mono = {s['id'] for s in CATALOG if s.get('mono')} | {'silver400'}
    weights = {}
    peak = fp32 = 0
    for stock_id, band in stock_bands.items():
        m = build_spectral_model((CATALOG_STOCKS | STOCKS)[band], SpectralConfig())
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
        for row in sensitivities(stock_id):
            y = spd * row
            white = samples[:, 1] * row
            result.append((y[:, 1:]+y[:, :-1]).sum(axis=1) / (white[1:]+white[:-1]).sum())
        direct = np.array(result).T * old.sum(axis=1)
        err = abs(direct - patches @ baked.T).max()
        assert err < 1.e-13
        # GLSL matrix packing is column-major and site irradiance is float32.
        row = packed_records[stock_id]
        assert all(row[k] == v for k, v in profile_info(stock_id).items())
        packed = np.array(row['direct81']).reshape(3, 3, order='F')
        np.testing.assert_array_equal(packed, baked)
        if stock_id in ('portra400', 'hp5plus'):
            legacy = np.array(bands[stock_id]['direct81']).reshape(3, 3, order='F')
            np.testing.assert_array_equal(legacy, baked)
        shader = packed.astype('f4')
        gpu_bound = abs(direct - patches.astype('f4') @ shader.T).max()
        assert gpu_bound < 2.e-6
        relative = baked / old.sum(axis=1, keepdims=True)
        if stock_id not in mono:
            assert np.argmax(relative, axis=1).tolist() == [0, 1, 2]
        else:
            np.testing.assert_allclose(relative, np.repeat(relative[:1], 3, axis=0))
        weights[stock_id] = relative[0]
        peak = max(peak, err)
        fp32 = max(fp32, gpu_bound)
    assert weights['ortho80'][0] < .03 and weights['sfx200'][0] > weights['hp5plus'][0]
    print(f'{len(weights)} films, max |dose error| {peak:.3g}, float32 {fp32:.3g}')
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


# Page, vector drawing indices, positions of the 400 and 650 nm ticks,
# and vertical PDF points per log decade. For records with missing tick
# labels these are working assumptions documented in SPECTRAL.md.
LOG_CURVES = {
    'portra160': (4, [52, 51, 50], 133.92, 234.16, 37.8975),
    'portra800': (4, [65, 64, 63], 410.39, 510.8, 37.925),
    'velvia100': (8, [292], 347.05, 492.7, 57.634),
    'tmax400': (7, [106], 421.74, 522.01, 37.95),
}
WEDGES = {
    'panf50': (1, [6], 353.7, 485.4, 50.8),
    'delta100': (1, [30], 348.5, 480.1, 56.8),
    'delta400': (1, [46], 339.9, 469.8, 52.6),
    'sfx200': (1, [15], 349.8, 448.05, 46.4),
    'ortho80': (1, list(range(76, 81)), 338.1, 463.3, 54.0),
    'xp2super': (2, [5], 113.8, 244.2, 53.0),
    'fomapan100': (1, list(range(131, 141)), 332.8, 457.3, 46.),
    'fomapan200': (1, [130], 324.7, 466.2, 46.),
    'fomapan400': (1, [119], 331.1, 450.8, 39.),
}


def vector_paths(pdf, page, indices):
    import pymupdf
    with pymupdf.open(pdf) as doc:
        drawings = doc[page-1].get_drawings()
    curves = []
    t = np.linspace(0., 1., 81)
    cubic = np.stack(((1-t)**3, 3*t*(1-t)**2, 3*t*t*(1-t), t**3), axis=1)
    for j in indices:
        prev = None
        for part in drawings[j]['items']:
            if prev is None or part[1] != prev:
                curves.append([])
            xy = np.array([list(p) for p in part[1:]])
            if part[0] == 'c':
                xy = cubic @ xy
            else:
                assert part[0] == 'l'
            curves[-1].extend(xy)
            prev = part[-1]
    return [np.array(xy) for xy in curves]


def check_charts(folder):
    wave = np.arange(380., 781., 5)
    curves = LOG_CURVES | WEDGES
    assert set(curves) == {k for k, r in RECORDS.items() if r['kind'] == 'digitized'}
    for stock, (page, indices, x400, x650, h) in curves.items():
        pdf = folder / f'cover-{stock}.pdf'
        assert hashlib.sha256(pdf.read_bytes()).hexdigest() == RECORDS[stock]['sha256'], stock
        paths = vector_paths(pdf, page, indices)
        if stock == 'velvia100':
            paths.reverse()
        if stock in WEDGES:
            paths = [np.concatenate(paths)]
        measured = []
        for path in paths:
            x, y = path.T
            nm = 400 + (x-x400)*250/(x650-x400)
            if stock == 'ortho80' or stock.startswith('fomapan'):
                bins = np.unique(nm.round())
                y = np.array([np.median(y[nm.round() == b]) for b in bins])
                nm = bins
            i = np.argsort(nm)
            z = np.interp(wave, nm[i], y[i], left=np.nan, right=np.nan)
            linear = 10**((np.nanmin(z)-z)/h)
            if stock in WEDGES:
                linear *= wave**5*np.expm1(1.438776877e7/(2850*wave))
            measured.append(np.nan_to_num(linear/np.nanmax(linear)))
        np.testing.assert_allclose(measured, RECORDS[stock]['values'], atol=5.1e-10, rtol=0)
    print(f'{len(curves)} manufacturer charts re-extracted from pinned PDFs')


if __name__ == '__main__':
    check_bake()
    if sys.argv[1:2] == ['--charts']:
        check_charts(Path(sys.argv[2]))
    elif len(sys.argv) > 1:
        check_wedge(Path(sys.argv[1]))
