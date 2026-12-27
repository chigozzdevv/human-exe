use super::{Grid, Input, V};
use anyhow::{Context, Result, ensure};
use std::{
    cmp::Reverse,
    collections::{BTreeMap, BinaryHeap},
    fs,
    path::Path,
};

const BLOCKED: u16 = u16::MAX;
const NONE: usize = usize::MAX;

struct Field {
    grid: Grid,
    depth: Vec<f32>,
    cost: Vec<u16>,
}

impl Field {
    fn xyz(&self, i: usize) -> V {
        let [w, h, _] = self.grid.dims;
        V::new((i % w) as f64, ((i / w) % h) as f64, (i / (w * h)) as f64) + self.grid.origin
    }
    fn region(&self, p: V, r: f64) -> Vec<usize> {
        let v = p - self.grid.origin;
        let mut out = Vec::new();
        let range = |d: usize| {
            ((v[d] - r).ceil() as usize)..=((v[d] + r).floor() as usize).min(self.grid.dims[d] - 1)
        };
        for k in range(2) {
            for j in range(1) {
                for i in range(0) {
                    let id = i + j * self.grid.stride[1] + k * self.grid.stride[2];
                    if (self.xyz(id) - p).norm_squared() <= r * r {
                        out.push(id)
                    }
                }
            }
        }
        out
    }
    fn root(&self, p: V) -> Result<usize> {
        self.region(p, 7.)
            .into_iter()
            .filter(|&i| self.cost[i] != BLOCKED)
            .min_by_key(|&i| {
                ((self.xyz(i) - p).norm() * 100. + self.cost[i] as f64 * 0.31) as usize
            })
            .context("No open vessel port in the lung")
    }
    fn neighbors(&self) -> Vec<(isize, u32)> {
        let stride = [
            1,
            self.grid.stride[1] as isize,
            self.grid.stride[2] as isize,
        ];
        let mut neighbors = Vec::new();
        for i in -1isize..=1 {
            for j in -1isize..=1 {
                for k in -1isize..=1 {
                    let d = (i * i + j * j + k * k) as usize;
                    if d > 0 {
                        neighbors.push((i + j * stride[1] + k * stride[2], [0, 100, 141, 173][d]))
                    }
                }
            }
        }
        neighbors
    }
    fn routes(&self, root: usize) -> Vec<u32> {
        let neighbors = self.neighbors();
        let mut scores = vec![u32::MAX; self.cost.len()];
        let mut heap = BinaryHeap::new();
        scores[root] = 0;
        heap.push(Reverse((0u32, root)));
        while let Some(Reverse((score, i))) = heap.pop() {
            if scores[i] < score {
                continue;
            }
            for &(offset, length) in &neighbors {
                let j = i.wrapping_add_signed(offset);
                if self.cost[j] == BLOCKED {
                    continue;
                }
                let added = length * (self.cost[i] as u32 + self.cost[j] as u32);
                let total = score.saturating_add(added);
                if scores[j] <= total {
                    continue;
                }
                scores[j] = total;
                heap.push(Reverse((total, j)));
            }
        }
        scores
    }

