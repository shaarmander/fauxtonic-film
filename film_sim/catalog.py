"""Profiles inspired by published film references. See STOCKS.md for provenance.

Only name, brand, reference speed, process and evidence describe the real
products. The rest defines Fauxtonic's model, including grain dimensions.
Every row keeps its stable id and append-only position for saved negatives.
"""

from __future__ import annotations

from math import pi, sqrt

from .config import CrystalPopulation, FilmStock, LayerSpec

CATALOG: list[dict] = []
CATALOG_STOCKS: dict[str, FilmStock] = {}

_K = "https://www.kodak.com/en/still-film/product/"
_KP = "https://kodakprofessional.com/sites/default/files/"
_MOTION = "https://www.kodak.com/en/motion/product/camera-films/"
_FUJI = "https://asset.fujifilm.com/"
_ILFORD = "https://www.ilfordphoto.com/"
_CINE = "https://cinestillfilm.com/blogs/news/cinestill-film-stock-primer"
_HARMAN = "https://www.harmanphoto.co.uk/amfile/file/download/file/"
_FOMA = "https://www.foma.cz/en/fomapan-"

# Geometry templates in the existing tracer. A choice of template is an
# approximation even when a manufacturer mentions a related technology.
_TABULAR, _OCTAHEDRAL, _CUBIC = range(3)
_PAN = (.27, .61, .12)

# Representative RMS value (published), corresponding model density (chosen).
# Each family has its own reference because developers, dyes, apertures and
# measurement protocols vary. The model does not equate RMS with diameter.
_KODAK_BW = (8., 10.8)
_FUJI_SLIDE = (8., 10.94)
_FOMAPAN = (13.5, 4.98)


def _density(reference, rms):
    """Use the independent-site approximation RMS proportional to 1/sqrt(N)."""
    reference_rms, density = reference
    return round(density * (reference_rms / rms)**2, 2)


def _add(
    key, brand, name, speed, process, source, evidence, desc, hue,
    habit, texture, gamma, development, *, saturation=0., balance=(1., 1., 1.),
    weights=_PAN, ei=False, maskless=False,
):
    """Construct three sensitized coating records and matching UI metadata.

    Texture columns are effective site density, coarse and fine number
    fractions, ratio of adjacent size classes, forward scatter sigma, backing
    optical density, and cloud sigma. The two sigmas are in model micrometers.
    """
    if key in CATALOG_STOCKS:
        raise ValueError(f"Duplicate film profile {key}")
    density, coarse, fine, ratio, scatter, backing, cloud = texture
    weights_by_size = (coarse, 1. - coarse - fine, fine)
    if not min(weights_by_size) > 0 or ratio <= 1. or abs(sum(weights) - 1.) > 1e-8:
        raise ValueError(f"Invalid population or color weights for {key}")
    mono = saturation == 0.
    silver = mono and process != "C-41"
    slide = process == "E-6"
    # Fix a projected area budget across grain sizes. This prevents a change
    # in apparent granularity from inadvertently darkening a whole emulsion.
    # Number fractions and diameters are model parameters, never measured
    # sizes converted from a granularity number.
    relative = (ratio, 1., 1. / ratio)
    area = sum(w * d * d for w, d in zip(weights_by_size, relative))
    mid = sqrt(3.95 / (density * area))
    diameters = [round(mid * d, 4) for d in relative]
    # A narrow spread gives closer sensitivity classes. The build normalizes
    # per-grain dye yield by the expected weighted mean of these classes.
    sensitivity = (.76 * ratio / 1.44, .15, .044 * 1.44 / ratio)
    hits = (3, 4, 5)
    populations = tuple(
        CrystalPopulation(
            name=label,
            areal_density_per_um2=density * weights_by_size[i],
            diameter_um=diameters[i],
            absorption_efficiency=(.47, .50, .54)[i],
            sensitivity=sensitivity[i],
            threshold_hits=hits[i],
            dye_yield_um2=pi * diameters[i]**2 / 4 * (1.35 if silver else 1.60),
            cloud_sigma_um=round(cloud * relative[i]**.82, 4),
        )
        for i, label in enumerate(("fast_coarse", "medium", "slow_fine"))
    )
    # Film-Sim takes blue/yellow first. The scanner handles monochrome via
    # a single activation mask and the input weights below.
    layers = tuple(
        LayerSpec(dye, record, populations, round(scatter * factor, 4))
        for dye, record, factor in (("yellow", 2, 1.10), ("magenta", 1, 1.), ("cyan", 0, .89))
    )
    fog = round(.00065 + .00092 * scatter + .00046 * (4.8 / density), 6)
    base = (.55, .51, .48) if backing >= .3 else (.62, .48, .41)
    CATALOG_STOCKS[key] = FilmStock(
        name=key, description=desc, iso=float(speed), layers=layers,
        fog_fraction=fog, base_reflectance_rgb=base, anti_halation_od=backing,
        halation_sigma_ref_um=round(18. + 19. * scatter + 8. / (1. + 5. * backing), 3),
        halation_sigma_dispersion=.5,
        mask_peak_density=0. if mono or slide or maskless else .95,
    )
    grain = ("Very fine" if density >= 9. else "Fine" if density >= 6.
             else "Medium" if density >= 3.6 else "Pronounced" if density >= 2. else "Coarse")
    CATALOG.append(dict(
        id=key, band=key, brand=brand, name=name, iso=speed,
        speedLabel=("EI " if ei else "ISO ") + str(speed),
        type="Black & white" if mono else "Color positive" if slide else "Color negative",
        process=process, grain=grain, source=source, evidence=evidence,
        desc=desc, hue=hue, habit=habit, density=density, sat=saturation,
        bal=list(balance), mono=int(mono), monoWeights=list(weights), reversal=slide,
        maskless=maskless, gamma=gamma, development=development,
    ))


