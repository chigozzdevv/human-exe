use super::{
    BASE, BPM, DEAD, DRY_PRESSURE, Lung, RATE, STPD, Settings, TAU, TIDAL, cycle, with_beat,
};
use std::cell::RefCell;

const INPUT: usize = 6;
const OUTPUT: usize = 41;
const STEP: f64 = 0.0125;
const MAX_SAMPLES: usize = 12_000;
use crate::circulation::REST_SHARE;

#[derive(Clone, Copy)]
struct Wave {
    lung: Lung,
    phase: f64,
    pulse: f64,
    drive: f64,
    feedback: [f64; 2],
    volume: f64,
    flow: f64,
    output: f64,
    share: f64,
    perfusion: [f64; 2],
    consumed: f64,
    venous: [f64; 2],
    demand: f64,
}

impl Wave {
    fn new(stroke: f64, first: f64) -> Self {
        let output = stroke * BPM / 60.;
        let lung = cycle(
            &Settings {
                flow: output,
                demand: 250.,
                conductance: 1800.,
            },
            512,
        )[0];
        let mut value = Self {
            lung,
            phase: 0.,
            pulse: 0.,
            drive: TIDAL - DEAD,
            feedback: [0.; 2],
            volume: if first > 0. { first } else { BASE },
            flow: 0.,
            output,
            share: REST_SHARE,
            perfusion: [0.; 2],
            consumed: 0.,
            venous: [lung.signal(10), lung.signal(11)],
            demand: 250.,
        };
        if first > 0. {
            let v = first - DEAD;
            for g in &mut value.lung.gases {
                g.air *= v / value.lung.volume;
            }
            value.lung.volume = v;
        }
        value
    }
    fn advance(
        &mut self,
        dt: f64,
        control: [f64; INPUT],
        stroke: f64,
        conductance: f64,
        reflex: &mut super::feedback::Feedback,
    ) {
        let [t, rate, breaths, demand, measured, output] = control;
        let feedback = reflex.step((t - dt).max(0.), dt, self.lung.signal(5));
        self.feedback = reflex.signals;
        self.pulse += rate * dt / 60.;
        self.phase += breaths * dt / 60.;
        self.output = if output > 0. {
            output
        } else {
            rate * stroke / 60.
        };
        self.demand = demand;
        let old = self.volume;
        let gas_volume = if measured > 0. {
            self.volume = measured;
            measured - DEAD
        } else {
            let requested = (TIDAL - DEAD) * demand / 250. * RATE / breaths * feedback;
            self.drive += (requested.clamp(100., 2500.) - self.drive) * (1. - (-dt / 5.).exp());
            let expansion = 0.5 * (1. - (TAU * self.phase).cos());
            self.volume = BASE + (self.drive + DEAD) * expansion;
            BASE + self.drive * expansion
        };
        self.flow = (self.volume - old) / dt;
        let arterial = [self.lung.signal(8), self.lung.signal(9)];
        self.lung.ventilate(
            gas_volume,
            dt,
            &Settings {
                flow: self.output,
                demand,
                conductance,
            },
        );
        self.allocate(arterial, demand);
        self.perfusion[0] += dt * self.output * self.share;
        self.perfusion[1] += dt * self.output * (1. - self.share);
    }

    fn allocate(&mut self, arterial: [f64; 2], demand: f64) {
        let effort = ((demand - 250.) / 1800.).clamp(0., 1.);
        self.share = REST_SHARE + (0.82 - REST_SHARE) * effort.sqrt();
        let working = self.share * self.output;
        let other = self.output - working;
        let total = self.lung.uptake;
        let basal = (250. / 60.) * (1. - REST_SHARE);
        self.consumed = (total - basal).clamp(
            (total - 0.93 * other * arterial[0]).max(0.),
            0.93 * working * arterial[0],
        );
        self.venous = [
            arterial[0] - self.consumed / working,
            arterial[1] + 0.8 * self.consumed / working,
        ];
    }

