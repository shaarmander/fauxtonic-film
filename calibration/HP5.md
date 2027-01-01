# ILFORD HP5 Plus reference measurements

## What the evidence supports

The [ILFORD HP5 Plus technical information, November 2018, p. 5](https://www.ilfordphoto.com/amfile/file/download/file/1903/product/691/#page=5) supplies an exposure-to-density curve for ILFOTEC HC diluted 1+31, 6.5 minutes at 20 °C with intermittent agitation. The [older sheet, p. 5](https://125px.com/docs/film/ilford/HP5%2B-200407.pdf#page=5) explicitly identifies the sample as 35 mm and describes the curve as representative of roll and sheet films. Neither edition reports lot variability or measurement uncertainty.

This evidence can support **Calibrated · density curve** after a fit and a check of output under the stated reference conditions. An internal check is distinct from approval or certification by ILFORD. A detail line could read “Fitted to ILFORD’s HP5 Plus exposure curve for ILFOTEC HC 1+31 at 20 °C for 6½ minutes. Crystal sizes, shapes and placement are estimates.” Different processing, age, grain scale or scanner conditions are outside that reference.

### Digitized data and accuracy

- [hp5plus.json](hp5plus.json) contains 17 density readings sampled at quarters of a relative log10 exposure unit, from 0 through 4. The baseline is about 0.178 OD. A density of 0.10 above baseline occurs near relative log exposure 1.073. The slope of the near-linear segment between 1.75 and 4.0 is about 0.648. The plotted range does not establish a high-exposure shoulder or absolute sensitivity intercept.
- The horizontal axis has no absolute origin. When comparing with a scene, add one constant horizontal offset to log10 exposure. In stops, one EV adds log10(2), about 0.30103. Compare negative density before the print curve. For a patch read in linear light, use −log10(mean transmittance) referred to a clear measurement path. If the engine measures net density, subtract the reference baseline as well. A scan of mean sRGB code values is unsuitable.
- [extract_hp5.py](extract_hp5.py) reads the graph embedded in the PDF. It removes the grid, estimates the dark line center, converts the plotted grids piecewise linearly to axis units and fits short local lines at each readout. In the first 4 log units, 17-point interpolation versus the scanned centerline produced 0.0031 OD RMS and 0.0098 OD maximum error. Changing the grayscale threshold from 128 to 94 or 166 moved all readings by less than 0.002 OD. The source line is about 3–4 pixels thick with approximately 89 pixels per OD. The estimated ±0.025 OD graphic readout allowance reflects half a line width and rounding, not processing, emulsion variation or manufacturer tolerance. Three decimals preserve digitization precision.
- [verify_2004.py](verify_2004.py) independently traces the vector artwork of the 2004 sheet, using the grid lines to set the axes. The RMS difference against the 17 points is 0.00396 OD, maximum 0.00671. [hp5-cross-check.json](hp5-cross-check.json) contains an additional 16 measurements halfway between the sampled x values. The 2018 linear interpolation differs by 0.00526 OD RMS, maximum 0.00744. These are a check against another representation of the same curve. They are not measurements of a second film batch.
- [hp5-spectrum.json](hp5-spectrum.json) contains a separate digitization from [p. 1 of the November 2018 sheet](https://www.ilfordphoto.com/amfile/file/download/file/1903/product/691/#page=1). Its 2850 K tungsten wedge spectrum has a broad peak near 570 nm and a steep fall around 640 nm. The sheet omits vertical unit conventions and any correction for the source spectrum. Use only the plotted shape. It does not uniquely determine RGB weights, absolute quantum efficiency or color-independent density.

### What we can say about grains

[ILFORD’s film FAQ](https://www.ilfordphoto.com/faqs/ilford-film-faqs/) and its [HP5 Plus versus Delta 400 comparison](https://www.ilfordphoto.com/hp5-vs-delta-professional-400/) classify HP5 Plus as conventional emulsion. Delta 400 is described as finer and more uniform. No diameter histogram, aspect-ratio distribution, mixed crystal habits, orientation statistics, spacing distribution, grain counts per layer or coating weight for current still-film HP5 Plus was found in those references. The engine’s specific octahedral shape, mixture weights, diameter spread, placement and 12.5 µm emulsion depth remain estimates. The published base thickness values describe the support, not the photosensitive emulsion.

A separate [ILFORD HP5 Plus negative motion picture sheet, p. 2](https://www.cinematography.net/Files/HP5MPIC.PDF#page=2) gives a diffuse RMS granularity of 16 in Kodak D-96, 6 minutes at 75 °F (23.9 °C). Its aperture and density conditions are unspecified. It covers a different product format and process, so it is unsuitable as a still-film grain validation or an inversion to grain diameter.

[Otto Beyer’s independent HP5 Plus sheet film measurements, Fig. 1 and Table 1](https://www.fotografie-in-schwarz-weiss.de/sw-fotografie/filme-eintesten/195-hp5-plus-test.html) give an effective speed of 27 DIN (ISO 400 equivalent) for normal processing at 10 minutes in Xtol 1+3 at 24 °C with a 2-minute pre-soak. The test used a 0.10-above-fog speed point. Other times from 6.5 to 17 minutes span 26 to 28 DIN. This can inform a separate Xtol process test. It is unsuitable for validating HC development or crystal statistics.

[University of Rochester microscopy of undeveloped emulsions](https://www.hajim.rochester.edu/optics/sites/cml/opt307/spr04/jidong/index.html) illustrates that other film stocks can be characterized by SEM, but includes neither HP5 Plus nor Portra 400. Isolating crystals by dissolving gelatin also discards native spatial relationships. Measuring packing in a specific coating requires in-situ micrographs from multiple film regions with scales and layer information. A developed scanner image alone cannot recover those relationships.

### Reproduction

Use Python with PyMuPDF and NumPy. The 2018 PDF used for digitization is a [mirror of the ILFORD sheet](https://www.polagraph.cz/wp-content/uploads/2024/09/ILFORD-HP5-Plus-400135-36-Data-sheet.pdf) with SHA-256 f06f383d714bc9d13033f9e30a6aedf29d9b9f4d25c4a353d69e6526cb2f037f. The [2004 archive](https://125px.com/docs/film/ilford/HP5%2B-200407.pdf) has SHA-256 b28df2e7b22e4cf190f98d3fb14a7b4ac2e1cdd5fac6ddd81e894c6d6969c62b. Neither source PDF is distributed here.

```sh
python extract_hp5.py path/to/hp5-2018.pdf
python verify_2004.py path/to/hp5-2004.pdf
```
