mod bvh;
mod crystal;
mod development;
mod emulsion;
mod optics;
mod poisson;
mod transport;

// Silverroom, GPL-3.0-or-later. The seven modules above are from fgrain (MIT).
use development::{DevelopmentConfig, develop_emulsion};
use emulsion::{EmulsionConfig, VirtualEmulsionLayer};
use std::cell::RefCell;
use transport::{ExposureConfig, expose_emulsion};
const SIDE: usize = 32;
thread_local! {
    static IN: RefCell<[f32; SIDE*SIDE]> = const {RefCell::new([1.0;SIDE*SIDE])};
    static OUT: RefCell<Vec<f32>> = const {RefCell::new(Vec::new())};
}
#[unsafe(no_mangle)]
pub extern "C" fn grid() -> *mut f32 {
    IN.with(|buf| buf.borrow_mut().as_mut_ptr())
}
#[unsafe(no_mangle)]
pub extern "C" fn result() -> *const f32 {
    OUT.with(|buf| buf.borrow().as_ptr())
}
// 24 micrometre square patch. Calibration uses a uniform photon field.
// In the loupe, sample incident light from a 32x32 field in film coordinates.
#[unsafe(no_mangle)]
pub extern "C" fn trace(habit: u32, seed: u32, gain: f64, growth: f64) -> usize {
    sample(habit, seed, gain, growth, None)
}

// Read a compact stock descriptor from the existing input buffer, then restore
// the uniform calibration field. The first four legacy profiles use trace().
#[unsafe(no_mangle)]
pub extern "C" fn trace_stock(habit: u32, seed: u32) -> usize {
    let descriptor = IN.with(|a| {
        let mut src = a.borrow_mut();
        let mut d = [0.0; 9];
        for i in 0..9 {
            d[i] = src[i] as f64;
        }
        src.fill(1.);
        d
    });
    sample(habit, seed, 1., 1.15, Some(descriptor))
}

fn sample(habit: u32, seed: u32, gain: f64, growth: f64, profile: Option<[f64; 9]>) -> usize {
    let w = 24.0;
    let mut cfg = match habit {
        0 => EmulsionConfig::t_max_100(w, w),
        1 => EmulsionConfig::hp5_plus(w, w),
        _ => EmulsionConfig::tri_x_400(w, w),
    };
    // The full-frame spectral pass handles base return independently.
    cfg.optics.antihalation_reflectance = 0.0;
    if let Some(p) = profile {
        cfg.optics.scattering_coeff = p[7].clamp(0., 0.20);
        cfg.dimensions.z = p[8].clamp(5., 18.);
    }
    let mut film = VirtualEmulsionLayer::synthesize(cfg, seed as u64);
    let mut populations = Vec::new();
    if let Some(p) = profile {
        use rand::{Rng, SeedableRng};
        let mut rng = rand::rngs::StdRng::seed_from_u64(seed as u64 + 23003);
        for c in &mut film.crystals {
            let u = rng.gen_range(0.0..1.0);
            let group = if u < p[3] {
                0
            } else if u < p[3] + p[4] {
                1
            } else {
                2
            };
            // Same bounded log-diameter law as the full-frame site sampler.
            let z = (rng.gen_range(0.0..1.0) + rng.gen_range(0.0..1.0) + rng.gen_range(0.0..1.0)
                - 1.5)
                * 2.0;
            let r = 0.5 * p[group] * (p[6] * z).exp();
            let d = &mut c.dimensions;
            *d *= r / d.x;
            populations.push(group as f32);
        }
        film.rebuild_bvh();
    }
    // In inspection mode assign the five sensitivity classes used by the
    // statistical model. Flat-field calibration records the unscaled captures.
    if gain != 1.0 {
        use rand::{Rng, SeedableRng};
        let mut rng = rand::rngs::StdRng::seed_from_u64(seed as u64 + 7301);
        for c in &mut film.crystals {
            let z: f64 = match rng.gen_range(0..100) {
                0..=5 => -2.,
                6..=29 => -1.,
                30..=69 => 0.,
                70..=93 => 1.,
                _ => 2.,
            };
            c.sensitivity *= (1.15 * z).exp();
        }
    }
    let exc = ExposureConfig {
        photons_per_sq_um: 80.,
        illumination_angle_rad: 0.12,
        crystal_absorption_coeff: 1.25,
        max_bounces: 48,
    };
    IN.with(|a| {
        let src = &*a.borrow();
        expose_emulsion(
            &film,
            |x, y| {
                let index = |q: f64| ((q * SIDE as f64 / w) as usize).min(SIDE - 1);
                gain * src[index(y) * SIDE + index(x)] as f64
            },
            &exc,
            (seed as u64) ^ 311657,
        );
    });
    let dev = DevelopmentConfig {
        threshold_photons: 4,
        filament_expansion: growth,
        clumping_proximity_factor: 1.10,
        developer_contrast: 0.8,
    };
    let stats = develop_emulsion(&mut film.crystals, &film.bvh, &dev);
    OUT.with(|a| {
        let mut out = a.borrow_mut();
        out.clear();
        out.extend([
            stats.developed_crystals as f32,
            stats.total_clumps as f32,
            film.config.dimensions.z as f32,
        ]);
        for c in &film.crystals {
            out.extend([
                c.position.x as f32,
                c.position.y as f32,
                c.position.z as f32,
                c.dimensions.x as f32,
                c.absorbed_photons() as f32,
                c.orientation.euler_angles().2 as f32,
                populations
                    .get(c.id)
                    .copied()
                    .unwrap_or(c.filament_expansion as f32),
            ]);
        }
        out.len()
    })
}

#[cfg(test)]
mod profile_tests {
    use super::*;

    #[test]
    fn mixed_patches_are_repeatable_and_have_distinct_populations() {
        let make_patch = || {
            IN.with(|p| {
                p.borrow_mut()[..9]
                    .copy_from_slice(&[1.15, 0.69, 0.4, 0.14, 0.36, 0.5, 0.12, 0.042, 9.25])
            });
            trace_stock(0, 1247);
            OUT.with(|a| a.borrow().clone())
        };
        let data = make_patch();
        assert_eq!(data, make_patch());
        assert_eq!(data[2], 9.25);
        let mut counts = [0; 3];
        let mut radii = [0f32; 3];
        for s in data[3..].chunks_exact(7) {
            let group = s[6] as usize;
            counts[group] += 1;
            radii[group] += s[3];
        }
        for i in 0..3 {
            assert!(counts[i] > 30);
            radii[i] /= counts[i] as f32;
        }
        assert!(radii[0] > radii[1] && radii[1] > radii[2]);
    }
}
