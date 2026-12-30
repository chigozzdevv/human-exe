use std::{cell::RefCell, f64::consts::LN_2};
pub mod regional;
pub mod transfer;

struct Edge {
    pool: &'static str,
    source: &'static str,
    destination: &'static str,
    from: usize,
    to: usize,
    flow: f64,
    volume: [f64; 2],
}
include!(concat!(env!("OUT_DIR"), "/network.rs"));
const GUT: usize = N;
const SINK: usize = N + 1;
const STATES: usize = N + 2;
type Distribution = [f64; STATES];
type Matrix = Vec<Distribution>;

fn downstream<'a>(edges: &'a [Edge], e: &Edge) -> impl Iterator<Item = (usize, f64)> + use<'a> {
    let total = edges
        .iter()
        .filter(|n| n.from == e.to)
        .map(|n| n.flow)
        .sum::<f64>();
    let end = e.to;
    edges
        .iter()
        .enumerate()
        .filter(move |(_, n)| n.from == end)
        .map(move |(i, n)| (i, n.flow / total))
}

fn apply(matrix: &Matrix, input: &Distribution) -> Distribution {
    let mut out = [0.; STATES];
    for (&amount, row) in input.iter().zip(matrix) {
        if amount == 0. {
            continue;
        }
        for (value, &weight) in out.iter_mut().zip(row) {
            *value += amount * weight;
        }
    }
    out
}

fn normalize(row: &mut Distribution) {
    let sum: f64 = row.iter().sum();
    for v in row {
        *v /= sum;
    }
}

// Binary powers of the one-millisecond transition matrix allow deterministic random access.
fn transitions(half: f64, absorption: f64, body: usize) -> Vec<Matrix> {
    let ke = LN_2 / (half * 3600.);
    let ka = absorption / 3600.;
    let speed = |e: &Edge| e.flow / (60. * e.volume[body]);
    let rate = EDGES.iter().map(|e| speed(e) + ke).fold(ka, f64::max);
    let mut jump = vec![[0.; STATES]; STATES];
    for (i, e) in EDGES.iter().enumerate() {
        for (j, proportion) in downstream(&EDGES, e) {
            jump[i][j] = speed(e) / rate * proportion;
        }
        jump[i][i] = 1. - (speed(e) + ke) / rate;
        jump[i][SINK] = ke / rate;
    }
    jump[GUT][GUT] = 1. - ka / rate;
    jump[GUT][ABSORPTION] = ka / rate;
    jump[SINK][SINK] = 1.;
    let mut powers = Vec::new();
    let mut step = vec![[0.; STATES]; STATES];
    for (i, row) in step.iter_mut().enumerate() {
        let mut current = [0.; STATES];
        current[i] = 1.;
        let mut weight = (-rate * 0.001).exp();
        row[i] = weight;
        for k in 1..=12 {
            current = apply(&jump, &current);
            weight *= rate * 0.001 / f64::from(k);
            for (a, b) in row.iter_mut().zip(current) {
                *a += b * weight;
            }
            if weight < 1e-20 {
                break;
            }
        }
        normalize(row);
    }
    powers.push(step);
    for _ in 1..27 {
        let last = powers.last().unwrap();
        let mut next: Matrix = last.iter().map(|row| apply(last, row)).collect();
        next.iter_mut().for_each(normalize);
        powers.push(next);
    }
    powers
}

struct Transit {
    body: usize,
    half: f64,
    absorption: f64,
    powers: Vec<Matrix>,
    time: u32,
    mass: Distribution,
}

impl Default for Transit {
    fn default() -> Self {
        Self {
            body: 0,
            half: 0.,
            absorption: 0.,
            powers: Vec::new(),
            time: u32::MAX,
            mass: [0.; STATES],
        }
    }
}
impl Transit {
    fn at(&mut self, ms: u32, half: f64, absorption: f64, body: usize) -> &Distribution {
        if body != self.body || half != self.half || absorption != self.absorption {
            self.powers = transitions(half, absorption, body);
            self.body = body;
            self.half = half;
            self.absorption = absorption;
            self.time = u32::MAX;
        }
        if ms != self.time {
            let mut p = [0.; STATES];
            p[GUT] = 1.;
            for (i, transition) in self.powers.iter().enumerate() {
                if ms & (1 << i) != 0 {
                    p = apply(transition, &p);
                }
            }
            self.mass = p;
            self.time = ms;
        }
        &self.mass
    }
}
thread_local! { static TRANSIT: RefCell<Transit> = RefCell::new(Transit::default()); }

#[unsafe(no_mangle)]
pub extern "C" fn blood_volume(edge: usize, body: usize) -> f64 {
    EDGES
        .get(edge)
        .and_then(|e| e.volume.get(body))
        .copied()
        .unwrap_or(f64::NAN)
}

#[unsafe(no_mangle)]
pub extern "C" fn archived_volume(edge: usize, revision: u32) -> f64 {
    let records: &[Edge] = match revision {
        2 => &INTAKE_V2,
        3 => &INTAKE_V3,
        _ => return f64::NAN,
    };
    records.get(edge).map(|e| e.volume[0]).unwrap_or(f64::NAN)
}

#[unsafe(no_mangle)]
pub extern "C" fn tracer(
    edge: usize,
    minutes: f64,
    half: f64,
    absorption: f64,
    body: usize,
) -> f64 {
    if body >= 2
        || edge >= STATES
        || !(0.0..=1440.).contains(&minutes)
        || !matches!(half, 3.0 | 5.0 | 8.0)
        || !(0.001..=60.).contains(&absorption)
    {
        return f64::NAN;
    }
    TRANSIT.with(|t| {
        t.borrow_mut()
            .at((minutes * 60000.).round() as u32, half, absorption, body)[edge]
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn closed_loop() {
        for body in 0..2 {
            assert!((EDGES.iter().map(|e| e.volume[body]).sum::<f64>() - 5000.).abs() < 1e-7);
        }
        assert!(EDGES.iter().any(|e| e.volume[0] != e.volume[1]));
        for start in 0..N {
            let mut seen = [false; N];
            seen[start] = true;
            for _ in 0..N {
                for (i, e) in EDGES.iter().enumerate() {
                    if seen[i] {
                        for (j, next) in EDGES.iter().enumerate() {
                            if next.from == e.to {
                                seen[j] = true;
                            }
                        }
                    }
                }
            }
            assert!(seen.iter().all(|s| *s));
        }
    }
    #[test]
    fn transport_is_conservative_and_seekable() {
        for body in [0, 1, 0] {
            for half in [5., 3., 8.] {
                for t in [0., 0.001, 1., 30., 480., 1440., 0.25, 30.] {
                    let v: Vec<_> = (0..STATES).map(|i| tracer(i, t, half, 4., body)).collect();
                    assert!(v.iter().all(|x| x.is_finite() && *x >= 0.));
                    assert!((v.iter().sum::<f64>() - 1.).abs() < 1e-10);
                    for (i, x) in [v[GUT], v[..N].iter().sum(), v[SINK]].iter().enumerate() {
                        assert!(
                            (x - crate::oral_signal(i as u32, t, half, 4., 1., 49.)).abs() < 1e-8
                        );
                    }
                }
            }
            assert!(tracer(ABSORPTION, 0.001, 5., 4., body) > tracer(0, 0.001, 5., 4., body));
            assert!(tracer(STATES, 1., 5., 4., body).is_nan());
        }
        assert!(tracer(0, 0., 5., 4., 2).is_nan());
    }
}
