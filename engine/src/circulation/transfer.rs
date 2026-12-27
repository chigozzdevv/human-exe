use super::{ABSORPTION, EDGES, Edge, INTAKE_V2, INTAKE_V3, N, TISSUES};
use crate::heart::{BPM, with_beat};
use std::{cell::RefCell, f64::consts::LN_2};

const RIGHT: usize = N;
const LEFT: usize = N + 1;
const BRAIN: usize = N + 2;
const LIVER: usize = N + 3;
const TISSUE: usize = N + 4;
const TUBULE: usize = TISSUE + TISSUES.len();
const URINE: usize = TUBULE + 2;
const PELVIS: usize = URINE + 1;
const URETER: usize = PELVIS + 2;
const PRODUCT: usize = URETER + 2;
const PRIMARY: usize = 2 * PRODUCT;
const STOMACH: usize = 3 * PRODUCT;
const LUMEN: usize = STOMACH + 1;
const WALL: usize = LUMEN + 1;
const FRESH: usize = WALL + 1;
const MIXED: usize = FRESH + 1;
const INTESTINAL: usize = MIXED + 1;
const MUCOSA: usize = INTESTINAL + 1;
const WATER: usize = MUCOSA + 1;
const SIZE: usize = WATER + 1;
const SUMMARY: usize = 58 + 3 * TISSUES.len();
const WIDTH: usize = SUMMARY + 3 * N;
type State = [f64; SIZE];
type Matrix = Vec<State>;

#[derive(Clone, Copy, Debug)]
pub struct Intake {
    pub half: f64,
    pub litres: f64,
    pub empty: f64,
    pub absorption: f64,
    pub wall: f64,
    pub barrier: f64,
    pub filtration: f64,
    pub renal: f64,
    pub sips: u32,
    pub interval: u32,
    pub transit: u32,
    pub mixing_seconds: f64,
    pub liquid_minutes: f64,
    pub mucosal_seconds: f64,
    pub pelvis_seconds: f64,
    pub ureter_seconds: f64,
    pub revision: u32,
    pub yield_fraction: f64,
    pub product_half: f64,
    pub product_renal: f64,
    pub exchange_ratio: f64,
}

impl Intake {
    fn valid(self) -> bool {
        matches!(self.revision, 2..=4)
            && (0.0..=1.).contains(&self.yield_fraction)
            && (self.revision >= 3 || self.yield_fraction == 0.)
            && (1.0..=24.).contains(&self.product_half)
            && (0.0..=1.).contains(&self.product_renal)
            && (0.0..=8.).contains(&self.exchange_ratio)
            && (1.0..=24.).contains(&self.half)
            && (12.0..=100.).contains(&self.litres)
            && (self.empty == 0. || (1.0..=240.).contains(&self.empty))
            && (1.0..=300.).contains(&self.mixing_seconds)
            && (0.1..=60.).contains(&self.liquid_minutes)
            && (1.0..=120.).contains(&self.mucosal_seconds)
            && (1.0..=600.).contains(&self.pelvis_seconds)
            && (1.0..=600.).contains(&self.ureter_seconds)
            && (0.0..=120.).contains(&self.absorption)
            && (0.05..=30.).contains(&self.wall)
            && (0.0..=2000.).contains(&self.barrier)
            && (0.0..=160.).contains(&self.filtration)
            && (0.0..=1.).contains(&self.renal)
            && (1..=32).contains(&self.sips)
            && (1..=60).contains(&self.interval)
            && (1..=30).contains(&self.transit)
            && self.transit + (self.sips - 1) * self.interval < 60
    }
    fn emptying(self) -> f64 {
        if self.empty == 0. {
            0.
        } else {
            LN_2 / self.empty
        }
    }
    fn delivered(self, t: f64) -> f64 {
        (0..self.sips)
            .map(|i| (t - (self.transit + i * self.interval) as f64).clamp(0., 1.))
            .sum::<f64>()
            / self.sips as f64
    }
}

