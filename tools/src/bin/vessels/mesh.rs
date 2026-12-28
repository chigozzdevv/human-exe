use anyhow::{Context, Result, ensure};
use human_tools::contact::Wall;
use nalgebra::Vector3;

pub type V = Vector3<f64>;
pub type Face = [usize; 3];

#[derive(Clone, Copy, PartialEq)]
pub enum Inlet {
    Portal,
    Artery,
    HepaticVein,
}

pub struct Branch {
    pub liver: Option<Inlet>,
    pub name: String,
    pub circuit: u32,
    pub limits: Vec<f64>,
    pub planes: Vec<Vec<(V, f64)>>,
    pub trunk: bool,
    pub points: Vec<V>,
    pub faces: Vec<Face>,
    pub hull: Wall,
    pub min: V,
    pub max: V,
}

fn extent(points: &[V]) -> (V, V) {
    let mut min = points[0];
    let mut max = min;
    for p in points {
        min = min.inf(p);
        max = max.sup(p);
    }
    (min, max)
}

fn surface(points: &[V], faces: &[Face]) -> Wall {
    let mut tris = faces
        .iter()
        .map(|face| face.map(|i| points[i]))
        .collect::<Vec<_>>();
    Wall::new(&mut tris)
}

impl Branch {
    pub fn new(name: String, vein: u32, fixed: bool, points: Vec<V>, faces: Vec<Face>) -> Self {
        let (min, max) = extent(&points);
        let hull = surface(&points, &faces);
        Self {
            planes: vec![vec![]; points.len()],
            limits: vec![8.6; points.len()],
            name,
            circuit: vein,
            trunk: fixed,
            liver: None,
            points,
            faces,
            hull,
            min,
            max,
        }
    }
    pub fn refresh(&mut self) {
        (self.min, self.max) = extent(&self.points);
        self.hull = surface(&self.points, &self.faces);
    }
    pub fn overlaps(&self, other: &Self) -> bool {
        (0..3).all(|k| self.min[k] <= other.max[k] && self.max[k] >= other.min[k])
    }
    pub fn hits(&self, other: &Self) -> Vec<Face> {
        self.faces
            .iter()
            .copied()
            .filter(|f| other.hull.intersects(f.map(|i| self.points[i])))
            .collect()
    }
    pub fn id(&self) -> &str {
        self.name
            .rsplit_once('/')
            .map_or(self.name.as_str(), |(_, name)| name)
    }
    pub fn anchored(&self) -> bool {
        self.name.starts_with("pulmonary_vessels/") || self.name.starts_with("lumen/")
    }
    pub fn protected(&self) -> bool {
        self.anchored() || self.liver.is_some()
    }
    pub fn quantize(&mut self) {
        for p in &mut self.points {
            *p = p.map(|x| (x * 0.001) as f32 as f64 * 1000.);
        }
        self.refresh();
    }
    pub fn neighbours(&self) -> Vec<Vec<usize>> {
        let mut result = vec![vec![]; self.points.len()];
        for &[a, b, c] in &self.faces {
            result[a].extend([b, c]);
            result[b].extend([a, c]);
            result[c].extend([a, b]);
        }
        for row in &mut result {
            row.sort_unstable();
            row.dedup();
        }
        result
    }
    pub fn volume(&self, points: &[V]) -> f64 {
        let base = points[0];
        self.faces
            .iter()
            .map(|face| {
                let [a, b, c] = face.map(|i| points[i] - base);
                a.dot(&b.cross(&c))
            })
            .sum::<f64>()
            / 6.
    }
}

pub fn word(bytes: &mut &[u8]) -> Result<u32> {
    let (raw, rest) = bytes
        .split_first_chunk::<4>()
        .context("Incomplete vessel data")?;
    *bytes = rest;
    Ok(u32::from_le_bytes(*raw))
}

pub fn load(mut bytes: &[u8]) -> Result<Vec<Branch>> {
    let mut regions = vec![];
    while !bytes.is_empty() {
        let size = word(&mut bytes)? as usize;
        let n = word(&mut bytes)? as usize;
        let k = word(&mut bytes)? as usize;
        let kind = word(&mut bytes)?;
        let locked = word(&mut bytes)?;
        ensure!(
            size > 0
                && n >= 3
                && k >= 3
                && k.is_multiple_of(3)
                && size + 12 * n + 4 * k <= bytes.len()
                && kind <= 2
                && locked <= 1,
            "Invalid vessel range"
        );
        let (name, data) = bytes.split_at(size);
        let name = std::str::from_utf8(name)?.to_owned();
        bytes = data;
        let mut sample = || -> Result<f64> { Ok(f32::from_bits(word(&mut bytes)?) as f64 * 1000.) };
        let mut points = Vec::with_capacity(n);
        for _ in 0..n {
            let v = V::new(sample()?, sample()?, sample()?);
            ensure!(v.norm() < 4000., "Invalid position in {name}");
            points.push(v);
        }
        let mut faces = Vec::with_capacity(k / 3);
        let mut index = || -> Result<usize> {
            let i = word(&mut bytes)? as usize;
            ensure!(i < n, "Bad face on {name}");
            Ok(i)
        };
        for _ in 0..k / 3 {
            faces.push([index()?, index()?, index()?]);
        }
        regions.push(Branch::new(name, kind, locked == 1, points, faces))
    }
    ensure!(!regions.is_empty(), "No vessel surfaces");
    Ok(regions)
}

pub fn output(regions: &[Branch]) -> Result<Vec<u8>> {
    let mut data = vec![];
    for r in regions {
        for p in &r.points {
            ensure!(p.norm() < 4000., "Invalid displacement on {}", r.name);
            for &x in p.iter() {
                data.extend(((x * 0.001) as f32).to_le_bytes());
            }
        }
    }
    Ok(data)
}
