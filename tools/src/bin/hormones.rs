use anyhow::{Context, Result, ensure};
use human_tools::{array, compare, digest, number, read, root};
use serde_json::{Value, json};
use std::{env, f64::consts::PI, fs};

fn phases(source: &Value) -> Result<Value> {
    let days: Vec<_> = (0..=29).collect();
    let bands = array(&source["range"])?;
    let mut index = Vec::new();
    for &day in &days {
        let matches: Vec<_> = bands
            .iter()
            .enumerate()
            .filter(|(_, r)| {
                r[0].as_f64().is_some_and(|a| a <= day as f64)
                    && r[1].as_f64().is_some_and(|b| b >= day as f64)
            })
            .map(|(i, _)| i)
            .collect();
        ensure!(
            matches.len() == 1,
            "Undefined or overlapping reference interval at {day}"
        );
        index.push(matches[0])
    }
    let mut groups = Vec::new();
    for analyte in array(&source["medians"])? {
        let values: Vec<_> = index
            .iter()
            .map(|&i| number(&analyte["values"][i]))
            .collect::<Result<_>>()?;
        groups.push(json!({
          "name":analyte["name"],"unit":analyte["unit"],"statistic":"Phase median",
          "series":[{"name":analyte["name"],"values":values}]
        }));
    }
    Ok(json!({
      "title":"Standardised ovulatory cycle",
      "kind":"Phase medians","clock":"days","time":days,"groups":groups,
      "note":"Seven serum medians per hormone from Anckaert et al. (2021). Every integer day in a subphase repeats its median. Day 15 is the study’s LH reference point.",
      "origin":source["citation"],"credit":"Anckaert et al., CC BY 4.0. Mapped subphase medians to standardised days.",
      "citation":source["source"],"terms":source["terms"],"reference":digest(&serde_json::to_vec(source)?)
    }))
}

// Fit the log ratio at noon and 16:00 while keeping the 08:00 reference fixed.
fn relative(t: f64, noon: f64, end: f64) -> f64 {
    let a = (noon / end).ln();
    let b = (noon.ln() + a / 2.) / (PI / 3.).sin();
    let angle = t * PI / 12.;
    (a * (angle.cos() - 1.) + b * angle.sin()).exp()
}

fn daytime(source: &Value) -> Result<Value> {
    ensure!(source["hours"] == json!([8, 12, 16]));
    let hours: Vec<_> = (0..=96).map(|step| 8. + step as f64 / 12.).collect();
    let mut series = Vec::new();
    for row in array(&source["ratios"])? {
        let age = row["age"].as_u64().context("age group")?;
        let values = array(&row["values"])?;
        ensure!(values.len() == 3 && number(&values[0])? == 1.);
        let noon = number(&values[1])?;
        let end = number(&values[2])?;
        ensure!(noon > 0. && end > 0.);
        let curve: Vec<_> = hours
            .iter()
            .map(|h| (relative(h - 8., noon, end) * 10000.).round() / 100.)
            .collect();
        series.push(json!({"name":format!("Age {age}"),"values":curve}));
    }
    Ok(json!({
      "title":"Daytime testosterone",
      "kind":"Fitted ratios","clock":"hours","time":hours,
      "groups":[{"name":"Total testosterone","unit":"% of 08:00","series":series}],
      "note":"Brambilla et al. (2009) report relative levels at 08:00, noon and 16:00 for ages 30 and 70. Intermediate points are a log-cosine interpolation of those estimates.",
      "origin":source["citation"],"citation":source["source"],"terms":source["terms"],
      "reference":digest(&serde_json::to_vec(source)?)
    }))
}

fn main() -> Result<()> {
    let data = read(root().join("data/parameters/hormones.json"))?;
    let write = env::args().nth(1).as_deref() == Some("--write");
    for (id, track) in [
        ("menstrual-cycle", phases(&data["cycle"])?),
        ("testosterone", daytime(&data["daytime"])?),
    ] {
        let path = root().join(format!("data/recordings/responses/{id}.json"));
        let recording = json!({"id":id,"tracks":[track]});
        if write {
            fs::write(&path, format!("{}\n", serde_json::to_string(&recording)?))?
        }
        compare(&recording, &read(&path)?, 1e-13, 1e-14)?;
        println!(
            "{id} · {} source positions",
            array(&recording["tracks"][0]["time"])?.len()
        )
    }
    Ok(())
}

#[test]
fn matches_independent_ratio_anchors() {
    for (noon, end) in [(0.85, 0.76), (0.93, 0.89)] {
        for (t, expected) in [(0., 1.), (4., noon), (8., end)] {
            assert!((relative(t, noon, end) - expected).abs() < 1e-12);
        }
    }
}
