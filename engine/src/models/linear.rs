use nalgebra::{DMatrix, DVector};
use std::collections::HashMap;

pub type Samples = Vec<Vec<f64>>;
#[derive(Clone, Copy)]
pub struct Input {
    pub at: f64,
    pub site: usize,
    pub amount: f64,
    pub duration: f64,
}
pub fn pulse(at: f64, site: usize, amount: f64) -> Input {
    Input {
        at,
        site,
        amount,
        duration: 0.0,
    }
}
pub fn infusion(at: f64, site: usize, amount: f64, duration: f64) -> Input {
    Input {
        at,
        site,
        amount,
        duration,
    }
}

pub struct Model(pub DMatrix<f64>);
impl Model {
    pub fn new(n: usize) -> Self {
        Self(DMatrix::zeros(n, n))
    }
    pub fn transfer(&mut self, a: usize, b: usize, rate: f64) {
        self.0[(b, a)] += rate;
        self.remove(a, rate);
    }
    pub fn remove(&mut self, site: usize, rate: f64) {
        self.0[(site, site)] -= rate;
    }
    pub fn exchange(&mut self, a: usize, b: usize, va: f64, vb: f64, q: f64) {
        self.transfer(a, b, q / va);
        self.transfer(b, a, q / vb);
    }
    pub fn run(&self, times: &[f64], inputs: &[Input], interval: Option<f64>) -> Samples {
        let n = self.0.ncols();
        let initial = if let Some(period) = interval {
            let rhs = self
                .solve(&[period], inputs, DVector::zeros(n))
                .pop()
                .unwrap();
            let system = DMatrix::identity(n, n) - (&self.0 * period).exp();
            system
                .lu()
                .solve(&DVector::from_vec(rhs))
                .expect("nonperiodic system")
        } else {
            DVector::zeros(n)
        };
        self.solve(times, inputs, initial)
    }

    // An extra coordinate represents continuous input between exact schedule boundaries.
    pub(super) fn solve(&self, times: &[f64], inputs: &[Input], initial: DVector<f64>) -> Samples {
        let n = initial.len();
        let mut y = initial.insert_row(n, 1.0);
        let mut grid = times.to_vec();
        for x in inputs {
            grid.extend([x.at, x.at + x.duration]);
        }
        grid.sort_by(f64::total_cmp);
        grid.dedup();
        let mut t = 0.0;
        let mut values = Vec::with_capacity(times.len());
        let mut a = DMatrix::zeros(n + 1, n + 1);
        a.view_mut((0, 0), (n, n)).copy_from(&self.0);
        let mut steps = HashMap::new();
        for u in grid {
            if u > t {
                let dt = u - t;
                let step = steps.entry(dt.to_bits()).or_insert_with(|| (&a * dt).exp());
                y = &*step * y;
                y[n] = 1.0;
            }
            for x in inputs {
                if x.duration == 0.0 {
                    if x.at == u {
                        y[x.site] += x.amount;
                    }
                } else if u == x.at || u == x.at + x.duration {
                    let rate = x.amount / x.duration;
                    a[(x.site, n)] += if u == x.at { rate } else { -rate };
                    steps.clear();
                }
            }
            if times.get(values.len()) == Some(&u) {
                values.push(y.as_slice()[..n].to_vec());
            }
            t = u;
        }
        assert_eq!(values.len(), times.len());
        values
    }
}