    // A branch can reuse a proximal vessel at a lower cost than growing a second independent route.
    fn tree(&self, root: usize, distance: &[u32], sites: &[(usize, usize)]) -> Result<Vec<usize>> {
        let n = self.cost.len();
        let mut work = sites.iter().map(|&(_, i)| i).collect::<Vec<_>>();
        work.sort_by_key(|&i| Reverse(distance[i]));
        let mut parent = vec![NONE; n];
        let mut length = vec![0u32; n];
        let mut children = vec![0u8; n];
        let mut branch = vec![false; n];
        let mut scores = vec![u32::MAX; n];
        let mut next = vec![NONE; n];
        let mut active = Vec::new();
        let mut queue = BinaryHeap::new();
        let neighbors = self.neighbors();
        parent[root] = root;
        for tip in work {
            if parent[tip] != NONE {
                continue;
            }
            for i in active.drain(..) {
                scores[i] = u32::MAX
            }
            active.push(tip);
            queue.clear();
            queue.push(Reverse((0, 0u32, tip)));
            scores[tip] = 0;
            let mut best = u32::MAX;
            let mut found = NONE;
            while let Some(Reverse((possible, score, i))) = queue.pop() {
                if possible >= best {
                    break;
                }
                if scores[i] < score {
                    continue;
                }
                if parent[i] != NONE {
                    let penalty = if children[i] > 1 {
                        300_000
                    } else if branch[i] {
                        54_000
                    } else {
                        0
                    };
                    let total = score + length[i] / 2 + penalty;
                    if total < best {
                        best = total;
                        found = i
                    }
                    continue;
                }
                for &(off, len) in &neighbors {
                    let j = i.wrapping_add_signed(off);
                    if distance[j] == u32::MAX {
                        continue;
                    }
                    let cost = len * (self.cost[i] as u32 + self.cost[j] as u32);
                    let total = score + cost;
                    let lower = total + distance[j] / 2;
                    if scores[j] <= total || lower >= best {
                        continue;
                    }
                    if scores[j] == u32::MAX {
                        active.push(j)
                    }
                    next[j] = i;
                    scores[j] = total;
                    queue.push(Reverse((lower, total, j)));
                }
            }
            ensure!(found != NONE, "Missing vascular return at region {}", tip);
            if children[found] > 0 {
                for i in self.region(self.xyz(found), 2.6) {
                    branch[i] = true
                }
            }
            let mut j = found;
            while j != tip {
                let child = next[j];
                children[j] += 1;
                parent[child] = j;
                length[child] = length[j] + scores[j] - scores[child];
                j = child;
            }
        }
        Ok(parent)
    }
    fn sites(&self, tips: &[V], previous: &[u32]) -> Vec<(usize, usize)> {
        let mut cells = BTreeMap::new();
        for (id, &t) in tips.iter().enumerate() {
            let key = t.map(|x| (x / 20.).floor() as i32);
            let center = key.map(|x| 20. * x as f64 + 10.);
            for j in self.region(t, 4.9) {
                if previous[j] == u32::MAX || self.depth[j] < 2.3 {
                    continue;
                }
                let q = self.xyz(j);
                let cost =
                    (q - center).norm() + (t - q).norm() * 0.7 + f64::from(self.cost[j]) * 0.018;
                let slot =
                    cells
                        .entry([key.x, key.y, key.z])
                        .or_insert((f64::INFINITY, NONE, NONE));
                if cost < slot.0 {
                    *slot = (cost, id, j)
                }
            }
        }
        let mut results: Vec<(usize, usize)> = Vec::new();
        for (_, (_, tip, q)) in cells {
            if results
                .iter()
                .all(|&(i, p)| i != tip && (self.xyz(p) - self.xyz(q)).norm_squared() > 72.)
            {
                results.push((tip, q))
            }
        }
        results
    }
    fn protect(&mut self, used: &[usize]) {
        for &i in used {
            for j in self.region(self.xyz(i), 3.7) {
                let d = (self.xyz(i) - self.xyz(j)).norm_squared();
                let cost = &mut self.cost[j];
                if d < 5. {
                    *cost = BLOCKED
                } else if *cost != BLOCKED {
                    *cost = cost.saturating_add(if d < 9. { 92 } else { 22 })
                }
            }
        }
    }
}

fn used(sites: &[(usize, usize)], parent: &[usize]) -> Vec<usize> {
    let mut seen = vec![false; parent.len()];
    let mut out = vec![];
    for &(_, mut i) in sites {
        while !seen[i] {
            seen[i] = true;
            out.push(i);
            i = parent[i];
        }
    }
    out
}

