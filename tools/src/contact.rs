type V = nalgebra::Vector3<f64>;
use std::collections::BTreeMap;

pub struct Wall {
    min: V,
    max: V,
    content: Content,
}

enum Content {
    Branch(Box<Wall>, Box<Wall>),
    Leaf(Vec<[V; 3]>),
}

pub struct Target {
    pub part: String,
    pub tree: Wall,
}

pub fn barriers(walls: BTreeMap<String, Vec<[V; 3]>>) -> Vec<Target> {
    walls
        .into_iter()
        .map(|(part, mut faces)| {
            faces.retain(|[a, b, c]| (b - a).cross(&(c - a)).norm_squared() > 1e-13);
            Target {
                part,
                tree: Wall::new(&mut faces),
            }
        })
        .collect()
}

pub struct Contact {
    pub distance: f64,
    pub normal: V,
    pub point: V,
}

pub fn projection(p: V, [a, b, c]: [V; 3]) -> V {
    let u = b - a;
    let v = c - a;
    let s = p - a;
    let uu = u.dot(&s);
    let vv = v.dot(&s);
    if uu <= 0.0 && vv <= 0.0 {
        return a;
    }
    let t = p - b;
    let bu = u.dot(&t);
    let bv = v.dot(&t);
    if bu >= 0.0 && bv <= bu {
        return b;
    }
    let cc = uu * bv - bu * vv;
    if cc <= 0.0 && uu >= 0.0 && bu <= 0.0 {
        return a + u * (uu / (uu - bu));
    }
    let r = p - c;
    let cu = u.dot(&r);
    let cv = v.dot(&r);
    if cv >= 0.0 && cu <= cv {
        return c;
    }
    let bb = cu * vv - uu * cv;
    if bb <= 0.0 && vv >= 0.0 && cv <= 0.0 {
        return a + v * (vv / (vv - cv));
    }
    let aa = bu * cv - cu * bv;
    if aa <= 0.0 && bv >= bu && cu >= cv {
        return b + (c - b) * ((bv - bu) / (bv - bu + cu - cv));
    }
    a + (u * bb + v * cc) / (aa + bb + cc)
}

impl Wall {
    pub fn new(faces: &mut [[V; 3]]) -> Self {
        let mut min = V::repeat(f64::INFINITY);
        let mut max = -min;
        for tri in faces.iter() {
            for v in tri {
                min = min.inf(v);
                max = max.sup(v)
            }
        }
        let content = if faces.len() <= 8 {
            Content::Leaf(faces.to_vec())
        } else {
            let k = (max - min).imax();
            let index = faces.len() / 2;
            let center = |s: &[V; 3]| s[0][k] + s[1][k] + s[2][k];
            faces.select_nth_unstable_by(index, |a, b| center(a).total_cmp(&center(b)));
            let (l, r) = faces.split_at_mut(index);
            Content::Branch(Box::new(Self::new(l)), Box::new(Self::new(r)))
        };
        Self { min, max, content }
    }

    fn bound(&self, p: V) -> f64 {
        (p - self.min.sup(&p.inf(&self.max))).norm_squared()
    }

    fn search(&self, p: V, hit: &mut Contact) {
        match &self.content {
            Content::Branch(l, r) => {
                let dl = l.bound(p);
                let dr = r.bound(p);
                let [first, second] = if dl < dr {
                    [(dl, l), (dr, r)]
                } else {
                    [(dr, r), (dl, l)]
                };
                if first.0 < hit.distance {
                    first.1.search(p, hit)
                }
                if second.0 < hit.distance {
                    second.1.search(p, hit)
                }
            }
            Content::Leaf(tris) => {
                for &face in tris {
                    let point = projection(p, face);
                    let d = (p - point).norm_squared();
                    if d < hit.distance {
                        hit.distance = d;
                        hit.point = point;
                        hit.normal = (face[1] - face[0]).cross(&(face[2] - face[0]))
                    }
                }
            }
        }
    }

    pub fn nearest(&self, p: V, r: f64) -> Option<Contact> {
        if self.bound(p) >= r * r {
            return None;
        }
        let mut hit = Contact {
            distance: r * r,
            point: V::zeros(),
            normal: V::zeros(),
        };
        self.search(p, &mut hit);
        if hit.distance >= r * r {
            return None;
        }
        let sign = if (p - hit.point).dot(&hit.normal) < 0.0 {
            -1.0
        } else {
            1.0
        };
        hit.distance = sign * hit.distance.sqrt();
        hit.normal = if hit.distance.abs() < 1e-7 {
            hit.normal.normalize()
        } else {
            (p - hit.point) / hit.distance
        };
        Some(hit)
    }
}

impl Wall {
    fn within(&self, min: V, max: V, visit: &mut impl FnMut([V; 3])) {
        for j in 0..3 {
            if self.max[j] < min[j] || self.min[j] > max[j] {
                return;
            }
        }
        match &self.content {
            Content::Branch(l, r) => {
                l.within(min, max, visit);
                r.within(min, max, visit)
            }
            Content::Leaf(triangles) => {
                for &face in triangles {
                    if (0..3).any(|j| {
                        face.iter().all(|p| p[j] < min[j]) || face.iter().all(|p| p[j] > max[j])
                    }) {
                        continue;
                    }
                    visit(face)
                }
            }
        }
    }

