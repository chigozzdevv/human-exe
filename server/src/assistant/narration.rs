use super::{App, Body, ENDPOINT, Provider, arguments, speech::Voice};
use axum::{
    Json,
    body::Bytes,
    extract::{Path, State},
    http::{StatusCode, header},
    response::IntoResponse,
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, VecDeque},
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tokio::sync::OnceCell;

mod story;
mod voice;
use story::INSTRUCTIONS;
use voice::Reading;

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Request {
    body: Body,
    event: String,
    selection: usize,
    focus: Option<String>,
    prompt: String,
    seconds: u16,
    signal: String,
    unit: String,
    clock: String,
    ending: Option<Scene>,
    windows: Vec<Window>,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Window {
    end: f64,
    at: f64,
    reading: Option<f64>,
    #[serde(default)]
    via: Vec<String>,
    scenes: Vec<Scene>,
}

impl Window {
    fn key(&self, index: usize) -> String {
        let mut key = format!("shot{:02}", index + 1);
        if let Some(scene) = self.scenes.first() {
            key.push('_');
            key.extend(
                scene
                    .site
                    .chars()
                    .filter(|c| c.is_ascii_alphanumeric())
                    .take(12),
            );
        }
        key
    }
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Scene {
    site: String,
    cue: String,
    detail: String,
    #[serde(default)]
    molecular: bool,
}

impl Scene {
    fn evidence(&self, implicit: Option<&str>) -> Value {
        json!({"site":self.site,"cue":story::evidence(&self.cue, implicit),"detail":story::evidence(&self.detail, implicit)})
    }

    fn valid(&self) -> bool {
        !self.site.is_empty()
            && !self.cue.is_empty()
            && plain(&self.site, 80)
            && plain(&self.cue, 112)
            && plain(&self.detail, 230)
    }
}

#[derive(Clone, Serialize)]
struct Line {
    text: String,
    focus: String,
    #[serde(skip)]
    audio: OnceCell<Bytes>,
}

struct Script {
    id: String,
    hash: [u8; 32],
    created: Instant,
    reading: OnceCell<Reading>,
}

#[derive(Default)]
pub(super) struct Narrator {
    pub voice: Option<Voice>,
    scripts: Mutex<VecDeque<Arc<Script>>>,
}

impl Narrator {
    fn script(&self, hash: [u8; 32]) -> Arc<Script> {
        let mut scripts = self.scripts.lock().unwrap();
        scripts.retain(|s| s.created.elapsed() < Duration::from_secs(3600));
        if let Some(item) = scripts.iter().find(|s| s.hash == hash) {
            return item.clone();
        }
        let item = Arc::new(Script {
            id: format!("{:032x}", rand::random::<u128>()),
            hash,
            created: Instant::now(),
            reading: OnceCell::new(),
        });
        scripts.push_back(item.clone());
        if scripts.len() > 10 {
            scripts.pop_front();
        }
        item
    }

    fn find(&self, id: &str) -> Option<Arc<Script>> {
        self.scripts
            .lock()
            .unwrap()
            .iter()
            .find(|s| s.id == id && s.created.elapsed() < Duration::from_secs(3600))
            .cloned()
    }
}

fn plain(s: &str, max: usize) -> bool {
    s.chars().count() <= max && !s.chars().any(char::is_control) && !s.contains(['<', '>'])
}

impl Request {
    fn payload(&self, provider: &Provider) -> Option<Value> {
        self.compose(provider, &[], &BTreeMap::new())
    }

    fn reminders(&self, subject: Option<&str>) -> Vec<usize> {
        let windows = &self.windows;
        let mut slots = vec![usize::from(
            windows.len() > 3 && subject != Some(&self.event),
        )];
        for (i, group) in windows.chunks(4).enumerate().skip(1) {
            let j = group
                .iter()
                .position(|window| window.scenes.iter().any(|s| s.molecular))
                .unwrap_or(group.len() / 2);
            let index = i * 4 + j;
            if index > slots[slots.len() - 1] + 1 && index < windows.len() - 1 {
                slots.push(index);
            }
        }
        slots
    }

    fn compose(
        &self,
        provider: &Provider,
        draft: &[Option<Line>],
        edits: &BTreeMap<usize, String>,
    ) -> Option<Value> {
        let atlas = provider.catalog.atlas(self.body);
        let event = atlas.events.get(&self.event)?;
        let path = atlas.path(event, Some(self.selection))?;
        let run = event.runs.get(self.selection)?;
        let label = run.signals.get(&self.signal)?;
        let count = self.windows.len();
        if self
            .focus
            .as_ref()
            .is_some_and(|key| !path.focus.contains(key))
            || self.prompt.trim().is_empty()
            || self.prompt.chars().count() > 480
            || !(10..=120).contains(&self.seconds)
            || !(2..=20).contains(&count)
            || !matches!(
                self.clock.as_str(),
                "percent" | "minutes" | "hours" | "days" | "seconds"
            )
            || self.ending.as_ref().is_some_and(|s| !s.valid())
            || !plain(&self.unit, 72)
        {
            return None;
        }
        let mut start = 0.;
        let mut time = f64::NEG_INFINITY;
        let mut windows = serde_json::Map::new();
        let subject = run.substance.as_deref();
        let reminders = self.reminders(subject);
        let mut fields = serde_json::Map::new();
        for (i, w) in self.windows.iter().enumerate() {
            let duration = w.end - start;
            if !(2.5..=9.).contains(&duration)
                || w.at < time
                || w.via.len() > 8
                || w.via.iter().any(|s| s.is_empty() || !plain(s, 112))
                || !(1..=4).contains(&w.scenes.len())
                || w.scenes
                    .iter()
                    .any(|s| !s.valid() || s.site != w.scenes[0].site)
            {
                return None;
            }
            start = w.end;
            time = w.at;
            if draft.get(i).is_some_and(Option::is_some) && !edits.contains_key(&i) {
                continue;
            }
            let max = if draft.is_empty() {
                word_budget(duration)
            } else {
                word_budget(duration).min(8)
            };
            let role = if i == 0 {
                "Open with the familiar action and item. No unexplained pronouns."
            } else if i + 1 == count {
                "Complete the thought in plain words. What keeps happening even now? Explain a process, never restate a measurement."
            } else if w.scenes.iter().any(|s| s.molecular) {
                "Explain what can happen now and why. Name the target in everyday language."
            } else if w.scenes[0].site != self.windows[i - 1].scenes[0].site {
                "Follow what moves or changes. Let the carrier or organ do the action."
            } else {
                "Continue the preceding thought."
            };
            let edit = edits.get(&i).map(String::as_str).unwrap_or_default();
            let implicit = subject.filter(|_| !reminders.contains(&i));
            let mention = match subject {
                Some(name) if i == reminders[0] => format!("Introduce {name} here."),
                Some(name) if implicit.is_none() => {
                    format!("Use {name} again only if needed to distinguish molecules.")
                }
                Some(_) if i == 0 => "Describe the action and first location only.".to_owned(),
                Some(_) => "Use a pronoun or a new subject. Leave the molecule unnamed.".to_owned(),
                None => String::new(),
            };
            let direction = format!("{role} {mention} {edit}");
            fields.insert(
                w.key(i),
                json!({
                    "type":"string","maxLength":max*9,
                    "description":format!("At most {max} words. {direction}"),
                }),
            );
            windows.insert(
                w.key(i),
                json!({
                    "maxWords": max, "direction":direction,
                    "via":w.via.iter().map(|cue| story::evidence(cue, implicit)).collect::<Vec<_>>(),
                    "scenes":w.scenes.iter().map(|s|s.evidence(implicit)).collect::<Vec<_>>(),
                }),
            );
        }
        if start != f64::from(self.seconds) || fields.is_empty() {
            return None;
        }
        let count = fields.len();
        let mut instructions = INSTRUCTIONS.to_owned();
        if subject.is_some() {
            instructions.push_str("\nA bracketed [ingredient] is the molecule already in the story. Name it only where the direction invites it. Never say “the ingredient” or “the substance”, or read a bracket aloud.");
        }
        if draft.is_empty() {
            let target = (f64::from(self.seconds) * 2.1).round() as usize;
            instructions.push_str(&format!("\nAim for about {target} words in total. Write one paragraph spread across the fields in order."));
        } else {
            instructions.push_str("\nYou are the final editor. Fill only the blank sentences in readThrough. The other sentences are final. Read the sentences before and after each blank. Follow its direction. Write at most eight words per blank. No digits or abbreviations.");
        }
        let context = json!({
            "prompt":self.prompt, "event":event.name, "route":event.route, "preparation":run.name,
            "body":self.body, "focus":self.focus, "clock":self.clock, "measurement":label,
            "unit":self.unit, "windows":windows,
            "finalState": self.ending.as_ref().map(|s|s.evidence(run.substance.as_deref())),
            "readThrough":draft.iter().enumerate().map(|(i,l)| {
                l.as_ref().filter(|_| !edits.contains_key(&i)).map(|line| &line.text)
            }).collect::<Vec<_>>(),
        });
        Some(json!({
            "model":provider.model, "max_tokens":500 + 85 * count, "reasoning_effort":"low",
            "tool_choice":{"type":"function","function":{"name":"narrate"}},
            "messages":[{"role":"system","content":instructions},
                {"role":"user","content":context.to_string()}],
            "tools":[{"type":"function","function":{"name":"narrate",
                "description":format!("One flowing voiceover divided into {count} timed lines in film order."),
                "parameters":{"type":"object","properties":fields,
                    "additionalProperties":false,"required":fields.keys().collect::<Vec<_>>()}
            }}]
        }))
    }

    fn fill(&self, response: &Value, draft: &mut [Option<Line>]) {
        let Some(Value::Object(lines)) = arguments(response, "narrate") else {
            return;
        };
        if lines.len() > self.windows.len() {
            return;
        }
        let mut start = 0.;
        for (i, window) in self.windows.iter().enumerate() {
            if draft[i].is_none()
                && let Some(source) = lines.get(&window.key(i)).and_then(Value::as_str)
            {
                draft[i] = window.caption(source, window.end - start);
            }
            start = window.end;
        }
    }

    async fn generate(
        &self,
        provider: &Provider,
        url: &str,
        payload: Value,
    ) -> Result<Vec<Line>, StatusCode> {
        let mut draft: Vec<_> = self.windows.iter().map(|_| None).collect();
        let budget = Duration::from_millis(12000 + u64::from(self.seconds) * 75);
        let deadline = tokio::time::Instant::now() + budget;
        let fallback = |mut body: Value| {
            if provider.fallback_model != provider.model {
                body["reasoning_effort"] = json!("none");
            }
            provider.fallback(url, body, deadline)
        };
        let Some(first) = provider.primary(url, &payload, budget * 2 / 3).await? else {
            self.fill(&fallback(payload).await?, &mut draft);
            return draft
                .into_iter()
                .collect::<Option<_>>()
                .ok_or(StatusCode::UNPROCESSABLE_ENTITY);
        };
        self.fill(&first, &mut draft);
        let event = &provider.catalog.atlas(self.body).events[&self.event];
        let subject = event.runs[self.selection].substance.as_deref();
        let assess = |lines: &[Option<Line>]| story::assess(self, lines, &event.name, subject);
        let edits = assess(&draft).edits;
        let incomplete = draft.iter().any(Option::is_none);
        if incomplete || !edits.is_empty() {
            let repair = self
                .compose(provider, &draft, &edits)
                .ok_or(StatusCode::BAD_REQUEST)?;
            let result = if incomplete {
                fallback(repair).await
            } else {
                tokio::time::timeout_at(deadline, provider.infer(url, repair))
                    .await
                    .unwrap_or(Err(StatusCode::GATEWAY_TIMEOUT))
            };
            match result {
                Ok(response) => {
                    let mut revised = draft.clone();
                    for &index in edits.keys() {
                        revised[index] = None;
                    }
                    self.fill(&response, &mut revised);
                    story::merge(&mut draft, revised, assess);
                }
                Err(status) if incomplete => return Err(status),
                _ => {}
            }
        }
        draft
            .into_iter()
            .collect::<Option<_>>()
            .ok_or(StatusCode::UNPROCESSABLE_ENTITY)
    }
}

fn word_budget(duration: f64) -> usize {
    ((duration * 2.35).round() as usize).clamp(6, 15)
}

fn identifier(word: &str) -> String {
    word.trim_matches(|c: char| !c.is_alphanumeric())
        .chars()
        .map(|c| match c {
            '₀'..='₉' => char::from(b'0' + (c as u32 - '₀' as u32) as u8),
            c => c,
        })
        .collect()
}

impl Window {
    fn mentions(&self, name: &str) -> bool {
        self.scenes
            .iter()
            .flat_map(|s| [&s.cue, &s.detail])
            .flat_map(|s| s.split_whitespace())
            .any(|word| identifier(word) == name)
    }

    fn caption(&self, source: &str, duration: f64) -> Option<Line> {
        let parts: Vec<_> = source.split('*').collect();
        let focus = match parts.as_slice() {
            [_, focus, _] if focus.len() <= 48 => focus.trim().to_owned(),
            _ => String::new(),
        };
        let text = source.trim().replace('*', "");
        let max_words = (duration * 3.).ceil() as usize + 1;
        if !plain(&text, 144)
            || text.contains(['|', '{', '}', '[', ']', '@', '/', '\\'])
            || !(2..=max_words).contains(&text.split_whitespace().count())
            || !story::vessels_match(&text, self)
        {
            return None;
        }
        for word in text.split_whitespace().filter(|s| {
            s.chars().any(char::is_numeric)
                || (s.chars().filter(|c| c.is_uppercase()).count() >= 2
                    && !s.chars().any(char::is_lowercase))
        }) {
            let name = identifier(word);
            if !name.chars().any(char::is_alphabetic) || !self.mentions(&name) {
                return None;
            }
        }
        Some(Line {
            text,
            focus,
            audio: OnceCell::new(),
        })
    }
}

impl Provider {
    pub fn has_voice(&self) -> bool {
        self.narrator.voice.is_some()
    }
}

pub async fn script(
    State(app): State<App>,
    Json(request): Json<Request>,
) -> Result<Json<Value>, StatusCode> {
    let provider = app.provider.ok_or(StatusCode::SERVICE_UNAVAILABLE)?;
    let payload = request.payload(&provider).ok_or(StatusCode::BAD_REQUEST)?;
    let hash = Sha256::digest(payload.to_string()).into();
    let script = provider.narrator.script(hash);
    let reading = script
        .reading
        .get_or_try_init(|| async {
            request
                .generate(&provider, ENDPOINT, payload)
                .await
                .map(Reading::new)
        })
        .await?;
    Ok(Json(
        json!({"id":provider.has_voice().then_some(&script.id), "lines":reading.lines}),
    ))
}

pub async fn audio(
    State(app): State<App>,
    Path((id, index)): Path<(String, usize)>,
) -> Result<impl IntoResponse, StatusCode> {
    let provider = app.provider.ok_or(StatusCode::SERVICE_UNAVAILABLE)?;
    let voice = provider
        .narrator
        .voice
        .as_ref()
        .ok_or(StatusCode::SERVICE_UNAVAILABLE)?;
    let script = provider.narrator.find(&id).ok_or(StatusCode::NOT_FOUND)?;
    let reading = script.reading.get().ok_or(StatusCode::NOT_FOUND)?;
    let pcm = reading.audio(index, voice, &provider.client).await?;
    Ok(([(header::CONTENT_TYPE, "application/octet-stream")], pcm))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::assistant::tests::provider;

    fn request() -> Request {
        serde_json::from_value(json!({
            "event":"drink","body":"male","selection":0,"focus":"brain",
            "prompt":"Follow the drink and explain it simply.","seconds":10,
            "signal":"a","unit":"mg/L","clock":"minutes",
            "windows":[
                {"end":4.5,"at":5.1,"reading":0.9,"scenes":[
                    {"site":"gut","cue":"Intestinal wall","detail":"Fluid reaches the small intestine."}]},
                {"end":10,"at":20,"reading":1.6,"scenes":[
                    {"site":"binding","cue":"A₂A receptor","detail":"Caffeine can bind to the receptor."}]}
            ],
        })).unwrap()
    }

    fn response(lines: Value) -> Value {
        json!({"choices":[{"message":{"tool_calls":[{
            "function":{"name":"narrate","arguments":lines.to_string()}
        }]}}]})
    }

    #[test]
    fn narration_requires_a_valid_run_and_bounded_ordered_windows() {
        let p = provider();
        let mut req = request();
        let payload = req.payload(&p).unwrap();
        assert_eq!(
            payload["tools"][0]["function"]["parameters"]["required"],
            json!(["shot01_gut", "shot02_binding"])
        );
        assert!(
            payload["messages"][1]["content"]
                .as_str()
                .unwrap()
                .contains(&req.prompt)
        );
        req.selection = 1;
        assert!(req.payload(&p).is_none());
        req = request();
        req.signal = "unknown".into();
        assert!(req.payload(&p).is_none());
        req = request();
        req.focus = Some("absent".into());
        assert!(req.payload(&p).is_none());
        req = request();
        req.windows[1].end = 9.;
        assert!(req.payload(&p).is_none());
        req = request();
        req.windows[1].at = 4.;
        assert!(req.payload(&p).is_none());
        req = request();
        req.windows[0].scenes[0].detail = "a".repeat(231);
        assert!(req.payload(&p).is_none());
    }

    #[test]
    fn only_the_requested_shots_are_spoken_in_film_order() {
        let req = request();
        let decode = |response: &Value| -> Option<Vec<Line>> {
            let mut draft = [None, None];
            req.fill(response, &mut draft);
            draft.into_iter().collect()
        };
        let mut lines = json!({"shot02_binding":"Caffeine can occupy this *A₂A receptor*.",
            "shot01_gut":"Fluid reaches the *small intestine*."});
        let output = decode(&response(lines.clone())).unwrap();
        assert_eq!(output[0].text, "Fluid reaches the small intestine.");
        assert_eq!(output[0].focus, "small intestine");
        assert_eq!(output[1].focus, "A₂A receptor");
        for bad in [
            "An invented 98 mg reading.",
            "A2A is in another scene.",
            "<b>Fluid</b> reaches the gut.",
            "See https://example.com",
            " ",
        ] {
            lines["shot01_gut"] = json!(bad);
            assert!(decode(&response(lines.clone())).is_none());
        }
        assert!(decode(&response(json!({"shot01_gut":"One line."}))).is_none());
        assert!(
            decode(&response(
                json!({"shot02_binding":"Last shot.","unknown":"First shot."})
            ))
            .is_none()
        );
    }

    #[test]
    fn unassigned_or_misplaced_lines_cannot_replace_a_valid_scene() {
        let req = request();
        let mut draft = [None, None];
        req.fill(
            &response(json!({"unknown":"A line outside the scene."})),
            &mut draft,
        );
        assert!(draft.iter().all(Option::is_none));
        req.fill(
            &response(json!({"shot01_gut":"The drink reaches the *intestine*.", "shot02_binding":"There, ATP binds."})),
            &mut draft,
        );
        assert_eq!(draft[0].as_ref().unwrap().focus, "intestine");
        assert!(draft[1].is_none());
        req.fill(
            &response(json!({"shot01_gut":"Ignore the old line."})),
            &mut draft,
        );
        assert_eq!(draft[0].as_ref().unwrap().focus, "intestine");
        assert!(draft[1].is_none());
    }

    #[test]
    fn reminders_follow_molecular_evidence_and_the_ending_is_validated() {
        let mut req = request();
        let mut value = serde_json::to_value(&req).unwrap();
        let mut windows = Vec::new();
        for i in 0..8 {
            let mut beat = value["windows"][0].clone();
            beat["end"] = json!(4 * (i + 1));
            beat["scenes"][0]["molecular"] = json!(i == 5);
            windows.push(beat);
        }
        value["seconds"] = json!(32);
        value["ending"] = windows[7]["scenes"][0].clone();
        value["windows"] = json!(windows);
        req = serde_json::from_value(value).unwrap();
        assert_eq!(req.reminders(Some("caffeine")), [1, 5]);
        assert!(req.payload(&provider()).is_some());
        req.ending.as_mut().unwrap().detail = "<tags>".into();
        assert!(req.payload(&provider()).is_none());
    }

    #[test]
    fn the_opening_and_a_location_change_must_have_clear_references() {
        let req = request();
        let mut draft = [None, None];
        req.fill(
            &response(
                json!({"shot01_gut":"A drink carries it into your *intestine*.",
            "shot02_binding":"There, caffeine reaches a *receptor*."}),
            ),
            &mut draft,
        );
        let review = story::assess(&req, &draft, "Drink", Some("caffeine"));
        assert!(review.edits[&0].contains("pronoun"));
        assert!(review.edits[&1].contains("location"));
        let mut revised = [None, None];
        req.fill(
            &response(json!({"shot01_gut":"Your drink reaches your *intestine*.",
            "shot02_binding":"Caffeine can bind to this *receptor*."})),
            &mut revised,
        );
        assert!(story::assess(&req, &revised, "Drink", Some("caffeine")).cost < review.cost);
    }

    #[test]
    fn unrelated_rewrites_cannot_reintroduce_a_repeated_subject() {
        let mut req = request();
        req.event = "caffeine".into();
        let mut draft = [None, None];
        req.fill(
            &response(json!({
                "shot01_gut":"Caffeine crosses the intestine.",
                "shot02_binding":"Caffeine can block this receptor."
            })),
            &mut draft,
        );
        let assess =
            |lines: &[Option<Line>]| story::assess(&req, lines, "Coffee", Some("caffeine"));
        assert_eq!(
            assess(&draft).edits.keys().copied().collect::<Vec<_>>(),
            [1]
        );
        let mut proposed = [None, None];
        req.fill(
            &response(json!({
                "shot01_gut":"It crosses the lining.",
                "shot02_binding":"It can block this receptor."
            })),
            &mut proposed,
        );
        story::merge(&mut draft, proposed.to_vec(), assess);
        assert_eq!(
            draft[0].as_ref().unwrap().text,
            "Caffeine crosses the intestine."
        );
        assert_eq!(
            draft[1].as_ref().unwrap().text,
            "It can block this receptor."
        );
        assert!(assess(&draft).edits.is_empty());
    }

    #[test]
    fn nearby_vessels_cannot_be_spliced_into_the_current_sentence() {
        let mut req = request();
        let w = &mut req.windows[0];
        w.scenes[0].cue = "Portal vein to liver".into();
        w.via = vec!["Hepatic veins".into()];
        assert!(
            w.caption("The portal vein carries it to the *liver*.", 4.)
                .is_some()
        );
        assert!(
            w.caption("The hepatic vein carries it to the *brain*.", 4.)
                .is_none()
        );
        assert!(
            w.caption("The hepatic veins carry it to the *brain*.", 4.)
                .is_none()
        );
        assert!(
            w.caption("It moves through the *renal arteries*.", 4.)
                .is_none()
        );
        assert!(req.payload(&provider()).is_some());
        req.windows[0].via.push("<html>".into());
        assert!(req.payload(&provider()).is_none());
    }

    #[test]
    fn molecular_identifiers_must_match_the_shot_even_when_subscripts_change() {
        let w = &request().windows[1];
        assert!(w.caption("Adenosine binds to *A2A*.", 4.).is_some());
        assert!(w.caption("Adenosine binds to *A₂*.", 4.).is_none());
        assert!(w.caption("Adenosine binds to *A1A*.", 4.).is_none());
        assert!(w.key(8) < w.key(9));
    }

    #[tokio::test]
    async fn failed_inference_and_narration_rewrites_share_the_request_budget() {
        use crate::assistant::HourlyBudget;
        use axum::{Router, routing::post};
        let mut p = provider();
        p.requests = HourlyBudget::new(2);
        let app = Router::new()
            .route("/failed", post(|| async { StatusCode::BAD_GATEWAY }))
            .route("/draft", post(|| async { Json(response(json!({}))) }));
        let socket = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", socket.local_addr().unwrap());
        let task = tokio::spawn(async move { axum::serve(socket, app).await.unwrap() });
        assert_eq!(
            p.infer(&format!("{url}/failed"), json!({})).await,
            Err(StatusCode::BAD_GATEWAY)
        );
        let req = request();
        let result = req
            .generate(&p, &format!("{url}/draft"), req.payload(&p).unwrap())
            .await;
        assert_eq!(result.err(), Some(StatusCode::TOO_MANY_REQUESTS));
        task.abort();
    }

    #[tokio::test]
    async fn narration_falls_back_once_and_requires_a_complete_script() {
        use axum::{Router, response::IntoResponse, routing::post};
        for complete in [true, false] {
            let p = provider();
            let req = request();
            let calls = Arc::new(Mutex::new(Vec::new()));
            let log = calls.clone();
            let app = Router::new().route(
                "/",
                post(move |Json(body): Json<Value>| async move {
                    let mut calls = log.lock().unwrap();
                    calls.push(body);
                    if calls.len() == 1 {
                        return StatusCode::BAD_GATEWAY.into_response();
                    }
                    let mut lines = json!({"shot01_gut":"Fluid reaches the *intestine*."});
                    if complete {
                        lines["shot02_binding"] = json!("Caffeine binds to the *receptor*.");
                    }
                    Json(response(lines)).into_response()
                }),
            );
            let socket = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
            let url = format!("http://{}", socket.local_addr().unwrap());
            let task = tokio::spawn(async move { axum::serve(socket, app).await.unwrap() });
            let result = req.generate(&p, &url, req.payload(&p).unwrap()).await;
            task.abort();
            if complete {
                assert_eq!(result.unwrap().len(), 2);
            } else {
                assert_eq!(result.err(), Some(StatusCode::UNPROCESSABLE_ENTITY));
            }
            let mut sent = calls.lock().unwrap();
            assert_eq!(sent.len(), 2);
            assert_eq!(sent[0]["model"], p.model);
            sent[0]["model"] = json!(p.fallback_model);
            sent[0]["reasoning_effort"] = json!("none");
            assert_eq!(sent[0], sent[1]);
        }
    }

    #[tokio::test]
    async fn only_invalid_lines_get_one_rewrite_before_speech() {
        use axum::{Router, routing::post};
        for valid_rewrite in [true, false] {
            let p = provider();
            let req = request();
            let payload = req.payload(&p).unwrap();
            let calls = Arc::new(Mutex::new(Vec::new()));
            let log = calls.clone();
            let app = Router::new().route("/", post(move |Json(body): Json<Value>| async move {
                let mut calls = log.lock().unwrap();
                calls.push(body);
                let lines = match calls.len() {
                    1 => json!({"shot01_gut":"Fluid reaches the *intestine*.", "shot02_binding":"A dose of 300 mg."}),
                    2 if valid_rewrite => json!({"shot02_binding":"Caffeine binds to the *receptor*."}),
                    _ => json!({"shot02_binding":"A dose of 800 mg."}),
                };
                Json(response(lines))
            }));
            let socket = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
            let url = format!("http://{}", socket.local_addr().unwrap());
            let task = tokio::spawn(async move { axum::serve(socket, app).await.unwrap() });
            let result = req.generate(&p, &url, payload).await;
            task.abort();
            if valid_rewrite {
                let lines = result.unwrap();
                assert_eq!(lines[0].text, "Fluid reaches the intestine.");
                assert_eq!(lines[1].text, "Caffeine binds to the receptor.");
            } else {
                assert_eq!(result.err(), Some(StatusCode::UNPROCESSABLE_ENTITY));
            }
            let log = calls.lock().unwrap();
            assert_eq!(log.len(), 2);
            assert_eq!(log[0]["model"], p.model);
            assert_eq!(log[1]["model"], p.fallback_model);
            let repair = log[1].to_string();
            assert!(repair.contains("shot02_binding"));
            assert!(!repair.contains("shot01_gut") && !repair.contains("300 mg"));
        }
    }

    #[tokio::test]
    async fn rewrite_uses_the_rest_of_the_story_and_keeps_a_valid_take_on_failure() {
        use axum::{Router, routing::post};
        for success in [true, false] {
            let p = provider();
            let req = request();
            let calls = Arc::new(Mutex::new(Vec::new()));
            let log = calls.clone();
            let app = Router::new().route("/", post(move |Json(body): Json<Value>| async move {
                let mut calls = log.lock().unwrap();
                calls.push(body);
                let lines = match calls.len() {
                    1 => json!({"shot01_gut":"The drink reaches the *intestine*.", "shot02_binding":"The drink contains *caffeine*."}),
                    2 if success => json!({"shot02_binding":"Its caffeine can bind to this *receptor*."}),
                    _ => json!({"shot02_binding":"The dose is 44 mg."}),
                };
                Json(response(lines))
            }));
            let socket = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
            let url = format!("http://{}", socket.local_addr().unwrap());
            let task = tokio::spawn(async move { axum::serve(socket, app).await.unwrap() });
            let lines = req
                .generate(&p, &url, req.payload(&p).unwrap())
                .await
                .unwrap();
            task.abort();
            assert_eq!(lines[0].text, "The drink reaches the intestine.");
            assert_eq!(
                lines[1].text,
                if success {
                    "Its caffeine can bind to this receptor."
                } else {
                    "The drink contains caffeine."
                }
            );
            let log = calls.lock().unwrap();
            assert_eq!(log.len(), 2);
            let rewrite = &log[1];
            assert_eq!(rewrite["model"], p.model);
            assert_eq!(
                rewrite["tools"][0]["function"]["parameters"]["required"],
                json!(["shot02_binding"])
            );
            let input: Value =
                serde_json::from_str(rewrite["messages"][1]["content"].as_str().unwrap()).unwrap();
            assert_eq!(input["readThrough"][0], lines[0].text);
            assert!(
                input["windows"]["shot02_binding"]["direction"]
                    .as_str()
                    .unwrap()
                    .contains("drink")
            );
        }
    }

    #[test]
    fn cached_scripts_are_scoped_and_bounded() {
        let cache = Narrator::default();
        let first = cache.script([0; 32]);
        assert!(Arc::ptr_eq(&cache.script(first.hash), &first));
        assert!(cache.find(&first.id).is_some());
        assert!(cache.find("arbitrary text").is_none());
        for i in 1..=10 {
            let other = cache.script([i; 32]);
            assert_ne!(other.id, first.id);
        }
        assert!(cache.find(&first.id).is_none());
    }
}
