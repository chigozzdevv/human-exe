use super::{EDGES, N};
use std::cell::RefCell;

const WIDTH: usize = 2 * N;
const STEP: f64 = 0.25;
type Column = [f64; WIDTH];

struct Circuit {
    volume: [f64; N],
    fraction: [f64; N],
    rate: [f64; N],
}

impl Circuit {
    fn new(body: usize) -> Option<Self> {
        if body >= EDGES[0].volume.len() {
            return None;
        }
        let volume = std::array::from_fn(|i| EDGES[i].volume[body] * 0.5);
        let rate = std::array::from_fn(|i| EDGES[i].flow / (60. * volume[i]));
        let mut through = [0.; N];
        for e in &EDGES {
            through[e.from] += e.flow;
        }
        let fraction = std::array::from_fn(|i| EDGES[i].flow / through[EDGES[i].from]);
        if rate.iter().any(|q| !(0.0..=1.).contains(&(q * STEP))) {
            return None;
        }
        Some(Self {
            volume,
            fraction,
            rate,
        })
    }

    // Two equal volumes in series preserve the mean transit time and resolve the axial gradient.
    fn flux(&self, mass: &Column) -> Column {
        let mut inflow = [0.; N];
        for (i, e) in EDGES.iter().enumerate() {
            inflow[e.to] += self.rate[i] * mass[i + N];
        }
        let mut derivative = [0.; WIDTH];
        for (i, e) in EDGES.iter().enumerate() {
            let middle = self.rate[i] * mass[i];
            derivative[i] = inflow[e.from] * self.fraction[i] - middle;
            derivative[i + N] = middle - self.rate[i] * mass[i + N];
        }
        derivative
    }

    fn step(&self, mass: &mut Column, integral: &mut Column) {
        let k1 = self.flux(mass);
        let a = std::array::from_fn(|i| mass[i] + STEP * 0.5 * k1[i]);
        let k2 = self.flux(&a);
        let b = std::array::from_fn(|i| mass[i] + STEP * 0.5 * k2[i]);
        let k3 = self.flux(&b);
        let c = std::array::from_fn(|i| mass[i] + STEP * k3[i]);
        let k4 = self.flux(&c);
        for i in 0..WIDTH {
            let average = (mass[i] + 2. * a[i] + 2. * b[i] + c[i]) / 6.;
            integral[i] += STEP * (average / self.volume[i % N] - 1.);
            mass[i] += STEP / 6. * (k1[i] + 2. * k2[i] + 2. * k3[i] + k4[i]);
        }
    }

    // The integral of the excess above uniform mixing lets a seek replay only recent input.
    fn response(&self, entry: usize, output: &mut Vec<f64>) -> bool {
        if entry > N {
            return false;
        }
        let mut mass = [0.; WIDTH];
        let total = self.volume.iter().sum::<f64>() * 2.;
        if entry == N {
            let beds = EDGES.iter().enumerate().filter(|(_, e)| e.pool == "bed");
            let flow: f64 = beds.clone().map(|(_, e)| e.flow).sum();
            for (i, e) in beds {
                mass[N + i] = total * e.flow / flow;
            }
        } else {
            mass[entry] = total;
        }
        let mut integral = [0.; WIDTH];
        output.clear();
        output.extend_from_slice(&integral);
        for _ in 0..4800 {
            self.step(&mut mass, &mut integral);
            output.extend_from_slice(&integral);
            if mass
                .iter()
                .enumerate()
                .all(|(i, v)| (v / self.volume[i % N] - 1.).abs() < 1e-8)
            {
                return true;
            }
        }
        false
    }
}

thread_local! { static RESPONSE: RefCell<Vec<f64>> = const {RefCell::new(Vec::new())}; }

#[unsafe(no_mangle)]
pub extern "C" fn regional_response(body: usize, entry: usize) -> *const f64 {
    RESPONSE.with_borrow_mut(|out| {
        if Circuit::new(body).is_some_and(|network| network.response(entry, out)) {
            out.as_ptr()
        } else {
            out.clear();
            std::ptr::null()
        }
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn regional_length() -> usize {
    RESPONSE.with_borrow(Vec::len)
}

#[unsafe(no_mangle)]
pub extern "C" fn regional_step() -> f64 {
    STEP
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::circulation::ABSORPTION;

    #[test]
    fn every_junction_mixes_by_flow_and_preserves_equilibrium() {
        for b in 0..2 {
            let circuit = Circuit::new(b).unwrap();
            let equilibrium = std::array::from_fn(|i| circuit.volume[i % N]);
            assert!(circuit.flux(&equilibrium).iter().all(|x| x.abs() < 1e-10));
            for origin in 0..WIDTH {
                let mut mass = [0.; WIDTH];
                mass[origin] = 1.;
                let mut integral = [0.; WIDTH];
                circuit.step(&mut mass, &mut integral);
                assert!(mass.iter().all(|&v| v >= 0.));
                assert!((mass.iter().sum::<f64>() - 1.).abs() < 1e-12);
            }
        }
    }

    #[test]
    fn both_references_recirculate_an_intestinal_pulse_without_creating_mass() {
        for b in 0..2 {
            let circuit = Circuit::new(b).unwrap();
            let mut response = Vec::new();
            assert!(circuit.response(ABSORPTION, &mut response));
            let mut previous = [0.; WIDTH];
            for row in response.chunks_exact(WIDTH) {
                let mut total = 0.;
                for i in 0..WIDTH {
                    let concentration = 1. + (row[i] - previous[i]) / STEP;
                    assert!(concentration >= -1e-10);
                    total += circuit.volume[i % N] * concentration;
                    previous[i] = row[i];
                }
                assert!((total - 5000.).abs() < 1e-7);
            }
            let at = |name: &str, t: usize| {
                let i = EDGES.iter().position(|e| e.source == name).unwrap();
                let offset = (t * 4) * WIDTH + i;
                1. + (response[offset + WIDTH] - response[offset]) / STEP
            };
            assert!(at("gut", 1) > at("portal", 1));
            assert!(at("portal", 5) > at("liver", 5));
            assert!(at("liver", 8) > at("lv", 8));
            assert!(at("rBrain", 60) > 0.);
        }
        assert!(regional_response(2, 0).is_null());
        assert!(!regional_response(0, N).is_null());
        assert!(regional_response(0, N + 1).is_null());
        assert_eq!(regional_length(), 0);
    }
}
