use crate::contact::{Target, Wall};
use crate::mesh::{Tract, V};
use crate::relax::minimize;
use anyhow::{Result, ensure};

const START: usize = 241;
const COUNT: usize = START + 133;

fn small(i: usize) -> bool {
    i < START
}
fn end(i: usize) -> bool {
    matches!(i, 0 | 240 | START) || i == COUNT - 1
}
fn hinge(i: usize) -> bool {
    matches!(i, 0 | 111 | 240 | START)
}

struct Rod {
    female: bool,
    base: Vec<V>,
    radii: Vec<f64>,
    length: Vec<f64>,
    bind: Vec<f64>,
    normals: Vec<V>,
}

fn ease(v: f64, lower: f64, upper: f64) -> f64 {
    let a = ((v - lower) / (upper - lower)).clamp(0.0, 1.0);
    a * a * (3.0 - 2.0 * a)
}

fn source(g: &Tract) -> Result<Rod> {
    let mut base = vec![];
    let mut radii = vec![];
    let f = g.female;
    for i in 0..COUNT {
        let (index, width) = if small(i) {
            (700 + 24 * i, 12)
        } else if i == START {
            (7025, 30)
        } else {
            (7284 + (i - START - 1) * 63, 30)
        };
        let c = g.vertices[index..index + width].iter().sum::<V>() / width as f64;
        let r = g.vertices[index + width..index + 2 * width]
            .iter()
            .map(|v| (v - c).norm())
            .fold(0.0, f64::max);
        base.push(c);
        radii.push(r);
    }
    if !f {
        let guide = [
            (0, base[0]),
            (1, V::new(-33.4, 1136.0, 32.6)),
            (3, V::new(-47.0, 1134.0, 21.0)),
            (6, V::new(-58.0, 1108.0, 16.0)),
            (9, V::new(-47.0, 1081.0, 15.0)),
            (12, V::new(-25.0, 1064.0, 25.0)),
            (14, V::new(-11.0, 1055.5, 33.5)),
            (17, V::new(13.0, 1055.0, 34.8)),
            (20, V::new(38.0, 1063.0, 30.0)),
            (23, base[23]),
        ];
        for window in guide.windows(2) {
            let (start, p) = window[0];
            let (end, q) = window[1];
            for (i, x) in base.iter_mut().enumerate().take(end).skip(start) {
                *x = p.lerp(&q, (i - start) as f64 / (end - start) as f64);
            }
        }
    }
    // The transverse colon passes in front of the small bowel between the two flexures.
    for (i, p) in base.iter_mut().enumerate().skip(START + 1) {
        let u = (i - START) as f64;
        let arch = ease(u, 22., 47.) * (1. - ease(u, 55., 78.));
        let left = ease(u, 53., 72.) * (1. - ease(u, 82., 106.));
        let right = ease(u, 4., 19.) * (1. - ease(u, 32., 48.));
        p.y += 12. * left - 18. * arch;
        p.z += 15. * arch + 6. * right;
        p.x += 12. * left - 10. * right;
    }
    for (i, p) in base.iter_mut().enumerate().skip(355) {
        let u = ease(i as f64, 355.0, 368.0);
        p.y += if f { u * 6.0 } else { u * 21.0 };
        p.z -= u * 7.0
    }
    let mut normals = vec![V::zeros(); COUNT];
    for i in 0..COUNT {
        let first = if small(i) { 0 } else { START };
        let last = if small(i) { 240 } else { COUNT - 1 };
        normals[i] = (base[last.min(i + 1)] - base[first.max(i.saturating_sub(1))]).normalize()
    }
    normals[0] = if f {
        V::new(-0.55, 0.03, -0.83)
    } else {
        V::new(-0.64, 0.26, -0.75)
    }
    .normalize();
    for (i, start, n) in [(240, 6460, 12), (START, 7025, 30)] {
        let ring = &g.vertices[start..start + n];
        let mut normal = V::zeros();
        for j in 0..n {
            normal += (ring[j] - base[i]).cross(&(ring[(j + 1) % n] - base[i]));
        }
        normals[i] = normal.normalize();
    }
    let join = if f {
        V::new(-31.0, 995.0, 37.0)
    } else {
        V::new(-35.03, 1012.025, 43.0)
    };
    let at = 111;
    let outward = (base[at] - join).normalize();
    let t = normals[at];
    normals[at] = (t - outward * t.dot(&outward)).normalize();
    let r = if f { 5.0 } else { 5.8 };
    base[at] = join + outward * (r + 1.05);
    let inlet = radii[0];
    for (i, radius) in radii.iter_mut().enumerate() {
        if i == at {
            *radius = r;
            continue;
        }
        if hinge(i) {
            continue;
        }
        if small(i) {
            let taper = ease(i as f64, 23., (START - 1) as f64);
            let target = inlet * (1.26 - 0.26 * taper);
            *radius = 0.17 * *radius + 0.83 * target;
        } else {
            let taper = ease((i - START) as f64, 10., 130.);
            *radius = 0.55 * *radius + 0.45 * inlet * (2.65 - 0.5 * taper);
        }
    }
    let mut atlas: serde_json::Value =
        serde_json::from_str(include_str!("../../../../data/parameters/intestine.json"))?;
    let key = if f { "female" } else { "male" };
    let path: Vec<[f64; 3]> = serde_json::from_value(atlas[key]["points"].take())?;
    ensure!(path.len() == 217, "Incomplete intestinal guide");
    for (i, xyz) in (18..235).zip(path) {
        if i != at {
            let p = V::from(xyz);
            ensure!(p.iter().all(|x| x.is_finite()), "Invalid intestinal guide");
            base[i] = p.lerp(&base[i], ease(i as f64, 220., 235.));
        }
    }
    let arc = atlas[key]["arcMm"]
        .as_f64()
        .ok_or_else(|| anyhow::anyhow!("Missing reference length"))?;
    let mut length = vec![0.0];
    for i in 1..COUNT {
        let d = (base[i] - base[i - 1]).norm();
        let min = if small(i) {
            if f { 4.25 } else { 4.9 }
        } else if f {
            3.28
        } else {
            3.82
        };
        let arch = ease(i as f64, 246., 259.) * (1. - ease(i as f64, 344., 364.));
        length.push(if i == START {
            0.0
        } else {
            d.max(min) * (1. + 0.31 * arch)
        })
    }
    // Preserve the specimen's centreline length without pulling on the pylorus, portal site or valve.
    let mobile = |i: usize| {
        let x = i as f64;
        ease(x, 18., 30.) * ease((x - 111.).abs(), 2., 10.) * (1. - ease(x, 218., 237.))
    };
    let free: f64 = (1..START).map(|i| mobile(i) * length[i]).sum();
    let change = (arc - length[..START].iter().sum::<f64>()) / free;
    for (i, d) in length.iter_mut().enumerate().take(START) {
        *d *= 1. + change * mobile(i);
    }
    let mut bind = vec![0.0];
    for (i, &d) in length.iter().enumerate().skip(1) {
        bind.push(if i == START { 0.0 } else { bind[i - 1] + d })
    }
    Ok(Rod {
        female: f,
        base,
        radii,
        length,
        bind,
        normals,
    })
}