fn apply(input: &State, matrix: &Matrix) -> State {
    let mut result = [0.; SIZE];
    for (q, row) in input.iter().zip(matrix) {
        if *q == 0. {
            continue;
        }
        for (s, w) in result.iter_mut().zip(row) {
            *s += q * w
        }
    }
    result
}

fn normalize(row: &mut State) {
    let sum = row.iter().sum::<f64>();
    for x in row {
        *x /= sum
    }
}

fn multiply(a: &Matrix, b: &Matrix) -> Matrix {
    a.iter()
        .map(|row| {
            let mut n = apply(row, b);
            normalize(&mut n);
            n
        })
        .collect()
}

struct System {
    input: Intake,
    jumps: Vec<Vec<(usize, f64)>>,
    ml: State,
    capacity: State,
    hepatic: f64,
    returned: f64,
    secondary: f64,
    recovered: f64,
    aorta: usize,
    portal: usize,
    sinusoids: usize,
    cerebral: [usize; 2],
    renal: [usize; 2],
}

fn outgoing(source: &str) -> usize {
    EDGES.iter().position(|e| e.source == source).unwrap()
}

fn vessels(revision: u32) -> &'static [Edge] {
    match revision {
        2 => &INTAKE_V2,
        3 => &INTAKE_V3,
        4 => &EDGES,
        _ => unreachable!("Invalid intake revision"),
    }
}

fn volumes(edges: &[Edge]) -> State {
    let mut ml = [0.; SIZE];
    let mean = with_beat(BPM, |b| b.mean);
    let group = |i: usize| match edges[i].pool {
        "heart" => {
            if edges[i].source == "ra" {
                0
            } else {
                4
            }
        }
        "pulmonary" => {
            if edges[i].destination == "la" {
                3
            } else {
                2
            }
        }
        "artery" => 6,
        "vein" => 7,
        _ => 8,
    };
    let mut total = [0.; 9];
    for (i, e) in edges.iter().enumerate() {
        ml[i] = (e.volume[0] + e.volume[1]) * 0.5;
        total[group(i)] += ml[i]
    }
    for (i, value) in ml[..edges.len()].iter_mut().enumerate() {
        let g = group(i);
        if g != 8 {
            *value *= mean[g] / total[g]
        }
    }
    ml[RIGHT] = mean[1];
    ml[LEFT] = mean[5];
    ml[BRAIN] = 1350.;
    ml[LIVER] = 1600.;
    ml
}

