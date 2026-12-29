use anyhow::{Context, Result, ensure};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, BTreeSet},
    fs::{self, File},
    io::Write,
    path::{Path, PathBuf},
};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Manifest {
    schema: u8,
    engine: String,
    data: String,
    events: Vec<String>,
    files: BTreeMap<String, String>,
}
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Selection {
    active: String,
    previous: Option<String>,
}

fn digest(data: &[u8]) -> String {
    format!("{:x}", Sha256::digest(data))
}
fn valid(id: &str) -> bool {
    id.len() == 64
        && id
            .bytes()
            .all(|v| v.is_ascii_digit() || (b'a'..=b'f').contains(&v))
}

fn inventory(root: &Path, prefix: &str, files: &mut BTreeSet<String>) -> Result<()> {
    for entry in fs::read_dir(root)? {
        let entry = entry?;
        let name = entry
            .file_name()
            .into_string()
            .map_err(|_| anyhow::anyhow!("Invalid release path"))?;
        let kind = entry.file_type()?;
        if kind.is_dir() && prefix.is_empty() && matches!(name.as_str(), "assets" | "models") {
            inventory(&entry.path(), &(name + "/"), files)?;
        } else {
            ensure!(kind.is_file(), "Unexpected release entry {name}");
            if !prefix.is_empty() || name != "release.json" {
                files.insert(format!("{prefix}{name}"));
            }
        }
    }
    Ok(())
}

fn inspect(dir: &Path, expected: Option<&str>) -> Result<(String, Manifest)> {
    ensure!(
        dir.symlink_metadata()?.is_dir(),
        "Expected a release directory"
    );
    let raw = fs::read(dir.join("release.json")).context("Build the client before staging")?;
    let key = digest(&raw);
    ensure!(
        expected.is_none_or(|id| id == key),
        "Release ID does not match the manifest"
    );
    let spec: Manifest = serde_json::from_slice(&raw)?;
    ensure!(
        spec.schema == 1 && valid(&spec.engine) && valid(&spec.data),
        "Unknown client release format"
    );
    let catalog = crate::assistant::event_catalog()?;
    let ids: BTreeSet<_> = catalog
        .iter()
        .map(|e| e[0].as_str().unwrap_or(""))
        .collect();
    ensure!(
        ids.len() == spec.events.len() && ids == spec.events.iter().map(String::as_str).collect(),
        "Server and client events differ"
    );
    let mut files = BTreeSet::new();
    inventory(dir, "", &mut files)?;
    ensure!(
        files == spec.files.keys().cloned().collect(),
        "Release files are missing or unexpected"
    );
    ensure!(
        files.contains("index.html")
            && files.iter().any(|n| n.ends_with(".js"))
            && files.iter().any(|n| n.ends_with(".css")),
        "Incomplete client"
    );
    for body in [
        "overview-female",
        "overview-male",
        "anatomy-female",
        "anatomy-male",
    ] {
        ensure!(
            files
                .iter()
                .any(|n| n.starts_with(&format!("models/{body}."))),
            "Missing {body}"
        );
    }
    for (name, hash) in &spec.files {
        let bytes = fs::read(dir.join(name))?;
        ensure!(digest(&bytes) == *hash, "Invalid bytes in {name}");
        if name.starts_with("models/") {
            ensure!(
                name.ends_with(&format!(".{hash}.bin")),
                "Incorrect asset key: {name}"
            );
        } else if let Some(asset) = name.strip_suffix(".br") {
            ensure!(
                asset.ends_with(".js") && files.contains(asset),
                "Unexpected compressed file {name}"
            );
        } else if !name.ends_with(".gz") {
            ensure!(
                files.contains(&format!("{name}.gz")),
                "Missing compressed {name}"
            );
        }
    }
    Ok((key, spec))
}

fn snapshot(root: &Path, id: &str) -> Result<PathBuf> {
    ensure!(valid(id), "Invalid client release ID");
    let path = root.join(id);
    inspect(&path, Some(id))?;
    Ok(path)
}

fn lock(root: &Path) -> Result<File> {
    let file = File::options()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(root.join(".release.lock"))?;
    file.try_lock()
        .context("Another release is being prepared")?;
    Ok(file)
}

pub fn stage(dir: &Path, root: &Path) -> Result<String> {
    let (id, spec) = inspect(dir, None)?;
    ensure!(!root.starts_with(dir), "Stage outside the build directory");
    fs::create_dir_all(root)?;
    ensure!(
        !root.canonicalize()?.starts_with(dir.canonicalize()?),
        "Stage outside the build directory"
    );
    let _lock = lock(root)?;
    let dest = root.join(&id);
    if dest.try_exists()? {
        snapshot(root, &id)?;
        return Ok(id);
    }
    let temp = root.join(format!(".stage-{:016x}", rand::random::<u64>()));
    fs::create_dir(&temp)?;
    let prepare = || -> Result<()> {
        fs::create_dir(temp.join("models"))?;
        fs::create_dir(temp.join("assets"))?;
        for name in spec
            .files
            .keys()
            .map(String::as_str)
            .chain(["release.json"])
        {
            fs::copy(dir.join(name), temp.join(name))?;
        }
        inspect(&temp, Some(&id))?;
        fs::rename(&temp, dest)?;
        Ok(())
    };
    if let Err(error) = prepare() {
        let _ = fs::remove_dir_all(temp);
        return Err(error);
    }
    Ok(id)
}

fn selection(root: &Path) -> Result<Option<Selection>> {
    let file = root.join("current.json");
    if !file.try_exists()? {
        return Ok(None);
    }
    let state: Selection = serde_json::from_slice(&fs::read(file)?)?;
    ensure!(
        valid(&state.active) && state.previous.as_deref().is_none_or(valid),
        "Invalid release selection"
    );
    Ok(Some(state))
}

pub fn activate(root: &Path, id: Option<&str>) -> Result<String> {
    let _lock = lock(root)?;
    let current = selection(root)?;
    let id = id
        .or_else(|| current.as_ref()?.previous.as_deref())
        .context("No previous release")?;
    snapshot(root, id)?;
    if current.as_ref().is_some_and(|s| s.active == id) {
        return Ok(id.into());
    }
    let next = Selection {
        active: id.into(),
        previous: current.as_ref().map(|s| s.active.clone()),
    };
    let path = root.join(format!(".next-{:016x}", rand::random::<u64>()));
    let mut file = File::create_new(&path)?;
    file.write_all(&serde_json::to_vec(&next)?)?;
    file.sync_all()?;
    fs::rename(path, root.join("current.json"))?;
    Ok(next.active)
}

pub fn resolve(root: PathBuf) -> Result<(PathBuf, Option<PathBuf>)> {
    if let Some(choice) = selection(&root)? {
        let active = snapshot(&root, &choice.active)?;
        let previous = choice.previous.and_then(|id| {
            snapshot(&root, &id)
                .map_err(|e| eprintln!("Previous release unavailable: {e}"))
                .ok()
        });
        return Ok((active, previous));
    }
    if root.join("release.json").try_exists()? {
        inspect(&root, None)?;
    } else if root.join(".release.lock").try_exists()? {
        anyhow::bail!("Activate a staged release before serving")
    }
    Ok((root, None))
}
