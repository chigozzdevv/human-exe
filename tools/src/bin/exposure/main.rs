mod model;
mod profile;
mod step;
use anyhow::{Context, Result, ensure};
use human_tools::{array, catalog, digest, number, recording, root};
use model::Model;
use std::{env, fs, path::Path};

struct Case {
    id: &'static str,
    hash: &'static str,
    inputs: &'static [(&'static str, f64)],
    endpoints: &'static [(&'static str, f64)],
}
const CASES: &[Case] = &[
    Case {
        id: "omeprazole",
        hash: "d8df0817f8f264c9a4f2bac5c9f11e9d250ab5c3b4c4e6aa73373d85a2d21e2a",
        inputs: &[("PODOSE_some", 10.), ("PODOSE_rome", 10.), ("GU__f_ec", 1.)],
        endpoints: &[("GU__pp_active", 1.), ("pH", 1.)],
    },
    Case {
        id: "losartan",
        hash: "d9faa647c6f869a01b92e00de35b05b37a0e20c397f129a8c2ae829ddfe9eeed",
        inputs: &[("PODOSE_los", 50.)],
        endpoints: &[("Cve_e3174", 1000.), ("SBP", 1.), ("DBP", 1.)],
    },
    Case {
        id: "glimepiride",
        hash: "8b5b8060699e2156a7a34ae08e144beac3a441fb52321d50e1e4d4dd0540789c",
        inputs: &[("PODOSE_gli", 1.)],
        endpoints: &[("Cve_gli", 1000.), ("Cve_m1", 1000.), ("Cve_m2", 1000.)],
    },
    Case {
        id: "dapagliflozin",
        hash: "50759bfbc20b9fa9dd3984be6d353757844e7e1855c0d80af6c7e933ffd007c3",
        inputs: &[("PODOSE_dap", 10.)],
        endpoints: &[("Cve_dap", 1000.), ("KI__glc_urine", 1.)],
    },
];

fn build(case: &Case, folder: &Path, write: bool) -> Result<()> {
    let xml = fs::read_to_string(folder.join(format!("{}.xml", case.id)))?;
    ensure!(
        digest(xml.as_bytes()) == case.hash,
        "Unexpected model version"
    );
    let definitions = catalog::definitions(&root().join("data/events"))?;
    let event = definitions
        .iter()
        .find(|v| v["id"] == case.id)
        .context("Missing event")?;
    let track = &recording(event)?[0];
    let channels = case
        .endpoints
        .iter()
        .map(|(id, _)| id.to_string())
        .collect::<Vec<_>>();
    let profile = profile::calculate(case, &xml)?;
    let steps = profile["substeps"].as_u64().context("Subdivision count")? as usize;
    let mut inputs = case.inputs.to_vec();
    for arm in 0..2 {
        let rows = Model::parse(&xml, &inputs)?.run(steps, 481, &channels)?;
        for (i, (name, scale)) in case.endpoints.iter().enumerate() {
            let values = array(&track["groups"][i]["series"][arm]["values"])?;
            ensure!(
                values.len() == 481
                    && array(&track["time"])?
                        .iter()
                        .enumerate()
                        .all(|(i, t)| t.as_u64() == Some(i as u64 * 60)),
                "Reference clock"
            );
            for (j, (value, v)) in rows[i].iter().zip(values).enumerate() {
                ensure!(
                    (value * scale - number(v)?).abs() < 6e-6,
                    "{name} group {arm} differs at {j} min"
                );
            }
        }
        for (key, dose) in &mut inputs {
            if key.starts_with("PODOSE") {
                *dose = 0.
            }
        }
    }
    let path = root().join("data/transport").join(
        event["playback"]["recording"]
            .as_str()
            .context("Recording path")?,
    );
    if write {
        fs::create_dir_all(path.parent().unwrap())?;
        fs::write(&path, serde_json::to_vec(&profile)?)?;
    }
    human_tools::compare(&human_tools::read(&path)?, &profile, 1e-6, 1e-10)
}
fn main() -> Result<()> {
    let folder = env::args()
        .nth(1)
        .context("Expected directory of reference SBML models")?;
    let write = env::args().nth(2).as_deref() == Some("--write");
    for case in CASES {
        build(case, Path::new(&folder), write).context(case.id)?
    }
    Ok(())
}
