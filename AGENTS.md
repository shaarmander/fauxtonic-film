# Fauxtonic Film

This is a static, offline-capable WebGL 2 app. Run commands from the repository root.

## Use or deploy the current build

- Open `docs/index.html` directly in a recent Chrome or Edge with GPU acceleration. The file contains the worker code, WASM modules, samples and spectral data.
- For local HTTP preview run `python -m http.server 8000 --bind 127.0.0.1 --directory docs` and open http://127.0.0.1:8000/.
- To deploy, serve **only the contents of docs/** from the target path as static files. Set the publish directory to `docs` and leave the build command empty. Serve `index.html` as UTF-8 HTML. The bundle supports a subdirectory and needs no backend, environment variables, remote APIs or database.
- The public repository contains the app and its source. GitHub Pages is off. The live app is hosted separately at https://film.mobicat.club/.
- A host that adds a restrictive content security policy can block the inline JavaScript, inline styles, WebAssembly, blob workers or data images. Test the deployed page with browser developer tools. Leave the in-page policy intact.
- Verify the URL returns HTML, the rocket comparison and magnified detail appear, and **Let's go** opens the film picker. Select a stock and click **Try a sample**. Check that the negative develops and the split view appears. Pinch or scroll to zoom, try both scanner modes, export a PNG and save and reopen a negative. If the app cannot make a floating-point framebuffer, check browser GPU acceleration, WebGL 2 and EXT_color_buffer_float.

## Local video

Use `python -B test_video.py` with Chrome, Playwright, ffmpeg (or imageio-ffmpeg) and ffprobe. The checked-in web/media.min.js needs no install. To regenerate it from the repository root in PowerShell, run

```powershell
npm install --prefix target/clipdeps --no-fund --no-audit --ignore-scripts mediabunny@1.66.8 esbuild@0.25.12
Copy-Item -LiteralPath web/media-entry.js -Destination target/clipdeps/entry.js
& 'target/clipdeps/node_modules/.bin/esbuild.cmd' target/clipdeps/entry.js --bundle --minify --target=es2022 --format=iife --global-name=FilmMedia --legal-comments=inline --outfile=web/media.min.js
python -B build.py
```

Keep the corresponding source URL, copyright and MPL in licenses/ and SOURCES.md.

## Hosting and film controls

The checked-in Cloudflare configuration is for the MobiCat deployment at `film.mobicat.club`. In an authorized MobiCat account, run `npx wrangler deploy --dry-run` and then `npx wrangler deploy` from the repository root. For a different account, choose your own Worker name and hostname, or simply publish `docs/` with your static web host. No upload handler or server code is needed. Disable host-injected tracking and script rewrites.

Keep `docs/_headers` with the Cloudflare deployment. It prevents automatic script injection and sets the same CSP as the standalone file. Verify the homepage returns the exact bundled HTML and that loading a photo makes no further HTTP requests.

The root opens the splash in `web/splash.html`, `web/splash.js` and `web/splash.css`. Add `?studio=1` for a direct link to the unrestricted darkroom and built-in sample. The interactive cartridge and label art live in `web/film-model.js`. Edit `web/films.js`, `web/films.html` and `web/films.css` for the picker. Keep direct input and storage tests in [test_films.py](test_films.py) in sync. See [aging](AGING.md) and [the layer plan](LAYERS.md).

The two approved neutral curves are described in [calibration/README.md](calibration/README.md). After changes to the simulation or its numerical inputs, remeasure the response before retaining an approval. The #calibration page in web/results.* reads the same approved records as the picker and exports only synthetic strip measurements. Test the published URL with python test_results.py https://film.mobicat.club/.

## Modify and test

- Edit the template in `web/index.html`, styles in `web/style.css`, interaction in `web/app.js`, lens prescriptions and ray tracing in `web/lens.js`, GPU passes in `web/pipeline.js`, calibration in `trace/src` and stock inputs in `film_sim`. The generated HTML is overwritten during a build. Provenance and decoder rebuild instructions are in [SOURCES.md](SOURCES.md).
- For a clean build use Python 3.11 or 3.12, Node.js 20 or newer, Rust stable with the 2024 edition, Cargo, rustup, and an installed Chrome for smoke tests. Activate a Python virtual environment. Dependencies are needed only for development.

```sh
python -m pip install -r requirements-test.txt
rustup target add wasm32-unknown-unknown
cargo test --locked --manifest-path trace/Cargo.toml
python build.py --rust
python smoke.py docs/index.html
python test_stocks.py docs/index.html
python calibration/measure.py
python test_spectral_bake.py
python test_print_bake.py
python test_enlarger.py
python calibration/field/measure.py --verify
python test_response.py
python test_dye_cloud.py --gauges
python test_tone.py docs/index.html
python test_results.py
python test_lenses.py docs/index.html
python test_lens_ui.py docs/index.html
python test_compare.py docs/index.html
python test_mobile.py
python test_splash.py docs/index.html
python test_scanner.py docs/index.html
python test_optical.py docs/index.html
python build.py --labs
python test_hp5.py target/labs.html
python test_scanner.py target/labs.html
python test_lab.py --frame
python test_portra.py target/labs.html
python test_reference_gpu.py target/labs.html
python test_color_lab.py --frame
python test_tour.py
python test_raw.py docs/index.html
python test_films.py docs/index.html
python test_sponsor.py
```

- The build runs the original WebAssembly tracer via Node and caches its stock responses by content digest under target/. The release embeds the compressed tables and requires a browser with DecompressionStream. Run `python test_response.py docs/index.html target/previous.html` to compare v1 scans with a pre-upgrade build. Run `python benchmark_response.py docs/index.html` when the GPU is idle to measure Portra exposure, development and readout.
- Commit the regenerated `docs/index.html` with changes to the app. If only documentation changed, the existing bundle is sufficient. The test runs offline after opening the file. It checks exposure, persistence, zoom overlap, microscopic projection, controls, TIFF and PNG export and image import. To include a local RAW test, add its path after `docs/index.html`.
- Keep `SILVER2`, the `.silver` extension, recipe version key and deterministic site addresses compatible. A saved negative contains the original preview and file name. Keep user photographs, negatives, temporary exports and build caches out of version control.
- Include the source, license and upstream notices when redistributing. See [COPYING](COPYING) and [SOURCES.md](SOURCES.md).



## Guide and sponsor builds

Use `python build.py --labs` followed by `python guide_samples.py` to regenerate the three guide scans, the launch print and its grain detail. The inset reads its source pixel rectangle from `data-region` in `web/splash.html`. After changing that rectangle, build once to update the region, regenerate the scans and rebuild to embed the result. Keep `docs/` and offline releases clean. [Direct sponsorship](SPONSORSHIP.md) uses separate staging and a time-limited, exact-origin configuration.

## Phone layout and startup

The single-file release mounts the comparison as soon as its images are parsed. The main app follows and the guide plates, portrait and RAW decoder arrive in later inline scripts. No secondary fetch is needed. After changing web/mobicat.png or regenerating the launch print, run `python pack_images.py` before `python build.py` to refresh the small WebP renditions. The comparison crop and source images used for actual negatives remain at their original resolution. The mobile drawer in web/mobile.js moves existing controls between containers and restores them on resize. Use `python test_mobile.py` to check the staged reader, controls, orientation and output framing.

## Comparison and phone export

The browser tests run offline with the bundled Content Security Policy enabled. Use `browser_checks.wait_for_state` to poll app state from Playwright. The comparison test checks mouse and keyboard control, two-finger zoom, panning, source pixel boundaries, downloads and a simulated native share sheet. To check the real share menu on a phone, serve over HTTPS and allow Web Share. Choose **Export**, PNG and **Save or share**. Check **Download image** on devices without file sharing. Only the selected scan belongs in the exported file.

## RAW validation

Run `python test_raw.py docs/index.html` for a generated Bayer DNG ramp and corrupt-file recovery. Append paths to local camera originals to check full import, comparison and export on desktop and a touch viewport. The test also accepts the deployed HTTPS URL in place of the HTML filename. The browser goes offline before choosing files. Keep camera samples outside the repository. A decoder update needs a review of the pinned Emscripten glue in `raw_bindings.py`.

## Film library

Add brand-inspired profiles to `film_sim/catalog.py` and record the primary reference, any explicitly reported measurements, and the inference used in [STOCKS.md](STOCKS.md). Keep original indices and identifiers stable. Generate the bundle with `python build.py --rust` when changing the Rust calibration ABI. `test_stocks.py` runs the full stock list on one exposure wedge, compares the CPU and GPU mass of a sample cell, and checks controls, picker navigation, reopening and geometry. It runs offline in Chrome.


## Optical scanner, reference labs and walkthrough

The splash and walkthrough headings use the embedded MobiCat Ink font. The pixel lettering and unrolling film strip use inline SVG in `web/splash.html`. To refresh the photo comparison or walkthrough plates, run `python build.py --labs`, then `python guide_samples.py` and `python build.py`. The `#how-it-works` route in `web/how.*` drives the projected stack and light front in `web/tour-art.js`. The guide generator runs `guide_loupe.js` on the bundled sample to refresh `web/loupe.json`. It records a small HP5 field around one exposed grain, with silver conversion and fixing curves for the corresponding chemical control volumes. The particle paths, facets and interface drawings are explanatory.

The release has Fast and Optical. The experimental solvers, controls and sample routes are only included in the local build created by `python build.py --labs` at `target/labs.html`. Keep this file outside the deploy directory. Read HP5.md, PORTRA.md, GPU.md and SCANNER.md before changing the physical constants. The two local research sample routes are `?lab=hp5` and `?lab=portra400`. The stages in web/bench.js are driven by worker events and detector progress. Keep their explanations synchronized with web/hp5.js, web/portra.js and web/reference-gpu.js. The whole-frame runner lives in `web/frame.js`. Bump its checkpoint schema version or the affected solver version after changes that affect numerical output. The optional `--frame` test runs several real tiles and verifies local resumption in an isolated browser profile. It never starts a full production-size job.
