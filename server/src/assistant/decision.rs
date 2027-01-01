use super::{
    Request,
    catalog::{Atlas, GLOBAL, Scene},
};
use serde_json::{Value, json};
use std::collections::BTreeSet;

pub(super) fn tool(request: &Request, atlas: &Atlas) -> Value {
    let adjustable = atlas
        .events
        .iter()
        .filter_map(|(id, e)| {
            e.minutes
                .map(|n| format!("{id} (default {n} minutes, {} hours)", n / 60))
        })
        .collect::<Vec<_>>()
        .join(", ");
    let horizon = format!(
        "Simulated duration. Accept 1 to 24 hours converted to minutes for {adjustable}. Independent of film length."
    );
    let mut commands = GLOBAL.to_vec();
    if let Some(scene) = &request.scene {
        commands.extend(scene.operations.iter().map(String::as_str));
    }
    commands.push("correct");
    let label = json!({"type":"string","maxLength":128});
    let categories: BTreeSet<_> = atlas.events.values().map(|e| &e.category).collect();
    let quotes = json!({"type":"object","properties":{"event":label,"selection":label,"seconds":label,"minutes":label,"focus":label,"target":label,"from":label,"rate":label},"additionalProperties":false});
    let issues = json!({"type":"array","minItems":1,"maxItems":5,"items":{
        "type":"object","additionalProperties":false,"required":["text","kind","options"],
        "properties":{"text":{"type":"string","description":"Exact unsupported substring of the original prompt, with original spelling."},
        "kind":{"type":"string","enum":["event","combination","selection","focus","target","chapter","view","rate","seconds","minutes","operation"]},
        "categories":{"type":"array","maxItems":5,"items":{"type":"string","enum":categories},"description":"For event issues only. Categories of the requested items."},
        "phrases":{"type":"array","maxItems":6,"items":label,"description":"Only for a combination. One exact excerpt of text for each supported option."},
        "event":label,"selection":{"type":"integer","minimum":0},
        "options":{"type":"array","maxItems":6,"items":label}}
    }});
    json!({"type":"function","function":{"name":"direct","description":"Choose exactly one permitted operation or mark the unsupported text. Omit unused arguments.",
        "parameters":{"type":"object","additionalProperties":false,"required":["op"],
        "properties":{
            "op":{"type":"string","enum":commands},
            "event":label,"selection":{"type":"integer","minimum":0},
            "seconds":{"type":"integer","description":"Screen time to show the entire event, independent of simulated duration."},
            "minutes":{"type":"integer","description":horizon},
            "focus":{"type":"string","description":"Allocate more screen time to this path ID during start. Does not stop playback."},"target":label,"from":label,"through":{"type":"boolean"},
            "rate":{"type":"number"},
            "amount":{"type":"number","minimum":0,"maximum":1000000},
            "unit":{"type":"string","enum":["seconds","minutes","hours","days","percent"]},
            "local":{"type":"boolean"},"signal":label,"species":label,
            "issues":issues,"quotes":quotes
        }}
    }})
}

fn index(value: &Value) -> Option<usize> {
    usize::try_from(value.as_u64()?).ok()
}

fn valid_number(value: &Value, lo: u64, hi: u64) -> bool {
    value.as_u64().is_some_and(|n| (lo..=hi).contains(&n))
}

fn fields(input: &Value, allowed: &[&str]) -> bool {
    input
        .as_object()
        .is_some_and(|map| map.keys().all(|k| allowed.contains(&k.as_str())))
}

