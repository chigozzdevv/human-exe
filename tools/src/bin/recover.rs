use anyhow::{Context, Result, ensure};
use human_tools::{array, catalog, compare, digest, read, recording, root};
use serde_json::{Value, json};
use std::{
    collections::HashSet,
    env,
    fs::{self, File},
    io::Read,
    path::Path,
};
use zip::ZipArchive;

struct Archive {
    zip: ZipArchive<File>,
    hashes: Value,
}
impl Archive {
    fn text(&mut self, name: &str) -> Result<String> {
        let file = self
            .zip
            .by_name(&format!("outputs/full/human-exe/{name}"))?;
        ensure!(file.size() < 128 * 1024 * 1024, "Oversize entry");
        let mut bytes = Vec::new();
        file.take(128 * 1024 * 1024).read_to_end(&mut bytes)?;
        self.hashes[name] = json!(digest(&bytes));
        Ok(String::from_utf8(bytes)?)
    }
    fn json(&mut self, name: &str) -> Result<Value> {
        Ok(serde_json::from_str(&self.text(name)?)?)
    }
}
fn pairs<'a>(
    a: &'a mut Value,
    b: &'a Value,
) -> Result<impl Iterator<Item = (&'a mut Value, &'a Value)>> {
    let items = a.as_array_mut().context("expected array")?;
    let other = array(b)?;
    ensure!(items.len() == other.len(), "series length");
    Ok(items.iter_mut().zip(other))
}
fn copy_fields(a: &mut Value, b: &Value, keys: &[&str]) {
    for &key in keys {
        if let Some(v) = b.get(key) {
            a[key] = v.clone();
        }
    }
}
fn equal(a: &Value, b: &Value) -> Result<()> {
    compare(a, b, 0., 0.)
}

fn recover_run(track: &mut Value, data: &Value) -> Result<()> {
    equal(&track["time"], data.get("time").unwrap_or(&data["seconds"]))?;
    for (g, trace) in pairs(&mut track["groups"], &data["traces"])? {
        for key in ["name", "unit"] {
            equal(&g[key], &trace[key])?;
        }
        equal(&g["series"][0]["values"], &trace["values"])?;
        if let Some(control) = trace.get("control") {
            equal(&g["series"][1]["values"], control)?;
        }
        copy_fields(g, trace, &["column"]);
    }
    copy_fields(
        track,
        data,
        &[
            "case",
            "scenario",
            "version",
            "reference",
            "samples",
            "sha512",
            "detail",
        ],
    );
    Ok(())
}

fn recover_study(track: &mut Value, data: &Value) -> Result<()> {
    equal(&track["time"], &data["minutes"])?;
    for (g, original) in pairs(&mut track["groups"], &data["charts"])? {
        equal(&g["unit"], &original["unit"])?;
        for (line, raw) in pairs(&mut g["series"], &original["series"])? {
            for key in ["name", "values"] {
                equal(&line[key], &raw[key])?;
            }
            line.as_object_mut()
                .unwrap()
                .extend(raw.as_object().context("source series")?.clone());
        }
        copy_fields(g, original, &["digits", "rounding", "statistic"]);
    }
    track["note"] = json!(format!(
        "{} {}",
        track["note"].as_str().context("track note")?,
        data["note"].as_str().context("source note")?
    ));
    track["study"] = data["id"].clone();
    Ok(())
}

fn save(out: Option<&Path>, name: &str, data: &[u8]) -> Result<()> {
    if let Some(dir) = out {
        let target = dir.join(name);
        fs::create_dir_all(target.parent().unwrap())?;
        fs::write(target, data)?;
    } else if name.ends_with(".json") {
        equal(&serde_json::from_slice(data)?, &read(root().join(name))?)
            .context(name.to_owned())?;
    } else {
        ensure!(data == fs::read(root().join(name))?, "mismatch: {name}");
    }
    Ok(())
}

fn save_events(out: Option<&Path>, entries: Vec<Value>, runs: Value) -> Result<()> {
    if out.is_some() {
        save(out, "catalog.json", &serde_json::to_vec_pretty(&entries)?)?;
        return save(out, "reference.json", &serde_json::to_vec_pretty(&runs)?);
    }
    let sources = read(root().join("data/sources/studies.json"))?;
    let mut archived = Vec::new();
    let mut recordings = json!({});
    let ids: HashSet<_> = entries.iter().filter_map(|e| e["id"].as_str()).collect();
    for mut entry in catalog::definitions(&root().join("data/events"))? {
        let id = entry["id"].as_str().context("event ID")?.to_owned();
        if !ids.contains(id.as_str()) {
            continue;
        }
        if runs.get(&id).is_some() {
            recordings[&id] = recording(&entry).with_context(|| id.clone())?;
        }
        let row = entry.as_object_mut().context("catalog entry")?;
        row.remove("order");
        row.remove("playback");
        if let Some(source) = sources.get(&id) {
            let original = source["original"]
                .as_object()
                .context("original source fields")?;
            row.extend(original.clone());
            row.remove("terms");
            row.remove("gap");
        }
        archived.push(entry);
    }
    equal(&Value::Array(archived), &Value::Array(entries)).context("archived catalog")?;
    equal(&recordings, &runs).context("archived recordings")
}