struct Exposure {
    amount: f64,
    rates: Vec<f64>,
    cl: f64,
    vc: f64,
    peripheral: Option<(f64, f64)>,
    scale: f64,
    interval: Option<f64>,
    lag: f64,
    duration: f64,
    repeats: usize,
}
impl Exposure {
    fn oral(amount: f64, ka: f64, cl: f64, vc: f64) -> Self {
        Self {
            amount,
            rates: vec![ka],
            cl,
            vc,
            peripheral: None,
            scale: 1000.0,
            interval: None,
            lag: 0.0,
            duration: 0.0,
            repeats: 1,
        }
    }
    fn iv(mut self, duration: f64, repeats: usize) -> Self {
        self.rates.clear();
        self.duration = duration;
        self.repeats = repeats;
        self
    }
    fn lag(mut self, h: f64) -> Self {
        self.lag = h;
        self
    }
    fn scale(mut self, x: f64) -> Self {
        self.scale = x;
        self
    }
    fn exchange(mut self, volume: f64, flow: f64) -> Self {
        self.peripheral = Some((volume, flow));
        self
    }
    fn steady(mut self, interval: f64) -> Self {
        self.interval = Some(interval);
        self
    }
    fn stages(mut self, rates: Vec<f64>) -> Self {
        self.rates = rates;
        self
    }
    fn compartments(&self, collect: bool) -> Model {
        let c = self.rates.len();
        let sink = c + 1 + usize::from(self.peripheral.is_some());
        let mut model = Model::new(sink + usize::from(collect));
        for (i, &k) in self.rates.iter().enumerate() {
            model.transfer(i, i + 1, k);
        }
        if collect {
            model.transfer(c, sink, self.cl / self.vc);
        } else {
            model.remove(c, self.cl / self.vc);
        }
        if let Some((vol, q)) = self.peripheral {
            model.exchange(c, c + 1, self.vc, vol, q);
        }
        model
    }
    fn sample(self, time: &[f64]) -> Samples {
        let c = self.rates.len();
        let model = self.compartments(false);
        let h = *time.last().unwrap();
        let inputs: Vec<_> = (0..self.repeats)
            .map(|i| infusion(h * i as f64 + self.lag, 0, self.amount, self.duration))
            .collect();
        let grid: Vec<_> = time
            .iter()
            .map(|t| t + h * (self.repeats - 1) as f64)
            .collect();
        model
            .run(&grid, &inputs, self.interval)
            .iter()
            .map(|row| vec![row[c] * self.scale / self.vc])
            .collect()
    }
}

fn protocol(id: &str, selection: usize) -> Option<Exposure> {
    let oral = Exposure::oral;
    let case = match id {
        "amlodipine" => oral(5., 0.215, 23.4, 1060.).exchange(465., 26.6).lag(0.315),
        "hydrochlorothiazide" => oral(12.5, 0.364, 20.3, 27.7)
            .exchange(174., 18.3)
            .lag(0.419),
        "metoprolol" => oral(12.5, 0.235, 126., 570.).steady(12.),
        "lisinopril" => oral(10., 0.104, 0.251 * 70., 36.7).steady(24.),
        "metformin" => oral(500., 0.41, 52.6, 113.).scale(1.),
        "escitalopram" => oral(20., 3.6, 19., 800.)
            .exchange(470., 98.)
            .lag(0.93)
            .scale(1.),
        "gabapentin" => oral(300. * 823. / 1420., 0.778, 5.73, 44.61).scale(1.),
        "semaglutide" => oral(1e6 / 4113.6, 0.0286, 0.0478, 12.2)
            .scale(1.)
            .steady(168.),
        "levocetirizine" => oral(5., 0., 2.94, 1.07)
            .stages(vec![9.87, 28.41, 11.53, 11.29, 0.9])
            .exchange(28.12, 13.8)
            .lag(0.08),
        "doxycycline" => oral(100., 2., 4.63, 55.2)
            .stages(vec![2., 2.])
            .exchange(49.8, 11.3),
        "rifampicin" => {
            let mut rates = vec![20. / (1.6 * 0.73); 20];
            rates.push(1.1);
            oral(600., 0., 11., 50.).stages(rates).steady(24.).scale(1.)
        }
        "ondansetron" => {
            let vc = 8.08 + 0.31 * 70.;
            oral(8., 0., 5.72 + 0.36 * 70. - 0.17 * 35., vc)
                .iv(0.25, 1)
                .exchange(4.79 + 1.88 * 70. + 0.133 * 35. - vc, -22.3 + 3.89 * 70.)
        }
        "ciprofloxacin" => oral(400., 0., 25.4, 91.1)
            .iv(1., 3)
            .exchange(164., 91.9)
            .scale(1.),
        "liraglutide" => oral(1.2, 0.154, 0.013 * 70., 0.16 * 70.)
            .steady(24.)
            .scale(1.),
        #[expect(
            clippy::approx_constant,
            reason = "3.14 is the published reference volume"
        )]
        "empagliflozin" => oral(10., 0.196, 10.6, 3.14 * 1.25_f64.powf(1.04))
            .exchange(70.6, 6.34)
            .lag(0.5)
            .steady(24.)
            .scale(1e6 / 450.91),
        "paracetamol" => {
            let (delay, absorption) = if selection == 0 {
                (1., 1.)
            } else {
                (4.63, 1.87)
            };
            oral(
                859.,
                std::f64::consts::LN_2 * 60. / (11.5 * absorption),
                24.,
                43.7,
            )
            .exchange(29.7, 43.5)
            .scale(1.)
            .lag(5.3 * delay / 60.)
        }
        _ => return None,
    };
    Some(case)
}

pub fn exposure(id: &str, selection: usize, time: &[f64]) -> Option<Samples> {
    Some(protocol(id, selection)?.sample(time))
}

