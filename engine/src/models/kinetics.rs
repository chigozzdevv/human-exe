use super::linear::{Model, Samples, infusion, pulse};

pub(super) const INSULIN_TRANSFER: [f64; 2] = [0.34, 0.86];

pub fn calculate(id: &str, selection: usize, t: &[f64]) -> Option<Samples> {
    Some(match id {
        "aspirin" => {
            let mut m = Model::new(6);
            m.transfer(0, 1, if selection == 0 { 0.053 } else { 0.22 });
            m.transfer(1, 2, 2.32);
            m.transfer(1, 3, 0.57);
            m.transfer(2, 3, 2.97);
            m.exchange(3, 4, 7.5, 1.98, 0.08);
            m.transfer(3, 5, 2.76 / 7.5);
            let dose = 100000. / 180.16;
            let inputs: Vec<_> = (0..5)
                .flat_map(|d| {
                    let h = 24. * f64::from(d);
                    [
                        pulse(h, 0, dose * 0.31),
                        infusion(h + 2.81, 1, dose * 0.69, 1.58),
                    ]
                })
                .collect();
            m.run(t, &inputs, None)
                .iter()
                .map(|x| vec![x[2] / 23.51, x[3] / 7.5])
                .collect()
        }
        "regular-human-insulin" => {
            let mut m = Model::new(5);
            for (i, k) in INSULIN_TRANSFER.into_iter().enumerate() {
                m.transfer(i, i + 1, k);
            }
            m.remove(2, 8.55);
            m.exchange(2, 3, 4.5, 56.4486, 29.5602);
            m.0[(4, 2)] = 1.24;
            m.0[(4, 4)] = -1.24;
            m.run(t, &[pulse(0., 0, 15000.)], None)
                .iter()
                .map(|x| {
                    let p = x[4].max(0.).powf(1.8);
                    vec![x[2] / 4.5, 2.7 + 11.9059 * p / (152.0_f64.powf(1.8) + p)]
                })
                .collect()
        }
        "enalapril" => {
            let mut m = Model::new(13);
            for i in 0..7 {
                m.transfer(i, i + 1, 9. / 0.57);
            }
            m.transfer(7, 8, 7.78);
            m.remove(8, 0.312);
            m.transfer(8, 9, 0.683);
            m.transfer(9, 10, 3. / 0.942);
            m.transfer(10, 11, 3. / 0.942);
            m.transfer(11, 12, 0.06);
            m.transfer(12, 11, 0.057);
            m.remove(11, 0.192);
            m.run(t, &[pulse(0., 0, 6300.)], None)
                .iter()
                .map(|x| vec![x[8] / 51.6, x[11] / 44.7])
                .collect()
        }
        "clopidogrel" => {
            let mut m = Model::new(3);
            m.transfer(0, 1, 0.592);
            m.transfer(1, 2, 0.045 * 14500. / 7660.);
            m.remove(1, 0.955 * 14500. / 7660.);
            m.remove(2, 252. / 4.89);
            let inputs: Vec<_> = (0..8).map(|i| pulse(f64::from(i) * 24., 0, 75.)).collect();
            let grid: Vec<_> = t.iter().map(|s| s + 168.).collect();
            m.run(&grid, &inputs, None)
                .iter()
                .map(|x| vec![x[1] * 1000. / 7660., x[2] * 1000. / 4.89])
                .collect()
        }
        "metronidazole" => {
            let mut m = Model::new(5);
            m.remove(0, 7.28 / 5.85);
            m.exchange(
                0,
                1,
                5.85,
                (70. - 5.85 - 0.0637 - 0.24 - 0.13) * 0.796,
                0.86 * 312.,
            );
            m.exchange(0, 2, 5.85, 0.0637, 42.);
            m.exchange(2, 3, 0.0637, 0.24, 6.4);
            m.exchange(2, 4, 0.0637, 0.13, 3.2);
            m.transfer(3, 4, 0.0105 / 0.24);
            m.transfer(4, 2, 0.024 / 0.13);
            m.run(t, &[infusion(0., 0, 500., 0.5)], Some(8.))
                .iter()
                .map(|x| vec![x[0] / 5.85 / 0.82, x[3] / 0.24, x[4] / 0.13])
                .collect()
        }
        "amoxicillin" => {
            let mut m = Model::new(2);
            m.transfer(0, 1, 0.635);
            m.remove(1, 15.5 / (70. * 0.33));
            let f = 0.177 / 1.177;
            m.run(
                t,
                &[
                    pulse(0., 0, 1000. * f),
                    infusion(0.19, 1, (1. - f) * 1000. * 1300. / 2300., 1.44),
                ],
                None,
            )
            .iter()
            .map(|x| vec![x[1] / (70. * 0.33)])
            .collect()
        }
        "thc-oral" => {
            let mut m = Model::new(11);
            m.transfer(0, 1, 1.46);
            m.exchange(1, 2, 204., 30.2, 59.9);
            m.exchange(1, 3, 204., 88.3, 29.7);
            m.exchange(3, 4, 88.3, 91.8 * 14., 5.5);
            m.transfer(1, 5, 87. / 204.);
            m.exchange(5, 6, 49.1, 9.95, 19.9);
            m.exchange(5, 7, 49.1, 84.3, 47.3);
            m.exchange(7, 8, 84.3, 98.7 * 9.87, 5.11);
            m.transfer(5, 9, 0.904 * 80.4 / 49.1);
            m.remove(5, 0.096 * 80.4 / 49.1);
            m.exchange(9, 10, 0.986, 27.6, 6.35);
            m.remove(9, 4.34 / 0.986);
            m.run(t, &[pulse(0., 0, 5. * 0.144)], None)
                .iter()
                .map(|x| {
                    vec![
                        1000. * x[1] / 204.,
                        1000. * x[5] / 49.1,
                        1000. * x[9] / 0.986,
                    ]
                })
                .collect()
        }
        _ => return None,
    })
}
