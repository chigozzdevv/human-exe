use super::{Face, V};
use human_tools::contact::projection;

pub struct Grid {
    pub origin: V,
    pub dims: [usize; 3],
    pub stride: [usize; 3],
}

impl Grid {
    pub fn new(origin: V, dims: [usize; 3]) -> Self {
        Self {
            origin,
            dims,
            stride: [1, dims[0], dims[0] * dims[1]],
        }
    }

    pub fn len(&self) -> usize {
        self.dims.iter().product()
    }

    pub fn occupancy(&self, faces: &[Face], envelope: bool) -> Vec<u8> {
        let mut inside = vec![0; self.len()];
        for d in 0..3 {
            let u = (d + 1) % 3;
            let v = (d + 2) % 3;
            let w = self.dims[u];
            let mut rows = vec![Vec::new(); w * self.dims[v]];
            for t in faces {
                let [a, b, c] = t.map(|p| p - self.origin);
                let low = a.inf(&b).inf(&c);
                let high = a.sup(&b).sup(&c);
                let x = b - a;
                let y = c - a;
                let det = x[u] * y[v] - x[v] * y[u];
                if det.abs() < 1e-12 {
                    continue;
                }
                for j in low[v].ceil() as usize..=(high[v].floor() as usize).min(self.dims[v] - 1) {
                    for i in low[u].ceil() as usize..=(high[u].floor() as usize).min(w - 1) {
                        let m = i as f64 - a[u];
                        let n = j as f64 - a[v];
                        let h = (m * y[v] - n * y[u]) / det;
                        let k = (n * x[u] - m * x[v]) / det;
                        if h >= 0. && k >= 0. && h + k <= 1. {
                            rows[j * w + i].push(a[d] + h * x[d] + k * y[d])
                        }
                    }
                }
            }
            for (i, row) in rows.iter_mut().enumerate() {
                row.sort_unstable_by(f64::total_cmp);
                let start = (i / w) * self.stride[v] + (i % w) * self.stride[u];
                if row.len() % 2 == 1 {
                    continue;
                }
                if envelope && row.len() > 2 {
                    row[1] = *row.last().unwrap();
                    row.truncate(2);
                }
                for pair in row.chunks_exact(2) {
                    for j in pair[0].ceil() as usize..(pair[1].ceil() as usize).min(self.dims[d]) {
                        inside[start + j * self.stride[d]] += 1;
                    }
                }
            }
        }
        for v in &mut inside {
            *v = u8::from(*v >= 2);
        }
        inside
    }

    pub fn trace(&self, occupied: &mut [u8], surfaces: &[Face], margin: f64) {
        for t in surfaces {
            let [a, b, c] = t.map(|p| p - self.origin);
            if (b - a).cross(&(c - a)).norm_squared() < 1e-12 {
                continue;
            }
            let pad = V::repeat(margin);
            let low = a.inf(&b).inf(&c) - pad;
            let high = a.sup(&b).sup(&c) + pad;
            let range = |k: usize| {
                low[k].ceil() as usize..=(high[k].floor() as usize).min(self.dims[k] - 1)
            };
            for k in range(2) {
                for j in range(1) {
                    let start = self.stride[2] * k + self.stride[1] * j;
                    for i in range(0) {
                        if occupied[start + i] != 0 {
                            continue;
                        }
                        let p = V::new(i as f64, j as f64, k as f64);
                        if (p - projection(p, [a, b, c])).norm_squared() < margin * margin {
                            occupied[start + i] = 1
                        }
                    }
                }
            }
        }
    }

    pub fn lower(&self, mask: &mut [u8]) {
        self.lines(1, |start, stride, count| {
            if let Some(i) = (0..count).rev().find(|i| mask[start + i * stride] != 0) {
                for j in 0..i {
                    mask[start + j * stride] = 1
                }
            }
        })
    }

    pub fn silhouette(&self, raw: &[f32]) -> Vec<f32> {
        let mut counts = vec![0; self.len()];
        for d in 0..3 {
            self.lines(d, |start, stride, count| {
                let occupied = |i: &usize| raw[start + *i * stride] > 0.;
                if let (Some(a), Some(b)) =
                    ((0..count).find(occupied), (0..count).rev().find(occupied))
                {
                    for i in a..=b {
                        counts[start + i * stride] += 1
                    }
                }
            })
        }
        for c in &mut counts {
            *c = u8::from(*c >= 2)
        }
        self.signed(&counts)
    }

