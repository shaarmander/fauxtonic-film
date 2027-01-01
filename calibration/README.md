# Neutral tone calibration

The 3D picker shows **Calibrated · Tone** for a profile after its relative exposure response passes a browser test and the results are reviewed. This is an internal check of the default optical negative against points on one published curve per film. It measures the *shape* of a neutral response. No manufacturer has certified these profiles.

[See the public results](https://film.mobicat.club/#calibration) or open **Calibration** on the splash screen. Each chart links to the manufacturer’s sheet. Under **View readings**, the table shows the three-run mean and the CSV gives one row per test exposure and seed. Each row includes the normalized target and both simulated readings. The plots, downloads and picker use the same approved data. To open the results for one film first, use [Portra 400](https://film.mobicat.club/#calibration/portra400) or [HP5 Plus](https://film.mobicat.club/#calibration/hp5plus).

## Evidence and scope

- [Kodak Portra 400](PORTRA.md) uses the daylight characteristic curves from Kodak E-4050, page 4. We average optical densities across the three records before normalizing. Kodak used Status M. The simulated detector samples three narrow bands, so this comparison supports a relative neutral tone fit only. The app associates 18% linear gray with half a stop below the plotted reference, close to 10/ISO lux-seconds. The local range is −5 to +3 stops. The lowest chart sample at −6 stops provides a baseline estimate.
- [ILFORD HP5 Plus](HP5.md) uses the November 2018 characteristic curve on page 5 for ILFOTEC HC 1+31 at 20 °C, 6½ minutes, intermittent agitation. The plot uses relative exposure. We align 18% linear gray with 2.5 on that axis, close to the model's original net midtone density. The test spans 1 to 3.5 log units and uses 0 for baseline. There is no absolute speed claim. The default balanced developer at the app's 8-minute setting represents the reference tone. It does not reproduce the ILFOTEC process or dictate real development times.
- Grain geometry, number fractions, spacing, development chemistry, color accuracy, sharpness, granularity and stock aging remain estimates. Spectral and MTF reference files are for future work. They are not additional calibration claims.

## Procedure

1. Make a uniform 18% linear input and vary exposure through the production site, development and Optical passes in Chrome. Use the default fresh 35 mm settings, seed 17461, no taking lens, and the central 1.44 × approximately 0.6 mm region of a 36 × approximately 1.2 mm strip. Read the 96 × 40 detector before inversion and printing. For each channel calculate −log10 of mean linear transmission. Average the densities. Subtract the dark reading at −15 stops and divide by the corresponding net midtone. Normalize the chart analogously using its own baseline and gray anchor.
2. Invert the simulated response on a quarter-stop grid to find a log exposure correction for every other chart position. This input correction acts at grain exposure before the individual size and coating factors. The engine still computes site activation, development and transmission. Corrections interpolate in log space and stay constant beyond the tested range.
3. Test the intervening points on three new seeded populations. The chart and graph extraction are shared with the fit. The withheld points assess interpolation and grain sampling, not independent production rolls. Evaluate every seed against the unadjusted engine. Require an increasing response, RMS error ≤ 0.04, maximum error ≤ 0.08 and at least 35% lower RMS error per seed. Units are fractions of the reference net midtone. These limits are project choices.
4. The signed-off record includes chart data provenance, offsets and the tests' measured values. A digest ties the measurements to source code and curve samples. Build validation fails if the inputs, results or correction no longer match. The green badge is generated from the same record that adjusts the exposure calculation. Use the default Optical settings to reproduce the comparison. Fast shares the exposure mask, but its readout was not assessed. Saved negatives retain their original masks, bath and print table. Earlier recipes keep their original exposure response.

## Reproduce

Use the app build requirements and a GPU-enabled Chrome. The chart extraction scripts additionally require PyMuPDF. Run those scripts inside this directory using the linked sheets if repeating extraction. Run the following from the repository root for normal verification.

```sh
python build.py
python calibration/measure.py
python test_tone.py
```

To refit, first withdraw stale approvals in `calibration/tone.json` and rebuild. Run `python calibration/measure.py --fit`. It writes an unapproved candidate in `target/tone-candidate.json`. Review each profile, the source conditions, the corrections and withheld errors. For each accepted record copy it into `calibration/tone.json` with `"approval": "relative-neutral-v1"`. Rebuild and recheck the compiled bundle. Keep new claims scoped to the data they use.
