use crate::mesh::{Branch, V, word};
use anyhow::{Context, Result, ensure};
use human_tools::contact::projection;
use std::collections::BTreeMap;

struct Sphere {
    o: V,
    r: f64,
}
type Cells = BTreeMap<(i32, i32, i32), Vec<Sphere>>;

fn cell(p: V) -> (i32, i32, i32) {
    let t = p.map(|v| (v / 6.).floor() as i32);
    (t.x, t.y, t.z)
}
fn visit(lo: V, hi: V, mut f: impl FnMut((i32, i32, i32))) {
    let (x, y, z) = cell(lo);
    let (a, b, c) = cell(hi);
    for i in x..=a {
        for j in y..=b {
            for k in z..=c {
                f((i, j, k));
            }
        }
    }
}
fn grid(bytes: &mut &[u8], count: usize) -> Result<Cells> {
    let mut result = Cells::new();
    for _ in 0..count {
        let mut read = || -> Result<f64> {
            let (v, data) = bytes
                .split_first_chunk::<8>()
                .context("Truncated vessel station")?;
            *bytes = data;
            Ok(f64::from_le_bytes(*v))
        };
        let p = V::new(read()?, read()?, read()?);
        let r = read()?;
        ensure!(
            p.norm() < 3000. && r > 0. && r < 40.,
            "Invalid bounds for flow station"
        );
        let d = V::repeat(r + 4.);
        visit(p - d, p + d, |key| {
            result.entry(key).or_default().push(Sphere { o: p, r })
        });
    }
    Ok(result)
}

pub fn hold(mut bytes: &[u8], all: &mut [Branch]) -> Result<()> {
    while !bytes.is_empty() {
        let k = word(&mut bytes)? as usize;
        let n = word(&mut bytes)? as usize;
        ensure!(k > 0 && k < bytes.len(), "Expected a station label");
        let (name, rest) = bytes.split_at(k);
        bytes = rest;
        let name = std::str::from_utf8(name)?;
        let grid = grid(&mut bytes, n)?;
        for o in all
            .iter_mut()
            .filter(|a| a.name.split_once('/').is_some_and(|(part, _)| part == name))
        {
            for face in &o.faces {
                let tri = face.map(|i| o.points[i]);
                let [a, b, c] = tri;
                let mut gap = 4.;
                let mut axis = V::zeros();
                let mut plane = 0.;
                visit(a.inf(&b).inf(&c), a.sup(&b).sup(&c), |key| {
                    if let Some(sites) = grid.get(&key) {
                        for s in sites {
                            let d = (projection(s.o, tri) - s.o).norm() - s.r;
                            if d < gap {
                                gap = d;
                                axis = (projection(s.o, tri) - s.o)
                                    .try_normalize(1e-8)
                                    .unwrap_or_default();
                                plane = s.o.dot(&axis) + s.r + 0.014;
                            }
                        }
                    }
                });
                for &i in face {
                    if gap < 3.99 {
                        o.planes[i].push((axis, (o.points[i].dot(&axis) - plane).max(0.)));
                    }
                }
            }
        }
    }
    Ok(())
}

pub fn clamp(o: &mut Branch, source: &[V]) {
    for (i, (p, origin)) in o.points.iter_mut().zip(source).enumerate() {
        let mut d = *p - origin;
        if d.norm_squared() < 1e-16 {
            continue;
        }
        let limit = o.limits[i];
        if d.norm_squared() > limit * limit {
            d = d.normalize() * limit;
        }
        for _ in 0..5 {
            let mut fits = true;
            for (axis, m) in &o.planes[i] {
                let offset = axis.dot(&d) + m;
                if offset < -0.0001 {
                    d -= axis * offset;
                    fits = false;
                }
            }
            if fits {
                break;
            }
        }
        *p = *origin + d;
    }
}

pub fn blend(o: &mut Branch, source: &[V], count: usize) {
    clamp(o, source);
    let mut shift = vec![V::zeros(); source.len()];
    let mut weights = vec![0.; source.len()];
    for _ in 0..count {
        weights.fill(0.);
        shift.fill(V::zeros());
        for &[a, b, c] in &o.faces {
            for (i, j) in [(a, b), (b, c), (c, a)] {
                if i > j {
                    continue;
                }
                let edge = source[i] - source[j];
                let d = o.points[i] - o.points[j] - edge;
                let s = d.norm_squared();
                if s <= 0.01825 * edge.norm_squared() {
                    continue;
                }
                let target = 0.135 * edge.norm();
                let v = d * (0.49 * (1. - target / s.sqrt()));
                shift[i] -= v;
                shift[j] += v;
                weights[i] += 1.;
                weights[j] += 1.;
            }
        }
        for (i, p) in o.points.iter_mut().enumerate() {
            if weights[i] > 0. {
                *p += shift[i] / weights[i];
            }
        }
        clamp(o, source);
    }
}
