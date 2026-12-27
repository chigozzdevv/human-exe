use anyhow::{Context, Result, ensure};
use serde_json::Value;
use std::{collections::HashSet, fs, path::Path};

fn collect(folder: &Path, rows: &mut Vec<Value>) -> Result<()> {
    for child in fs::read_dir(folder).with_context(|| folder.display().to_string())? {
        let child = child?;
        let path = child.path();
        let kind = child.file_type()?;
        if kind.is_dir() {
            collect(&path, rows)?;
        } else if kind.is_file() && path.extension().is_some_and(|ext| ext == "json") {
            let row: Value = serde_json::from_slice(&fs::read(&path)?)
                .with_context(|| path.display().to_string())?;
            ensure!(
                row["id"].as_str().is_some_and(|v| !v.is_empty())
                    && row["name"].as_str().is_some_and(|v| !v.is_empty())
                    && row["playback"].is_object()
                    && row.get("order").is_none_or(Value::is_u64),
                "Invalid event in {}",
                path.display()
            );
            rows.push(row);
        }
    }
    Ok(())
}

pub fn definitions(folder: &Path) -> Result<Vec<Value>> {
    let mut rows = Vec::new();
    collect(folder, &mut rows)?;
    let mut seen = HashSet::new();
    ensure!(!rows.is_empty(), "Empty event catalog");
    for row in &rows {
        let id = row["id"].as_str().unwrap();
        ensure!(seen.insert(id), "Duplicate event {id}");
    }
    rows.sort_by_key(|row| {
        (
            row["order"].as_u64().unwrap_or(u64::MAX),
            row["id"].as_str().unwrap().to_owned(),
        )
    });
    Ok(rows)
}
