# From a photograph to a physical film stack

**Implementation update.** The [optical scanner](SCANNER.md) is the default on new preview negatives. The [HP5 Plus lab](HP5.md) now models all seven material roles, with detail and whole-frame runs. Several dimensions, the 35 mm rear absorber, grain distributions and reaction constants remain hypotheses. The [Portra 400 lab](PORTRA.md) now includes a 19-layer color model. [GPU acceleration](GPU.md) covers color projection and both labs’ scanners. Experimental validation remains open. The table below records the original preview baseline and the checks still needed.

## Preview baseline

The drawing is one possible black-and-white construction. This table follows the incident light from the protective coat to the rear. Films can combine functions or use a different order. A separate rear anti-halation coat is optional. See the [film preservation cross-sections](https://www.carli.illinois.edu/sites/files/coll_man/091013-Film-Pres-Acad-Coll.pdf#page=7) and the [Canadian Conservation Institute](https://epe.lac-bac.gc.ca/100/201/301/weekly_acquisitions_list-ef/2019/19-18/publications.gc.ca/collections/collection_2019/pch/CH57-4-6-12-2018-eng.pdf?nodisclaimer=1#page=8).

| Layer | Fast preview | Reference model and check |
| --- | --- | --- |
| Protective gelatin | Missing as a coat | Model surface reflection, haze, water uptake, swelling and developer entry. Check wet thickness and time to reach a reference density. |
| Emulsion | Simplified | Give grains real depth, position, size and sensitivity within each active layer. Measure exposure response, density fluctuations and spatial correlation at several exposures. |
| Front adhesion layer | Missing | Represent the tie coat and its optical boundary. Use adhesion strength only in the mechanical model. A clear, index-matched, intact coat should change almost nothing. |
| Film base | Partial | Replace lumped density, scatter and a single light return with explicit thickness, refractive index, absorption and scattering. Check transmission, lateral light spread and repeated reflections. |
| Rear adhesion layer | Missing | Couple the support to the backing. Check continuity of stress and light transport. Reserve separation for a damaged sample with evidence of it. |
| Anti-curl backing | Missing | Balance stresses as gelatin absorbs water and dries. Predict curvature against humidity. Apply local defocus only if the scanner permits the film to bow. |
| Anti-halation coat | Partial | Implement wavelength-dependent absorption in its actual location and its removal or clearing during the correct process. Measure the halo around a small bright source with the coat present and absent. |

The ordinary preview integrates wavelength-dependent exposure into matrices in `film_sim/spectral.py` and `build.py`. It includes the yellow filter, support losses and one reflected path. The WebGL engine uses those matrices, a spatial blur for returning light, and fixed grain masks. Its developer diffuses sideways with a shared bath. There is no continuous through-thickness chemical transport. A depth coordinate in the microscope does not mean that a ray traversed that depth.

## Why the print shows RGB speckles

A constant gray field produced strong red–green differences without a lens. On the same stored Portra 400 negative, I measured the standard deviation of red minus green in 8-bit levels at a 6 µm sampling pitch. This corresponds to 6,000 samples across a 36 mm frame.

| Scan of the same patch | R−G spread |
| --- | ---: |
| Fast print | 77.71 |
| Optical print | 28.97 |
| Suppress faceted core in the color view | 77.71 |
| Set saturation to unity | 76.95 |
| Bypass the inverse color-mixing matrix | 57.68 |
| Suppress core and spread density by 3.25 µm | 51.40 |
| Diagnostic with additional fine color suppression | 8.64 |

The engine samples sparse, independently activated sites for each record. Color reconstruction then amplifies local differences. A print pixel can see too few contributions. Increasing saturation or picking a different camera does little to explain the result. The splash also uses the maximum grain scale of 250%.

The last row is a **diagnostic**. It preserves 49% of the local luminance detail and 9% of the chromatic detail relative to a 22 µm neighborhood, after smoothing density. It costs some sharpness. The experiment isolates a cause but cannot establish the correct appearance. Use real scans to set targets. Keep the existing microscope and silver views available.

## Build order and acceptance tests

### 1. Capture a baseline and define the materials

Start with HP5 Plus and Portra 400 as reference targets. Use a neutral step wedge, color chart, a slanted edge, point lights and uniformly exposed patches. Scan physical reference strips at fixed focus and sampling pitch without automatic correction, sharpening or noise reduction. Record illumination, processing, scanner aperture and exposure. Scan each patch twice to estimate scanner noise. Hold out one roll and the rocket image for validation.

Add a versioned, ordered list of layers per profile. Store dry thickness in µm, wavelength-dependent optical constants and scatter, active grain populations, chemical transport and swelling parameters. Record a source, uncertainty and status for each quantity. Distinguish published, measured, fitted and assumed parameters. Keep undocumented values adjustable. A scan alone cannot uniquely recover a proprietary coating recipe.

**Pass when** the existing model reproduces its own reference tests, every unknown parameter is marked and the same input, seed and profile can replay a fixed patch.

### 2. Fix the color readout on the existing negative

Separate the simulation of development from the optical image of the finished film. In conventional color processing, use the surviving dye distribution after bleach and fix. In conventional black-and-white negatives, use retained silver. Keep chromogenic monochrome, reversal and instant transfer as distinct processes. See [Kodak on silver retention](https://www.kodak.com/content/products-brochures/Film/kodak-essential-reference-guide-for-filmmakers.pdf#page=146).

Convert dye and silver density to wavelength-dependent transmission. Integrate transmitted **light** over a finite scanner optical footprint and pixel area before inversion, tone mapping and display conversion. Define scanner blur in µm so increasing output resolution does not shrink it to zero. For a paper print, separately model the enlarger, paper exposure, chemistry and reflectance. These output optics have a purpose even when the input is an existing photo.

**Pass when** gray-patch color variation, grain spectra and edge sharpness simultaneously agree with the held-out scans within measured repeatability or documented tolerances. Downsample a high-resolution scan in linear light and compare it with a directly sampled scan at the same effective aperture. A flat gray image alone cannot prove that detail survived.

### 3. Trace light through the black-and-white stack

Run a double-precision CPU reference on a small patch first. Use weighted spectral ray packets, refraction and Fresnel reflection at interfaces, attenuation through each layer, scattering events and repeated return paths. Split the wide base-scatter field from the local high-resolution calculation so bright lights outside a tile still contribute. Use a documented fixed spectral reconstruction and incident-angle distribution for imported RGB. A photo cannot recover unique wavelengths, scene depth or original ray directions. A 3D renderer can supply its own ray distribution.

Generate persistent grain addresses from roll, layer, tile and grain number. Resolve light absorption and storage fog at those same sites, then keep the latent state fixed. Begin with an idealized seven-part stack matching the drawing, then configure each physical reference stock from evidence.

**Pass when** reflected, transmitted, absorbed and escaped energy balance, site IDs survive zoom and reload, different tile orders agree, and the stack reproduces measured speed, edge response and halation. An index-matched clear boundary must have negligible effect.

### 4. Develop through depth, then add color

Resolve developer, restrainer and reaction products across depth with a conservative transport solver. Track the boundary bath, gelatin swelling and consumption by active sites. Treat the base as a barrier unless measurements support permeability. Model fixing, wash and final retained silver. Validate density versus development time and check convergence as time steps and depth slices are halved.

Add multiple speed sublayers where supported, interlayers, filter dyes and separate cyan, magenta and yellow dye formation. Track local developer oxidation, coupling, inhibition, bleach and fixation. Replace the shared scanner dye spectra with fitted or measured ones. A [published color negative cross-section](https://air.unimi.it/retrieve/dfa8b9aa-5bb9-748b-e053-3a05fe0a3a96/Volume1-Cap4.pdf#page=13) shows why three records alone are insufficient.

**Pass when** the respective images contain retained silver or dyes as expected, neutral and colored wedges match the scans, and the final result converges with additional samples. Limit extrapolation to other stocks until validated.

### 5. Add storage history and mechanics

The current release models constant storage before exposure with estimated chemical speed loss and independent fog events. Next, integrate temperature, moisture and ambient dose over a time history. Fit separate values per grain population using matched fresh and stored strips. Keep latent image fading after exposure and dye fading after processing separate. See [Kodak on storage and background radiation](https://www.kodak.com/en/motion/page/storage-information/).

Compute differential shrinkage, bending and scanner hold-down at the scale of the strip. Drive the scan's focus map from measured or predicted height. Only add scratches, coating damage or delamination in a documented damage model.

**Pass when** cold, ambient and hot storage tests reproduce the measured minimum density, speed, contrast and color drift with uncertainty bands. Test curvature on free and flattened strips.

## Processing budget and persistence

The ordinary Portra 400 preview assumes 6.4 grains per µm² per record. The 35 mm simulation samples about 0.212 sites per µm² per record at default grain scale. This is roughly one representative site per 30 assumed grains. The physical density is itself an estimate.

A 36 × 24 mm frame at the profile density across three records implies **16.59 billion sites**. Even one activation bit per site costs 2.07 GB before chemistry. A hypothetical 16-byte site costs 265 GB. A 512 × 512 µm patch at that density contains about 5.03 million sites, or 81 MB at 16 bytes each before borders and working buffers. More color strata should subdivide the measured population, not silently multiply the same density.

1. **Reference patch.** Build a deterministic Rust solver with a CPU test harness, then run the same cases on a local GPU. Start at 256 µm and tune tile size to measured memory. Benchmark 1×, 2× and 4× sample counts. Report error, elapsed time and peak memory before promising render times.
2. **Whole negative.** Run a WebGPU compute worker where supported, with an optional native desktop renderer for long jobs. Use overlap for local light spread, explicit boundary exchanges for diffusion, and a full-frame coarse field for broad scatter and curvature. Check seams against one untiled patch. Make jobs cancellable and resumable.
3. **Save once, inspect anywhere.** Cache completed tile states and a multiresolution pyramid of transmitted light on the user's device. Derive every final zoom and export from the same developed tiles. Mark unfinished areas as preview. Version the material data, seed, solver and tile checksums. Preserve the existing SILVER2 reader and keep its original results intact.
4. **Ship gradually.** Keep today's browser preview for phones. Offer local high-quality scans and a completion indicator. Check available memory and local storage before starting. Never send photos to a render service. Promote one profile at a time when it passes the patch and whole-frame checks.

**First deliverable** — one repeatable HP5 Plus patch with the seven modeled roles, one Portra 400 scan comparison with the original grain IDs, and a report of color noise, sharpness, time and memory. This gives a way to show which changes improve the photograph before processing an entire frame.
