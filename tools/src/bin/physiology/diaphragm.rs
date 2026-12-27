use anyhow::{Context, Result, ensure};
use flate2::read::ZlibDecoder;
use serde_json::{Value, json};
use sha2::{Digest, Sha512};
use std::{
    collections::BTreeMap,
    fs,
    io::{Cursor, Read},
    path::Path,
};
use zip::ZipArchive;

const RATE: usize = 2000;
const STEP: usize = 40;
const FRAMES: usize = 10 * RATE / STEP;
const SOURCE: &str = "0fa1ddd2e78bed9a538d368b46e78b857b1d69144eb512b59f31e81aa8198a3e8c47c808de731beaf9153a307cdb249a4e3ef25e4e49947beafee0810957c665";

fn word(b: &[u8], at: usize) -> Result<usize> {
    Ok(u32::from_le_bytes(b.get(at..at + 4).context("Missing MAT tag")?.try_into()?) as usize)
}

fn unpack(path: &Path) -> Result<BTreeMap<String, Vec<f64>>> {
    let file = fs::read(path)?;
    ensure!(
        format!("{:x}", Sha512::digest(&file)) == SOURCE,
        "Expected Biagetti et al. supplementary archive mmc1.zip"
    );
    let mut mat = Vec::new();
    ZipArchive::new(Cursor::new(file))?
        .by_name("diaphragmatic_sEMG/S1.mat")?
        .read_to_end(&mut mat)?;
    ensure!(
        mat.get(126..128) == Some(&b"IM"[..]),
        "Expected little endian MAT v5"
    );
    let mut pos = 128;
    let mut out = BTreeMap::new();
    while pos < mat.len() {
        let n = word(&mat, pos + 4)?;
        ensure!(
            word(&mat, pos)? == 15 && pos + 8 + n <= mat.len(),
            "Expected compressed matrix"
        );
        let mut m = Vec::new();
        ZlibDecoder::new(&mat[pos + 8..pos + 8 + n]).read_to_end(&mut m)?;
        pos += 8 + n;
        let rows = word(&m, 32)?;
        let length = word(&m, 44)?;
        let label = std::str::from_utf8(&m[48..48 + length])?;
        if label == "emg_resting" {
            continue;
        }
        let tag = 48 + length.div_ceil(8) * 8;
        ensure!(
            word(&m, 0)? == 14
                && word(&m, 36)? == 2
                && word(&m, tag)? == 9
                && word(&m, tag + 4)? == 16 * rows,
            "Expected paired time and reading"
        );
        let col = |offset: usize| {
            let at = tag + 8 + 8 * offset;
            f64::from_le_bytes(m[at..at + 8].try_into().unwrap())
        };
        let mut values = Vec::new();
        for i in 0..rows {
            let tick = (col(i) * RATE as f64).round() as usize;
            if (13 * RATE..25 * RATE).contains(&tick) {
                ensure!(
                    tick == 13 * RATE + values.len() && col(i + rows).is_finite(),
                    "Missing or duplicated reading"
                );
                values.push(col(i + rows));
            }
        }
        ensure!(values.len() == 12 * RATE, "Missing sensor samples");
        out.insert(label.to_owned(), values);
    }
    Ok(out)
}

fn filter(values: &mut [f64], cutoff: f64, low: bool) {
    use std::f64::consts::{PI, SQRT_2};
    let k = (PI * cutoff / RATE as f64).tan();
    let inv = 1. / (1. + SQRT_2 * k + k * k);
    let b = if low { k * k * inv } else { inv };
    let a1 = 2. * (k * k - 1.) * inv;
    let a2 = (1. - SQRT_2 * k + k * k) * inv;
    for _ in 0..2 {
        let (mut s, mut t) = (0., 0.);
        for v in values.iter_mut() {
            let x = *v;
            *v = b * x + s;
            s = t + (if low { 2. } else { -2. }) * b * x - a1 * *v;
            t = x * b - a2 * *v;
        }
        values.reverse();
    }
}

fn mean(v: &[f64]) -> f64 {
    v.iter().sum::<f64>() / v.len() as f64
}

