use super::linear::{Model, current};

#[derive(Clone, Copy)]
pub struct Pool {
    pub volume_l: f64,
    pub clearance_l_min: f64,
    pub transit_min: Option<f64>,
    pub exchange: Option<(f64, f64)>,
}

pub struct Route {
    pub weight: f64,
    pub pool: Option<Pool>,
}

fn positive(number: f64) -> bool {
    number.is_finite() && number > 0.
}

// The last parent compartment collects all losses and can be replaced by a set of parallel branches.
pub fn products(
    id: &str,
    selection: usize,
    time: &[f64],
    routes: &[Route],
) -> Option<Vec<Vec<[f64; 3]>>> {
    let (parent, input, source) = current(id, selection)?;
    let sink = parent.0.nrows() - 1;
    let loss = parent.0[(sink, source)];
    let total = routes.iter().map(|r| r.weight).sum::<f64>();
    if !positive(total) || !positive(loss) {
        return None;
    }
    let mut system = Model::new(sink + routes.len() * 4);
    system
        .0
        .view_mut((0, 0), (sink, sink))
        .copy_from(&parent.0.view((0, 0), (sink, sink)));
    for (i, route) in routes.iter().enumerate() {
        if !positive(route.weight) {
            return None;
        }
        let delay = sink + i * 4;
        let central = delay + 1;
        let end = delay + 3;
        let origin = if let Some(pool) = route.pool {
            if !positive(pool.volume_l) || !positive(pool.clearance_l_min) {
                return None;
            }
            system.transfer(central, end, 60. * pool.clearance_l_min / pool.volume_l);
            if let Some((volume, q)) = pool.exchange {
                if !positive(volume) || !positive(q) {
                    return None;
                }
                system.exchange(central, central + 1, pool.volume_l, volume, 60. * q);
            }
            if let Some(k) = pool.transit_min {
                if !positive(k) {
                    return None;
                }
                system.transfer(delay, central, 60. * k);
                delay
            } else {
                central
            }
        } else {
            end
        };
        system.0[(origin, source)] = loss * route.weight / total;
    }
    let samples = system.run(time, &[input], None);
    let mut result = vec![Vec::with_capacity(time.len()); routes.len()];
    for row in samples {
        if !row.iter().all(|x| x.is_finite() && *x >= -1e-9) || row.iter().sum::<f64>() > 1. + 1e-9
        {
            return None;
        }
        for (out, pool) in result.iter_mut().zip(row[sink..].chunks_exact(4)) {
            out.push([pool[0], pool[1], pool[3]].map(|x| x.max(0.)));
        }
    }
    Some(result)
}

#[cfg(test)]
mod tests {
    use super::super::linear::disposition;
    use super::*;

    #[test]
    fn conserves_branches_and_isolates_new_input() {
        let grid = [0., 0.1, 0.5, 2., 4., 8., 24., 72., 168., 840.];
        let pool = Pool {
            volume_l: 10.,
            clearance_l_min: 0.1,
            transit_min: None,
            exchange: None,
        };
        let routes = [
            Route {
                weight: 2.,
                pool: Some(pool),
            },
            Route {
                weight: 3.,
                pool: Some(Pool {
                    transit_min: Some(0.02),
                    ..pool
                }),
            },
            Route {
                weight: 1.,
                pool: None,
            },
        ];
        for (id, selection) in [
            ("paracetamol", 1),
            ("metformin", 0),
            ("ondansetron", 0),
            ("ciprofloxacin", 0),
            ("metoprolol", 0),
        ] {
            let values = products(id, selection, &grid, &routes).unwrap();
            let reference = disposition(id, selection, &grid).unwrap();
            for (i, &[_, cleared]) in reference.iter().enumerate() {
                for (rows, route) in values.iter().zip(&routes) {
                    assert!(
                        (rows[i].iter().sum::<f64>() - cleared * route.weight / 6.).abs() < 1e-9
                    );
                    if i > 0 {
                        assert!(rows[i][2] + 1e-9 >= rows[i - 1][2]);
                    }
                }
                assert!((values[0][i][2] * 0.5 + 1e-10) >= values[1][i][2] / 3.);
                assert_eq!(values[2][i][0], 0.);
                assert_eq!(values[2][i][1], 0.);
            }
        }
    }

    #[test]
    fn rejects_invalid_models() {
        let grid = [0., 1.];
        let calculate = |routes: &[Route]| products("ondansetron", 0, &grid, routes);
        assert!(calculate(&[]).is_none());
        assert!(
            calculate(&[Route {
                weight: -0.5,
                pool: None
            }])
            .is_none()
        );
        assert!(
            calculate(&[Route {
                weight: 1.,
                pool: Some(Pool {
                    volume_l: 0.,
                    clearance_l_min: 0.1,
                    transit_min: None,
                    exchange: None
                })
            }])
            .is_none()
        );
    }
}
