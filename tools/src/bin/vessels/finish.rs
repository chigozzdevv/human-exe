use crate::{
    mesh::{Branch, Face, V},
    protect, volume,
};
use human_tools::contact::{divider, overlap};
use std::collections::{BTreeMap, BTreeSet};

#[derive(PartialEq, Eq, PartialOrd, Ord, Clone, Copy)]
struct Region {
    i: usize,
    f: Face,
}
struct Limit {
    a: Region,
    b: Region,
    n: V,
    gap: f64,
    weight: f64,
}
impl Limit {
    fn solve(&self, branches: &mut [Branch]) {
        let plane = |region: Region| region.f.map(|i| branches[region.i].points[i].dot(&self.n));
        let left = plane(self.a);
        let right = plane(self.b);
        let min = left.into_iter().fold(f64::INFINITY, f64::min);
        let max = right.into_iter().fold(-f64::INFINITY, f64::max);
        let depth = max - min + self.gap;
        if depth <= 0. {
            return;
        }
        let step = depth * self.weight;
        let low = min + step;
        let high = low - self.gap;
        if self.weight > 0. {
            for (x, k) in left.into_iter().zip(self.a.f) {
                if x < low {
                    branches[self.a.i].points[k] += self.n * (low - x).min(0.123);
                }
            }
        }
        if self.weight < 1. {
            for (x, k) in right.into_iter().zip(self.b.f) {
                if x > high {
                    branches[self.b.i].points[k] -= self.n * (x - high).min(0.123);
                }
            }
        }
    }
}
struct Solver {
    limits: Vec<Limit>,
    keys: BTreeSet<(Region, Region)>,
    changes: Vec<bool>,
    folds: usize,
    crossing: usize,
    tight: bool,
}
impl Solver {
    fn inspect(&mut self, all: &[Branch], orig: &[Vec<V>], i: usize, j: usize) {
        let (a, b) = (&all[i], &all[j]);
        let mut indices = BTreeMap::new();
        let key = |v: V| [v.x.to_bits(), v.y.to_bits(), v.z.to_bits()];
        let mut hits = Vec::new();
        for &f in &a.faces {
            let left = f.map(|k| a.points[k]);
            b.hull.intersecting(left, |right| {
                if indices.is_empty() {
                    for (k, p) in b.points.iter().enumerate() {
                        indices.insert(key(*p), k);
                    }
                }
                let g = right.map(|p| indices[&key(p)]);
                if i == j && f >= g {
                    return false;
                }
                let x = f.map(|at| orig[i][at]);
                let y = g.map(|at| orig[j][at]);
                if i == j && overlap(x, y) {
                    return false;
                }
                self.changes[i] = true;
                self.changes[j] = true;
                if i == j {
                    self.folds += 1;
                } else {
                    self.crossing += 1;
                }
                let u = Region { i, f };
                let v = Region { i: j, f: g };
                hits.push((u, v));
                false
            });
        }
        let weight = if a.protected() {
            0.
        } else if b.protected() {
            1.
        } else {
            0.5
        };
        let axes = if i == j {
            vec![]
        } else {
            crate::steer::axis(
                a,
                b,
                &hits.iter().map(|(u, v)| (u.f, v.f)).collect::<Vec<_>>(),
            )
        };
        for (k, (u, v)) in hits.into_iter().enumerate() {
            if !self.keys.insert((u, v)) {
                continue;
            }
            let x = u.f.map(|k| orig[i][k]);
            let y = v.f.map(|k| orig[j][k]);
            let gap;
            let axis = if i == j {
                let Some(hit) = divider(x, y) else { continue };
                gap = if self.tight {
                    0.00085
                } else {
                    (hit.distance * 0.5).clamp(0.00059, 0.018)
                };
                if self.tight {
                    divider(u.f.map(|q| a.points[q]), v.f.map(|q| b.points[q]))
                        .map_or(hit.normal, |s| s.normal)
                } else {
                    hit.normal
                }
            } else {
                gap = if self.tight { 0.0018 } else { 0.022 };
                let mut axis = axes[k];
                for prior in &self.limits {
                    if prior.a.i == i
                        && prior.b.i == j
                        && (prior.a.f.iter().any(|q| u.f.contains(q))
                            || prior.b.f.iter().any(|q| v.f.contains(q)))
                    {
                        axis = prior.n;
                        break;
                    }
                }
                if self.tight
                    && let Some(s) = divider(u.f.map(|q| a.points[q]), v.f.map(|q| b.points[q]))
                    && s.distance > -0.18
                {
                    axis = s.normal;
                }
                axis
            };
            self.limits.push(Limit {
                a: u,
                b: v,
                n: axis,
                gap,
                weight,
            });
        }
    }
}
pub fn finish(all: &mut [Branch], orig: &[Vec<V>], target: &[Option<f64>], tight: bool) {
    let mut dirty = vec![true; all.len()];
    let mut solver = Solver {
        limits: Vec::new(),
        changes: dirty.clone(),
        keys: BTreeSet::new(),
        folds: 0,
        crossing: 0,
        tight,
    };
    // The last pass resolves submillimeter gaps after conversion to the exported precision.
    for pass in 0..if tight { 94 } else { 67 } {
        if pass % 2 == 0 || tight {
            solver.keys.retain(|(a, b)| a.i == b.i);
            solver.limits.retain(|l| l.a.i == l.b.i);
        }
        solver.changes.fill(false);
        solver.folds = 0;
        solver.crossing = 0;
        for (i, a) in all.iter().enumerate() {
            if dirty[i] && !a.protected() && a.points != orig[i] {
                solver.inspect(all, orig, i, i);
            }
            for (j, b) in all.iter().enumerate().skip(i + 1) {
                if !dirty[i] && !dirty[j]
                    || a.circuit == b.circuit
                    || !a.overlaps(b)
                    || a.protected() && b.protected()
                {
                    continue;
                }
                if a.faces.len() < b.faces.len() {
                    solver.inspect(all, orig, i, j);
                } else {
                    solver.inspect(all, orig, j, i);
                }
            }
        }
        if solver.folds + solver.crossing == 0 {
            break;
        }
        let mut next = solver.changes.clone();
        for l in &solver.limits {
            if solver.changes[l.a.i] || solver.changes[l.b.i] {
                next[l.a.i] = true;
                next[l.b.i] = true;
            }
        }
        for k in 0..10 {
            for l in &solver.limits {
                if (solver.changes[l.a.i] || solver.changes[l.b.i]) && l.a.i != l.b.i {
                    l.solve(all);
                }
            }
            for l in &solver.limits {
                if solver.changes[l.a.i] && l.a.i == l.b.i {
                    l.solve(all);
                }
            }
            for (i, o) in all.iter_mut().enumerate() {
                if next[i] && !o.protected() {
                    if (k < 3 || k == 6) && !tight && pass < 13 {
                        protect::blend(o, &orig[i], 1);
                    } else {
                        protect::clamp(o, &orig[i]);
                    }
                    if !tight
                        && pass < 16
                        && k == 3
                        && let Some(v) = target[i]
                    {
                        volume::restore(o, &orig[i], v);
                        protect::clamp(o, &orig[i]);
                    }
                }
            }
        }
        for (i, o) in all.iter_mut().enumerate() {
            if next[i] && !o.protected() {
                o.refresh();
            }
        }
        dirty = next;
    }
}