fn main() -> Result<()> {
    let mut args = env::args_os().skip(1);
    let zip = File::open(args.next().context("recover ARCHIVE.zip [destination]")?)?;
    let dest = args.next();
    let out = dest.as_deref().map(Path::new);
    let mut archive = Archive {
        zip: ZipArchive::new(zip)?,
        hashes: json!({}),
    };
    let html = archive.text("app/index.html")?;
    let raw = html
        .split_once("id=\"data\">")
        .and_then(|(_, s)| s.split_once("</script>"))
        .context("missing catalog")?
        .0;
    let mut entries: Vec<Value> = serde_json::from_str(raw)?;
    let medicines = archive.json("research/medicines/studies.json")?;
    let meals = archive.json("research/foods/meals.json")?;
    let mut studies = Vec::new();
    for name in ["foods", "nutrition"] {
        studies.extend_from_slice(array(
            &archive.json(&format!("research/{name}/studies.json"))?["scenes"],
        )?);
    }
    let mut runs = json!({});
    let mut ids = HashSet::new();
    let (mut count, mut groups) = (0, 0);
    for e in &mut entries {
        let id = e["id"].as_str().context("id")?.to_owned();
        ensure!(ids.insert(id.clone()), "duplicate {id}");
        let recordings = e["refs"]["Selected samples"]
            .as_str()
            .map(|path| archive.json(path))
            .transpose()?;
        e["refs"]
            .as_object_mut()
            .context("refs")?
            .retain(|_, v| v.as_str().is_some_and(|s| s.starts_with("https://")));
        let mut aliases = HashSet::new();
        e["aliases"]
            .as_array_mut()
            .context("aliases")?
            .retain_mut(|a| {
                *a = json!(a.as_str().unwrap_or_default().to_lowercase());
                aliases.insert(a.clone())
            });
        let entry = e.as_object_mut().unwrap();
        entry.remove("open");
        if let Some(Value::Array(related)) = entry.get_mut("related") {
            for item in related {
                item.as_object_mut()
                    .context("related event")?
                    .remove("link");
            }
        }
        let mut tracks = entry.remove("tracks").context("tracks")?;
        for (i, t) in tracks
            .as_array_mut()
            .context("tracks list")?
            .iter_mut()
            .enumerate()
        {
            count += 1;
            groups += array(&t["groups"])?.len();
            if let Some(data) = recordings
                .as_ref()
                .map(|r| &r[i])
                .or_else(|| medicines["examples"].get(&id))
            {
                recover_run(t, data)?;
            } else if let Some(data) = studies.iter().find(|s| s["tab"] == t["title"]) {
                recover_study(t, data)?;
            } else if id != "coffee" {
                let data = array(&meals["groups"])?
                    .iter()
                    .find(|s| s["meal"] == e["name"])
                    .context("meal")?;
                equal(&t["time"], &data["timeMinutes"])?;
                let series = array(&t["groups"][0]["series"])?;
                ensure!(series.len() == 2);
                for (line, day) in series
                    .iter()
                    .zip(["mealDay", "sameGroupGlucoseReferenceDay"])
                {
                    equal(&line["values"], &data[day]["mean"])?;
                    equal(&line["sem"], &data[day]["sem"])?;
                }
            }
        }
        if !array(&tracks)?.is_empty() {
            runs[&id] = tracks;
        }
    }
    ensure!(
        ids.len() == 115 && runs.as_object().unwrap().len() == 53 && count == 60 && groups == 129
    );
    save_events(out, entries, runs)?;
    for name in ["LICENSE.txt", "NOTICE.txt"] {
        save(
            out,
            &format!("data/sources/pulse/{}", name.to_lowercase()),
            archive.text(&format!("research/pulse/{name}"))?.as_bytes(),
        )?;
    }
    archive.text("research/archive/prototype.html")?;
    save(
        out,
        "data/sources/pulse/inputs.json",
        &serde_json::to_vec_pretty(&archive.hashes)?,
    )?;
    println!("Verified 115 catalog entries, {count} runs, {groups} signal groups and provenance.");
    Ok(())
}
