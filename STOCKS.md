# Film stock guide

Fauxtonic offers four original profiles and 40 independent interpretations of commercial films. The links below lead to manufacturer literature. They describe the reference films, including some historical versions. Manufacturers have neither supplied these profiles nor endorsed the app.

## Calibrated tone

The Portra 400 and HP5 Plus profiles use digitized manufacturer curves to correct neutral exposure response. Tap the green label on either 3D cartridge screen to see the reference and withheld measurements. The [test method and limitations](calibration/README.md) explain how we obtain those results. The label does not apply to grain distributions.

## First comparisons to try

Keep the same scene, format, seed and exposure settings. Use a neutral print grade so that differences in the film profiles are easier to see.

| Compare | What to inspect |
|---|---|
| Portra 160, 400 and 800 | Zoom into a slightly defocused midtone to compare texture at three speeds. |
| T-Max 400 and Tri-X 400 | At equal nominal speed, look at how grain size, population balance and contrast change. |
| Vision3 500T and CineStill 800T | Compare a small, bright lamp against dark surroundings. The 800T model returns more light through the emulsion. |
| Ortho Plus and SFX 200 | Compare red flowers against green foliage. Ortho suppresses the red record. SFX emphasizes it. RGB input contains no independent infrared measurement. |
| HP5 Plus and XP2 Super | Compare the shape of projected metallic silver with a smoother monochrome dye image. |
| Provia 100F and Velvia 100 | Compare foliage, sky and skin with similar grain ratings and different color rendering. |

## How to read the numbers

