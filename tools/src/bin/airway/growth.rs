use super::Grid;

impl Grid {
    // A voxel may join the lumen only when its contact patch is a single disk.
    fn attached(&self, i: usize, z: usize) -> bool {
        let w = self.width;
        let rows = &self.rows;
        let pair = |k: usize| [rows[i - k].at(z) >= 128, rows[i + k].at(z) >= 128];
        let x = pair(1);
        let y = pair(w);
        let depth = [rows[i].at(z - 1) >= 128, rows[i].at(z + 1) >= 128];
        let faces = [x, y, depth];
        let count = faces.iter().flatten().filter(|&&a| a).count();
        if count == 0
            || count == 6
            || ((count == 2 || count == 4) && faces.iter().all(|a| a[0] == a[1]))
        {
            return false;
        }
        for (a, &along_x) in x.iter().enumerate() {
            let u = i + 2 * a - 1;
            for (b, &along_y) in y.iter().enumerate() {
                let r = i + (2 * b) * w - w;
                let j = r + 2 * a - 1;
                if !along_x && !along_y && rows[j].at(z) >= 128 {
                    return false;
                }
                for (c, &along_z) in depth.iter().enumerate() {
                    if along_z {
                        continue;
                    }
                    let k = z + 2 * c - 1;
                    if !along_x && rows[u].at(k) >= 128
                        || !along_y && rows[r].at(k) >= 128
                        || !along_x && !along_y && rows[j].at(k) >= 128
                    {
                        return false;
                    }
                }
            }
        }
        true
    }
    pub fn extend(&mut self, target: &Grid) {
        let mut queue = Vec::new();
        let mut candidates = Vec::new();
        let w = self.width;
        for (i, col) in self.rows.iter_mut().enumerate() {
            let dst = &target.rows[i];
            if dst.data.is_empty() {
                continue;
            }
            col.include(dst.start, dst.end());
            for z in dst.start..dst.end() {
                let value = &mut col.data[z - col.start];
                if dst.at(z) < 128 || *value >= 128 {
                    *value = (*value).max(dst.at(z));
                } else {
                    *value = 0;
                    candidates.push((i, z));
                }
            }
        }
        for &(i, z) in &candidates {
            if self.rows[i].at(z - 1) >= 128
                || self.rows[i].at(z + 1) >= 128
                || [i - w, i - 1, i + 1, i + w]
                    .iter()
                    .any(|&k| self.rows[k].at(z) >= 128)
            {
                let col = &mut self.rows[i];
                col.data[z - col.start] = 1;
                queue.push((i, z));
            }
        }
        let mut next = Vec::new();
        let mut deferred = Vec::new();
        while !queue.is_empty() {
            for &(i, z) in &queue {
                if !self.attached(i, z) {
                    deferred.push((i, z));
                    continue;
                }
                let row = &mut self.rows[i];
                row.data[z - row.start] = target.rows[i].at(z);
                for (j, k) in [
                    (i - 1, z),
                    (i + 1, z),
                    (i - w, z),
                    (i + w, z),
                    (i, z - 1),
                    (i, z + 1),
                ] {
                    if target.rows[j].at(k) >= 128 && self.rows[j].at(k) == 0 {
                        let row = &mut self.rows[j];
                        row.data[k - row.start] = 1;
                        next.push((j, k));
                    }
                }
            }
            if deferred.len() == queue.len() {
                break;
            }
            queue.clear();
            queue.append(&mut deferred);
            queue.append(&mut next);
        }
        for (i, z) in candidates {
            let col = &mut self.rows[i];
            if col.at(z) < 128 {
                col.data[z - col.start] = 0;
            }
        }
    }
}
