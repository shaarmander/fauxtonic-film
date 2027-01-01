# HP5 Plus reference simulation

This CPU solver executes in a local browser worker. It illuminates a three-dimensional population of grain-sized absorbers and computes development, fixing and transmission. A user can examine a patch before committing to a long render. The interactive WebGL preview and existing SILVER2 files have their own representative grain fields. They cannot supply the microscopic latent state for this solver.

## Which inputs are known?

[Harman's HP5 Plus data sheet](https://www.ilfordphoto.com/amfile/file/download/file/1903/product/691/#page=1) documents ISO 400 and the following bases.

| Format in app | Base | What is known about backing |
| --- | --- | --- |
| 35 mm | 125 µm acetate | The data sheet does not specify an independent rear dye layer for this format. The model uses an effective rear absorber and a tinted support. |
| 120 | 110 µm clear acetate | Anti-halation backing clears in development. |
| 4×5 | 180 µm polyester | Anti-halation backing clears in development. |

The stock profile in `film_sim/catalog.py` supplies estimated grain populations. None of the microscopic distributions, layer constants, rate coefficients, or scan calibration is a measured HP5 recipe. In particular, the seven-layer representation models seven material roles. Different roles can share one actual coating. Treat 35 mm backing geometry as a hypothesis.

## The seven material roles

| Front to rear | Computed contribution | Principal assumptions |
| --- | --- | --- |
| Protective gelatin | Fresnel reflection, haze, attenuation, water entry, swelling, developer and fixer transport | 1.15 µm dry depth and assumed effective diffusivity |
| Photosensitive emulsion | Volumetric capture, latent centers, storage fog, silver formation, halide removal | 12.5 µm dry depth with three grain size classes, spherical envelopes |
| Front tie coat | Optical interfaces, wet expansion, slow chemical penetration terminating at support | 0.23 µm, perfectly bonded |
| Support | Dispersive refraction, optical attenuation, scattering, lateral displacement and mechanical stiffness | Measured material and thickness above, estimated optical constants |
| Rear tie coat | Refraction, transmission, scattering, displacement and mechanical coupling | 0.23 µm, intact bond |
| Anti-curl backing | Balancing strain and stress through a bonded laminate, wet swelling and optical propagation | 5.2 µm. A flat holder is assumed when scanning. |
| Anti-halation backing | Spectral attenuation of returning light and first-order clearing in the baths | 1.6 µm effective absorber, initial OD estimated by the profile |

All seven strata contribute to the mechanical calculation. For a free, dry strip the solver integrates axial force and bending moment using each layer's modulus, thickness, centroid and humidity-dependent free strain. It solves the two equilibrium equations for mid-plane strain and curvature. A constrained scanner does not automatically inherit free-strip curvature. The calculation excludes bond failure, viscoelastic memory, cracks, damage and sag under gravity.

## Light and latent image

- Site centers are assigned absolute dry film coordinates. Hard-sphere packing rejects intersections in 3D, including contacts between neighboring blocks. Four block priorities create a finite dependency graph. The earlier profile's 3.49 sites per µm² and diameter distribution are explicit estimates. The 8 µm placement blocks have stratified class counts and bounded diameter variation. The grain slider is held at nominal scale.
- The solver uses 620, 555 and 460 nm as surrogates for the three input channels with the catalog's panchromatic weights. A flat RGB photo cannot recover the scene spectrum or its angular field. A filled f/5.6 incident cone sets ray directions, with no second imaging lens. The input is bilinearly reconstructed in linear light. The assumed 18% reference exposure is 10 divided by box speed in equivalent 555 nm lux seconds, adjusted by EV, EI, and warmth. The photon scale follows photon energy and the [NIST photometric reference](https://www.nist.gov/pml/sensor-science/optical-radiation/realization-candela). This convention cannot recover radiometry from a tone-mapped image.
- One sample level launches four stratified packets per square micrometre per band. Packet weight represents expected incident quanta. At each interface, Snell refraction and unpolarized Fresnel probabilities choose reflection or transmission. Exponential free paths and a Henyey–Greenstein phase function sample bulk scattering. A grid traversal intersects individual spheres. Absorbed weight is integrated along ordered chords under competing gelatin and halide extinction. This is an incoherent geometric model. It does not solve electromagnetic fields around sub-wavelength crystals, resolve crystal facets or track electronic defects.
- A separate seeded Poisson draw samples capture counts from the integrated absorption and the estimated trapping efficiency. Three size classes have distinct latent thresholds. The existing [storage model](AGING.md) modifies sensitivity and sets independent persistent fog sites. Changing subpixel readout resolution preserves the latent state. Changing the photon packet count refines the exposure estimate and can alter the result. Do not mix levels in a saved job.
- The packet ledger uses unit incident energy per band and normalizes over all simulated rays, including guard regions. `absorbed` is capture by grains, `lost` is bulk absorption, `reflected` and `transmitted` are external exits, and `residual` accounts for low-weight or step-limited paths. This optical audit is independent of the scene's brightness. Per-layer absorption includes both bulk and grain loss.

## Wet transport and readout

The front stack uses a moving finite-volume grid with 8 µm lateral cells. Two control volumes span the top coat, ten span the emulsion and one spans the front tie coat by default. Diffusion uses an implicit tridiagonal solve along each axis. Interface conductance is the reciprocal of two half-cell diffusion resistances in series. A finite-rate bath boundary depends on agitation. The support blocks solute transport. Solutes dilute as gelatin takes up water and expands.

Silver bromide is the effective salt. Solid volume converts to amount via [NIST AgBr density](https://physics.nist.gov/cgi-bin/Star/compos.pl?matno=246) and the AgBr molar mass. The binder and other halides are simplified. Each cell aggregates the available and latent grain masses. Development consumes reducing agent, creates immobile metallic silver and releases diffusing bromide. Rate depends on remaining active salt, developer concentration and bromide inhibition. A grain's retained fraction equals the conversion of active grains in its cell. This coarse chemical mesh cannot resolve individual dendrites or grain-specific surface kinetics.

An ideal stop separates the developer and fixer baths. Fixer consumption tracks two ligand equivalents per removed halide unit. Dissolved complexes diffuse during fixing and washing. A residual fraction is reported before normalization. The rear backing assumes surface contact with the bath and an effective clearing rate. It has no independent rear reaction grid. Model times, concentrations and constants are simulation assumptions, unsuitable as processing instructions.

A projection traces metallic silver through each original envelope. Molar volumes set silver volume fraction. An effective extinction model uses unresolved particle radius 0.115 µm and extinction efficiency 1.6. Subpixel transmitted power, including clear-support transmission, is averaged before conversion into optical density. The detector, aperture and scanner optics belong downstream. `meanDensity` is mean per-pixel OD. For a single large aperture, use `integratedDensity`, the negative log of mean transmission. `HP5.image` supplies a simple inspection display using clear-base normalization and sRGB encoding. It does not simulate paper chemistry or fit a pictorial tone curve.

## Tiling and limits

The 64 µm solver tiles each own the grains centered inside them. Grains projecting across an edge are read from their owner. A 16 µm guard surrounds every solve. A periodic continuation of the local grain geometry supplies long paths through a finite region, while incident intensity comes from the actual displaced source position, including off-patch light. Beyond the photo, intensity is clamped to its nearest edge. Lateral chemistry has no flux through the outside of the guard. Therefore independently selected overlapping crops agree on the same sites and samples, but an infinitely extended, jointly solved chemical bath would still differ. Sampling, guard size, and coarse chemical resolution remain approximation errors.

`HP5.session` loads the image and settings once. A batch request with `includeGrains:false` caches up to 56 full-precision projected tile states in the worker, roughly 15 MB excluding transient allocations and the input image. Identical cached and uncached output is tested. Terminating a session frees the cache. Without a saved reference job, a later run depends on the original linear source, solver version, settings, seed and integration parameters. Do not substitute a downsampled preview for the source.

## Whole-frame implementation

The lab divides the original field into 256 µm squares. For each square a worker simulates 384 µm at 0.5 µm sampling. It integrates transmitted intensity with the monochrome optical scanner, discards the outer 64 µm on every side and writes the center into the output. This margin exceeds the scanner kernel radius even for the largest detector pixel. Whole-frame pitch starts at 8 µm and doubles as needed to fit 5,000 pixels on the long side and 16.5 megapixels. The final detector cell can extend fractionally beyond the photograph. The light field extends by edge replication.

One to four workers operate on contiguous runs. Worker count depends on device class, core count and input size. Each worker gets one copy of the input field. At 36 × 24 mm the frame requires 141 × 94 tiles. Timings vary greatly with device and light sampling. For an initial estimate, 5.1 seconds per adjacent tile gives about 19 hours serially.

A checkpoint is the linear transmitted intensity of a completed tile and the base optical density. An optional local IndexedDB store keys these by input digest, dimensions, model version, pitch, seed, exposure, development, storage, sampling and position. The raw source and volumetric arrays are never stored in that database. A scan can reveal its subject. Use the delete control to clear all saved tiles. Reproduce individual sites by rerunning the solver from the same input. The checkpoint cannot replace that input or a saved preview negative.

Detail optical scans use mirrored continuation at their crop edges. The whole-frame path integrates light from neighboring regions before cropping. An optical detail at 0.5 µm pitch and a whole-frame detector at 8 µm pitch have different spatial responses. The silver view bypasses the optical scanner and displays base-relative transmission.

## Reproduce the checks

Run `python -B test_hp5.py` for an isolated worker test or `python -B test_hp5.py docs/index.html` for the rebuilt bundle. Tests use a generated linear field and run offline. They check hard-sphere separation, activation, storage fog, substrate thickness, developer penetration, fixing, energy closure, temporal and depth refinement, dose ordering, ray count refinement, cache replay, overlapping crops and cancellation.

A local 32 µm gray patch sampled at 96 × 96 contained 3,577 simulated sites. In one canonical tile the solver traced 110,592 packets including guard illumination. The integrated density was 0.82201 OD. Halving the maximum time step and doubling emulsion depth resolution gave 0.82194 OD. The energy budget closed within 10⁻⁹. These are convergence checks on a synthetic field. They do not establish agreement with physical film. That requires measured wedges, grain spectra, edge tests and repeated scans under controlled illumination as described in [the stack plan](LAYERS.md).