# Kodak pictorial films. Print Grain Index is quoted for a 4 × 6 inch print
# from a 24 × 36 mm negative, with the same enlargement in each reference.
_add("portra160", "Kodak", "Portra 160", 160, "C-41",
     _KP + "wysiwyg/pro/resources/e4051_Portra_160.pdf",
     "T-Grain emulsion. Kodak reports a Print Grain Index of 28 at 4.4×.",
     "Soft peach highlights · delicate skin tones", "#f1bb97",
     _TABULAR, (9.7, .065, .55, 1.35, .54, .92, 1.09), .91, .98,
     saturation=.94, balance=(1.06, 1., .942))
_add("portra400", "Kodak", "Portra 400", 400, "C-41",
     _KP + "2025-07/e4050.pdf",
     "T-Grain emulsion. Kodak reports a Print Grain Index of 37 at 4.4×.",
     "Warm skin tones · gentle contrast", "#e5a25d",
     _TABULAR, (6.4, .11, .49, 1.44, .78, .72, 1.49), .94, 1.,
     saturation=1.01, balance=(1.082, 1., .919))
_add("portra800", "Kodak", "Portra 800", 800, "C-41",
     _KP + "2025-07/e4040.pdf",
     "T-Grain emulsion. Kodak reports a Print Grain Index of 48 at 4.4×.",
     "Amber shadows · soft low-light portraits", "#d68348",
     _TABULAR, (3.87, .16, .44, 1.55, 1.03, .58, 1.85), .90, 1.035,
     saturation=.995, balance=(1.105, 1., .89))
_add("ektar100", "Kodak", "Ektar 100", 100, "C-41",
     _K + "professional/ektar-100-film/",
     "Kodak describes a fine-grained daylight film with high saturation.",
     "Vivid reds · crisp landscapes", "#ec5645",
     _TABULAR, (11.7, .058, .53, 1.31, .44, 1.08, .93), 1.105, 1.012,
     saturation=1.26, balance=(1.037, .985, 1.025))
_add("gold200", "Kodak", "Gold 200", 200, "C-41",
     _K + "consumer/gold-200-film/",
     "Daylight color balance and vivid color reproduction.",
     "Golden light · saturated everyday color", "#ffba34",
     _OCTAHEDRAL, (5.35, .13, .50, 1.51, .84, .54, 1.58), 1.045, 1.014,
     saturation=1.17, balance=(1.14, 1.025, .843))
