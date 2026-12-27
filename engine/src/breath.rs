pub mod driven;
mod feedback;
use crate::heart::{BPM, with_beat};
use std::{cell::OnceCell, f64::consts::TAU};

pub const RATE: f64 = 11.9;
const SAMPLES: usize = 512;
const TIDAL: f64 = 500.;
const DEAD: f64 = 150.;
const BASE: f64 = 2300.;
const DRY_PRESSURE: f64 = 760. - 47.;
const STPD: f64 = DRY_PRESSURE / 760. * 273.15 / 310.15;
const AIR: [f64; 2] = [0.2095, 0.0004];
const CAPACITY: [f64; 3] = [100., 1000., 3900.];

#[derive(Clone, Copy)]
struct Gas {
    air: f64,
    blood: [f64; 3],
    exchange: f64,
    inspired: f64,
    expired: f64,
    metabolic: f64,
}

impl Gas {
    fn new(fraction: f64, arterial: f64, venous: f64) -> Self {
        Self {
            air: BASE * STPD * fraction,
            blood: [100. * arterial, 1000. * arterial, 3900. * venous],
            exchange: 0.,
            inspired: 0.,
            expired: 0.,
            metabolic: 0.,
        }
    }
    fn clear(&mut self) {
        self.exchange = 0.;
        self.inspired = 0.;
        self.expired = 0.;
        self.metabolic = 0.;
    }
    fn content(&self, i: usize) -> f64 {
        self.blood[i] / CAPACITY[i]
    }
    fn total(&self) -> f64 {
        self.air + self.blood.iter().sum::<f64>()
    }
}

#[derive(Clone, Copy)]
struct Lung {
    gases: [Gas; 2],
    volume: f64,
    ventilation: f64,
    transfer: [f64; 2],
    uptake: f64,
}

fn equilibrium(index: usize, pressure: f64) -> f64 {
    if index == 0 {
        let hill = (pressure.max(0.) / 26.8).powf(2.7);
        0.201 * hill / (1. + hill) + 0.000031 * pressure
    } else {
        0.48 + 0.005 * (pressure - 40.)
    }
}

struct Settings {
    flow: f64,
    demand: f64,
    conductance: f64,
}

impl Lung {
    fn new() -> Self {
        Self {
            gases: [Gas::new(0.14, 0.197, 0.154), Gas::new(0.055, 0.48, 0.514)],
            volume: BASE,
            ventilation: 0.,
            transfer: [0.; 2],
            uptake: 0.,
        }
    }
    fn advance(&mut self, phase: f64, dt: f64, cfg: &Settings) {
        let volume = BASE + 0.5 * (TIDAL - DEAD) * (1. - (phase * TAU).cos());
        self.ventilate(volume, dt, cfg);
        self.ventilation = TAU * RATE / 60. * (TIDAL - DEAD) * 0.5 * (TAU * phase).sin();
    }
    fn ventilate(&mut self, volume: f64, dt: f64, cfg: &Settings) {
        let previous = self.volume * STPD;
        let delta = (volume - self.volume) * STPD;
        let metabolic = (cfg.demand / 60.).min(cfg.flow * self.gases[0].content(1) * 0.92);
        for (i, gas) in self.gases.iter_mut().enumerate() {
            let fraction = gas.air / previous;
            let exchange =
                cfg.conductance * (equilibrium(i, fraction * DRY_PRESSURE) - gas.content(0));
            let turn = [metabolic, -0.8 * metabolic][i];
            let change = gas.blood.map(|v| v * dt * cfg.flow);
            let [lung, arterial, venous] = std::array::from_fn(|j| change[j] / CAPACITY[j]);
            let uptake = (dt * exchange).clamp(-gas.blood[0] + lung, gas.air * 0.9);
            let inspiratory = AIR[i] * delta.max(0.);
            let expiratory = fraction * (-delta).max(0.);
            gas.air += inspiratory - expiratory - uptake;
            gas.blood[0] += venous - lung + uptake;
            gas.blood[1] += lung - arterial;
            gas.blood[2] += arterial - venous - dt * turn;
            gas.inspired += inspiratory;
            gas.expired += expiratory;
            gas.exchange += uptake;
            gas.metabolic += dt * turn;
            self.transfer[i] = uptake / dt;
        }
        self.volume = volume;
        self.ventilation = delta / (dt * STPD);
        self.uptake = metabolic;
    }
    fn signal(&self, signal: usize) -> f64 {
        let gas = self.gases[signal % 2];
        let excursion = (self.volume - BASE) / (TIDAL - DEAD);
        match signal {
            0 => excursion,
            1 => BASE + excursion * TIDAL,
            2 => self.ventilation * TIDAL / (TIDAL - DEAD),
            3 => self.ventilation,
            4 | 5 => gas.air / (self.volume * STPD) * DRY_PRESSURE,
            6 | 7 => gas.content(0),
            8 | 9 => gas.content(1),
            10 | 11 => gas.content(2),
            12 | 13 => self.transfer[signal % 2],
            14 => self.uptake,
            15 => self.uptake * 0.8,
            16 | 17 => gas.exchange,
            18 | 19 => gas.inspired,
            20 | 21 => gas.expired,
            22 | 23 => gas.metabolic,
            24 | 25 => gas.total(),
            _ => f64::NAN,
        }
    }
}

