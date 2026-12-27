pub mod archive;
pub mod catalog;
pub mod contact;
pub mod math;
pub mod studio;
use anyhow::{Context, Result};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{fs, path::Path};

pub fn root() -> &'static Path {
    Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap()
}
pub fn read(path: impl AsRef<Path>) -> Result<Value> {
    let path = path.as_ref();
    Ok(serde_json::from_slice(
        &fs::read(path).with_context(|| path.display().to_string())?,
    )?)
}
pub fn recording(entry: &Value) -> Result<Value> {
    let file = entry["playback"]["recording"]
        .as_str()
        .context("recording path")?;
    let path = Path::new(file);
    anyhow::ensure!(
        path.extension().is_some_and(|ext| ext == "json")
            && path
                .components()
                .all(|v| matches!(v, std::path::Component::Normal(_))),
        "Invalid recording path {file}"
    );
    let mut data = read(root().join("data/recordings").join(path))?;
    anyhow::ensure!(
        entry["id"] == data["id"] && data["tracks"].is_array(),
        "Mismatched recording {file}"
    );
    Ok(data["tracks"].take())
}

pub fn digest(data: &[u8]) -> String {
    format!("{:x}", Sha256::digest(data))
}
pub fn array(value: &Value) -> Result<&[Value]> {
    value
        .as_array()
        .map(|a| a.as_slice())
        .context("Expected array")
}
pub fn number(value: &Value) -> Result<f64> {
    value.as_f64().context("Expected number")
}
pub fn compare(a: &Value, b: &Value, rtol: f64, atol: f64) -> Result<()> {
    use anyhow::{bail, ensure};
    match (a, b) {
        (Value::Array(a), Value::Array(b)) => {
            ensure!(
                a.len() == b.len(),
                "array length {} vs {}",
                a.len(),
                b.len()
            );
            for (i, (x, y)) in a.iter().zip(b).enumerate() {
                compare(x, y, rtol, atol).with_context(|| i.to_string())?;
            }
        }
        (Value::Object(a), Value::Object(b)) => {
            ensure!(a.len() == b.len(), "field count {} vs {}", a.len(), b.len());
            for (k, v) in a {
                compare(
                    v,
                    b.get(k).with_context(|| format!("missing {k}"))?,
                    rtol,
                    atol,
                )
                .with_context(|| k.to_string())?;
            }
        }
        (Value::Number(_), Value::Number(_)) => {
            let (x, y) = (number(a)?, number(b)?);
            ensure!((x - y).abs() <= atol + rtol * y.abs(), "{x} vs {y}");
        }
        _ if a != b => bail!("{a} vs {b}"),
        _ => (),
    }
    Ok(())
}
