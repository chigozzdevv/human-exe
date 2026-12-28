use super::{linear::Samples, response::advance};

const BLOOD: usize = 1;
const BRAIN: usize = 2;
const SMALL: usize = 3;
const LARGE: usize = 4;
const HEART: usize = 5;
const KIDNEY: usize = 6;
const LIVER: usize = 7;
const LUNG: usize = 8;
const PANCREAS: usize = 10;
const SPLEEN: usize = 12;
const STOMACH: usize = 13;
const N: usize = 14;
const MEAL: usize = 2 * N;
const INTESTINE: usize = MEAL + 1;
const GASTRIC_LOSS: usize = MEAL + 2;
const HEPATIC_LOSS: usize = MEAL + 3;
const ALDEHYDE_LOSS: usize = MEAL + 4;
const POOL: f64 = 0.80 * 0.25 * 74.5 * 1000. / 46.0684;
type State = [f64; 2 * N + 5];
type Tissue = [f64; N];

struct Circulation {
    volume: Tissue,
    flow: Tissue,
    returns: [Tissue; 2],
}

fn partition(log_p: f64) -> Tissue {
    let composition = [
        (0.79, 0.002, 0.18),
        (0.0035, 0.00225, 0.945),
        (0.051, 0.0565, 0.77),
        (0.0487, 0.0163, 0.718),
        (0.0487, 0.0163, 0.718),
        (0.0115, 0.0166, 0.758),
        (0.0207, 0.0162, 0.783),
        (0.0348, 0.0252, 0.751),
        (0.003, 0.009, 0.811),
        (0.0238, 0.0072, 0.76),
        (0.0723, 0.0188, 0.66),
        (0.0284, 0.0111, 0.718),
        (0.0201, 0.0198, 0.788),
        (0.0338, 0.0182, 0.784),
    ];
    let weights = composition.map(|(neutral, lipid, water)| {
        10_f64.powf(log_p) * (neutral + 0.3 * lipid) + water + 0.7 * lipid
    });
    std::array::from_fn(|i| weights[i] / weights[BLOOD] * if i == 0 { 0.99 } else { 0.995 })
}

const AGE: f64 = 25.6;

impl Circulation {
    fn reference() -> Self {
        let bsa = 0.007184 * 74.5_f64.powf(0.425) * 180_f64.powf(0.725);
        let intestines = 3e-6 * 180_f64.powf(2.49);
        let mut masses = [
            14.9,
            (0.067 * bsa - 0.0025 * AGE + 1.7).exp(),
            (0.0078 * 180. - 0.0075 * AGE - 0.97).exp(),
            0.45 * intestines,
            0.55 * intestines,
            0.34 * bsa + 0.0018 * AGE - 0.36,
            0.33 - 0.00038 * AGE,
            (0.87 * bsa - 0.0014 * AGE - 1.).exp(),
            (0.028 * 180. + 0.0077 * AGE - 5.6).exp(),
            17.9 * bsa - 0.0667 * AGE - 1.22,
            0.103,
            (1.13 - 0.0058 * AGE).exp(),
            (1.13 * bsa - 3.93).exp(),
            1.05,
        ];
        let residual = 74.5 - masses.iter().sum::<f64>();
        masses[SMALL] += 0.1 * residual;
        masses[4] += 0.1 * residual;
        masses[11] += 0.8 * residual;
        let density = [
            0.916, 1.06, 1.035, 1.044, 1.044, 1.03, 1.05, 1.08, 1.05, 1.041, 1.045, 1.116, 1.054,
            1.05,
        ];
        let volume = std::array::from_fn(|i| masses[i] / density[i]);
        let co = (159. * bsa - 1.56 * AGE + 114.) / 60.;
        let mut flow = [
            0.044 * AGE + 3.9,
            0.,
            (3.5 - 0.48 * bsa).exp(),
            7.,
            7.,
            134. - 0.72 * 180.,
            0.29 * 180. - 8.7 * bsa - 0.081 * AGE - 13.,
            0.24 * (27.9 - 0.108 * AGE),
            0.,
            17.5,
            1.,
            5.,
            3.,
            0.,
        ]
        .map(|percent| co * percent / 100.);
        flow[STOMACH] = co - flow.iter().sum::<f64>();
        flow[LUNG] = co;
        let mut out = flow;
        out[BLOOD] = co;
        out[LIVER] += portal_sum(&flow);
        let returns = [-0.31, -0.34].map(|log_p| {
            let k = partition(log_p);
            std::array::from_fn(|i| out[i] / (volume[i] * if i == BLOOD { 1. } else { k[i] }))
        });
        Self {
            volume,
            flow,
            returns,
        }
    }

