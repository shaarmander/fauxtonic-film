# Spectral exposure for Portra 400 and HP5 Plus

The browser uses one precomputed three-by-three matrix for direct exposure at each sampled location. Its nine coefficients come from integrating 81 wavelengths from 380 to 780 nm, every 5 nm. The same calculation applies to stills and individual video frames. It feeds the existing exposure decision at each crystal. No image, grain map, development, or print is baked into the coefficients.

## Inputs

[exposure81.json](film_sim/exposure81.json) holds spectral samples adapted from [Fotufilm](https://fotufilm.com), Copyright 2026 MUAStudio Inc. We retained all values from the `spectral.layerSensitivity` arrays of [Portra 400](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/portra400.json) and [HP5 Plus](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/hp5plus400.json). The three identical monochrome records share one column.

We sampled the following CIE 2019 data tables at those same wavelengths.

* [CIE standard illuminant D65](https://doi.org/10.25039/CIE.DS.hjfjmt59), International Commission on Illumination, Vienna, AT.
* [Colour-matching functions of CIE 1931 standard colorimetric observer](https://doi.org/10.25039/CIE.DS.xvudnb9b), International Commission on Illumination, Vienna, AT.

The adapted data and the derived `direct81` coefficients are [CC BY-SA 4.0](licenses/Fotufilm-CC-BY-SA-4.0.txt). The browser's credits contain the source links, changes and license. The fit and integration code in [spectral_bake.py](film_sim/spectral_bake.py) was written for Fauxtonic Film.

## Model

1. The source is treated as linear sRGB under D65. Fit a smooth, nonnegative reflectance function per RGB primary using the CIE 1931 two-degree observer. The three functions sum to one at every wavelength. Equal RGB thus yields a flat reflector. Values above 1 are linear radiance extensions beyond a diffuse white reference. The fit minimizes squared XYZ error plus a neighboring-sample smoothness penalty of 0.0001 in this grid. That regularizer is a modeling choice.
2. Multiply each basis spectrum by D65, apply trapezoidal integration weights, then integrate against each stock's linear relative sensitivity. In matrix terms, for a three-component pixel `c`, sensitivity array `S` and weighted incident basis `B`, the direct dose is `S @ (B @ c)`. The build stores `S @ B` with a row scale that retains the share of neutral exposure assigned to direct light in the existing model.
3. The original Film-Sim base return stays separate so that halo controls still change the returned light. We preserve its spectral approximation, the stock balance, speed, warmth and sensitometry stages. The direct term replaces the previous direct response, avoiding a second application of layer sensitivity. For HP5 all three normalized rows coincide. Existing monochrome weights combine those rows and the distinct base-return components.

The build emits coefficients in the column-major order read by WebGL. The browser keeps the same matrix-vector operation as the original fast direct-light model. This avoids 81-band integration in the inner loop. It makes no prediction of total rendering speed, which also depends on crystal count, development, scanning and the device.

## Checks

Run `python -B test_spectral_bake.py` offline. This checks the actual packed coefficients, row sums, primary orientation, nonnegative response, and direct integration on 2,054 linear RGB patches per film, with values up to eight times reference white. In the initial run, maximum absolute dose error was 2.67 × 10⁻¹⁵ or less using float64 and 1.00 × 10⁻⁶ or less using float32 matrix arithmetic on the CPU. Maximum deviation of fitted primary xy chromaticities was 0.000332. These are numerical checks of this model.

The normalized direct exposure fractions before the row scale and base return are

| Record | Linear red | Linear green | Linear blue |
|---|---:|---:|---:|
| Portra red | .88362 | .10934 | .00704 |
| Portra green | .02861 | .81813 | .15326 |
| Portra blue | .01925 | .05218 | .92857 |
| HP5 monochrome | .08651 | .27363 | .63986 |

HP5's strong blue response deserves scrutiny. The [November 2018 ILFORD sheet, page 1](https://www.ilfordphoto.com/amfile/file/download/file/1903/product/691/#page=1) specifies a wedge measured with 2850 K tungsten light. That lamp supplies less short-wavelength light than daylight. We checked the shape by multiplying Fotufilm's sensitivity by 2850 K Planck radiance and comparing it with the [July 2004 ILFORD sheet, page 1](https://125px.com/docs/film/ilford/HP5%2B-200407.pdf#page=1). Run `python -B test_spectral_bake.py path/to/2004-sheet.pdf` with PyMuPDF to sample that vector chart.

We interpreted the vertical axis as relative logarithmic sensitivity, using `1 + log10(signal / peak)`. The sheet does not specify that normalization. Across 51 points from 400 to 650 nm, the residual was 0.01996 RMS and 0.03129 maximum in graph units. This checks spectral orientation and rough shape under tungsten. It does not validate an assumed scene spectrum under D65 or measure how a camera and real film would reproduce arbitrary RGB patches.

## Limits

Many spectra produce the same three RGB numbers. These reflectance functions specify one reconstruction. The scene illuminant, near-UV content and actual capture lens transmission cannot be recovered uniquely. The very blue HP5 response depends on these assumptions, especially where human vision has little sensitivity. A real lens or filter may attenuate short wavelengths considerably. The profile values are upstream estimates or digitizations. Neither film maker certified this conversion. Our neutral-density calibration remains separate from color and grain validation.

Other profiles retain their existing exposure model. This work covers direct exposure. It does not import Fotufilm's color management, filtering system, dye spectra, print receivers or scanner.