fn correction(input: &Value, request: &Request, atlas: &Atlas) -> Option<Value> {
    if !fields(input, &["op", "issues"]) {
        return None;
    }
    let issues = input["issues"].as_array()?;
    if !(1..=5).contains(&issues.len()) {
        return None;
    }
    let mut result = vec![];
    let mut marked = vec![];
    for issue in issues {
        if !fields(
            issue,
            &[
                "text",
                "kind",
                "event",
                "selection",
                "options",
                "categories",
                "phrases",
            ],
        ) {
            return None;
        }
        let text = issue["text"].as_str()?;
        if text.trim().is_empty() {
            return None;
        }
        let start = request
            .prompt
            .match_indices(text)
            .map(|(start, _)| start)
            .find(|&start| {
                marked
                    .iter()
                    .all(|&(a, b)| start >= b || start + text.len() <= a)
            })?;
        marked.push((start, start + text.len()));
        let kind = issue["kind"].as_str()?;
        let scene = request.scene.as_ref();
        let id = issue["event"]
            .as_str()
            .or_else(|| scene.map(|s| s.event.as_str()));
        let event = id.and_then(|id| atlas.events.get(id));
        let selection = index(&issue["selection"]).or_else(|| {
            scene
                .filter(|s| Some(s.event.as_str()) == id)
                .map(|s| s.selection)
        });
        let path = event.and_then(|e| atlas.path(e, selection));
        let options = issue["options"].as_array()?;
        if options.len() > 6 {
            return None;
        }
        let mut categories = BTreeSet::new();
        if let Some(values) = issue.get("categories").filter(|v| !v.is_null()) {
            if values.as_array()?.len() > 5 {
                return None;
            }
            for value in values.as_array()? {
                let name = value.as_str()?;
                if atlas.events.values().any(|e| e.category == name) {
                    categories.insert(name);
                }
            }
        }
        if !matches!(
            kind,
            "event"
                | "combination"
                | "selection"
                | "target"
                | "chapter"
                | "view"
                | "focus"
                | "seconds"
                | "minutes"
                | "rate"
                | "operation"
        ) {
            return None;
        }
        let mut validated = vec![];
        let mut phrases = vec![];
        for (i, option) in options.iter().enumerate() {
            let key = option.as_str()?;
            if validated.contains(&key) {
                continue;
            }
            let valid = match kind {
                "event" => atlas.events.get(key).is_some_and(|entry| {
                    validated.len() < 3 && categories.contains(entry.category.as_str())
                }),
                "combination" => {
                    if !atlas.events.contains_key(key) {
                        continue;
                    }
                    let phrase = issue["phrases"][i].as_str()?.trim();
                    if phrase.is_empty() || phrase == text || !text.contains(phrase) {
                        return None;
                    }
                    phrases.push(phrase);
                    true
                }
                "selection" => {
                    event.is_some_and(|e| key.parse::<usize>().is_ok_and(|n| n < e.runs.len()))
                }
                "focus" => path.is_some_and(|p| p.focus.iter().any(|x| x == key)),
                "chapter" => path.is_some_and(|p| p.chapters.iter().any(|x| x == key)),
                "view" => scene.is_some_and(|s| s.labels.contains_key(key)),
                "target" => {
                    if let Some(p) = path {
                        p.chapters.iter().any(|x| x == key)
                            || scene.is_some_and(|s| s.labels.contains_key(key))
                    } else {
                        atlas.anatomy.contains_key(key)
                    }
                }
                "operation" => {
                    GLOBAL.contains(&key)
                        || scene.is_some_and(|s| s.operations.iter().any(|x| x == key))
                }
                _ => false,
            };
            if valid {
                validated.push(key);
            }
        }
        let mut item = json!({"text":text,"kind":kind,"options":validated});
        if kind == "combination" {
            item["phrases"] = json!(phrases);
        } else if kind == "event" {
            item["categories"] = json!(categories);
        }
        if path.is_some() {
            item["event"] = json!(id);
            if let Some(selection) = selection {
                item["selection"] = json!(selection);
            }
        }
        result.push(item);
    }
    Some(json!({"issues":result}))
}

fn travel(input: &Value, chapters: &[String]) -> bool {
    let has = |key: &str| {
        input[key]
            .as_str()
            .is_some_and(|id| chapters.iter().any(|s| s == id))
    };
    (input.get("target").is_none() || has("target"))
        && (input.get("from").is_none() || has("from") && has("target"))
        && (input.get("through").is_none() || has("target") && input["through"].is_boolean())
}