impl System {
    fn new(input: Intake) -> Self {
        let edges = vessels(input.revision);
        let ml = volumes(edges);
        let mut capacity = ml;
        let rest = input.litres * 1000. - ml.iter().sum::<f64>();
        if input.revision == 2 {
            let peripheral = |i: usize| {
                edges[i].pool == "bed"
                    && !matches!(
                        edges[i].source,
                        "liver" | "rBrain" | "lBrain" | "rKidney" | "lKidney"
                    )
            };
            let flow = (0..edges.len())
                .filter(|i| peripheral(*i))
                .map(|i| edges[i].flow)
                .sum::<f64>();
            for i in 0..edges.len() {
                if peripheral(i) {
                    capacity[i] += rest * edges[i].flow / flow
                }
            }
        } else {
            let residual = rest - TISSUES.iter().map(|(_, ml)| ml).sum::<f64>();
            let total = TISSUES
                .iter()
                .filter(|(_, ml)| *ml == 0.)
                .map(|&(i, _)| EDGES[i].flow)
                .sum::<f64>();
            for (j, (i, amount)) in TISSUES.into_iter().enumerate() {
                capacity[TISSUE + j] = if amount == 0. {
                    residual * EDGES[i].flow / total
                } else {
                    amount
                };
            }
        }
        let rates = |half: f64, renal: f64| {
            let clearance = LN_2 * 1000. * input.litres / (60. * half);
            let extraction = clearance * (1. - renal);
            let returned = if input.filtration > 0. {
                (1. - clearance * renal / input.filtration).clamp(0., 1.)
            } else {
                0.
            };
            let hepatic = extraction / (1. - extraction * (1. / 2000. + 1. / 3200.)).max(0.25);
            (hepatic, returned)
        };
        let (hepatic, returned) = rates(input.half, input.renal);
        let (secondary, recovered) = rates(input.product_half, input.product_renal);
        let mut system = Self {
            secondary,
            recovered,
            input,
            ml,
            capacity,
            hepatic,
            returned,
            jumps: vec![vec![]; SIZE],
            aorta: outgoing("lv"),
            portal: outgoing("portal"),
            sinusoids: outgoing("liver"),
            cerebral: [outgoing("rBrain"), outgoing("lBrain")],
            renal: [outgoing("rKidney"), outgoing("lKidney")],
        };
        system.connect();
        system
    }
    fn transfer(&mut self, from: usize, to: usize, rate: f64) {
        if rate > 0. {
            self.jumps[from].push((to, rate / 60.))
        }
    }
    fn connect(&mut self) {
        let c = self.input;
        for source in [FRESH, MIXED] {
            self.transfer(source, INTESTINAL, c.emptying());
        }
        self.transfer(FRESH, MIXED, 60. * LN_2 / c.mixing_seconds);
        self.transfer(INTESTINAL, MUCOSA, LN_2 / c.liquid_minutes);
        self.transfer(MUCOSA, WATER, 60. * LN_2 / c.mucosal_seconds);
        self.transfer(STOMACH, LUMEN, c.emptying());
        self.transfer(LUMEN, WALL, c.absorption / 60.);
        self.transfer(WALL, ABSORPTION, 1. / c.wall);
        self.transfer(
            LIVER,
            PRODUCT + self.sinusoids,
            self.hepatic * (1. - c.yield_fraction) / self.capacity[LIVER],
        );
        self.transfer(
            LIVER,
            PRIMARY + self.sinusoids,
            self.hepatic * c.yield_fraction / self.capacity[LIVER],
        );
        self.transfer(
            PRIMARY + LIVER,
            PRODUCT + self.sinusoids,
            self.secondary / self.capacity[LIVER],
        );
        let edges = vessels(c.revision);
        for offset in [0, PRODUCT, PRIMARY] {
            for (i, e) in edges.iter().enumerate() {
                let outlet = match e.source {
                    "ra" => RIGHT,
                    "la" => LEFT,
                    _ => i,
                };
                if outlet != i {
                    self.transfer(offset + i, offset + outlet, e.flow / self.capacity[i])
                }
                for (j, share) in super::downstream(edges, e) {
                    let flow = if c.revision == 2 {
                        edges[j].flow
                    } else {
                        e.flow * share
                    };
                    self.transfer(offset + outlet, offset + j, flow / self.capacity[outlet]);
                }
            }
            for (bed, compartment, q) in [
                (self.cerebral[0], BRAIN, c.barrier * 0.5),
                (self.cerebral[1], BRAIN, c.barrier * 0.5),
                (self.sinusoids, LIVER, 3200.),
            ] {
                self.transfer(offset + bed, offset + compartment, q / self.capacity[bed]);
                self.transfer(
                    offset + compartment,
                    offset + bed,
                    q / self.capacity[compartment],
                );
            }
            if c.revision >= 3 {
                for (j, (i, _)) in TISSUES.into_iter().enumerate() {
                    let q = c.exchange_ratio * EDGES[i].flow;
                    self.transfer(offset + i, offset + TISSUE + j, q / self.capacity[i]);
                    self.transfer(
                        offset + TISSUE + j,
                        offset + i,
                        q / self.capacity[TISSUE + j],
                    );
                }
            }
            let returned = match offset {
                0 => self.returned,
                PRIMARY => self.recovered,
                _ => 0.,
            };
            for (side, bed) in self.renal.into_iter().enumerate() {
                let tubule = offset + TUBULE + side;
                self.transfer(
                    offset + bed,
                    tubule,
                    c.filtration * 0.5 / self.capacity[bed],
                );
                self.transfer(
                    tubule,
                    offset + outgoing(EDGES[bed].destination),
                    returned * 2.,
                );
                let pelvis = offset + PELVIS + side;
                let ureter = offset + URETER + side;
                self.transfer(tubule, pelvis, (1. - returned) * 2.);
                self.transfer(pelvis, ureter, 60. / c.pelvis_seconds);
                self.transfer(ureter, offset + URINE, 60. / c.ureter_seconds);
            }
        }
    }

