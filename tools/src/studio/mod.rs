mod anatomy;
mod glb;
mod motion;

use crate::{array, compare, digest, read, root};
use anyhow::{Context, Result, ensure};
use glb::{Glb, bounds};
use serde_json::{Value, json};
use std::{fs, path::Path};

fn close(a: Vec<f32>, b: Vec<f32>, epsilon: f32) -> Result<()> {
    ensure!(a.len() == b.len(), "length {} vs {}", a.len(), b.len());
    let max = a
        .iter()
        .zip(&b)
        .map(|(x, y)| (x - y).abs())
        .fold(0_f32, f32::max);
    ensure!(max <= epsilon, "max deviation {max} exceeds {epsilon}");
    Ok(())
}

fn verify(build: &Glb, expected: &Glb) -> Result<()> {
    let meshes = build.meshes()?;
    let reference = expected.meshes()?;
    ensure!(meshes.len() == reference.len());
    for (i, (m, r)) in meshes.iter().zip(&reference).enumerate() {
        ensure!(
            m.name == r.name && m.points == r.points && m.indices == r.indices,
            "{} topology or positions",
            m.name
        );
        ensure!(
            m.normals
                .iter()
                .all(|n| (0.99..1.01).contains(&n.iter().map(|v| v * v).sum::<f32>())),
            "{} normal length",
            m.name
        );
        let a = &build.doc["meshes"][i];
        let b = &expected.doc["meshes"][i];
        ensure!(a["extras"] == b["extras"]);
        if a.get("weights").is_some() {
            close(
                build.floats(&a["primitives"][0]["targets"][0]["POSITION"], "VEC3")?,
                expected.floats(&b["primitives"][0]["targets"][0]["POSITION"], "VEC3")?,
                2e-6,
            )
            .context(m.name.clone())?;
        }
    }
    if let Some(animations) = build.doc.get("animations") {
        ensure!(array(animations)?.len() == 5);
        for (i, clip) in array(animations)?.iter().enumerate() {
            let other = &expected.doc["animations"][i];
            ensure!(
                clip["name"] == other["name"]
                    && clip["extras"] == other["extras"]
                    && array(&clip["channels"])?.len() == array(&other["channels"])?.len()
            );
            for ch in array(&clip["channels"])? {
                let matching = array(&other["channels"])?
                    .iter()
                    .find(|c| c["target"] == ch["target"])
                    .context("channel")?;
                for field in ["input", "output"] {
                    let a = &clip["samplers"][ch["sampler"].as_u64().unwrap() as usize][field];
                    let b =
                        &other["samplers"][matching["sampler"].as_u64().unwrap() as usize][field];
                    close(
                        build.floats(a, "SCALAR")?,
                        expected.floats(b, "SCALAR")?,
                        1e-6,
                    )
                    .with_context(|| format!("{} {field}", clip["name"]))?;
                }
            }
        }
    }
    Ok(())
}

fn checked(base: &Path, row: &Value, key: &str, sha: &str) -> Result<Vec<u8>> {
    let file = base.join(row[key].as_str().context("source path")?);
    let bytes = fs::read(&file)?;
    ensure!(row[sha] == digest(&bytes), "changed {}", file.display());
    Ok(bytes)
}

