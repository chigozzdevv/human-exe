use anyhow::{Context, Result, ensure};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, BTreeSet},
    path::Path,
};

type Labels = BTreeMap<String, String>;

#[derive(Deserialize)]
pub(super) struct Catalog {
    pub operations: Labels,
    female: Atlas,
    male: Atlas,
}
#[derive(Deserialize)]
pub(super) struct Atlas {
    pub events: BTreeMap<String, Event>,
    pub routes: Vec<Pathway>,
    pub anatomy: Labels,
}
#[derive(Deserialize)]
pub(super) struct Event {
    pub name: String,
    pub route: String,
    pub category: String,
    #[serde(default)]
    subcategory: String,
    aliases: Vec<String>,
    pub minutes: Option<u16>,
    #[serde(default)]
    pub default: usize,
    pub runs: Vec<Run>,
}
#[derive(Deserialize)]
pub(super) struct Run {
    path: usize,
    pub signals: Labels,
    pub substance: Option<String>,
    pub name: Option<String>,
}
#[derive(Deserialize)]
pub(super) struct Pathway {
    pub focus: Vec<String>,
    pub chapters: Vec<String>,
}

impl Catalog {
    pub fn load(root: &Path) -> Result<Self> {
        let bytes = std::fs::read(root.join("intents.json"))
            .context("Build the client to generate the intent catalogue")?;
        let data: Self = serde_json::from_slice(&bytes)?;
        let rows = super::event_catalog()?;
        let expected: BTreeSet<_> = rows.iter().filter_map(|v| v[0].as_str()).collect();
        for atlas in [&data.female, &data.male] {
            ensure!(
                atlas
                    .events
                    .keys()
                    .map(String::as_str)
                    .collect::<BTreeSet<_>>()
                    == expected,
                "Playback and intent catalogues differ"
            );
            for event in atlas.events.values() {
                ensure!(
                    !event.category.trim().is_empty()
                        && event.default < event.runs.len()
                        && event
                            .runs
                            .iter()
                            .all(|r| r.path < atlas.routes.len() && !r.signals.is_empty()),
                    "Invalid intent catalogue path"
                );
            }
        }
        Ok(data)
    }

    pub fn atlas(&self, body: Body) -> &Atlas {
        match body {
            Body::Female => &self.female,
            Body::Male => &self.male,
        }
    }
}

impl Atlas {
    pub fn path(&self, event: &Event, selection: Option<usize>) -> Option<&Pathway> {
        let run = event.runs.get(selection.unwrap_or(event.default))?;
        self.routes.get(run.path)
    }

    pub fn instructions(&self) -> String {
        let mut channels: BTreeMap<&Labels, usize> = BTreeMap::new();
        let mut tables = String::new();
        let mut out = String::from(
            "Catalogue, one line per event. ID: name [route] (category / subcategory). Preparations use zero-based indices. S# points to a signal table.\n",
        );
        for (id, event) in &self.events {
            out.push_str(&format!("{}: {}", id, event.name));
            if !event.route.is_empty() {
                out.push_str(&format!(" [{}]", event.route));
            }
            out.push_str(&format!(" ({}", event.category));
            if !event.subcategory.is_empty() && event.subcategory != event.category {
                out.push_str(&format!(" / {}", event.subcategory));
            }
            out.push(')');
            for name in &event.aliases {
                out.push_str(&format!(", {name}"));
            }
            for (i, run) in event.runs.iter().enumerate() {
                if event.runs.len() > 1 {
                    out.push_str(&format!(
                        "; {i}={}",
                        run.name.as_deref().unwrap_or_default()
                    ));
                }
                if run.signals.len() > 1 {
                    let next = channels.len();
                    let table = channels.entry(&run.signals).or_insert_with(|| {
                        let labels = run
                            .signals
                            .iter()
                            .map(|(id, label)| format!("{id}={label}"))
                            .collect::<Vec<_>>()
                            .join(", ");
                        tables.push_str(&format!("S{next}: {labels}\n"));
                        next
                    });
                    out.push_str(&format!(" S{table}"));
                }
            }
            if let Some(minutes) = event.minutes {
                let focus = self.routes[event.runs[event.default].path].focus.join(", ");
                out.push_str(&format!(
                    "; adjustable duration, default {minutes} minutes; focus IDs: {focus}"
                ));
            }
            out.push('\n');
        }
        out.push_str("Signal tables for an explicitly requested measurement only. Use the key, omit for the default.\n");
        out.push_str(&tables);
        let mut parts = BTreeSet::new();
        for path in &self.routes {
            parts.extend(path.chapters.iter().cloned());
        }
        out.push_str(
            "Event camera IDs for focus/from/target. Local code validates combinations.\n",
        );
        out.push_str(&parts.into_iter().collect::<Vec<_>>().join(" "));
        out.push_str("\nAnatomy IDs for exploring outside a run.\n");
        out.push_str(&self.anatomy.keys().cloned().collect::<Vec<_>>().join(" "));
        out
    }
}
#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub(super) enum Body {
    Female,
    Male,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Scene {
    pub event: String,
    pub selection: usize,
    pub view: String,
    pub time: f64,
    pub unit: String,
    pub start: f64,
    pub end: f64,
    pub rate: f64,
    pub signal: String,
    pub operations: Vec<String>,
    pub labels: Labels,
    pub chapters: Vec<String>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub passages: BTreeMap<String, Vec<String>>,
    pub signals: Labels,
    pub samples: Labels,
    pub specimens: Labels,
    pub tissues: Vec<String>,
    pub species: Vec<String>,
    #[serde(default, skip_serializing_if = "Labels::is_empty")]
    pub structures: Labels,
    #[serde(default, skip_serializing_if = "Labels::is_empty")]
    pub details: Labels,
}

