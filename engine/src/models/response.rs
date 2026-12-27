use super::linear::Samples;
use std::{
    array,
    f64::consts::{LN_2, TAU},
};

pub(super) fn advance<const N: usize>(
    y: &mut [f64; N],
    start: f64,
    end: f64,
    limit: f64,
    rate: impl Fn(f64, &[f64; N]) -> [f64; N],
) {
    let steps = ((end - start) / limit).ceil().max(1.) as usize;
    let h = (end - start) / steps as f64;
    for i in 0..steps {
        let t = start + h * i as f64;
        let shift = |k: [f64; N], step: f64| array::from_fn(|j| y[j] + step * k[j]);
        let a = rate(t, y);
        let b = rate(t + h / 2., &shift(a, h / 2.));
        let c = rate(t + h / 2., &shift(b, h / 2.));
        let d = rate(t + h, &shift(c, h));
        for j in 0..N {
            y[j] += h * (a[j] + 2. * (b[j] + c[j]) + d[j]) / 6.;
        }
    }
}

fn integrate<const N: usize>(
    t: &[f64],
    mut y: [f64; N],
    period: Option<(f64, f64)>,
    step: f64,
    rate: impl Fn(f64, &[f64; N]) -> [f64; N],
    output: impl Fn(&[f64; N]) -> Vec<f64>,
) -> Samples {
    let mut start = 0.;
    let mut index = 0_u32;
    t.iter()
        .map(|&end| {
            if let Some((interval, amount)) = period {
                while (index as f64) * interval < end {
                    let next = index as f64 * interval;
                    advance(&mut y, start, next, step, &rate);
                    y[0] += amount;
                    index += 1;
                    start = next;
                }
            }
            advance(&mut y, start, end, step, &rate);
            start = end;
            output(&y)
        })
        .collect()
}

fn warfarin(t: &[f64]) -> Samples {
    integrate(
        t,
        [5., 0., 0., 1., 1., 1., 1., 1., 1., 1.],
        None,
        0.0005,
        |_, y| {
            let exchange = 0.131 * (y[1] / 13.8 - y[2] / 6.59);
            let effect = 1. / (1. + (y[1].max(0.) / 13.8 / 4.61).powf(0.424));
            array::from_fn(|i| match i {
                0 => -2. * y[0],
                1 => 2. * y[0] - 0.314 * y[1] / 13.8 - exchange,
                2 => exchange,
                3 => (effect - y[3]) / 11.6,
                9 => (effect - y[9]) / 120.,
                _ => (y[i - 1] - y[i]) / 11.6,
            })
        },
        |y| vec![y[1] / 13.8, 20. * (1. - y[8] * y[9]).max(0.).powf(3.61)],
    )
}

pub(super) const TIRZEPATIDE_KA: f64 = 6.2664;

fn tirzepatide(t: &[f64]) -> Samples {
    let weeks: Vec<_> = t.iter().map(|v| v / 168.).collect();
    integrate(
        &weeks,
        [0., 0., 0., 45., 73.5],
        Some((1., 5. * 0.8)),
        0.001,
        |time, &[depot, central, peripheral, fat, lean]| {
            let size = ((fat + lean) / 70.).powf(0.8);
            let volume = (0.482 * fat + lean) / 70.;
            let plasma = central / (2.47 * volume);
            let transfer = 21.168 * size * (plasma - peripheral / (3.98 * volume));
            let cp = 1000. * plasma;
            let placebo = 2_f64.powf(-time / 40.3);
            let a = (0.213 * placebo + 0.319 * cp / (518. + cp)).min(1.);
            let b = (0.0658 * placebo + 0.144 * cp / (1760. + cp)).min(1.);
            [
                -TIRZEPATIDE_KA * depot,
                TIRZEPATIDE_KA * depot - 5.5272 * size * plasma - transfer,
                transfer,
                0.0314 * (45. * (1. - a) - fat),
                0.0314 * (73.5 * (1. - b) - lean),
            ]
        },
        |y| {
            vec![
                y[3],
                y[4],
                1000. * y[1] / (2.47 * (0.482 * y[3] + y[4]) / 70.),
            ]
        },
    )
}