// Trace a unit of the current input separately from any earlier doses in the source curve.
pub(super) fn current(id: &str, selection: usize) -> Option<(Model, Input, usize)> {
    let case = protocol(id, selection)?;
    let input = infusion(case.lag, 0, 1., case.duration);
    Some((case.compartments(true), input, case.rates.len()))
}

pub fn disposition(id: &str, selection: usize, time: &[f64]) -> Option<Vec<[f64; 2]>> {
    let (system, input, central) = current(id, selection)?;
    let rows = system.run(time, &[input], None);
    Some(
        rows.into_iter()
            .map(|row| {
                assert!(row.iter().all(|y| *y >= -1e-8));
                assert!(row.iter().sum::<f64>() <= 1. + 1e-8);
                [
                    row[central].clamp(0., 1.),
                    row.last().unwrap().clamp(0., 1.),
                ]
            })
            .collect(),
    )
}

// The fraction entering the central compartment excludes any doses from preceding intervals.
pub fn delivery(id: &str, selection: usize, time: &[f64]) -> Option<Vec<f64>> {
    let (rates, lag, duration) = match (id, selection) {
        ("regular-human-insulin", 0) => (super::kinetics::INSULIN_TRANSFER.to_vec(), 0., 0.),
        ("tirzepatide", 0) => (vec![super::response::TIRZEPATIDE_KA / 168.], 0., 0.),
        _ => {
            let case = protocol(id, selection)?;
            (case.rates, case.lag, case.duration)
        }
    };
    let n = rates.len();
    let mut system = Model::new(n + 1);
    for (i, k) in rates.iter().enumerate() {
        system.transfer(i, i + 1, *k);
    }
    let input = infusion(lag, 0, 1., duration);
    let rows = system.run(time, &[input], None);
    Some(
        rows.into_iter()
            .map(|row| {
                assert!(row.iter().all(|y| *y >= -1e-9));
                assert!(row.iter().sum::<f64>() <= 1. + 1e-9);
                row[n].clamp(0., 1.)
            })
            .collect(),
    )
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn accounts_for_parent_material() {
        let times: Vec<_> = (0..=720).map(|i| i as f64 / 60.).collect();
        for (id, index) in [
            ("paracetamol", 0),
            ("paracetamol", 1),
            ("metformin", 0),
            ("ondansetron", 0),
            ("semaglutide", 0),
        ] {
            let parent = exposure(id, index, &times).unwrap();
            let spec = protocol(id, index).unwrap();
            let flow = disposition(id, index, &times).unwrap();
            let delivered = delivery(id, index, &times).unwrap();
            assert!(flow.windows(2).all(|v| v[0][1] <= v[1][1] + 1e-9));
            for (i, &[central, cleared]) in flow.iter().enumerate() {
                let peripheral = delivered[i] - central - cleared;
                assert!(peripheral >= -1e-8);
                if spec.peripheral.is_none() {
                    assert!(peripheral.abs() < 1e-8);
                }
                if spec.interval.is_none() {
                    let amount = parent[i][0] * spec.vc / spec.scale;
                    assert!((amount - central * spec.amount).abs() < 1e-7);
                }
            }
        }
    }
    #[test]
    fn isolates_the_current_input() {
        let grid = [0., 0.25, 0.5, 1., 2., 4., 24.];
        let iv = delivery("ciprofloxacin", 0, &grid).unwrap();
        assert_eq!(iv, vec![0., 0.25, 0.5, 1., 1., 1., 1.]);
        let sc = delivery("semaglutide", 0, &grid).unwrap();
        assert!(exposure("semaglutide", 0, &grid).unwrap()[0][0] > 0.);
        for (t, u) in grid.iter().zip(&sc) {
            assert!((u - (1. - (-0.0286 * t).exp())).abs() < 1e-10);
        }
        let insulin = delivery("regular-human-insulin", 0, &grid).unwrap();
        let [a, b] = super::super::kinetics::INSULIN_TRANSFER;
        for (t, u) in grid.iter().zip(insulin) {
            let released = 1. - (b * (-a * t).exp() - a * (-b * t).exp()) / (b - a);
            assert!((u - released).abs() < 1e-10);
        }
        let enteric = delivery("amlodipine", 0, &grid).unwrap();
        assert_eq!(enteric[1], 0.);
        assert!((enteric[3] - (1. - (-0.215_f64 * (1. - 0.315)).exp())).abs() < 1e-10);
        let stages = delivery("doxycycline", 0, &grid).unwrap();
        for (t, u) in grid.iter().zip(stages) {
            assert!((u - (1. - (1. + 2. * t) * (-2. * t).exp())).abs() < 1e-10);
        }
    }
}
