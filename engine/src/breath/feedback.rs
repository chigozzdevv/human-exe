use std::collections::VecDeque;

const DELAY: [f64; 2] = [7., 18.];
const RESPONSE: [f64; 2] = [6., 100.];

#[derive(Default)]
pub(super) struct Feedback {
    samples: VecDeque<(f64, f64)>,
    index: [usize; 2],
    pub signals: [f64; 2],
}

impl Feedback {
    fn delayed(&mut self, t: f64, path: usize) -> f64 {
        let target = t - DELAY[path];
        if target < 0. {
            return 0.;
        }
        let cursor = &mut self.index[path];
        while self
            .samples
            .get(*cursor + 1)
            .is_some_and(|&(s, _)| s <= target)
        {
            *cursor += 1;
        }
        let (a, x) = self.samples[*cursor];
        let (b, y) = self.samples[*cursor + 1];
        x + (y - x) * (target - a) / (b - a)
    }

    pub fn step(&mut self, t: f64, dt: f64, alveolar: f64) -> f64 {
        self.samples
            .push_back((t, (alveolar - 40.).clamp(-15., 30.)));
        for (i, tau) in RESPONSE.iter().enumerate() {
            let target = self.delayed(t + dt * 0.5, i);
            self.signals[i] += (target - self.signals[i]) * (1. - (-dt / tau).exp());
        }
        let done = self.index[1];
        self.samples.drain(..done);
        self.index[0] -= done;
        self.index[1] = 0;
        1. + 0.012 * (self.signals[0] + 2. * self.signals[1]) / 3.
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_step_reaches_each_controller_only_after_its_delay() {
        let mut drive = Feedback::default();
        for i in 0..20000 {
            let t = i as f64 * 0.01;
            let gain = drive.step(t, 0.01, 50.);
            for j in 0..2 {
                let elapsed = (t + 0.01 - DELAY[j]).max(0.);
                let expected = 10. * (1. - (-elapsed / RESPONSE[j]).exp());
                assert!((drive.signals[j] - expected).abs() < 1e-10);
            }
            assert!((1.0..=1.12).contains(&gain));
            assert!(drive.samples.len() <= 1802);
        }
    }

    #[test]
    fn uneven_samples_recover_after_a_transient() {
        let mut drive = Feedback::default();
        let mut t = 0.;
        for i in 0..30000 {
            let dt = if i % 3 == 0 { 0.04 } else { 0.01 };
            let value = drive.step(t, dt, if t < 42. { 90. } else { 40. });
            assert!((1.0..=1.36).contains(&value));
            t += dt;
        }
        assert!(drive.signals[0].abs() < 1e-10);
        assert!(drive.signals[1].abs() < 0.05);
    }
}
