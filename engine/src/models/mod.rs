mod clinical;
mod courses;
mod digoxin;
mod ethanol;
mod kinetics;
mod linear;
mod products;
mod response;

pub use products::{Pool, Route, products};

pub struct Inventory {
    pub unit: &'static str,
    pub species: &'static [&'static str],
    pub tissues: &'static [&'static str],
    pub contents: &'static [&'static str],
    pub losses: &'static [&'static str],
    pub rows: linear::Samples,
}

struct OrganModel {
    record: fn(&[f64]) -> linear::Samples,
    inventory: fn(&[f64]) -> Inventory,
}

fn organ_model(id: &str, selection: usize) -> Option<OrganModel> {
    match (id, selection) {
        ("ethanol", 0) => Some(OrganModel {
            record: ethanol::calculate,
            inventory: ethanol::inventory,
        }),
        ("digoxin", 0) => Some(OrganModel {
            record: digoxin::calculate,
            inventory: digoxin::inventory,
        }),
        _ => None,
    }
}

pub fn inventory(id: &str, selection: usize, time: &[f64]) -> Option<Inventory> {
    Some((organ_model(id, selection)?.inventory)(time))
}

pub use linear::{delivery, disposition};

pub fn samples(id: &str, selection: usize, time: &[f64]) -> Option<Vec<Vec<f64>>> {
    organ_model(id, selection)
        .map(|m| (m.record)(time))
        .or_else(|| linear::exposure(id, selection, time))
        .or_else(|| clinical::calculate(id, selection, time))
        .or_else(|| courses::calculate(id, selection, time))
        .or_else(|| kinetics::calculate(id, selection, time))
        .or_else(|| response::calculate(id, selection, time))
}
