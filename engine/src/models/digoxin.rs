use super::linear::{Model, Samples, pulse};

const ARTERY: usize = 12;
const VEIN: usize = 13;
const LUNG: usize = 14;
const LIVER: usize = 15;
const KIDNEY: usize = 16;
const HEART: usize = 17;
const BRAIN: usize = 18;
const MUSCLE: usize = 19;
const SKIN: usize = 20;
const FAT: usize = 21;
const OTHER: usize = 22;
const SPLEEN: usize = 23;
const FECES: usize = 24;
const URINE: usize = 25;
const HEPATIC_LOSS: usize = 26;
const WALLS: [(f64, f64, f64); 6] = [
    (0.16, 0.038, 2.55),
    (0.07, 0.118, 7.88),
    (0.209, 0.413, 7.88),
    (0.139, 0.244, 7.88),
    (0.116, 0.044, 7.88),
    (1.116, 0.281, 7.88),
];

fn circuit() -> Model {
    let mut m = Model::new(27);
    let transit = [0.0462, 0.0462, 0.012, 0.0058, 0.0025, 0.00085];
    for (segment, rate) in transit.into_iter().enumerate() {
        m.transfer(
            segment,
            if segment == 5 { FECES } else { segment + 1 },
            rate,
        );
    }
    for (i, radius) in [2., 1.63, 1.45].into_iter().enumerate() {
        m.transfer(i + 1, i + 7, 2. * 0.0282 / radius);
    }

    let mut supply = |site, volume: f64, flow: f64, partition: f64, return_to| {
        m.transfer(ARTERY, site, flow / 1.73);
        m.transfer(site, return_to, flow / (volume * partition));
    };
    for (i, (v, q, k)) in WALLS.into_iter().enumerate() {
        supply(i + 6, v, q, k, LIVER);
    }
    supply(SPLEEN, 0.19, 0.08, 2.36, LIVER);
    supply(KIDNEY, 0.28, 1.24, 3.73, VEIN);
    supply(HEART, 0.31, 0.24, 3.42, VEIN);
    supply(BRAIN, 1.45, 0.7, 7.11, VEIN);
    supply(MUSCLE, 35., 0.75, 7.35, VEIN);
    supply(SKIN, 7.8, 0.3, 10.64, VEIN);
    supply(FAT, 10., 0.26, 142.15, VEIN);
    supply(OTHER, 5.1, 0.592, 0.01, VEIN);
    m.transfer(ARTERY, LIVER, 0.3 / 1.73);
    m.transfer(LIVER, VEIN, 1.518 / (1.69 * 10.83));
    m.transfer(VEIN, LUNG, 5.6 / 3.47);
    m.transfer(LUNG, ARTERY, 5.6 / (1.17 * 4.83));
    let loss = |q: f64, cl: f64| q * cl / (q - cl);
    m.transfer(KIDNEY, URINE, loss(1.24, 0.0984) / (0.28 * 3.73));
    m.transfer(LIVER, HEPATIC_LOSS, loss(1.518, 0.0416) / (1.69 * 10.83));
    m
}

pub fn calculate(time: &[f64]) -> Samples {
    let minutes: Vec<_> = time.iter().map(|t| t * 60.).collect();
    circuit()
        .run(&minutes, &[pulse(0., 0, 250.)], None)
        .iter()
        .map(|a| {
            // The portal sample mixes splenic and gut outflows before hepatic arterial blood enters.
            let spleen = 0.08 * a[SPLEEN] / (0.19 * 2.36);
            let gi = WALLS
                .iter()
                .enumerate()
                .map(|(i, (v, q, k))| q * a[i + 6] / (v * k))
                .sum::<f64>();
            vec![
                a[VEIN] / 3.47,
                a[ARTERY] / 1.73,
                (spleen + gi) / 1.218,
                a[0],
                a[1],
                a[2],
                a[3],
                a[4] + a[5],
                a[6..12].iter().sum(),
                a[LIVER],
                a[KIDNEY],
                a[LUNG],
                a[HEART],
                a[BRAIN],
                a[MUSCLE],
                a[SKIN],
                a[FAT],
                a[SPLEEN],
                a[OTHER],
                a[URINE],
                a[HEPATIC_LOSS],
                a[FECES],
            ]
        })
        .collect()
}

#[test]
fn portal_and_systemic_loops_close() {
    let times: Vec<_> = (0..=1440).map(|i| i as f64 / 60.).collect();
    let rows = calculate(&times);
    for a in &rows {
        assert!(a.iter().all(|&x| x >= -1e-10 && x.is_finite()));
        let total = a[0] * 3.47 + a[1] * 1.73 + a[3..].iter().sum::<f64>();
        assert!((total - 250.).abs() < 1e-7, "mass {total}");
    }
    let maximum = rows.iter().map(|a| a[0]).fold(0., f64::max);
    let auc: f64 = rows.windows(2).map(|r| (r[0][0] + r[1][0]) / 120.).sum();
    assert!(
        (maximum / 1.41 - 1.).abs() < 0.1 && (auc / 7.7 - 1.).abs() < 0.1,
        "peak {maximum}, area {auc}"
    );
}
