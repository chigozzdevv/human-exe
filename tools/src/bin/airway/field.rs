use super::{Face, V};
use anyhow::{Result, ensure};

enum Coverage {
    Quadrant,
    Union,
}

#[derive(Default)]
pub struct Column {
    pub start: usize,
    pub data: Vec<u8>,
}

impl Column {
    pub fn end(&self) -> usize {
        self.start + self.data.len()
    }
    #[inline]
    pub fn at(&self, z: usize) -> u8 {
        self.data
            .get(z.wrapping_sub(self.start))
            .copied()
            .unwrap_or(0)
    }
    pub(super) fn include(&mut self, lo: usize, hi: usize) {
        if self.data.is_empty() {
            self.start = lo;
        }
        if lo < self.start {
            let d = self.start - lo;
            let n = self.data.len();
            self.data.resize(n + d, 0);
            self.data.copy_within(0..n, d);
            self.data[..d].fill(0);
            self.start = lo;
        }
        if hi > self.end() {
            self.data.resize(hi - self.start, 0);
        }
    }
    fn span(&mut self, lo: f64, hi: f64, mode: Coverage) {
        if hi <= lo {
            return;
        }
        let a = (lo + 0.5) as usize;
        let b = (hi + 0.5) as usize;
        self.include(a, b + 1);
        for z in a..=b {
            let t = z as f64;
            let cover = (hi.min(t + 0.5) - lo.max(t - 0.5)).max(0.);
            let value = &mut self.data[z - self.start];
            *value = match mode {
                Coverage::Quadrant => value.saturating_add((63. * cover).round() as u8),
                Coverage::Union => (*value).max((252. * cover).round() as u8),
            };
        }
    }
}

pub struct Grid {
    pub origin: V,
    pub pitch: f64,
    pub width: usize,
    pub height: usize,
    pub depth: usize,
    pub rows: Vec<Column>,
}

type Hit = (f64, i8);

