use super::{
    anatomy::target,
    glb::{Glb, Mesh},
};
use crate::{array, digest, number, root};
use anyhow::{Context, Result, ensure};
use serde_json::{Value, json};
use std::fs;

fn normalized(v: &[f64], inverse: bool) -> Vec<f32> {
    let low = v.iter().copied().fold(f64::INFINITY, f64::min);
    let high = v.iter().copied().fold(f64::NEG_INFINITY, f64::max);
    v.iter()
        .map(|x| {
            let w = (x - low) / (high - low);
            if inverse { (1. - w) as f32 } else { w as f32 }
        })
        .collect()
}

fn oscillation(times: &[f64], rate: &[f64], grid: &[f64], amp: f64) -> Vec<f32> {
    let mut phase = 0.;
    let mut i = 0;
    grid.iter()
        .map(|&t| {
            while i + 2 < times.len() && t >= times[i + 1] {
                phase += (rate[i] + rate[i + 1]) * (times[i + 1] - times[i]) / 120.;
                i += 1;
            }
            (amp * human_engine::cycle(
                phase,
                t - times[i],
                rate[i],
                rate[i + 1],
                times[i + 1] - times[i],
            )) as f32
        })
        .collect()
}

struct Clip {
    time: Vec<f64>,
    tracks: Vec<(&'static str, Vec<f32>)>,
}
fn read_clip(name: &str, source: &Value) -> Result<Clip> {
    let file = source["file"].as_str().context("signal file")?;
    let bytes = fs::read(root().join("studio/signals").join(file))?;
    ensure!(digest(&bytes) == source["sha256"], "signal changed {file}");
    if name == "left-heart" {
        let mut t = vec![];
        let mut lv = vec![];
        let mut la = vec![];
        for line in std::str::from_utf8(&bytes)?.lines().skip(1) {
            let mut data = line.split(',').map(|v| v.parse::<f64>());
            t.push(data.next().context("time")??);
            lv.push(data.next().context("LV")??);
            la.push(data.next().context("LA")??);
        }
        ensure!(t.len() == source["samples"]);
        return Ok(Clip {
            time: t,
            tracks: vec![
                ("ventricle_L", normalized(&lv, true)),
                ("atrium-contract", normalized(&la, true)),
            ],
        });
    }
    let recordings: Value = serde_json::from_slice(&bytes)?;
    let run = &recordings[usize::from(name == "exercise-vo2max")];
    let series = |v: &Value| array(v)?.iter().map(number).collect::<Result<Vec<_>>>();
    let t = series(&run["time"])?;
    ensure!(
        run["clock"] == "seconds"
            && run["scenario"] == source["scenario"]
            && t.len() == source["samples"]
            && t.windows(2).all(|p| p[0] < p[1])
    );
    let trace = |column: &str| -> Result<Vec<f64>> {
        let row = array(&run["traces"])?
            .iter()
            .find(|x| x["column"] == column)
            .context("trace")?;
        let values = series(&row["values"])?;
        ensure!(values.len() == t.len());
        Ok(values)
    };
    if !name.starts_with("exercise") {
        return Ok(Clip {
            time: t.clone(),
            tracks: vec![("inhale", normalized(&trace("TotalLungVolume(mL)")?, false))],
        });
    }
    let grid: Vec<_> = (0..=(t.last().context("time")? * 50.).round() as u32)
        .map(|i| i as f64 / 50.)
        .collect();
    let tracks = vec![
        (
            "contract",
            oscillation(&t, &trace("HeartRate(1/min)")?, &grid, 1.),
        ),
        (
            "inhale",
            oscillation(&t, &trace("RespirationRate(1/min)")?, &grid, 0.35),
        ),
    ];
    Ok(Clip { time: grid, tracks })
}

pub fn bind(glb: &mut Glb, meshes: &[Mesh], clips: &Value) -> Result<()> {
    let mut animations = vec![];
    for (name, info) in clips.as_object().context("clips")? {
        let clip = read_clip(name, &info["source"])?;
        let start = number(&info["start"])?;
        let seconds: Vec<_> = clip
            .time
            .iter()
            .map(|t| ((start + t * 50.) as f32 - start as f32) / 50.)
            .collect();
        ensure!(seconds[0] == 0. && seconds.windows(2).all(|t| t[0] < t[1]));
        ensure!(
            (seconds.last().unwrap() * 50. + start as f32 - number(&info["end"])? as f32).abs()
                < 0.02
        );
        let input = glb.scalar(&seconds);
        let mut samplers = vec![];
        let mut channels = vec![];
        for (key, values) in clip.tracks {
            ensure!(
                seconds.len() == values.len() && values.iter().all(|v| (0.0..=1.0).contains(v))
            );
            let sampler = samplers.len();
            samplers
                .push(json!({"input":input,"output":glb.scalar(&values),"interpolation":"LINEAR"}));
            for (node, m) in meshes.iter().enumerate() {
                if m.name == key || target(&m.name) == Some(key) {
                    channels
                        .push(json!({"sampler":sampler,"target":{"node":node,"path":"weights"}}));
                }
            }
        }
        animations.push(
            json!({"name":name,"channels":channels,"samplers":samplers,"extras":info["source"]}),
        );
    }
    glb.doc["animations"] = json!(animations);
    Ok(())
}
