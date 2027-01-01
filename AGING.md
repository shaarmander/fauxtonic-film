# Storage before exposure

Open **Film age** in the darkroom. A fresh roll is the default. Compare the same scene after 15 years at −18 °C and 21 °C, keeping the seed and exposure fixed. The program changes which sites activate before development. Zoom, print controls and reopening a negative leave those flags intact.

[Kodak describes sensitivity loss, contrast changes, fog and color changes](https://www.kodak.com/content/products-brochures/Film/kodak-essential-reference-guide-for-filmmakers.pdf#page=103). [Background radiation](https://www.kodak.com/en/motion/page/storage-information/) affects faster stocks more and can introduce fog even when frozen. [Layer responses can differ](https://www.kodak.com/content/pdfs/amc/KODAK-AEROCOLOR-IV-Negative-Film-2460-datasheet-en.pdf#page=2). Those observations guide the effects. The parameters below are assumptions, including the direction of color drift. No manufacturer calibration is implied.

## Model

In `web/pipeline.js`, `storageEffects` treats storage as one constant interval. Let y be years, T temperature in kelvin, H the percent relative humidity inside the package and S box speed divided by 400. The effective thermal time in reference years is

    A = y × exp[(65000 / 8.314) × (1 / 294.15 − 1 / T)] × exp[0.019 × (H − 45)]

This is an Arrhenius rate ratio with an assumed effective barrier of 65 kJ/mol and an empirical moisture multiplier. The first-order sensitivity loss in stops is A × S^0.22 × 0.074 for color and A × S^0.22 × 0.041 for monochrome. The color record multipliers in R, G, B order are 1.14, 1 and 0.86. Multiply the incident dose by two to the negative loss before evaluating the calibrated response.

The independent cumulative fog hazards are 0.0014 × y × S^0.79 for background radiation and 0.0028 × A × S^0.32 for chemistry. Only the chemical part takes color multipliers of 0.88, 1 and 1.18. The extra probability is one minus the exponential of the negative total hazard. It is the fraction expected to fog among otherwise inactive sites. Compare it with an independent persistent threshold per site and OR the result with regular activation. This avoids double counting and keeps the fog event fixed when exposure changes. The same development bath processes both kinds of activation.

## Limitations

Color biases, speed scaling and the temperature and humidity coefficients need controlled measurements per emulsion. The homogeneous hazard omits clustered radiation tracks. Extreme heat and long durations are extrapolations. There is no seal leakage, storage history, latent-image fading, mechanical damage or processed-dye fading. The readout describes a simulated layer, not a real exposure recommendation. Recipes and negatives that omit storage fields load as fresh, and archived masks are never aged again.
