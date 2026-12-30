use anyhow::Context;
use axum::http::StatusCode;
use std::{
    collections::VecDeque,
    env,
    sync::Mutex,
    time::{Duration, Instant},
};

const HOUR: Duration = Duration::from_secs(3600);

pub(super) fn hourly_limit(name: &str, default: usize) -> anyhow::Result<usize> {
    match env::var(name) {
        Err(env::VarError::NotPresent) => Ok(default),
        Ok(value) if value.is_empty() => Ok(default),
        Ok(value) => value.parse().with_context(|| format!("Invalid {name}")),
        Err(err) => Err(err).with_context(|| format!("Invalid {name}")),
    }
}

pub(super) struct HourlyBudget {
    limit: usize,
    usage: Mutex<Usage>,
}

impl HourlyBudget {
    pub fn new(limit: usize) -> Self {
        Self {
            limit,
            usage: Mutex::default(),
        }
    }

    pub fn reserve(&self, units: usize) -> Result<(), StatusCode> {
        let mut usage = self.usage.lock().unwrap();
        usage.reserve(self.limit, units, Instant::now())
    }
}

#[derive(Default)]
struct Usage {
    spent: usize,
    entries: VecDeque<(Instant, usize)>,
}

impl Usage {
    fn reserve(&mut self, limit: usize, units: usize, now: Instant) -> Result<(), StatusCode> {
        while self
            .entries
            .front()
            .is_some_and(|(at, _)| now.duration_since(*at) >= HOUR)
        {
            self.spent -= self.entries.pop_front().unwrap().1;
        }
        if units > limit - self.spent {
            return Err(StatusCode::TOO_MANY_REQUESTS);
        }
        if units > 0 {
            self.spent += units;
            self.entries.push_back((now, units));
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn usage_expires_on_a_rolling_hour() {
        let mut usage = Usage::default();
        let now = Instant::now();
        let later = now + Duration::from_secs(1);
        usage.reserve(50, 20, now).unwrap();
        usage.reserve(50, 30, later).unwrap();
        assert_eq!(
            usage.reserve(50, 1, later),
            Err(StatusCode::TOO_MANY_REQUESTS)
        );
        usage.reserve(50, 20, now + HOUR).unwrap();
        assert!(usage.reserve(50, 1, now + HOUR).is_err());
        usage.reserve(50, 30, later + HOUR).unwrap();
    }
}
