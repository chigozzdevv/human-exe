mod bowel;
mod check;
use human_tools::contact;
mod mesh;
mod relax;
mod stomach;

use anyhow::{Context, Result};
use std::path::PathBuf;

fn main() -> Result<()> {
    let root = PathBuf::from(
        std::env::args_os()
            .nth(1)
            .context("Expected abdominal mesh")?,
    );
    let mut tract = mesh::read(&std::fs::read(&root)?)?;
    let mut walls = contact::barriers(std::mem::take(&mut tract.walls));
    if let Some(path) = std::env::args_os().nth(2) {
        return check::sequence(&tract, &walls, &PathBuf::from(path));
    }
    walls.push(stomach::clearance(tract.female));
    let stomach = stomach::solve(&tract, &walls)?;
    walls.pop();
    let bowel = bowel::solve(&tract, &walls, &stomach)?;
    std::fs::write(root.with_extension("tube"), bowel)?;
    std::fs::write(root.with_extension("shape"), stomach)?;
    Ok(())
}
