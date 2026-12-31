use super::{
    check,
    mesh::{self, Branch, V},
    protect, relocate, volume,
};
use human_tools::contact::{divider, overlap, projection};

fn tetrahedron() -> Branch {
    Branch::new(
        "vessel/artery".to_owned(),
        0,
        false,
        vec![V::zeros(), V::x(), V::y(), V::z()],
        vec![[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]],
    )
}

#[test]
fn open_rim_has_no_enclosed_volume() {
    let mut b = tetrahedron();
    assert!(volume::sealed(&b));
    assert!((b.volume(&b.points) - 1. / 6.).abs() < 1e-10);
    b.faces.pop();
    assert!(!volume::sealed(&b));
}

#[test]
fn walls_distinguish_interior_faces_and_adjacent_edges() {
    let t = tetrahedron();
    let p = V::new(0.25, 0.25, 0.25);
    assert!(t.hull.contains(p));
    assert!(!t.hull.contains(p * 2.));
    assert!(t.hits(&t).is_empty());
    let a = [V::zeros(), V::x(), V::y()];
    let b = [p, p - V::z(), V::new(0.51, 0.26, 0.25)];
    assert!(overlap(a, b) && overlap(b, a));
    assert!(divider(a, b).is_some_and(|s| s.distance < 0.));
    let far = a.map(|q| q + V::z());
    let s = divider(far, a).unwrap();
    assert!((s.distance - 1.).abs() < 1e-10);
    assert!((projection(p, a) - V::new(0.25, 0.25, 0.)).norm() < 1e-9);
    assert_eq!(projection(V::new(-1., -1., 0.), a), V::zeros());
}

#[test]
fn conduits_can_merge_only_in_their_own_circuit() {
    let mut a = tetrahedron();
    let mut b = tetrahedron();
    for p in &mut b.points {
        *p += V::repeat(0.123);
    }
    b.refresh();
    a.quantize();
    let source = vec![a.points.clone(), b.points.clone()];
    let mut pair = [a, b];
    assert!(check(&pair, &source, &[None; 2]).is_ok());
    for side in [1, 2] {
        pair[1].circuit = side;
        assert!(check(&pair, &source, &[None; 2]).is_err());
    }
    for p in &mut pair[1].points {
        p.z += 1.;
    }
    pair[1].quantize();
    assert!(check(&pair, &source, &[None; 2]).is_ok());
}

#[test]
fn clearance_survives_rounding_next_to_a_fixed_vessel() {
    let mut a = tetrahedron();
    let mut b = tetrahedron();
    a.name = "lumen/artery".to_owned();
    b.name = "vein/branch".to_owned();
    b.circuit = 1;
    for p in &mut a.points {
        p.y += 1100.;
    }
    for p in &mut b.points {
        *p += V::new(0.25, 1100.25, 0.499);
    }
    a.quantize();
    b.quantize();
    let mut branches = [a, b];
    let start = branches.each_ref().map(|b| b.points.clone());
    let targets = start.each_ref().map(|p| Some(branches[0].volume(p)));
    let error = check(&branches, &start, &targets).unwrap_err();
    let pair = error.downcast_ref::<super::Crossing>().unwrap();
    assert_eq!(pair.0, branches[0].name);
    assert_eq!(pair.1, branches[1].name);
    super::finish::finish(&mut branches, &start, &targets, true);
    for branch in &mut branches {
        branch.quantize();
    }
    assert_eq!(branches[0].points, start[0]);
    check(&branches, &start, &targets).unwrap();
}

#[test]
fn displaced_wall_respects_tissue_planes_and_motion_limit() {
    let mut b = tetrahedron();
    let rest = b.points.clone();
    b.planes[0].push((V::x(), 0.15));
    b.planes[0].push((-V::z(), 0.03));
    b.limits[1] = 0.28;
    b.points[0] = V::new(-2., 0.5, 1.);
    b.points[1] += V::y() * 4.;
    protect::clamp(&mut b, &rest);
    assert!((b.points[0] - V::new(-0.15, 0.5, 0.03)).norm() < 1e-10);
    assert!((b.points[1] - rest[1]).norm() <= 0.28);
}

#[test]
fn malformed_surface_and_registration_are_rejected() {
    let mut parts = [tetrahedron()];
    let source = vec![parts[0].points.clone()];
    let mut bytes = Vec::new();
    for k in [2_u32, 3, 3, 0, 0] {
        bytes.extend(k.to_le_bytes());
    }
    bytes.extend(b"ab");
    for p in [V::zeros(), V::x(), V::y()] {
        for v in p.iter() {
            bytes.extend((*v as f32).to_le_bytes());
        }
    }
    for k in [0_u32, 1, 2] {
        bytes.extend(k.to_le_bytes());
    }
    assert!(mesh::load(&bytes).is_ok());
    for n in 0..bytes.len() {
        assert!(mesh::load(&bytes[..n]).is_err())
    }
    let at = bytes.len() - 4;
    bytes[at] = 3;
    assert!(mesh::load(&bytes).is_err());
    assert!(protect::hold(&[5, 0, 0, 0], &mut parts).is_err());
    assert!(relocate(&mut parts, &[0; 47], &source, &[None]).is_err());
    assert!(relocate(&mut parts, &[0; 49], &source, &[None]).is_err());
    assert!(relocate(&mut parts, &[255; 48], &source, &[None]).is_err());
}

#[test]
fn compensation_reduces_volume_error_without_moving_registered_openings() {
    let mut b = tetrahedron();
    let source = vec![b.points.clone()];
    let target = vec![Some(b.volume(&b.points))];
    b.points[3].z = 0.8;
    b.limits[0] = 0.;
    let mut all = [b];
    volume::rebalance(&mut all, &source, &target);
    let [b] = all;
    assert_eq!(b.points[0], source[0][0]);
    assert!((b.volume(&b.points) - target[0].unwrap()).abs() < 0.002);
}

#[test]
fn enclosed_vein_moves_clear_even_without_a_surface_crossing() {
    let mut artery = tetrahedron();
    artery.trunk = true;
    let mut vein = tetrahedron();
    vein.name = "vein/fragment".into();
    vein.circuit = 1;
    for q in &mut vein.points {
        *q = *q * 0.026 + V::new(0.086, 0.23, 0.29);
    }
    vein.refresh();
    assert!(vein.hits(&artery).is_empty());
    let mut all = [artery, vein];
    let source = all.iter().map(|o| o.points.clone()).collect::<Vec<_>>();
    let initial = all[1].volume(&all[1].points);
    let values = [None, Some(initial)];
    assert!(check(&all, &source, &values).is_err());
    super::interior::release(&mut all, &source).unwrap();
    assert_eq!(all[0].points, source[0]);
    assert!(all[1].points.iter().all(|&p| !all[0].hull.contains(p)));
    assert!((all[1].volume(&all[1].points) - initial).abs() < 1e-9);
    check(&all, &source, &values).unwrap();
}

#[test]
fn relaxation_reduces_area_error_on_an_open_fragment() {
    let mut b = tetrahedron();
    b.faces.pop();
    let source = vec![b.points.clone()];
    let initial = super::shape::area(&b, &b.points);
    b.points[1].x = 1.25;
    b.refresh();
    let mut all = [b];
    super::shape::smooth(&mut all, &source, &[None]);
    let ratio = super::shape::area(&all[0], &all[0].points) / initial;
    assert!((ratio - 1.).abs() < 0.06);
}
