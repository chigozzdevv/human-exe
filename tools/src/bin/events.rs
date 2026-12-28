use anyhow::{Context, Result, ensure};
use human_tools::{array, catalog, compare, number, read, recording, root};
use serde_json::{Value, json};
use std::{env, fs};

fn figure(group: &mut Value) -> Result<()> {
    let axis = group
        .as_object_mut()
        .unwrap()
        .remove("axis")
        .context("axis")?;
    let zero = number(&axis["zero"])?;
    let scale = number(&axis["scale"])?;
    let step = number(&group["rounding"])?;
    for series in group["series"].as_array_mut().context("series")? {
        let markers = series
            .as_object_mut()
            .unwrap()
            .remove("markers")
            .context("markers")?;
        let values = array(&markers)?
            .iter()
            .map(|marker| {
                if marker.is_null() {
                    return Ok(Value::Null);
                }
                let level = (zero - number(marker)?) / scale;
                let y = if axis["log"] == true {
                    10_f64.powf(level)
                } else {
                    level
                };
                Ok(json!(
                    ((y / step).round_ties_even() * step * 1e5).round() / 1e5
                ))
            })
            .collect::<Result<Vec<Value>>>()?;
        series["values"] = Value::Array(values);
    }
    Ok(())
}

fn model(id: &str, selection: usize, track: &mut Value) -> Result<()> {
    let grid = &track["time"];
    let (first, last) = (number(&grid["start"])?, number(&grid["end"])?);
    let n = grid["count"].as_u64().context("count")?;
    ensure!(n > 1 && last > first);
    let mut time: Vec<_> = (0..n)
        .map(|i| first + (last - first) * i as f64 / (n - 1) as f64)
        .collect();
    if grid["baseline"] == true {
        time.insert(0, 0.);
    }
    let rows = human_engine::models::samples(id, selection, &time).context("no model")?;
    track["time"] = json!(
        time.iter()
            .map(|t| (t * 1e8).round() / 1e8)
            .collect::<Vec<_>>()
    );
    let mut column = 0;
    for group in track["groups"].as_array_mut().context("groups")? {
        for series in group["series"].as_array_mut().context("series")? {
            let mut values = Vec::with_capacity(time.len());
            for row in &rows {
                let y = row.get(column).context("missing column")?;
                ensure!(y.is_finite() && *y >= -1e-10, "invalid result {y}");
                values.push(format!("{:.7e}", y.max(0.)).parse::<f64>()?);
            }
            series["values"] = json!(values);
            column += 1;
        }
    }
    ensure!(rows.len() == time.len() && rows.iter().all(|row| row.len() == column));
    Ok(())
}

