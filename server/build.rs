#[path = "../tools/src/catalog.rs"]
mod catalog;

use anyhow::{Context, Result};
use serde_json::json;
use std::{env, fs, path::Path};

fn main() -> Result<()> {
    let events = Path::new("../data/events");
    println!("cargo:rerun-if-changed={}", events.display());
    println!("cargo:rerun-if-changed=../tools/src/catalog.rs");
    let names: Vec<_> = catalog::definitions(events)?
        .into_iter()
        .map(|row| json!([row["id"], row["name"]]))
        .collect();
    let output = env::var_os("OUT_DIR").context("Cargo output directory")?;
    fs::write(
        Path::new(&output).join("event-names.json"),
        serde_json::to_vec(&names)?,
    )?;
    Ok(())
}
