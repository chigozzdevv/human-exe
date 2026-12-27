use super::linear::{Model, Samples, infusion, pulse};

pub fn calculate(id: &str, index: usize, time: &[f64]) -> Option<Samples> {
    if index != 0 {
        return None;
    }
    Some(match id {
        "spironolactone" => spironolactone(time),
        "ethanol" => super::ethanol::calculate(time),
        "digoxin" => super::digoxin::calculate(time),
        "montelukast" => montelukast(time),
        "fexofenadine" => fexofenadine(time),
        "fluconazole" => fluconazole(time),
        "carbamazepine" => carbamazepine(time),
        "efavirenz" => efavirenz(time),
        _ => return None,
    })
}

fn montelukast(time: &[f64]) -> Samples {
    let kel = std::f64::consts::LN_2 / 4.09;
    let initial = 2595. * kel;
    // The Bateman peak equals the extrapolated bolus concentration times exp(-kel * time since lag).
    let peak = -(283.7 / initial).ln() / kel;
    let mut bounds = (kel, 10.);
    for _ in 0..52 {
        let mid = (bounds.0 + bounds.1) * 0.5;
        if (mid / kel).ln() / (mid - kel) > peak {
            bounds.0 = mid;
        } else {
            bounds.1 = mid;
        }
    }
    let mut m = Model::new(3);
    m.transfer(0, 1, bounds.1);
    m.transfer(1, 2, kel);
    m.run(time, &[pulse(3.39 - peak, 0, 10.)], None)
        .iter()
        .map(|a| vec![a[1] * initial / 10., (10. - a[1] - a[2]).max(0.), a[2]])
        .collect()
}

fn spironolactone(time: &[f64]) -> Samples {
    let mut m = Model::new(8);
    for i in 0..3 {
        m.transfer(i, i + 1, 60. * 0.01524458);
    }
    let parent_rate = 60. * 8.07626 / 7.15696;
    m.transfer(3, 4, parent_rate * 0.19311);
    m.transfer(3, 6, parent_rate * (1. - 0.19311));
    m.exchange(4, 5, 70.47, 8.021, 60. * 0.110275);
    m.transfer(4, 7, 60. * 0.222487 / 70.47);
    m.run(time, &[pulse(0., 0, 25.)], None)
        .iter()
        .map(|a| {
            let active = a[4] * 1000. / 70.47;
            let effect = 99.78 * active / (active + 1.8296);
            vec![
                a[3] * 1000. / 7.15696,
                active,
                effect,
                a[0..3].iter().sum(),
                a[5],
                a[6],
                a[7],
            ]
        })
        .collect()
}

fn fexofenadine(time: &[f64]) -> Samples {
    let mut m = Model::new(5);
    m.transfer(0, 1, 0.282);
    m.exchange(1, 2, 12., 157., 44.);
    m.transfer(1, 3, 116. / 12.);
    m.0[(4, 0)] = 0.282;
    m.run(time, &[infusion(0., 0, 25., 1.59)], None)
        .iter()
        .map(|a| vec![a[1] * 1000. / 12., a[0], a[4], a[2], a[3]])
        .collect()
}

fn fluconazole(time: &[f64]) -> Samples {
    let mut m = Model::new(5);
    m.transfer(0, 1, 8.78);
    m.transfer(1, 2, 35.43);
    m.transfer(2, 1, 28.63);
    m.transfer(1, 3, 12.2);
    m.transfer(3, 1, 18.1);
    m.transfer(1, 4, 0.72 / 18.07);
    m.run(time, &[pulse(0., 0, 800.)], None)
        .iter()
        .map(|a| vec![a[1] / 18.07, a[2] / 32.07, a[0], a[3], a[4]])
        .collect()
}

fn carbamazepine(time: &[f64]) -> Samples {
    let mut m = Model::new(6);
    let kel = 1.96 / 161.;
    m.transfer(0, 1, kel + 0.409);
    for (i, (fraction, clearance)) in [(0.36, 9.71), (0.32, 726.), (0.32, 543.)]
        .iter()
        .enumerate()
    {
        m.transfer(1, i + 2, kel * fraction);
        m.transfer(i + 2, 5, clearance / 39.2);
    }
    m.run(time, &[pulse(0., 0, 400_000. / 236.27)], None)
        .iter()
        .map(|a| {
            vec![
                a[1] / 161.,
                a[2] / 39.2,
                a[3] / 39.2,
                a[4] / 39.2,
                a[0],
                a[5],
            ]
        })
        .collect()
}

fn efavirenz(time: &[f64]) -> Samples {
    let mut m = Model::new(4);
    m.transfer(0, 1, 0.504);
    m.exchange(1, 2, 125., 374., 32.3);
    m.transfer(1, 3, 7.52 / 125.);
    let inputs = [
        pulse(1.97, 0, 600. * 0.414),
        infusion(0.445, 1, 600. * 0.586, 0.675),
    ];
    m.run(time, &inputs, None)
        .iter()
        .map(|a| vec![a[1] / 125., (600. - a[1] - a[2] - a[3]).max(0.), a[2], a[3]])
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn montelukast_matches_the_adult_summary() {
        let time = (0..=6000).map(|i| i as f64 * 0.01).collect::<Vec<_>>();
        let rows = montelukast(&time);
        let peak = rows
            .iter()
            .enumerate()
            .max_by(|(_, a), (_, b)| a[0].total_cmp(&b[0]))
            .unwrap();
        assert_eq!(peak.0, 339);
        assert!((peak.1[0] - 283.7).abs() < 1e-8);
        let area: f64 = rows.windows(2).map(|a| (a[0][0] + a[1][0]) * 0.005).sum();
        assert!((area - 2595.).abs() < 0.25);
    }

    #[test]
    fn fixed_oral_examples_account_for_depots_tissues_and_eliminated_material() {
        let time: Vec<_> = (0..=2880).map(|i| i as f64 / 20.).collect();
        let spiro = spironolactone(&time);
        let peak = spiro.iter().map(|a| a[1]).fold(0., f64::max);
        assert!((peak - 36.).abs() < 2., "canrenone peak {peak}");
        for row in spiro {
            let remaining = (row[0] * 7.15696 + row[1] * 70.47) / 1000.;
            assert!((remaining + row[3..].iter().sum::<f64>() - 25.).abs() < 1e-8);
            assert!((0. ..99.78).contains(&row[2]));
        }
        for (row, &t) in fexofenadine(&time).iter().zip(&time) {
            let in_body = row[0] * 0.012 + row[3] + row[4];
            assert!((in_body - row[2]).abs() < 1e-8);
            assert!((row[1] + in_body - 25. * (t / 1.59).min(1.)).abs() < 1e-8);
        }
        for row in fluconazole(&time) {
            assert!(
                (row[0] * 18.07 + row[1] * 32.07 + row[2..].iter().sum::<f64>() - 800.).abs()
                    < 1e-8
            );
        }
        for row in carbamazepine(&time) {
            let metabolites = row[1..4].iter().sum::<f64>() * 39.2;
            assert!(
                (row[0] * 161. + metabolites + row[4] + row[5] - 400_000. / 236.27).abs() < 1e-8
            );
        }
        for row in efavirenz(&time) {
            assert!((row[0] * 125. + row[1..].iter().sum::<f64>() - 600.).abs() < 1e-8);
        }
    }
}