struct Limit {
    i: usize,
    j: usize,
    t: f64,
    n: V,
    d: f64,
}

fn collision(q: &[V], walls: &[&Target], reservoir: &Wall) -> Vec<Limit> {
    let mut result = vec![];
    for i in 0..COUNT {
        let last = if i == 240 || i == 373 { i } else { i + 1 };
        let parts = if last == i {
            1
        } else if small(i) {
            3
        } else {
            2
        };
        for sample in 0..parts {
            if sample == 0 && hinge(i) {
                continue;
            }
            let t = sample as f64 / parts as f64;
            let p = q[i].lerp(&q[last], t);
            let r = q[i + COUNT].x * (1.0 - t) + q[last + COUNT].x * t;
            let margin = if small(i) { 1.13 } else { 1.42 };
            let range = r.max(2.0) + 4.2;
            let mut apply = |tree: &Wall, space: f64, directed: bool| {
                if let Some(hit) = tree.nearest(p, range) {
                    let n = if directed || hit.distance >= 0.0 {
                        hit.normal
                    } else {
                        -hit.normal
                    };
                    result.push(Limit {
                        i,
                        j: last,
                        t,
                        n,
                        d: n.dot(&hit.point) + space,
                    });
                }
            };
            for wall in walls {
                if wall.part == "blood" && ((110..=111).contains(&i) || (i == 112 && sample == 0)) {
                    continue;
                }
                if wall.part == "caecum" && i > 235 && i < 250 {
                    continue;
                }
                let offset = match wall.part.as_str() {
                    "blood" => 1.08,
                    name if name.starts_with("nerve_") => 0.88,
                    "skin" => 2.7,
                    _ => 0.0,
                };
                apply(&wall.tree, margin + offset, false);
            }
            if i >= 3 {
                apply(reservoir, margin + 1.24, true)
            }
        }
    }
    result
}

