use anyhow::{Context, Result, ensure};
use human_tools::{array, catalog, compare, number, read, recording, root};
use serde_json::{Value, json};
use std::{
    env, fs,
    io::{BufRead, BufReader},
    path::Path,
};

struct Column {
    name: String,
    key: String,
    unit: String,
    index: usize,
    scale: f64,
    values: Vec<f64>,
}

fn columns(header: &[&str], substance: &str) -> Vec<Column> {
    let mut selected = Vec::new();
    let mut include = |key: &str, name: &str, unit: &str, scale: f64| {
        if let Some(index) = header.iter().position(|&v| v == name) {
            selected.push(Column {
                name: name.to_owned(),
                key: key.to_owned(),
                unit: unit.to_owned(),
                index,
                scale,
                values: vec![],
            });
        }
    };
    for (key, site) in [
        ("arterial", "Aorta"),
        ("venous", "VenaCava"),
        ("brain", "BrainVasculature"),
        ("kidneyL", "LeftKidneyVasculature"),
        ("kidneyR", "RightKidneyVasculature"),
        ("lungL", "LeftLungVasculature"),
        ("lungR", "RightLungVasculature"),
        ("gut", "GutVasculature"),
        ("liver", "LiverVasculature"),
        ("muscle", "MuscleVasculature"),
        ("heart", "MyocardiumVasculature"),
        ("spleen", "SpleenVasculature"),
        ("interstitialL", "LeftKidneyTissueExtracellular"),
        ("interstitialR", "RightKidneyTissueExtracellular"),
    ] {
        include(
            key,
            &format!("{site}-{substance}-Concentration(ug/L)"),
            "µg/L",
            1.,
        );
    }
    include(
        "venous",
        &format!("VenaCava-{substance}-Concentration(ug/mL)"),
        "µg/L",
        1000.,
    );
    include(
        "plasma",
        &format!("{substance}-PlasmaConcentration(ug/L)"),
        "µg/L",
        1.,
    );
    include("retained", &format!("{substance}-MassInBody(ug)"), "µg", 1.);
    include(
        "cleared",
        &format!("{substance}-SystemicMassCleared(ug)"),
        "µg",
        1.,
    );
    for (key, name, unit) in [
        ("heartRate", "HeartRate(1/min)", "beats/min"),
        ("respiration", "RespirationRate(1/min)", "breaths/min"),
        ("tidal", "TidalVolume(mL)", "mL"),
        ("cardiac", "CardiacOutput(L/min)", "L/min"),
        ("systolic", "SystolicArterialPressure(mmHg)", "mmHg"),
        ("diastolic", "DiastolicArterialPressure(mmHg)", "mmHg"),
        ("pressure", "MeanArterialPressure(mmHg)", "mmHg"),
        ("saturation", "OxygenSaturation", "fraction"),
        ("block", "NeuromuscularBlockLevel", "fraction"),
        ("sedation", "SedationLevel", "fraction"),
    ] {
        include(key, name, unit, 1.)
    }
    if substance == "Albuterol" {
        include(
            "resistance",
            "InspiratoryRespiratoryResistance(cmH2O_s/L)",
            "cmH₂O s/L",
            1.,
        );
        include(
            "expiratory",
            "ExpiratoryRespiratoryResistance(cmH2O_s/L)",
            "cmH₂O s/L",
            1.,
        );
        include("volume", "TotalLungVolume(mL)", "mL", 1.);
        for (key, region) in [
            ("mouth", "Mouth"),
            ("trachea", "Trachea"),
            ("airwayL", "LeftConductingAirways"),
            ("airwayR", "RightConductingAirways"),
            ("alveoliL", "LeftAlveoli"),
            ("alveoliR", "RightAlveoli"),
        ] {
            include(
                &format!("air.{key}"),
                &format!("{region}-Albuterol-Concentration(ug/L)"),
                "µg/L",
                1.,
            );
            include(
                key,
                &format!("{region}-Albuterol-MassDeposited(ug)"),
                "µg",
                1.,
            );
        }
    }
    if substance == "Furosemide" {
        for (key, name, unit) in [
            (
                "sodium",
                "Sodium-Clearance-RenalExcretionRate(g/day)",
                "g/day",
            ),
            ("production", "UrineProductionRate(mL/min)", "mL/min"),
            ("filtration", "GlomerularFiltrationRate(mL/min)", "mL/min"),
            ("perfusion", "RenalBloodFlow(L/min)", "L/min"),
            (
                "chloride",
                "Chloride-Clearance-RenalExcretionRate(g/day)",
                "g/day",
            ),
            ("tubuleL", "LeftTubules-Sodium-Concentration(g/L)", "g/L"),
            ("tubuleR", "RightTubules-Sodium-Concentration(g/L)", "g/L"),
        ] {
            include(key, name, unit, 1.)
        }
    }
    selected
}