fn generate() -> Result<Value> {
    let mut entries = read(root().join("data/parameters/protocols.json"))?;
    for (id, entry) in entries.as_object_mut().context("protocols")? {
        for (i, t) in entry
            .as_array_mut()
            .context("tracks")?
            .iter_mut()
            .enumerate()
        {
            if t["kind"] == "Fixed model run" {
                model(id, i, t).with_context(|| id.clone())?;
            } else if t["kind"] == "Table mean" {
                let time = array(&t["time"])?;
                ensure!(time.len() >= 2 && time[0] == 0);
                for pair in time.windows(2) {
                    ensure!(number(&pair[0])? < number(&pair[1])?);
                }
                for g in array(&t["groups"])? {
                    for s in array(&g["series"])? {
                        let values = array(&s["values"])?;
                        ensure!(values.len() == time.len());
                        for v in values {
                            ensure!(number(v)? >= 0.);
                        }
                    }
                }
            } else {
                for g in t["groups"].as_array_mut().context("groups")? {
                    figure(g)?;
                }
            }
        }
    }
    Ok(entries)
}
fn inputs(entries: &Value, distribution: bool) -> Result<Value> {
    let mut output = json!({});
    for (id, tracks) in entries.as_object().context("models")? {
        for (index, track) in array(tracks)?.iter().enumerate() {
            let time = array(&track["time"])?
                .iter()
                .map(number)
                .collect::<Result<Vec<_>>>()?;
            let Some(values) = human_engine::models::delivery(id, index, &time) else {
                continue;
            };
            ensure!(track["clock"] == "hours" && values.len() == time.len() && values[0] == 0.);
            ensure!(values.windows(2).all(|ab| ab[0] <= ab[1] + 1e-8));
            if distribution {
                let Some(amounts) = human_engine::models::disposition(id, index, &time) else {
                    continue;
                };
                ensure!(amounts.len() == time.len());
                ensure!(amounts.windows(2).all(|ab| ab[0][1] <= ab[1][1] + 1e-8));
                for (row, input) in amounts.iter().zip(&values) {
                    ensure!(row[0] + row[1] <= *input + 1e-8);
                }
                output[format!("{id}/{index}")] = json!(
                    amounts
                        .into_iter()
                        .map(|pair| pair.map(|x| (x * 1e8).round() / 1e8))
                        .collect::<Vec<_>>()
                );
                continue;
            }
            output[format!("{id}/{index}")] = json!(
                values
                    .iter()
                    .map(|x| (x * 1e8).round() / 1e8)
                    .collect::<Vec<_>>()
            );
        }
    }
    ensure!(!output.as_object().unwrap().is_empty());
    Ok(output)
}
fn turnover(entries: &Value) -> Result<Value> {
    use human_engine::models::{Pool, Route, disposition, products};
    let definitions = read(root().join("data/parameters/molecular/branches.json"))?;
    let mut output = json!({});
    for entry in catalog::definitions(&root().join("data/events"))? {
        let playback = &entry["playback"];
        let Some(key) = playback["molecular"]["turnover"].as_str() else {
            continue;
        };
        let id = entry["id"].as_str().context("missing parent")?;
        let definition = &definitions[key];
        let shares = definition["shares"]
            .as_object()
            .context("partial clearance")?;
        let pools = definition["pools"].as_object().context("turnover rates")?;
        ensure!(shares.len() == pools.len());
        let mut routes = vec![];
        for (label, value) in shares {
            let row = pools.get(label).context("unknown product")?;
            let weight = number(value)?;
            let pool = if row["direct"] == true {
                None
            } else {
                Some(Pool {
                    volume_l: number(&row["volumeL"])?,
                    clearance_l_min: number(&row["clearanceLMin"])?,
                    transit_min: row.get("transitPerMin").map(number).transpose()?,
                    exchange: if let Some(q) = row.get("exchange") {
                        Some((number(&q["volumeL"])?, number(&q["flowLMin"])?))
                    } else {
                        None
                    },
                })
            };
            routes.push(Route { weight, pool });
        }
        let total = routes.iter().map(|route| route.weight).sum::<f64>();
        for (i, track) in array(&entries[id])?.iter().enumerate() {
            let tag = format!("{id}/{i}");
            ensure!(
                playback["pathway"][i]["release"] == tag && track["clock"] == "hours",
                "unmatched parent {tag}"
            );
            let time = array(&track["time"])?
                .iter()
                .map(number)
                .collect::<Result<Vec<_>>>()?;
            let parent = disposition(id, i, &time).context("missing parent balance")?;
            let rows = products(id, i, &time, &routes).context("invalid product model")?;
            let mut data = json!({});
            for ((name, route), samples) in shares.keys().zip(&routes).zip(rows) {
                ensure!(
                    samples.len() == time.len()
                        && samples.windows(2).all(|w| w[0][2] <= w[1][2] + 1e-9)
                );
                for (reference, sample) in parent.iter().zip(&samples) {
                    let available = reference[1] * route.weight / total;
                    let remaining = available - sample.iter().sum::<f64>();
                    ensure!(
                        remaining >= -1e-9
                            && (route.pool.and_then(|p| p.exchange).is_some() || remaining <= 1e-9),
                        "unbalanced route {tag}: {name}"
                    );
                }
                data[name] = json!(
                    samples
                        .into_iter()
                        .map(|row| row.map(|x| (x * 1e9).round() / 1e9))
                        .collect::<Vec<_>>()
                );
            }
            output[tag] = json!({"model":key,"rows":data});
        }
    }
    ensure!(!output.as_object().unwrap().is_empty());
    Ok(output)
}
fn inventories(entries: &Value) -> Result<Value> {
    let mut result = json!({});
    for (id, tracks) in entries.as_object().context("protocols")? {
        for (index, track) in array(tracks)?.iter().enumerate() {
            let time = array(&track["time"])?
                .iter()
                .map(number)
                .collect::<Result<Vec<_>>>()?;
            let Some(model) = human_engine::models::inventory(id, index, &time) else {
                continue;
            };
            let width = model.species.len() * model.tissues.len()
                + model.contents.len()
                + model.losses.len();
            let total = model
                .rows
                .first()
                .context("missing inventory")?
                .iter()
                .sum::<f64>();
            ensure!(total > 0. && model.rows.len() == time.len());
            for row in &model.rows {
                ensure!(row.len() == width && row.iter().all(|v| v.is_finite() && *v >= -1e-9));
                ensure!(
                    (row.iter().sum::<f64>() - total).abs() < 1e-6,
                    "unbalanced inventory {id}"
                );
            }
            for pair in model.rows.windows(2) {
                ensure!(
                    (width - model.losses.len()..width).all(|i| pair[0][i] <= pair[1][i] + 1e-9)
                );
            }
            let rows: Vec<_> = model
                .rows
                .into_iter()
                .map(|row| {
                    row.into_iter()
                        .map(|v| (v.max(0.) * 1e10).round() / 1e10)
                        .collect::<Vec<_>>()
                })
                .collect();
            result[format!("{id}/{index}")] = json!({
                "clock":track["clock"],"time":time,"species":model.species,"unit":model.unit,"tissues":model.tissues,
                "contents":model.contents,"losses":model.losses,"rows":rows
            });
        }
    }
    ensure!(!result.as_object().unwrap().is_empty());
    Ok(result)
}
fn verify(entries: &Value) -> Result<()> {
    compare(
        &inventories(entries)?,
        &read(root().join("data/parameters/amounts.json"))?,
        1e-8,
        1e-9,
    )?;
    compare(
        &turnover(entries)?,
        &read(root().join("data/parameters/turnover.json"))?,
        1e-10,
        1e-10,
    )?;
    compare(
        &inputs(entries, true)?,
        &read(root().join("data/parameters/disposition.json"))?,
        1e-9,
        1e-9,
    )?;
    compare(
        &inputs(entries, false)?,
        &read(root().join("data/parameters/delivery.json"))?,
        1e-9,
        1e-9,
    )?;
    let mut expected = json!({});
    for entry in catalog::definitions(&root().join("data/events"))? {
        if matches!(entry["status"].as_str(), Some("model" | "study"))
            && entry["playback"]["kind"] == "recorded"
            && entry["playback"]["model"] != "meal"
        {
            let id = entry["id"].as_str().context("event ID")?;
            expected[id] = recording(&entry).with_context(|| id.to_owned())?;
        }
    }
    compare(entries, &expected, 2e-7, 2e-8)?;
    let (mut tracks, mut rows, mut lines) = (0, 0, 0);
    for entry in entries.as_object().unwrap().values() {
        for t in array(entry)? {
            tracks += 1;
            rows += array(&t["time"])?.len();
            for g in array(&t["groups"])? {
                lines += array(&g["series"])?.len();
            }
        }
    }
    println!("Verified {tracks} tracks, {rows} time points and {lines} series.");
    Ok(())
}
fn main() -> Result<()> {
    let entries = generate()?;
    let mut args = env::args_os().skip(1);
    let output = args.next();
    let distribution = output.as_deref() == Some(std::ffi::OsStr::new("--disposition"));
    if distribution || output.as_deref() == Some(std::ffi::OsStr::new("--delivery")) {
        let dest = args.next().context("Provide an unused output filename")?;
        ensure!(args.next().is_none(), "Unexpected delivery options");
        serde_json::to_writer(
            fs::File::create_new(dest)?,
            &inputs(&entries, distribution)?,
        )?;
    } else if output.as_deref() == Some(std::ffi::OsStr::new("--amounts")) {
        let dest = args.next().context("Provide an unused output filename")?;
        ensure!(args.next().is_none(), "Unexpected inventory options");
        serde_json::to_writer(fs::File::create_new(dest)?, &inventories(&entries)?)?;
    } else if output.as_deref() == Some(std::ffi::OsStr::new("--turnover")) {
        let dest = args.next().context("Provide an unused output filename")?;
        ensure!(args.next().is_none(), "Unexpected product options");
        serde_json::to_writer(fs::File::create_new(dest)?, &turnover(&entries)?)?;
    } else if output.as_deref() == Some(std::ffi::OsStr::new("--export")) {
        let dest = args.next().context("Provide an unused output filename")?;
        ensure!(args.next().is_none(), "Unexpected export options");
        serde_json::to_writer(fs::File::create_new(dest)?, &entries)?;
    } else {
        verify(&entries)?;
        if let Some(path) = output {
            fs::write(path, serde_json::to_vec(&entries)?)?;
        }
    }
    Ok(())
}
#[test]
fn reproduces_reference() {
    verify(&generate().unwrap()).unwrap();
}
