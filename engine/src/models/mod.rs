mod clinical;
mod courses;
mod digoxin;
mod ethanol;
mod kinetics;
mod linear;
mod products;
mod response;

pub use products::{Pool, Route, products};

pub use linear::{delivery, disposition};

pub fn samples(id: &str, selection: usize, time: &[f64]) -> Option<Vec<Vec<f64>>> {
    linear::exposure(id, selection, time)
        .or_else(|| clinical::calculate(id, selection, time))
        .or_else(|| courses::calculate(id, selection, time))
        .or_else(|| kinetics::calculate(id, selection, time))
        .or_else(|| response::calculate(id, selection, time))
}