    // Uniformization preserves positivity while integrating fast vessel transit and slow organ exchange together.
    fn matrix(&self, dt: f64) -> Matrix {
        let rates: State = std::array::from_fn(|i| self.jumps[i].iter().map(|(_, q)| q).sum());
        let lambda = rates.iter().copied().fold(0., f64::max);
        let mut rows = Vec::with_capacity(SIZE);
        for i in 0..SIZE {
            let mut row = [0.; SIZE];
            let mut p = [0.; SIZE];
            p[i] = 1.;
            let mut weight = (-lambda * dt).exp();
            for n in 1..=64 {
                for (x, y) in row.iter_mut().zip(p) {
                    *x += weight * y
                }
                weight *= lambda * dt / n as f64;
                if weight < 1e-20 {
                    break;
                }
                let mut next = [0.; SIZE];
                for (j, value) in p.iter().enumerate() {
                    if *value == 0. {
                        continue;
                    }
                    next[j] += value * (1. - rates[j] / lambda);
                    for &(k, rate) in &self.jumps[j] {
                        next[k] += value * rate / lambda
                    }
                }
                p = next;
            }
            normalize(&mut row);
            rows.push(row);
        }
        rows
    }

    fn record(&self, t: f64, x: &State, table: &mut Vec<f64>) {
        let pending = 1. - self.input.delivered(t);
        let blood = (0..=LEFT)
            .map(|i| x[i] * self.ml[i] / self.capacity[i])
            .sum::<f64>();
        let transformed = x[PRODUCT..STOMACH].iter().sum::<f64>();
        let systemic = x[..URINE].iter().sum::<f64>();
        let parent_urine = x[URINE..PRODUCT].iter().sum::<f64>();
        let primary = x[PRIMARY..PRIMARY + URINE].iter().sum::<f64>();
        let primary_urine = x[PRIMARY + URINE..STOMACH].iter().sum::<f64>();
        let product_urine = x[PRODUCT + URINE..PRIMARY].iter().sum::<f64>() + primary_urine;
        let product = |i: usize| x[PRODUCT + i] + x[PRIMARY + i];
        let concentration = |i: usize| x[i] / self.capacity[i];
        let cerebral = self.cerebral.map(concentration).iter().sum::<f64>() * 0.5;
        let kidney = self.renal.map(concentration).iter().sum::<f64>() * 0.5;
        let tubular = x[TUBULE] + x[TUBULE + 1];
        let formation = concentration(LIVER) * self.hepatic;
        let drainage = 2. * tubular * (1. - self.returned);
        table.extend_from_slice(&[
            t,
            pending,
            x[STOMACH],
            x[LUMEN],
            x[WALL],
            systemic,
            blood,
            x[BRAIN],
            x[LIVER],
            self.renal.map(|j| x[j]).iter().sum(),
            transformed,
            parent_urine,
            product_urine,
            transformed - product_urine,
            (formation + drainage) * 60.,
            concentration(self.aorta) * 1000.,
            x[WALL] / self.input.wall,
            (cerebral - concentration(BRAIN)) * self.input.barrier,
            tubular,
            kidney * self.input.filtration,
            2. * tubular * self.returned,
            drainage,
            formation,
            concentration(self.portal) * EDGES[self.portal].flow,
            x[FRESH],
            x[MIXED],
            x[INTESTINAL],
            x[MUCOSA],
            x[WATER],
            (x[FRESH] + x[MIXED]) * self.input.emptying(),
            x[URINE],
            product(URINE),
            x[PELVIS],
            x[PELVIS + 1],
            product(PELVIS),
            product(PELVIS + 1),
            x[URETER],
            x[URETER + 1],
            product(URETER),
            product(URETER + 1),
            x[TUBULE],
            x[TUBULE + 1],
            product(TUBULE),
            product(TUBULE + 1),
            primary,
            primary_urine,
            x[PRIMARY + URINE],
            x[PRIMARY + PELVIS],
            x[PRIMARY + PELVIS + 1],
            x[PRIMARY + URETER],
            x[PRIMARY + URETER + 1],
            x[PRIMARY + TUBULE],
            x[PRIMARY + TUBULE + 1],
            x[PRIMARY + self.aorta] / self.capacity[self.aorta] * 1000.,
            x[PRIMARY + LIVER] / self.capacity[LIVER] * self.secondary,
            x[PRODUCT..PRIMARY].iter().sum(),
            x[PRIMARY + BRAIN],
            2. * (x[PRIMARY + TUBULE] + x[PRIMARY + TUBULE + 1]) * self.recovered,
        ]);
        for (j, (i, _)) in TISSUES.into_iter().enumerate() {
            let k = TISSUE + j;
            let rate = if self.input.revision == 2 {
                0.
            } else {
                (concentration(i) - concentration(k)) * self.input.exchange_ratio * EDGES[i].flow
            };
            table.extend_from_slice(&[x[k], rate, x[PRIMARY + k]]);
        }
        for offset in [0, PRODUCT, PRIMARY] {
            for (i, e) in EDGES.iter().enumerate() {
                if self.capacity[i] == 0. {
                    table.push(0.);
                    continue;
                }
                let chamber = match e.source {
                    "ra" => RIGHT,
                    "la" => LEFT,
                    _ => i,
                };
                let amount = if offset == PRODUCT {
                    product(i) + product(chamber)
                } else {
                    x[offset + i] + x[offset + chamber]
                };
                table.push(5000. * amount / (self.capacity[i] + self.capacity[chamber]));
            }
        }
    }
}

