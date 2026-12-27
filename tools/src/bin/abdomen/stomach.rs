use crate::contact::{Target, Wall};
use crate::mesh::{Face, Tract, V};
use crate::relax::minimize;
use anyhow::{Result, ensure};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Clone)]
struct Node {
    original: V,
    half: V,
    index: [usize; 2],
    station: f64,
    neighbors: Vec<usize>,
}

struct Shell {
    female: bool,
    nodes: Vec<Node>,
    edges: Vec<[usize; 2]>,
    faces: Vec<Face>,
    origin: V,
    initial: Vec<V>,
    hinges: Vec<[usize; 2]>,
}

fn shell(g: &Tract) -> Result<Shell> {
    let mut nodes = Vec::<Node>::new();
    let mut ids = BTreeMap::new();
    let mut edges = BTreeSet::new();
    let mut faces = vec![];
    for (&inside, &outside) in g.groups[1].iter().zip(&g.groups[5]) {
        let mut face = [0; 3];
        for j in 0..3 {
            let a = inside[j];
            let b = outside[j];
            let id = *ids.entry(a).or_insert_with(|| {
                let index = nodes.len();
                nodes.push(Node {
                    original: (g.vertices[a] + g.vertices[b]) * 0.5,
                    half: (g.vertices[b] - g.vertices[a]) * 0.5,
                    index: [a, b],
                    station: g.stations[a],
                    neighbors: vec![],
                });
                index
            });
            ensure!(nodes[id].index[1] == b);
            face[j] = id
        }
        for j in 0..3 {
            let mut pair = [face[j], face[(j + 1) % 3]];
            pair.sort();
            if edges.insert(pair) {
                let [a, b] = pair;
                nodes[a].neighbors.push(b);
                nodes[b].neighbors.push(a)
            }
        }
        faces.push(face)
    }
    ensure!(nodes.len() == 792);
    let mut joins = BTreeMap::new();
    let mut hinges = vec![];
    let initial = faces
        .iter()
        .enumerate()
        .map(|(id, &face)| {
            for j in 0..3 {
                let a = face[j];
                let b = face[(j + 1) % 3];
                if let Some(other) = joins.remove(&(b, a)) {
                    hinges.push([id, other]);
                } else {
                    joins.insert((a, b), id);
                }
            }
            let [a, b, c] = face.map(|i| nodes[i].original);
            (b - a).cross(&(c - a))
        })
        .collect();
    Ok(Shell {
        hinges,
        initial,
        female: g.female,
        nodes,
        edges: edges.into_iter().collect(),
        faces,
        origin: if g.female {
            V::new(21.9, 1129.0, 18.5)
        } else {
            V::new(27.7, 1195.0, 22.6)
        },
    })
}

