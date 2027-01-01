# Reference rendering on GPU and CPU

The reference lab uses local WebGL 2 for two numerical stages. The ordinary interactive preview has a separate rendering path. No photos, grain records or intermediate textures leave the browser.

| Step | Portra 400 | HP5 Plus |
| --- | --- | --- |
| Grain placement, light transport, latent image and development | CPU worker | CPU worker |
| Projection | GPU accumulation of developed dye clouds and RGB transmission, with CPU fallback | CPU worker integrates extinction through retained silver |
| Diffraction and detector area | GPU or CPU, 650/550/450 nm | GPU or CPU, 550 nm |

## How the projected image is formed

Each developed Portra cloud carries its center in film micrometres, radius `R`, dye record and integrated decadic density `m` in OD · µm². The model assumes a finite biweight profile. Its contribution at distance `r` is

```
D(r) = 3 m / (π R²) · max(0, 1 − r² / R²)²
```

The integral over the plane equals `m`. Both paths keep the original cloud positions and include contributions from outside the selected crop. They sample each source cell at the four quadrant centers. The GPU draws a conservative quad for each cloud and adds overlapping densities into a 32-bit float buffer. At every subpoint, each scanner band's total density is its base density plus the weighted sum of the cyan, magenta and yellow densities. The three weights for each dye are stored as a column in `stats.direct`.

Each band transmits `10^(−D)`. The detector receives the arithmetic mean of the four **transmissions**. The separate dye inspection image stores mean CMY density. Applying the exponential to that mean would give a different answer. The four samples approximate a continuous integral. Finer source spacing improves accuracy for small clouds.

The detector uses the same finite-source and finite-detector quadrature as [the physical scanner](web/physical-scanner.js). The square pupil gives two separable sinc² passes at working f/16. Each axis retains five zeros of the diffraction pattern on either side and normalizes by retained energy. A patch edge reflects the film. Whole-frame tiles crop away a physical guard after integration. The coefficient table depends only on geometry and wavelengths. One small table can be reused across tiles.

This is a numerical implementation of the research model in [PORTRA.md](PORTRA.md). Matching the CPU checks implementation consistency. It does not validate the emulsion coefficients or cloud shape against physical negatives.

## Integration

Load `web/reference-gpu.js` after `web/physical-scanner.js`. Use the same callbacks and abort signal for both stages.

```js
const opts = { backend: 'auto', signal, onProgress };
const developed = await Portra.render({ ...args, deferProjection: true }, { signal });
const projected = await ReferenceGPU.project(developed, opts);
const optical = await ReferenceGPU.scan(projected, outputSize, opts);
```

Pass an HP5 result directly to `scan`. Both methods report the actual backend and a fallback reason when relevant. Events provide a stage, an estimated fraction of the work, and counters where available. Cancellation throws `AbortError` and releases temporary buffers. The GL queue admits one patch at a time to bound memory while CPU chemistry workers continue in parallel.

* `auto` tries WebGL 2 with `EXT_color_buffer_float`. Dye projection also requires `EXT_float_blend`. Unsupported or failed stages rerun on the CPU using the same sample positions and physical equations. The next stage can still use the GPU.
* `cpu` uses JavaScript loops and double-precision detector weights with Float32 image buffers.
* `gpu` requires the WebGL path and reports an error on failure. It is useful for regression testing. WebGL can itself be software-rendered depending on the browser.

WebGL uses 32-bit floats for shader arithmetic and accumulation. Small differences in the last digits, especially near support boundaries, are expected. Reusing a result across devices does not guarantee bit-identical pixels.

## Checks

Run `python -B test_reference_gpu.py` for isolated sources or `python -B test_reference_gpu.py docs/index.html` for a built app. Chrome must support both extensions for the strict GPU tests. The suite checks developed Portra and HP5 patches, dye mass including a half-clipped cloud, spectral impulse energy, overlapping dye absorption, four concurrent requests, cancellation, CPU fallback and offline operation.

The benchmark times just projection and detector integration on 480,000 synthetic clouds in a 256 µm patch with 1,024 × 1,024 source cells and a 512 × 512 detector. Photon tracing and chemistry are excluded. Run it locally to measure the current machine. Browser load, GPU driver, buffer transfer and patch dimensions can dominate small jobs.