_add("ultramax400", "Kodak", "UltraMax 400", 400, "C-41",
     _K + "consumer/ultramax-400-film/",
     "High-speed daylight negative designed for vivid colors.",
     "Bold daylight blues · lively contrast", "#629bd6",
     _CUBIC, (4.24, .143, .43, 1.53, .92, .49, 1.77), 1.085, 1.026,
     saturation=1.19, balance=(1.012, .985, 1.077))
_add("e100", "Kodak", "Ektachrome E100", 100, "E-6",
     _KP + "wysiwyg/pro/resources/e4000_ektachrome_100.pdf",
     "Neutral daylight slide film. Kodak reports diffuse RMS granularity of 8.",
     "Neutral slides · clean whites", "#6baee4",
     _TABULAR, (10.45, .076, .54, 1.32, .48, 1.02, .99), 1.055, .99,
     saturation=1.095, balance=(.982, 1., 1.039))

# Cinema exposure indexes. Daylight is the reference for Double-X.
_add("vision350d", "Kodak", "Vision3 50D", 50, "ECN-2",
     _MOTION + "50d-5203-7203/",
     "5203/7203 is a fine-grained daylight negative with highlight latitude.",
     "Daylight cinema · smooth highlights", "#f3ce67",
     _TABULAR, (11.9, .064, .49, 1.30, .42, 1.13, 1.01), .93, .96,
     saturation=1.025, balance=(1.025, 1., .986), ei=True)
_add("vision3200t", "Kodak", "Vision3 200T", 200, "ECN-2",
     _MOTION + "200t-5213-7213/",
     "5213/7213 is a tungsten negative with fine image structure.",
     "Tungsten cinema · delicate cool tones", "#82c3eb",
     _TABULAR, (8.42, .094, .47, 1.40, .64, 1., 1.29), .935, .974,
     saturation=1.03, balance=(.835, 1., 1.242), ei=True)
_add("vision3250d", "Kodak", "Vision3 250D", 250, "ECN-2",
     _MOTION + "250d-5207-7207/",
     "5207/7207 is daylight balanced with reduced shadow grain.",
     "Soft daylight · restrained color", "#e7b578",
     _TABULAR, (7.65, .10, .50, 1.435, .68, .91, 1.40), .89, .975,
     saturation=.948, balance=(1.015, 1.018, .993), ei=True)
_add("vision3500t", "Kodak", "Vision3 500T", 500, "ECN-2",
     _MOTION + "500t-5219-7219/",
     "5219/7219 uses dye layering to reduce grain in shadow areas.",
     "Cool night scenes · soft contrast", "#8b97db",
     _TABULAR, (5.73, .129, .45, 1.47, .81, .84, 1.65), .88, .987,
     saturation=.976, balance=(.80, 1., 1.279), ei=True)
_add("doublex", "Kodak", "Double-X 5222", 250, "D-96",
     "https://www.kodak.com/content/products-brochures/motion-picture/EASTMAN-DOUBLE-X-technical-information.pdf",
     "Kodak rates this cinema negative at EI 250 in daylight and EI 200 under tungsten.",
     "Monochrome cinema · deep charcoal tones", "#a4b5c7",
     _CUBIC, (3.94, .15, .434, 1.57, .88, .70, 1.36), 1.12, .984,
     weights=(.28, .555, .165), ei=True)
_add("tmax100", "Kodak", "T-Max 100", 100, "B&W",
     "https://www.kodakprofessional.com/sites/default/files/wysiwyg/pro/resources/f4016_TMax_100.pdf",
     "Tabular grains. Kodak reports diffuse RMS granularity of 8.",
     "Smooth silver · precise edges", "#c4dce1",
     _TABULAR, (_density(_KODAK_BW, 8), .066, .57, 1.29, .46, 1.08, .84), 1.02, .956,
     weights=(.26, .636, .104))
_add("tmax400", "Kodak", "T-Max 400", 400, "B&W",
     _KP + "wysiwyg/pro/resources/f4043_TMax_400.pdf",
     "Tabular grains. Kodak reports diffuse RMS granularity of 10.",
     "Fine silver · clean midtones", "#bcc7d5",
     _TABULAR, (_density(_KODAK_BW, 10), .104, .50, 1.41, .65, .88, 1.11), 1.045, .991,
     weights=(.258, .603, .139))