fn power(matrix: &Matrix, n: u32) -> Matrix {
    if n == 1 {
        return matrix.clone();
    }
    let half = power(matrix, n / 2);
    let even = multiply(&half, &half);
    if n.is_multiple_of(2) {
        even
    } else {
        multiply(&even, matrix)
    }
}

fn table(input: Intake, refine: u32, until: u32) -> Vec<f64> {
    let system = System::new(input);
    let mut state = [0.; SIZE];
    let mut result = Vec::with_capacity(4141 * WIDTH);
    let mut matrix = system.matrix(0.25 / refine as f64);
    system.record(0., &state, &mut result);
    let mut t = 0.;
    for (step, limit) in [(1, 60), (4, 600), (5, 3600), (6, 86400)] {
        if step > 1 {
            matrix = power(&matrix, step)
        }
        let dt = match limit {
            60 => 0.25,
            600 => 1.,
            3600 => 5.,
            _ => 30.,
        } / refine as f64;
        while t < limit.min(until) as f64 {
            let half = (input.delivered(t + dt) - input.delivered(t)) * 0.5;
            state[STOMACH] += half;
            state[FRESH] += half;
            state = apply(&state, &matrix);
            state[STOMACH] += half;
            state[FRESH] += half;
            t += dt;
            system.record(t, &state, &mut result);
        }
        if t >= until as f64 {
            break;
        }
    }
    result
}

thread_local! { static RESULT: RefCell<Vec<f64>> = const { RefCell::new(Vec::new()) }; }

