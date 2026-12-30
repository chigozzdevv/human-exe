pub mod breath;
pub mod circulation;
pub mod digestion;
pub mod heart;
#[cfg(not(target_arch = "wasm32"))]
pub mod models;
use std::f64::consts::{LN_2, TAU};

#[unsafe(no_mangle)]
pub extern "C" fn peak(ka: f64, ke: f64) -> f64 {
    let delta = (ka - ke).abs();
    if delta == 0.0 {
        1.0 / ka
    } else {
        (delta / ka.min(ke)).ln_1p() / delta
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn systemic(ka: f64, ke: f64, hours: f64) -> f64 {
    let delta = (ka - ke).abs();
    let area = if delta == 0.0 {
        hours
    } else {
        -(-delta * hours).exp_m1() / delta
    };
    ka * (-ka.min(ke) * hours).exp() * area
}

#[unsafe(no_mangle)]
pub extern "C" fn remaining(ka: f64, hours: f64) -> f64 {
    (-ka * hours).exp()
}

#[unsafe(no_mangle)]
pub extern "C" fn oral_signal(
    signal: u32,
    minutes: f64,
    half_life: f64,
    ka: f64,
    dose: f64,
    litres: f64,
) -> f64 {
    if !(0.0..=1440.0).contains(&minutes)
        || !matches!(half_life, 3.0 | 5.0 | 8.0)
        || ka <= 0.0
        || litres <= 0.0
    {
        return f64::NAN;
    }
    let hours = minutes / 60.0;
    let ke = LN_2 / half_life;
    let gut = dose * remaining(ka, hours);
    let blood = dose * systemic(ka, ke, hours);
    match signal {
        0 => gut,
        1 => blood,
        2 => (dose - gut - blood).max(0.0),
        3 => blood / litres,
        4 => ke * blood,
        _ => f64::NAN,
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn cycle(phase: f64, dt: f64, first: f64, last: f64, span: f64) -> f64 {
    let mean = if span > 0.0 {
        first + (last - first) * dt / (2.0 * span)
    } else {
        first
    };
    (1.0 - (TAU * (phase + dt * mean / 60.0)).cos()) / 2.0
}

#[unsafe(no_mangle)]
pub extern "C" fn source_time(from: f64, to: f64, progress: f64) -> f64 {
    if progress >= 1.0 {
        to
    } else {
        from + progress.max(0.0) * (to - from)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn stable_near_equal_rates() {
        for d in [0.0, 1e-12, -1e-12] {
            assert!((peak(4.0, 4.0 + d) - 0.25).abs() < 1e-11);
            assert!((systemic(4.0, 4.0 + d, 0.25) - (-1.0f64).exp()).abs() < 1e-11);
        }
    }
    #[test]
    fn balance() {
        for half in [3.0, 5.0, 8.0] {
            for t in 0..1441 {
                let sum: f64 = (0..3)
                    .map(|i| oral_signal(i, t as f64, half, 4.0, 100.0, 49.0))
                    .sum();
                assert!((sum - 100.0).abs() < 1e-10);
            }
        }
        assert!(oral_signal(0, 0.0, 0.0, 4.0, 100.0, 49.0).is_nan());
    }
}
