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
    let w = 24.0;
    let mut cfg = match habit {
        0 => EmulsionConfig::t_max_100(w, w),
        1 => EmulsionConfig::hp5_plus(w, w),
        _ => EmulsionConfig::tri_x_400(w, w),
    };
    // The full-frame spectral pass handles base return independently.
    cfg.optics.antihalation_reflectance = 0.0;
    let mut film = VirtualEmulsionLayer::synthesize(cfg, seed as u64);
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
                c.filament_expansion as f32,
            ]);
        }
        out.len()
    })
}
