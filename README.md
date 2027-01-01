# Fauxtonic Film by MobiCat Studios

**Convert DIGITAL into VIRTUAL film.** Fauxtonic Film simulates a persistent negative in your browser. Change the light, develop the emulsion, then zoom from the whole frame to the individual crystals that formed it.

[Open Fauxtonic Film](https://film.mobicat.club/) · [Standalone build](docs/index.html) · [Deployment and agent guide](AGENTS.md) · [Film stock guide](STOCKS.md) · [Engine credits](SOURCES.md)

## On a phone

The photo fills the space between the header and the tool strip. Tap **Fit** for the whole photograph or **Fill** for a closer view. Wide panoramas start fitted. Drag the center handle to compare, drag outside the handle to pan a zoomed photo, and pinch to change magnification. Your view does not crop the negative. Export defaults to the full photo in the film workflow.

Tap the film name to switch rolls. **Adjust** opens the controls below the image or beside it in landscape. **Develop** includes film age, **Scan** includes the negative and silver views, and **More** includes saving a negative, resetting and loading a recipe. Tap **Done** to hide the controls.

**Preview** is a quick read of the same developed negative. The selected Optical scan follows automatically after you stop adjusting. An optical export always runs the requested scanner, even if the quick preview is still visible.

## Start in a browser

Open the local copy of [docs/index.html](docs/index.html) in Chrome or Edge with hardware acceleration enabled. Processing happens locally. The application needs no account or installation. A desktop GPU with WebGL 2 and floating-point render targets is recommended.

Drag the line across the launch photograph to compare it with the optical scan of the Daylight 400 print. The inset marks a patch on the rocket and shows the original pixels beside a magnified scan of the same negative. Use the arrow keys, Home and End for keyboard control. The sweep stops on interaction and respects reduced motion.

[How it works](https://film.mobicat.club/#how-it-works) opens a scrollable HP5 Plus cutaway. Follow the rocket through seven material roles, development, fixing and a scan. The end plates are registered renderings from the ordinary preview negative. The drawings exaggerate the thinner coatings. Scroll with the wavefront and watch the circular loupe track a single grain through exposure, development and fixing. Its geometry and time samples come from a separate HP5 lab run at the marked point. The light paths, crystal facets and views between samples illustrate the process.

Press **Let's go** to choose film. Turn the 3D cartridge by dragging, use the arrows to switch, or search all 44 stocks. **Choose photo or video** opens a local file. **Try a sample** loads the rocket. **Films** reopens the turntable without losing your current photo. The cartridges use custom graphics to identify profiles. They share a 35 mm display model even for formats sold in other packaging.

The default importer sends a photo directly to the selected film. For historical recipes with an optional lens, use the studio link below. Saved negatives always keep their original exposure.

For video, choose MP4, MOV, WebM or MKV with a browser-supported codec. Play or scrub a silent preview, then **Export** to select a time range in seconds, output size (up to 1920 px long edge), scan mode and whether to keep the original audio. Playback follows processing speed. Exports use the source timing, full framing and a repeatable grain pattern per frame. Fast is the video default. Try a short trim before using Optical. The processed file stays in memory until saved. Export uses MP4/H.264 where supported, with WebM fallback. WebCodecs availability varies by browser and device. This path uses SDR canvas frames and does not preserve HDR or camera log metadata. Still and negative exports from video use the preview raster (up to 960 px on a phone or 1440 px on desktop).

Open **Film age** to adjust years of storage before exposure, temperature and internal relative humidity. Zero years preserves fresh stock. See [storage model](AGING.md) for assumptions and [layer roadmap](LAYERS.md) for what has yet to be simulated.

The file picker reads images directly on this device. The page embeds its fonts, 3D models, WASM decoders and samples. No photo, negative or recipe is submitted to a server. A browser requests the app page when visiting a hosted copy. The only file sent to a system share target is the exported scan you choose to share. [Roadmap](ROADMAP.md)

Pinch, scroll or use the zoom buttons to see the grains. Press **C** to compare or **0** to fit the frame. Use **Save negative** to keep the developed result or **Export** for an image.

## Two ways to scan a negative

**Optical** is the default for new negative prints and scans. It integrates transmitted light through the virtual aperture and over each detector pixel. **Fast** reads the same preview activation masks and remains available for quicker adjustments. Slides, Silver and Developer keep their existing readouts. A saved recipe keeps its scanner setting. Older recipes without this field open in Fast. See [scanner model and tests](SCANNER.md).

**Last preview steps** shows how the latest view was calculated. The scan bar counts completed tiles after the graphics device signals completion. File decoding and encoding use an indeterminate bar. The preview represents many grains with a single activation decision. The app automatically uses WebGPU on suitable hardware for larger Optical scans. Small crops and unsupported configurations use WebGL 2. Both paths integrate the same light transmission, aperture and detector. A change to print contrast or color can reuse the detector measurement. Look in **Last preview steps** for the backend and whether the detector reading was reused.

## Local research builds

The launch site and standard offline build exclude the experimental labs. For local research, run `python build.py --labs` and open `target/labs.html`. The following lab instructions apply only to this build. Keep research builds out of `docs/`.

### Portra 400 physics lab

Add `?lab=portra400` to the local research URL to open the sample. Press **Simulate detail** to run the marked 32 µm patch. With your own photo, select **Kodak Portra 400**, open the photo, then choose **Portra 400 physics lab** below Scanner. The result has three views. Tap **Dye clouds** to inspect the nearest simulated grain. Switch to **Negative** or **Positive** to inspect optical readouts. Save a PNG or a JSON report including layer measurements, energy and chemical budgets, device choices and elapsed time.

The [experimental Portra model](PORTRA.md) has 19 material layers, including nine sensitive coatings. It tracks grain exposure, developer transport and oxidation, dye formation, bleaching, fixing and washing. The stack is an estimate pending validation with measured film. The [GPU path](GPU.md) accelerates dye projection and optical readout. Light transport and chemistry run in CPU workers. **CPU only** is available for comparisons, and **Auto** falls back to the CPU for unsupported reference stages. The app itself requires WebGL 2.

Both labs show the current step, the processing device and active region. In whole-frame mode, each worker runs the same steps for its own tile. The bar estimates work from stage weights and tile counts. Simulated bath seconds refer to the chemistry. Elapsed time and the whole-frame estimate use the device clock. **Run details** keeps a list of the stages visited and any fallback reasons.

### HP5 physics lab

Add `?lab=hp5` to the local research URL and press **Simulate detail** to inspect the 32 µm field used by the walkthrough.

Select **Ilford HP5 Plus**, load a source image, and open **HP5 physics lab**. Pick a point and run **Simulate detail**. Tap the silver view for individual grain measurements, compare negative and positive scans, and save a PNG or a JSON report. The lab starts from the decoded linear image, including any import scaling, with the current storage, exposure and development settings. The preview's grain scale and print controls do not change the lab. Reopening a preview negative or choosing a studio lens disables the lab.

## Whole-frame processing

**Whole frame** runs the selected lab solver across the entire picture. It can take days. Try a small detail first. For recovery, check **Save finished tiles on this device** before starting. Reopen the same source with the same settings, seed, sampling and computation mode in the same browser and origin. Check the box again and run the job to resume. Closing the tab or stopping a run discards unfinished tiles. Saved tiles contain image data and stay in local IndexedDB until you delete them or the browser evicts them. Save the finished scan separately.

The [seven-role HP5 model](HP5.md) simulates three spectral bands, volumetric transport, exposure of individual grains, reaction and diffusion, fixing, washing and optical readout. Several coating and chemistry inputs are estimates. The simulator has yet to be calibrated against measured negatives.

## Film guide and sponsorship

Open **Film guide** from the film picker to compare three prints of the same launch photograph. The default build and offline copy contain no active campaign, advertising scripts or trackers. Operators can stage a [direct sponsor](SPONSORSHIP.md) for a separate hosted copy.

## Explore 44 film stocks

**Calibrated · Tone** opens the [neutral response measurements](calibration/README.md) in the picker for Portra 400 and HP5 Plus. Type **calibrated** in the film search to find both profiles. The badge covers the shape of the default Optical negative’s neutral response. Crystal dimensions, spacing and shape proportions remain estimates.

Open **Browse all** to search by stock, brand, process or speed. There are four original MobiCat profiles and 40 profiles inspired by Kodak, Fujifilm, CineStill, Harman, Ilford, Foma and Kentmere. Open **Stock details** to compare public manufacturer information with the model’s estimated grain populations and optical parameters. See the [stock guide](STOCKS.md) for the reference sheets and modeling limits.

Try a midtone in Portra 160 and Portra 800, a brightly lit edge in Vision3 500T and CineStill 800T, or a red subject in Ortho Plus and SFX 200. Auto metering gives each profile its reference exposure. To compare the same light level, choose the same manual exposure index for both stocks. Raising EI by one stop halves the exposure. **Coating variation** adjusts uneven sensitivity, fog and localized light scatter. Zero leaves the baseline gelatin and backing scatter in place.

For silver-based black-and-white stocks, try **Balanced**, **Fine grain** or **High acutance**. These vary spatial inhibition and developer exchange while keeping the exposed sites fixed. XP2 uses a monochrome dye model. A slide profile replaces the negative view with a positive transparency on clear support. Exposure settings and time refer to a virtual darkroom. They cannot be used to process real film.

## Optional studio optics

Open [the studio](https://film.mobicat.club/?studio=1) or append `?studio=1` to the local URL to access these experiments.

**No lens** sends the photo straight to the emulsion. To add optics, select **Standard 50 mm**, **Portrait 85 mm** or **Wide 35 mm** in the Lens row. These are illustrative spherical triplets. Their names give 35 mm equivalent focal lengths. Each design scales with the selected film format and keeps the existing composition. A flat photograph supplies no scene depth, so changing focus affects the whole image.

1. Zoom in on a bright edge near a corner. Compare f/2.8, f/5.6 and f/16. The meter compensates for changes in aperture area, so use Exposure to adjust brightness.
2. Try **Focus offset** at +150 µm to move the film away from the rear element. A negative value moves it closer. **Dispersion** controls how differently the glass bends different colors. **Surface scatter** controls stray light from imperfect surfaces. Both are relative to the model at 100%.
3. The diagram shows four rays passing through the modeled glass surfaces. **Pupil** is the entrance diameter for this film format. **Transmission** estimates how much on-axis light passes through the glass. Open **Optical details** to compare the center and edge at the same scale. Each dot represents a weighted sample of the red, green or blue spot. A smaller RMS radius preserves finer detail. The spot calculation excludes the broad scatter veil.
4. **Reset lens** keeps the selected lens and returns its controls to f/5.6, zero offset and 100% dispersion and scatter. Switch to **No lens** to bypass it without losing the adjustments. Changing lens settings re-exposes the frame. Zooming into a saved negative reads the effects already recorded on film.

## Camera RAW

Choose a compatible RAW from the film picker, drop a file into the editor, or press **Open**. LibRaw demosaics on your device in a temporary worker. Camera white balance and 16-bit linear RGB feed the exposure meter. In the split view the left side shows the developed digital input. The right side shows its virtual film print.

The import and PNG export tests cover Sony ARW, Nikon NEF, Canon CR2 including sRAW, Kodak KDC, and both Bayer and lossy DNG samples. Compatibility depends on the camera and compression. A Sigma SD9 X3F sample failed. Try an uncompressed DNG when a RAW cannot be opened.

Large files can use a reduced decode to limit peak memory. A **RAW · reduced** label identifies that path. **Resampled** identifies reduced comparison images. Phone input is capped at 8 megapixels and 4096 pixels on the long edge. Desktop input is capped at 36 megapixels and 8192 pixels on the long edge, subject to GPU limits.

## See the same grains at every scale

1. Open a photo, drag a file onto the page or choose a sample. JPEG, PNG, WebP and compatible RAW files are supported. RAW uses the camera white balance, demosaicing and metering.
2. Select your stock. The format changes the physical length mapped to the frame while preserving the input aspect ratio. The grain scale setting changes site spacing, threshold variation and dye spread. Reseed chooses a new pattern.
3. Adjust exposure, warmth and halation. In Developer, dark regions have consumed more developer. The step wedge is a useful test of time, agitation and lateral diffusion. These are illustrative settings, not instructions for processing real film.
4. Pinch or scroll to zoom around the pointer, drag to pan and press 0 to fit. Switch to Silver to see projected metal deposits before bleaching. Use the layer menu over the photograph to inspect a single emulsion. Print and Negative show the corresponding dye clouds on colour stocks.
5. Choose **Compare** or press **C** to move between the original on the left and the film on the right. Drag the divider or focus it and use the arrow keys. Home shows the film and End shows the original. Hold Space to check the original temporarily. Pinch or scroll to zoom until you see the input pixels beside individual grains. Drag away from the divider to pan. Reopened negatives show their embedded preview for comparison. This preview can reveal the original scene even though the full source file is absent.
6. Save negative downloads the entire developed frame as a .silver file, including when you are zoomed in. Reopen it with Open or drag it into the app. Lens, exposure and chemistry are locked on a saved negative. You can adjust print controls and rescan it indefinitely. To redevelop, open the source photo and load your saved recipe. A recipe stores only the controls and seed. Save before closing the page or switching photos.
7. **Export** saves the selected film view without the divider or original. Choose **Entire negative** or **Visible area**. Zooming in defaults to the visible area. For larger photos, touch devices default to 2,560 pixels on the long edge for a full scan. Change **Resolution** to choose another size. Dimensions up to 8,192 pixels on the long side and 36 MP depend on GPU memory. TIFF stores displayed tones in 32-bit RGB containers with half-float GPU intermediates.
8. On a phone, choose PNG. On supported secure pages, tap **Save or share**, then choose **Save Image** or a photos app from the system menu. The exact options depend on your device. **Download image** also works for PNG and TIFF on phones and computers.

To reduce memory use, devices with a coarse primary pointer, such as most phones, limit the scan input and quick sharing to 8 MP and 4,096 pixels on the long edge. **Resampled** identifies a reduced input on the left. Larger exports are available as downloads when memory permits. The input limit never resizes a saved negative or changes its stored crystals.

## What is persistent

The program assigns 16 individual crystal sites to each cell of each emulsion. An address consists of cell coordinates, layer and local index. A seeded integer permutation determines the permanent ID and subcell position. Other integer hashes derive depth, orientation, footprint and the activation threshold. The solver evaluates the interpolated light field at each site once per exposure. Its activation probability comes from fgrain calibration using a class-specific photon threshold on brand-inspired stocks. The resulting bit is stored in an integer texture. Exposure and stock changes re-expose the frame. Development controls recompute growth using the existing bits. Print controls and scanner movement do neither.

Three 16-bit words hold the RGB-sensitive masks, with a fourth reserved word. Monochrome replicates the same mask across channels. The developer solves a common bath and three growth radii over 2 × 2 groups of cells. At wide scales the scanner uses a pyramid of the summed optical mass in these cells. As the aperture narrows it evaluates each active site in the local neighbourhood and projects overlapping silver and dye footprints. Each footprint is normalized to the same mass counted at wide scales. For the additional stocks, that mass varies with grain area and yield. This approximation discards subcell positions in the wide view. The fine view reconstructs those positions from the fixed addresses. No scanner pass draws new activation noise.

A 35 mm Daylight 400 exposure of the Falcon 9 sample contains 472,227,840 crystal sites and saves to about 119 MB. The simulation caps the long side at 5,120 cells, so the sites represent a coarser population than many real emulsions, especially for larger film formats. The input light field is a continuous interpolation of the digital source, limited to 36 MP and 8192 pixels per side. Enlarging the negative reveals its own structure. It cannot recover scene detail missing from the input.

## Storage

The little-endian SILVER2 file starts with a 4096-byte header containing the signature, newline, UTF-8 JSON metadata and zero padding. Array blocks follow in order.

- RGBA unsigned 16-bit site masks at nx × ny. RGB holds the original activation bits. For new T-Max 100, T-Max 400 and Tri-X 400 negatives, alpha holds the silver yield multiplier in units of 1/4096. A zero multiplier field means unity, including on older negatives.
- RGBA float32 development state at half the cell width and height
- RGBA8 source comparison preview at up to 1600 pixels on the long side
- 1024 × 4 float32 paper calibration table

The header records the generation parameters, source dimensions, name and CRC32 of each array. New saves and recipes include a stable stock ID, emulsion version, lens version and lens controls. Original four-stock files still open. Files saved before lens support default to No lens. The decoder checks these blocks and rebuilds the optical mass pyramid without exposing or developing again. Grain geometry is encoded by the versioned seed and fixed coordinates. Keep this version of Fauxtonic Film with negatives you want to archive.

## Physical model and limits

[Performance and response tables](RESPONSE.md) explains the build, timing method, validation checks and remaining compute costs.

* Film-Sim supplies band absorption and reflection matrices and the 85-sample spectral scanner model, from 360 through 780 nm in 5 nm steps. The build computes 33³ optical-density tables for a 5500 K scanner through dyes on masked and clear supports. Three input bands approximate the scene spectrum.
* [All 44 exposure profiles](SPECTRAL.md) integrate 81 sensitivity samples into a daylight exposure matrix during the build. Twenty-two use a named library profile, 13 use digitized charts and nine borrow a related stock’s response. The stock details show which applies. RGB inputs cannot determine a unique original spectrum. The [Portra 400 dye model](DYE-CLOUD.md) deposits oxidized developer around the stored sites and limits local dye formation by available coupler. These assumptions apply to new exposures. Older recipes and negatives retain their original response.
* [Grain measurements](calibration/field/README.md) compare three Kodak black-and-white films with published diffuse RMS granularity at one density and aperture. Each modeled site still represents a packet of crystals. We fit silver yield and projection parameters to limit excess packet variation. A match here does not establish the distribution of individual crystals or agreement across the exposure range.
* For negatives, choose **Adjust → Print → Print medium** on a phone, or **Print medium** in the desktop Print section. The standard print remains the default. [The enlarger](PRINT-MEDIA.md) offers Endura Premier paper for color and Multigrade IV RC at grade 2 for monochrome. Adjust print exposure or the color filtration without re-exposing the negative. Photographic paper has its own fixed characteristic curve. Reversal film uses its own positive view.
* fgrain runs in WebAssembly during packaging. It traces 46,080 packets through a 24 µm square reference patch. The original four profiles share per-habit, area-weighted four-hit calibration curves. The additional profiles each use their own mixed patch with three capture histograms, different nominal diameters and a bounded spread in log diameter. The coarse, medium and fine classes use three-, four- and five-hit activation models. Metering normalizes the mixed response at middle grey. Simulated sites in the full frame sample these probabilities. The 3D paths are traced in the reference patch only.
* Each modeled site samples an incoming ray with a displacement based on layer, depth and a fixed random direction. A coating field and a sparse tail of higher-scatter sites also affect sensitivity and fog. These are estimates of optical effects. The model does not identify particular contaminants or reconstruct chemical formulations. See the [Kodak technical overview](https://www.kodak.com/content/products-brochures/Film/kodak-essential-reference-guide-for-filmmakers.pdf#page=32) for background on real emulsion layers.
* Halide Film Camera supplies the GPU hash, resampling, meter, blur and TIFF helpers. Backing combines Film-Sim base scatter with Halide's wide support blur. The stored masks replace the former per-scan random draw.
* The Filmulator development step is adapted to GLSL. Radius grows with local developer and remaining salt. The three layers share developer depleted by the active population and squared radius times radial increment. Ten iterations use an eight-direction diffusion stencil and exchange with a uniform reservoir. The additional profiles vary the growth rate, depletion and local inhibition. The color model approximates competition between adjacent dye-forming layers. This simplifies the upstream diffusion and mixing equations.
* Projected metal uses a faceted silhouette and dye uses a smooth radial distribution. The print inverts the scanner response using a fixed neutral wedge and crosstalk correction. The presets are illustrative and lack laboratory sensitometry. The microscope is a diagrammatic projection, while the scanner also integrates optical density, overlapping footprints and the aperture.


## Deploy or rebuild

Serve the contents of **docs/** from any static web server. The checked-in build is self-contained. For a local preview run the following command, then visit [localhost](http://127.0.0.1:8000/).

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory docs
```

See [AGENTS.md](AGENTS.md) for exact deployment, clean build, and verification steps. [SOURCES.md](SOURCES.md) lists the pinned upstream projects, decoder source and notices. The software is available under [GPL-3.0-or-later](COPYING), without warranty. Third-party components and samples retain their respective terms.
