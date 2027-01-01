"""Build-time direct film exposure. Data and fitted coefficients are CC BY-SA 4.0.

Only the nine output numbers are needed in the single-file editor.
See SPECTRAL.md for derivation, sources and spectral reconstruction limits.
"""
from functools import lru_cache
import json
from pathlib import Path

import numpy as np

DATA = Path(__file__).with_name('exposure81.json')
RECORDS = json.loads(DATA.read_text(encoding="utf-8"))['profiles']


def profile_info(stock_id):
    """Identify the source of a curve separately from stock tone calibration."""
    profile = RECORDS[stock_id]
    return {k: profile[k] for k in ('kind', 'source')}


def sensitivities(stock_id):
    """Return a non-negative (3, 81) matrix. Silver records are repeated."""
    profile = RECORDS[stock_id]
    if 'borrowed' in profile:
        profile = RECORDS[profile['borrowed']]
    if 'columns' in profile:
        return spectral_basis()[0][:, tuple(profile['columns'])].T
    record = np.asarray(profile['values'], dtype=float)
    if record.shape == (1, 81):
        record = record.repeat(3, axis=0)
    if (record.shape != (3, 81) or not np.isfinite(record).all()
            or record.min() < 0 or np.min(record.max(axis=1)) <= 0):
        raise ValueError('Bad sensitivity data for ' + stock_id)
    return record


def _reflectances(observer):
    """Fit broad linear RGB reflectances with a unit sum at every wavelength."""
    # CIE xy primaries with z=1-x-y. Scale their XYZ columns to the actual
    # white on this truncated 5 nm grid rather than a separately rounded value.
    xyz = np.array([[.64, .30, .15], [.33, .60, .06], [.03, .10, .79]])
    target = xyz * np.linalg.solve(xyz, observer.sum(axis=1))
    # Penalize adjacent spectral differences in addition to squared XYZ error.
    slope = np.diff(np.eye(observer.shape[1]), axis=0)
    hessian = observer.T @ observer + 1.e-4 * (slope.T @ slope)
    rhs = observer.T @ target
    step = 1. / np.linalg.eigvalsh(hessian)[-1]
    x = y = np.full(rhs.shape, 1/3)
    for i in range(6000):
        v = y - step * (hessian @ y - rhs)
        # Euclidean projection of each wavelength onto the probability simplex.
        ordered = np.sort(v, axis=1)[:, ::-1]
        threshold = ((ordered.cumsum(axis=1)-1) / [1., 2., 3.]).max(axis=1)
        fitted = np.maximum(v - threshold[:, None], 0.)
        y = fitted + i/(i+3.) * (fitted - x)
        x = fitted
    return x


@lru_cache(maxsize=1)
def spectral_basis():
    """Return the raw source samples and wavelength × RGB incident spectra."""
    samples = np.asarray(json.loads(DATA.read_text(encoding='utf-8'))['samples'], dtype=float)
    if (samples.shape != (81, 9) or not np.array_equal(samples[:, 0], np.arange(380, 781, 5))
            or not np.isfinite(samples).all() or samples.min() < 0):
        raise ValueError('Bad spectral samples or grid')
    # Trapezoidal integration. The 5 nm factor cancels under normalization.
    day = samples[:, 1].copy()
    day[[0, -1]] *= .5
    observer = samples[:, 2:5].T * day
    observer /= observer[1].sum()
    incident = day[:, None] * _reflectances(observer)
    samples.flags.writeable = incident.flags.writeable = False
    return samples, incident


def bake_direct(stock_id, direct):
    """Map linear input RGB to three record exposures, before the base return.

    Rows are R/G/B records. Keep the previous direct share of neutral light
    in each record, leaving the existing bounce weights and gains intact.
    """
    if stock_id not in RECORDS:
        return direct
    _, incident = spectral_basis()
    record = sensitivities(stock_id)
    response = record @ incident
    if (response.sum(axis=1) <= 0).any():
        raise ValueError('Unresponsive film record')
    return (response / response.sum(axis=1, keepdims=True)) * direct.sum(axis=1, keepdims=True)
