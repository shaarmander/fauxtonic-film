# Fauxtonic Film by MobiCat Studios

Turn a digital photograph into a persistent virtual film negative. Change the light, develop the emulsion, then zoom from the whole frame to the individual crystals that formed it.

**[Download the free offline app](https://github.com/shaarmander/fauxtonic-film/releases/latest/download/Fauxtonic-Film.html)** · [Deployment and agent guide](AGENTS.md) · [Engine credits](SOURCES.md)

## Start in a browser

Open the downloaded HTML file in Chrome or Edge with hardware acceleration enabled. You can also download this repository as a ZIP, extract it, and open [docs/index.html](docs/index.html). Processing happens locally. The application needs no account or installation. A desktop GPU with WebGL 2 and floating-point render targets is recommended.

Try the built-in photograph first. Press **G** for grain zoom, **M** to inspect a crystal, **C** to compare, and **0** to return to the full frame. Use **Save negative** to keep the developed result or **Export** for an image.

## See the same grains at every scale

1. Open a photo, drag a file onto the page or choose a sample. JPEG, PNG, WebP and compatible RAW files are supported. RAW uses the camera white balance, demosaicing and metering.
2. Choose Daylight 400, Fine 100, Night 800T or Silver 400. The format changes the physical length mapped to the frame while preserving the input aspect ratio. The grain scale setting changes site spacing, threshold variation and dye spread. Reseed chooses a new pattern.
3. Adjust exposure, warmth and halation. In Developer, dark regions have consumed more developer. The step wedge is a useful test of time, agitation and lateral diffusion. These are illustrative settings, not instructions for processing real film.
4. Click Grain zoom or press G to see the current centre at grain scale. Scroll to zoom around the pointer, drag to pan and press 0 to fit. Switch to Silver to see projected metal deposits before bleaching. Use the layer menu over the photograph to inspect a single emulsion. Print and Negative show the corresponding dye clouds on colour stocks.
5. Click Microscope or press M and click on the image. Change the light-sensitive layer and inspect a grain's ID by moving the pointer over it. The far right of the focus slider shows all depths. Other positions show a 2 µm slice. Counts refer to all depths within the selected layer. Zoom to silver centres the scanner on this area and selects the same layer, projected through its full depth. Neighbouring grains can overlap the patch edges.
6. Hold Space for the reference preview or press C and drag the comparison divider. A saved negative contains this preview, so it can reveal the original scene. It does not contain the full source file.
7. Save negative downloads the entire developed frame as a .silver file, including when you are zoomed in. Reopen it with Open or drag it into the app. Exposure and chemistry are locked on a saved negative. You can adjust print controls and rescan it indefinitely. To redevelop, open the source photo and load your saved recipe. A recipe stores only the controls and seed. Save before closing the page or switching photos.
8. Export saves a PNG or float TIFF scan. Choose Entire negative or Visible area. The default when zoomed in is the visible area. Dimensions up to 8192 pixels on the long side and 36 MP depend on GPU memory. Output dimensions change scan sampling, never crystal identities. TIFF stores displayed tones in 32-bit RGB containers with half-float GPU intermediates. Large scans can use substantial memory.

## What is persistent

The program assigns 16 individual crystal sites to each cell of each emulsion. An address consists of cell coordinates, layer and local index. A seeded integer permutation determines the permanent ID and subcell position. Other integer hashes derive depth, orientation, footprint and the activation threshold. The solver evaluates the interpolated light field at each site once per exposure. Its four-hit probability comes from fgrain calibration. The resulting bit is stored in an integer texture. Exposure and stock changes re-expose the frame. Development controls recompute growth using the existing bits. Print controls and scanner movement do neither.

Three 16-bit words hold the RGB-sensitive masks, with a fourth reserved word. Monochrome replicates the same mask across channels. The developer solves a common bath and three growth radii over 2 × 2 groups of cells. At wide scales the scanner uses a pyramid of the summed optical mass in these cells. As the aperture narrows it evaluates each active site in the local neighbourhood and projects overlapping silver and dye footprints. Each footprint is normalized to the same mass counted at wide scales. This approximation discards subcell positions in the wide view. The fine view reconstructs those positions from the fixed addresses. No scanner pass draws new activation noise. The microscope reads those same activation words and growth values directly.

A 35 mm Daylight 400 exposure of Blue hour contains 472,227,840 crystal sites and saves to about 119 MB. The simulation caps the long side at 5,120 cells, so the sites represent a coarser population than many real emulsions, especially for larger film formats. The input light field is a continuous interpolation of the digital source, limited to 36 MP and 8192 pixels per side. Enlarging the negative reveals its own structure. It cannot recover scene detail missing from the input.

## Storage

The little-endian SILVER2 file starts with a 4096-byte header containing the signature, newline, UTF-8 JSON metadata and zero padding. Array blocks follow in order.

- RGBA unsigned 16-bit site masks at nx × ny, including the reserved channel
- RGBA float32 development state at half the cell width and height
- RGBA8 source comparison preview at up to 1600 pixels on the long side
- 1024 × 4 float32 paper calibration table

The header records the generation parameters, source dimensions, name and CRC32 of each array. The decoder checks these blocks and rebuilds the optical mass pyramid without exposing or developing again. Grain geometry is encoded by the versioned seed and fixed coordinates. Keep this version of Fauxtonic Film with negatives you want to archive.

## Physical model and limits

* Film-Sim supplies band absorption and reflection matrices and the 85-sample spectral scanner model, from 360 through 780 nm in 5 nm steps. The build computes a 33³ optical-density table for a 5500 K scanner through the orange mask and dyes. Three input bands approximate the scene spectrum.
* fgrain runs in WebAssembly. It traces 46,080 packets through a 24 µm square reference emulsion per crystal habit. The measured area-weighted absorption histogram determines the four-hit activation curve over five speed classes. Full-frame crystals use this probability law and stratified thresholds, without independently tracing the photon paths through every interacting grain. Depth in the full frame controls the projected orientation and microscope section. It does not drive a full 3D scattering calculation.
* Halide Film Camera supplies the GPU hash, resampling, meter, blur and TIFF helpers. Backing combines Film-Sim base scatter with Halide's wide support blur. The stored masks replace the former per-scan random draw.
* The Filmulator development step is adapted to GLSL. Radius grows with local developer and remaining salt. The three layers share developer depleted by the active population and squared radius times radial increment. Ten iterations use an eight-direction diffusion stencil and exchange with a uniform reservoir. This simplifies the upstream diffusion and mixing equations.
* Projected metal uses a faceted silhouette and dye uses a smooth radial distribution. The print inverts the scanner response using a fixed neutral wedge and crosstalk correction. The presets are illustrative and lack laboratory sensitometry. The microscope is a diagrammatic projection, while the scanner also integrates optical density, overlapping footprints and the aperture.


## Deploy or rebuild

Serve the contents of **docs/** from any static web server. The checked-in build is self-contained. For a local preview run the following command, then visit [localhost](http://127.0.0.1:8000/).

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory docs
```

See [AGENTS.md](AGENTS.md) for exact deployment, clean build, and verification steps. [SOURCES.md](SOURCES.md) lists the pinned upstream projects, decoder source and notices. The software is available under [GPL-3.0-or-later](COPYING), without warranty. Third-party components and samples retain their respective terms.