    pub fn neighbors(&self, face: [V; 3], gap: f64, mut f: impl FnMut(Contact)) {
        let [a, b, c] = face;
        let range = V::repeat(gap);
        let min = a.inf(&b).inf(&c) - range;
        let max = a.sup(&b).sup(&c) + range;
        let normal = (b - a).cross(&(c - a)).normalize();
        self.within(min, max, &mut |wall| {
            let d = wall.map(|p| (p - a).dot(&normal));
            if d.iter().all(|&z| z > gap) || d.iter().all(|&z| z < -gap) {
                return;
            }
            if let Some(hit) = separation(face, wall, normal, gap) {
                f(hit)
            }
        });
    }
}

fn separation(a: [V; 3], b: [V; 3], axis: V, range: f64) -> Option<Contact> {
    let mut best = Contact {
        normal: V::zeros(),
        distance: f64::NEG_INFINITY,
        point: b[0],
    };
    let basis = a[0];
    let diff = [V::zeros(), a[1] - basis, a[2] - basis];
    let other = b.map(|x| x - basis);
    let mut test = |n: V| {
        let len = n.norm_squared();
        if len < 1e-15 {
            return false;
        }
        let lo = 0.0f64.min(diff[1].dot(&n)).min(diff[2].dot(&n));
        let hi = 0.0f64.max(diff[1].dot(&n)).max(diff[2].dot(&n));
        let pts = other.map(|p| p.dot(&n));
        let top = pts[0].max(pts[1]).max(pts[2]);
        let bottom = pts[0].min(pts[1]).min(pts[2]);
        let gap = (lo - top).max(bottom - hi);
        if gap >= 0.0 && gap * gap >= range * range * len {
            return true;
        }
        let size = len.sqrt();
        if gap > best.distance * size {
            let forward = lo - top >= bottom - hi;
            best.distance = gap / size;
            best.normal = n * ((if forward { 1.0 } else { -1.0 }) / size);
            best.point = basis + n * ((if forward { top } else { bottom }) / len);
        }
        false
    };
    if test(axis) || test((b[1] - b[0]).cross(&(b[2] - b[0]))) {
        return None;
    }
    for i in 0..3 {
        let da = a[(i + 1) % 3] - a[i];
        for j in 0..3 {
            if test(da.cross(&(b[(j + 1) % 3] - b[j]))) {
                return None;
            }
        }
    }
    for i in 0..3 {
        if test(a[i] - projection(a[i], b)) || test(b[i] - projection(b[i], a)) {
            return None;
        }
    }
    Some(best)
}

fn pierces(segment: [V; 2], [a, b, c]: [V; 3]) -> bool {
    let [u, v] = segment;
    let axis = (b - a).cross(&(c - a));
    let h = axis.dot(&(u - a));
    let k = axis.dot(&(v - a));
    if h * k >= 0.0 {
        return false;
    }
    let z = u + (h / (h - k)) * (v - u);
    axis.dot(&(b - a).cross(&(z - a))) >= 0.0
        && axis.dot(&(c - b).cross(&(z - b))) >= 0.0
        && axis.dot(&(a - c).cross(&(z - c))) >= 0.0
}

impl Wall {
    fn crossings(&self, p: V, step: V, inverse: V) -> usize {
        let a = (self.min - p).component_mul(&inverse);
        let b = (self.max - p).component_mul(&inverse);
        if a.inf(&b).max().max(0.) > a.sup(&b).min().min(1.) {
            return 0;
        }
        match &self.content {
            Content::Branch(left, right) => {
                left.crossings(p, step, inverse) + right.crossings(p, step, inverse)
            }
            Content::Leaf(faces) => faces
                .iter()
                .filter(|&&face| pierces([p, p + step], face))
                .count(),
        }
    }

    pub fn contains(&self, point: V) -> bool {
        if self.bound(point) > 0. {
            return false;
        }
        let scale = (self.max - self.min).norm() + 1.;
        let inside = |ray: V| {
            let step = ray * scale;
            self.crossings(point, step, step.map(f64::recip)) % 2 == 1
        };
        let a = inside(V::new(0.173, 0.052, 1.));
        let b = inside(V::new(-0.312, 0.187, -1.));
        if a == b {
            a
        } else {
            inside(V::new(1., 0.143, -0.129))
        }
    }

    pub fn intersecting(&self, face: [V; 3], mut handle: impl FnMut([V; 3]) -> bool) -> bool {
        let [a, b, c] = face;
        let mut stop = false;
        self.within(a.inf(&b).inf(&c), a.sup(&b).sup(&c), &mut |wall| {
            if !stop && overlap(face, wall) {
                stop = handle(wall);
            }
        });
        stop
    }
    pub fn intersects(&self, face: [V; 3]) -> bool {
        self.intersecting(face, |_| true)
    }
}

pub fn overlap(face: [V; 3], wall: [V; 3]) -> bool {
    if wall.iter().any(|p| face.contains(p)) {
        return false;
    }
    (0..3).any(|i| {
        let j = (i + 1) % 3;
        pierces([face[i], face[j]], wall) || pierces([wall[i], wall[j]], face)
    })
}

pub fn divider(first: [V; 3], second: [V; 3]) -> Option<Contact> {
    let [a, b, c] = first;
    let n = (b - a).cross(&(c - a)).try_normalize(1e-10)?;
    separation(first, second, n, f64::INFINITY)
}