pub fn export(output: Option<&Path>) -> Result<()> {
    let studio = root().join("studio");
    let config = read(studio.join("recipe.json"))?;
    let sources = read(studio.join("assets/manifest.json"))?;
    let expected = if output.is_none() {
        Some(read(studio.join("exports/manifest.json"))?)
    } else {
        None
    };
    let mut manifest = vec![];
    if let Some(path) = output {
        fs::create_dir_all(path)?;
    }
    for (name, scene) in config["scenes"].as_object().context("scenes")? {
        let assets = studio.join("assets");
        let mut meshes =
            Glb::read(&checked(&assets, scene, "file", "geometrySha256")?)?.meshes()?;
        let mut meta: Value =
            serde_json::from_slice(&checked(&assets, scene, "metadata", "metadataSha256")?)?;
        let mut glb = Glb::new(name, scene);
        let body = matches!(name.as_str(), "female" | "male");
        let anatomy = if body {
            anatomy::regroup(&mut meshes, &mut meta)?;
            Some(anatomy::Anatomy::new(&meshes)?)
        } else {
            None
        };
        let mut triangles = 0;
        for (i, m) in meshes.iter().enumerate() {
            glb.mesh(i, m, anatomy.as_ref().and_then(|a| a.shape(m)))?;
            let count = m.indices.len() / 3;
            triangles += count;
            if let Some(part) = meta.get_mut("parts").and_then(|p| p.get_mut(&m.name)) {
                part["triangles"] = json!(count);
                if part.get("min").is_some() {
                    let (low, high) = bounds(&m.points);
                    part["min"] = json!(low);
                    part["max"] = json!(high);
                    part["box_center"] = json!([0, 1, 2].map(|j| (low[j] + high[j]) * 0.5));
                }
            }
        }
        if body {
            meta["clips"] = config["clips"].clone();
            motion::bind(&mut glb, &meshes, &meta["clips"])?;
        }
        let bytes = glb.encode()?;
        let hash = digest(&bytes);
        let details =
            json!({"bytes":bytes.len(),"sha256":hash,"triangles":triangles,"layers":meshes.len()});
        if let Some(frames) = meta.get_mut("frames") {
            let key = if name == "neuron" {
                "H01-cell"
            } else {
                "H01-detail"
            };
            let mut frame = frames[key].clone();
            frame
                .as_object_mut()
                .context("frame")?
                .extend(details.as_object().unwrap().clone());
            *frames = json!({(key):frame});
        } else {
            meta["glb"] = details;
        }
        let names: Vec<_> = meshes.iter().map(|m| &m.name).collect();
        let selected = array(&sources)?
            .iter()
            .find(|s| s["geometrySha256"] == scene["geometrySha256"])
            .and_then(|s| s.get("coffeeViewerMeshes"))
            .cloned()
            .unwrap_or_else(|| json!(names));
        let metadata = serde_json::to_vec_pretty(&meta)?;
        let row = json!({"file":format!("studio/exports/{name}.glb"),"metadata":format!("studio/exports/{name}.json"),"geometrySha256":hash,"metadataSha256":digest(&metadata),"meshes":names,"coffeeViewerMeshes":selected});
        if let Some(path) = output {
            fs::write(path.join(format!("{name}.glb")), bytes)?;
            fs::write(path.join(format!("{name}.json")), metadata)?;
        } else if let Some(reference) = &expected {
            let original = &reference[manifest.len()];
            ensure!(
                row["meshes"] == original["meshes"]
                    && row["coffeeViewerMeshes"] == original["coffeeViewerMeshes"]
            );
            let old = Glb::read(&checked(root(), original, "file", "geometrySha256")?)?;
            verify(&Glb::read(&bytes)?, &old).context(name.clone())?;
            let mut prior: Value =
                serde_json::from_slice(&checked(root(), original, "metadata", "metadataSha256")?)?;
            for v in [&mut meta, &mut prior] {
                let size = if name == "neuron" {
                    &mut v["frames"]["H01-cell"]
                } else if name == "detail" {
                    &mut v["frames"]["H01-detail"]
                } else {
                    &mut v["glb"]
                };
                for k in ["bytes", "sha256"] {
                    size.as_object_mut().context("dimensions")?.remove(k);
                }
            }
            compare(&meta, &prior, 1e-6, 1e-7)?;
        }
        println!("{name}: {} layers, {triangles} triangles", meshes.len());
        manifest.push(row);
    }
    if let Some(path) = output {
        fs::write(
            path.join("manifest.json"),
            serde_json::to_vec_pretty(&manifest)?,
        )?;
    }
    Ok(())
}