_add("trix400", "Kodak", "Tri-X 400", 400, "B&W",
     _KP + "wysiwyg/film/f4017_trix_320400.pdf",
     "Kodak reports diffuse RMS granularity of 17 for the 400-speed version.",
     "Bold silver texture · strong midtones", "#e3cb98",
     _CUBIC, (_density(_KODAK_BW, 17), .167, .456, 1.64, 1.04, .66, 1.49), 1.16, 1.045,
     weights=(.304, .555, .141))

# Fujifilm. The extra color record of PRO 400H is a feature of the real
# film. This model estimates its color using three input records.
_add("pro400h", "Fujifilm", "Pro 400H", 400, "C-41",
     _FUJI + "www/us/files/2025-06/c527de11d527fba4c71381a8f40d55ab/films_pro-400h_datasheet_01.pdf",
     "The original has a fourth color-sensitive layer. This profile uses three.",
     "Pastel greens · soft portrait tones", "#8cc59f",
     _TABULAR, (6.17, .122, .492, 1.42, .81, .78, 1.42), .88, .992,
     saturation=.91, balance=(.963, 1.054, 1.008))
_add("velvia50", "Fujifilm", "Velvia 50", 50, "E-6",
     _FUJI + "www/si/files/2019-09/3d88b84d7cbd43d8c3a32ca72d107ae4/films_velvia-50_datasheet_01.pdf",
     "Highly saturated daylight slide film. Fujifilm reports RMS granularity of 9.",
     "Rich foliage · deep landscape color", "#67c086",
     _OCTAHEDRAL, (_density(_FUJI_SLIDE, 9), .086, .573, 1.42, .57, 1.04, .96), 1.19, 1.025,
     saturation=1.39, balance=(1.05, 1.041, .978))
_add("velvia100", "Fujifilm", "Velvia 100", 100, "E-6",
     _FUJI + "master/emea/files/2020-10/2f3c7f90a0b0c6e605e84f98b7d489c2/films_velvia-100_datasheet_01.pdf",
     "Daylight reversal film with high saturation. Fujifilm reports RMS granularity of 8.",
     "Brilliant magentas · crisp slides", "#de73a5",
     _TABULAR, (_density(_FUJI_SLIDE, 8), .073, .527, 1.33, .475, 1.01, 1.02), 1.15, 1.008,
     saturation=1.32, balance=(1.066, .971, 1.047))
_add("provia100f", "Fujifilm", "Provia 100F", 100, "E-6",
     _FUJI + "master/emea/files/2020-10/2c27854d5609945fbe7e48afc61f815d/films_provia-100f_datasheet_01.pdf",
     "Fujifilm specifies RMS granularity of 8 and moderate contrast.",
     "Cool daylight · balanced slide color", "#79b6d9",
     _TABULAR, (_density(_FUJI_SLIDE, 8), .069, .558, 1.325, .505, .97, 1.065), 1.065, .986,
     saturation=1.13, balance=(.953, 1.012, 1.079))
_add("acros100ii", "Fujifilm", "Acros 100 II", 100, "B&W",
     _FUJI + "www/us/files/2020-08/73080443d0289b1a7b116add14a9bdfc/films_neopan100acros2_135_01_0.pdf",
     "Fujifilm reports diffuse RMS granularity of 7 in Microfine developer.",
     "Silky monochrome · subtle gradients", "#9bd8ce",
     _TABULAR, (11.6, .064, .574, 1.284, .438, 1.15, .80), .995, .972,
     weights=(.218, .612, .17))

_add("cinestill50d", "CineStill", "50D", 50, "C-41", _CINE,
     "Daylight balance, neutral color and very fine grain at EI 50.",
     "Detailed daylight · warm highlight glow", "#f4d978",
     _TABULAR, (11.36, .059, .506, 1.326, .58, .19, 1.12), 1.035, 1.006,
     saturation=1.068, balance=(1.032, 1., .958), ei=True)
