# Dye formation in the Portra 400 preview

New Portra 400 exposures use this model in Fast print, Fast negative and both Optical readers. Developer and Silver retain their previous meaning. The older emulsion version, including reopened negatives, keeps the original projection. The experimental 19-layer solver is independent.

## Evidence

[Fotufilm's grain model](https://github.com/DhaliwalX/fotufilm-engine/blob/main/docs/film-grain.md) describes C-41 dye diffusion and a finite local supply of couplers. This implementation uses the same physical ideas, with independently written analytical kernels on our persistent negative. [Jarvis 1992](https://www.researchgate.net/publication/307783177_The_Calculation_of_Dye_Cloud_MTF_and_Point_Spread_Function_in_Colour_Negative_Photographic_Materials) discusses the relationship between silver, dye-cloud spread and resolution. [Jarvis 1995](https://doi.org/10.1080/00223638.1995.11738635) investigates diffusion at different coupler concentrations. We take the **1.45 µm** exponential decay length from Fotufilm's account of the coupler-poor experimental coating. The exact lengths, spatial correlations and coupler concentrations of Portra 400 are unknown.

## What is computed

The shader recovers each activated site's identity, position, volume class, size and growth from the same integer mask, seed and bath that produce the negative. A packet's total demand is its existing mass in normalized optical density units. A packet represents multiple physical absorbers sharing one activation. The only point fixed to the stored position is the first. All auxiliary integration points are deterministic functions of that position, chosen independently of crop, zoom and output resolution.

A packet deposits oxidized developer demand with a radial profile proportional to `exp(−r/k)`. The default decay length is scaled by the user's grain size. Diffusion is independent of the source crystal's size and growth. Size and growth control how much demand is deposited. For speed, the shader truncates the radial profile at 4.75 decay lengths and normalizes the retained area. The fraction inside that radius is `1 − 5.75 exp(−4.75)`, about 95%. Support is capped just inside one cell so the existing neighborhood search covers it. The kernel weight and slope are evaluated once in JavaScript and embedded identically in GLSL and WGSL.

Optical sums all overlapping demands, including neighboring cells, separately for each of the three color records. At each sample the available coupler converts total demand `q` to dye according to `C (1 − exp(−q/C))`. This approaches the full local capacity at high demand. The instrument then computes transmission through the base and dye before aperture integration. This preview uses one effective pool per color record. It cannot resolve the independent concentrations of multiple speed coatings.

The effective capacity **C = 9.84** is a model parameter in those same normalized units. In an initial sweep of the first four integer multiples of the 2.46 density scale, this was the smallest value to reach the +3 EV training density within the original three-stop correction limit. That sweep used eight hashed samples per packet. With the final eight-point lattice the fit required +2.56 stops of correction at +3 EV. It is an assumption for fitting the neutral response, independent of any laboratory measurement of actual coupler mass.

Fast uses the same radial profile at high magnification with an approximate footprint correction. As the footprint approaches a cell it transitions to the existing mipmapped site mass and applies the finite-capacity curve after averaging. That shortcut loses subcell competition and the distinction between average density and density of average transmitted light. For densitometry, use Optical.

## Quadrature and validation

The reference volume integration uses the full rounded count derived from density, cell area and grain scale. For packets of 24 samples or more the production reader uses a shifted two-dimensional Fibonacci lattice. Its order scales with packet area, with 8 points for the default 30-sample packet in 35 mm. The second coordinate runs in one of two directions set by a bit of the site key. Only the numerical work inside each packet changes. Every activated packet is evaluated, with no replacement film tile or image noise. Larger gauges and grain-scale extremes have different sample counts.

Run `python -B test_dye_cloud.py` on the latest bundle. It checks normalization, the finite-capacity response, the scope of the change and the stability of the original sites, Silver and Developer. It also compares 35 mm Optical scans to the same negative with `dyeReference: true`, the internal full-count reference. The test measures −1.5, 0 and +1.5 EV on a uniform linear 18% gray field. Each non-overlapping 48 µm circular aperture averages linear transmission over 113 detector pixels at 4 µm spacing, then converts to log density. The regression limits are a mean density difference under 0.006 D and a difference in density standard deviation under 3% per record.

The optional `python -B test_dye_cloud.py --gauges` adds two larger-format spot checks at 0 EV on a 960 µm square. Their regression limit for mean density difference is 0.012 D. A Chrome WebGL 2 run returned the following worst differences across tested exposures and records. The points are counts per activated packet at default grain scale.

| Long edge | Test exposures | Lattice / full points | Absolute mean bias | Difference in standard deviation |
| --- | --- | --- | --- | --- |
| 36 mm | −1.5, 0, +1.5 EV | 8 / 30 | 0.00331 D | 1.00% |
| 56 mm | 0 EV | 13 / 52 | 0.00477 D | 0.57% |
| 120 mm | 0 EV | 55 / 220 | 0.00895 D | 1.23% |

These are numerical agreement checks on a controlled field. They do not establish the true grain distribution, Portra granularity, absolute color or developer kinetics. The reference uses the same packet approximation and radial profile. Neither the untruncated physical response nor real film is the reference for the quadrature check.