fn playback(op: &str, input: &Value, s: &Scene) -> bool {
    if !s.operations.iter().any(|s| s == op) {
        return false;
    }
    let target = input["target"].as_str().unwrap_or_default();
    let within = |items: &[String]| items.iter().any(|v| v == target);
    let optional = input.get("target").is_none();
    let species = input.get("species").is_none()
        || input["species"]
            .as_str()
            .is_some_and(|v| s.species.iter().any(|item| item == v));
    let only = |extra: &[&str]| {
        input
            .as_object()
            .is_some_and(|map| map.keys().all(|k| k == "op" || extra.contains(&k.as_str())))
    };
    let signal = input.get("signal").is_none()
        || input["signal"]
            .as_str()
            .is_some_and(|id| s.signals.contains_key(id));
    match op {
        "follow" => only(&["target", "from", "rate", "through"]) && travel(input, &s.chapters),
        "advance" | "replayMolecular" => only(&["rate"]),
        "speed" => only(&["rate"]) && input.get("rate").is_some(),
        "replay" => only(&["target", "rate", "signal"]) && within(&s.chapters) && signal,
        "inspect" => only(&["target", "signal"]) && s.labels.contains_key(target) && signal,
        "signal" => only(&["target"]) && s.signals.contains_key(target),
        "seek" | "change" => {
            only(&["amount", "unit"])
                && input["amount"]
                    .as_f64()
                    .is_some_and(|n| (0.0..=1000000.0).contains(&n))
                && matches!(
                    input["unit"].as_str(),
                    Some("seconds" | "minutes" | "hours" | "days" | "percent")
                )
        }
        "sample" | "replaySample" | "count" | "single" => {
            only(if op == "replaySample" {
                &["target", "rate", "local"]
            } else {
                &["target", "local"]
            }) && (input.get("local").is_none() || input["local"].is_boolean())
                && (optional
                    || if op == "single" {
                        s.specimens.contains_key(target)
                    } else {
                        s.samples.contains_key(target)
                    })
        }
        "location" => {
            only(&["target", "species", "signal"])
                && (optional || within(&s.tissues))
                && species
                && signal
        }
        "largest" => only(&["species"]) && species,
        "passage" => {
            only(&["target", "from"])
                && s.passages.get(target).is_some_and(|origins| {
                    input.get("from").is_none()
                        || input["from"]
                            .as_str()
                            .is_some_and(|from| origins.iter().any(|id| id == from))
                })
        }
        _ => only(&[]),
    }
}