fn pairs(rod: &Rod, q: &[V]) -> Vec<(usize, usize)> {
    let mut near = vec![];
    for i in 0..COUNT {
        for j in i + 1..COUNT {
            if small(i) == small(j) {
                if rod.bind[j] - rod.bind[i + 1] < 1.31 * (rod.radii[i] + rod.radii[j]) {
                    continue;
                }
            } else if i > 234 && j < START + 5 {
                continue;
            }
            let reach = q[i + COUNT].x + q[j + COUNT].x + 8.5;
            if (q[i] - q[j]).norm_squared() < reach * reach {
                near.push((i, j))
            }
        }
    }
    near
}

fn spans(a: V, b: V, c: V, d: V) -> (f64, f64) {
    let ab = b - a;
    let cd = d - c;
    let aa = ab.norm_squared();
    let bb = cd.norm_squared();
    let cross = ab.dot(&cd);
    let u = (a - c).dot(&ab);
    let v = (a - c).dot(&cd);
    let det = (aa * bb - cross * cross).max(1e-8);
    let ta = ((cross * v - bb * u) / det).clamp(0.0, 1.0);
    let tb = ((cross * ta + v) / bb).clamp(0.0, 1.0);
    (((cross * tb - u) / aa).clamp(0.0, 1.0), tb)
}

fn compress(g: &mut [V], p: &[V], i: usize, j: usize, target: f64, strength: f64) -> f64 {
    let a = if i == 240 || i == 373 { i } else { i + 1 };
    let b = if j == 240 || j == 373 { j } else { j + 1 };
    let (x, y) = if i != a && j != b {
        spans(p[i], p[a], p[j], p[b])
    } else {
        (0.0, 0.0)
    };
    let delta = p[i].lerp(&p[a], x) - p[j].lerp(&p[b], y);
    let d = delta.norm().max(0.0001);
    let ra = p[COUNT + i].x * (1.0 - x) + p[COUNT + a].x * x;
    let rb = p[COUNT + j].x * (1.0 - y) + p[COUNT + b].x * y;
    let depth = target + ra + rb - d;
    if depth <= 0.0 {
        return 0.0;
    }
    let force = strength * depth;
    let n = delta * (force / d);
    for (id, weight, sign) in [
        (i, 1.0 - x, -1.0),
        (a, x, -1.0),
        (j, 1.0 - y, 1.0),
        (b, y, 1.0),
    ] {
        g[id] += n * (weight * sign);
        g[id + COUNT].x += weight * force
    }
    0.5 * force * depth
}

