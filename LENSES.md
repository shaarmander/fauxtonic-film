# Lens simulation

The optional lens controls change the light reaching the emulsion. A lens change triggers a new exposure and development. Zooming and scanning use the same resulting crystal masks. **No lens** uses the original input and backing textures directly. It is the default for new frames and for recipes saved before the optics controls existed. A reopened negative already contains the effects of its lens and does not run the projection again.

## What to try

Choose a bright point or a sharp, backlit edge near a corner. Select **Wide 35 mm**, open to **f/2.8**, and compare the center and edge plots in **Optical details**. Stop down to **f/8** and watch the outer rays disappear. Set **Dispersion** to zero to remove the wavelength dependence of refraction. Diffraction and surface scatter still depend on wavelength. Set **Surface scatter** to zero to see the image without the diffuse veil.

| Control | Effect |
| --- | --- |
| Lens | Selects a complete three-element design. The nominal focal length describes a 36 mm wide reference frame. Existing framing stays fixed. |
| Aperture | Sets entrance pupil diameter to nominal focal length divided by f-number. Metering compensates for pupil area. Fresnel loss, geometric clipping and off-axis falloff still affect exposure. |
| Focus offset | Moves the film plane by up to 300 µm in either direction. Positive values move the film farther from the rear surface. The zero setting is the design focus, which can differ from best focus at a particular aperture or color. |
| Dispersion | Scales the difference between each glass index and its green index. At 100% the three bands use the values in the table below. Values above 100% exaggerate color separation. |
| Surface scatter | Raises the assumed RMS surface-height variation from zero to 20 nm. At 100% the model uses 10 nm. These are illustrative settings. |

## Glass and geometry

[The model source](web/lens.js) contains three independent spherical triplet designs, optimized for representative ray bundles. Each has a positive outer pair surrounding a negative middle element. The glass indices come from the manufacturer's data sheets. The curvatures, thicknesses, spacings, pupil positions, clear apertures and focus distances are custom design choices. These presets do not claim to reproduce specific commercial lenses.

| Glass | C at 656.3 nm | e at 546.1 nm | F at 486.1 nm |
| --- | ---: | ---: | ---: |
| [SCHOTT N-LAK8, outer elements](https://media.schott.com/api/public/content/efc13fa680cf4cca84b8ed29b87d8744?v=fb43de21) | 1.70897 | 1.71616 | 1.72222 |
| [SCHOTT N-SF5, middle element](https://media.schott.com/api/public/content/1b4d71238055499e831ffb4c0198d010?v=28c4b1a0) | 1.66664 | 1.67763 | 1.68750 |

`lensList` stores each prescription in units of nominal focal length. `z` gives the six vertex positions along the optical axis. `r` lists signed radii of curvature, positive when the center lies toward the film. `clear` gives three clear semidiameters. `entrance` places the virtual pupil relative to the first vertex. `back` gives the distance from the last vertex to the film. The selected film's long side divided by 36 mm scales all dimensions, including focal length. Focus offset and surface roughness stay in physical units.

The solver intersects rays with the spherical caps and applies [Snell's law and unpolarized Fresnel reflectance](https://pbr-book.org/4ed/Reflection_Models/Specular_Reflection_and_Transmission) at each of six interfaces. It rejects rays lost to clipping or total internal reflection. It assumes an idealized antireflection coating that leaves 8% of the calculated bare-surface reflection. The transmission readout is the on-axis light fraction averaged over the pupil and the three bands. Scattered light remains part of this fraction.

## From rays to an exposure

1. Treat the linear RGB image as a rectilinear view of a distant scene. For each radial position from center to corner, the tangent of the incident field angle equals ideal image height divided by nominal focal length.
2. Sample 41 field heights in each of three color bands. At each height, trace 96 rays through a circular entrance pupil in three equal-area rings. Record where they land relative to the ideal image position. The offsets contain distortion, spherical aberration, coma, astigmatism, field curvature, focus error and color shifts. The nonuniformity comes from the ray paths.
3. Combine each group of four rays into a weighted sample and approximately restore the lost variance. Add a sampled Gaussian core with standard deviation `0.437 × wavelength × f-number`, chosen to approximate the central peak width of a circular aperture's [diffraction pattern](https://www.edmundoptics.com/knowledge-center/application-notes/imaging/limitations-on-resolution-and-contrast-the-airy-disk/). The plot shows these 24 samples per color after subtracting the common image shift. The displayed RMS radius uses the original rays plus the diffraction variance. It includes lateral color and excludes the broad scatter lobe.
4. Estimate a stray fraction from independent random phase errors. At each interface, use the difference in normal optical wavevector components. For the whole ray, the fraction is `1 − exp(−(2πσ/λ)² Σ(n₂ cos θ₂ − n₁ cos θ₁)²)`. Here σ is assumed RMS height and λ is wavelength in the same units. Redistribute this fraction into a broad blur with a nominal standard deviation of 0.9% of the frame's long side. Both the roughness and blur width are estimates. This veil is separate from halation in the film backing.
5. [The GPU pipeline](web/pipeline.js) interpolates the kernels by field height and rotates the offsets into the local radial and tangential directions. It gathers the source image with these offsets and blends in stray light. Total weight includes Fresnel losses, the surviving pupil fraction and a cosine-fourth field factor. The same projected image supplies both direct exposure and the reduced-resolution backing pass. The cache is independent of print and zoom controls.

## Limits and checks

A single photograph supplies neither scene depth nor a continuous spectrum. Focus moves the entire image plane. The three color channels approximate three wavelengths, and any blur or aberrations already in the photograph remain. The model omits internal ghost reflections, detailed coating stacks, aperture blade shapes, diffraction rings, measured surface spectra and bulk glass absorption. It approximates a spatially varying convolution by gathering neighbors from the local kernel. It uses clamped boundaries and a 16-bit floating-point projection texture with a long side between 1,280 and 3,840 pixels. Upsampling a small file cannot recover lost detail. The optical readouts describe the model before texture sampling, film response and scanner resolution.

Run `python test_lenses.py docs/index.html` after rebuilding the app. The offline checks reconstruct each interface angle from intersection points, compare axial transmission with the normal-incidence Fresnel formula, check the three prescriptions for overlap and clipping, and test the GPU against flat and sharp-edged inputs. `python test_lens_ui.py docs/index.html` covers the controls and saved files.


## Reproducibility

Saving a negative preserves the exposed sites and developer state. Reopening it skips the lens stage. The round-trip test requires an exact scan match. Loading a recipe instead runs the GPU exposure again. Different floating-point evaluation paths can produce small rounding differences. The recipe comparison allows a maximum channel difference of 1/255 and requires a mean absolute difference below 0.000001 in the normalized scan.
