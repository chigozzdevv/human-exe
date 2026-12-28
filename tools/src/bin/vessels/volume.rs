use crate::mesh::{Branch, V};
use std::collections::BTreeMap;

pub fn sealed(o: &Branch) -> bool {
    let mut edges = BTreeMap::<(usize, usize), i32>::new();
    for &[a, b, c] in &o.faces {
        for (i, j) in [(a, b), (b, c), (c, a)] {
            *edges.entry((i.min(j), i.max(j))).or_default() += if i < j { 1 } else { -1 };
        }
    }
    edges.values().all(|v| *v == 0)
}

pub fn restore(o: &mut Branch, source: &[V], volume: f64) {
    if volume.abs() < 1e-3 {
        return;
    }
    let mut gradient = vec![V::zeros(); o.points.len()];
    let mut shift = gradient.clone();
    for _ in 0..4 {
        let error = volume - o.volume(&o.points);
        if error.abs() < 0.0004 * volume.abs() {
            return;
        }
        gradient.fill(V::zeros());
        for f in &o.faces {
            let [a, b, c] = f.map(|i| o.points[i]);
            let normal = (b - a).cross(&(c - a)) / 6.;
            for &i in f {
                gradient[i] += normal;
            }
        }
        let mut total = 0.;
        for i in 0..o.points.len() {
            let travel = (o.points[i] - source[i]).norm();
            let weight = (travel / 0.18).min(1.);
            let n = gradient[i].try_normalize(1e-8).unwrap_or_default();
            shift[i] = n * weight;
            total += gradient[i].dot(&shift[i]);
        }
        if total < 1e-10 {
            break;
        }
        let d = (error / total).clamp(-0.056, 0.056);
        for (v, q) in o.points.iter_mut().zip(&shift) {
            *v += q * d;
        }
    }
}

// Distribute the remaining volume error over free faces without pressing on the other circulation.
pub fn rebalance(all: &mut [Branch], source: &[Vec<V>], target: &[Option<f64>]) {
    for (i, value) in target.iter().enumerate() {
        let Some(v) = *value else {
            continue;
        };
        let d = v.abs().max(0.25);
        if (all[i].volume(&all[i].points) - v).abs() < d * 0.01 {
            continue;
        }
        let (prev, t) = all.split_at_mut(i);
        let (o, rest) = t.split_first_mut().unwrap();
        let pad = V::repeat(0.43);
        let near = prev
            .iter()
            .chain(rest.iter())
            .filter(|r| {
                r.circuit != o.circuit
                    && (0..3)
                        .all(|k| r.min[k] <= o.max[k] + pad[k] && r.max[k] >= o.min[k] - pad[k])
            })
            .collect::<Vec<_>>();
        let base = o.points.clone();
        let mut weights = vec![1_f64; base.len()];
        for &f in &o.faces {
            let tri = f.map(|j| base[j]);
            let mut gap = 0.42_f64;
            for b in &near {
                b.hull.neighbors(tri, 0.42, |c| gap = gap.min(c.distance));
            }
            for j in f {
                weights[j] = weights[j].min(((gap - 0.03) / 0.39).max(0.));
            }
        }
        let mut grad = vec![V::zeros(); base.len()];
        let mut backup = base.clone();
        for _ in 0..14 {
            let e = v - o.volume(&o.points);
            if e.abs() < 0.0009 * d {
                break;
            }
            grad.fill(V::zeros());
            for &f in &o.faces {
                let [a, b, c] = f.map(|j| o.points[j]);
                let normal = (b - a).cross(&(c - a)) / 6.;
                for j in f {
                    grad[j] += normal;
                }
            }
            let norm = grad
                .iter()
                .zip(&weights)
                .map(|(g, w)| g.norm() * w)
                .sum::<f64>();
            if norm < 1e-8 {
                break;
            }
            let amount = (e / norm).clamp(-0.039, 0.039);
            backup.clone_from(&o.points);
            for (j, g) in grad.iter().enumerate() {
                if let Some(n) = g.try_normalize(1e-8) {
                    o.points[j] += n * (amount * weights[j]);
                }
            }
            crate::protect::clamp(o, &source[i]);
            for j in 0..o.points.len() {
                let delta = o.points[j] - base[j];
                let limit = 0.216 * weights[j];
                if delta.norm_squared() > limit * limit {
                    o.points[j] = base[j] + delta.normalize() * limit;
                }
            }
            if (v - o.volume(&o.points)).abs() >= e.abs() {
                o.points = backup;
                break;
            }
        }
        o.quantize();
    }
}