fn energy(
    rod: &Rod,
    p: &[V],
    g: &mut [V],
    planes: &[Limit],
    near: &[(usize, usize)],
    hard: f64,
) -> f64 {
    let mut value = 0.0;
    let node = |i: usize| p[COUNT + i].x;
    for i in 0..COUNT {
        let shift = p[i] - rod.base[i];
        let k = if small(i) { 0.025 } else { 0.11 };
        g[i] += k * shift;
        value += 0.5 * k * shift.norm_squared();
        let offset = node(i) - rod.radii[i];
        let min = if i <= 3 {
            5.68
        } else if small(i) {
            if rod.female { 3.4 } else { 3.9 }
        } else {
            8.4
        };
        let low = (node(i) - min).min(0.0);
        let stiffness = if small(i) { 1.8 } else { 0.81 };
        value += 0.5 * stiffness * offset * offset + 2.5 * hard * low * low;
        g[i + COUNT].x += stiffness * offset + 5.0 * hard * low;
        if i != 0 && i != START {
            let length = rod.length[i];
            let dx = p[i] - p[i - 1];
            let d = dx.norm().max(0.00001);
            let l = d - length;
            let stiff = if small(i) { 7.5 } else { 6.0 };
            let range = d - d.clamp(0.64 * length, 1.46 * length);
            let force = dx * ((stiff * l + hard * range) / d);
            g[i] += force;
            g[i - 1] -= force;
            value += 0.5 * stiff * l * l + 0.5 * hard * range * range;
            let dr = node(i) - node(i - 1);
            g[COUNT + i].x += dr * 1.9;
            g[COUNT + i - 1].x -= dr * 1.9;
            value += 0.95 * dr * dr;
        }
        if !end(i) {
            let a = p[i] - p[i - 1];
            let b = p[i + 1] - p[i];
            let la = a.norm().max(1e-6);
            let lb = b.norm().max(1e-6);
            let u = a / la;
            let v = b / lb;
            let dn = u - v;
            let sine = dn.norm().max(1e-6);
            let min = la.min(lb);
            let half_cos = (0.5 * (1. + u.dot(&v))).max(1e-10).sqrt();
            let fail = (sine * node(i) - 0.78 * min * half_cos).max(0.0);
            let k = if small(i) { 1.9 } else { 12. };
            let turn = node(i) / sine + 0.78 * min / (4. * half_cos);
            let grad = dn * (k * min * min + hard * fail * turn);
            let mut da = (grad - u * u.dot(&grad)) / la;
            let mut db = -(grad - v * v.dot(&grad)) / lb;
            let dl = k * min * sine * sine - 0.78 * hard * fail * half_cos;
            if la < lb {
                da += dl * u
            } else {
                db += dl * v
            }
            g[i - 1] -= da;
            g[i] += da - db;
            g[i + 1] += db;
            g[COUNT + i].x += hard * fail * sine;
            value += 0.5 * (k * min * min * sine * sine + hard * fail * fail)
        }
    }
    for &Limit { i, j, t, n, d } in planes {
        let r = node(i) * (1.0 - t) + t * node(j);
        let depth = (d + r - n.dot(&p[i].lerp(&p[j], t))).max(0.0);
        let stress = hard * depth;
        g[i] -= stress * (1.0 - t) * n;
        g[j] -= stress * t * n;
        g[COUNT + i].x += stress * (1.0 - t);
        g[COUNT + j].x += stress * t;
        value += 0.5 * stress * depth;
    }
    for &(i, j) in near {
        let gap = if small(i) && small(j) {
            1.38
        } else if small(i) && j < START + 5 {
            3.5
        } else {
            1.53
        };
        value += compress(g, p, i, j, gap, hard)
    }
    for i in [0, 111, 240, START] {
        let target = rod.normals[i];
        for sign in [-1, 1] {
            if i != 111 && ((i == 0 || i == START) == (sign < 0)) {
                continue;
            }
            let j = (i as isize + sign) as usize;
            let d = p[j] - p[i] - target * (sign as f64 * rod.length[i.max(j)]);
            let strength = if i == START { 145.0 } else { 54.0 };
            value += 0.5 * strength * d.norm_squared();
            g[j] += strength * d;
        }
        g[i] = V::zeros();
        g[COUNT + i] = V::zeros()
    }
    value
}

fn widths(p: &[V], walls: &[&Target]) -> Vec<f64> {
    let mut widths: Vec<_> = p[COUNT..].iter().map(|v| v.x).collect();
    for i in 0..COUNT - 1 {
        if i == 240 || hinge(i) || hinge(i + 1) {
            continue;
        }
        let steps = (p[i + 1] - p[i]).norm().ceil().max(1.) as usize;
        let mut recoil: f64 = 0.;
        for j in 0..=steps {
            let t = j as f64 / steps as f64;
            let center = p[i].lerp(&p[i + 1], t);
            let r = p[i + COUNT].x * (1. - t) + p[i + 1 + COUNT].x * t;
            for wall in walls {
                if wall.part == "caecum" && i > 235 && i < 250 {
                    continue;
                }
                if let Some(hit) = wall.tree.nearest(center, r + 0.44) {
                    recoil = recoil.max(r + 0.44 - hit.distance.abs());
                }
            }
        }
        for j in [i, i + 1] {
            let r = p[j + COUNT].x;
            widths[j] = widths[j].min((r - recoil).max(r * 0.69));
        }
    }
    widths
}

