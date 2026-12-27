mod model;
use anyhow::{Context, Result, ensure};
use human_engine::heart::{BED, with_beat};
use human_tools::{digest, read, root};
use model::Model;
use serde_json::{Value, json};
use std::{env, fs};

const HASH: &str = "9b15db5ef6f74b1ea1d07da0a04ff6f5b6030b90fd455e7ba1bb875eeec944aa";
const FILE: &str = "https://models.physiomeproject.org/workspace/heldt_2002/rawfile/adaa6a7dad265fb264e743ea013c8f698514cde0/lpc.cellml";
const PORTS: [&str; 4] = ["Fra", "Frv", "Fla", "Flv"];
const NAMES: [&str; 6] = ["Vlv", "Vrv", "Plv", "Prv", "Paop", "Ppap"];

struct Cycle {
    bpm: f64,
    start: f64,
    drift: f64,
    valves: [f64; 4],
    fractions: [f64; 4],
    ranges: [[f64; 2]; 6],
    phase: Vec<[f64; 6]>,
}
fn sample_run(m: &mut Model, n: usize) -> Result<Cycle> {
    let bpm = m.initial[m.ids["HR"]];
    let h = 60. / (bpm * n as f64);
    let [volume] = ["VBcirc"].map(|s| m.ids[s]);
    let flows = PORTS.map(|s| m.ids[s]);
    let channels = NAMES.map(|s| m.ids[s]);
    let mut result = Cycle {
        bpm,
        start: 0.,
        drift: 0.,
        valves: [0.; 4],
        fractions: [0.; 4],
        ranges: [[f64::INFINITY, f64::NEG_INFINITY]; 6],
        phase: Vec::new(),
    };
    let mut prev = [0.; 4];
    m.run(n, |i, y| {
        if i == 0 {
            result.start = y[volume]
        }
        result.drift = result.drift.max((result.start - y[volume]).abs());
        if i < 2 * n {
            return Ok(());
        }
        let point = channels.map(|q| y[q]);
        ensure!(
            point.iter().all(|v| v.is_finite()) && y[volume].is_finite(),
            "Invalid sample at {i}"
        );
        if (i - 2 * n).is_multiple_of(n / 100) {
            result.phase.push(point)
        }
        for (j, v) in point.into_iter().enumerate() {
            let [lo, hi] = result.ranges[j];
            result.ranges[j] = [lo.min(v), hi.max(v)];
        }
        for (k, id) in flows.iter().enumerate() {
            let rate = y[*id];
            ensure!(rate.is_finite(), "Invalid flow");
            if i > 2 * n {
                result.valves[k] += 0.5 * h * (rate + prev[k]);
                if rate > 0.001 {
                    result.fractions[k] += 1. / n as f64
                }
            }
            prev[k] = rate;
        }
        Ok(())
    })?;
    ensure!(
        result.drift < 1e-6 && result.fractions.iter().all(|p| *p > 0. && *p < 1.),
        "Circulation or valve activity mismatch"
    );
    let stroke = result.valves[3];
    ensure!((stroke - result.valves[1]).abs() < 0.02);
    ensure!((result.ranges[0][1] - result.ranges[0][0] - stroke).abs() < 0.01);
    Ok(result)
}
fn round(v: f64) -> f64 {
    (1e6 * v).round() / 1e6
}

