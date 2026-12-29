mod grid;
mod perfusion;

use anyhow::{Context, Result, ensure};
use grid::Grid;
use std::{collections::BTreeMap, fs, path::Path};

type V = nalgebra::Vector3<f64>;
type Face = [V; 3];

struct Input<'a>(&'a [u8]);

impl<'a> Input<'a> {
    fn take(&mut self, count: usize) -> Result<&'a [u8]> {
        ensure!(self.0.len() >= count, "Incomplete surface packet");
        let (data, rest) = self.0.split_at(count);
        self.0 = rest;
        Ok(data)
    }
    fn number(&mut self) -> Result<usize> {
        Ok(u32::from_le_bytes(self.take(4)?.try_into()?) as usize)
    }
    fn point(&mut self) -> Result<V> {
        let mut p = V::zeros();
        for x in p.iter_mut() {
            *x = f32::from_le_bytes(self.take(4)?.try_into()?) as f64;
            ensure!(
                x.is_finite() && x.abs() < 3000.,
                "Invalid anatomical position"
            );
        }
        Ok(p)
    }
    fn grid(&mut self) -> Result<Grid> {
        let min = self.point()?;
        let dim = self.point()? - min;
        ensure!(dim.iter().all(|&d| (16.0..=512.0).contains(&d)) && dim.product() < 14e6);
        Ok(Grid::new(
            min + V::new(0.173, 0.386, 0.091),
            [dim.x as usize, dim.y as usize, dim.z as usize],
        ))
    }
    fn walls(&mut self) -> Result<BTreeMap<String, Vec<Face>>> {
        let mut parts = BTreeMap::new();
        while !self.0.is_empty() {
            let size = self.number()?;
            let key = std::str::from_utf8(self.take(size)?)?.to_owned();
            let n = self.number()?;
            ensure!(n > 0 && n <= self.0.len() / 36, "Invalid wall {key}");
            let mut faces = Vec::with_capacity(n);
            for _ in 0..n {
                faces.push([self.point()?, self.point()?, self.point()?])
            }
            ensure!(parts.insert(key, faces).is_none());
        }
        Ok(parts)
    }
}

fn shrink(a: f32, b: f32, k: f32) -> f32 {
    a.min(b) - (k - (a - b).abs()).max(0.).powi(2) / (4. * k)
}

fn boundaries(grid: &Grid, walls: &BTreeMap<String, Vec<Face>>, field: &[f32]) -> Result<Vec<f32>> {
    let mut occupied = vec![0; grid.len()];
    grid.trace(
        &mut occupied,
        walls.get("diaphragm").context("Missing diaphragm")?,
        1.12,
    );
    grid.lower(&mut occupied);
    for key in ["heart", "beat"] {
        let mask = grid.occupancy(walls.get(key).context("Missing heart")?, true);
        for (i, &v) in mask.iter().enumerate() {
            occupied[i] |= v
        }
    }
    for (key, r) in [
        ("heart", 0.95),
        ("beat", 0.95),
        ("viscera", 1.15),
        ("vessels", 1.1),
        ("cartilage", 1.1),
        ("nerves", 1.35),
        ("esophagus", 1.1),
        ("skin", 1.15),
    ] {
        grid.trace(
            &mut occupied,
            walls
                .get(key)
                .with_context(|| format!("Missing boundary {key}"))?,
            r,
        );
    }
    grid.expose(&mut occupied, field);
    let mut padding = grid.signed(&occupied);
    for value in &mut padding {
        *value = -*value
    }
    let mut smooth = padding.clone();
    grid.smooth(&mut smooth, 3);
    grid.smooth(&mut smooth, 2);
    for (p, s) in padding.iter_mut().zip(smooth) {
        *p = shrink(*p, s, 1.3)
    }
    let ribs = grid.thoracic(walls.get("bone").context("Missing ribs")?, field)?;
    for (p, v) in padding.iter_mut().zip(ribs) {
        *p = shrink(*p, v, 2.2)
    }
    Ok(padding)
}

fn build(file: &Path) -> Result<()> {
    let bytes = fs::read(file)?;
    let mut input = Input(&bytes);
    let grid = input.grid()?;
    let expansion = input.number()? as f32 * 0.001;
    ensure!((0.0..=10.).contains(&expansion), "Invalid lobar offset");
    let walls = input.walls()?;
    let mut lobes = Vec::new();
    for (key, source) in &walls {
        if !key.starts_with("lobe") {
            continue;
        }
        let mut field = grid.signed(&grid.occupancy(source, false));
        grid.smooth(&mut field, 1);
        grid.smooth(&mut field, 2);
        lobes.push(field);
    }
    ensure!((2..=3).contains(&lobes.len()), "Invalid lobe count");
    let mut field = vec![-32.0_f32; grid.len()];
    for a in &lobes {
        for (v, p) in field.iter_mut().zip(a) {
            *v = v.max(*p)
        }
    }
    for v in &mut field {
        *v += expansion * 0.65
    }
    let shell = grid.silhouette(&field);
    let margin = boundaries(&grid, &walls, &shell)?;
    for i in 0..lobes.len() {
        for (j, v) in field.iter_mut().enumerate() {
            let closest = lobes
                .iter()
                .enumerate()
                .filter(|(k, _)| *k != i)
                .map(|(_, a)| a[j])
                .fold(-32., f32::max);
            let a = lobes[i][j];
            let boundary = a + expansion;
            let seam = 0.52 * (a - closest) - 0.63;
            *v = shrink(boundary, seam, 3.1);
        }
        grid.smooth(&mut field, 1);
        for (j, v) in field.iter_mut().enumerate() {
            *v = shrink(*v, margin[j] - 0.6, 2.8);
        }
        grid.smooth(&mut field, 1);
        let eroded = field.iter().map(|&d| u8::from(d > 2.3)).collect::<Vec<_>>();
        let offset = grid.signed(&eroded);
        for (v, d) in field.iter_mut().zip(offset) {
            *v = shrink(*v, d + 2.68, 0.65)
        }
        grid.smooth(&mut field, 1);
        let mut output = Vec::with_capacity(24 + grid.len() * 2);
        for n in grid.dims {
            output.extend_from_slice(&(n as u32).to_le_bytes())
        }
        for x in grid.origin.iter() {
            output.extend_from_slice(&(*x as f32).to_le_bytes())
        }
        for (j, v) in field.iter().enumerate() {
            let d = v.min(margin[j] - 0.38);
            output.extend_from_slice(&((d * 1000.).round() as i16).to_le_bytes());
        }
        fs::write(file.with_extension(format!("lobe{i}")), output)?;
    }
    Ok(())
}

fn main() -> Result<()> {
    let mut files = std::env::args_os().skip(1).peekable();
    ensure!(files.peek().is_some(), "Expected thoracic surfaces");
    for path in files {
        if Path::new(&path).extension().is_some_and(|t| t == "flow") {
            perfusion::build(Path::new(&path))?
        } else {
            build(Path::new(&path))?
        }
    }
    Ok(())
}