_add("cinestill400d", "CineStill", "400D", 400, "C-41", _CINE,
     "Daylight negative with broad exposure latitude and potential highlight halation.",
     "Daylight cinema · peach glow", "#e89775",
     _TABULAR, (5.46, .121, .472, 1.48, .91, .105, 1.62), .966, 1.018,
     saturation=1.076, balance=(1.059, 1., .963), ei=True)
_add("cinestill800t", "CineStill", "800T", 800, "C-41", _CINE,
     "Balanced for 3200 K light. Intense highlights can produce red halation.",
     "Cool shadows · red neon halos", "#739ced",
     _TABULAR, (3.18, .169, .462, 1.56, 1.13, .018, 1.97), 1.048, 1.035,
     saturation=1.105, balance=(.779, 1., 1.302), ei=True)

_add("phoenix200", "Harman", "Phoenix 200", 200, "C-41",
     _HARMAN + "1961/product/2143/",
     "This C-41 film omits the usual orange mask, which affects scanning.",
     "Rusty reds · hard contrast and glow", "#e26534",
     _CUBIC, (2.78, .184, .414, 1.61, 1.155, .055, 1.91), 1.212, 1.061,
     saturation=1.295, balance=(1.16, .953, .886), maskless=True)
_add("phoenixii200", "Harman", "Phoenix II 200", 200, "C-41",
     _HARMAN + "1968/product/2208/",
     "Harman reports finer grain and gentler contrast than the first Phoenix.",
     "Soft orange light · open shadows", "#ea955a",
     _OCTAHEDRAL, (4.77, .139, .459, 1.52, .908, .205, 1.63), 1.086, 1.027,
     saturation=1.136, balance=(1.079, .996, .944), maskless=True)

# Ilford. Different spectral weights proxy the color sensitivity of silver
# emulsions. A daylight RGB image cannot supply invisible infrared light.
_add("panf50", "Ilford", "Pan F Plus", 50, "B&W",
     _ILFORD + "pan-f-plus-35mm",
     "A slow, high-contrast film with very fine grain.",
     "Crisp whites · rich silver blacks", "#d6dbe5",
     _OCTAHEDRAL, (10.62, .075, .555, 1.36, .49, .986, .88), 1.169, .968,
     weights=(.243, .61, .147))
_add("fp4plus", "Ilford", "FP4 Plus", 125, "B&W",
     _ILFORD + "fp4-plus-35mm",
     "Ilford describes fine grain, medium contrast and high sharpness.",
     "Balanced gray scale · sharp edges", "#afc3ce",
     _OCTAHEDRAL, (6.87, .116, .502, 1.462, .69, .83, 1.15), 1.024, .995,
     weights=(.285, .575, .14))
_add("hp5plus", "Ilford", "HP5 Plus", 400, "B&W",
     _ILFORD + "hp5-plus-35mm",
     "Fast, medium-contrast film suited to available light.",
     "Open shadows · documentary texture", "#b4c7b9",
     _OCTAHEDRAL, (3.49, .153, .462, 1.56, .951, .69, 1.48), .969, 1.035,
     weights=(.259, .604, .137))
_add("delta100", "Ilford", "Delta 100", 100, "B&W",
     _ILFORD + "delta-100-professional-35mm",
     "Ilford uses core-shell crystals for fine grain and high detail.",
     "Fine silver detail · clean whites", "#a9c8e0",
     _TABULAR, (10.18, .077, .549, 1.34, .51, 1.045, .92), 1.078, .969,
     weights=(.275, .626, .099))
_add("delta400", "Ilford", "Delta 400", 400, "B&W",
     _ILFORD + "delta-400-professional-35mm",
     "A core-shell emulsion designed to combine speed with low grain.",
     "Smooth tones · controlled shadow texture", "#99bad7",
     _TABULAR, (6.39, .111, .492, 1.432, .675, .843, 1.185), 1.02, 1.004,
     weights=(.252, .62, .128))
_add("delta3200", "Ilford", "Delta 3200", 1000, "B&W",
     _ILFORD + "amfile/file/download/file/1913/product/683/",
     "ISO 1000 in daylight. Ilford recommends EI 3200 with extended development.",
     "Coarse silver · low-light drama", "#abb3cc",
     _TABULAR, (1.71, .213, .413, 1.673, 1.29, .52, 1.92), 1.044, 1.094,
     weights=(.302, .563, .135))
