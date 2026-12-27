use std::{cell::RefCell, f64::consts::TAU};

pub const BPM: f64 = 72.05;
pub const NODES: usize = 8;
pub const BED: f64 = 350.;
const SAMPLES: usize = 1024;
type Pools = [f64; NODES];

// Each pool drains into the next, from the right atrium around to the systemic veins.
const REST: Pools = [8., 13., 112., 156., 8., 10., 514., 2727.115];
const RESISTANCE: Pools = [0.005, 0.024, 0.062, 0.014, 0.005, 0.024, 0.88, 0.015];

fn activation(phase: f64, start: f64, duration: f64) -> f64 {
    let t = (phase - start).rem_euclid(1.) / duration;
    if t >= 1. {
        0.
    } else {
        (1. - (TAU * t).cos()) * 0.5
    }
}

fn pressure(vol: Pools, phase: f64) -> Pools {
    let a = activation(phase, 0.77, 0.23);
    let v = if phase < 0.32 {
        activation(phase, 0., 0.64)
    } else {
        activation((0.49 - phase).max(0.), 0., 0.34)
    };
    let stiffness = [
        0.08 + 0.16 * a,
        0.040 + 0.49 * v,
        1. / 5.,
        1. / 11.,
        0.129 + 0.18 * a,
        0.065 + 2.35 * v,
        1. / 1.45,
        1. / 90.,
    ];
    std::array::from_fn(|i| (vol[i] - REST[i]) * stiffness[i])
}

fn flux(p: Pools) -> Pools {
    std::array::from_fn(|i| {
        let drop = p[i] - p[(i + 1) % NODES];
        let gradient = if matches!(i, 0 | 1 | 4 | 5) {
            drop.max(0.)
        } else {
            drop
        };
        gradient / RESISTANCE[i]
    })
}

fn step(vol: Pools, flow: Pools, dt: f64) -> Pools {
    std::array::from_fn(|i| vol[i] + dt * (flow[(i + NODES - 1) % NODES] - flow[i]))
}

#[derive(Clone, Copy, Debug)]
pub struct Pulse {
    pub volume: Pools,
    pub pressure: Pools,
    pub flow: Pools,
    pub passed: Pools,
}

pub struct Beat {
    pub bpm: f64,
    pub rows: Vec<Pulse>,
    pub mean: Pools,
}

impl Beat {
    fn solve(bpm: f64, n: usize) -> Self {
        let dt = 60. / (bpm * n as f64);
        let mut volume = [65., 132., 190., 260., 64., 128., 650., 0.];
        volume[7] = 5000. - BED - volume.iter().sum::<f64>();
        let cycle = |i: usize, vol: Pools| {
            let first = flux(pressure(vol, i as f64 / n as f64));
            let mid = step(vol, first, dt * 0.5);
            flux(pressure(mid, (i as f64 + 0.5) / n as f64))
        };
        for _ in 0..180 {
            let start = volume;
            for i in 0..n {
                volume = step(volume, cycle(i, volume), dt);
            }
            if volume.iter().zip(start).all(|(a, b)| (a - b).abs() < 1e-9) {
                break;
            }
        }
        let mut passed = [0.; NODES];
        let mut rows = Vec::with_capacity(n + 1);
        let mut mean = [0.; NODES];
        for i in 0..=n {
            let pressure = pressure(volume, i as f64 / n as f64);
            rows.push(Pulse {
                volume,
                pressure,
                flow: flux(pressure),
                passed,
            });
            if i == n {
                break;
            }
            let q = cycle(i, volume);
            for j in 0..NODES {
                passed[j] += q[j] * dt;
                mean[j] += volume[j] / n as f64;
            }
            volume = step(volume, q, dt);
        }
        Beat { bpm, rows, mean }
    }
    pub fn stroke(&self) -> f64 {
        self.rows.last().unwrap().passed[5]
    }
    pub fn sample(&self, phase: f64) -> Pulse {
        let t = phase.clamp(0., 1.) * (self.rows.len() - 1) as f64;
        let i = (t as usize).min(self.rows.len() - 2);
        let u = t - i as f64;
        let interpolate = |a: Pools, b: Pools| std::array::from_fn(|j| a[j] + u * (b[j] - a[j]));
        let (a, b) = (self.rows[i], self.rows[i + 1]);
        let volume = interpolate(a.volume, b.volume);
        let pressure = pressure(volume, phase);
        Pulse {
            volume,
            pressure,
            flow: flux(pressure),
            passed: interpolate(a.passed, b.passed),
        }
    }
}

thread_local! {static BEAT: RefCell<Option<Beat>> = const { RefCell::new(None) };}

pub fn with_beat<T>(bpm: f64, read: impl FnOnce(&Beat) -> T) -> T {
    BEAT.with(|cache| {
        let mut cache = cache.borrow_mut();
        if !cache.as_ref().is_some_and(|b| b.bpm == bpm) {
            *cache = Some(Beat::solve(bpm, SAMPLES));
        }
        read(cache.as_ref().unwrap())
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn cardiac(bpm: f64, phase: f64, signal: usize) -> f64 {
    if !(45.0..=180.).contains(&bpm) || !(0.0..=1.).contains(&phase) {
        return f64::NAN;
    }
    with_beat(bpm, |beat| {
        let s = beat.sample(phase);
        let i = signal % NODES;
        match signal / NODES {
            0 => s.volume[i],
            1 => s.pressure[i],
            2 => s.flow[i],
            3 => s.passed[i],
            4 => beat.mean[i],
            5 => beat.stroke(),
            _ => f64::NAN,
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resting_flow_and_timestep_agree() {
        let base = Beat::solve(BPM, SAMPLES);
        let refined = Beat::solve(BPM, SAMPLES * 4);
        assert!((base.stroke() * BPM - 5800.).abs() < 0.1);
        assert!((base.stroke() - refined.stroke()).abs() < 0.01);
        for (a, b) in base.rows.iter().zip(refined.rows.iter().step_by(4)) {
            for (a, b) in a.volume.iter().zip(b.volume) {
                assert!((a - b).abs() < 0.02)
            }
        }
        assert!(cardiac(f64::NAN, 0., 0).is_nan());
        assert!(cardiac(BPM, -1., 0).is_nan());
    }

    #[test]
    fn beats_balance_at_every_checkpoint() {
        for bpm in [45., 75., 105., 150., 180.] {
            let beat = Beat::solve(bpm, SAMPLES);
            let start = beat.rows[0].volume;
            let end = beat.rows.last().unwrap();
            assert!(beat.stroke() > 0.);
            for row in &beat.rows {
                assert!((row.volume.iter().sum::<f64>() + BED - 5000.).abs() < 1e-7);
                assert!(row.volume.iter().all(|v| *v > 0.));
                for i in [0, 1, 4, 5] {
                    if row.pressure[i] <= row.pressure[i + 1] {
                        assert_eq!(row.flow[i], 0.)
                    }
                    assert!(row.flow[i] >= 0.);
                }
                for (v, balance) in row.volume.iter().zip(step(start, row.passed, 1.)) {
                    assert!((v - balance).abs() < 1e-7)
                }
            }
            for (v, s) in end.volume.iter().zip(start) {
                assert!((v - s).abs() < 1e-6)
            }
            for q in end.passed {
                assert!((q - beat.stroke()).abs() < 1e-6)
            }
        }
    }
}