    pub fn thoracic(&self, faces: &[Face], field: &[f32]) -> anyhow::Result<Vec<f32>> {
        let coords = |i: usize| {
            V::new(
                (i % self.dims[0]) as f64,
                ((i / self.stride[1]) % self.dims[1]) as f64,
                (i / self.stride[2]) as f64,
            )
        };
        let mut sum = V::zeros();
        let mut count = 0.;
        for (i, &v) in field.iter().enumerate() {
            if v > 7. {
                sum += coords(i);
                count += 1.
            }
        }
        anyhow::ensure!(count > 0., "Empty thoracic volume");
        let center = sum / count;
        let mut mask = vec![0; self.len()];
        self.trace(&mut mask, faces, 1.1);
        let mut projected = mask.clone();
        for (i, &m) in mask.iter().enumerate() {
            if m != 1 || field[i] < -15. {
                continue;
            }
            let mut p = coords(i);
            let ray = (p - center).normalize() * 0.66;
            for _ in 0..94 {
                p += ray;
                if (0..3).any(|k| p[k] < 0. || p[k] >= self.dims[k] as f64 - 1.) {
                    break;
                }
                let k = (0..3)
                    .map(|i| p[i].round() as usize * self.stride[i])
                    .sum::<usize>();
                projected[k] = 1;
            }
        }
        // Close gaps between ribs before reconstructing the costal surface.
        let dist = self.signed(&projected);
        for (i, v) in mask.iter_mut().enumerate() {
            *v = u8::from(dist[i] > -16.5)
        }
        let seal = self.signed(&mask);
        let mut gap = dist
            .into_iter()
            .zip(seal)
            .map(|(d, k)| (-d).min(16.5 - k))
            .collect::<Vec<_>>();
        let mut smooth = gap.clone();
        self.smooth(&mut smooth, 6);
        self.smooth(&mut smooth, 3);
        for (d, b) in gap.iter_mut().zip(smooth) {
            *d = d.min(b - 0.4)
        }
        Ok(gap)
    }

    pub fn expose(&self, mask: &mut [u8], field: &[f32]) {
        let mut prior = field.to_owned();
        self.smooth(&mut prior, 9);
        self.smooth(&mut prior, 6);
        let source = mask.to_vec();
        for (j, &blocked) in source.iter().enumerate() {
            if blocked == 0 || field[j] < -1.0 {
                continue;
            }
            let coordinate = |k: usize| (j / self.stride[k]) % self.dims[k];
            if (0..3).any(|k| coordinate(k) == 0 || coordinate(k) + 1 == self.dims[k]) {
                continue;
            }
            let direction = |s: usize| f64::from(prior[j - s] - prior[j + s]);
            let d = V::new(
                direction(1),
                direction(self.stride[1]),
                direction(self.stride[2]),
            );
            if d.norm_squared() < 1e-6 {
                continue;
            }
            let step = d.normalize() * 0.67;
            let mut p = V::new(
                coordinate(0) as f64,
                coordinate(1) as f64,
                coordinate(2) as f64,
            );
            for _ in 0..51 {
                p += step;
                if (0..3).any(|k| p[k] < 0. || p[k] >= self.dims[k] as f64 - 1.) {
                    break;
                }
                let k = (0..3)
                    .map(|i| p[i].round() as usize * self.stride[i])
                    .sum::<usize>();
                mask[k] = 1;
                if field[k] < -2.8 {
                    break;
                }
            }
        }
    }

    fn lines(&self, d: usize, mut f: impl FnMut(usize, usize, usize)) {
        let u = (d + 1) % 3;
        let v = (d + 2) % 3;
        for j in 0..self.dims[v] {
            for i in 0..self.dims[u] {
                f(
                    self.stride[v] * j + self.stride[u] * i,
                    self.stride[d],
                    self.dims[d],
                )
            }
        }
    }

