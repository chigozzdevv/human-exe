use crate::contact::{Target, Wall};
use crate::mesh::{Tract, V};
use anyhow::{Result, ensure};
use std::collections::BTreeMap;
use std::path::Path;

fn frame(g: &Tract, obstacles: &[Target], raw: &[u8]) -> Result<usize> {
    let points = raw
        .chunks_exact(12)
        .map(|p| {
            let coord = |i: usize| f32::from_le_bytes(p[i..i + 4].try_into().unwrap()) as f64;
            V::new(coord(0), coord(4), coord(8))
        })
        .collect::<Vec<_>>();
    ensure!(points.iter().all(|p| p.iter().all(|v| v.is_finite())));
    let facets = g
        .groups
        .iter()
        .enumerate()
        .filter(|(k, _)| k % 4 != 0)
        .flat_map(|(layer, faces)| faces.iter().map(move |face| (layer, face)));
    let mut shell = facets
        .clone()
        .map(|(_, face)| face.map(|i| points[i]))
        .collect::<Vec<_>>();
    let self_check = Wall::new(&mut shell);
    let mut issues = BTreeMap::<_, (usize, V)>::new();
    let mut collisions = 0;
    for (layer, face) in facets {
        let tri = face.map(|i| points[i]);
        let mut add = |name: &str| {
            let s = g.stations[face[0]];
            let site = issues
                .entry((name.to_string(), s as usize))
                .or_insert((0, tri[0]));
            site.0 += 1;
            collisions += 1;
        };
        if self_check.intersects(tri) {
            add("gut")
        }
        for h in obstacles {
            // Regional vessels can supply the bowel wall but cannot enter the lumen.
            if layer >= 4 && h.part == "regional" {
                continue;
            }
            if h.tree.intersects(tri) {
                add(&h.part)
            }
        }
    }
    if collisions != 0 {
        for ((key, station), (count, point)) in &issues {
            eprint!("{key} {station}x{count} at {:.1?} ", point.as_slice())
        }
    }
    Ok(collisions)
}

pub fn sequence(g: &Tract, walls: &[Target], path: &Path) -> Result<()> {
    let bytes = std::fs::read(path)?;
    let stride = g.vertices.len() * 12;
    ensure!(!bytes.is_empty() && bytes.len() % stride == 0);
    let frames = bytes.len() / stride;
    let mut n = 0;
    for (k, raw) in bytes.chunks_exact(stride).enumerate() {
        let collisions = frame(g, walls, raw)?;
        n += collisions;
        if collisions != 0 {
            eprintln!("frame {k}")
        }
    }
    println!("{frames} fill levels, {n} intersecting faces");
    ensure!(n == 0, "Abdominal surface crossing");
    Ok(())
}
