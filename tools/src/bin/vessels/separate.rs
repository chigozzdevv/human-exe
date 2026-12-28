use crate::mesh::{Branch, Face, V};

struct Force {
    origin: V,
    shift: V,
    strength: f64,
    radius: f64,
}

fn sample(a: &Branch, b: &Branch, hits: &[Face], direction: f64, forces: &mut Vec<Force>) {
    let mut measure = |p: V| {
        let Some(hit) = b.hull.nearest(p, 100.) else {
            return;
        };
        let d = hit.distance.abs();
        if d < 1e-8 {
            return;
        }
        let sign = if b.hull.contains(p) { 1. } else { -1. };
        if sign < 0. && d >= 0.14 {
            return;
        }
        let depth = 0.16 + sign * d;
        let shift = (hit.point - p) * (direction * sign * depth / d);
        forces.push(Force {
            origin: (p + hit.point) * 0.5,
            shift,
            strength: depth * depth,
            radius: 2.96 + depth * 3.62,
        });
    };
    let mut seen = vec![false; a.points.len()];
    for f in hits {
        for &i in f {
            if !seen[i] {
                measure(a.points[i]);
                seen[i] = true;
            }
        }
    }
    for f in hits {
        let [x, y, z] = f.map(|i| a.points[i]);
        let longest = (x - y).norm().max((x - z).norm()).max((y - z).norm());
        let n = ((longest / 0.427).ceil() as usize).clamp(2, 48);
        for i in 0..n {
            for j in 0..=n - i {
                if i == 0 && (j == 0 || j == n) {
                    continue;
                }
                measure(
                    x * (1. - (i + j) as f64 / n as f64)
                        + y * (i as f64 / n as f64)
                        + z * (j as f64 / n as f64),
                );
            }
        }
    }
}

fn displace(o: &mut Branch, forces: &[Force], weight: f64) {
    if weight == 0. || forces.is_empty() {
        return;
    }
    let mut lo = V::repeat(f64::INFINITY);
    let mut hi = -lo;
    for f in forces {
        let r = V::repeat(f.radius);
        lo = lo.inf(&(f.origin - r));
        hi = hi.sup(&(f.origin + r));
    }
    for p in &mut o.points {
        if (0..3).any(|k| p[k] < lo[k] || p[k] > hi[k]) {
            continue;
        }
        let mut sum = 0.31;
        let mut force = V::zeros();
        let mut peak = 0_f64;
        for f in forces {
            let u = 1. - (*p - f.origin).norm_squared() / f.radius.powi(2);
            if u <= 0. {
                continue;
            }
            let w = f.strength * u.powi(3);
            force += f.shift * w;
            sum += w;
            peak = peak.max(u);
        }
        let d = force * (weight * 0.99 * peak / sum);
        *p += d * (0.428 / d.norm().max(0.428));
    }
    o.refresh();
}

pub fn move_pair(a: &mut Branch, b: &mut Branch, pressure: bool) -> usize {
    let x = a.hits(b);
    if x.is_empty() {
        return 0;
    }
    let y = b.hits(a);
    let hepatic = |p: &Branch| p.liver.is_some();
    let fixed = |p: &Branch| p.anchored();
    let weight = if fixed(a) || hepatic(a) && !hepatic(b) {
        0.
    } else if fixed(b) || hepatic(b) && !hepatic(a) {
        1.
    } else if a.liver == Some(crate::mesh::Inlet::Portal) {
        0.175
    } else if b.liver == Some(crate::mesh::Inlet::Portal) {
        0.825
    } else if a.trunk {
        0.29
    } else if b.trunk {
        0.71
    } else {
        0.5
    };
    if !pressure && (!hepatic(a) || !hepatic(b)) {
        crate::steer::respond(a, b, &x, &y, weight);
        return x.len() + y.len();
    }
    let mut forces = vec![];
    sample(a, b, &x, 1., &mut forces);
    sample(b, a, &y, -1., &mut forces);
    if forces.is_empty() {
        crate::steer::respond(a, b, &x, &y, weight);
        return x.len() + y.len();
    }
    displace(a, &forces, weight);
    displace(b, &forces, weight - 1.);
    x.len() + y.len()
}
