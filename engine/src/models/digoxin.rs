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
const SPLENIC: f64 = 0.19 * 2.36;
const RENAL: f64 = 0.28 * 3.73;
const HEPATIC: f64 = 1.69 * 10.83;
const PULMONARY: f64 = 1.17 * 4.83;
const CARDIAC: f64 = 0.31 * 3.42;
const CEREBRAL: f64 = 1.45 * 7.11;
const SPLENIC_FLOW: f64 = 0.08;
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

    let mut supply = |site, flow: f64, distribution: f64, return_to| {
        m.transfer(ARTERY, site, flow / 1.73);
        m.transfer(site, return_to, flow / distribution);
    };
    for (i, (v, q, k)) in WALLS.into_iter().enumerate() {
        supply(i + 6, q, v * k, LIVER);
    }
    supply(SPLEEN, SPLENIC_FLOW, SPLENIC, LIVER);
    supply(KIDNEY, 1.24, RENAL, VEIN);
    supply(HEART, 0.24, CARDIAC, VEIN);
    supply(BRAIN, 0.7, CEREBRAL, VEIN);
    supply(MUSCLE, 0.75, 35. * 7.35, VEIN);
    supply(SKIN, 0.3, 7.8 * 10.64, VEIN);
    supply(FAT, 0.26, 10. * 142.15, VEIN);
    supply(OTHER, 0.592, 5.1 * 0.01, VEIN);
    m.transfer(ARTERY, LIVER, 0.3 / 1.73);
    m.transfer(LIVER, VEIN, 1.518 / HEPATIC);
    m.transfer(VEIN, LUNG, 5.6 / 3.47);
    m.transfer(LUNG, ARTERY, 5.6 / PULMONARY);
    let loss = |q: f64, cl: f64| q * cl / (q - cl);
    m.transfer(KIDNEY, URINE, loss(1.24, 0.0984) / RENAL);
    m.transfer(LIVER, HEPATIC_LOSS, loss(1.518, 0.0416) / HEPATIC);
    m
}

fn amounts(time: &[f64]) -> Samples {
    let minutes: Vec<_> = time.iter().map(|t| t * 60.).collect();
    circuit().run(&minutes, &[pulse(0., 0, 250.)], None)
}

pub(super) fn inventory(time: &[f64]) -> super::Inventory {
    let rows = amounts(time)
        .into_iter()
        .map(|a| {
            vec![
                a[ARTERY] + a[VEIN],
                a[LUNG],
                a[LIVER],
                a[KIDNEY],
                a[HEART],
                a[BRAIN],
                a[MUSCLE],
                a[SKIN],
                a[FAT],
                a[OTHER],
                a[SPLEEN],
                a[6],
                a[7..10].iter().sum(),
                a[10] + a[11],
                a[0],
                a[1..4].iter().sum(),
                a[4] + a[5],
                a[FECES],
                a[URINE],
                a[HEPATIC_LOSS],
            ]
        })
        .collect();
    super::Inventory {
        unit: "µg",
        species: &["Digoxin"],
        tissues: &[
            "blood", "lungs", "liver", "kidney", "heart", "brain", "muscle", "skin", "fat",
            "other", "spleen", "stomach", "gut", "bowel",
        ],
        contents: &["stomach", "gut", "bowel"],
        losses: &["Faecal loss", "Urinary loss", "Hepatic removal"],
        rows,
    }
}

pub fn calculate(time: &[f64]) -> Samples {
    let gut_flow: f64 = WALLS.iter().map(|(_, q, _)| q).sum();
    amounts(time)
        .iter()
        .map(|a| {
            // The portal sample mixes splenic and gut outflows before hepatic arterial blood enters.
            let spleen = SPLENIC_FLOW * a[SPLEEN] / SPLENIC;
            let gi = WALLS
                .iter()
                .enumerate()
                .map(|(i, (v, q, k))| q * a[i + 6] / (v * k))
                .sum::<f64>();
            vec![
                a[VEIN] / 3.47,
                a[ARTERY] / 1.73,
                (spleen + gi) / (gut_flow + SPLENIC_FLOW),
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
                gi / gut_flow,
                a[SPLEEN] / SPLENIC,
                a[LIVER] / HEPATIC,
                a[BRAIN] / CEREBRAL,
                a[KIDNEY] / RENAL,
                a[HEART] / CARDIAC,
                a[LUNG] / PULMONARY,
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
        let total = a[0] * 3.47 + a[1] * 1.73 + a[3..22].iter().sum::<f64>();
        assert!((total - 250.).abs() < 1e-7, "mass {total}");
        let portal = (1.138 * a[22] + SPLENIC_FLOW * a[23]) / 1.218;
        assert!((portal - a[2]).abs() < 1e-9);
        assert!((a[24] * HEPATIC - a[9]).abs() < 1e-9);
    }
    let maximum = rows.iter().map(|a| a[0]).fold(0., f64::max);
    let auc: f64 = rows.windows(2).map(|r| (r[0][0] + r[1][0]) / 120.).sum();
    assert!(
        (maximum / 1.41 - 1.).abs() < 0.1 && (auc / 7.7 - 1.).abs() < 0.1,
        "peak {maximum}, area {auc}"
    );
}