    pub fn signed(&self, inside: &[u8]) -> Vec<f32> {
        let mut values = vec![1e6; self.len()];
        let n = *self.dims.iter().max().unwrap();
        let mut scratch = vec![0.; n];
        let mut sites = vec![0; n];
        let mut thresholds = vec![f32::NEG_INFINITY; n];
        for d in 0..3 {
            self.lines(d, |start, stride, count| {
                for j in 1..count {
                    let i = start + j * stride;
                    if inside[i] != inside[i - stride] {
                        values[i] = 0.;
                        values[i - stride] = 0.
                    }
                }
            });
        }
        // Each site contributes a parabola to the lower envelope of squared distances.
        for d in 0..3 {
            self.lines(d, |start, stride, count| {
                let mut last = 0;
                scratch[0] = values[start];
                for i in 1..count {
                    let a = values[start + i * stride];
                    scratch[i] = a;
                    loop {
                        let j = sites[last];
                        let cross =
                            (a - scratch[j] + (i * i - j * j) as f32) / (2 * (i - j)) as f32;
                        if cross > thresholds[last] {
                            last += 1;
                            sites[last] = i;
                            thresholds[last] = cross;
                            break;
                        }
                        last -= 1;
                    }
                }
                let mut j = 0;
                for i in 0..count {
                    while j < last && thresholds[j + 1] < i as f32 {
                        j += 1
                    }
                    let k = sites[j];
                    values[start + stride * i] = scratch[k] + (k.abs_diff(i).pow(2)) as f32;
                }
            });
        }
        for (i, v) in values.iter_mut().enumerate() {
            let d = (v.sqrt() + 0.5).min(32.);
            *v = if inside[i] != 0 { d } else { -d };
        }
        values
    }

    pub fn smooth(&self, values: &mut [f32], n: usize) {
        let mut temp = vec![0.; *self.dims.iter().max().unwrap()];
        for d in 0..3 {
            self.lines(d, |start, stride, count| {
                for (i, t) in temp.iter_mut().take(count).enumerate() {
                    *t = values[start + i * stride];
                }
                let mut total = temp[..n].iter().sum::<f32>();
                for i in 0..count {
                    if i + n < count {
                        total += temp[i + n]
                    }
                    if i > n {
                        total -= temp[i - n - 1]
                    }
                    values[start + i * stride] =
                        total / ((count.min(i + n + 1) - i.saturating_sub(n)) as f32)
                }
            });
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn distance_respects_voxel_boundaries_in_all_directions() {
        let grid = Grid::new(V::zeros(), [25, 19, 17]);
        let loc = |x: usize, y: usize, z: usize| x + 25 * (y + 19 * z);
        let mut mask = vec![0; grid.len()];
        mask[loc(11, 9, 8)] = 1;
        let field = grid.signed(&mask);
        assert_eq!(field[loc(11, 9, 8)], 0.5);
        assert_eq!(field[loc(11, 10, 8)], -0.5);
        let d = -(18.0_f32.sqrt() + 0.5);
        for offset in [
            [4, 0, 3],
            [0, 4, 3],
            [3, 4, 0],
            [4, 3, 0],
            [3, 0, 4],
            [0, 3, 4],
        ] {
            let [x, y, z] = offset;
            for i in [11 + x, 11 - x] {
                for j in [9 + y, 9 - y] {
                    for k in [8 + z, 8 - z] {
                        assert!((field[loc(i, j, k)] - d).abs() < 1e-6)
                    }
                }
            }
        }
    }

    #[test]
    fn diaphragm_closes_only_the_space_below_contact() {
        let grid = Grid::new(V::zeros(), [24, 21, 17]);
        let mut occupied = vec![0; grid.len()];
        let x = 7 + grid.stride[2] * 8;
        occupied[x + 9 * 24] = 1;
        grid.lower(&mut occupied);
        for i in 0..21 {
            assert_eq!(occupied[x + i * 24], u8::from(i <= 9));
            assert_eq!(occupied[x + i * 24 + 1], 0);
        }
        let mut constant = vec![3.; grid.len()];
        grid.smooth(&mut constant, 8);
        assert!(constant.iter().all(|&v| v == 3.));
    }
}