fn trace(track: &Value, file: &Path, substance: &str) -> Result<Value> {
    let expected = match substance {
        "Furosemide" => {
            "0b8ddcf1e3496897bd6c1fde2a36b0417b01569e2ebf223b0480c89fcd29a813bff14a0540fbb100c66bb975f73988c2d04e93026dffa6460dc152e8945618b9"
        }
        "Epinephrine" => {
            "166a7515bde3a06c3b84f242478a473246b83c7c316126dd8859e5b62b29374d9a28dc1fd8bda883470283671279863b376ad3cf00a569b20c7d8f64114a481e"
        }
        _ => track["sha512"]
            .as_str()
            .context("Missing archive fingerprint")?,
    };
    let (mut zip, path) = human_tools::archive::checked(file, substance, expected)?;
    let csv = zip.by_name(&path)?;
    ensure!(csv.size() < 1024 * 1024 * 1024, "Oversized scenario");
    let mut lines = BufReader::new(csv).lines();
    let names = lines.next().context("Missing header")??;
    let header = names.split(',').collect::<Vec<_>>();
    ensure!(header[0] == "Time(s)");
    let mut cols = columns(&header, substance);
    let clock = array(&track["time"])?;
    let mut traces = Vec::new();
    for group in array(&track["groups"])? {
        let column = group["column"]
            .as_str()
            .unwrap_or(match group["name"].as_str() {
                Some("Heart rate") => "HeartRate(1/min)",
                Some("Mean arterial pressure") => "MeanArterialPressure(mmHg)",
                Some("Urine production") => "UrineProductionRate(mL/min)",
                Some("Sodium excretion rate") => "Sodium-Clearance-RenalExcretionRate(g/day)",
                _ => "",
            });
        let i = header
            .iter()
            .position(|&n| n == column)
            .with_context(|| format!("Missing column {column}"))?;
        traces.push((i, array(&group["series"][0]["values"])?));
    }
    let mut time = Vec::new();
    let mut next = 0;
    let mut count = 0;
    let diuresis = substance == "Furosemide";
    let mut urine = vec![];
    let mut sodium = vec![];
    let mut totals = [0., 0.];
    let mut previous = [0., 0.];
    let column = |key: &str| cols.iter().find(|c| c.key == key).map(|c| c.index);
    let rates = if diuresis {
        Some((
            column("sodium").context("Missing sodium")?,
            column("production").context("Missing urine production")?,
        ))
    } else {
        None
    };
    let start = match substance {
        "Naloxone" => 330.,
        "Albuterol" => 32.98,
        _ => 30.,
    };
    for line in lines {
        let line = line?;
        let seconds: f64 = line.split_once(',').context("CSV record")?.0.parse()?;
        ensure!(
            (seconds - count as f64 / 50.).abs() < 1e-6,
            "Sampling interval at {seconds}"
        );
        let listed = next < clock.len() && (number(&clock[next])? - seconds).abs() < 1e-6;
        let transit = (seconds >= start && seconds <= start + 28. || substance == "Albuterol")
            && count % 5 == 0;
        let first = (30.0..=45.0).contains(&seconds)
            && (count % 10 == 0 || substance == "Albuterol" && seconds < 38.);
        count += 1;
        if !listed && !transit && !first && !diuresis {
            continue;
        }
        let row = line.split(',').collect::<Vec<_>>();
        ensure!(row.len() == header.len(), "Record length");
        let get = |i: usize| -> Result<f64> {
            let v = row[i].parse::<f64>()?;
            ensure!(v.is_finite(), "Invalid {} at {seconds}", header[i]);
            Ok(v)
        };
        if let Some((sodium_index, production_index)) = rates {
            let rates = [get(sodium_index)? / 86_400., get(production_index)? / 60.];
            if count > 1 {
                for j in 0..2 {
                    totals[j] += (previous[j] + rates[j]) / 100.
                }
            }
            previous = rates;
        }
        if listed {
            for &(i, values) in &traces {
                let error = (get(i)? - number(&values[next])?).abs();
                ensure!(
                    error < 1e-5,
                    "{} differs by {error} at {seconds}",
                    header[i]
                );
            }
            next += 1;
        }
        if listed || transit || first {
            for c in &mut cols {
                c.values.push(get(c.index)? * c.scale);
            }
            time.push(seconds);
            if diuresis {
                sodium.push(totals[0]);
                urine.push(totals[1])
            }
        }
    }
    ensure!(
        next == clock.len() && time.last() == Some(&((count - 1) as f64 / 50.)),
        "Incomplete time span"
    );
    let mut series = json!({});
    for c in &cols {
        ensure!(series.get(&c.key).is_none(), "Ambiguous column {}", c.name);
        if c.values.iter().all(|&v| v == 0.) && (c.key == "sedation" || c.key == "block") {
            continue;
        }
        series[&c.key] = json!({"unit":c.unit,"terms":[[c.name,c.scale]],"values":c.values});
    }
    if diuresis {
        series["sodiumTotal"] = json!({"unit":"g","integral":"sodium","values":sodium});
        series["urineTotal"] = json!({"unit":"mL","integral":"production","values":urine});
        println!("Urine {:.4} mL · sodium {:.6} g", totals[1], totals[0]);
    }
    let count_signals = series.as_object().unwrap().len();
    ensure!(
        series.get("venous").is_some() && series.get("plasma").is_some(),
        "Missing blood channel"
    );
    println!(
        "{substance} · {count} inputs · {} instants · {count_signals} signals",
        time.len()
    );
    Ok(json!({"source":expected,"start":start,"time":time,"series":series,"samples":count}))
}
fn main() -> Result<()> {
    let folder = env::args()
        .nth(1)
        .context("Expected directory of Pulse archives")?;
    let write = env::args().nth(2).as_deref() == Some("--write");
    let mut total = 0;
    for e in catalog::definitions(&root().join("data/events/medicines"))? {
        let id = e["id"].as_str().context("Event id")?;
        if e["playback"]["kind"] != "recorded" || e["playback"].get("recording").is_none() {
            continue;
        }
        let tracks = recording(&e)?;
        let track = &tracks[0];
        let scenario = match id {
            "epinephrine" => "Epinephrine",
            "furosemide" => "Furosemide",
            _ => track["scenario"].as_str().unwrap_or(""),
        };
        if scenario.is_empty() {
            continue;
        }
        let archive = Path::new(&folder).join(format!("{scenario}.zip"));
        let mut profile = trace(track, &archive, scenario).with_context(|| scenario.to_owned())?;
        profile["id"] = json!(id);
        let output = root()
            .join("data/transport")
            .join(e["playback"]["recording"].as_str().unwrap());
        if write {
            fs::create_dir_all(output.parent().unwrap())?;
            fs::write(&output, serde_json::to_vec(&profile)?)?;
        }
        compare(&read(output)?, &profile, 1e-9, 1e-10)?;
        total += 1;
    }
    ensure!(total == 19, "Expected 19 archived medicine cases");
    Ok(())
}
