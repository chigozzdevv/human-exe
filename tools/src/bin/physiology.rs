#[path = "physiology/diaphragm.rs"]
mod diaphragm;

use anyhow::{Context, Result, ensure};
use human_tools::{archive, array, catalog, compare, number, read, recording, root};
use serde_json::{Value, json};
use std::{
    env, fs,
    io::{BufRead, BufReader},
    path::Path,
};

struct Field<'a> {
    name: &'a str,
    unit: &'a str,
    column: String,
    index: usize,
    scale: f64,
    shift: f64,
    values: Vec<Option<f64>>,
    integral: Option<Integral<'a>>,
}
struct Integral<'a> {
    name: &'a str,
    unit: &'a str,
    factor: f64,
    value: f64,
    last: f64,
    values: Vec<f64>,
}
fn fields<'a>(header: &[&str], scene: &str) -> Vec<Field<'a>> {
    let mut result = Vec::new();
    let mut bind = |name: &'a str, unit: &'a str, csv: &str, scale: f64, shift: f64| {
        if let Some(index) = header.iter().position(|&label| label == csv) {
            result.push(Field {
                name,
                unit,
                index,
                column: csv.into(),
                scale,
                shift,
                values: Vec::new(),
                integral: None,
            });
        }
    };
    let common = [
        ("rate", "beats/min", "HeartRate(1/min)"),
        ("breaths", "breaths/min", "RespirationRate(1/min)"),
        ("tidal", "mL", "TidalVolume(mL)"),
        ("output", "L/min", "CardiacOutput(L/min)"),
        ("stroke", "mL", "HeartStrokeVolume(mL)"),
        ("saturation", "fraction", "OxygenSaturation"),
        ("core", "°C", "CoreTemperature(degC)"),
        ("skin", "°C", "SkinTemperature(degC)"),
        ("mean", "mmHg", "MeanArterialPressure(mmHg)"),
        ("systolic", "mmHg", "SystolicArterialPressure(mmHg)"),
        ("diastolic", "mmHg", "DiastolicArterialPressure(mmHg)"),
    ];
    let breathing = matches!(scene, "Cough" | "ConsciousRespiration");
    let exertion = matches!(scene, "ExerciseStages" | "ExerciseVO2max");
    let liquid = matches!(
        scene,
        "SodiumIngestion" | "ModerateDehydrationWithSaltWater" | "WaterIngestion"
    );
    let gas = scene == "HighAltitudeEnvironmentChange" || exertion;
    for (key, unit, label) in common {
        if !breathing || matches!(key, "rate" | "saturation" | "output") {
            bind(key, unit, label, 1., 0.);
        }
    }
    if gas || breathing {
        for (key, unit, label) in [
            (
                "alveolarO2",
                "mmHg",
                "LeftAlveoli-Oxygen-PartialPressure(mmHg)",
            ),
            (
                "alveolarCO2",
                "mmHg",
                "LeftAlveoli-CarbonDioxide-PartialPressure(mmHg)",
            ),
            ("arterialO2", "mmHg", "Aorta-Oxygen-PartialPressure(mmHg)"),
            (
                "arterialCO2",
                "mmHg",
                "Aorta-CarbonDioxide-PartialPressure(mmHg)",
            ),
            ("venousO2", "mmHg", "VenaCava-Oxygen-PartialPressure(mmHg)"),
            (
                "venousCO2",
                "mmHg",
                "VenaCava-CarbonDioxide-PartialPressure(mmHg)",
            ),
            ("ambient", "mmHg", "Ambient-Pressure(mmHg)"),
            ("consumption", "mL/min", "OxygenConsumptionRate(mL/min)"),
            ("generated", "mL/min", "CarbonDioxideProductionRate(mL/min)"),
            ("oxygen", "mL/min", "Oxygen-AlveolarTransfer(mL/min)"),
            ("carbon", "mL/min", "CarbonDioxide-AlveolarTransfer(mL/min)"),
            ("ventilation", "L/min", "TotalAlveolarVentilation(L/min)"),
        ] {
            bind(key, unit, label, 1., 0.);
        }
    }
    if breathing {
        for (key, unit, label) in [
            ("volume", "mL", "TotalLungVolume(mL)"),
            ("musclePressure", "cmH₂O", "TransMusclePressure(cmH2O)"),
            ("air", "L/s", "InspiratoryFlow(L/s)"),
            (
                "resistance",
                "cmH₂O s/L",
                "ExpiratoryRespiratoryResistance(cmH2O_s/L)",
            ),
            ("pressure", "cmH₂O", "TranspulmonaryPressure(cmH2O)"),
        ] {
            bind(key, unit, label, 1., 0.);
        }
    }
    if exertion || liquid || scene == "Nutrition" || scene == "ColdWaterSubmersion" {
        bind("sweat", "mg/min", "SweatRate(mg/min)", 1., 0.);
        bind("skinFlow", "mL/min", "MeanSkinFlow(L/min)", 1000., 0.);
        bind("skinFlow", "mL/min", "MeanSkinFlow(mL/min)", 1., 0.);
        bind("power", "W", "TotalMetabolicRate(W)", 1., 0.);
        bind("fatigue", "fraction", "FatigueLevel", 1., 0.);
        bind(
            "lactate",
            "mol/day",
            "LactateProductionRate(mol/day)",
            1.,
            0.,
        );
        bind("work", "fraction", "TotalWorkRateLevel", 1., 0.);
        bind("bodyMass", "kg", "Patient-Weight(kg)", 1., 0.);
        bind("skinLoss", "W", "SkinHeatLoss(W)", 1., 0.);
    }
    if scene == "ColdWaterSubmersion" {
        bind(
            "temperature",
            "°C",
            "Ambient-Temperature(degF)",
            5. / 9.,
            -32. * 5. / 9.,
        );
        bind("heat", "kcal", "InternalSkin-Heat(kcal)", 1., 0.);
    }
    if scene == "AcuteStress" {
        bind(
            "adrenaline",
            "µg/L",
            "Epinephrine-BloodConcentration(ug/L)",
            1.,
            0.,
        );
        bind(
            "aorta",
            "µg/L",
            "Aorta-Epinephrine-Concentration(ug/L)",
            1.,
            0.,
        );
        bind(
            "noradrenaline",
            "µg/L",
            "Norepinephrine-BloodConcentration(ug/L)",
            1.,
            0.,
        );
        bind(
            "cleared",
            "µg",
            "Epinephrine-SystemicMassCleared(ug)",
            1.,
            0.,
        );
    }
    if liquid || scene == "Nutrition" {
        bind("sodium", "g/L", "Sodium-BloodConcentration(g/dL)", 10., 0.);
        for (key, unit, label) in [
            ("water", "mL", "StomachContents-Water(mL)"),
            ("salt", "g", "StomachContents-Sodium(g)"),
            ("sodium", "g/L", "Sodium-BloodConcentration(g/L)"),
            ("stored", "g/L", "Bladder-Sodium-Concentration(g/L)"),
            ("blood", "L", "BloodVolume(L)"),
            ("osmolality", "mOsm/kg", "PlasmaOsmolality(mOsm/kg)"),
            ("urineOsm", "mOsm/kg", "UrineOsmolality(mOsm/kg)"),
            ("renal", "L/min", "RenalBloodFlow(L/min)"),
            ("urine", "mL/min", "UrineProductionRate(mL/min)"),
            ("filtered", "mL/min", "GlomerularFiltrationRate(mL/min)"),
            (
                "sodiumReabsorption",
                "g/day",
                "Sodium-Clearance-RenalReabsorptionRate(g/day)",
            ),
            ("tubuleLeft", "g/L", "LeftTubules-Sodium-Concentration(g/L)"),
            (
                "tubuleRight",
                "g/L",
                "RightTubules-Sodium-Concentration(g/L)",
            ),
            ("left", "mL/min", "LeftUreter-Inflow(mL/min)"),
            ("right", "mL/min", "RightUreter-Inflow(mL/min)"),
            ("fluid", "L", "TotalFluidVolume(L)"),
            ("outside", "L", "ExtracellularFluidVolume(L)"),
            ("inside", "L", "IntracellularFluidVolume(L)"),
            ("void", "mL/s", "UrinationRate(mL/s)"),
            (
                "sodiumOut",
                "g/day",
                "Sodium-Clearance-RenalExcretionRate(g/day)",
            ),
            ("absorption", "mL/min", "WaterAbsorptionRate(mL/min)"),
        ] {
            bind(key, unit, label, 1., 0.);
        }
    }
    if scene == "Nutrition" {
        for (key, unit, label) in [
            ("carbohydrate", "g", "StomachContents-Carbohydrate(g)"),
            ("protein", "g", "StomachContents-Protein(g)"),
            ("fat", "g", "StomachContents-Fat(g)"),
            ("synthesis", "pmol/min", "InsulinSynthesisRate(pmol/min)"),
            ("insulin", "µg/L", "Insulin-BloodConcentration(ug/L)"),
            ("hormone", "mg", "Insulin-MassInBlood(mg)"),
            ("glucose", "mg/dL", "Glucose-BloodConcentration(mg/dL)"),
            ("plasma", "mg", "Glucose-MassInBlood(mg)"),
            ("chyme", "mL", "SmallIntestineChyme-Volume(mL)"),
            (
                "intestinal",
                "mg/dL",
                "SmallIntestineVasculature-Glucose-Concentration(mg/dL)",
            ),
            ("tissue", "mg", "Glucose-MassInTissue(mg)"),
            ("insulinCleared", "mg", "Insulin-SystemicMassCleared(mg)"),
            ("lipid", "mg/dL", "Tristearin-BloodConcentration(mg/dL)"),
            (
                "intestinalLipid",
                "mg/dL",
                "SmallIntestineVasculature-Tristearin-Concentration(mg/dL)",
            ),
            ("hepatic", "mg", "LiverTissueIntracellular-Glucose-Mass(mg)"),
            ("muscle", "mg", "MuscleTissueIntracellular-Glucose-Mass(mg)"),
        ] {
            bind(key, unit, label, 1., 0.);
        }
    }
    for field in &mut result {
        let (name, unit, factor) = match field.name {
            "left" => ("leftTotal", "mL", 1. / 60.),
            "right" => ("rightTotal", "mL", 1. / 60.),
            "filtered" => ("filtrateTotal", "mL", 1. / 60.),
            "absorption" => ("absorptionTotal", "mL", 1. / 60.),
            "skinFlow" => ("skinTotal", "mL", 1. / 60.),
            "sweat" => ("sweatTotal", "g", 1. / 60000.),
            "urine" => ("urineTotal", "mL", 1. / 60.),
            "void" => ("voidTotal", "mL", 1.),
            "sodiumOut" => ("sodiumTotal", "g", 1. / 86400.),
            "synthesis" => ("synthesisTotal", "pmol", 1. / 60.),
            "oxygen" => ("oxygenTotal", "mL", 1. / 60.),
            "carbon" => ("carbonTotal", "mL", 1. / 60.),
            _ => continue,
        };
        field.integral = Some(Integral {
            name,
            unit,
            factor,
            value: 0.,
            last: 0.,
            values: Vec::new(),
        })
    }
    result
}

