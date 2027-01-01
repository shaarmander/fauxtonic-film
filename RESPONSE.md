# What the application precomputes

The permanent record for a photograph is still its own integer activation masks, seed, development field and paper table. The film model evaluates light at each stored site. A site is a representative packet of crystals with one activation decision. The preview does not track every physical silver halide crystal separately. A video uses a deterministic seed for each decoded frame.

## Work that can be shared

| Quantity | Lifetime | Check |
| --- | --- | --- |
| Direct exposure of all 44 profiles | Nine coefficients per stock, computed from the [81-band records](SPECTRAL.md) at build time | Compare against integration over the whole spectrum on 2,054 patches per stock |
| Enlarger and [reflection paper](PRINT-MEDIA.md) | Two 25³ half-float color tables and one 1,024-entry silver curve | Compare to explicit spectral integration and check that print controls preserve the negative |
| Probability of activation by dose and crystal class | Build time, all 44 profiles | Compare 512 samples per curve to an independent run of the original WebAssembly worker in Chrome |
| Optical aperture weights | Up to eight tables in the current browser tab, 4 MiB combined | Keyed by physical pixel width, wavelength set, integration step and support, independent of image content |
| Portra 400 diffusion and saturation | Same analytical equations and coefficients across readers | Compare [lower-cost integration against the full calculation](DYE-CLOUD.md) |

The build runs `bake_response.cjs` with Node.js. The content key covers the worker, bake script, WebAssembly module and all numerical population inputs. Identical originals reuse the baked files in `target/`. The browser decompresses one table on demand. No loss of float precision is introduced by the storage format. Different JS runtimes can still differ slightly when evaluating exponentials. New WebGL scans only compile the active dye projection. The legacy projection remains available for old negatives.

## Performance check

Run `python benchmark_response.py target/pre-optics.html docs/index.html` with a local copy of the pre-change release as the first argument. Omit that path to measure the optimized and reference readers alone. The benchmark uses the sample rocket and the default Portra 400 settings for a 35 mm negative. Each case runs six times. Drop the first run and take the median of the other five. Each run reloads the same decoded linear input, changes the seed, develops a new negative, computes a full 1280 × 854 Optical print and waits for the GPU. The two new paths alternate order.

| Reader | Median in a desktop Chrome WebGPU run |
| --- | ---: |
| Release 796ab0f, full 30-point integration | 840 ms |
| Release 796ab0f, 8-point integration | 419 ms |
| Version 3, full 30-point integration | 734 ms |
| Version 3, 8-point integration | 312 ms |

The WebGPU reader reuses transfer storage and packs development values as half floats on supported devices. It specializes the eight-point Portra kernel and skips contributions outside the support of a cell. These are timings for one computer. WebGL and phone performance can differ.

This measures a new exposure through the GPU readback. It excludes file decoding, library startup, network transfer and export encoding. Results vary by device. `python test_response.py` measures the separate one-time calibration cost across all profiles. It also restores synthetic .silver files and checks the masks, bath, Fast view and Optical view. Pass a second HTML file to compare against the earlier renderer.

## Further optimization

The most expensive quantity left is the spatial integral of light through the developed emulsion. A single color lookup would lose the dependence on nearby activations. A useful next test is to cache film-coordinate transmission in bounded tiles for repeated zooms of the same negative. Retire tiles on a new exposure or development change. For new frames, group samples by cell to reuse the same individual site positions across nearby detector pixels. Compare each candidate with the current reference on a uniform density wedge, sharp edges and textured crops. Include the 48 µm aperture statistic, adjacent-pixel correlations, zoom overlap, WebGL and WebGPU agreement, memory and latency. Measure against matched physical scans before making a grain accuracy claim.
