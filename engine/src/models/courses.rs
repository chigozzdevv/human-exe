use super::linear::{Model, Samples, pulse};
use super::response::advance;
use nalgebra::DVector;

pub fn calculate(id: &str, index: usize, time: &[f64]) -> Option<Samples> {
    if index != 0 {
        return None;
    }
    Some(match id {
        "artemether-lumefantrine" => combined(time),
        "clarithromycin" => clarithromycin(time, 1. / 240.),
        "diclofenac" => diclofenac(time, 1. / 240.),
        _ => return None,
    })
}

fn diclofenac(time: &[f64], dt: f64) -> Samples {
    let mut state = [50., 0., 0., 0., 0., 0.];
    let mut t = 0.;
    time.iter()
        .map(|&end| {
            advance(
                &mut state,
                t,
                end,
                dt,
                |h, &[gut, central, slow, fast, _, _]| {
                    let passed = |at: f64| 1. / (1. + (20. * (at - h)).exp());
                    let gate = [passed(2.), passed(3.17), passed(4.39)];
                    let leaving =
                        gut * (1.06 * (gate[0] - gate[1]) + 8.64 * (gate[1] - gate[2]) + gate[2]);
                    let plasma = central / 3.68;
                    let first = 1.75 * (plasma - slow / 7.48);
                    let second = 7.21 * (plasma - fast / 3.79);
                    let cleared = 16.5 * plasma;
                    [
                        -leaving,
                        0.61 * leaving - first - second - cleared,
                        first,
                        second,
                        cleared,
                        0.39 * leaving,
                    ]
                },
            );
            t = end;
            let [gut, central, slow, fast, cleared, unavailable] = state;
            vec![
                central * 1000. / 3.68,
                gut,
                slow + fast,
                cleared,
                unavailable,
            ]
        })
        .collect()
}

fn clarithromycin(time: &[f64], dt: f64) -> Samples {
    let absorbed = |t: f64| {
        (0..7)
            .map(|i| {
                let elapsed = (t - 12. * i as f64).max(0.);
                -500. * (-(0.56 * elapsed).powf(2.23)).exp_m1()
            })
            .sum::<f64>()
    };
    let mut state = [0.; 3];
    let mut t = 0.;
    time.iter()
        .map(|&end| {
            while t < end {
                let until = end.min(12. * ((t / 12.).floor() + 1.));
                advance(
                    &mut state,
                    t,
                    until,
                    dt,
                    |h, &[effect, hydroxy, cleared]| {
                        let plasma = (absorbed(h) - hydroxy - cleared) / 172.;
                        let conversion = plasma * 60. * (0.1 + 0.9 / (1. + effect / 0.77));
                        let loss = hydroxy * 50.2 / 34.;
                        [2.01 * (plasma - effect), conversion - loss, loss]
                    },
                );
                t = until;
            }
            let uptake = absorbed(end);
            vec![
                (uptake - state[1] - state[2]) / 172.,
                state[1] / 34.,
                uptake,
                state[2],
            ]
        })
        .collect()
}

const OCCASIONS: [f64; 6] = [0., 8., 24., 36., 48., 60.];

fn combined(time: &[f64]) -> Samples {
    let mut first = Vec::with_capacity(time.len());
    let mut initial = DVector::zeros(7);
    for (i, &at) in OCCASIONS.iter().enumerate() {
        if time.last().is_none_or(|&last| last < at) {
            break;
        }
        let until = OCCASIONS.get(i + 1).copied().unwrap_or(f64::INFINITY);
        let mut grid: Vec<_> = time[first.len()..]
            .iter()
            .take_while(|&&t| t < until)
            .map(|&t| t - at)
            .collect();
        let carry = time.last().is_some_and(|&last| last >= until);
        if carry {
            grid.push(until - at);
        }
        let mut m = Model::new(7);
        for j in 0..3 {
            m.transfer(j, j + 1, 3. / 1.55);
        }
        m.exchange(3, 4, 141., 283., 21.7);
        m.transfer(3, 5, 79.3 * (1. + 0.551 * i as f64) / 141.);
        m.transfer(5, 6, 255. / 64.1);
        let mut rows = m.solve(&grid, &[pulse(0., 0, 80.)], initial);
        initial = DVector::from_vec(if carry { rows.pop().unwrap() } else { vec![] });
        first.extend(rows);
    }
    let mut m = Model::new(11);
    for j in 0..6 {
        m.transfer(j, j + 1, 6. / 5.43);
    }
    m.exchange(6, 7, 101., 311., 1.65);
    m.transfer(6, 8, 4.35 / 101.);
    m.exchange(8, 9, 8530., 62600., 1100.);
    m.transfer(8, 10, 744. * (28. / 38.1) / 8530.);
    let relative = 1. - 0.0647 * (480. / 45. - 9.8);
    let input = OCCASIONS.map(|t| pulse(t, 0, 480. * relative));
    let second = m.run(time, &input, None);
    assert_eq!(first.len(), second.len());
    // Amounts remain in parent equivalents until the metabolite concentration is reported.
    first
        .iter()
        .zip(second)
        .map(|(a, b)| {
            vec![
                a[3] * 1000. / 141.,
                a[5] * 1000. / 64.1 * (284.35 / 298.38),
                b[6] * 1000. / 101.,
                b[8] * 1000. / 8530. * (472.83 / 528.94),
                a[3..].iter().sum(),
                b[6..].iter().sum(),
                a[6],
                b[10],
            ]
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn samples_do_not_depend_on_including_the_next_dose() {
        let times = [0., 3., 7., 8., 9., 27., 36., 68., 96., 120.];
        let dense = combined(&times);
        for (row, &t) in dense.iter().zip(&times) {
            let single = combined(&[t]);
            for (x, y) in row.iter().zip(&single[0]) {
                assert!((x - y).abs() < 1e-7);
            }
            let n = OCCASIONS.iter().filter(|&&v| v < t).count() as f64;
            assert!(row[4] <= 80. * n + 1e-7 && row[6] <= row[4]);
            assert!(row[5] <= 480. * n + 1e-7 && row[7] <= row[5]);
        }
        assert!(dense[9][4] > 479.99 && dense[9][5] > 2718.);
    }

    #[test]
    fn intestinal_and_metabolic_rates_converge_and_balance() {
        let times = (0..=960).map(|i| i as f64 / 10.).collect::<Vec<_>>();
        for run in [clarithromycin, diclofenac] {
            let coarse = run(&times, 1. / 240.);
            let fine = run(&times, 1. / 480.);
            for (x, y) in coarse.iter().flatten().zip(fine.iter().flatten()) {
                assert!((x - y).abs() < 1e-6 * (1. + y.abs()));
            }
        }
        for row in diclofenac(&times, 1. / 240.) {
            assert!((row[0] * 0.00368 + row[1..].iter().sum::<f64>() - 50.).abs() < 1e-8);
        }
        let rows = clarithromycin(&times, 1. / 240.);
        for row in &rows {
            assert!((row[0] * 172. + row[1] * 34. + row[3] - row[2]).abs() < 1e-7);
        }
        assert!((rows.last().unwrap()[2] - 3500.).abs() < 1e-6);
    }
}
