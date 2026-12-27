use super::glb::{Mesh, Point, bounds};
use anyhow::{Context, Result, ensure};
use serde_json::{Value, json};
use std::{array::from_fn, mem};

pub fn regroup(meshes: &mut [Mesh], meta: &mut Value) -> Result<()> {
    for side in ["L", "R"] {
        let (lung, kidney) = (format!("lung_{side}"), format!("kidney_{side}"));
        let index = |name: &str| {
            meshes
                .iter()
                .position(|m| m.name == name)
                .context("missing anatomy")
        };
        let [l, k] = meshes.get_disjoint_mut([index(&lung)?, index(&kidney)?])?;
        let mut lookup = vec![];
        for (p, n) in mem::take(&mut l.points)
            .into_iter()
            .zip(mem::take(&mut l.normals))
        {
            let low = p[1] < 0.36;
            let dest = if low { &mut *k } else { &mut *l };
            lookup.push((low, dest.points.len() as u32));
            dest.points.push(p);
            dest.normals.push(n);
        }
        let initial = k.indices.len();
        for tri in mem::take(&mut l.indices).chunks_exact(3) {
            let low = lookup[tri[0] as usize].0;
            ensure!(
                tri.iter().all(|&j| lookup[j as usize].0 == low),
                "cut crosses a triangle"
            );
            let dest = if low { &mut *k } else { &mut *l };
            dest.indices
                .extend(tri.iter().map(|&j| lookup[j as usize].1));
        }
        ensure!(!l.indices.is_empty() && k.indices.len() > initial);
        let parts = &mut meta["parts"];
        let rows = parts[&lung]["source"]
            .as_array_mut()
            .context("lung sources")?;
        let row = rows
            .iter()
            .position(|r| {
                r["node"]
                    .as_str()
                    .is_some_and(|n| n.ends_with(&format!("hilum_of_kidney_{side}")))
            })
            .context("renal hilum")?;
        let item = rows.remove(row);
        parts[&kidney]["source"]
            .as_array_mut()
            .context("kidney sources")?
            .push(item);
        parts[&kidney]["reassigned_triangles"] = json!((k.indices.len() - initial) / 3);
        for key in [&lung, &kidney] {
            let m = parts[key].as_object_mut().context("organ")?;
            let value = m
                .remove("original_triangles")
                .context("source triangle count")?;
            m.insert("input_group_triangles_before_simplification".into(), value);
        }
    }
    meta["credit"] = json!(format!(
        "{} Renal hila regrouped with kidneys. Illustrative breathing and cardiac morphs added.",
        meta["credit"].as_str().context("credit")?
    ));
    Ok(())
}

pub fn target(name: &str) -> Option<&'static str> {
    match name {
        "lung_L" | "lung_R" | "bronchi" | "body" => Some("inhale"),
        "atrium_L" => Some("atrium-contract"),
        "ventricle_L" | "ventricle_R" | "septum" | "papillary" => Some("contract"),
        _ => None,
    }
}
pub struct Anatomy {
    mid: f32,
    depth: f32,
    base: f32,
    height: f32,
    atrium: Point,
    valves: Point,
    axis: Point,
}
impl Anatomy {
    pub fn new(meshes: &[Mesh]) -> Result<Self> {
        let find = |name: &str| {
            meshes
                .iter()
                .find(|m| m.name == name)
                .map(|m| &m.points)
                .context("missing organ")
        };
        let lungs: Vec<_> = find("lung_L")?
            .iter()
            .chain(find("lung_R")?)
            .copied()
            .collect();
        let (lo, hi) = bounds(&lungs);
        let center = |name: &str| -> Result<Point> {
            let p = find(name)?;
            Ok(from_fn(|i| {
                p.iter().map(|v| v[i]).sum::<f32>() / p.len() as f32
            }))
        };
        let valves = center("valves")?;
        let lv = center("ventricle_L")?;
        let axis: Point = from_fn(|i| lv[i] - valves[i]);
        let length = axis.iter().map(|v| v * v).sum::<f32>().sqrt();
        ensure!(length > 0. && hi[1] > lo[1]);
        Ok(Self {
            mid: (hi[0] + lo[0]) * 0.5,
            depth: (hi[2] + lo[2]) * 0.5,
            base: lo[1],
            height: hi[1] - lo[1],
            atrium: center("atrium_L")?,
            valves,
            axis: axis.map(|v| v / length),
        })
    }
    fn offset(&self, name: &str, kind: &str, p: Point) -> Point {
        let x = p[0] - self.mid;
        let z = p[2] - self.depth;
        let h = (p[1] - self.base) / self.height;
        match kind {
            "inhale" if name == "body" => {
                let chest = (-((h - 0.42) / 0.57).powi(4) - (x / 0.167).powi(6)).exp();
                let front = (z / 0.1).clamp(0., 1.);
                [0.035 * x, 0.003 * front, 0.009 * front].map(|v| v * chest)
            }
            "inhale" => {
                let f = (1. - h).clamp(0., 1.);
                let spread = 0.015 + 0.055 * f;
                let gain = if name == "bronchi" {
                    ((x.abs() - 0.018) / 0.05).clamp(0., 1.)
                } else {
                    1.
                };
                [x * spread, -0.012 * f.powf(1.4), z * spread].map(|v| v * gain)
            }
            "atrium-contract" => from_fn(|i| 0.08 * (self.atrium[i] - p[i])),
            _ => {
                let along = (0..3)
                    .map(|i| (p[i] - self.valves[i]) * self.axis[i])
                    .sum::<f32>();
                let gain = (along / 0.06).clamp(0., 1.);
                from_fn(|i| {
                    -gain
                        * (0.10 * (p[i] - self.valves[i] - along * self.axis[i])
                            + 0.065 * along * self.axis[i])
                })
            }
        }
    }
    pub fn shape(&self, m: &Mesh) -> Option<(&'static str, Vec<Point>)> {
        let kind = target(&m.name)?;
        Some((
            kind,
            m.points
                .iter()
                .map(|&p| {
                    let d = self.offset(&m.name, kind, p);
                    from_fn(|i| p[i] + d[i] - p[i])
                })
                .collect(),
        ))
    }
}
