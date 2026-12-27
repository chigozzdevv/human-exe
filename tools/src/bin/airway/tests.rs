use super::{Grid, Input, V, surface};
use std::collections::HashSet;

fn grid() -> Grid {
    Grid::new(V::repeat(-4.), V::repeat(4.), 0.35).unwrap()
}

fn mark(g: &mut Grid, i: usize, z: usize) {
    let col = &mut g.rows[i];
    col.include(z, z + 1);
    col.data[z - col.start] = 252;
}

fn closed(g: &Grid) {
    let (points, faces) = surface::extract(g).unwrap();
    let mut edges = HashSet::new();
    let mut volume = 0.;
    for f in faces.chunks_exact(3) {
        for i in 0..3 {
            assert!(edges.insert((f[i], f[(i + 1) % 3])));
        }
        let [a, b, c] = [f[0], f[1], f[2]].map(|i| points[i as usize]);
        volume += a.dot(&b.cross(&c));
    }
    assert!(volume > 0.);
    assert_eq!(points.len(), faces.len() / 6 + 2);
    for &(a, b) in &edges {
        assert!(edges.contains(&(b, a)))
    }
}

#[test]
fn smooth_fork_has_no_seams_or_handles() {
    let mut g = grid();
    let mut goal = grid();
    let a = V::new(0., -3., 0.);
    for (field, r) in [(&mut g, 0.62), (&mut goal, 1.1)] {
        field.join(a, V::zeros(), r, r).unwrap();
        for sign in [-1., 1.] {
            field
                .join(V::zeros(), V::new(2.8 * sign, 2.6, 1.2), r, r * 0.72)
                .unwrap();
        }
        field.soften();
        field.resolve().unwrap();
    }
    g.extend(&goal);
    closed(&g);
}

#[test]
fn smoothing_cannot_shortcut_parallel_branches() {
    let mut g = grid();
    let mut goal = grid();
    let i = 12 + 12 * g.width;
    for j in [i - 1, i + 1] {
        mark(&mut g, j, 14);
    }
    mark(&mut goal, i, 14);
    mark(&mut goal, i, 29);
    mark(&mut goal, i + 2, 14);
    g.extend(&goal);
    assert!(g.rows[i].at(14) < 128);
    assert!(g.rows[i].at(29) < 128);
    assert!(g.rows[i + 2].at(14) >= 128);
}

#[test]
fn face_and_body_diagonals_are_resolved() {
    for depth in [0, 1] {
        let mut g = grid();
        let i = 4 + 7 * g.width;
        let j = i + 1 + g.width;
        mark(&mut g, i, 13);
        mark(&mut g, j, 13 + depth);
        g.resolve().unwrap();
        closed(&g);
    }
}

#[test]
fn invalid_coordinates_and_unbounded_tubes_fail() {
    assert!(Input(&[0, 1, 2]).point().is_err());
    assert!(Input(&f32::NAN.to_le_bytes()).value().is_err());
    assert!(Input(&1.5f32.to_le_bytes()).count().is_err());
    assert!(grid().join(V::zeros(), V::repeat(31.), 1., 2.).is_err());
}
