# Optical scanner

**Optical** is the default for new negatives. The scanner takes the developed film as its input, so changing scanner mode, framing or output resolution leaves the negative untouched. The existing quick path still serves Silver, Developer and reversal stocks. Slides will need a wavelength-resolved reversal process before they can use this path.

New Portra 400 frames use an exponential dye profile and finite coupler capacity before transmission. See [Dye formation](DYE-CLOUD.md) for the reference comparison and limitations. The aperture integrals are shared across repeated scans of the same pixel footprint. A separate 4 MiB cache holds at most eight of these tables without storing any image data. The [81-band bake](SPECTRAL.md) changes direct exposure, upstream of the scanner.

## What the scanner measures

The virtual instrument has a 1:1 relay, an ideal square pupil, spatially incoherent light, a flat film gate and a detector with 100% fill factor. Its nominal f/8 becomes working f/16 at unit magnification using the [thin-lens working f-number](https://www.edmundoptics.com/knowledge-center/glossary/working-f-number/). These are design choices for a hypothetical scanner. They do not describe a measured commercial device. This lens images the developed film onto the scanner sensor. It is separate from any optics used to expose film.

* **Color negatives** use three sequential, ideal narrowband illuminations at 650, 550 and 450 nm. For each wavelength the model evaluates the support, mask and cyan, magenta and yellow absorbance data in `film_sim/spectral.py`. The color scan treats the processed material as dye alone, with no retained faceted silver. The dye spectra are shared model estimates.
* **Conventional black-and-white** uses one 550 nm measurement of retained silver. **XP2** uses the catalog's single neutral dye record. Both give neutral output. Their upstream processing differs.
* **The HP5 reference patch** provides a separate high-density, developed silver transmission field that already includes the base. The monochrome scanner integrates that field directly. Projected transmission is computed in the solver, so the scanner never adds the base twice.

For each point of the ordinary negative, let M be the matrix of dye absorbances at the illumination wavelengths and b the base and mask density. A column vector c holds local optical mass by record. The detector receives incident light multiplied by

    T = 10 ^ (−b − M c)

The two integration passes accumulate T in linear light. The **Negative** display encodes the three transmitted fractions as sRGB for inspection. For a **Print** the scanner first subtracts the base in log density and solves for the apparent dye densities using the same matrix. The existing paper response and print controls operate afterwards. The numerical floor at transmission 10⁻⁷ protects the logarithm. There is no additional channel denoising, empirical unmix factor, simulated camera pass or image-dependent normalization. A separate physical enlarger and paper process are still future work.

For monochrome preview prints the paper grade is standardized with the built-in 18% gray wedge. Finite-area averaging of transmission lowers the apparent density of clustered silver relative to mean optical mass. Run `python print_reference.py` on an existing bundle to reproduce the fixed, stock-specific grades. This is a simulated print reference. It never measures a user photo. It changes only the mapping to virtual paper. The transmission field, negative view, Fast path and lab scans are independent of these factors.

## Diffraction and detector area

For incoherent light through a square pupil the point spread function separates along the detector axes. Its one-dimensional form is proportional to `sinc²(x / (λ N))`, using normalized sinc, wavelength λ and working f-number N. The first zero on each axis is 10.4, 8.8 or 7.2 µm at the three wavelengths. See [Point Spread Functions for Rectangular and Circular Apertures](https://www.photonicsproject.org/wp-content/uploads/psf-functions-2.pdf#page=1).

The integrator includes the area of each source cell and each detector pixel. If the source and detector widths are a and b in units of λN and z is the distance between centers, define H by H″ = sinc². Each axis weight is proportional to

    H(z + (a+b)/2) − H(z + (a−b)/2) − H(z − (a−b)/2) + H(z − (a+b)/2)

The implementation integrates the central five zero crossings on either side, renormalizes for the omitted tails and reflects the film at its outer boundary. H is integrated numerically at 4,096 intervals per lobe. The GPU interpolates between 257 subpixel phases per axis. The CPU patch path evaluates the weights at each actual detector phase. A real scanner may have a different pupil shape, focus, illumination, stray light, aberrations, sensor noise and spectral bandwidth.

## What is stored and what is reconstructed

The ordinary full-frame negative retains its original 16-bit activation mask per cell and record, material seed, size classes, chemistry and growth. Each bit represents far more material than a single crystal. Depositing a whole site's mass at one location causes microscopic saturation when light passes through the film.

The optical path divides each site's mass among a fixed number of samples. The first uses the stored location and further locations are deterministic functions of the site ID and sample index in the same cell. Their total projected mass equals that of the parent site's normalized compact kernel. For pitch p, grain diameter multiplier S and estimated grain density ρ the count is `max(1, round(ρ p² / (16 S²)))`. The Portra 400 model gives 30 at its default 35 mm settings. The samples share their parent site's class, exposure flag and development. They represent unresolved material. **They have no independent photon histories.** The separate [HP5](HP5.md) and [Portra 400](PORTRA.md) labs compute exposures for their explicit higher-density populations. Correlated activation within these groups still contributes to color variation.

A common 2 µm film lattice is used for ordinary scans at every zoom level. The transmission field is sampled at lattice centers and integrated as finite cells. This discretization may miss the smallest deposits. The test harness can repeat the same scan at 1 and 0.5 µm through the internal `scannerStep` argument. Changes to that integration parameter leave all activation flags and material addresses fixed. Half-float GPU intermediates and phase interpolation introduce small rounding differences between aligned crops.

The GPU visits overlapping tiles on the film lattice. Each core has the full optical footprint available from the original negative, including light outside the requested crop. Hardware fences bound queued work so the browser can report progress and interrupt a scan. Throwing an abort exception from the progress callback releases the temporary textures. The HP5 patch has only its own transmission field, so the detector assumes reflected continuation outside its area.

## Validation

Run `python -B test_scanner.py docs/index.html` after building. This uses an offline browser, an independent direct integration of a monochrome impulse, an actual HP5 worker result and a synthetic 18% gray field. It checks edge and center energy, constant intensity, substrate transmission, monochrome equality, cancellation, tile cleanup, repeatability, quadrature convergence and crop alignment. The downsampling test averages transmitted light before inversion and display.

On the development GPU, the fixed Portra 400 gray patch at 6 µm sample spacing gave a red-minus-green standard deviation of 77.71 in the fast path and 28.97 in the optical path, in 8-bit display levels. The linear-light discrepancy between a direct scan and a 2× finer scan averaged back to the same pixels was 0.000033 RMS. Refining the film integration grid from 2 to 1 to 0.5 µm reduced the successive RMS changes from 0.000140 to 0.000051 on the test crop.

These checks measure numerical consistency and changes relative to the earlier model. They do not establish agreement with actual film. Controlled reference scans of neutral exposures, color wedges, slanted edges and isolated bright sources are still needed.

## Interactive scans

A standard build exposes Fast and Optical. The WebGL 2 pipeline exposes and develops the whole negative. An asynchronous Optical scan can then use the WebGPU kernel in `web/optical-compute.js` if the browser grants a hardware device. It copies the existing masks and bath locally once per negative revision. Each invocation integrates four lattice positions. Hashing, record order, the compact mass kernel and spectral attenuation follow the fragment shader. Both backends take their finite-area integration tables from the same function. Both return half-precision transmitted intensities before the same WebGL paper pass. Differences of a few half-float rounding steps are possible. The independent synchronous WebGL path supports reference checks.

Small crops stay in WebGL to avoid copying a full roll to another API. Conservative limits on memory, detector size and samples per site also select WebGL. If a compute adapter is unavailable, a pipeline fails to compile or the compute device is lost, the app runs the same optical algorithm in WebGL. Both paths require functioning WebGL 2 float targets. A missing WebGPU adapter never selects Fast.

The detector cache is per browser page and graphics context. Its key includes the revision, lattice dimensions, pitch, material settings, exact region and output resolution. It keeps up to five finished detector textures within a memory limit. Exposure, bath, and negative restore operations invalidate prior entries. Print adjustments and negative inversion reuse the same measurement. Aborted renders are never inserted. Cache data is never written to storage.

Run `python test_optical.py docs/index.html` for numerical comparisons, cache invalidation, abort recovery and fallback tests. Append `--require-webgpu` on a machine intended to exercise hardware compute.
