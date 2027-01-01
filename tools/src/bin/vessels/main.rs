use anyhow::{Context, Result, ensure};
use mesh::{Branch, Inlet};
use std::path::PathBuf;
mod barrier;
mod finish;
mod interior;
mod mesh;
mod protect;
mod repair;
mod separate;
mod shape;
mod steer;
#[cfg(test)]
mod tests;
mod volume;

#[derive(Debug)]
struct Crossing(String, String);

impl std::fmt::Display for Crossing {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "Unresolved crossing between {} and {}", self.0, self.1)
    }
}

impl std::error::Error for Crossing {}

fn check(all: &[Branch], initial: &[Vec<mesh::V>], volumes: &[Option<f64>]) -> Result<()> {
    let mut max_shift = 0_f64;
    let mut max_change = 0_f64;
    for (i, p) in all.iter().enumerate() {
        for (a, b) in p.points.iter().zip(&initial[i]) {
            max_shift = max_shift.max((a - b).norm());
        }
        if let Some(volume) = volumes[i] {
            let final_size = p.volume(&p.points);
            // Very small enclosed fragments use an absolute volume tolerance in cubic millimeters.
            let change = (final_size - volume).abs() / volume.abs().max(0.25);
            ensure!(
                change < 0.011,
                "Volume fell outside tolerance on {} ({volume:0.4} to {final_size:0.4})",
                p.name
            );
            max_change = max_change.max(change);
        }
        for r in all.iter().skip(i + 1) {
            if r.circuit == p.circuit || !p.overlaps(r) {
                continue;
            }
            ensure!(
                !interior::enclosed(p, r) && !interior::enclosed(r, p),
                "Nested surfaces on {} and {}",
                p.name,
                r.name
            );
            let (small, big) = if p.faces.len() < r.faces.len() {
                (p, r)
            } else {
                (r, p)
            };
            if let Some(face) = small
                .faces
                .iter()
                .find(|f| big.hull.intersects(f.map(|i| small.points[i])))
            {
                let point = small.points[face[0]];
                return Err(Crossing(p.name.clone(), r.name.clone())).with_context(|| {
                    format!(
                        "Vessel contact near ({:.2}, {:.2}, {:.2}) mm",
                        point.x, point.y, point.z
                    )
                });
            }
        }
    }
    println!(
        "Maximum wall adjustment {max_shift:0.3} mm, largest normalized volume error {:0.2}%",
        max_change * 100.
    );
    Ok(())
}

fn relocate(
    all: &mut [Branch],
    mut bytes: &[u8],
    source: &[Vec<mesh::V>],
    targets: &[Option<f64>],
) -> Result<()> {
    for (i, b) in all.iter_mut().enumerate() {
        if b.name.starts_with("lumen/") {
            continue;
        }
        let mut moved = false;
        for p in &mut b.points {
            let mut read = || -> Result<f64> { Ok(f32::from_bits(mesh::word(&mut bytes)?) as f64) };
            let q = mesh::V::new(read()?, read()?, read()?);
            ensure!(q.norm() < 10., "Invalid arm displacement on {}", b.name);
            if q.norm_squared() > 1.25f64.powi(2) {
                *p += q * (1. - (1.25 / q.norm()).powi(2));
                moved = true;
            }
        }
        if moved {
            protect::blend(b, &source[i], 8);
            if let Some(v) = targets[i] {
                volume::restore(b, &source[i], v);
                protect::clamp(b, &source[i]);
            }
            b.refresh();
        }
    }
    ensure!(bytes.is_empty(), "Unexpected displacement data");
    Ok(())
}

fn settle(all: &mut [Branch], initial: &[Vec<mesh::V>], target: &[Option<f64>]) -> Result<()> {
    let mut retries = 3;
    loop {
        for o in all.iter_mut() {
            o.quantize();
        }
        match check(all, initial, target) {
            Err(e) if retries > 0 && e.is::<Crossing>() => {
                retries -= 1;
                finish::finish(all, initial, target, true);
                volume::rebalance(all, initial, target);
            }
            result => return result,
        }
    }
}

