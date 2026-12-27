use super::{Case, Model};
use anyhow::{Result, ensure};
use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet};

struct Routes {
    parent: &'static [&'static str],
    product: &'static str,
    name: &'static str,
    uptake: &'static [&'static str],
    conversion: &'static [&'static str],
    extra: &'static [(&'static str, &'static str, &'static str)],
}

fn routes(id: &str) -> Routes {
    match id {
        "omeprazole" => Routes {
            parent: &["some", "rome"],
            product: "omeoh",
            name: "5-hydroxyomeprazole",
            uptake: &["GU__SOMEABS", "GU__ROMEABS"],
            conversion: &["LI__SOMECYP2C19OH", "LI__ROMECYP2C19", "LI__ROMECYP3A4OH"],
            extra: &[
                ("secretion", "GU__pp_rate", "mmol/min"),
                ("active", "GU__pp_active", "model units"),
                ("inactive", "GU__pp_inactive", "model units"),
                ("acid", "GU__protons_stomach", "mmol/L"),
                ("inhibited", "GU__ppi", "model units/min"),
                ("acidity", "pH", "pH"),
            ],
        },
        "losartan" => Routes {
            parent: &["los"],
            product: "e3174",
            name: "E3174",
            uptake: &["GU__LOSABS"],
            conversion: &["LI__LOS2E3174"],
            extra: &[
                ("systolic", "SBP", "mmHg"),
                ("diastolic", "DBP", "mmHg"),
                ("uptake", "GU__los", "mmol/L"),
                ("aldosterone", "ald", "mmol/L"),
                ("angiotensin", "ang2", "mmol/L"),
            ],
        },
        "glimepiride" => Routes {
            parent: &["gli"],
            product: "m1",
            name: "M1",
            uptake: &["GU__GLIABS"],
            conversion: &["LI__GLI2M1"],
            extra: &[
                ("secondary", "Cve_m2", "mmol/L"),
                ("secondaryRate", "LI__M12M2", "mmol/min"),
            ],
        },
        "dapagliflozin" => Routes {
            parent: &["dap"],
            product: "d3g",
            name: "D3G",
            uptake: &["GU__DAPABS"],
            conversion: &["LI__DAP2D3G"],
            extra: &[
                ("glucose", "KI__glc_urine", "mmol"),
                ("glucoseRate", "KI__GLCEX", "mmol/min"),
                ("renalRate", "KI__DAP2D3G", "mmol/min"),
            ],
        },
        _ => unreachable!(),
    }
}
type Mapping = BTreeMap<String, (&'static str, Vec<(String, f64)>)>;
fn mapping(case: &Case, m: &Model, route: &Routes) -> Mapping {
    let mut result = BTreeMap::new();
    let parts = [
        ("arterial", "Car"),
        ("venous", "Cve"),
        ("gut", "Cgu_plasma"),
        ("portal", "Cpo"),
        ("liver", "Cli_plasma"),
        ("hepatic", "Chv"),
        ("lung", "Clu_plasma"),
        ("kidney", "Cki_plasma"),
        ("other", "Cre_plasma"),
    ];
    for (key, v) in parts {
        result.insert(
            key.to_string(),
            (
                "µmol/L",
                route
                    .parent
                    .iter()
                    .map(|s| (format!("{v}_{s}"), 1000.))
                    .collect(),
            ),
        );
        result.insert(
            format!("met.{key}"),
            ("µmol/L", vec![(format!("{v}_{}", route.product), 1000.)]),
        );
    }
    for (key, names) in [
        ("absorption", route.uptake),
        ("conversion", route.conversion),
    ] {
        result.insert(
            key.to_owned(),
            (
                "µmol/min",
                names.iter().map(|v| (v.to_string(), 1000.)).collect(),
            ),
        );
    }
    for &(key, id, unit) in route.extra {
        result.insert(key.to_owned(), (unit, vec![(id.to_owned(), 1.)]));
    }
    result.insert(
        "solid".into(),
        (
            "mg",
            route
                .parent
                .iter()
                .map(|s| (format!("PODOSE_{s}"), 1.))
                .collect(),
        ),
    );
    if case.id == "omeprazole" {
        result.insert(
            "pellets".into(),
            (
                "mg",
                route
                    .parent
                    .iter()
                    .map(|s| (format!("GU__POEC_{s}"), 1.))
                    .collect(),
            ),
        );
    }
    let mut lumen = Vec::new();
    for &s in route.parent {
        let id = if s == "gli" {
            format!("GU__{s}_lumen")
        } else {
            format!("Cgu_{s}")
        };
        lumen.push((id.clone(), m.amounts[&id] * 1000.))
    }
    result.insert("lumen".into(), ("µmol", lumen));
    for (id, &quantity) in &m.amounts {
        if matches!(
            &**id,
            "ald" | "ang1" | "ang2" | "anggen" | "ren" | "KI__glc_urine"
        ) || id.starts_with("GU__pp_")
            || id.contains("protons")
        {
            continue;
        }
        let region = if id.starts_with("Afeces") {
            "feces"
        } else if id.starts_with("Aurine") {
            "urine"
        } else {
            "retained"
        };
        result
            .entry(region.into())
            .or_insert(("µmol", Vec::new()))
            .1
            .push((id.clone(), quantity * 1000.))
    }
    result
}

fn compare(a: &[f64], b: &[f64]) -> f64 {
    a.iter()
        .zip(b)
        .map(|(x, y)| (x - y).abs())
        .fold(0., f64::max)
}

pub fn calculate(case: &Case, xml: &str) -> Result<Value> {
    let model = Model::parse(xml, case.inputs)?;
    let route = routes(case.id);
    let binding = mapping(case, &model, &route);
    let mut keys = BTreeSet::new();
    for (_, items) in binding.values() {
        for (id, _) in items {
            keys.insert(id.clone());
        }
    }
    for &(id, _) in case.endpoints {
        keys.insert(id.to_string());
    }
    let mr = format!("Mr_{}", route.parent[0]);
    keys.insert(mr.clone());
    let channels = keys.into_iter().collect::<Vec<_>>();
    let steps = if case.id == "dapagliflozin" { 16 } else { 64 };
    let data = model.run(steps, 481, &channels)?;
    let check = Model::parse(xml, case.inputs)?.run(steps / 2, 481, &channels)?;
    let mut drift: f64 = 0.;
    for (i, key) in channels.iter().enumerate() {
        let max = data[i].iter().copied().fold(0., f64::max);
        let diff = compare(&data[i], &check[i]);
        ensure!(
            diff < 1e-10 + 2e-4 * max,
            "Convergence error {key} {diff:.5e} max {max:.5e}"
        );
        if max > 1e-10 {
            drift = drift.max(diff / max);
        }
        ensure!(
            data[i].iter().all(|&x| x >= -1e-11),
            "Negative quantity {key}"
        );
    }
    let rows = channels.iter().zip(&data).collect::<BTreeMap<_, _>>();
    let total = case
        .inputs
        .iter()
        .filter(|(n, _)| n.starts_with("PODOSE"))
        .map(|(_, d)| d)
        .sum::<f64>()
        * 1000.
        / rows[&mr][0];
    let mut series = json!({});
    let mut residual = vec![total; 481];
    let mut peak_error: f64 = 0.;
    for (key, (unit, items)) in binding {
        let mut values = vec![0.; 481];
        for (name, k) in &items {
            for (v, x) in values.iter_mut().zip(rows[name]) {
                *v += x * k;
            }
        }
        if matches!(&*key, "solid" | "pellets" | "retained" | "urine" | "feces") {
            let k = if unit == "mg" {
                1000. / rows[&mr][0]
            } else {
                1.
            };
            for (v, x) in residual.iter_mut().zip(&values) {
                *v -= x * k
            }
        }
        series[&key] = json!({"unit":unit,"terms":items,"values":values.iter().map(|&v|format!("{:.7e}",v.max(0.)).parse::<f64>().unwrap()).collect::<Vec<_>>()});
    }
    for v in residual {
        peak_error = peak_error.max(v.abs())
    }
    println!(
        "{} · {} fields · max relative change {drift:.3e} · balance {peak_error:.3e} / {total:.5} µmol",
        case.id,
        series.as_object().unwrap().len()
    );
    ensure!(
        peak_error < total * 1e-7,
        "Molar balance error {peak_error}"
    );
    Ok(
        json!({"substeps":steps,"id":case.id,"source":case.hash,"step":60,"product":route.name,"total":total,"balance":peak_error,"series":series}),
    )
}