fn text(s: &str, max: usize) -> bool {
    !s.trim().is_empty() && s.len() <= max && !s.chars().any(char::is_control)
}
impl Scene {
    pub fn valid(&self, atlas: &Atlas, operations: &Labels) -> bool {
        let Some(e) = atlas.events.get(&self.event) else {
            return false;
        };
        let Some(path) = atlas.path(e, Some(self.selection)) else {
            return false;
        };
        let run = &e.runs[self.selection];
        run.signals.contains_key(&self.signal)
            && self.signals.keys().eq(run.signals.keys())
            && self.operations.len() <= operations.len()
            && self.operations.iter().collect::<BTreeSet<_>>().len() == self.operations.len()
            && self
                .operations
                .iter()
                .all(|op| !GLOBAL.contains(&op.as_str()))
            && self.operations.iter().all(|op| operations.contains_key(op))
            && self.chapters.len() <= 128
            && self.chapters.iter().all(|k| path.chapters.contains(k))
            && self.passages.iter().all(|(to, origins)| {
                self.chapters.contains(to)
                    && origins.len() <= self.chapters.len()
                    && origins
                        .iter()
                        .all(|from| from != to && self.chapters.contains(from))
            })
            && self.tissues.len() <= 80
            && self.species.len() <= 32
            && self
                .tissues
                .iter()
                .chain(&self.species)
                .all(|k| text(k, 120))
            && self.start <= self.time + 1e-6
            && self.time <= self.end + 1e-6
            && [0.5, 1., 2.].contains(&self.rate)
            && text(&self.view, 120)
            && text(&self.unit, 16)
            && text(&self.signal, 128)
            && [
                &self.labels,
                &self.signals,
                &self.samples,
                &self.specimens,
                &self.structures,
                &self.details,
            ]
            .iter()
            .all(|table| {
                table.len() <= 192 && table.iter().all(|(k, v)| text(k, 128) && text(v, 320))
            })
    }
}

pub(super) const GLOBAL: &[&str] = &[
    "start", "anatomy", "reset", "closer", "wider", "back", "identify",
];

pub(super) fn context(catalog: &Catalog, request: &super::Request) -> Value {
    let mut allowed: Labels = Labels::new();
    for &key in GLOBAL {
        if let Some(label) = catalog.operations.get(key) {
            allowed.insert(key.into(), label.clone());
        }
    }
    if let Some(scene) = &request.scene {
        for key in &scene.operations {
            if let Some(label) = catalog.operations.get(key) {
                allowed.insert(key.clone(), label.clone());
            }
        }
    }
    json!({"body":request.body,"atlas_view":request.view,"operations":allowed,"scene":request.scene,"previous":request.previous,"prompt":request.prompt})
}
