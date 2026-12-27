use super::{Grid, V};
use anyhow::{Result, ensure};
use std::collections::HashMap;

const LINKS: [(usize, usize); 12] = [
    (0, 1),
    (0, 2),
    (0, 4),
    (1, 3),
    (1, 5),
    (2, 3),
    (2, 6),
    (3, 7),
    (4, 5),
    (4, 6),
    (5, 7),
    (6, 7),
];

pub fn extract(grid: &Grid) -> Result<(Vec<V>, Vec<u32>)> {
    let mut cells = HashMap::new();
    let mut points = Vec::new();
    let mut faces = Vec::new();
    let width = grid.width;
    let stride = width * grid.height;
    let axes = [1, width, stride];
    let corner = (0..8)
        .map(|v| V::new((v & 1) as f64, ((v >> 1) & 1) as f64, ((v >> 2) & 1) as f64))
        .collect::<Vec<_>>();
    for y in 0..grid.height - 1 {
        for x in 0..width - 1 {
            let i = x + y * width;
            let rows = [i, i + 1, i + width, i + width + 1].map(|j| &grid.rows[j]);
            let mut lo = grid.depth;
            let mut hi = 0;
            for r in rows {
                if !r.data.is_empty() {
                    lo = lo.min(r.start - 1);
                    hi = hi.max(r.end());
                }
            }
            for z in lo..hi {
                let key = (i + z * stride) as u32;
                let v: [u8; 8] = std::array::from_fn(|j| rows[j % 4].at(z + j / 4));
                let inner = v[0] >= 128;
                if v.iter().all(|&l| (l >= 128) == inner) {
                    continue;
                }
                let mut center = V::zeros();
                let mut edges = 0;
                for (a, b) in LINKS {
                    if (v[a] >= 128) == (v[b] >= 128) {
                        continue;
                    }
                    let t = (127.5 - f64::from(v[a])) / (f64::from(v[b]) - f64::from(v[a]));
                    center += corner[a].lerp(&corner[b], t.clamp(0.19, 0.81));
                    edges += 1;
                }
                let origin = V::new(x as f64, y as f64, z as f64);
                let point = grid.origin + (origin + center / (edges as f64)) * grid.pitch;
                cells.insert(key, points.len() as u32);
                points.push(point);
                for axis in 0..3 {
                    if (v[1 << axis] >= 128) != inner {
                        faces.push((key, axis, inner));
                    }
                }
            }
        }
    }
    let mut indices = Vec::with_capacity(faces.len() * 6);
    for (k, axis, inside) in faces {
        let a = axes[(axis + 1) % 3] as u32;
        let b = axes[(axis + 2) % 3] as u32;
        let mut ring = [k - a - b, k - b, k, k - a].map(|key| cells[&key]);
        if !inside {
            ring.swap(1, 3);
        }
        let [i, j, l, m] = ring;
        let length = |a: u32, b: u32| (points[a as usize] - points[b as usize]).norm_squared();
        if length(i, l) < length(j, m) {
            indices.extend([i, j, l, l, m, i]);
        } else {
            indices.extend([i, j, m, j, l, m]);
        }
    }
    ensure!(!points.is_empty() && !indices.is_empty());
    Ok((points, indices))
}
