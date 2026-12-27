use crate::array;
use anyhow::{Context, Result, ensure};
use serde_json::{Value, json};
use std::array::from_fn;

pub type Point = [f32; 3];
pub struct Mesh {
    pub name: String,
    pub points: Vec<Point>,
    pub normals: Vec<Point>,
    pub indices: Vec<u32>,
}
pub struct Glb {
    pub doc: Value,
    data: Vec<u8>,
}
impl Glb {
    pub fn read(file: &[u8]) -> Result<Self> {
        ensure!(
            file.len() >= 28 && file.starts_with(b"glTF\x02\0\0\0") && &file[16..20] == b"JSON",
            "invalid GLB"
        );
        let word =
            |offset| u32::from_le_bytes(file[offset..offset + 4].try_into().unwrap()) as usize;
        let end = 20 + word(12);
        ensure!(
            file.len() == word(8)
                && end + 8 <= file.len()
                && &file[end + 4..end + 8] == b"BIN\0"
                && end + 8 + word(end) == file.len()
        );
        Ok(Self {
            doc: serde_json::from_slice(&file[20..end])?,
            data: file[end + 8..].to_vec(),
        })
    }
    fn bytes(&self, index: &Value, code: u32, kind: &str) -> Result<&[u8]> {
        let a = &self.doc["accessors"][index.as_u64().context("accessor")? as usize];
        let view = &self.doc["bufferViews"][a["bufferView"].as_u64().context("view")? as usize];
        ensure!(
            a["componentType"] == code
                && a["type"] == kind
                && a["sparse"].is_null()
                && view["byteStride"].is_null()
                && view["buffer"] == 0,
            "unsupported accessor"
        );
        let start = (view["byteOffset"].as_u64().unwrap_or_default()
            + a["byteOffset"].as_u64().unwrap_or_default()) as usize;
        let len =
            a["count"].as_u64().context("count")? as usize * if kind == "VEC3" { 12 } else { 4 };
        self.data
            .get(start..start + len)
            .context("truncated buffer")
    }
    pub fn floats(&self, index: &Value, kind: &str) -> Result<Vec<f32>> {
        let data: Vec<_> = self
            .bytes(index, 5126, kind)?
            .chunks_exact(4)
            .map(|x| f32::from_le_bytes(x.try_into().unwrap()))
            .collect();
        ensure!(data.iter().all(|v| v.is_finite()));
        Ok(data)
    }
    pub fn meshes(&self) -> Result<Vec<Mesh>> {
        array(&self.doc["meshes"])?
            .iter()
            .map(|m| {
                let name = m["name"].as_str().context("name")?.to_owned();
                let prim = &m["primitives"][0];
                ensure!(array(&m["primitives"])?.len() == 1 && prim["mode"] == 4);
                let points = |key: &str| -> Result<Vec<Point>> {
                    Ok(self
                        .floats(&prim["attributes"][key], "VEC3")?
                        .chunks_exact(3)
                        .map(|x| x.try_into().unwrap())
                        .collect())
                };
                let points_and_normals = (points("POSITION")?, points("NORMAL")?);
                let (points, normals) = points_and_normals;
                let indices: Vec<_> = self
                    .bytes(&prim["indices"], 5125, "SCALAR")?
                    .chunks_exact(4)
                    .map(|x| u32::from_le_bytes(x.try_into().unwrap()))
                    .collect();
                ensure!(
                    points.len() == normals.len()
                        && indices.len() % 3 == 0
                        && indices.iter().all(|i| (*i as usize) < points.len()),
                    "{name} topology"
                );
                Ok(Mesh {
                    name,
                    points,
                    normals,
                    indices,
                })
            })
            .collect()
    }
    pub fn new(name: &str, config: &Value) -> Self {
        let doc = json!({"asset":{"version":"2.0","generator":"Human.exe / Rust","copyright":config["credit"]},
            "scene":0,"scenes":[{"name":name,"nodes":[],"extras":{"displayUnit":config["unit"]}}],
            "nodes":[],"meshes":[],"materials":config["materials"],"accessors":[],"bufferViews":[]});
        Self { doc, data: vec![] }
    }
    fn push(
        &mut self,
        bytes: impl Iterator<Item = u8>,
        code: u32,
        bounds: (Value, Value),
        width: usize,
        target: Option<u32>,
    ) -> usize {
        let offset = self.data.len();
        self.data.extend(bytes);
        let len = self.data.len() - offset;
        let mut view = json!({"buffer":0,"byteOffset":offset,"byteLength":len});
        if let Some(t) = target {
            view["target"] = json!(t)
        }
        let views = self.doc["bufferViews"].as_array_mut().unwrap();
        let idx = views.len();
        views.push(view);
        self.doc["accessors"].as_array_mut().unwrap().push(json!({"bufferView":idx,"componentType":code,"count":len/(4*width),"type":if width==1{"SCALAR"}else{"VEC3"},"min":bounds.0,"max":bounds.1}));
        idx
    }
    pub fn scalar(&mut self, values: &[f32]) -> usize {
        let lo = values.iter().copied().fold(f32::INFINITY, f32::min);
        let hi = values.iter().copied().fold(f32::NEG_INFINITY, f32::max);
        self.push(
            values.iter().flat_map(|x| x.to_le_bytes()),
            5126,
            (json!([lo]), json!([hi])),
            1,
            None,
        )
    }
    fn vectors(&mut self, values: &[Point]) -> usize {
        let (lo, hi) = bounds(values);
        self.push(
            values.iter().flatten().flat_map(|x| x.to_le_bytes()),
            5126,
            (json!(lo), json!(hi)),
            3,
            Some(34962),
        )
    }
    pub fn mesh(&mut self, i: usize, m: &Mesh, shape: Option<(&str, Vec<Point>)>) -> Result<()> {
        ensure!(self.doc["materials"][i]["name"] == m.name && !m.points.is_empty());
        let idx = self.push(
            m.indices.iter().flat_map(|x| x.to_le_bytes()),
            5125,
            (
                json!([m.indices.iter().min()]),
                json!([m.indices.iter().max()]),
            ),
            1,
            Some(34963),
        );
        let positions = self.vectors(&m.points);
        let normals = self.vectors(&m.normals);
        let mut mesh = json!({"name":m.name,"extras":{"layer":m.name},"primitives":[{"mode":4,"indices":idx,"material":i,"attributes":{"POSITION":positions,"NORMAL":normals}}]});
        if let Some((target, delta)) = shape {
            mesh["primitives"][0]["targets"] = json!([{"POSITION":self.vectors(&delta)}]);
            mesh["weights"] = json!([0.]);
            mesh["extras"]["targetNames"] = json!([target]);
        }
        self.doc["meshes"].as_array_mut().unwrap().push(mesh);
        self.doc["scenes"][0]["nodes"]
            .as_array_mut()
            .unwrap()
            .push(json!(i));
        self.doc["nodes"]
            .as_array_mut()
            .unwrap()
            .push(json!({"name":m.name,"mesh":i}));
        Ok(())
    }
    pub fn encode(&mut self) -> Result<Vec<u8>> {
        self.doc["buffers"] = json!([{"byteLength":self.data.len()}]);
        let mut header = serde_json::to_vec(&self.doc)?;
        header.resize(header.len().next_multiple_of(4), b' ');
        let mut bytes = b"glTF\x02\0\0\0".to_vec();
        for n in [28 + header.len() + self.data.len(), header.len()] {
            bytes.extend((n as u32).to_le_bytes());
        }
        bytes.extend(b"JSON");
        bytes.extend(header);
        bytes.extend((self.data.len() as u32).to_le_bytes());
        bytes.extend(b"BIN\0");
        bytes.extend(&self.data);
        Ok(bytes)
    }
}
pub fn bounds(points: &[Point]) -> (Point, Point) {
    (
        from_fn(|i| points.iter().map(|p| p[i]).fold(f32::INFINITY, f32::min)),
        from_fn(|i| {
            points
                .iter()
                .map(|p| p[i])
                .fold(f32::NEG_INFINITY, f32::max)
        }),
    )
}