fn cycle(settings: &Settings, n: usize) -> Vec<Lung> {
    let mut lung = Lung::new();
    let dt = 60. / (RATE * n as f64);
    let mut delta = [0.; 2];
    for k in 0..1024 {
        let start = lung.gases;
        for j in 1..=n {
            lung.advance(j as f64 / n as f64, dt, settings)
        }
        let previous = delta;
        delta = std::array::from_fn(|i| lung.gases[i].total() - start[i].total());
        if delta.iter().all(|v| v.abs() < 1e-9) {
            break;
        }
        // Accelerate slow equilibration only during initialization, before recording transfers.
        if k % 24 == 23 {
            for (i, gas) in lung.gases.iter_mut().enumerate() {
                let ratio = delta[i] / previous[i];
                if !(0.5..0.995).contains(&ratio) {
                    continue;
                }
                let factor = ratio / (1. - ratio);
                let air = gas.air + factor * (gas.air - start[i].air);
                let blood = std::array::from_fn(|j| {
                    gas.blood[j] + factor * (gas.blood[j] - start[i].blood[j])
                });
                if air > 0. && blood.iter().all(|v| *v > 0.) {
                    gas.air = air;
                    gas.blood = blood;
                }
            }
        }
    }
    for gas in &mut lung.gases {
        gas.clear()
    }
    let mut rows = vec![lung];
    for j in 1..=n {
        lung.advance(j as f64 / n as f64, dt, settings);
        rows.push(lung);
    }
    rows
}

thread_local! { static BREATH: OnceCell<Vec<Lung>> = const { OnceCell::new() }; }

#[unsafe(no_mangle)]
pub extern "C" fn dead_space_ml() -> f64 {
    DEAD
}

#[unsafe(no_mangle)]
pub extern "C" fn respiratory(phase: f64, signal: usize) -> f64 {
    if !(0.0..=1.).contains(&phase) {
        return f64::NAN;
    }
    BREATH.with(|cache| {
        let rows = cache.get_or_init(|| {
            let flow = with_beat(BPM, |beat| beat.stroke() * BPM / 60.);
            cycle(
                &Settings {
                    flow,
                    demand: 250.,
                    conductance: 1800.,
                },
                SAMPLES,
            )
        });
        let x = phase * SAMPLES as f64;
        let i = (x as usize).min(SAMPLES - 1);
        let a = rows[i].signal(signal);
        let b = rows[i + 1].signal(signal);
        a + (b - a) * (x - i as f64)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn flow_and_both_gases_balance() {
        let cfg = Settings {
            flow: 5800. / 60.,
            demand: 250.,
            conductance: 1800.,
        };
        let rows = cycle(&cfg, SAMPLES);
        let fine = cycle(&cfg, SAMPLES * 2);
        let start = rows[0];
        for (row, refined) in rows.iter().zip(fine.iter().step_by(2)) {
            for (j, g) in row.gases.iter().enumerate() {
                let initial = start.gases[j];
                assert!(g.blood.iter().all(|v| *v >= 0.) && g.air >= 0.);
                assert!(
                    (g.total() - initial.total() - g.inspired + g.expired + g.metabolic).abs()
                        < 1e-8
                );
                assert!((g.air - initial.air - g.inspired + g.expired + g.exchange).abs() < 1e-8);
                assert!((row.signal(4 + j) - refined.signal(4 + j)).abs() < 0.2);
            }
        }
        let end = rows.last().unwrap();
        assert!(rows[SAMPLES / 4].ventilation > 0. && rows[3 * SAMPLES / 4].ventilation < 0.);
        assert!((end.gases[0].exchange * RATE - 250.).abs() < 0.02);
        assert!((end.gases[1].exchange * RATE + 200.).abs() < 0.02);
        assert!(end.signal(8) > end.signal(10) && end.signal(9) < end.signal(11));
    }

    #[test]
    fn perfusion_continues_without_exchange_and_demand_changes_return() {
        let mut cfg = Settings {
            flow: 5800. / 60.,
            demand: 250.,
            conductance: 0.,
        };
        let mut lung = Lung::new();
        let start = lung.gases[0].blood;
        lung.advance(0.01, 0.01, &cfg);
        assert_ne!(lung.gases[0].blood, start);
        assert_eq!(lung.transfer, [0.; 2]);
        cfg.conductance = 1800.;
        let rest = cycle(&cfg, SAMPLES)[0];
        cfg.demand = 300.;
        let active = cycle(&cfg, SAMPLES)[0];
        assert!(active.signal(10) < rest.signal(10));
        assert!(active.signal(11) > rest.signal(11));
    }
}
