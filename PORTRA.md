# Portra 400 color physics lab

Choose Kodak Portra 400 and run a 32 µm detail in the color physics lab. The first view isolates the dye clouds. Tap a grain to read its depth, size, absorbed carrier count and developed fraction. The optical views show the scanned negative and its inversion. Increasing the packet count improves optical integration and increases runtime.

This is an experimental physical model. Kodak publishes macroscopic film properties, some technology names and processing guidance. Its detailed coating formula and measured kinetic constants remain unknown. The **19 layers** below describe this model. Their number, ordering, depths, permeability, indices, scattering, grain distributions and rate constants are hypotheses except where a source is identified. The same applies to the existing catalog's synthetic spectra and grain population parameters.

## Evidence and assumptions

- [Kodak E-4050, January 2025, p. 1](https://kodakprofessional.com/sites/default/files/2025-07/e4050.pdf#page=1) identifies ISO 400, T-GRAIN emulsions, antenna sensitization in two records, development accelerators and inhibitor-releasing couplers. This edition lists 100 µm ESTAR for 135 and 120 and 190 µm for sheet film. The model follows that edition. Antenna dyes and accelerators enter only as effective sensitivity and reaction parameters.
- [Kodak Essential Reference Guide, Film Structure](https://www.kodak.com/content/products-brochures/Film/kodak-essential-reference-guide-for-filmmakers.pdf#page=32) describes general color-film layers, latent image formation and several options for suppressing halation. A clearing undercoat and two oxidation scavenger spacers are modeling choices. The guide does not specify Portra's layer recipe.
- [Kodak Z-131, chapter 3, Table 3-4](https://125px.com/docs/techpubs/kodak/z131_03.pdf#page=6) gives the conventional rotary C-41 times used here. The default run simulates 195 seconds of development, 390 of bleach, 390 of fixation and 180 of washing. Reaction rates assume a fixed process temperature. There is no modeled warm-up, stabilizer, long-term dye fading or transport through a drying cabinet.

| Front to rear | Dry thickness | What the solver calculates |
| --- | --- | --- |
| Protective gelatin and UV absorber | 0.96 and 0.59 µm | Surface reflection, scattering, absorption, bath ingress and swelling |
| Blue-sensitive coatings, fast to slow | 1.95, 2.36 and 1.69 µm | Grain absorption, latent sites, development and yellow dye |
| Yellow filter and first scavenger | 0.78 and 0.73 µm | Blue attenuation, clearing and oxidation-product removal |
| Green-sensitive coatings, fast to slow | 1.95, 2.36 and 1.69 µm | Grain absorption, latent sites, development and magenta dye |
| Second scavenger | 0.88 µm | Removal of diffusing oxidized developer |
| Red-sensitive coatings, fast to slow | 1.95, 2.36 and 1.69 µm | Grain absorption, latent sites, development and cyan dye |
| Anti-halation undercoat and front subbing | 1.06 and 0.24 µm | Suppression of returning light, clearing and restricted transport |
| ESTAR support | 100 or 190 µm | Internal reflections, lateral displacement, scattering and optical loss. Closes the front chemical domain. |
| Rear subbing and anti-curl backing | 0.22 and 3.25 µm | Optical propagation and dry laminate stress. Rear swelling uses an equilibrium estimate. |

A free-strip curvature estimate follows axial force and bending-moment balance for the bonded stack. Capture and readout use flat film. The result is flat at reference humidity.

## From light to a negative

### Grain packing and spectral exposure

The film uses dry micrometers, and grain IDs are anchored to the physical frame, seed, coating and block. Each color record gets 6.4 sites per µm². The [catalog](film_sim/catalog.py) supplies fast, medium and slow populations with fractions 11%, 40% and 49%, nominal diameters 1.2168, 0.845 and 0.5868 µm and separate latent thresholds. Diameters vary multiplicatively. Each coating holds nonintersecting, surface-parallel oblate ellipsoids. Thickness-to-diameter ratios are 0.115, 0.144 and 0.19. Hard exclusion is exact in stretched depth coordinates. The approximation omits grain tilt, crystal facets, internal dislocations and detailed silver-halide composition.

The input is a linear RGB field. An RGB value cannot recover the original scene spectrum or exposure. The reconstruction assumes three Gaussian primaries centered at 650, 550 and 450 nm. Three-point Gauss–Hermite integration supplies nine tracing wavelengths. The [spectral model](film_sim/spectral.py) provides the band widths, yellow filter and record optical depths. Red and green coatings also have an estimated intrinsic short-wave response. An 18% gray field has a reference exposure of 10/ISO lux seconds in 555 nm equivalent photons, apportioned across the three primaries.

At each wavelength, a unit sampling setting traces four stratified packets per square micrometer through an f/5.6 cone. Bulk interfaces admit Fresnel reflection, total internal reflection and refraction. Free flight uses exponential scattering distances and a Henyey–Greenstein phase function. Ordered ellipsoid chord intersections integrate absorption by competing gelatin and grains. The photon expectation at each grain produces a seeded Poisson count after sensitivity, storage loss and local trapping efficiency. Separate seeds generate dark fog. The counts describe effective trapped carriers. The solver omits microscopic electronic transport, diffraction at individual grains, thin-film interference and exact lens geometry.

The energy table describes a balanced test illuminant at the sampled wavelengths. Image values scale the exposure accumulated by grains. The table's five fractions cover capture, front reflection, rear transmission, passive loss and truncated paths. The per-layer absorption column includes both capture and passive loss.

### Development and removal of silver

The finite-volume domain uses 8 × 8 µm lateral cells and, by default, two slices per emulsion coating plus a separate slice for each of the other permeable layers. This gives 25 depths. Swelling changes the wet cell volumes. Concentrations dilute accordingly. An implicit tridiagonal solve along each axis transports solutes through the hydrated gelatin. The bath has a finite transfer coefficient at the front and the support admits zero through-flux. Agitation changes bath exchange. The diffusion control changes solute mobility. Development uses at most one second per reaction step. The remaining baths use up to four seconds per step by default.

- Latent AgBr-equivalent volume limits silver formation. Two reduced silver ions consume one CD-4-equivalent developer molecule. Released bromide and diffusing inhibitor slow further reduction.
- Oxidized developer diffuses and competes between coupling, scavenging and decay. A paired reaction consumes one coupler and produces one dye molecule in the corresponding record. A mobile DIR byproduct feeds back into the rate. Cells without grains carry no coupler. The finite-volume approximation shares chemical concentrations among nearby grains.
- Bleach oxidizes one silver atom per ferric equivalent with halide in excess. Fixation consumes two thiosulfate equivalents per dissolved silver ion. The complex diffuses out through the surface during fixation and washing. Remaining metallic silver, remaining halide and retained complex are reported separately. The optical readout assumes standard clearing and desilvering. It cannot predict a bleach-bypass print.
- The chemical ledger reports average inventories in µmol/m² over the simulated regions including guards. The grain statistics cover centers inside the selected area. The silver fraction on a grain refers to its state at the end of development, before bleaching. Diffusion and coupling are numerical approximations. The defaults do not establish real CD-4, DIR, bleach or fixer kinetics.

The preview's 8-minute development setting corresponds to the 195-second reference C-41 cycle. Other slider values scale that duration proportionally. A direct `settings.c41Seconds` overrides it. The lab ignores the preview's grain-size multiplier, black-and-white developer selector and paper controls.

### Dye cloud projection and readout

After coupling, each cell distributes its dye among the active grains in proportion to their silver-halide volumes. If oxidized developer migrated into a cell without active grains, all its local grain positions share that dye. The model assumes peak base-ten molar absorptivities of 61,000, 59,000 and 58,000 L mol⁻¹ cm⁻¹ for C, M and Y. Integrated optical mass has units of OD µm². Cloud placement uses those masses and a compact radial density

`3 mass / (π R²) × max(0, 1 − r² / R²)²`

with support radius √8 times the catalog cloud sigma. The kernel integrates to its assigned mass. It approximates the unresolved subcell dye distribution. Four subpixel samples combine the spectral absorption matrix and orange mask. Transmission is averaged in linear light. The [optical scanner](GPU.md) then integrates diffraction and detector area. The positive view subtracts base density, inverts the 3 × 3 absorption matrix and displays 1 − 10⁻ᴰ per unmixed channel with sRGB encoding. This inspection inversion has no fitted paper characteristic curve.

### Reproducibility and cost

A worker solves canonical 64 µm square regions with a 16 µm guard on each edge. Long ray paths use periodic continuation of the padded grain geometry, with displaced source lookup. Lateral chemical flux vanishes at the outer edges of the padded region. These approximations can affect long-range scattering and transport near seams. Neighboring regions contribute dye clouds across the crop boundary. The same request at a different zoom reads the same sites. Changing the integration settings can change discrete activation.

`Portra.session({field,settings,stock})` keeps a bounded cache of solved regions for successive calls to `render(options, hooks)` with `includeGrains:false`. A detail can retain grain addresses and measurements. `deferProjection:true` returns cloud positions, radii, masses and record indices for the accelerated projection path. `Portra.reference` runs the kernel synchronously for numerical tests. The optical scanner is a separate stage. Full-frame negative simulation can take days. GPU acceleration applies to projection and scan. Packing, light transport and chemistry still run in CPU workers.

## Checks and outstanding validation

Run `python -B test_portra.py` for the isolated offline Chromium test or `python -B test_portra.py docs/index.html` on a rebuilt bundle. The suite checks layer energy, hard exclusion, grain addresses, storage, dose ordering, primary selectivity, silver and coupler inventories, fixer and bleach stoichiometry, reproducible crops, cancellation and progress.

A synthetic 32 µm gray patch at the frame origin contained 19,665 grains. The one-region run traced 331,776 packets including guard illumination. Mean integrated optical mass per area changed from 0.4733, 0.5066 and 0.5161 OD to 0.4698, 0.5004 and 0.5119 OD under doubled depth subdivision and a 0.5-second step limit. This checks numerical sensitivity on a single case. Physical validation still requires measured step wedges, spectral density curves, microscopy, grain-noise spectra and edge responses from actual processed film under controlled scanning conditions.