_add("ortho80", "Ilford", "Ortho Plus", 80, "B&W",
     _ILFORD + "ortho-plus-35mm",
     "Blue and green sensitive. Rated at ISO 80 in daylight and 40 under tungsten.",
     "Dark reds · luminous blues", "#75bbd1",
     _OCTAHEDRAL, (9.22, .083, .537, 1.371, .54, .942, .94), 1.125, .98,
     weights=(0., .556, .444))
_add("sfx200", "Ilford", "SFX 200", 200, "B&W",
     _ILFORD + "sfx-200-35mm",
     "Extended red sensitivity. An RGB photo can only approximate the visible response.",
     "Light reds · dark blue skies", "#cc8b8a",
     _CUBIC, (4.42, .146, .48, 1.546, .885, .63, 1.32), 1.098, 1.021,
     weights=(.598, .354, .048))
_add("xp2super", "Ilford", "XP2 Super", 400, "C-41",
     _ILFORD + "amfile/file/download/file/1737/product/703/",
     "This monochrome film forms a dye image during color negative processing.",
     "Smooth monochrome · gentle dye clouds", "#b9add1",
     _TABULAR, (7.33, .114, .504, 1.408, .721, .82, 1.74), .926, 1.02,
     weights=(.317, .585, .098))

_add("kentmere100", "Kentmere", "Pan 100", 100, "B&W",
     _ILFORD + "kentmere-100-35mm",
     "The 100-speed Pan film has fine grain and moderate contrast.",
     "Soft grays · gentle transitions", "#d2cbc0",
     _OCTAHEDRAL, (6.12, .102, .522, 1.46, .701, .76, 1.15), .966, .986,
     weights=(.252, .563, .185))
_add("kentmere200", "Kentmere", "Pan 200", 200, "B&W",
     _ILFORD + "kentmere-200-35mm",
     "Harman designed the 200-speed film for stronger contrast.",
     "Bright whites · crisp shadow edges", "#c2bbc9",
     _OCTAHEDRAL, (4.91, .123, .499, 1.491, .827, .74, 1.24), 1.12, 1.023,
     weights=(.264, .578, .158))
_add("kentmere400", "Kentmere", "Pan 400", 400, "B&W",
     _ILFORD + "kentmere-400-35mm",
     "A fast, wide-latitude film with a broad tonal range.",
     "Quiet contrast · visible texture", "#b4b9c5",
     _CUBIC, (3.11, .154, .485, 1.552, .989, .654, 1.45), .943, 1.042,
     weights=(.259, .562, .179))

# Foma's comparable Microphen measurements place the 100 and 200 close
# together, with a more visible grain structure on the 400.
_add("fomapan100", "Foma", "Fomapan 100 Classic", 100, "B&W",
     _FOMA + "100",
     "Foma reports RMS granularity of 13.5 in Microphen at density 1.0.",
     "Classic silver · bright middle grays", "#cbcdc0",
     _CUBIC, (_density(_FOMAPAN, 13.5), .127, .52, 1.465, .751, .72, 1.215), 1.055, .994,
     weights=(.358, .499, .143))
_add("fomapan200", "Foma", "Fomapan 200 Creative", 200, "B&W",
     _FOMA + "200",
     "Foma specifies T-crystals and RMS granularity of 14 in Microphen.",
     "Firm highlights · textured midtones", "#cabdae",
     _TABULAR, (_density(_FOMAPAN, 14), .114, .53, 1.41, .739, .76, 1.188), 1.092, 1.013,
     weights=(.323, .541, .136))
_add("fomapan400", "Foma", "Fomapan 400 Action", 400, "B&W",
     _FOMA + "400",
     "Foma reports RMS granularity of 17.5 in Microphen at density 1.0.",
     "Graphic shadows · pronounced silver", "#beaea8",
     _CUBIC, (_density(_FOMAPAN, 17.5), .169, .415, 1.61, 1.09, .586, 1.565), 1.134, 1.066,
     weights=(.319, .504, .177))