    fn sample(mut self, control: [f64; INPUT], stroke: f64, exchange: f64) -> [f64; OUTPUT] {
        self.output = if control[5] > 0. {
            control[5]
        } else {
            control[1] * stroke / 60.
        };
        self.demand = control[3];
        let arterial = [self.lung.signal(8), self.lung.signal(9)];
        self.lung.uptake = (self.demand / 60.).min(0.92 * self.output * arterial[0]);
        self.allocate(arterial, self.demand);
        for j in 0..2 {
            self.lung.transfer[j] = exchange
                * (super::equilibrium(j, self.lung.signal(4 + j)) - self.lung.signal(6 + j));
        }
        let mut row = self.row(control[0]);
        row[40] = control[1];
        row
    }

    fn row(&self, t: f64) -> [f64; OUTPUT] {
        let mut v = [0.; OUTPUT];
        v[0] = t;
        v[1] = self.volume;
        v[2] = self.flow;
        v[3] = self.lung.ventilation;
        for (i, g) in self.lung.gases.iter().enumerate() {
            v[4 + i] = g.air / (self.lung.volume * STPD) * DRY_PRESSURE;
            for k in (6..26).step_by(2) {
                v[k + i] = self.lung.signal(k + i)
            }
        }
        v[26] = self.phase;
        v[27] = self.pulse;
        v[28] = self.output;
        v[29] = self.share;
        v[30] = self.consumed;
        v[31] = self.venous[0];
        v[32] = self.venous[1];
        v[33] = self.demand;
        v[34] = self.lung.volume;
        v[35..37].copy_from_slice(&self.perfusion);
        v[37] = self.drive;
        v[38..40].copy_from_slice(&self.feedback);
        v
    }
}

fn compute(v: &[f64], dt: f64, exchange: f64) -> Option<Vec<f64>> {
    if v.len() < INPUT * 2
        || !v.len().is_multiple_of(INPUT)
        || v.len() > MAX_SAMPLES * INPUT
        || v[0] != 0.
        || !v.iter().all(|x| x.is_finite())
    {
        return None;
    }
    let mut prev = -1.;
    let first = v[4];
    for row in v.chunks_exact(INPUT) {
        if row[0] - prev < 1e-6
            || row[0] > 3600.
            || !(35.0..=210.).contains(&row[1])
            || !(2.0..=65.).contains(&row[2])
            || !(30.0..=3500.).contains(&row[3])
            || (row[4] != 0. && !(650.0..=8000.).contains(&row[4]))
            || (row[4] == 0.) != (first == 0.)
            || (row[5] == 0.) != (v[5] == 0.)
            || (row[5] != 0. && !(25.0..=500.).contains(&row[5]))
        {
            return None;
        }
        prev = row[0]
    }
    let stroke = with_beat(BPM, |b| b.stroke());
    let mut wave = Wave::new(stroke, first);
    let mut reflex = super::feedback::Feedback::default();
    if first > 0. {
        wave.flow = (v[INPUT + 4] - first) / v[INPUT];
        wave.lung.ventilation = wave.flow;
    }
    let mut out = Vec::with_capacity(((prev * 12.) as usize + v.len() / INPUT + 1) * OUTPUT);
    out.extend_from_slice(&wave.sample(v[..INPUT].try_into().ok()?, stroke, exchange));
    for pair in v.windows(2 * INPUT).step_by(INPUT) {
        let (a, b) = pair.split_at(INPUT);
        let seconds = b[0] - a[0];
        let intervals = (seconds * 10.).ceil() as usize;
        let steps = (seconds / (dt * intervals as f64)).ceil() as usize;
        let count = steps * intervals;
        for i in 1..=count {
            let fraction = i as f64 / count as f64;
            let level = std::array::from_fn(|j| {
                let at = if (1..=3).contains(&j) || j == 5 {
                    fraction - 0.5 / count as f64
                } else {
                    fraction
                };
                a[j] + (b[j] - a[j]) * at
            });
            wave.advance(seconds / count as f64, level, stroke, exchange, &mut reflex);
            if i % steps == 0 {
                // Midpoints drive each integration step while the display uses the exact endpoint.
                let sample = std::array::from_fn(|j| {
                    if i == count {
                        b[j]
                    } else {
                        a[j] + (b[j] - a[j]) * fraction
                    }
                });
                let row = wave.sample(sample, stroke, exchange);
                if row.iter().any(|x| !x.is_finite()) {
                    return None;
                }
                out.extend_from_slice(&row)
            }
        }
    }
    Some(out)
}