fn generate(raw: &[u8]) -> Result<Value> {
    ensure!(
        digest(raw) == HASH,
        "Use the pinned CellML source at {FILE}"
    );
    let mut m = Model::parse(std::str::from_utf8(raw)?)?;
    let coarse = sample_run(&mut m, 51200)?;
    let fine = sample_run(&mut m, 102400)?;
    let error = std::array::from_fn::<_, 4, _>(|i| (fine.valves[i] - coarse.valves[i]).abs());
    ensure!(error.iter().all(|v| *v < 0.002), "Time refinement failed");
    Ok(json!({
      "source":FILE,
      "sha256":HASH,
      "credit":"T. Heldt, E. B. Shim, R. D. Kamm and R. G. Mark (2002), Computational modeling of cardiovascular response to orthostatic stress. CellML by David Cumin, Auckland Bioengineering Institute.",
      "license":"https://creativecommons.org/licenses/by/3.0/",
      "citation":"https://models.physiomeproject.org/exposure/ff8be5f140e68612284488cf9879eb5f/lpc.cellml/license_citation",
      "method":"Integrated 30 differential states and 103 algebraic assignments from the supplied starting values. Fourth-order Runge–Kutta, third beat of three. Integrated each signed flow in mL/s by the trapezoidal rule. Valve activity counts intervals ending above 0.001 mL/s. Sampled the final cycle at 1 percent intervals.",
      "scope":"A numerical comparison between models with different circulating volumes and pressure laws. Valve flow, chamber filling and timing have separate errors. The third beat need not be at equilibrium.",
      "bpm":fine.bpm,
      "bloodMl":round(fine.start),
      "stepsPerBeat":[51200,102400],
      "valves":PORTS,"volumeMl":fine.valves.map(round),"stepDifferenceMl":error.map(round),
      "activeFraction":fine.fractions.map(round),
      "columns":NAMES,
      "units":["mL","mL","mmHg","mmHg","mmHg","mmHg"],
      "ranges":fine.ranges.map(|v|v.map(round)),
      "phase":fine.phase.iter().map(|v|v.map(round)).collect::<Vec<_>>()
    }))
}
fn compare(source: &Value) -> Result<()> {
    ensure!(
        source["sha256"] == HASH
            && source["columns"] == json!(NAMES)
            && source["valves"] == json!(PORTS)
    );
    let bpm = source["bpm"].as_f64().context("Missing heart rate")?;
    let values = source["phase"]
        .as_array()
        .context("Missing reference samples")?;
    ensure!(bpm == 77. && values.len() == 101);
    with_beat(bpm, |beat| {
        let volume = beat.rows[0].volume.iter().sum::<f64>() + BED;
        println!(
            "At {bpm} beats/min · Heldt and Human.exe\nCirculating volume {:.3} / {volume:.3} mL",
            source["bloodMl"].as_f64().context("Missing volume")?
        );
        for (i, k) in [0, 1, 4, 5].into_iter().enumerate() {
            let reference = source["volumeMl"][i]
                .as_f64()
                .context("Missing reference flow")?;
            let local = beat.rows.last().unwrap().passed[k];
            ensure!((local - beat.stroke()).abs() < 1e-6);
            println!(
                "{} {reference:.4} / {local:.4} mL per beat ({:+.2}%)",
                PORTS[i],
                100. * (local / reference - 1.)
            );
        }
        let mut squared = [0.; 6];
        for (i, sample) in values.iter().enumerate() {
            let y = beat.sample(i as f64 / 100.);
            let data = [
                y.volume[5],
                y.volume[1],
                y.pressure[5],
                y.pressure[1],
                y.pressure[6],
                y.pressure[2],
            ];
            for (j, estimate) in data.into_iter().enumerate() {
                let observed = sample[j].as_f64().context("Missing reference column")?;
                squared[j] += (observed - estimate).powi(2);
            }
        }
        for (j, error) in squared.iter().enumerate() {
            ensure!(error.is_finite());
            println!(
                "{} unshifted cycle RMSE {:.3} {}",
                NAMES[j],
                (error / 101.).sqrt(),
                source["units"][j].as_str().unwrap_or("")
            );
        }
        Ok(())
    })
}
fn main() -> Result<()> {
    let path = root().join("data/parameters/heldt.json");
    let mut args = env::args_os().skip(1);
    if let Some(file) = args.next() {
        let fresh = generate(&fs::read(file)?)?;
        if let Some(flag) = args.next() {
            ensure!(
                flag == "--write" && args.next().is_none(),
                "Expected heldt [lpc.cellml [--write]]"
            );
            fs::write(
                &path,
                format!("{}\n", serde_json::to_string_pretty(&fresh)?),
            )?;
        } else {
            ensure!(
                fresh == read(&path)?,
                "The published reference differs from this run"
            )
        }
    }
    compare(&read(path)?)
}
