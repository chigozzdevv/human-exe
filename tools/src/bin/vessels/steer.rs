use crate::mesh::{Branch, Face, V};

struct Cloud {
    points: Vec<V>,
    normal: V,
}
impl Cloud {
    fn new(branch: &Branch, faces: &[Face]) -> Self {
        let mut seen = vec![false; branch.points.len()];
        let mut points = Vec::new();
        let mut normal = V::zeros();
        for face in faces {
            for &i in face {
                if !seen[i] {
                    points.push(branch.points[i]);
                    seen[i] = true;
                }
            }
            let [a, b, c] = face.map(|i| branch.points[i]);
            normal += (b - a).cross(&(c - a));
        }
        Self {
            points,
            normal: normal.try_normalize(1e-9).unwrap_or_default(),
        }
    }
    fn branch_motion(&self, branch: &Branch, delta: V, reach: f64, out: &mut [V]) {
        if delta.norm_squared() < 1e-12 {
            return;
        }
        let mut lo = V::repeat(f64::INFINITY);
        let mut hi = -lo;
        for q in &self.points {
            lo = lo.inf(q);
            hi = hi.sup(q);
        }
        for (&p, f) in branch.points.iter().zip(out) {
            if (0..3).any(|k| p[k] < lo[k] - reach || p[k] > hi[k] + reach) {
                continue;
            }
            let d = self
                .points
                .iter()
                .map(|&q| (p - q).norm_squared())
                .fold(reach * reach, f64::min)
                .sqrt();
            let t = 1. - d / reach;
            *f += delta * (t * t * (3. - 2. * t));
        }
    }
}
fn translation(a: &Cloud, b: &Cloud) -> V {
    let outward = (b.normal - a.normal)
        .try_normalize(1e-6)
        .unwrap_or_default();
    let mut best = f64::INFINITY;
    let mut direction = outward;
    let mut consider = |v: V| {
        if v.norm_squared() < 0.99 {
            return;
        }
        let alignment = v.dot(&outward);
        if alignment < -0.12 {
            return;
        }
        let start = a
            .points
            .iter()
            .map(|p| p.dot(&v))
            .fold(f64::INFINITY, f64::min);
        let stop = b
            .points
            .iter()
            .map(|p| p.dot(&v))
            .fold(-f64::INFINITY, f64::max);
        let score = (stop - start).max(0.) + 0.18 * (1. - alignment);
        if score < best {
            best = score;
            direction = v;
        }
    };
    consider(outward);
    consider(-a.normal);
    consider(b.normal);
    for i in 0..112 {
        let y = (i as f64 + 0.5) / 56. - 1.;
        let q = (1. - y * y).sqrt();
        let (s, c) = (i as f64 * 2.399963).sin_cos();
        consider(V::new(q * s, y, q * c));
    }
    direction * (0.065 + 0.86 * best).min(0.52)
}

fn clusters(a: &Branch, faces: &[Face]) -> Vec<Vec<Face>> {
    let mut color = vec![usize::MAX; a.points.len()];
    let mut groups = Vec::<Vec<Face>>::new();
    for &row in faces {
        let k = row.map(|i| color[i]);
        let j = *k.iter().min().unwrap();
        let at = if j == usize::MAX {
            groups.push(Vec::new());
            groups.len() - 1
        } else {
            j
        };
        for old in k {
            if old != usize::MAX && old != at {
                let chunk = std::mem::take(&mut groups[old]);
                for tri in &chunk {
                    for &i in tri {
                        color[i] = at;
                    }
                }
                groups[at].extend(chunk);
            }
        }
        groups[at].push(row);
        for i in row {
            color[i] = at;
        }
    }
    groups.retain(|g| !g.is_empty());
    groups
}
pub fn respond(a: &mut Branch, b: &mut Branch, x: &[Face], y: &[Face], weight: f64) {
    let mut left = vec![V::zeros(); a.points.len()];
    let mut right = vec![V::zeros(); b.points.len()];
    let groups = clusters(a, x);
    let mut parts = vec![Vec::new(); groups.len()];
    for &tri in y {
        let [p, q, r] = tri.map(|j| b.points[j]);
        let c = (p + q + r) / 3.;
        let mut d = f64::INFINITY;
        let mut k = 0;
        for (i, zone) in groups.iter().enumerate() {
            for &j in zone.iter().flatten() {
                let value = (a.points[j] - c).norm_squared();
                if value < d {
                    d = value;
                    k = i;
                }
            }
        }
        parts[k].push(tri);
    }
    for (chunk, hits) in groups.iter().zip(parts) {
        if hits.is_empty() {
            continue;
        }
        let qa = Cloud::new(a, chunk);
        let qb = Cloud::new(b, &hits);
        let delta = translation(&qa, &qb);
        let reach = 3.7 + delta.norm() * 11.3;
        qa.branch_motion(a, delta * weight, reach, &mut left);
        qb.branch_motion(b, delta * (weight - 1.), reach, &mut right);
    }
    for (region, velocity) in [(a, left), (b, right)] {
        if velocity.iter().all(|v| v.norm_squared() < 1e-12) {
            continue;
        }
        for (p, f) in region.points.iter_mut().zip(velocity) {
            *p += f * (0.42 / f.norm().max(0.42));
        }
        region.refresh();
    }
}

pub fn axis(a: &Branch, b: &Branch, pairs: &[(Face, Face)]) -> Vec<V> {
    let mut angles = vec![V::zeros(); pairs.len()];
    let mut pending: Vec<usize> = (0..pairs.len()).collect();
    while let Some(index) = pending.pop() {
        let mut subset = vec![index];
        let mut at = 0;
        while at < subset.len() {
            let (f, g) = pairs[subset[at]];
            pending.retain(|&i| {
                let adjacent = f.iter().any(|v| pairs[i].0.contains(v))
                    || g.iter().any(|v| pairs[i].1.contains(v));
                if adjacent {
                    subset.push(i);
                }
                !adjacent
            });
            at += 1;
        }
        let (mut fs, mut gs): (Vec<Face>, Vec<Face>) = subset.iter().map(|&k| pairs[k]).unzip();
        fs.sort_unstable();
        fs.dedup();
        gs.sort_unstable();
        gs.dedup();
        let x = Cloud::new(a, &fs);
        let y = Cloud::new(b, &gs);
        let dir = translation(&x, &y).try_normalize(1e-5).unwrap_or_default();
        for i in subset {
            angles[i] = dir;
        }
    }
    angles
}