thread_local! {
    static TRACE:RefCell<Vec<f64>>=const{RefCell::new(Vec::new())};
    static ROWS:RefCell<Vec<f64>>=const{RefCell::new(Vec::new())};
}

#[unsafe(no_mangle)]
pub extern "C" fn lung_input(n: usize) -> *mut f64 {
    TRACE.with(|trace| {
        let mut source = trace.borrow_mut();
        source.clear();
        if !(2..=MAX_SAMPLES).contains(&n) {
            return std::ptr::null_mut();
        }
        source.resize(n * INPUT, f64::NAN);
        source.as_mut_ptr()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn lung_compute() -> *const f64 {
    ROWS.with(|rows| {
        let mut output = rows.borrow_mut();
        output.clear();
        match TRACE.with(|source| compute(&source.borrow(), STEP, 1800.)) {
            Some(data) => {
                *output = data;
                output.as_ptr()
            }
            None => std::ptr::null(),
        }
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn lung_length() -> usize {
    ROWS.with(|v| v.borrow().len())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn working_blood_returns_to_the_shared_reservoir() {
        let control = [
            0., BPM, RATE, 250., 0., 0., 30., 120., 19., 950., 0., 0., 120., 130., 20., 1050., 0.,
            0., 180., BPM, RATE, 250., 0., 0.,
        ];
        let rows = compute(&control, STEP, 1800.).unwrap();
        let start = &rows[..OUTPUT];
        let active = &rows[1200 * OUTPUT..];
        assert!(active[29] > start[29] && active[31] < start[31] && active[32] > start[32]);
        let fine = compute(&control, STEP / 2., 1800.).unwrap();
        for (row, reference) in rows.chunks_exact(OUTPUT).zip(fine.chunks_exact(OUTPUT)) {
            for i in 0..2 {
                assert!(
                    (row[24 + i] - start[24 + i] - row[18 + i] + row[20 + i] + row[22 + i]).abs()
                        < 1e-7
                );
                assert!((row[4 + i] - reference[4 + i]).abs() < 0.32);
                assert!(row[31 + i] >= 0.);
            }
            assert!(row[14] * 60. <= row[33] + 1e-8);
        }
    }

    #[test]
    fn perfusion_uses_integrated_output_even_when_the_pulse_does_not_change() {
        let mut v = [
            0., 80., 13., 320., 0., 80., 7., 80., 13., 320., 0., 145., 18., 80., 13., 320., 0.,
            110.,
        ];
        let wave = compute(&v, STEP, 1800.).unwrap();
        let last = &wave[wave.len() - OUTPUT..];
        let total = 7. * (80. + 145.) / 2. + 11. * (145. + 110.) / 2.;
        assert!((last[35] + last[36] - total).abs() < 1e-8);
        assert_eq!([last[28], last[40]], [110., 80.]);
        let mut fixed = v;
        for r in fixed.chunks_exact_mut(INPUT) {
            r[5] = 80.;
        }
        let other = compute(&fixed, STEP, 1800.).unwrap();
        assert!((last[10] - other[other.len() - OUTPUT + 10]).abs() > 1e-5);
        v[11] = 0.;
        assert!(compute(&v, STEP, 1800.).is_none());
        v[11] = -4.;
        assert!(compute(&v, STEP, 1800.).is_none());
    }

    #[test]
    fn measured_breath_reverses_while_blood_keeps_flowing() {
        let v = [
            0., BPM, RATE, 250., 2200., 0., 1., BPM, RATE, 250., 5400., 0., 3., BPM, RATE, 250.,
            2200., 0.,
        ];
        let rows = compute(&v, STEP, 0.).unwrap();
        assert!(rows[OUTPUT + 2] > 0.);
        for r in rows.chunks_exact(OUTPUT) {
            assert!(r[28] > 0.);
            assert_eq!([r[12], r[13]], [0., 0.]);
        }
        assert!(rows[rows.len() - OUTPUT + 2] < 0.);
        assert!(compute(&v[..INPUT], STEP, 1800.).is_none());
        assert!(
            compute(
                &[0., 72., 12., 254., 0., 0., 1., 72., 12., 254., 2000., 0.],
                STEP,
                1800.
            )
            .is_none()
        );
    }
}