    fn circulation(&self, y: &State, derivative: &mut State, offset: usize) {
        let values = &y[offset..offset + N];
        let change = &mut derivative[offset..offset + N];
        let arterial = values[BLOOD] / self.volume[BLOOD];
        let turnover = self.returns[offset / N];
        let out = std::array::from_fn(|i| values[i] * turnover[i]);
        for i in 0..N {
            change[i] = arterial * self.flow[i] - out[i];
        }
        change[BLOOD] += out[LUNG];
        change[LIVER] += portal_sum(&out);
        change[LUNG] = venous_sum(&out) - out[LUNG];
    }

    fn rates(&self, y: &State) -> State {
        let mut dy = [0.; 2 * N + 5];
        self.circulation(y, &mut dy, 0);
        self.circulation(y, &mut dy, N);
        let drink = 0.20;
        let gastric = (0.7135 * drink * drink - 0.0985 * drink + 0.0112) * y[MEAL];
        let transit = (1.953 * drink * drink - 0.168 * drink + 0.0255) * y[MEAL];
        let enteric = (-0.006 * drink * drink + 0.0686 * drink + 0.0615) * y[INTESTINE];
        // Each exchange debits and credits the same amount regardless of tissue and lumen volumes.
        dy[MEAL] -= gastric + transit;
        dy[INTESTINE] += transit - enteric;
        dy[STOMACH] += gastric;
        dy[SMALL] += enteric;
        let metabolism = |site: usize, vmax: f64, km: f64| {
            let vol = self.volume[site % N];
            let c = y[site] / vol;
            vol * (-0.00102 * AGE * AGE + 0.067 * AGE - 0.0663) * vmax * c / (km + c)
        };
        let gastric_loss = metabolism(STOMACH, 0.68, 41.);
        let hepatic_loss = metabolism(LIVER, 2.2, 1.);
        let aldehyde_loss = metabolism(N + LIVER, 2.7, 1.6);
        dy[STOMACH] -= gastric_loss;
        dy[LIVER] -= hepatic_loss;
        dy[N + LIVER] += hepatic_loss / 360. - aldehyde_loss;
        dy[GASTRIC_LOSS] = gastric_loss;
        dy[HEPATIC_LOSS] = hepatic_loss * (359. / 360.);
        dy[ALDEHYDE_LOSS] = aldehyde_loss;
        dy
    }

    fn sample(&self, y: &State) -> Vec<f64> {
        let out = |k: usize| std::array::from_fn(|i| self.returns[k][i] * y[k * N + i]);
        let parent = out(0);
        let product = out(1);
        let mut row = vec![
            y[BLOOD] / self.volume[BLOOD],
            y[BRAIN] / self.volume[BRAIN],
            y[LIVER] / self.volume[LIVER],
            1000. * y[N + BLOOD] / self.volume[BLOOD],
            1000. * y[N + LIVER] / self.volume[LIVER],
            portal_sum(&parent) / portal_sum(&self.flow),
            y[MEAL],
            y[INTESTINE],
            y[STOMACH],
            y[SMALL],
            y[LUNG],
            y[GASTRIC_LOSS],
            y[HEPATIC_LOSS] * 360. / 359.,
            y[ALDEHYDE_LOSS],
        ];
        // Divide each returning solute flux by the same blood flow used by the solver.
        for (flux, scale) in [(&parent, 1.), (&product, 1000.)] {
            let concentration = |sites: &[usize]| {
                let amount: f64 = sites.iter().map(|&i| flux[i]).sum();
                let flow: f64 = sites.iter().map(|&i| self.flow[i]).sum();
                scale * amount / flow
            };
            row.extend([
                scale * venous_sum(flux) / self.flow[LUNG],
                concentration(&[STOMACH, SMALL, LARGE]),
                concentration(&[SPLEEN, PANCREAS]),
                scale * flux[LIVER] / (self.flow[LIVER] + portal_sum(&self.flow)),
                concentration(&[BRAIN]),
                concentration(&[KIDNEY]),
                concentration(&[HEART]),
                concentration(&[LUNG]),
            ]);
        }
        row.push(1000. * portal_sum(&product) / portal_sum(&self.flow));
        row
    }
}

