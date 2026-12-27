use anyhow::{Result, bail, ensure};
use nalgebra::{DMatrix, DVector, Dyn, linalg::LU};

type Factors = LU<f64, Dyn, Dyn>;
const G: f64 = 0.435866521508459;
const A: f64 = 0.5 * (1. - G);
const B: f64 = (-1.5 * G + 4.) * G - 0.25;
const C: f64 = 1. - G - B;

pub struct Solver {
    step: f64,
    factors: Option<Factors>,
    age: usize,
    delta: DVector<f64>,
    slope: Vec<f64>,
    base: Vec<f64>,
    first: Vec<f64>,
    trial: Vec<f64>,
}

type Rate<'a> = dyn FnMut(&[f64], &mut [f64]) + 'a;

impl Solver {
    pub fn new(step: f64, n: usize) -> Self {
        Self {
            step,
            factors: None,
            age: 0,
            delta: DVector::zeros(n),
            slope: vec![0.; n],
            base: vec![0.; n],
            first: vec![0.; n],
            trial: vec![0.; n],
        }
    }
    fn factor(&mut self, rate: &mut Rate) {
        let x = &mut self.trial;
        let mut jac = DMatrix::identity(x.len(), x.len());
        rate(x, &mut self.slope);
        for col in 0..x.len() {
            let v = x[col];
            let h = v.abs().max(1e-6) * 1e-7;
            x[col] += h;
            rate(x, self.delta.as_mut_slice());
            for (i, entry) in jac.column_mut(col).iter_mut().enumerate() {
                *entry -= G * self.step * (self.delta[i] - self.slope[i]) / h
            }
            x[col] = v
        }
        self.factors = Some(jac.lu());
        self.age = 0;
    }
    fn solve(&mut self, rate: &mut Rate) -> Result<()> {
        for j in 0..12 {
            if j == 4 || self.age >= 32 || self.factors.is_none() {
                self.factor(rate)
            }
            rate(&self.trial, &mut self.slope);
            for (i, v) in self.delta.iter_mut().enumerate() {
                *v = self.base[i] + G * self.step * self.slope[i] - self.trial[i];
            }
            ensure!(
                self.factors.as_ref().unwrap().solve_mut(&mut self.delta),
                "Singular system"
            );
            let mut ok = true;
            for (v, &d) in self.trial.iter_mut().zip(&self.delta) {
                *v += d;
                ensure!(v.is_finite(), "Non-finite implicit stage");
                ok &= d.abs() <= 2e-15 + 1e-11 * v.abs();
            }
            if ok {
                return Ok(());
            }
        }
        bail!("Implicit stage failed to converge")
    }
    // Alexander's three-stage method damps fast plasma exchange while resolving the slower tissue response.
    pub fn advance(&mut self, x: &mut [f64], rate: &mut Rate) -> Result<()> {
        self.trial.copy_from_slice(x);
        self.base.copy_from_slice(x);
        self.solve(rate)?;
        for (i, &v) in x.iter().enumerate() {
            let d = (self.trial[i] - v) / G;
            self.first[i] = d;
            self.base[i] = v + A * d;
        }
        self.solve(rate)?;
        for (i, &v) in x.iter().enumerate() {
            let d = (self.trial[i] - self.base[i]) / G;
            self.base[i] = v + B * self.first[i] + C * d;
        }
        self.solve(rate)?;
        x.copy_from_slice(&self.trial);
        self.age += 1;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn stiff_exchange() -> Result<()> {
        let mut y = [1., 0., 0.];
        let mut step = Solver::new(0.01, y.len());
        for _ in 0..100 {
            step.advance(&mut y, &mut |y, f| {
                f[0] = -10_000. * y[0];
                f[1] = -f[0] - y[1];
                f[2] = y[1]
            })?;
        }
        assert!(y[0].abs() < 1e-12);
        assert!((y[1] - (-1f64).exp() * 10_000. / 9999.).abs() < 1e-7);
        assert!((y.iter().sum::<f64>() - 1.).abs() < 1e-11);
        Ok(())
    }
}