fn refine(all: &mut [Branch], shift: &[u8], guards: &[u8], orig: &[f64]) -> Result<()> {
    let initial = all.iter().map(|o| o.points.clone()).collect::<Vec<_>>();

    let mut alive = vec![true; all.len()];
    let mut target = all
        .iter()
        .zip(&initial)
        .map(|(o, s)| (!o.protected() && volume::sealed(o)).then(|| o.volume(s)))
        .collect::<Vec<_>>();
    relocate(all, shift, &initial, &target)?;
    for k in 0..31 {
        let mut pairs = 0;
        let mut active = vec![false; all.len()];
        for i in 0..all.len() {
            let (l, r) = all.split_at_mut(i + 1);
            let p = &mut l[i];
            for (n, b) in r.iter_mut().enumerate() {
                let j = n + i + 1;
                if !alive[i] && !alive[j]
                    || p.circuit == b.circuit
                    || !p.overlaps(b)
                    || p.protected() && b.protected()
                {
                    continue;
                }
                let hit = if p.faces.len() < b.faces.len() {
                    separate::move_pair(p, b, k >= 15 && k % 10 != 5)
                } else {
                    separate::move_pair(b, p, k >= 15 && k % 10 != 5)
                };
                if hit > 0 {
                    active[i] = true;
                    active[j] = true;
                    pairs += 1;
                }
            }
        }
        for (i, o) in all.iter_mut().enumerate() {
            if active[i] && !o.protected() {
                protect::blend(o, &initial[i], if k < 15 { 4 } else { 2 });
                if let Some(v) = target[i] {
                    volume::restore(o, &initial[i], v);
                    protect::clamp(o, &initial[i]);
                }
                o.refresh();
            }
        }
        alive = active;
        if pairs == 0 {
            break;
        }
    }

    finish::finish(all, &initial, &target, false);
    // Re-evaluate tissue contact after displaced branches move outside their original neighborhood.
    for _ in 0..5 {
        let affected = barrier::barriers(guards, all, Some(&initial))?;
        let count = affected.iter().sum::<usize>();

        if count == 0 {
            break;
        }
        for (i, o) in all.iter_mut().enumerate() {
            if affected[i] == 0 {
                continue;
            }

            protect::blend(o, &initial[i], 3);
            if let Some(v) = target[i] {
                volume::restore(o, &initial[i], v);
                protect::clamp(o, &initial[i]);
            }
            o.refresh();
        }
        finish::finish(all, &initial, &target, false);
    }
    for o in all.iter_mut() {
        o.quantize();
    }
    barrier::barriers(guards, all, Some(&initial))?;
    volume::rebalance(all, &initial, &target);
    finish::finish(all, &initial, &target, true);
    for o in all.iter_mut() {
        o.quantize();
    }
    for (i, o) in all.iter().enumerate() {
        if o.liver.is_some() {
            target[i] = Some(orig[i]);
        }
    }
    volume::rebalance(all, &initial, &target);
    interior::release(all, &initial)?;
    shape::smooth(all, &initial, &target);
    settle(all, &initial, &target)?;
    for o in all.iter().filter(|q| q.liver.is_some()) {
        ensure!(
            o.hits(o).is_empty(),
            "Liver wall folded during fitting on {}",
            o.name
        );
    }

    let affected = barrier::barriers(guards, all, Some(&initial))?;
    for (i, count) in affected.iter().enumerate() {
        ensure!(
            *count == 0,
            "{} touches tissue in {count} places",
            all[i].name
        );
    }
    Ok(())
}

fn isolate(all: &mut [Branch]) -> Result<()> {
    let config: serde_json::Value =
        serde_json::from_str(include_str!("../../../../data/parameters/lobule.json"))?;
    let mut liver = Vec::new();
    for (key, role) in [
        ("portal", Inlet::Portal),
        ("artery", Inlet::Artery),
        ("vein", Inlet::HepaticVein),
    ] {
        let name = config[key].as_str().context("Missing hepatic branch")?;
        let mut indices = all.iter().enumerate().filter(|(_, o)| o.id() == name);
        let (i, o) = indices.next().context("Incomplete hepatic supply")?;
        ensure!(
            o.liver.is_none() && indices.next().is_none(),
            "Duplicate hepatic branch {name}"
        );
        all[i].liver = Some(role);
        repair::repair(&mut all[i]);
        liver.push(i);
    }
    for _ in 0..32 {
        let mut faces = 0;
        for (i, &first) in liver.iter().enumerate() {
            for &second in &liver[i + 1..] {
                let (l, r) = all.split_at_mut(first.max(second));
                let a = &mut l[first.min(second)];
                let b = &mut r[0];
                if !a.overlaps(b) {
                    continue;
                }
                faces += if first < second {
                    separate::move_pair(a, b, true)
                } else {
                    separate::move_pair(b, a, true)
                };
            }
        }
        if faces == 0 {
            break;
        }
    }
    for &i in &liver {
        let o = &all[i];
        ensure!(
            o.hits(o).is_empty() && liver.iter().all(|&j| i == j || o.hits(&all[j]).is_empty()),
            "Intersecting hepatic wall {}",
            o.id()
        );
    }
    Ok(())
}

fn main() -> Result<()> {
    let input = PathBuf::from(std::env::args_os().nth(1).context("Expected vessel mesh")?);
    let mut all = mesh::load(&std::fs::read(&input)?)?;
    protect::hold(&std::fs::read(input.with_extension("pipe"))?, &mut all)?;
    let guards = std::fs::read(input.with_extension("protect"))?;
    barrier::barriers(&guards, &mut all, None)?;
    let volume = all.iter().map(|o| o.volume(&o.points)).collect::<Vec<_>>();
    isolate(&mut all)?;
    let n = all.len();
    let primary = mesh::load(&std::fs::read(input.with_extension("fixed"))?)?;
    ensure!(
        primary.iter().all(|b| b.name.starts_with("lumen/")),
        "Invalid primary vessel"
    );
    all.extend(primary);
    if let Err(error) = refine(
        &mut all,
        &std::fs::read(input.with_extension("shift"))?,
        &guards,
        &volume,
    ) {
        if let Some(Crossing(a, b)) = error.downcast_ref::<Crossing>() {
            std::fs::write(input.with_extension("retry"), serde_json::to_vec(&[a, b])?)?;
        }
        return Err(error);
    }
    std::fs::write(input.with_extension("fit"), mesh::output(&all[..n])?)?;
    Ok(())
}
