use crate::mesh::{Branch, V};
pub fn repair(o: &mut Branch) {
    if o.trunk {
        return;
    }
    let mut hits = o.hits(o);
    if hits.is_empty() {
        return;
    }
    let graph = o.neighbours();
    let before = o.points.clone();
    let volume = o.volume(&before).abs();
    for _ in 0..14 {
        let mut weights = vec![0.; o.points.len()];
        for i in hits.iter().flatten().copied() {
            weights[i] = 0.52;
            for &j in &graph[i] {
                if weights[j] == 0. {
                    weights[j] = 0.135;
                }
            }
        }
        let mut update = Vec::new();
        for (i, w) in weights.into_iter().enumerate() {
            if w == 0. {
                continue;
            }
            let v = o.points[i];
            let mut sum = 0.;
            let mut force = V::zeros();
            for &j in &graph[i] {
                let d = o.points[j] - v;
                let k = d.norm().max(0.17).recip();
                sum += k;
                force += d * k;
            }
            update.push((i, v + force * (w / sum)));
        }
        for (i, v) in update {
            o.points[i] = v;
        }
        crate::protect::clamp(o, &before);
        o.refresh();
        hits = o.hits(o);
        if hits.is_empty()
            && (o.volume(&o.points).abs() - volume).abs() < (0.064 * volume).max(0.01)
        {
            return;
        }
    }
    o.points = before;
    o.refresh();
}
