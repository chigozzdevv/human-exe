use crate::mesh::{Branch, V};
use anyhow::{Context, Result, ensure};

pub fn enclosed(inner: &Branch, outer: &Branch) -> bool {
    (0..3).all(|k| inner.min[k] >= outer.min[k] && inner.max[k] <= outer.max[k])
        && inner.points.iter().all(|&v| outer.hull.contains(v))
}

// A small fragment can lie wholly inside another circuit without touching its wall.
pub fn release(all: &mut [Branch], source: &[Vec<V>]) -> Result<()> {
    for (i, reference) in source.iter().enumerate() {
        let (left, right) = all.split_at_mut(i);
        let (o, rest) = right.split_first_mut().unwrap();
        if o.protected() || o.trunk {
            continue;
        }
        for p in left.iter().chain(rest.iter()) {
            if p.circuit == o.circuit || !enclosed(o, p) {
                continue;
            }
            let center = (o.min + o.max) * 0.5;
            let nearest = p
                .hull
                .nearest(center, 8.6)
                .context("Enclosed branch exceeds displacement bound")?;
            let normal = (nearest.point - center)
                .try_normalize(1e-9)
                .context("Ambiguous vessel boundary")?;
            let reach = o
                .points
                .iter()
                .map(|q| (center - q).dot(&normal))
                .fold(0_f64, f64::max);
            let offset = nearest.point - center + normal * (reach + 0.12);
            for q in &mut o.points {
                *q += offset;
            }
            crate::protect::clamp(o, reference);
            o.quantize();
            ensure!(
                !enclosed(o, p),
                "Could not release {} from {}",
                o.name,
                p.name
            );
        }
    }
    Ok(())
}