#[unsafe(no_mangle)]
pub extern "C" fn oral(
    half: f64,
    litres: f64,
    empty: f64,
    absorption: f64,
    wall: f64,
    barrier: f64,
    filtration: f64,
    renal: f64,
    sips: u32,
    interval: u32,
    transit: u32,
    mixing_seconds: f64,
    liquid_minutes: f64,
    mucosal_seconds: f64,
    pelvis_seconds: f64,
    ureter_seconds: f64,
    revision: u32,
    yield_fraction: f64,
    product_half: f64,
    product_renal: f64,
    exchange_ratio: f64,
) -> *const f64 {
    let input = Intake {
        half,
        litres,
        empty,
        absorption,
        wall,
        barrier,
        filtration,
        renal,
        sips,
        interval,
        transit,
        mixing_seconds,
        liquid_minutes,
        mucosal_seconds,
        pelvis_seconds,
        ureter_seconds,
        revision,
        yield_fraction,
        product_half,
        product_renal,
        exchange_ratio,
    };
    RESULT.with(|cache| {
        let mut cache = cache.borrow_mut();
        cache.clear();
        if !input.valid() {
            return std::ptr::null();
        }
        *cache = table(input, 1, 86400);
        cache.as_ptr()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn oral_length() -> usize {
    RESULT.with(|cache| cache.borrow().len())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input() -> Intake {
        Intake {
            half: 5.,
            litres: 42.,
            empty: 13.,
            absorption: 18.,
            wall: 0.6,
            barrier: 1620.,
            filtration: 80.,
            renal: 0.00745,
            sips: 12,
            interval: 4,
            transit: 5,
            mixing_seconds: 23.,
            liquid_minutes: 2.,
            mucosal_seconds: 9.,
            pelvis_seconds: 45.,
            ureter_seconds: 12.,
            revision: 4,
            yield_fraction: 0.80,
            product_half: 3.1,
            product_renal: 0.09,
            exchange_ratio: 1.,
        }
    }

    #[test]
    fn intake_balance_through_liver_and_kidneys() {
        let data = table(input(), 1, 86400);
        let mut peak = 0.;
        for row in data.chunks_exact(WIDTH) {
            assert!((row[1..=5].iter().sum::<f64>() + row[10] + row[11] - 1.).abs() < 1e-9);
            assert!((row[1] + row[24..29].iter().sum::<f64>() - 1.).abs() < 1e-9);
            assert!((row[24] + row[25] - row[2]).abs() < 1e-9);
            assert!((row[12] + row[13] - row[10]).abs() < 1e-10);
            assert!((row[11] + row[12] - row[30..40].iter().sum::<f64>()).abs() < 1e-10);
            assert!((row[18] - row[40] - row[41]).abs() < 1e-10);
            assert!(row.iter().enumerate().all(|(i, x)| x.is_finite()
                && (i == 17 || (58..SUMMARY).contains(&i) && (i - 58) % 3 == 1 || *x >= -1e-12)));
            assert!((row[10] - row[44] - row[45] - row[55]).abs() < 1e-10);
            assert!((row[45] - row[46..51].iter().sum::<f64>()).abs() < 1e-10);
            assert!(row[44] + row[45] <= row[10] * input().yield_fraction + 1e-10);
            if row[0] <= 5. {
                assert!(row[2..].iter().all(|x| *x == 0.))
            }
            if row[0] > 3600. {
                assert!(row[5] > 0. && row[7] > 0. && row[12] > 0.)
            }
            if row[5] > peak {
                peak = row[5]
            }
        }
        assert!(peak > 0.65 && peak < 1.);
        assert_eq!(data.len(), 4141 * WIDTH);
        assert_eq!(data[data.len() - WIDTH], 86400.);
        let at = |seconds: f64| {
            data.chunks_exact(WIDTH)
                .find(|row| row[0] == seconds)
                .unwrap()
        };
        assert!((at(28800.)[5] * 100. - 33.15476183).abs() < 1e-6);
        assert!((at(28800.)[10] * 100. - 66.41354931).abs() < 1e-6);
        assert!((at(28800.)[44] * 100. - 18.55943335).abs() < 1e-6);
        assert!((at(1430.)[15] * 100. - 2.73104241).abs() < 1e-6);
    }

    #[test]
    fn steady_tracer_survives_all_splits_and_merges() {
        let mut c = input();
        c.renal = 1.;
        c.filtration = 0.;
        c.product_renal = 1.;
        let system = System::new(c);
        for offset in [0, PRODUCT, PRIMARY] {
            let mut equilibrium = [0.; SIZE];
            equilibrium[offset..offset + TUBULE].copy_from_slice(&system.capacity[..TUBULE]);
            let next = apply(&equilibrium, &system.matrix(0.25));
            for (i, amount) in next.iter().enumerate() {
                assert!(
                    (amount - equilibrium[i]).abs() < 1e-9,
                    "pool {i} at equilibrium"
                );
            }
        }
    }

    #[test]
    fn changing_metabolite_yield_leaves_parent_unchanged() {
        let c = input();
        let without = table(
            Intake {
                yield_fraction: 0.,
                ..c
            },
            1,
            3600,
        );
        let full = table(
            Intake {
                yield_fraction: 1.,
                ..c
            },
            1,
            3600,
        );
        for (a, b) in without.chunks_exact(WIDTH).zip(full.chunks_exact(WIDTH)) {
            for i in 0..=11 {
                assert!((a[i] - b[i]).abs() < 1e-10)
            }
            assert_eq!(a[44] + a[45], 0.);
            if b[0] > 600. {
                assert!(b[44] > 0. && b[45] > 0. && b[55] > 0. && b[57] > 0.)
            }
        }
    }

    #[test]
    fn previous_registration_preserves_tissue_and_product_amounts() {
        let c = Intake {
            revision: 3,
            ..input()
        };
        let data = table(c, 1, 28800);
        let row = data.chunks_exact(WIDTH).last().unwrap();
        assert!((row[5] * 100. - 33.154762862914296).abs() < 1e-9);
        assert!((row[10] * 100. - 66.4135482487545).abs() < 1e-9);
        assert!((row[44] * 100. - 18.559431815608836).abs() < 1e-9);
    }

    #[test]
    fn archived_transport_remains_reproducible() {
        let c = Intake {
            revision: 2,
            barrier: 540.,
            litres: 49.,
            renal: 0.015,
            yield_fraction: 0.,
            ..input()
        };
        let data = table(c, 1, 28800);
        let row = data.chunks_exact(WIDTH).last().unwrap();
        assert!((row[5] * 100. - 31.812295010116483).abs() < 1e-9);
        assert!((row[10] * 100. - 67.3009).abs() < 0.0001);
        assert_eq!(row[44] + row[45], 0.);
    }

    #[test]
    fn disabling_a_surface_removes_only_its_exchange() {
        let mut c = input();
        c.barrier = 0.;
        let data = table(c, 1, 900);
        let p = data.chunks_exact(WIDTH).last().unwrap();
        assert_eq!(p[7], 0.);
        assert!(p[SUMMARY + outgoing("lBrain")] > 0. && p[10] > 0.);
        c.absorption = 0.;
        let data = table(c, 1, 900);
        let p = data.chunks_exact(WIDTH).last().unwrap();
        assert!(p[3] > 0.);
        assert!(p[4..24].iter().chain(&p[SUMMARY..]).all(|v| *v == 0.));
        assert!(p[28] > 0.);
        c = input();
        c.empty = 0.;
        let closed = table(c, 1, 900);
        let row = closed.chunks_exact(WIDTH).last().unwrap();
        assert!((row[2] - 1.).abs() < 1e-9 && (row[25] - 1.).abs() < 1e-9);
        assert!(row[3..24].iter().chain(&row[26..]).all(|v| *v == 0.));
        c = input();
        c.filtration = 0.;
        let data = table(c, 1, 900);
        let p = data.chunks_exact(WIDTH).last().unwrap();
        assert!(p[10] > 0. && p[9] > 0.);
        assert_eq!(p[11] + p[12], 0.);
    }

    #[test]
    fn clock_refinement_agrees() {
        let coarse = table(input(), 1, 600);
        let fine = table(input(), 2, 600);
        for (a, b) in coarse
            .chunks_exact(WIDTH)
            .zip(fine.chunks_exact(WIDTH).step_by(2))
        {
            assert_eq!(a[0], b[0]);
            for i in [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] {
                assert!((a[i] - b[i]).abs() < 1e-6);
            }
        }
    }
}