pub fn solve(g: &Tract, walls: &[Target], shape: &[u8]) -> Result<Vec<u8>> {
    let rod = source(g)?;
    let mut sac = g.groups[7]
        .iter()
        .filter(|face| face.iter().all(|&j| g.stations[j] <= 277.0))
        .map(|face| face.map(|j| g.vertices[j]))
        .collect::<Vec<_>>();
    let caecum = Target {
        part: "caecum".into(),
        tree: Wall::new(&mut sac),
    };
    let walls = walls.iter().chain([&caecum]).collect::<Vec<_>>();
    let mut p = rod.base.clone();
    p.extend(rod.radii.iter().map(|&radius| V::new(radius, 0.0, 0.0)));
    let mut table = g.vertices.clone();
    let mut floor = f64::MAX;
    let mut max_step = 0.0_f64;
    let keyframes = shape.chunks_exact(1584 * 16);
    let total = keyframes.len();
    ensure!(
        total > 1 && keyframes.remainder().is_empty(),
        "Incomplete stomach poses"
    );
    let mut output = vec![0u8; total * COUNT * 16];
    // Resolve tight spaces at full distension before following the same passage back to rest.
    for (index, frame) in keyframes.clone().chain(keyframes.rev()).enumerate() {
        let returning = index >= total;
        for row in frame.chunks_exact(16) {
            let sample = |j: usize| f32::from_le_bytes(row[j..j + 4].try_into().unwrap()) as f64;
            table[sample(0) as usize] = V::new(sample(4), sample(8), sample(12))
        }
        let mut sac = g.groups[5]
            .iter()
            .map(|face| face.map(|k| table[k]))
            .collect::<Vec<_>>();
        let wall = Wall::new(&mut sac);
        let count = if index == 0 {
            74
        } else if returning {
            20
        } else {
            32
        };
        let prev = p.clone();
        for k in 0..count {
            let planes = collision(&p, &walls, &wall);
            let near = pairs(&rod, &p);
            let strength = if k < count / 2 {
                6.0
            } else if k < count - 5 {
                23.0
            } else {
                85.0
            };
            minimize(&mut p, 13, 0.24, |q, g| {
                let mut value = energy(&rod, q, g, &planes, &near, strength);
                if index != 0 {
                    for i in 0..COUNT {
                        let diff = q[i] - prev[i];
                        let k = if returning {
                            if small(i) { 1.23 } else { 0.48 }
                        } else if small(i) {
                            0.24
                        } else {
                            0.17
                        };
                        g[i] += k * diff;
                        value += 0.5 * k * diff.norm_squared()
                    }
                }
                value
            });
        }
        if !returning {
            continue;
        }
        let pose = total * 2 - 1 - index;
        let start = pose * COUNT * 16;
        let dest = &mut output[start..start + COUNT * 16];
        let radii = widths(&p, &walls);
        for (i, row) in dest.chunks_exact_mut(16).enumerate() {
            let v = p[i];
            if index > total {
                max_step = max_step.max((v - prev[i]).norm());
            }
            floor = floor.min(radii[i]);
            for (bytes, a) in row.chunks_exact_mut(4).zip([v.x, v.y, v.z, radii[i]]) {
                ensure!(a.is_finite(), "Nonfinite bowel fit");
                bytes.copy_from_slice(&(a as f32).to_le_bytes());
            }
        }
    }
    ensure!(floor > 2.0, "Narrow intestinal section at {floor:.2} mm");
    println!("Minimum intestinal radius {floor:.2} mm, largest section movement {max_step:.2} mm");
    Ok(output)
}
