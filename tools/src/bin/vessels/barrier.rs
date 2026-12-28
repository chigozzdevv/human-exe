use crate::mesh::{Branch, V, word};
use anyhow::{Result, ensure};
use human_tools::contact::{Contact, Wall};
use nalgebra::Matrix3;

struct Pose {
    p: V,
    jacobian: Matrix3<f64>,
}

fn vector(bytes: &mut &[u8]) -> Result<V> {
    let mut read = || -> Result<f64> { Ok(f32::from_bits(word(bytes)?) as f64) };
    let v = V::new(read()?, read()?, read()?);
    ensure!(v.norm() < 4200., "Invalid collision frame");
    Ok(v)
}

fn retain(row: &mut Vec<(V, f64)>, n: V, gap: f64) {
    if let Some((old, d)) = row.iter_mut().find(|(axis, _)| axis.dot(&n) > 0.9998) {
        if gap < *d {
            *d = gap;
            *old = n;
        }
    } else {
        row.push((n, gap));
    }
}

fn constrain(o: &mut Branch, wall: &Wall, pose: &[Pose]) {
    let at = |i: usize| {
        if pose.is_empty() {
            o.points[i]
        } else {
            pose[i].p
        }
    };
    for f in &o.faces {
        let tri = f.map(at);
        let threshold = 1.82;
        let mut best: Option<Contact> = None;
        let mut candidates = Vec::new();
        wall.neighbors(tri, threshold, |h| {
            if h.distance < 0.42 {
                candidates.push(h);
            } else if best.as_ref().is_none_or(|r| h.distance < r.distance) {
                best = Some(h);
            }
        });
        if candidates.is_empty() {
            candidates.extend(best);
        }
        for h in candidates {
            for &i in f {
                let mut normal = h.normal;
                if !pose.is_empty() {
                    normal = pose[i].jacobian.transpose() * normal;
                }
                let d = (at(i) - h.point).dot(&h.normal);
                let length = normal.norm().max(0.25);
                let room = (d - 0.046).max(0.) / length;
                retain(&mut o.planes[i], normal / length, room);
                o.limits[i] = o.limits[i].min(1.62 + 1.4 * d.max(0.));
            }
        }
    }
}

fn contact(o: &mut Branch, wall: &Wall, pose: &[Pose], s: &[V]) -> usize {
    let mut contacts = 0;
    for face in &o.faces {
        let vertices = face.map(|i| o.points[i]);
        let original = face.map(|i| s[i]);
        if vertices == original {
            continue;
        }
        let rest = face.map(|i| if pose.is_empty() { s[i] } else { pose[i].p });
        let moved = face.map(|i| {
            if pose.is_empty() {
                o.points[i]
            } else {
                pose[i].p + pose[i].jacobian * (o.points[i] - s[i])
            }
        });
        wall.intersecting(moved, |tri| {
            let Some(hit) = human_tools::contact::divider(rest, tri) else {
                return false;
            };
            if hit.distance < -0.0001 {
                return false;
            }
            contacts += 1;
            for (j, &i) in face.iter().enumerate() {
                let mut n = hit.normal;
                if !pose.is_empty() {
                    n = pose[i].jacobian.transpose() * n;
                }
                let d = (rest[j] - hit.point).dot(&hit.normal);
                let length = n.norm().max(0.25);
                let gap = (d - 0.087).max(0.) / length;
                o.planes[i].push((n / length, gap));
            }
            false
        });
    }
    contacts
}

pub fn barriers(
    mut bytes: &[u8],
    all: &mut [Branch],
    sources: Option<&[Vec<V>]>,
) -> Result<Vec<usize>> {
    let mut counts = vec![0; all.len()];
    while !bytes.is_empty() {
        let category = word(&mut bytes)?;
        let n = word(&mut bytes)? as usize;
        ensure!(
            category <= 3 && n > 0 && n * 36 <= bytes.len(),
            "Malformed tissue frame"
        );
        let mut triangles = Vec::with_capacity(n);
        for _ in 0..n {
            let [a, b, c] = [
                vector(&mut bytes)?,
                vector(&mut bytes)?,
                vector(&mut bytes)?,
            ];
            if (b - a).cross(&(c - a)).norm_squared() > 1e-15 {
                triangles.push([a, b, c]);
            }
        }
        let wall = Wall::new(&mut triangles);
        let mut at = 0;
        for (i, o) in all.iter_mut().enumerate() {
            let name = o.name.split('/').next().unwrap();
            if name == "lumen" {
                continue;
            }
            let leg = name.contains("_leg_");
            if category == 1
                && !leg
                && !name.contains("_arm_")
                && !["pelvis", "thorax", "abdomen", "aorta", "vena_cava_inferior"]
                    .iter()
                    .any(|s| name.ends_with(s))
            {
                continue;
            }
            if category == 3
                && (o.min.y > 1290. || o.max.y < 720. || o.min.x > 164. || o.max.x < -164.)
            {
                continue;
            }
            if category == 2 && !leg {
                continue;
            }
            let mut pose = vec![];
            if category == 2 {
                if at == 0 {
                    at = word(&mut bytes)? as usize;
                }
                ensure!(at >= o.points.len(), "Pose and vessel do not match");
                at -= o.points.len();
                pose.reserve(o.points.len());
                for _ in &o.points {
                    let p = vector(&mut bytes)?;
                    let jacobian = Matrix3::from_columns(&[
                        vector(&mut bytes)?,
                        vector(&mut bytes)?,
                        vector(&mut bytes)?,
                    ]);
                    pose.push(Pose { p, jacobian });
                }
            }
            if let Some(orig) = sources {
                counts[i] += contact(o, &wall, &pose, &orig[i]);
            } else {
                constrain(o, &wall, &pose);
            }
        }
        ensure!(at == 0, "Unused joint data");
    }
    Ok(counts)
}