fn extract(location: &Path, track: &Value) -> Result<Value> {
    let scenario = track["scenario"].as_str().context("Scenario name")?;
    let digest = track["sha512"].as_str().context("Expected digest")?;
    let (mut zip, name) =
        archive::checked(&location.join(format!("{scenario}.zip")), scenario, digest)?;
    let csv = zip.by_name(&name)?;
    let mut input = BufReader::new(csv).lines();
    let title = input.next().context("Header")??;
    let header = title.split(',').collect::<Vec<_>>();
    ensure!(header[0] == "Time(s)", "Unexpected clock");
    let mut channels = fields(&header, scenario);
    ensure!(!channels.is_empty());
    let mut tests = Vec::new();
    for group in array(&track["groups"])? {
        let name = group["column"].as_str().context("Source label")?;
        let index = header
            .iter()
            .position(|&h| h == name)
            .with_context(|| name.to_owned())?;
        tests.push((index, array(&group["series"][0]["values"])?));
    }
    let timeline = array(&track["time"])?;
    let mut next = 0;
    let mut count = 0;
    let mut verified = 0;
    let mut time = Vec::new();
    let step = if scenario == "Nutrition" { 1. } else { 0.02 };
    let anchors: &[f64] = match scenario {
        "ColdWaterSubmersion" => &[50., 3650., 4250.],
        "HighAltitudeEnvironmentChange" => &[50.],
        "ModerateDehydrationWithSaltWater" => &[120.],
        "AcuteStress" => &[20., 320., 620., 920., 1220., 1520.],
        "ExerciseVO2max" => &[30., 390.],
        "ExerciseStages" => &[30., 390., 510., 870., 990., 1350., 1470., 1830.],
        _ => &[],
    };
    for line in input {
        let line = line?;
        let mut row = Vec::with_capacity(header.len());
        row.extend(line.split(','));
        ensure!(row.len() == header.len(), "Incomplete measurement");
        let t = row[0].parse::<f64>()?;
        ensure!(
            (t - count as f64 * step).abs() < 1e-6,
            "Unexpected time at {count}"
        );
        let listed = next < timeline.len() && (number(&timeline[next])? - t).abs() < 1e-6;
        let mut select = listed
            || matches!(scenario, "ConsciousRespiration" | "Cough")
            || anchors.iter().any(|a| (t - a).abs() < step * 1.25)
            || scenario == "HighAltitudeEnvironmentChange"
                && (45.0..75.0).contains(&t)
                && count % 10 == 0
            || scenario == "Nutrition" && t <= 1800. && count % 8 == 0;
        let get = |i: usize| -> Result<Option<f64>> {
            let v = row[i];
            if v.eq_ignore_ascii_case("nan")
                || v.is_empty()
                || matches!(v, "-1.#IND" | "-1.$" | "-nan")
            {
                return Ok(None);
            }
            let n = v
                .parse::<f64>()
                .with_context(|| format!("Reading {} at {t}", header[i]))?;
            ensure!(n.is_finite(), "Invalid {} at {t}", header[i]);
            Ok(Some(n))
        };
        if listed {
            for (k, values) in &tests {
                match (get(*k)?, &values[next]) {
                    (Some(v), target) if !target.is_null() => {
                        let error = (v - number(target)?).abs();
                        ensure!(error < 0.00001, "{} at {t} error {error}", header[*k]);
                        verified += 1;
                    }
                    (None, Value::Null) => (),
                    (reading, target) => anyhow::bail!(
                        "Missing value differs at {t}: {} {reading:?} vs {target}",
                        header[*k]
                    ),
                }
            }
            next += 1;
        }
        for field in &channels {
            if matches!(
                field.name,
                "protein" | "fat" | "carbohydrate" | "water" | "salt"
            ) && get(field.index)?.is_some() != field.values.last().is_some_and(Option::is_some)
            {
                select = true;
            }
        }
        for field in &mut channels {
            if !select && field.integral.is_none() {
                continue;
            }
            let observation = get(field.index)?.map(|v| v * field.scale + field.shift);
            if let Some(ref mut total) = field.integral {
                let value =
                    observation.with_context(|| format!("Missing rate {} at {t}", field.name))?;
                if count > 0 {
                    total.value += 0.5 * (value + total.last) * step * total.factor;
                }
                total.last = value;
                if select {
                    total.values.push(total.value);
                }
            }
            if select {
                field.values.push(observation)
            }
        }
        if select {
            time.push(t);
        }
        count += 1;
    }
    ensure!(
        next == timeline.len() && track["samples"] == count,
        "Incomplete scenario {scenario}"
    );
    let mut series = json!({});
    for field in channels {
        if field.values.iter().all(Option::is_none) {
            continue;
        }
        ensure!(series.get(field.name).is_none(), "Duplicate {}", field.name);
        if let Some(added) = field.integral {
            series[added.name] = json!({"unit":added.unit,"integral":field.name,"factor":added.factor,"values":added.values});
        }
        series[field.name] = json!({"unit":field.unit,"column":field.column,"scale":field.scale,"shift":field.shift,"values":field.values});
    }
    let names = series.as_object().context("signals")?.len();
    println!(
        "{scenario} · {count} samples · {} stored · {names} signals · {verified} matched values",
        time.len()
    );
    Ok(
        json!({"scenario":scenario,"source":digest,"samples":count,"actions":anchors,"time":time,"series":series}),
    )
}