impl Grid {
    pub fn new(lo: V, hi: V, pitch: f64) -> Result<Self> {
        let origin = lo - V::new(7.193, 7.317, 7.253);
        let n = ((hi + V::repeat(7.2) - origin) / pitch).map(|x| x.ceil() as usize);
        ensure!(n.x * n.y < 5_000_000 && n.z < 2050 && n.x * n.y * n.z < 4_000_000_000);
        Ok(Self {
            origin,
            pitch,
            width: n.x,
            height: n.y,
            depth: n.z,
            rows: (0..n.x * n.y).map(|_| Column::default()).collect(),
        })
    }
    fn raster(&self, faces: &[Face], rows: &mut [Vec<Hit>], offset: V) {
        for face in faces {
            let [a, b, c] = face.map(|p| (p - self.origin) / self.pitch - offset);
            let lo = a.inf(&b).inf(&c);
            let hi = a.sup(&b).sup(&c);
            let u = b - a;
            let v = c - a;
            let det = u.x * v.y - v.x * u.y;
            if det.abs() < 1e-11 {
                continue;
            }
            let sign = if det > 0. { 1 } else { -1 };
            for y in lo.y.ceil() as usize..=hi.y as usize {
                let dy = y as f64 - a.y;
                for x in lo.x.ceil() as usize..=hi.x as usize {
                    let dx = x as f64 - a.x;
                    let f = (dx * v.y - dy * v.x) / det;
                    let g = (dy * u.x - dx * u.y) / det;
                    if f >= 0. && g >= 0. && f + g <= 1. {
                        rows[y * self.width + x].push((a.z + f * u.z + g * v.z, sign));
                    }
                }
            }
        }
    }
    pub fn coat(&mut self, windpipe: &[Face], bronchi: &[Face], fork: f64) {
        let mut rows: Vec<Vec<Hit>> = (0..self.rows.len()).map(|_| Vec::new()).collect();
        for x in [-0.25, 0.25] {
            for y in [-0.25, 0.25] {
                let offset = V::new(x, y, 0.);
                self.raster(windpipe, &mut rows, offset);
                for (k, list) in rows.iter_mut().enumerate() {
                    if list.is_empty() {
                        continue;
                    }
                    let level = (k / self.width) as f64;
                    if self.origin.y + level * self.pitch > fork + 3. {
                        let first = list.iter().map(|x| x.0).fold(f64::INFINITY, f64::min);
                        let last = list.iter().map(|x| x.0).fold(f64::NEG_INFINITY, f64::max);
                        list.clear();
                        list.extend([(first, -1), (last, 1)]);
                    }
                }
                self.raster(bronchi, &mut rows, offset);
                for (k, list) in rows.iter_mut().enumerate() {
                    list.sort_unstable_by(|a, b| a.0.total_cmp(&b.0));
                    let mut depth = 0i32;
                    let mut start = 0.;
                    for &(z, side) in list.iter() {
                        if depth == 0 {
                            start = z;
                        }
                        depth += i32::from(side);
                        if depth == 0 {
                            self.rows[k].span(start, z, Coverage::Quadrant);
                        }
                    }
                    list.clear();
                }
            }
        }
    }
    pub fn join(&mut self, a: V, b: V, from: f64, to: f64) -> Result<()> {
        let steps = ((a - b).norm() / (from.min(to) * 0.46)).ceil().max(1.) as usize;
        for k in 0..=steps {
            let t = k as f64 / steps as f64;
            let c = (a.lerp(&b, t) - self.origin) / self.pitch;
            let r = (from + (to - from) * t) / self.pitch;
            let lo = c.add_scalar(-r);
            let hi = c.add_scalar(r);
            ensure!(
                lo.min() > 2.
                    && hi.x < self.width as f64 - 3.
                    && hi.y < self.height as f64 - 3.
                    && hi.z < self.depth as f64 - 3.
            );
            for y in lo.y.ceil() as usize..=hi.y as usize {
                let prev = r * r - (y as f64 - c.y).powi(2);
                for x in lo.x.ceil() as usize..=hi.x as usize {
                    let gap = prev - (x as f64 - c.x).powi(2);
                    if gap <= 0. {
                        continue;
                    }
                    let d = gap.sqrt();
                    self.rows[x + y * self.width].span(c.z - d, c.z + d, Coverage::Union);
                }
            }
        }
        Ok(())
    }
    pub fn soften(&mut self) {
        let mut work = Vec::new();
        for col in &mut self.rows {
            if col.data.is_empty() {
                continue;
            }
            work.clear();
            for z in col.start..col.end() {
                let a =
                    u16::from(col.at(z - 1)) + 3 * u16::from(col.at(z)) + u16::from(col.at(z + 1));
                work.push(((a + 2) / 5) as u8);
            }
            col.data.copy_from_slice(&work);
        }
        for stride in [1, self.width] {
            let mut next: Vec<Column> = (0..self.rows.len()).map(|_| Column::default()).collect();
            for (k, dst) in next
                .iter_mut()
                .enumerate()
                .take(self.rows.len() - stride)
                .skip(stride)
            {
                let [a, b, c] = [
                    &self.rows[k - stride],
                    &self.rows[k],
                    &self.rows[k + stride],
                ];
                if b.data.is_empty() && (a.data.is_empty() || c.data.is_empty()) {
                    continue;
                }
                let mut start = self.depth;
                let mut end = 0;
                for row in [a, b, c] {
                    if !row.data.is_empty() {
                        start = start.min(row.start);
                        end = end.max(row.end());
                    }
                }
                dst.start = start;
                dst.data.reserve_exact(end - start);
                for z in start..end {
                    let sum = u16::from(a.at(z)) + 3 * u16::from(b.at(z)) + u16::from(c.at(z));
                    dst.data.push(((sum + 2) / 5) as u8);
                }
            }
            self.rows = next;
        }
    }
    pub fn resolve(&mut self) -> Result<()> {
        for _ in 0..12 {
            let mut add = Vec::new();
            for (i, row) in self.rows.iter().enumerate() {
                for (k, &value) in row.data.iter().enumerate() {
                    if value < 128 {
                        continue;
                    }
                    let z = k + row.start;
                    for step in [1, self.width] {
                        let next = &self.rows[i + step];
                        if next.at(z) >= 128 {
                            continue;
                        }
                        for m in [z - 1, z + 1] {
                            if row.at(m) < 128 && next.at(m) >= 128 {
                                add.push((i + step, z));
                            }
                        }
                    }
                    if self.rows[i + 1].at(z) < 128 {
                        for offset in [i + self.width, i - self.width] {
                            if self.rows[offset].at(z) < 128 && self.rows[offset + 1].at(z) >= 128 {
                                add.push((i + 1, z));
                            }
                        }
                    }
                }
            }
            for (i, row) in self.rows.iter().enumerate() {
                if row.data.is_empty() {
                    continue;
                }
                let corners = [i, i + 1, i + self.width, i + self.width + 1];
                for z in row.start - 1..row.end() {
                    if z == 0 {
                        continue;
                    }
                    let mut mask = 0u8;
                    for (j, &corner) in corners.iter().enumerate() {
                        let r = &self.rows[corner];
                        mask |= u8::from(r.at(z) >= 128) << j;
                        mask |= u8::from(r.at(z + 1) >= 128) << (j + 4);
                    }
                    if matches!(mask, 0x81 | 0x42 | 0x24 | 0x18 | 0x7e | 0xbd | 0xdb | 0xe7) {
                        let k = if mask.count_ones() == 2 {
                            (mask.trailing_zeros() ^ 1) as usize
                        } else {
                            mask.trailing_ones() as usize
                        };
                        add.push((corners[k % 4], z + k / 4));
                    }
                }
            }
            if add.is_empty() {
                return Ok(());
            }
            for (i, z) in add {
                self.rows[i].include(z, z + 1);
                let k = z - self.rows[i].start;
                self.rows[i].data[k] = 154;
            }
        }
        anyhow::bail!("Ambiguous airway cross section")
    }
}