fn ease(x: f64, l: f64, r: f64) -> f64 {
    let t = ((x - l) / (r - l)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

impl Node {
    fn pinned(&self) -> bool {
        self.station <= 1.0 || self.station >= 36.0
    }
    fn rest(&self, shape: &Shell) -> V {
        let p = self.original;
        if self.pinned() {
            return p;
        }
        let delta = p - shape.origin;
        let anchor = ease(delta.norm(), 9.0, 24.0) * (1.0 - ease(self.station, 31.5, 36.0));
        let lower = ease(-delta.y, 6.0, 49.0);
        let shift = if shape.female {
            V::new(
                -0.29 * delta.x,
                1.0 * lower - 6.0 * (1.0 - lower) - 0.10 * delta.y.max(0.0),
                1.8 - 0.39 * delta.z + lower * 5.0,
            )
        } else {
            V::new(
                -0.19 * delta.x,
                4.0 * lower - 9.0 * (1.0 - lower),
                1.0 - 0.24 * delta.z + 10.5 * lower * (1.0 - ease(p.x, 10.0, 42.0)),
            )
        };
        p + anchor * shift
    }
    fn goal(&self, shape: &Shell, t: f64) -> V {
        let p = self.rest(shape);
        let delta = self.original - shape.origin;
        let mobility = ease(delta.norm(), 10.0, 36.0) * (1.0 - ease(self.station, 31.0, 36.0));
        let y = (-delta.y).max(0.0);
        let spread = if shape.female { 1.0 } else { 0.71 };
        let lower = ease(y, 0.0, 60.0);
        let shift = V::new(
            0.56 * delta.x - 24.0 * lower - 5.0,
            -1.30 * y - 9.0,
            0.16 * delta.z + 5.0 + 4.0 * lower,
        );
        p + mobility * t * spread * shift
    }
}

impl Shell {
    fn normals(&self, p: &[V]) -> Vec<V> {
        let mut out = vec![V::zeros(); p.len()];
        for &[a, b, c] in &self.faces {
            let n = (p[b] - p[a]).cross(&(p[c] - p[a]));
            for i in [a, b, c] {
                out[i] += n
            }
        }
        for n in &mut out {
            n.normalize_mut();
        }
        for _ in 0..3 {
            out = self
                .nodes
                .iter()
                .enumerate()
                .map(|(i, node)| {
                    let mut sum = out[i] * 1.7;
                    let mut total = 1.7;
                    if node.pinned() {
                        return node.half.normalize();
                    }
                    for &j in &node.neighbors {
                        let weight = 1.0 / (1.1 + (p[i] - p[j]).norm_squared() / 4.0);
                        sum += weight * out[j];
                        total += weight
                    }
                    (sum / total).normalize()
                })
                .collect()
        }
        out
    }
    fn wall(&self, p: &[V], t: f64, sign: f64) -> Vec<V> {
        let normals = self.normals(p);
        self.nodes
            .iter()
            .enumerate()
            .map(|(i, node)| {
                let offset = if node.pinned() {
                    node.half
                } else {
                    let n = normals[i];
                    let width = node.half.norm() * (1.0 - 0.31 * t);
                    n * width
                };
                p[i] + sign * offset
            })
            .collect()
    }
    fn volume(&self, p: &[V]) -> f64 {
        self.faces
            .iter()
            .map(|&[a, b, c]| {
                (p[a] - self.origin).dot(&(p[b] - self.origin).cross(&(p[c] - self.origin))) / 6.0
            })
            .sum()
    }
}

#[derive(Clone, Copy)]
struct Plane {
    normal: V,
    offset: f64,
}

fn contact(shape: &Shell, walls: &[Target], p: &[V], t: f64, range: f64) -> Vec<Vec<Plane>> {
    let mut planes = vec![Vec::<Plane>::new(); p.len()];
    let thickness = shape
        .nodes
        .iter()
        .map(|node| node.half.norm() * (1.0 - 0.31 * t))
        .collect::<Vec<_>>();
    for &f in &shape.faces {
        if f.iter().all(|&j| shape.nodes[j].pinned()) {
            continue;
        }
        let face = f.map(|j| p[j]);
        for wall in walls {
            let limit = match wall.part.as_str() {
                "skin" => 3.4,
                "blood" => 1.7,
                "spleen" => 2.1,
                "liver" | "pancreas" => 1.08,
                _ => 1.16,
            };
            let width = thickness[f[0]].max(thickness[f[1]]).max(thickness[f[2]]);
            wall.tree.neighbors(face, limit + range + width, |hit| {
                let n = hit.normal;
                let edge = n.dot(&hit.point);
                for i in f {
                    let k = limit + thickness[i] + edge;
                    let depth = k - p[i].dot(&n);
                    if depth < -range {
                        continue;
                    }
                    let candidate = Plane {
                        normal: n,
                        offset: k,
                    };
                    if let Some(w) = planes[i].iter_mut().find(|w| w.normal.dot(&n) > 0.92) {
                        if depth > w.offset - w.normal.dot(&p[i]) {
                            *w = candidate
                        }
                    } else {
                        planes[i].push(candidate)
                    }
                }
            });
        }
    }
    planes
}

fn step(shape: &Shell, barriers: &[Target], p: &mut [V], t: f64, level: u8, repeat: usize) {
    let anchor: Vec<_> = shape.nodes.iter().map(|node| node.goal(shape, t)).collect();
    let v0 = if shape.female { 182.0 } else { 346.0 };
    let target = (v0 + (1110.0 - v0) * t) * 1000.0;
    let sizes = shape
        .edges
        .iter()
        .map(|&[a, b]| {
            let length = (shape.nodes[a].original - shape.nodes[b].original).norm();
            let lambda = (target * 0.001 / v0).cbrt();
            let joint = 0.5 * (shape.nodes[a].station + shape.nodes[b].station);
            let center = (shape.nodes[a].original + shape.nodes[b].original) * 0.5;
            let mobility =
                ease((center - shape.origin).norm(), 11.0, 44.0) * (1.0 - ease(joint, 31.0, 36.0));
            let mean = 0.67 * length * (1.0 + (lambda - 1.0) * mobility)
                + 0.33 * (anchor[a] - anchor[b]).norm();
            if shape.nodes[a].pinned() || shape.nodes[b].pinned() {
                length
            } else {
                mean
            }
        })
        .collect::<Vec<_>>();

    for k in 0..repeat {
        let loss = shape.volume(p) - shape.volume(&shape.wall(p, t, -1.0));
        let distance = 2.65;
        let planes = contact(shape, barriers, p, t, distance);
        let penalty = match level {
            0 => 7.0,
            1 => 16.0,
            _ => 58.0,
        };
        let relax = match level {
            0 => 0.38,
            1 => 0.46,
            _ => 2.7,
        };
        minimize(p, 9, if k < 5 { 0.26 } else { 0.15 }, |q, g| {
            let mut value = bending(shape, q, g);
            for (&[a, b], &desired) in shape.edges.iter().zip(&sizes) {
                let v = q[a] - q[b];
                let d = v.norm().max(1e-8);
                let stretch = d - desired;
                let rate = if stretch < 0.0 { 2.7 } else { 0.83 };
                value += 0.5 * rate * stretch * stretch;
                let force = (rate * stretch / d) * v;
                g[a] += force;
                g[b] -= force;
            }
            for (i, node) in shape.nodes.iter().enumerate() {
                let delta = q[i] - anchor[i];
                let gain = if node.station > 33.0 { 0.95 } else { 0.054 }
                    + 4.2 * (1.0 - ease((node.original - shape.origin).norm(), 10.0, 22.0));
                value += 0.5 * gain * delta.norm_squared();
                g[i] += gain * delta;
                let mut lap = V::zeros();
                let f = 1.0 / node.neighbors.len() as f64;
                for &j in &node.neighbors {
                    lap += q[j] - anchor[j]
                }
                lap = delta - f * lap;
                value += 3.1 * lap.norm_squared();
                g[i] += 6.2 * lap;
                for &j in &node.neighbors {
                    g[j] -= 6.2 * f * lap
                }
            }
            for (j, set) in planes.iter().enumerate() {
                for wall in set {
                    let depth = wall.offset - wall.normal.dot(&q[j]);
                    if depth <= 0.0 {
                        continue;
                    }
                    value += 0.5 * penalty * depth * depth;
                    g[j] -= (penalty * depth) * wall.normal
                }
            }
            let volume = shape.volume(q);
            let mismatch = volume - target - loss;
            let pressure = relax * mismatch / target;
            value += 0.5 * pressure * mismatch;
            for &[a, b, c] in &shape.faces {
                let force = (pressure / 6.0) * (q[b] - q[a]).cross(&(q[c] - q[a]));
                for i in [a, b, c] {
                    g[i] += force
                }
            }
            for (i, node) in shape.nodes.iter().enumerate() {
                if node.pinned() {
                    g[i] = V::zeros()
                }
            }
            value
        });
    }
}

pub fn solve(g: &Tract, walls: &[Target]) -> Result<Vec<u8>> {
    let shape = shell(g)?;
    let mut p = shape
        .nodes
        .iter()
        .map(|node| node.rest(&shape))
        .collect::<Vec<_>>();
    let mut volume = 0.0;
    let mut data = vec![];
    for k in 0..=16 {
        let t = k as f64 / 16.0;
        step(&shape, walls, &mut p, t, 1, 13);
        step(&shape, walls, &mut p, t, 2, 6);
        let inn = shape.wall(&p, t, -1.0);
        let out = shape.wall(&p, t, 1.0);
        let v = shape.volume(&inn) * 0.001;
        ensure!(
            v > volume,
            "Gastric capacity failed to increase at pose {k}"
        );
        volume = v;
        for (i, node) in shape.nodes.iter().enumerate() {
            for (index, pt) in node.index.into_iter().zip([inn[i], out[i]]) {
                for value in [index as f64, pt.x, pt.y, pt.z] {
                    data.extend_from_slice(&(value as f32).to_le_bytes())
                }
            }
        }
    }
    ensure!(
        volume >= 1050.0,
        "Insufficient gastric capacity {volume:.2} mL"
    );
    println!("Maximum gastric capacity {volume:.1} mL");
    Ok(data)
}

fn bending(shape: &Shell, q: &[V], g: &mut [V]) -> f64 {
    let mut value = 0.0;
    let mut forces = vec![V::zeros(); shape.faces.len()];
    let mut normals = Vec::with_capacity(shape.faces.len());
    let mut spans = Vec::with_capacity(shape.faces.len());
    for (i, &[a, b, c]) in shape.faces.iter().enumerate() {
        let prior = shape.initial[i];
        let area = (q[b] - q[a]).cross(&(q[c] - q[a]));
        let size = area.norm().max(1e-7);
        let n = area / size;
        normals.push(n);
        spans.push(size);
        let length = prior.norm();
        let axis = prior / length;
        let rest = |j: usize| shape.nodes[j].original;
        let oriented = axis.dot(&area);
        for [j, k] in [[a, b], [b, c], [c, a]] {
            let d = q[k] - q[j];
            let span = d.norm().max(1e-7);
            let reference = length / (rest(k) - rest(j)).norm();
            let deficit = (0.51 * reference - oriented / span).max(0.0);
            if deficit <= 0.0 {
                continue;
            }
            let strength = 46.0 * deficit;
            value += 0.5 * strength * deficit;
            forces[i] -= (strength / span) * axis;
            let force = (strength * oriented / span.powi(3)) * d;
            g[j] -= force;
            g[k] += force
        }
    }
    for &[a, b] in &shape.hinges {
        let u = normals[a];
        let v = normals[b];
        let cosine = u.dot(&v);
        let deficit = (0.68 - cosine).max(0.0);
        let strength = 1.3 + 68.0 * deficit;
        value += 1.3 * (1.0 - cosine) + 34.0 * deficit * deficit;
        forces[a] -= (strength / spans[a]) * (v - cosine * u);
        forces[b] -= (strength / spans[b]) * (u - cosine * v);
    }
    for (&[a, b, c], force) in shape.faces.iter().zip(forces) {
        let forward = (q[c] - q[a]).cross(&force);
        let reverse = force.cross(&(q[b] - q[a]));
        g[b] += forward;
        g[c] += reverse;
        g[a] -= forward + reverse;
    }
    value
}

pub fn clearance(female: bool) -> Target {
    let mut faces = vec![];
    let mut reserve = |center: V, radius: V| {
        let at = |y: f64, a: f64| {
            let r = (1.0 - y * y).sqrt();
            let p = V::new(r * a.cos(), y, r * a.sin());
            center + radius.component_mul(&p)
        };
        for j in 0..16 {
            let a = j as f64 * std::f64::consts::TAU / 16.0;
            let b = a + std::f64::consts::TAU / 16.0;
            for k in 0..10 {
                let h = (k as f64 - 5.0) * 0.2;
                let n = (h + 0.2).min(1.0);
                if k > 0 {
                    faces.push([at(h, a), at(n, a), at(h, b)])
                }
                if k < 9 {
                    faces.push([at(n, b), at(h, b), at(n, a)])
                }
            }
        }
    };
    if female {
        reserve(V::new(-35.1, 996.4, 43.7), V::new(10.0, 12.0, 10.0));
        reserve(V::new(-13.5, 1035.0, 33.5), V::new(9.8, 14.1, 9.8));
        reserve(V::new(11.0, 966.6, 31.0), V::new(27.0, 13.8, 15.6))
    }
    Target {
        part: "mesentery".into(),
        tree: Wall::new(&mut faces),
    }
}
