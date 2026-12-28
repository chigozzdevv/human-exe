use crate::{
    mesh::{Branch, V},
    protect::clamp,
};

pub fn area(o: &Branch, points: &[V]) -> f64 {
    o.faces
        .iter()
        .map(|f| {
            let [p, q, r] = f.map(|i| points[i]);
            (q - p).cross(&(r - p)).norm() * 0.5
        })
        .sum()
}

fn relax(o: &mut Branch, source: &[V], near: &[&Branch], volume: Option<f64>) {
    let start = o.points.clone();
    let nominal = area(o, source);
    let mut excess = (area(o, &start) - nominal).abs();
    let mut best = start.clone();
    let folds = o.hits(o).len();
    let mut pressure = vec![V::zeros(); source.len()];
    let mut gradient = pressure.clone();
    let mut count = vec![0_f64; source.len()];
    let mut freed = vec![1_f64; source.len()];
    for _ in 0..40 {
        freed.fill(1.);
        gradient.fill(V::zeros());
        count.fill(0.);
        pressure.fill(V::zeros());
        for f in &o.faces {
            let tri = f.map(|i| o.points[i]);
            let [a, b, c] = tri;
            let g = (b - a).cross(&(c - a)) / 6.;
            let mut gap = 0.12_f64;
            for p in near {
                p.hull.neighbors(tri, 0.12, |h| gap = gap.min(h.distance));
            }
            let [i, j, k] = *f;
            for (u, v) in [(i, j), (j, k), (k, i)] {
                pressure[u] += g;
                freed[u] = freed[u].min(((gap - 0.002) / 0.118).max(0.));
                let d = o.points[v] - o.points[u];
                let e = source[v] - source[u];
                let extension = 1. - e.norm() / d.norm().max(1e-9);
                let shift = (d * extension * 0.81 + (d - e) * 0.19) * 0.37;
                gradient[u] += shift;
                gradient[v] -= shift;
                count[u] += 1.;
                count[v] += 1.;
            }
        }
        let mut norm = 0.;
        let mut correction = volume.map_or(0., |v| v - o.volume(&o.points));
        for (i, g) in gradient.iter_mut().enumerate() {
            *g /= count[i].max(1_f64);
            norm += pressure[i].norm_squared() * freed[i];
            correction -= g.dot(&pressure[i]) * freed[i];
        }
        let multiplier = if volume.is_some() {
            correction / norm.max(1e-12)
        } else {
            0.
        };
        for (i, q) in o.points.iter_mut().enumerate() {
            let shift = gradient[i] + pressure[i] * multiplier;
            *q += shift * (freed[i] * (0.067 / shift.norm()).min(1.));
            let delta = *q - start[i];
            if delta.norm_squared() > 0.52 * 0.52 {
                *q = start[i] + delta.normalize() * 0.52;
            }
        }
        clamp(o, source);
        o.quantize();
        if near.iter().any(|b| o.overlaps(b) && !o.hits(b).is_empty()) {
            break;
        }
        let updated = (area(o, &o.points) - nominal).abs();
        if updated < excess
            && volume.is_none_or(|v| (o.volume(&o.points) - v).abs() < v.abs().max(0.25) * 0.01)
            && o.hits(o).len() <= folds
        {
            excess = updated;
            best.clone_from(&o.points);
            if updated < nominal * 0.045 {
                break;
            }
        }
    }
    o.points = best;
    o.refresh();
}

pub fn smooth(all: &mut [Branch], source: &[Vec<V>], target: &[Option<f64>]) {
    for i in 0..all.len() {
        let (left, right) = all.split_at_mut(i);
        let (o, rest) = right.split_first_mut().unwrap();
        if o.protected() || o.trunk {
            continue;
        }
        let a = area(o, &source[i]);
        if (area(o, &o.points) - a).abs() <= 0.087 * a {
            continue;
        }
        let near = left
            .iter()
            .chain(rest.iter())
            .filter(|b| {
                b.circuit != o.circuit
                    && (0..3).all(|k| b.min[k] < o.max[k] + 0.68 && b.max[k] > o.min[k] - 0.68)
            })
            .collect::<Vec<_>>();
        relax(o, &source[i], &near, target[i]);
    }
}