fn vitamin_d(t: &[f64]) -> Samples {
    fn loss(c: f64) -> f64 {
        0.033 * c / (1. + (86.3 / c).powf(5.64))
    }
    fn flow([v, l, r, a]: [f64; 4], net: f64) -> [f64; 4] {
        [
            70.824 * l + 241.176 * r - 312. * v,
            70.824 * (a - l) + net,
            241.176 * (a - r),
            312. * (v - a),
        ]
    }
    let endogenous = 3. * loss(48.);
    let parent = [4.2, 1.8, 62.6 * 0.09, 1.4];
    let metabolite = [4.2, 1.8, 62.6 * 0.54, 1.4];
    let mut initial = [0.; 9];
    for i in 0..4 {
        initial[i + 1] = parent[i] * endogenous / 0.21;
        initial[i + 5] = metabolite[i] * 48.;
    }
    integrate(
        t,
        initial,
        Some((24., 12500. / 384.64)),
        0.002,
        |_, x| {
            let a = array::from_fn(|i| x[i + 1] / parent[i]);
            let b = array::from_fn(|i| x[i + 5] / metabolite[i]);
            let absorbed = 0.19 * x[0];
            let clearance = 0.21 * a[1];
            let mut d = [-absorbed; 9];
            d[1..5].copy_from_slice(&flow(a, endogenous + absorbed - clearance));
            d[5..].copy_from_slice(&flow(b, clearance / 3. - loss(b[1])));
            d
        },
        |x| vec![x[1] / 4.2, x[5] / 4.2],
    )
}

fn azithromycin(t: &[f64]) -> Samples {
    fn free(x: f64) -> f64 {
        let c = x * 1000. / 160.;
        0.4984 + 0.5339 * c / (230.9 + c)
    }
    let hours: Vec<_> = t
        .iter()
        .skip(1)
        .map(|h| ((h - 1.45) * 4.).round() / 4.)
        .collect();
    let mut rows = vec![vec![0.; 4]];
    rows.extend(integrate(
        &hours,
        [0.; 6],
        Some((24., 500.)),
        0.003,
        |_, &[depot, c, a, b, tissue, deep]| {
            let flow1 = 207. * (c / 160. - a / 1190.);
            let flow2 = 101. * (c / 160. - b / 9721.);
            let binding = 0.56 * tissue - 0.05 * deep;
            [
                -0.88 * depot,
                0.88 * depot - 258. * c / 160. - flow1 - flow2,
                flow1,
                flow2,
                0.16 * free(c) * c - 0.15 * tissue - binding,
                binding,
            ]
        },
        |x| {
            let tissue = x[4] / (160. * 0.16 / 0.15);
            vec![
                free(x[1]) * x[1] / 160.,
                tissue * 0.55,
                tissue * 0.25,
                tissue * 52. * 0.0076,
            ]
        },
    ));
    rows
}

pub fn calculate(id: &str, selection: usize, t: &[f64]) -> Option<Samples> {
    Some(match id {
        "warfarin" => warfarin(t),
        "tirzepatide" => tirzepatide(t),
        "vitamin-d3" => vitamin_d(t),
        "azithromycin" => azithromycin(t),
        "simvastatin" => integrate(
            t,
            [0., 0., 0., 1400.],
            Some((24., 40.)),
            0.004,
            |_, &[depot, c, acid, ldl]| {
                let loss = c * 1740. / 8980.;
                let concentration = 1000. * acid / 1190.;
                [
                    -2.76 * depot,
                    2.76 * depot - loss,
                    0.30 * loss - 383. * acid / 1190.,
                    29.52 * (1. - 0.489 * concentration / (0.0868 + concentration) - ldl / 1400.),
                ]
            },
            |x| {
                if selection == 0 {
                    vec![x[1] * 1000. / 8980., x[2] * 1000. / 1190.]
                } else {
                    vec![x[3]]
                }
            },
        ),
        "cefuroxime-axetil" => integrate(
            t,
            [250., 0., 0.],
            None,
            0.002,
            |time, &[stomach, gut, c]| {
                let emax = 10. / (1. + 0.762_f64.exp()) - 1.;
                let release = 0.505
                    * 250.
                    * (1. + emax * time.powi(10) / (1.61_f64.powi(10) + time.powi(10)))
                    * stomach
                    / (0.426 * 250. + stomach);
                let absorption = LN_2 * 60. / 9.34 * gut;
                [-release, release - absorption, absorption - 21.7 * c / 38.7]
            },
            |x| vec![x[2] / 38.7],
        ),
        "naproxen" => t
            .iter()
            .map(|h| {
                let w = h / 168.;
                [0_f64, 1.]
                    .map(|i| {
                        ((5.2 + (-1.16 - 0.79 * i) * w / (w + (-0.37 - 1.17 * i).exp())) * 1e5)
                            .round()
                            / 1e5
                    })
                    .to_vec()
            })
            .collect(),
        "atorvastatin" => t
            .iter()
            .map(|h| vec![152. * (1. - 5.67 / 12.22 * (1. - (-32.8 / 152. * h / 24.).exp()))])
            .collect(),
        "glibenclamide" => t
            .iter()
            .map(|h| {
                let a = TAU * h / 8.;
                vec![
                    (15.9 + 0.95 * a.cos() + 1.45 * a.sin() - 1.95 * (2. * a).cos()
                        + 2.63 * (2. * a).sin())
                        * (1. - 2.5 * 0.34 / 4.71),
                ]
            })
            .collect(),
        _ => return None,
    })
}