fn portal_sum(values: &Tissue) -> f64 {
    [SMALL, LARGE, PANCREAS, SPLEEN, STOMACH]
        .iter()
        .map(|i| values[*i])
        .sum()
}

fn venous_sum(values: &Tissue) -> f64 {
    [0, BRAIN, HEART, KIDNEY, LIVER, 9, 11]
        .iter()
        .map(|&i| values[i])
        .sum()
}

fn run(time: &[f64], step: f64, output: impl Fn(&Circulation, &State) -> Vec<f64>) -> Samples {
    let physiology = Circulation::reference();
    let mut state = [0.; 2 * N + 5];
    state[MEAL] = POOL;
    let mut start = 0.;
    time.iter()
        .map(|&t| {
            let end = t * 60.;
            advance(&mut state, start, end, step, |_, y| physiology.rates(y));
            start = end;
            output(&physiology, &state)
        })
        .collect()
}

const TIME_STEP: f64 = 1. / 40.;

pub fn calculate(time: &[f64]) -> Samples {
    run(time, TIME_STEP, Circulation::sample)
}

pub(super) fn inventory(time: &[f64]) -> super::Inventory {
    let tissues: &[&str; N] = &[
        "fat", "blood", "brain", "gut", "bowel", "heart", "kidney", "liver", "lungs", "muscle",
        "pancreas", "skin", "spleen", "stomach",
    ];
    super::Inventory {
        unit: "mmol",
        species: &["Ethanol", "Acetaldehyde"],
        tissues,
        contents: &["stomach", "gut"],
        losses: &[
            "Gastric removal",
            "Hepatic conversion outside tracked product",
            "Product removal",
        ],
        rows: run(time, TIME_STEP, |_, state| state.to_vec()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn changing_tissue_volumes_cannot_create_ethanol() {
        let p = Circulation::reference();
        assert!(p.flow[STOMACH] > 0. && p.volume[SMALL] > 1.69);
        let time: Vec<_> = (0..=480).map(|i| i as f64 / 60.).collect();
        let check = |p: &Circulation, y: &State| {
            assert!(y.iter().all(|v| v.is_finite() && *v >= -1e-10));
            assert!((y.iter().sum::<f64>() - POOL).abs() < 1e-8);
            let row = p.sample(y);
            let gi = p.flow[STOMACH] + p.flow[SMALL] + p.flow[LARGE];
            let splenic = p.flow[SPLEEN] + p.flow[PANCREAS];
            let rate = p.rates(y);
            for (base, portal, offset, scale) in [(14, 5, 0, 1.), (22, 30, N, 1000.)] {
                let influx = gi * row[base + 1] + splenic * row[base + 2];
                assert!((influx - (gi + splenic) * row[portal]).abs() < 1e-10);
                let lung = p.flow[LUNG] * (row[base] - row[base + 7]);
                assert!((lung - scale * rate[offset + LUNG]).abs() < 1e-10);
            }
            row
        };
        let coarse = run(&time, 1. / 40., check);
        let fine = run(&time, 1. / 80., check);
        for (a, b) in coarse.iter().flatten().zip(fine.iter().flatten()) {
            assert!((a - b).abs() < 1e-6 * (1. + b.abs()), "{a} vs {b}");
        }
        let end = &fine[480];
        assert!(end[0] < 0.01 && end[3] < 0.1);
        assert!((end[11] + end[12] - POOL).abs() < 0.01 * POOL);
    }
}