pub fn recorded(folder: &Path) -> Result<(Value, Value)> {
    let mut data = unpack(&folder.join("diaphragm.zip"))?;
    let flow = data.remove("air_breathing").context("Missing spirometry")?;
    let mut voltage = data
        .remove("emg_breathing")
        .context("Missing surface signal")?;
    filter(&mut voltage, 80., false);
    filter(&mut voltage, 370., true);
    for v in &mut voltage {
        *v *= *v;
    }
    let round = |v: f64| (v * 1e6).round() / 1e6;
    let time: Vec<_> = (0..=FRAMES).map(|i| i as f64 / 50.).collect();
    let mut raw = vec![];
    let mut emg = vec![];
    for j in 0..=FRAMES {
        let t = RATE + j * STEP;
        raw.push(round(mean(&flow[t - STEP / 2..t + STEP / 2])));
        emg.push(round(mean(&voltage[t - 100..t + 100]).sqrt() * 1000.));
    }
    // Remove the cycle mean so integrating the spirometer trace returns to the starting volume.
    let average =
        |a: &[f64]| a.windows(2).map(|w| 0.5 * (w[0] + w[1])).sum::<f64>() / (a.len() - 1) as f64;
    let mut air = raw.clone();
    let mut relative = vec![0.];
    let mut volume = vec![2300.];
    let offset = average(&raw);
    for x in &mut air {
        *x = round(*x - offset);
    }
    let mut delta = 0.;
    for pair in air.windows(2) {
        delta += 10. * (pair[0] + pair[1]);
        relative.push(round(delta));
        volume.push(round(2300. + delta));
    }
    ensure!(
        delta.abs() < 0.006 && relative.iter().all(|x| (-200.0..=2500.).contains(x)),
        "Unexpected trace volume"
    );
    let scenario = "RespiratoryEMG";
    let series = |name: &str, unit: &str, values: &[f64]| json!({"name":name,"unit":unit,"series":[{"name":name,"values":values}]});
    let track = json!({
        "title":"Diaphragm and airflow","kind":"Human recording","clock":"seconds","scenario":scenario,
        "time":time,"sha512":SOURCE,"samples":20001,"groups":[
            series("Surface EMG","µV",&emg),series("Spirometer flow","L/s",&raw),
            series("Adjusted airflow","L/s",&air),series("Volume change","mL",&relative)
        ],
        "citation":"https://doi.org/10.1016/j.dib.2019.104217","terms":"https://creativecommons.org/licenses/by/4.0/",
        "origin":"https://pmc-oa-opendata.s3.amazonaws.com/PMC6698777.1/mmc1.zip",
        "credit":"G. Biagetti, V. P. Carnielli, P. Crippa, L. Falaschetti, V. Scacchia, L. Scalise and C. Turchetti (2019). Data in Brief 25, 104217. CC BY 4.0.",
        "note":"Two breaths from recording S1, 14–24 s. Surface electromyography at the right lower ribs includes activity from nearby tissues. The two instruments have separate clocks. Their timing cannot establish nerve latency.",
        "detail":"Both channels use nominal 2 kHz timestamps. Flow is a 20 ms mean. The muscle signal is an 80–370 Hz forward and reverse Butterworth filter followed by a 100 ms root mean square. The animation treats positive adjusted flow as inspiration and integrates after subtracting the ten-second mean. The 2.3 L reference volume, nerves, pulse and gas exchange are illustrative."
    });
    let profile = json!({"scenario":scenario,"source":SOURCE,"samples":20001,"actions":[],"time":time,
      "series":{"emg":{"unit":"µV","values":emg},"air":{"unit":"L/s","values":air},"volume":{"unit":"mL","values":volume},
      "relative":{"unit":"mL","values":relative},"raw":{"unit":"L/s","values":raw}}});
    println!(
        "Two breaths · {} frames · mean offset {:.6} L/s",
        time.len(),
        offset
    );
    Ok((track, profile))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn filters_reject_drift_and_retain_bursts_without_a_phase_shift() {
        let mut wave: Vec<f64> = (0..4000)
            .map(|i| 1. + (i as f64 * std::f64::consts::TAU * 0.08).sin())
            .collect();
        filter(&mut wave, 80., false);
        filter(&mut wave, 370., true);
        for (i, y) in wave.iter().enumerate().take(3500).skip(500) {
            let target = (i as f64 * std::f64::consts::TAU * 0.08).sin();
            assert!((y - target).abs() < 0.11);
        }
    }
}
