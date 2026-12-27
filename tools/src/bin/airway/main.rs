mod field;
mod growth;
mod surface;
#[cfg(test)]
mod tests;

use anyhow::{Context, Result, ensure};
use field::Grid;
use std::{
    fs,
    io::{BufWriter, Write},
    path::Path,
};

type V = nalgebra::Vector3<f64>;
type Face = [V; 3];

struct Input<'a>(&'a [u8]);

impl Input<'_> {
    fn value(&mut self) -> Result<f64> {
        ensure!(self.0.len() >= 4, "Incomplete airway file");
        let v = f32::from_le_bytes(self.0[..4].try_into()?) as f64;
        self.0 = &self.0[4..];
        ensure!(v.is_finite(), "Non-finite airway parameter");
        Ok(v)
    }
    fn count(&mut self) -> Result<usize> {
        let n = self.value()?;
        ensure!((1.0..=1_000_000.).contains(&n) && n.fract() == 0.);
        Ok(n as usize)
    }
    fn point(&mut self) -> Result<V> {
        let p = V::new(self.value()?, self.value()?, self.value()?);
        ensure!(p.amax() < 3000.);
        Ok(p)
    }
    fn faces(&mut self) -> Result<Vec<Face>> {
        (0..self.count()?)
            .map(|_| Ok([self.point()?, self.point()?, self.point()?]))
            .collect()
    }
}

fn build(path: &Path) -> Result<()> {
    let bytes = fs::read(path)?;
    let mut source = Input(&bytes);
    let pitch = source.value()?;
    ensure!((0.1..=0.5).contains(&pitch));
    let fork = source.value()?;
    let windpipe = source.faces()?;
    let bronchi = source.faces()?;
    let mut min = V::repeat(3000.);
    let mut max = -min;
    for &point in windpipe.iter().chain(&bronchi).flatten() {
        min = min.inf(&point);
        max = max.sup(&point);
    }
    let mut grid = Grid::new(min, max, pitch)?;
    let mut target = Grid::new(min, max, pitch)?;
    target.coat(&windpipe, &bronchi, fork);
    for _ in 0..source.count()? {
        let a = source.point()?;
        let b = source.point()?;
        let from = source.value()?;
        let to = source.value()?;
        ensure!((0.05..=12.).contains(&from) && (0.05..=12.).contains(&to));
        grid.join(a, b, from, to)?;
        target.join(a, b, from, to)?;
    }
    ensure!(source.0.is_empty());
    for _ in 0..3 {
        grid.soften();
        target.soften();
    }
    grid.resolve()?;
    grid.extend(&target);
    let (points, indices) = surface::extract(&grid)?;
    let file = fs::File::create(path.with_extension("shell"))?;
    let mut file = BufWriter::new(file);
    file.write_all(&(points.len() as u32).to_le_bytes())?;
    file.write_all(&(indices.len() as u32).to_le_bytes())?;
    for v in &points {
        for &x in v.iter() {
            file.write_all(&(x as f32).to_le_bytes())?;
        }
    }
    for &i in &indices {
        file.write_all(&i.to_le_bytes())?;
    }
    file.flush()?;
    println!(
        "{}: {} airway vertices and {} faces",
        path.display(),
        points.len(),
        indices.len() / 3
    );
    Ok(())
}

fn main() -> Result<()> {
    let files = std::env::args_os().skip(1);
    ensure!(files.len() > 0, "An airway file is required");
    for file in files {
        let path = Path::new(&file);
        build(path).with_context(|| format!("Reconstructing {}", path.display()))?;
    }
    Ok(())
}
