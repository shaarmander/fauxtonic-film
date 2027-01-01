# Black-and-white grain at a 48 µm aperture

The targets are the diffuse RMS granularity measurements reported by Kodak. Each refers to net density 1.00 above base plus fog, a 48 µm aperture and 12× magnification. Values below are 1,000 times the standard deviation in optical density. The absolute dimensions of the grains cannot be inferred uniquely from one such measurement.

| Film and manufacturer data | Chemical process for the published result | Target | Prior model | Updated model |
| --- | --- | ---: | ---: | ---: |
| [T-Max 100, F-4016 p. 8](https://www.kodakprofessional.com/sites/default/files/wysiwyg/pro/resources/f4016_TMax_100.pdf#page=8) | D-76 at 20 °C | 8 | 31.81 | 7.88 |
| [T-Max 400, F-4043 p. 7](https://kodakprofessional.com/sites/default/files/wysiwyg/pro/resources/f4043_TMax_400.pdf#page=7) | D-76 at 20 °C | 10 | 42.61 | 9.74 |
| [Tri-X 400, F-4017 p. 7](https://www.kodakprofessional.com/sites/default/files/wysiwyg/film/f4017_trix_320400.pdf#page=7) | HC-110 dilution B at 20 °C | 17 | 82.09 | 15.69 |

## How the comparison works

The app exposes a uniform 18% linear field at the defaults for a 36 mm negative. We use its Balanced development setting and 100% grain scale. A nearly unexposed field at −24 EV supplies base plus fog. We bisect exposure to find net density 1.00, accepting at most 0.005 D error. We use the Optical reader's narrowband green transmission upstream of print contrast, display gamma, or paper. It has a model pupil and detector response. Those and the app's developer differ from Kodak's instruments and process.

The scanner renders 768 × 768 pixels spaced by 2 µm. Each of 32 × 32 adjacent circles spans 24 pixels in diameter. An 8 × 8 subpixel grid estimates the area where each detector pixel overlaps the circle. Sum linear light with these weights, divide by total weight, then take the negative base-ten logarithm. The reported statistic is the sample standard deviation of 1,024 such densities, scaled by 1,000. The same seed controls the dark field and trial exposures. Adjacent apertures can be correlated through the scanner and development.

The prior model gave each packet the full variation of a much smaller number of independent activation decisions. The update keeps every activation decision. In occupied cells only, it scales the represented silver yield toward its expectation under the cell's incident light. The multiplier is stored in the mask's fourth channel. The weighting retains some packet variation, and all corrections happen before readout. Each stock also uses half the former amplitude for the low-frequency coating exposure term and more uniform numerical sampling within each active packet. Tri-X uses 2.5 times the prior projected silver clump width. That multiplier concerns the model's optical projection, not the original crystal diameter.

We used seed 17461 for fitting. In T-Max, we interpolated trial weights around 0.16, 0.19 and 0.21 to obtain 0.195 and 0.184 for the 100 and 400 speed films. Tri-X had substantial residual noise even at a zero packet weight. A sweep of clump widths from one to four times the original brought its result close to the target at 2.5 with a retained weight of 0.025. These are effective model parameters. They are neither measured chemical constants nor per-image estimates.

The table reports the mean of three separate seed measurements (73013, 125791 and 70421) after fitting. These held-out seeds test sampling stability against the same published targets. Independent photographed rolls, different densities, other grain scales, and the full spatial noise spectrum remain unverified. Project regression tolerances are 12% on the mean and 20% on each trial. A pass only covers this statistic and operating point.

## Reproduce

Run these commands at the repository root with the normal Playwright dependencies. The tests use local synthetic data and Chrome offline.

```sh
python -B calibration/field/measure.py --version2
python -B calibration/field/measure.py --seeds 17461
python -B calibration/field/measure.py --verify
```

Use `--app path/to/index.html` to test a saved build and `--output target/my-readings.json` to save readings. The prior measurements in `baseline.json` came from the v2 release. See `training.json` and `held-out.json` for the new checks.

## Real scans and color data reviewed

* [pinga's UltraMax 400 RAF](https://discuss.pixls.us/t/analog-scanning-exercise-color/56693) and [Joachim Braun's color-negative NEF](https://discuss.pixls.us/t/negadoctor-color-negative/43472) are camera scans posted under Attribution-ShareAlike terms. They can help evaluate conversion artifacts. They lack calibrated uniform exposure references.
* [Antonio Piepoli's monochrome NEF](https://discuss.pixls.us/t/bw-negative-conversion/50597) has the same stated license type. The author identifies the film tentatively as HP5 developed in Rodinal. It cannot establish a stock-specific reference.
* [negicc IT8 profiles](https://github.com/arufahc/negicc#readme) describe actual Portra 400, Portra 160 and Ektar 100 chart captures across seven exposures under two scanning setups. The published transforms are specific to their camera and light sources. The raw measurements, spectral response and flat-field corrections would be needed to isolate the emulsion from the scanner reliably.
* [Soke Engineering](https://soke.engineering/sample-scans) offers raw negatives for personal noncommercial evaluation of its own software. We excluded that archive. [InterDigital's FilmGrain dataset](https://www.interdigital.com/data_sets/filmgrain-dataset) uses generated grain on digital source images and would not provide measurements of a named real emulsion.

No third-party photos or scans were used to fit these coefficients or redistributed. A future physical test should pair a calibrated step wedge and neutral flat fields with known development, a clear film border, magnification, dark current, scanner flat field, repeat scans of the same patch and an independent densitometer reading. Repeated captures let us distinguish film structure from read noise.
