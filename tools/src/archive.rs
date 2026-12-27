use anyhow::{Context, Result, ensure};
use sha2::{Digest, Sha512};
use std::{fs::File, path::Path};
use zip::ZipArchive;

pub fn checked(path: &Path, scenario: &str, expected: &str) -> Result<(ZipArchive<File>, String)> {
    let mut stream = File::open(path).with_context(|| path.display().to_string())?;
    let mut hasher = Sha512::new();
    std::io::copy(&mut stream, &mut hasher)?;
    let digest = format!("{:x}", hasher.finalize());
    ensure!(digest == expected, "Archive differs from {scenario}");
    let archive = ZipArchive::new(stream)?;
    let ending = format!("{scenario}Results.csv");
    let csv = archive
        .file_names()
        .find(|p| p.ends_with(&ending))
        .map(String::from)
        .context("Missing results file")?;
    Ok((archive, csv))
}