fn invalid_fields(
    input: &Value,
    request: &Request,
    atlas: &Atlas,
    quotes: &Value,
) -> Option<Value> {
    let mut issues = Vec::new();
    let event = input["event"].as_str().and_then(|k| atlas.events.get(k));
    let mut mark = |field: &str, kind: &str| {
        let excerpt = quotes[field]
            .as_str()
            .or_else(|| input[field].as_str())
            .filter(|s| !s.trim().is_empty() && request.prompt.contains(s));
        let text = excerpt.unwrap_or(&request.prompt);
        if issues.iter().any(|item: &Value| {
            item["text"]
                .as_str()
                .is_some_and(|s| s.contains(text) || text.contains(s))
        }) {
            return;
        }
        let mut item = json!({"text":text,"kind":kind,"options":[]});
        if excerpt.is_none() {
            item["editOnly"] = json!(true);
        }
        if event.is_some() {
            item["event"] = input["event"].clone();
            if kind != "selection"
                && index(&input["selection"])
                    .is_some_and(|i| event.is_some_and(|e| i < e.runs.len()))
            {
                item["selection"] = input["selection"].clone();
            }
        }
        issues.push(item);
    };
    if input.get("rate").is_some()
        && !input["rate"]
            .as_f64()
            .is_some_and(|r| [0.5, 1., 2.].contains(&r))
    {
        mark("rate", "rate");
    }
    let op = input["op"].as_str()?;
    if op == "start" {
        if let Some(e) = event {
            if input.get("seconds").is_some() && !valid_number(&input["seconds"], 10, 120) {
                mark("seconds", "seconds")
            }
            if input.get("minutes").is_some()
                && (e.minutes.is_none() || !valid_number(&input["minutes"], 60, 1440))
            {
                mark("minutes", "minutes")
            }
            if let Some(path) = atlas.path(e, index(&input["selection"])) {
                for (key, list) in [
                    ("focus", &path.focus),
                    ("target", &path.chapters),
                    ("from", &path.chapters),
                ] {
                    if input[key]
                        .as_str()
                        .is_some_and(|v| !list.iter().any(|k| k == v))
                    {
                        mark(key, if key == "focus" { "focus" } else { "chapter" })
                    }
                }
            } else {
                mark("selection", "selection")
            }
        } else {
            mark("event", "event")
        }
    } else if let Some(scene) = &request.scene
        && scene.operations.iter().any(|name| name == op)
    {
        for field in ["target", "from"] {
            let Some(key) = input[field].as_str() else {
                continue;
            };
            let quoted = quotes[field]
                .as_str()
                .is_some_and(|q| !q.trim().is_empty() && request.prompt.contains(q));
            let allowed = match op {
                "inspect" if field == "target" => scene.labels.contains_key(key),
                "follow" | "replay" | "passage" => scene.chapters.iter().any(|k| k == key),
                _ => true,
            };
            if quoted && !allowed {
                mark(field, if op == "inspect" { "view" } else { "chapter" })
            }
        }
    }
    (!issues.is_empty()).then(|| json!({"issues":issues}))
}

pub(super) fn decode(data: &Value, request: &Request, atlas: &Atlas) -> Option<Value> {
    let mut input = super::arguments(data, "direct")?;
    let map = input.as_object_mut()?;
    map.retain(|_, v| !v.is_null());
    let quotes = map.remove("quotes").unwrap_or(Value::Null);
    let op = input["op"].as_str()?;
    if let Some(result) = invalid_fields(&input, request, atlas, &quotes) {
        return Some(result);
    }
    if input.get("rate").is_some()
        && !input["rate"]
            .as_f64()
            .is_some_and(|r| [0.5, 1., 2.].contains(&r))
    {
        return None;
    }
    let valid = match op {
        "correct" => return correction(&input, request, atlas),
        "start" => {
            let event = atlas.events.get(input["event"].as_str()?)?;
            let selection = if input.get("selection").is_some() {
                Some(index(&input["selection"])?)
            } else {
                None
            };
            let path = atlas.path(event, selection)?;
            fields(
                &input,
                &[
                    "op",
                    "event",
                    "selection",
                    "seconds",
                    "minutes",
                    "focus",
                    "signal",
                    "from",
                    "target",
                    "through",
                    "rate",
                ],
            ) && (input.get("seconds").is_none() || valid_number(&input["seconds"], 10, 120))
                && (input.get("minutes").is_none()
                    || event.minutes.is_some() && valid_number(&input["minutes"], 60, 1440))
                && (input.get("focus").is_none()
                    || input["focus"]
                        .as_str()
                        .is_some_and(|id| path.focus.iter().any(|s| s == id)))
                && (input.get("signal").is_none()
                    || input["signal"].as_str().is_some_and(|key| {
                        event.runs[selection.unwrap_or(event.default)]
                            .signals
                            .contains_key(key)
                    }))
                && travel(&input, &path.chapters)
        }
        "anatomy" => {
            fields(&input, &["op", "target"])
                && atlas.anatomy.contains_key(input["target"].as_str()?)
        }
        op if GLOBAL.contains(&op) => fields(&input, &["op"]),
        _ => request
            .scene
            .as_ref()
            .is_some_and(|s| playback(op, &input, s)),
    };
    valid.then(|| json!({"intent":input}))
}