**ISO and EI** describe speed and the exposure index used for metering. Some films have several useful ratings. [Delta 3200](https://www.ilfordphoto.com/amfile/file/download/file/1913/product/683/) has a measured daylight speed of ISO 1000 and a recommended setting of EI 3200. [Double-X](https://www.kodak.com/content/products-brochures/motion-picture/EASTMAN-DOUBLE-X-technical-information.pdf) uses EI 250 in daylight and EI 200 under tungsten. Its profile uses daylight as the reference.

**RMS granularity** measures variation in the optical density of processed film over a specified aperture. Kodak's [T-Max 100](https://www.kodakprofessional.com/sites/default/files/wysiwyg/pro/resources/f4016_TMax_100.pdf), [T-Max 400](https://kodakprofessional.com/sites/default/files/wysiwyg/pro/resources/f4043_TMax_400.pdf) and [Tri-X 400](https://kodakprofessional.com/sites/default/files/wysiwyg/film/f4017_trix_320400.pdf) data sheets specify a 48 µm aperture at a net diffuse density of 1.0. Foma quotes its values for a particular developer and contrast. The aperture averages many overlapping features, so a given RMS value can come from several different crystal populations.

**Print Grain Index** measures perceived grain in a print. The Portra entries compare 4 × 6 inch prints from 24 × 36 mm negatives at the same enlargement. Their index values guide the relative order of the three profiles. They use a different scale from RMS. See [Kodak E-4051, page 3](https://kodakprofessional.com/sites/default/files/wysiwyg/pro/resources/e4051_Portra_160.pdf#page=3).

## How the model uses those references

The source of the profiles is [film_sim/catalog.py](film_sim/catalog.py). Only the reference names, ratings, process labels and published findings in the table below come from manufacturers. The appearance descriptions refer to the app. All microscopic dimensions, crystal fractions, dye yields, sensitivity coefficients, fog, scattering, development rates, color balance and grade are model estimates. Exact manufacturers’ coating formulations, impurity concentrations and particle distributions remain unknown.

- **Grain distribution.** The catalog divides each record into fast coarse, intermediate and slow fine populations. The three fractions describe counts, so a coarse grain contributes more projected area than a fine one. The model holds their combined mean projected area approximately constant while changing their relative abundance and size. Each site gets a reproducible spread around its class diameter. Micrometers shown for these classes describe the virtual coating. The persistent site grid also has a resolution cap.
- **Relative density.** For three reference groups, the model starts from a chosen density for one member and scales it by `(reference RMS / film RMS)²`. This assumes independent, equally contributing sites as a starting point. Kodak black-and-white films, Fujifilm slides and Fomapan each have their own reference. The full simulation adds unequal grain weights, overlapping dye clouds, finite sampling and development. Its print is not calibrated to reproduce a particular densitometer reading.
- **Sensitivity and scattering.** A reference patch provides a simulated photon capture distribution for each population. The coating model estimates diffuse scatter and local irregularities. Support reflections produce halation around bright objects. The scattering and backing coefficients are independent estimates. For example, [CineStill describes red halation around bright highlights](https://cinestillfilm.com/blogs/news/cinestill-film-stock-primer), but its description alone cannot determine the optical density of a backing or the concentration of any contaminant.
- **Chemistry.** In a [conventional black-and-white emulsion](https://www.ilfordphoto.com/wp/wp-content/uploads/2024/02/FPC-Introduction.pdf), development produces metallic silver. [Color negative processing](https://www.kodak.com/content/products-brochures/Film/Processing-KODAK-Motion-Picture-Films-Module-7.pdf) forms dyes in the emulsion and removes silver. [XP2 Super](https://www.ilfordphoto.com/amfile/file/download/file/1737/product/703/) also forms a dye image, in monochrome. [E-6 slides](https://www.kodak.com/en/still-film/product/professional/ektachrome-e100-film/) give a positive image. Fauxtonic approximates the results through growth, developer consumption and inhibition, projected silver or dye clouds, and a positive viewing response for slides. The process labels identify the real films. The app uses a simplified bath and shared scanner response. Its controls are unsuitable for processing physical film.

## Manufacturer references

### Color negatives

| Reference | Rating | Process | Published description or test result |
|---|---|---|---|
| [Kodak Portra 160](https://kodakprofessional.com/sites/default/files/wysiwyg/pro/resources/e4051_Portra_160.pdf) | ISO 160 | C-41 | T-Grain emulsion. Kodak reports a Print Grain Index of 28 at 4.4×. |
| [Kodak Portra 400](https://kodakprofessional.com/sites/default/files/2025-07/e4050.pdf) | ISO 400 | C-41 | T-Grain emulsion. Kodak reports a Print Grain Index of 37 at 4.4×. |
| [Kodak Portra 800](https://kodakprofessional.com/sites/default/files/2025-07/e4040.pdf) | ISO 800 | C-41 | T-Grain emulsion. Kodak reports a Print Grain Index of 48 at 4.4×. |
| [Kodak Ektar 100](https://www.kodak.com/en/still-film/product/professional/ektar-100-film/) | ISO 100 | C-41 | Kodak describes a fine-grained daylight film with high saturation. |
| [Kodak Gold 200](https://www.kodak.com/en/still-film/product/consumer/gold-200-film/) | ISO 200 | C-41 | Daylight color balance and vivid color reproduction. |
| [Kodak UltraMax 400](https://www.kodak.com/en/still-film/product/consumer/ultramax-400-film/) | ISO 400 | C-41 | High-speed daylight negative designed for vivid colors. |
| [Kodak Vision3 50D](https://www.kodak.com/en/motion/product/camera-films/50d-5203-7203/) | EI 50 | ECN-2 | 5203/7203 is a fine-grained daylight negative with highlight latitude. |
| [Kodak Vision3 200T](https://www.kodak.com/en/motion/product/camera-films/200t-5213-7213/) | EI 200 | ECN-2 | 5213/7213 is a tungsten negative with fine image structure. |
| [Kodak Vision3 250D](https://www.kodak.com/en/motion/product/camera-films/250d-5207-7207/) | EI 250 | ECN-2 | 5207/7207 is daylight balanced with reduced shadow grain. |
| [Kodak Vision3 500T](https://www.kodak.com/en/motion/product/camera-films/500t-5219-7219/) | EI 500 | ECN-2 | 5219/7219 uses dye layering to reduce grain in shadow areas. |
| [Fujifilm Pro 400H](https://asset.fujifilm.com/www/us/files/2025-06/c527de11d527fba4c71381a8f40d55ab/films_pro-400h_datasheet_01.pdf) | ISO 400 | C-41 | The original has a fourth color-sensitive layer. This profile uses three. |
| [CineStill 50D](https://cinestillfilm.com/blogs/news/cinestill-film-stock-primer) | EI 50 | C-41 | Daylight balance, neutral color and very fine grain at EI 50. |
| [CineStill 400D](https://cinestillfilm.com/blogs/news/cinestill-film-stock-primer) | EI 400 | C-41 | Daylight negative with broad exposure latitude and potential highlight halation. |
| [CineStill 800T](https://cinestillfilm.com/blogs/news/cinestill-film-stock-primer) | EI 800 | C-41 | Balanced for 3200 K light. Intense highlights can produce red halation. |
| [Harman Phoenix 200](https://www.harmanphoto.co.uk/amfile/file/download/file/1961/product/2143/) | ISO 200 | C-41 | This C-41 film omits the usual orange mask, which affects scanning. |
| [Harman Phoenix II 200](https://www.harmanphoto.co.uk/amfile/file/download/file/1968/product/2208/) | ISO 200 | C-41 | Harman reports finer grain and gentler contrast than the first Phoenix. |

### Color slides

| Reference | Rating | Process | Published description or test result |
|---|---|---|---|
| [Kodak Ektachrome E100](https://kodakprofessional.com/sites/default/files/wysiwyg/pro/resources/e4000_ektachrome_100.pdf) | ISO 100 | E-6 | Neutral daylight slide film. Kodak reports diffuse RMS granularity of 8. |
| [Fujifilm Velvia 50](https://asset.fujifilm.com/www/si/files/2019-09/3d88b84d7cbd43d8c3a32ca72d107ae4/films_velvia-50_datasheet_01.pdf) | ISO 50 | E-6 | Highly saturated daylight slide film. Fujifilm reports RMS granularity of 9. |
| [Fujifilm Velvia 100](https://asset.fujifilm.com/master/emea/files/2020-10/2f3c7f90a0b0c6e605e84f98b7d489c2/films_velvia-100_datasheet_01.pdf) | ISO 100 | E-6 | Daylight reversal film with high saturation. Fujifilm reports RMS granularity of 8. |
| [Fujifilm Provia 100F](https://asset.fujifilm.com/master/emea/files/2020-10/2c27854d5609945fbe7e48afc61f815d/films_provia-100f_datasheet_01.pdf) | ISO 100 | E-6 | Fujifilm specifies RMS granularity of 8 and moderate contrast. |

### Monochrome negatives

| Reference | Rating | Process | Published description or test result |
|---|---|---|---|
| [Kodak Double-X 5222](https://www.kodak.com/content/products-brochures/motion-picture/EASTMAN-DOUBLE-X-technical-information.pdf) | EI 250 | D-96 | Kodak rates this cinema negative at EI 250 in daylight and EI 200 under tungsten. |
| [Kodak T-Max 100](https://www.kodakprofessional.com/sites/default/files/wysiwyg/pro/resources/f4016_TMax_100.pdf) | ISO 100 | B&W | Tabular grains. Kodak reports diffuse RMS granularity of 8. |
| [Kodak T-Max 400](https://kodakprofessional.com/sites/default/files/wysiwyg/pro/resources/f4043_TMax_400.pdf) | ISO 400 | B&W | Tabular grains. Kodak reports diffuse RMS granularity of 10. |
| [Kodak Tri-X 400](https://kodakprofessional.com/sites/default/files/wysiwyg/film/f4017_trix_320400.pdf) | ISO 400 | B&W | Kodak reports diffuse RMS granularity of 17 for the 400-speed version. |
| [Fujifilm Acros 100 II](https://asset.fujifilm.com/www/us/files/2020-08/73080443d0289b1a7b116add14a9bdfc/films_neopan100acros2_135_01_0.pdf) | ISO 100 | B&W | Fujifilm reports diffuse RMS granularity of 7 in Microfine developer. |
| [Ilford Pan F Plus](https://www.ilfordphoto.com/pan-f-plus-35mm) | ISO 50 | B&W | A slow, high-contrast film with very fine grain. |
| [Ilford FP4 Plus](https://www.ilfordphoto.com/fp4-plus-35mm) | ISO 125 | B&W | Ilford describes fine grain, medium contrast and high sharpness. |
| [Ilford HP5 Plus](https://www.ilfordphoto.com/hp5-plus-35mm) | ISO 400 | B&W | Fast, medium-contrast film suited to available light. |
| [Ilford Delta 100](https://www.ilfordphoto.com/delta-100-professional-35mm) | ISO 100 | B&W | Ilford uses core-shell crystals for fine grain and high detail. |
| [Ilford Delta 400](https://www.ilfordphoto.com/delta-400-professional-35mm) | ISO 400 | B&W | A core-shell emulsion designed to combine speed with low grain. |
| [Ilford Delta 3200](https://www.ilfordphoto.com/amfile/file/download/file/1913/product/683/) | ISO 1000 | B&W | ISO 1000 in daylight. Ilford recommends EI 3200 with extended development. |
| [Ilford Ortho Plus](https://www.ilfordphoto.com/ortho-plus-35mm) | ISO 80 | B&W | Blue and green sensitive. Rated at ISO 80 in daylight and 40 under tungsten. |
| [Ilford SFX 200](https://www.ilfordphoto.com/sfx-200-35mm) | ISO 200 | B&W | Extended red sensitivity. An RGB photo can only approximate the visible response. |
| [Ilford XP2 Super](https://www.ilfordphoto.com/amfile/file/download/file/1737/product/703/) | ISO 400 | C-41 | This monochrome film forms a dye image during color negative processing. |
| [Kentmere Pan 100](https://www.ilfordphoto.com/kentmere-100-35mm) | ISO 100 | B&W | The 100-speed Pan film has fine grain and moderate contrast. |
| [Kentmere Pan 200](https://www.ilfordphoto.com/kentmere-200-35mm) | ISO 200 | B&W | Harman designed the 200-speed film for stronger contrast. |
| [Kentmere Pan 400](https://www.ilfordphoto.com/kentmere-400-35mm) | ISO 400 | B&W | A fast, wide-latitude film with a broad tonal range. |
| [Foma Fomapan 100 Classic](https://www.foma.cz/en/fomapan-100) | ISO 100 | B&W | Foma reports RMS granularity of 13.5 in Microphen at density 1.0. |
| [Foma Fomapan 200 Creative](https://www.foma.cz/en/fomapan-200) | ISO 200 | B&W | Foma specifies T-crystals and RMS granularity of 14 in Microphen. |
| [Foma Fomapan 400 Action](https://www.foma.cz/en/fomapan-400) | ISO 400 | B&W | Foma reports RMS granularity of 17.5 in Microphen at density 1.0. |

## Adding another profile

Append a stable, unique key and a new `_add` call in [film_sim/catalog.py](film_sim/catalog.py). Keep existing keys and positions to protect saved negatives and recipes. Include a primary reference and distinguish measured facts from the intended look. Choose the closest geometry template, three positive fractions totaling one, a size ratio greater than one and a process family. Check a neutral wedge, a bright point source and a grain-scale crop, then save and reopen a negative. Follow [the build and test guide](AGENTS.md) to regenerate the offline app.
