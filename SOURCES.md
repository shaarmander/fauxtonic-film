# Credits and source notes

The integrated Fauxtonic Film application is made available under GPL-3.0-or-later. The bundled portions retain their original author notices and applicable licenses. See COPYING and licenses/. The generated HTML includes license text in its information dialog.

## Local video files

* [Mediabunny 1.66.8](https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.8.tgz), Vanilagy and contributors, MPL-2.0. The browser bundle includes a tree-shaken build for local file reading, timing, conversion and output. Fauxtonic supplies all film processing. The information dialog includes the source URL and license.

## Film engines

* [Fotufilm](https://github.com/DhaliwalX/fotufilm-engine/tree/39cdc688ab6864daeb7b58e902384a100b2ef9de), © 2026 MUAStudio Inc. [Adapted film data](film_sim/exposure81.json) and the derived direct81 coefficients retain [CC BY-SA 4.0](licenses/Fotufilm-CC-BY-SA-4.0.txt). [SPECTRAL.md](SPECTRAL.md) documents the D65, observer, basis and stock inputs. [DYE-CLOUD.md](DYE-CLOUD.md) describes the independently implemented model based on Fotufilm's published C-41 treatment. No upstream engine executable or grain tile is embedded. The provenance table distinguishes 22 named stock matches, 13 sensitivity charts and nine proxies.
* The [enlarger](PRINT-MEDIA.md) uses [Endura Premier parameters](film_sim/print_media.json) extracted from Fotufilm under [Apache 2.0](licenses/Fotufilm-print-media-Apache-2.0.txt) and a separate digitization of Ilford’s Multigrade IV grade 2 curve. The model documentation links both technical sheets.
* [Grain reference data and exclusions](calibration/field/README.md) document Kodak F-4016, F-4043 and F-4017, the developer and aperture, the synthetic test strips and the independently published raw negatives reviewed. No external scan is included.

* [fgrain](https://github.com/GuyNguyen/fgrain/tree/48a133d4871f9b610ee9914843523b5fd45724a6), Guy Nguyen-Phuoc, MIT. Source modules in trace/src. Fauxtonic Film replaces Rayon scheduling with one worker, sorts intersections by depth before attenuation, adjusts the bounding box for rotated cubes, clips against octahedron faces, adds a geometry test and exposes a reference calibration API in lib.rs. The film presets provide model geometry only. The original CLI and image compositing pipeline are excluded.
* [Film-Sim](https://github.com/polnareff45/film-sim/tree/c9ccecd15586745bd4a10a702ff0f1d4ab6a7c67), Aditya Patel and Mayank, MIT. Unmodified config, stocks and spectral Python modules in film_sim/. build.py generates normalized absorption matrices and the scanner volume. The integrated GPU pipeline replaces upstream per-image processing.
* [Filmulator](https://github.com/CarVac/filmulator-gui/tree/57fbaec57555432d86d3aa632990cd8fa09114ad), Omer Mano and Carlo Vaccari, GPL-3.0-or-later. Fauxtonic Film adapts the development equations from filmulator-gui/core/develop.cpp (copyright 2013 Omer Mano and Carlo Vaccari) in web/pipeline.js. The numerical approximations and WebGL implementation are specific to this integration.
* [Halide Film Camera](https://github.com/xavier-joao/halide-film-camera/tree/9a046bf7d1cb882a96eb83def4070e4e6b7f4be0), João Xavier, MIT. web/halide.js is the original engine.js. The HTML build extracts selected GLSL functions and JS helpers. The exposure, developer, scanner, timing, interface, settings, import, export workflow and microscope controller are integrated in web/pipeline.js, web/traceWorker.js and web/app.js.

## Camera RAW

The independent RAW decoder in raw/ is [libraw-wasm-nothread](https://github.com/garbarok/libraw-wasm-nothread/tree/d03be9f0eb0efda42e807a87045b4ac18ad8ca98), npm 1.6.0-nothread.1, ISC wrapper by ybouane, contributors and Oscar Gallego Ruiz. The build adapts its ES module export for a local blob worker. The build adapter in `raw_bindings.py` checks the glue version and supplies equivalent synchronous Embind and Emval closures to run under the page’s strict content security policy. The original WASM is unmodified. The worker passes the decoder an in-memory file and returns demosaiced pixels. LibRaw 0.22.1 is included under LGPL-2.1. Little CMS 2.19.1 is MIT. These components may be replaced or rebuilt independently. Reverse engineering for debugging modifications to the library is permitted.

raw/wrapper-source.zip contains the wrapper source and build script. raw/LibRaw-0.22.1.zip includes the corresponding LibRaw source. raw/LittleCMS-2.19.1.zip contains the Little CMS library sources. Upstream full trees are [LibRaw](https://github.com/LibRaw/LibRaw/tree/0.22.1) and [Little CMS](https://github.com/mm2/Little-CMS/tree/lcms2.19.1).

To rebuild the decoder, extract the wrapper into a fresh separate build directory. Use the wrapper's pinned Emscripten 5.0.7 environment with Bash, autotools, Git, Make, Node and npm. Run `npm ci` and `bash compileLibraw.sh` there. This script checks out the library versions above, uses Emscripten ports for codecs and links libraw_wrapper.cpp. To use a modified LibRaw tree, substitute it for the LibRaw clone step inside the script. Copy dist/libraw.js and dist/libraw.wasm back into raw/ and rerun build.py. Its export adapter expects the wrapper's default ES module export. The included files are the published binaries.

The program includes image decoding software based in part on the work of the Independent JPEG Group. Rust crate versions are pinned in trace/Cargo.lock. Notices are reproduced in licenses/Rust-dependencies.txt.

## Built-in images

The [Falcon 9 v1.1 launch vehicle](https://science.nasa.gov/mission/dscovr/) carried the Deep Space Climate Observatory on flight F9-15 on February 11, 2015. The [SpaceX DSCOVR launch image](https://www.flickr.com/photos/spacexphotos/16511594820/in/photostream/) and [NASA Eileen Collins photograph](https://flic.kr/p/r9qvLn) are public-domain image samples from scikit-image. The step wedge and colour patches are generated in the page for visual checks and are not a measured calibration target.


## Studio artwork

The MobiCat Studios emblem in `web/mobicat.png` is the original 2048 × 2048 transparent artwork. All viewport sizes and the About dialog use this same asset. The browser icon in `web/mobicat-tab.svg` wraps it in a purple background with a white rim. `build.py` inlines the PNG in the tab icon to keep the offline file self-contained.

## Studio typography

The app follows [MobiCat Studios](https://mobicat.club/). The bundled [Barlow Condensed SemiBold](https://mobicat.club/projects-media/BarlowCondensed-SemiBold.ttf) and [DM Sans Regular](https://mobicat.club/projects-media/DMSans-Regular.ttf) are embedded for offline use. Each typeface is provided under the SIL Open Font License 1.1. See [Barlow](licenses/barlowcondensed-OFL.txt) and [DM Sans](licenses/dmsans-OFL.txt).

## Film guide

MobiCat Ink is an original display typeface based on the studio’s handwriting. The Fauxtonic and Film ligatures retain the pen paths of the signed words. Companion letterforms complete the Latin alphabet. Camera and film pictograms are original MobiCat artwork.

The Daylight 400 splash print, its magnified detail and the three guide prints in `web/*.webp` are generated from the same public-domain Falcon 9 DSCOVR photograph as the rocket sample using `guide_samples.py`. The camera bodies are original procedural illustrations. Sources for exposure controls are in the [camera table](README.md).