fn voxelize(
    grid: Grid,
    walls: &BTreeMap<String, Vec<super::Face>>,
    inlet: V,
    outlet: V,
) -> Result<Field> {
    let inside = grid.occupancy(walls.get("lobes").context("Missing lung lobes")?, false);
    let depth = grid.signed(&inside);
    let mut blocked = vec![0; grid.len()];
    for (name, pad) in [
        ("blood", 1.65),
        ("small", 1.27),
        ("organs", 2.15),
        ("air", 1.65),
    ] {
        grid.trace(
            &mut blocked,
            walls.get(name).context("Incomplete thoracic surfaces")?,
            pad,
        )
    }
    let mut field = Field {
        cost: vec![BLOCKED; grid.len()],
        grid,
        depth,
    };
    for (i, &b) in blocked.iter().enumerate() {
        if b != 0 {
            continue;
        }
        let p = field.xyz(i);
        let lung = field.depth[i];
        if lung < 1.6 && ((p - inlet).norm().min((p - outlet).norm()) > 51. || lung < -3.9) {
            continue;
        }
        let v = p - field.grid.origin;
        if (0..3).any(|k| v[k] < 1.1 || v[k] > (field.grid.dims[k] - 2) as f64) {
            continue;
        }
        let noise = (p.x * 0.139 + p.z * 0.087).sin() * (p.y * 0.177 - p.x * 0.038).cos();
        let unit = 96. + noise * 11. + (8. - lung.clamp(0., 8.)) as f64 * 6.;
        field.cost[i] = if lung < 0. {
            615
        } else if lung < 1.65 {
            312
        } else {
            unit as u16
        };
    }
    Ok(field)
}

pub fn build(file: &Path) -> Result<()> {
    let data = fs::read(file)?;
    let mut input = Input(&data);
    let grid = input.grid()?;
    let source = input.point()?;
    let sink = input.point()?;
    let count = input.number()?;
    ensure!(count > 0 && count < 20000, "Missing terminal airways");
    let tips = (0..count)
        .map(|_| input.point())
        .collect::<Result<Vec<_>>>()?;
    let walls = input.walls()?;
    let mut field = voxelize(grid, &walls, source, sink)?;
    let start = field.root(source)?;
    let shortest = field.routes(start);
    let sites = field.sites(&tips, &shortest);
    let direction = field.tree(start, &shortest, &sites)?;
    drop(shortest);
    let total = sites.len();
    let supply = used(&sites, &direction);
    field.protect(&supply);
    let end = field.root(sink)?;
    let return_cost = field.routes(end);
    let mut pairs = Vec::new();
    for (tip, i) in sites {
        let p = field.xyz(i);
        if let Some(j) = field
            .region(p, 4.55)
            .into_iter()
            .filter(|&j| return_cost[j] != u32::MAX && field.depth[j] > 1.8)
            .min_by_key(|&j| {
                ((p - field.xyz(j)).norm() * 100.) as usize + field.cost[j] as usize / 3
            })
        {
            pairs.push((tip, i, j))
        }
    }
    let outlets = pairs.iter().map(|p| (p.0, p.2)).collect::<Vec<_>>();
    let upstream = field.tree(end, &return_cost, &outlets)?;
    let drain = used(&outlets, &upstream);
    println!(
        "{} | {} of {} terminal regions | branches {} + {} | root offsets {:.1} and {:.1} mm",
        file.display(),
        pairs.len(),
        total,
        supply.len(),
        drain.len(),
        (source - field.xyz(start)).norm(),
        (sink - field.xyz(end)).norm()
    );
    ensure!(pairs.len() > 24, "Insufficient pulmonary territories");
    let extract = |node: usize, parent: &[usize]| {
        let mut i = node;
        let mut path = vec![];
        loop {
            let q = field.xyz(i);
            path.push([q.x, q.y, q.z]);
            if i == parent[i] {
                break;
            }
            i = parent[i];
        }
        path
    };
    let mut records = Vec::new();
    for (tip, i, j) in pairs {
        records.push((tip, extract(i, &direction), extract(j, &upstream)));
    }
    fs::write(file.with_extension("paths"), serde_json::to_vec(&records)?)?;
    Ok(())
}
