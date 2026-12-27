use crate::mesh::V;
use std::collections::VecDeque;

fn dot(a: &[V], b: &[V]) -> f64 {
    a.iter().zip(b).map(|(x, y)| x.dot(y)).sum()
}
fn update(a: &mut [V], k: f64, b: &[V]) {
    for (x, y) in a.iter_mut().zip(b) {
        *x += y * k
    }
}
fn difference(a: &[V], b: &[V]) -> Vec<V> {
    a.iter().zip(b).map(|(x, y)| x - y).collect()
}

struct Step {
    position: Vec<V>,
    gradient: Vec<V>,
    scale: f64,
    alpha: f64,
}

pub fn minimize(
    points: &mut [V],
    steps: usize,
    limit: f64,
    mut energy: impl FnMut(&[V], &mut [V]) -> f64,
) -> f64 {
    let mut g = vec![V::zeros(); points.len()];
    let mut h = g.clone();
    let mut next = points.to_vec();
    let mut value = energy(points, &mut g);
    let mut history = VecDeque::<Step>::new();
    for _ in 0..steps {
        let mut direction = g.clone();
        for step in history.iter_mut().rev() {
            step.alpha = step.scale * dot(&step.position, &direction);
            update(&mut direction, -step.alpha, &step.gradient)
        }
        let inverse = history
            .back()
            .map(|q| 1.0 / (q.scale * dot(&q.gradient, &q.gradient)))
            .unwrap_or(0.05);
        for v in &mut direction {
            *v *= inverse
        }
        for step in &history {
            let beta = step.scale * dot(&step.gradient, &direction);
            update(&mut direction, step.alpha - beta, &step.position)
        }
        let slope = dot(&direction, &g);
        if slope < 1e-11 {
            break;
        }
        let max = direction
            .iter()
            .map(V::norm_squared)
            .fold(0.0, f64::max)
            .sqrt();
        let mut rate = (limit / max).min(1.0);
        let cost = loop {
            next.copy_from_slice(points);
            update(&mut next, -rate, &direction);
            h.fill(V::zeros());
            let energy = energy(&next, &mut h);
            if energy < value - 0.0001 * rate * slope {
                break energy;
            }
            rate *= 0.5;
            if rate < 1e-9 {
                return value;
            }
        };
        let position = difference(&next, points);
        let gradient = difference(&h, &g);
        let curvature = dot(&gradient, &position);
        if curvature > 1e-9 {
            if history.len() >= 9 {
                history.pop_front();
            }
            history.push_back(Step {
                position,
                gradient,
                scale: 1.0 / curvature,
                alpha: 0.0,
            })
        }
        points.copy_from_slice(&next);
        g.copy_from_slice(&h);
        value = cost;
    }
    value
}
