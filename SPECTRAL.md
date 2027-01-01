# Spectral exposure for all 44 films

The browser uses one precomputed three-by-three matrix for direct exposure at each sampled location. Its nine coefficients come from integrating 81 wavelengths from 380 to 780 nm, every 5 nm. The same calculation applies to stills and individual video frames. It feeds the existing exposure decision at each crystal. No image, grain map, development, or print is baked into the coefficients.

## Inputs

[exposure81.json](film_sim/exposure81.json) holds spectral samples adapted from [Fotufilm](https://fotufilm.com), Copyright 2026 MUAStudio Inc. We retained all values from the `spectral.layerSensitivity` arrays of [Portra 400](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/portra400.json) and [HP5 Plus](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/hp5plus400.json). Identical monochrome records share a column. The same two direct exposure matrices remain available for older recipes.

We sampled the following CIE 2019 data tables at those same wavelengths.

* [CIE standard illuminant D65](https://doi.org/10.25039/CIE.DS.hjfjmt59), International Commission on Illumination, Vienna, AT.
* [Colour-matching functions of CIE 1931 standard colorimetric observer](https://doi.org/10.25039/CIE.DS.xvudnb9b), International Commission on Illumination, Vienna, AT.

The adapted data and the derived `direct81` coefficients are [CC BY-SA 4.0](licenses/Fotufilm-CC-BY-SA-4.0.txt). The browser's credits contain the source links, changes and license. The fit and integration code in [spectral_bake.py](film_sim/spectral_bake.py) was written for Fauxtonic Film.

## Coverage and provenance

The 44 film entries use 35 distinct source profiles. A matching name means Fotufilm publishes sensitivity values for that product. It does not imply independent measurement or approval by a film manufacturer. Direct digitization means a response estimated from published chart coordinates. Nine remaining entries borrow an explicitly named response. They retain their own crystal geometry, exposure balance, backscatter, chemistry and sensitometry settings. In particular, Kentmere speed classes do not gain independent spectral measurements.

| ID | Basis | Source |
| --- | --- | --- |
| acros100ii | Fotufilm match | [acros100.json](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/acros100.json) |
| cinestill400d | Fotufilm match | [cinestill400d.json](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/cinestill400d.json) |
| cinestill800t | Fotufilm match | [cinestill800t.json](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/cinestill800t.json) |
| delta3200 | Fotufilm match | [delta3200.json](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/delta3200.json) |
| doublex | Fotufilm match | [doublex5222.json](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/doublex5222.json) |
| e100 | Fotufilm match | [ektachromee100.json](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/ektachromee100.json) |
| ektar100 | Fotufilm match | [ektar100.json](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/ektar100.json) |
| fp4plus | Fotufilm match | [fp4plus125.json](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/fp4plus125.json) |
| gold200 | Fotufilm match | [gold200.json](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/gold200.json) |
| hp5plus | Fotufilm match | [hp5plus400.json](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/hp5plus400.json) |
| phoenix200 | Fotufilm match | [phoenix200.json](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/phoenix200.json) |
| portra400 | Fotufilm match | [portra400.json](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/portra400.json) |
| pro400h | Fotufilm match | [pro400h.json](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/pro400h.json) |
| provia100f | Fotufilm match | [provia100f.json](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/provia100f.json) |
| tmax100 | Fotufilm match | [tmax100.json](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/tmax100.json) |
| trix400 | Fotufilm match | [trix400.json](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/trix400.json) |
| ultramax400 | Fotufilm match | [ultramax400.json](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/ultramax400.json) |
| velvia50 | Fotufilm match | [velvia50.json](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/velvia50.json) |
| vision3200t | Fotufilm match | [vision200t.json](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/vision200t.json) |
| vision3250d | Fotufilm match | [vision250d.json](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/vision250d.json) |
| vision3500t | Fotufilm match | [vision500t.json](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/vision500t.json) |
| vision350d | Fotufilm match | [vision50d.json](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/vision50d.json) |
| delta100 | Digitized chart | [Technical sheet, page 1](https://125px.com/docs/film/ilford/Delta_100-200209.pdf#page=1) |
| delta400 | Digitized chart | [Technical sheet, page 1](https://125px.com/docs/film/ilford/Delta_400-200209.pdf#page=1) |
| fomapan100 | Digitized chart | [Technical sheet, page 1](https://www.foma.cz/en/fomapan-100#page=1) |
| fomapan200 | Digitized chart | [Technical sheet, page 1](https://www.foma.cz/en/fomapan-200#page=1) |
| fomapan400 | Digitized chart | [Technical sheet, page 1](https://www.foma.cz/en/fomapan-400#page=1) |
| ortho80 | Digitized chart | [Technical sheet, page 1](https://125px.com/docs/film/ilford/Ortho%2B-200408.pdf#page=1) |
| panf50 | Digitized chart | [Technical sheet, page 1](https://125px.com/docs/film/ilford/PanF%2B-200407.pdf#page=1) |
| portra160 | Digitized chart | [Technical sheet, page 4](https://kodakprofessional.com/sites/default/files/wysiwyg/pro/resources/e4051_Portra_160.pdf#page=4) |
| portra800 | Digitized chart | [Technical sheet, page 4](https://kodakprofessional.com/sites/default/files/2025-07/e4040.pdf#page=4) |
| sfx200 | Digitized chart | [Technical sheet, page 1](https://125px.com/docs/film/ilford/SFX200-200404.pdf#page=1) |
| tmax400 | Digitized chart | [Technical sheet, page 7](https://kodakprofessional.com/sites/default/files/wysiwyg/pro/resources/f4043_TMax_400.pdf#page=7) |
| velvia100 | Digitized chart | [Technical sheet, page 8](https://asset.fujifilm.com/master/emea/files/2020-10/2f3c7f90a0b0c6e605e84f98b7d489c2/films_velvia-100_datasheet_01.pdf#page=8) |
| xp2super | Digitized chart | [Technical sheet, page 2](https://125px.com/docs/film/ilford/XP2_Super-200101.pdf#page=2) |
| daylight400 | Proxy | [portra400](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/portra400.json) |
| fine100 | Proxy | [ektar100](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/ektar100.json) |
| night800t | Proxy | [cinestill800t](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/cinestill800t.json) |
| silver400 | Proxy | [trix400](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/trix400.json) |
| cinestill50d | Proxy | [vision350d](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/vision50d.json) |
| phoenixii200 | Proxy | [phoenix200](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/phoenix200.json) |
| kentmere100 | Proxy | [fp4plus](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/fp4plus125.json) |
| kentmere200 | Proxy | [fp4plus](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/fp4plus125.json) |
| kentmere400 | Proxy | [hp5plus](https://github.com/DhaliwalX/fotufilm-engine/blob/39cdc688ab6864daeb7b58e902384a100b2ef9de/Sources/FotufilmCore/Stocks/hp5plus400.json) |

## Reading the published charts

We digitized only numerical data. The PDFs and source artwork stay with their publishers. The data file includes the SHA-256 of each source PDF to identify the exact revision. To audit the extraction, save the corresponding PDFs as `cover-<stock ID>.pdf` in a local folder and run `python -B test_spectral_bake.py --charts path/to/folder` with PyMuPDF installed. This verifies file digests, samples the vector paths again and compares the values against the checked-in records.

* **Kodak Portra 160 and 800, Fujifilm Velvia 100, Kodak T-Max 400.** Read the wavelength ticks and relative log-sensitivity scale from the plot axes. The color records are cyan, magenta and yellow dye formation or their red, green and blue sensitive equivalents. T-Max 400 uses the upper solid 0.3-above-minimum record. At each wavelength, interpolate the curve in the chart's log domain, exponentiate in base 10 and normalize the peak to one. The vertical offsets between records serve no role because the model already allocates stock balance and direct exposure budgets.
* **ILFORD Pan F Plus, Delta 100 and 400, Ortho Plus, SFX 200, XP2 Super.** These are historical wedge spectrograms under 2850 K tungsten. Use the marked 0.5 to 1.0 interval where present. Interpret height as relative log sensitivity, divide the linearized curve by the shape of a 2850 K Planck spectrum, then normalize to the peak. The log interpretation is an estimate. XP2 has no numerical vertical labels, so one decade was assigned 53 PDF points by analogy to neighboring ILFORD charts. For SFX we read the extended-red curve, excluding the conventional-film illustration. Its tail is an uncertain model assumption. There is no infrared measurement in ordinary RGB data.
* **Fomapan 100, 200 and 400.** All three are relative response plots with unnumbered vertical axes. Assign 46, 46 and 39 PDF points per decade respectively, giving similar ranges across the three plot sizes. The 100 and 200 sheets label the tungsten wedge. The 400 sheet omits its illuminant, so we assume 2850 K there too. These plots constrain shape, not absolute sensitivity.

For every chart we keep the portion covered by the original plotted trace. The model assumes zero outside that portion. We sample each cubic with 81 equally spaced parameter values. For curves drawn with outlines, use median height within a rounded wavelength bin. Peak normalization and the RGB basis keep the results relative. The plot may represent older production or specific development conditions. Neither reproducing these numbers nor checking their integration independently verifies film colors on an actual negative.

## Model

1. The source is treated as linear sRGB under D65. Fit a smooth, nonnegative reflectance function per RGB primary using the CIE 1931 two-degree observer. The three functions sum to one at every wavelength. Equal RGB thus yields a flat reflector. Values above 1 are linear radiance extensions beyond a diffuse white reference. The fit minimizes squared XYZ error plus a neighboring-sample smoothness penalty of 0.0001 in this grid. That regularizer is a modeling choice.
2. Multiply each basis spectrum by D65, apply trapezoidal integration weights, then integrate against each stock's linear relative sensitivity. In matrix terms, for a three-component pixel `c`, sensitivity array `S` and weighted incident basis `B`, the direct dose is `S @ (B @ c)`. The build stores `S @ B` with a row scale that retains the share of neutral exposure assigned to direct light in the existing model.
3. The original Film-Sim base return stays separate so that halo controls still change the returned light. We preserve its spectral approximation, the stock balance, speed, warmth and sensitometry stages. The direct term replaces the previous direct response, avoiding a second application of layer sensitivity. For monochrome films all three normalized rows coincide. Existing monochrome weights combine those rows and the distinct base-return components.

The build emits coefficients in the column-major order read by WebGL. The browser keeps the same matrix-vector operation as the original fast direct-light model. This avoids 81-band integration in the inner loop. It makes no prediction of total rendering speed, which also depends on crystal count, development, scanning and the device.

## Checks

Run `python -B test_spectral_bake.py` offline. This checks the actual packed coefficients, row sums, primary orientation, nonnegative response, and direct integration on 2,054 linear RGB patches per film, with values up to eight times reference white. In the initial run, maximum absolute dose error was 4.45 × 10⁻¹⁵ or less using float64 and 1.00 × 10⁻⁶ or less using float32 matrix arithmetic on the CPU. Maximum deviation of fitted primary xy chromaticities was 0.000332. These are numerical checks of this model.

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

Many spectra produce the same three RGB numbers. These reflectance functions specify one reconstruction. The scene illuminant, near-UV content and actual capture lens transmission cannot be recovered uniquely. The very blue HP5 response depends on these assumptions, especially where human vision has little sensitivity. A real lens or filter may attenuate short wavelengths considerably. The profiles use upstream estimates, digitized charts and proxy curves. We claim no manufacturer certification. Our neutral-density calibration remains separate from color and grain validation.

The change here covers direct exposure. Daylight is assumed even for tungsten-balanced stocks. The existing stock balance applies after exposure integration. The scanner, paper and indirect light have separate models.
