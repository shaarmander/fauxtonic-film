# Kodak Professional Portra 400

## Evidence and limitations

The [Kodak Professional E-4050 data sheet, January 2025](https://kodakprofessional.com/sites/default/files/2025-07/e4050.pdf) describes the current ISO 400 color negative sold under this name. The references here exclude Portra 400 NC, VC and UC.

* Page 1 identifies T-GRAIN technology, cyan and magenta antenna dye sensitization, development accelerators and DIR couplers. It also identifies 100 µm ESTAR stock for 135 and 120 and 190 µm for sheets. Neither the support thickness nor the T-GRAIN name determines emulsion depth or crystal dimensions.
* Page 2 specifies Kodak Flexicolor C-41. For a standard process reference [Kodak Z-131, PDF p. 19](https://imaging.kodakalaris.com/sites/default/files/wysiwyg/pro/chemistry/z131.pdf#page=19) lists a developer step of 195 seconds at 37.8 ± 0.15 °C. The E-4050 graph does not specify the actual bath lot, timer or temperature used to produce the data.
* Page 3 recommends a Status M red or Wratten 92 filter to check a normally exposed and processed negative. For the illuminated gray side of a Kodak Gray Card, the target is 0.77–0.87 optical density (OD). The lightest Kodak Paper Gray Scale step has 1.13–1.23 OD. Do not assume a digital white value of 1.0 corresponds to that step unless the reflectance is known.
* Page 3 reports Print Grain Index (PGI) 37, 59 and 89 for 24 × 36 mm negatives printed at 4.4×, 8.8× and 17.8×, respectively. Kodak specifies diffuse printing with a 14-inch viewing distance. PGI quantifies the appearance of the print. A direct conversion to an RMS density, crystal count, grain diameter or detector noise target is unsupported. See [Kodak E-58, pp. 2–3](https://filmcolors.org/wp-content/uploads/2025/12/Kodak_Print-Grain-Index_E-58.pdf) for the role of print optics, the paper, dye response and visual perception.
* Page 4 is the source of the four derived numeric datasets below. Curves indicate typical behavior and provide no production-variation statistics. All estimated read-off tolerances below refer to graph precision only.

I found no stock-specific measurement of the unprocessed crystals' equivalent circular diameter (ECD), thickness, shape proportions, size scatter, layer-specific number fractions, orientation distribution or spatial point process for current Portra 400. The count fractions 11/40/49%, class diameters 1.2168/0.8450/0.5868 µm, spread 0.13, effective density 6.4 sites/µm² and other profile parameters remain model assumptions. Do not infer these values from PGI, density curves or MTF. Independent microscopy or cross sections with physical scale and known stock identity would be needed.

A useful [experimental tabular-grain example, US5210013A, example 7, AKT-244](https://patents.google.com/patent/US5210013A/en) reports ECD 1.73 µm, thickness 0.093 µm, aspect ratio 18.6 and coefficient of variation 7.5%. These characterize a particular experimental emulsion. The patent does not identify it with this stock. Do not import those values as Portra measurements. Another comparison, [Henning Serger's APHOG report, 10 June 2013](https://forum.aphog.com/index.php?postID=232868&thread%2F25290-farbfilm-mit-hoher-empfindlichkeit%2F=), puts the new Portra 400 at 80–100 line pairs/mm with a Zeiss 2/50 at f/5.6 at 1:4 object contrast. The lens, observer and test protocol contribute to that result. Development and scanner control are insufficiently documented for a calibration test.

## Reproducible numeric targets

Download E-4050 independently. From this directory run `python -B extract_portra.py path/to/e4050.pdf` with PyMuPDF and NumPy. The script checks the SHA-256 digest against the exact revision and samples the vector centers. Graph IDs, paths, axes and knots were checked against the rendered page. The source sheet is omitted. The CSV precision preserves interpolation and does not imply measurement precision.

| File | Conditions and units | Suggested graph read-off tolerance |
| --- | --- | --- |
| portra400-tone.csv | Daylight negative, characteristic curves in absolute Status M R, G and B OD, including base density. Log10 H in lux·seconds. EV offset from Kodak's labeled log H ref −1.44. | ±0.02 OD at fixed exposure |
| portra400-mtf.csv | Daylight C-41 system response vs cycles/mm, percentages. Both axes are logarithmic on the graph. Values above 100% are present in the published data. | Approx. ±3–5% relative, especially at high frequency |
| portra400-dye.csv | Diffuse spectral densities of a midscale neutral and minimum density, each as a function of wavelength. Absolute OD, includes the mask. | ±0.01–0.02 OD |
| portra400-sensitivity.csv | Daylight 1/50 s, Status M, 0.2 OD above minimum. Log10 reciprocal exposure in erg/cm². Empty fields fall beyond the drawn trace. | Typically ±0.02 log S, larger at steep edges |

The three narrow scanner wavelengths 650, 550 and 450 nm sample diffuse minimum OD of approximately 0.195, 0.603 and 0.816. Kodak's diffuse midscale neutral is approximately 1.013, 1.582 and 1.889 OD at the same wavelengths. These are **not** the three broadband Status M readings. Spectral density curves of neutral patches alone cannot resolve the three individual dye spectra.

## Possible further measurements

See [the released test](README.md) for the supported relative tone comparison. The following describes possible extensions.

1. Choose an explicit exposure convention. With 18% gray at 10/ISO lux·seconds, nominal ISO 400 maps gray to log10 H ≈ −1.60206, approximately −0.54 EV relative to the labeled reference. In the published curves that gives approximately 0.803, 1.275, 1.661 Status M OD in red, green and blue. At Kodak's log H reference of −1.44 the corresponding densities are 0.889, 1.364, 1.763. Treat the 10/ISO neutral convention as a model choice.
2. Sample whole-stop data from −6 to +6 relative to the reference. Reserve the **interior** half-stop positions for cross-checks. These are additional positions on the same graph. They do not provide independent roll validation. Linear interpolation of the extracted whole-stop graph alone had maximum absolute discrepancies of 0.0095, 0.0110, 0.0140 OD for the held-out red, green and blue samples. Never treat this self-test as a pass by the actual engine.
3. Drive uniform daylight patches through the production engine under documented settings. Compare readings before inversion, print grading and display gamma. For a true Status M check, integrate transmission against the corresponding spectral products, then take negative log10. Average transmission spatially before applying log, too. The Optical scanner's three narrow illuminants do not by themselves measure Status M. If fitting only a response transform from those samples, label its scope accordingly.
4. Reserve any approval for the measured dimension, processing profile and engine revision tested. A tone fit alone supports “Tone curve calibrated”. It does not validate grain geometry, spatial grain statistics, color accuracy under non-neutral illuminants or development chemistry. Do not imply manufacturer endorsement.

The H&D curve graphics bear figure labels E4040C and E4040P in the E-4050 sheet. The containing publication, section labels, exposure reference and stock name were checked directly on page 4.
