use anyhow::{Result, ensure};
use nalgebra::Vector3;
use std::collections::BTreeMap;

pub type V = Vector3<f64>;
pub type Face = [usize; 3];

pub struct Tract {
    pub female: bool,
    pub vertices: Vec<V>,
    pub stations: Vec<f64>,
    pub groups: Vec<Vec<Face>>,
    pub walls: BTreeMap<String, Vec<[V; 3]>>,
}

struct Reader<'a>(&'a [u8]);

impl Reader<'_> {
    fn word(&mut self) -> [u8; 4] {
        let (bytes, rest) = self.0.split_at(4);
        self.0 = rest;
        bytes.try_into().unwrap()
    }

    fn index(&mut self) -> usize {
        u32::from_le_bytes(self.word()) as usize
    }
    fn sample(&mut self) -> f64 {
        f32::from_le_bytes(self.word()) as f64
    }
    fn point(&mut self) -> V {
        V::new(self.sample(), self.sample(), self.sample())
    }
}

pub fn read(bytes: &[u8]) -> Result<Tract> {
    let mut file = Reader(bytes);
    ensure!(file.index() == 1, "Unrecognized abdominal reference");
    let female = file.index() == 1;
    let count = file.index();
    ensure!((15_600..=131_072).contains(&count) && count <= file.0.len() / 16);
    let (vertices, stations) = (0..count).map(|_| (file.point(), file.sample())).unzip();
    let mut groups = Vec::new();
    for _ in 0..8 {
        let n = file.index();
        ensure!(n % 3 == 0 && n <= file.0.len() / 4);
        let faces = (0..n / 3)
            .map(|_| [file.index(), file.index(), file.index()])
            .collect::<Vec<_>>();
        ensure!(faces.iter().flatten().all(|&i| i < count));
        groups.push(faces)
    }
    let mut walls = BTreeMap::new();
    while !file.0.is_empty() {
        let name = file.index();
        let n = file.index();
        ensure!(n <= file.0.len() / 36 && name <= file.0.len());
        let (key, rest) = file.0.split_at(name);
        let key = std::str::from_utf8(key)?.to_string();
        file.0 = rest;
        walls
            .entry(key)
            .or_insert_with(Vec::new)
            .extend((0..n).map(|_| [file.point(), file.point(), file.point()]))
    }
    Ok(Tract {
        female,
        vertices,
        stations,
        groups,
        walls,
    })
}