fn main() -> Result<()> {
    let folder = env::args().nth(1).context("Pulse archive directory")?;
    let write = env::args().nth(2).as_deref() == Some("--write");
    let mut jobs = 0;
    for item in catalog::definitions(&root().join("data/events"))? {
        let Some(file) = item["playback"]["recording"].as_str() else {
            continue;
        };
        if file.starts_with("medicines/") {
            continue;
        }
        let mut sections = Vec::new();
        let mut runs = recording(&item)?;
        let breathing = file == "activities/breathing.json";
        let mut paired = None;
        if breathing {
            let (sensor, profile) = diaphragm::recorded(Path::new(&folder))?;
            if write {
                let list = runs.as_array_mut().context("Respiratory records")?;
                ensure!(
                    list.len() == 1 || list.len() == 2 && list[1]["scenario"] == "RespiratoryEMG",
                    "Unexpected breathing recording"
                );
                list.truncate(1);
                list.push(sensor);
                let data = json!({"id":item["id"],"tracks":list});
                let mut text = serde_json::to_string_pretty(&data)?;
                text.push('\n');
                fs::write(root().join("data/recordings").join(file), text)?;
            } else {
                compare(&runs[1], &sensor, 1e-9, 1e-10)?;
            }
            paired = Some(profile);
        }
        for track in array(&runs)? {
            if track["scenario"] == "RespiratoryEMG" {
                sections.push(paired.take().context("Missing muscle recording")?);
                continue;
            }
            if track["sha512"].is_null() {
                continue;
            }
            sections.push(extract(Path::new(&folder), track).with_context(|| file.to_owned())?);
        }
        if sections.is_empty() {
            continue;
        }
        ensure!(
            runs.as_array().is_some_and(|a| a.len() == sections.len()),
            "Missing scenarios"
        );
        jobs += sections.len();
        let output = root().join("data/transport").join(file);
        let data = json!({"id":item["id"],"profiles":sections});
        if write {
            fs::create_dir_all(output.parent().context("Scenario path")?)?;
            fs::write(&output, serde_json::to_vec(&data)?)?;
        }
        compare(&read(output)?, &data, 1e-9, 1e-10)?;
    }
    ensure!(
        jobs == 12,
        "Expected 11 Pulse cases and one paired muscle recording"
    );
    Ok(())
}
