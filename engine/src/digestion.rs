use std::{array, cell::RefCell};

const CARBOHYDRATE: f64 = 1. / 40.;
const RECOVERY: f64 = 0.8;
const PROTEIN: f64 = 1. / 88.99;
const PROCESS: f64 = 0.01963;
const STORE: f64 = 0.2223;
const RELEASE: f64 = 0.07231;
const BREAKDOWN: f64 = 0.1111;
const WIDTH: usize = 21;
const END: u32 = 8 * 3600;

#[derive(Clone, Copy, Debug)]
struct Meal {
    bites: u32,
    interval: u32,
    transit: u32,
}
type State = [f64; 13];

impl Meal {
    fn valid(self) -> bool {
        (1..=36).contains(&self.bites)
            && (1..=60).contains(&self.interval)
            && (1..=20).contains(&self.transit)
    }

    fn delivered(self, t: f64) -> f64 {
        (0..self.bites)
            .map(|i| (t - f64::from(i * self.interval + self.transit)).clamp(0., 1.))
            .sum::<f64>()
            / f64::from(self.bites)
    }
}

// Each input is one gram of nutrient equivalents before scaling to the selected food.
fn derivative(
    [c0, c1, _, _, p0, p1, _, f0, f1, reserve, f2, plasma, _]: State,
    feed: f64,
) -> State {
    let carb = CARBOHYDRATE * c1;
    let uptake = PROTEIN * p1;
    let store = STORE * f1 - RELEASE * reserve;
    let transfer = PROCESS * f2;
    let breakdown = BREAKDOWN * plasma;
    [
        feed - CARBOHYDRATE * c0,
        CARBOHYDRATE * c0 - carb,
        carb * RECOVERY,
        carb * (1. - RECOVERY),
        feed - PROTEIN * p0,
        PROTEIN * p0 - uptake,
        uptake,
        feed - PROCESS * f0,
        PROCESS * (f0 - f1) - store,
        store,
        PROCESS * f1 - transfer,
        transfer - breakdown,
        breakdown,
    ]
}

fn step(state: &mut State, minutes: f64, feed: f64) {
    let shift = |k: State, scale: f64| array::from_fn(|i| state[i] + k[i] * scale);
    let a = derivative(*state, feed);
    let b = derivative(shift(a, minutes / 2.), feed);
    let c = derivative(shift(b, minutes / 2.), feed);
    let d = derivative(shift(c, minutes), feed);
    for i in 0..state.len() {
        state[i] += minutes / 6. * (a[i] + 2. * (b[i] + c[i]) + d[i]);
    }
}

fn sample(time: f64, delivered: f64, x: State) -> [f64; WIDTH] {
    let [
        c0,
        c1,
        c2,
        other,
        p0,
        p1,
        p2,
        f0,
        f1,
        reserve,
        f2,
        plasma,
        used,
    ] = x;
    [
        time,
        delivered,
        c0,
        c1,
        c2,
        other,
        CARBOHYDRATE * RECOVERY * c1,
        p0,
        p1,
        p2,
        PROTEIN * p1,
        f0,
        f1,
        reserve,
        f2,
        plasma,
        used,
        PROCESS * f2,
        CARBOHYDRATE * c0,
        PROTEIN * p0,
        PROCESS * f0,
    ]
}

fn table(meal: Meal, refine: u32) -> Vec<f64> {
    if !meal.valid() {
        return Vec::new();
    }
    let mut x = [0.; 13];
    let mut rows = Vec::new();
    rows.extend(sample(0., 0., x));
    let end = (meal.bites - 1) * meal.interval + meal.transit + 1;
    let mut ticks = 0;
    while ticks < END * 4 {
        let seconds = ticks / 4;
        let stride = if seconds < end.max(120) {
            1
        } else if seconds < 1200 {
            20
        } else {
            120
        };
        let next = (ticks + stride).min(4 * END);
        let time = f64::from(ticks) / 4.;
        let until = f64::from(next) / 4.;
        let n = refine * ((next - ticks).div_ceil(8));
        let minutes = (until - time) / 60.;
        let total = meal.delivered(until);
        let feed = (total - meal.delivered(time)) / minutes;
        for _ in 0..n {
            step(&mut x, minutes / f64::from(n), feed);
        }
        rows.extend(sample(until, total, x));
        ticks = next;
    }
    rows
}

thread_local! {
    static DATA:RefCell<Vec<f64>>=const{RefCell::new(Vec::new())};
}

#[unsafe(no_mangle)]
pub extern "C" fn digestion(bites: u32, interval: u32, transit: u32) -> *const f64 {
    DATA.with_borrow_mut(|data| {
        *data = table(
            Meal {
                bites,
                interval,
                transit,
            },
            1,
        );
        if data.is_empty() {
            std::ptr::null()
        } else {
            data.as_ptr()
        }
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn digestion_length() -> usize {
    DATA.with_borrow(Vec::len)
}

#[cfg(test)]
mod tests {
    use super::*;

    const MEAL: Meal = Meal {
        bites: 8,
        interval: 10,
        transit: 6,
    };

    #[test]
    fn each_nutrient_balances_through_ingestion_and_clearance() {
        for meal in [
            MEAL,
            Meal { bites: 1, ..MEAL },
            Meal {
                bites: 36,
                interval: 60,
                transit: 20,
            },
        ] {
            let rows = table(meal, 1);
            let fine = table(meal, 2);
            assert!(rows.iter().all(|v| v.is_finite() && *v >= 0.));
            assert_eq!(rows.len(), fine.len());
            for (x, y) in rows.iter().zip(fine) {
                assert!((x - y).abs() < 1e-9)
            }
            for row in rows.chunks_exact(WIDTH) {
                for part in [&row[2..6], &row[7..10], &row[11..17]] {
                    assert!((row[1] - part.iter().sum::<f64>()).abs() < 1e-11)
                }
                if row[0] <= f64::from(meal.transit) {
                    assert!(row[1..].iter().all(|x| *x == 0.))
                }
                assert!((row[4] - 4. * row[5]).abs() < 1e-11)
            }
        }
    }

    #[test]
    fn uptake_matches_the_integrated_two_stage_solution() {
        for row in table(MEAL, 1).chunks_exact(WIDTH) {
            for (k, fraction, column) in [(CARBOHYDRATE, RECOVERY, 6), (PROTEIN, 1., 10)] {
                let mut rate = 0.;
                for i in 0..MEAL.bites {
                    let elapsed = row[0] - f64::from(MEAL.transit + i * MEAL.interval);
                    let remaining = |s: f64| {
                        let z = k * s.max(0.) / 60.;
                        (1. + z) * (-z).exp()
                    };
                    rate += 60. * fraction * (remaining(elapsed - 1.) - remaining(elapsed))
                        / f64::from(MEAL.bites);
                }
                assert!((row[column] - rate).abs() < 1e-12)
            }
        }
    }

    #[test]
    fn invalid_schedule_cannot_reuse_a_previous_meal() {
        assert!(!digestion(8, 10, 6).is_null());
        assert!(digestion(0, 10, 6).is_null());
        assert_eq!(digestion_length(), 0);
        assert!(digestion(u32::MAX, u32::MAX, u32::MAX).is_null())
    }
}
