"""Package-time spectral enlarger and reflection paper model.

The shader receives equivalent negative densities from the existing reader.
All image content, development, print time and filters remain user dependent.
See PRINT-MEDIA.md for evidence, transfer coordinates and limits.
"""
import base64
import json
from pathlib import Path

import numpy as np

from .spectral import _planck_relative, dye_spectra, mask_optical_density
from .stocks import STOCKS

HERE = Path(__file__).resolve().parent
MEDIA = json.loads((HERE / 'print_media.json').read_text(encoding='utf8'))
ENDURA = MEDIA['endura']
MGIV = MEDIA['ilford']
SIZE = 25
COLOR_REF = .96
MONO_REF = 1.
GRAY = .47
GRAY_D = -np.log10(((GRAY+.055)/1.055)**2.4)


def _srgb(linear):
    a = np.clip(linear, 0., 1.)
    return np.where(a <= .0031308, a * 12.92, 1.055 * a**(1/2.4) - .055)


def _bands():
    # CIE columns only. The negative here is already exposed and developed.
    table = json.loads((HERE / 'exposure81.json').read_text(encoding='utf8'))
    return np.asarray(table['samples'], dtype=float)[:, :5].T


class EnduraPrint:
    """RGB-sensitive RA-4 receiver exposed through a masked color negative."""
    def __init__(self):
        nm, day, x, y, z = _bands()
        assert np.array_equal(nm, np.arange(380., 781., 5))
        widths = np.full_like(nm, 5.)
        widths[[0, -1]] *= .5
        self.negative = dye_spectra(nm)[::-1]  # YMC -> CMY
        mask = mask_optical_density(nm, STOCKS['finegrain100'])
        lamp = _planck_relative(nm, 3200.)
        layers = np.asarray(ENDURA['sens'])
        # Precombine lamp, stock-independent support and receiver sensitivity.
        self.records = (layers * lamp * 10**(-mask) * widths).T
        self.reference = 10**(-COLOR_REF*self.negative.sum(axis=0)) @ self.records
        self.paper = np.asarray(ENDURA['dyes']) * np.asarray(ENDURA['neutral'])[:, None]
        xyz = np.array([x,y,z]) * day * widths
        xyz /= xyz[1].sum()
        xyz_to_rgb = np.array([[3.2404542,-1.5371385,-.4985314],
                               [-.9692660,1.8760108,.0415560],
                               [.0556434,-.2040259,1.0572252]])
        self.viewer = (xyz_to_rgb @ xyz).T
        self.viewer /= self.viewer.sum(axis=0)
        # Printer balance is fixed across images. Solve the diffuse density
        # of a neutral grey under D65, then invert the three H&D curves.
        d = np.full(3, GRAY_D)
        for _ in range(5):
            T = 10**(-d @ self.paper)
            jac = -np.log(10.) * (self.paper * T) @ self.viewer
            d -= np.linalg.solve(jac.T, T @ self.viewer - 10**(-GRAY_D))
        lo, hi = np.full(3, -4.), np.ones(3)
        for _ in range(50):
            mid = (lo+hi)*.5
            less = self.density(mid) < d
            lo, hi = np.where(less,mid,lo), np.where(less,hi,mid)
        self.trim = (lo+hi)*.5

    @staticmethod
    def density(log_h):
        # Smooth H&D toe and shoulder with E-4070 parameters from Fotufilm.
        d0, gamma, toe, wt, shoulder, ws = np.asarray(ENDURA['curves']).T
        a = wt * np.logaddexp(0., (log_h-toe)/wt)
        b = ws * np.logaddexp(0., (log_h-shoulder)/ws)
        return d0 + gamma*np.clip(a-b, 0., shoulder-toe)

    def exposure(self, cmy):
        """Relative log10 energy in each paper layer, before additional filters."""
        transmittance = 10**(-np.asarray(cmy) @ self.negative)
        return np.log10((transmittance @ self.records)/self.reference)

    def reflection(self, h):
        """RA-4 paper response and 81-band reflection to display sRGB."""
        d = self.density(np.asarray(h) + self.trim)
        rgb = 10**(-d @ self.paper) @ self.viewer
        # Out-of-gamut reflections can give negative sRGB components.
        # Smoothly approach zero over 8% of the patch luminance to avoid
        # interpolating across a hard clipping boundary. Conserve luminance.
        weights = np.array([.2126, .7152, .0722])
        light = (rgb @ weights)[..., None]
        width = .08 * light
        mapped = width * np.logaddexp(0., rgb/width)
        return _srgb(mapped * light / (mapped @ weights)[..., None])


def mono_print(d):
    # For a neutral silver absorber 10^-d factors out of the lamp integral.
    # The reference time absorbs lamp intensity and the grade-2 filter.
    x,y = np.asarray(MGIV['pixels']).T
    log_h = (x-12)/109.
    rho = (286-y)/109.
    reference_h = np.interp(GRAY_D, rho, log_h)
    density = np.interp(reference_h+MONO_REF-np.asarray(d), log_h, rho)
    return np.repeat(_srgb(10**(-density))[..., None], 3, axis=-1)


def _cube(low, high):
    # The red/cyan (x) axis advances fastest in the GL upload buffer.
    points = np.linspace(low, high, SIZE)
    return np.stack(np.meshgrid(points,points,points,indexing='ij')[::-1], axis=-1).reshape(-1,3)


def _encode(values):
    if not np.isfinite(values).all():
        raise ValueError('Nonfinite paper response')
    return base64.b64encode(values.astype('<f2').tobytes()).decode('ascii')


def print_tables():
    paper = EnduraPrint()
    return dict(size=SIZE, exposure=_encode(paper.exposure(_cube(0.,4.))),
                reflection=_encode(paper.reflection(_cube(-1.,1.))),
                mono=_encode(mono_print(np.linspace(-1.,4.,1024))),
                colorName=ENDURA['name'], monoName=MGIV['name'])
