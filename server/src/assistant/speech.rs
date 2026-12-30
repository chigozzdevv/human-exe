use axum::{body::Bytes, http::StatusCode};
use serde_json::json;
use std::{
    collections::VecDeque,
    env,
    sync::Mutex,
    time::{Duration, Instant},
};
use tokio::sync::Semaphore;

const SPEAK: &str = "https://api.deepgram.com/v1/speak";
const SAMPLE_RATE: usize = 24_000;
const HOUR: Duration = Duration::from_secs(3600);

pub(super) struct Voice {
    key: String,
    limit: usize,
    spent: Mutex<VecDeque<(Instant, usize)>>,
    available: Semaphore,
}

impl Voice {
    pub fn configured() -> anyhow::Result<Option<Self>> {
        let key = env::var("DEEPGRAM_API_KEY").unwrap_or_default();
        if key.trim().is_empty() {
            return Ok(None);
        }
        let limit = env::var("HUMAN_SPEECH_CHARS_PER_HOUR")
            .ok()
            .filter(|s| !s.is_empty())
            .map(|s| s.parse())
            .transpose()?
            .unwrap_or(30_000);
        Ok((limit > 0).then(|| Self::new(key, limit)))
    }

    fn new(key: String, limit: usize) -> Self {
        Self {
            key,
            limit,
            spent: Mutex::default(),
            available: Semaphore::new(4),
        }
    }

    fn reserve(&self, chars: usize, now: Instant) -> Result<(), StatusCode> {
        let mut spent = self.spent.lock().unwrap();
        while spent
            .front()
            .is_some_and(|(at, _)| now.duration_since(*at) >= HOUR)
        {
            spent.pop_front();
        }
        if chars + spent.iter().map(|(_, n)| n).sum::<usize>() > self.limit {
            return Err(StatusCode::TOO_MANY_REQUESTS);
        }
        spent.push_back((now, chars));
        Ok(())
    }

    pub async fn speak(&self, client: &reqwest::Client, line: &str) -> Result<Bytes, StatusCode> {
        self.request(client, SPEAK, line).await
    }

    async fn request(
        &self,
        client: &reqwest::Client,
        url: &str,
        line: &str,
    ) -> Result<Bytes, StatusCode> {
        let _permit = self
            .available
            .try_acquire()
            .map_err(|_| StatusCode::TOO_MANY_REQUESTS)?;
        let text = pronounce(line);
        self.reserve(text.chars().count(), Instant::now())?;
        let mut res = client
            .post(url)
            .timeout(Duration::from_secs(8))
            .query(&[
                ("model", "aura-2-athena-en"),
                ("encoding", "linear16"),
                ("sample_rate", "24000"),
                ("container", "none"),
                ("mip_opt_out", "true"),
            ])
            .header("Authorization", format!("Token {}", self.key))
            .json(&json!({"text":text}))
            .send()
            .await
            .map_err(|e| {
                if e.is_timeout() {
                    StatusCode::GATEWAY_TIMEOUT
                } else {
                    StatusCode::BAD_GATEWAY
                }
            })?;
        if !res.status().is_success() {
            eprintln!("Deepgram returned HTTP {}", res.status().as_u16());
            return Err(if res.status() == StatusCode::TOO_MANY_REQUESTS {
                StatusCode::TOO_MANY_REQUESTS
            } else {
                StatusCode::BAD_GATEWAY
            });
        }
        let mime = res
            .headers()
            .get("content-type")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        if !mime.starts_with("audio/") && mime != "application/octet-stream" {
            return Err(StatusCode::BAD_GATEWAY);
        }
        let mut pcm = Vec::new();
        while let Some(chunk) = res.chunk().await.map_err(|_| StatusCode::BAD_GATEWAY)? {
            if pcm.len() + chunk.len() > 12 * SAMPLE_RATE * 2 {
                return Err(StatusCode::BAD_GATEWAY);
            }
            pcm.extend_from_slice(&chunk);
        }
        if pcm.len() < SAMPLE_RATE / 2 || !pcm.len().is_multiple_of(2) || pcm.starts_with(b"RIFF") {
            return Err(StatusCode::BAD_GATEWAY);
        }
        Ok(Bytes::from(pcm))
    }
}

fn pronounce(line: &str) -> String {
    const DIGITS: [&str; 10] = [
        "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
    ];
    let mut text = String::new();
    for c in line.chars() {
        match c {
            '₀'..='₉' => {
                text.push(' ');
                text.push_str(DIGITS[c as usize - '₀' as usize]);
                text.push(' ');
            }
            'α' => text.push_str("alpha"),
            'β' => text.push_str("beta"),
            'γ' => text.push_str("gamma"),
            _ => text.push(c),
        }
    }
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        Json, Router,
        http::{HeaderMap, Uri},
        routing::post,
    };
    use serde_json::Value;

    #[tokio::test]
    async fn only_the_spoken_line_reaches_the_voice_provider() {
        let api = Router::new()
            .route(
                "/speak",
                post(
                    |uri: Uri, headers: HeaderMap, Json(body): Json<Value>| async move {
                        assert_eq!(headers["authorization"], "Token test");
                        assert_eq!(body, json!({"text":"Oxygen enters the blood."}));
                        let query = uri.query().unwrap();
                        for setting in [
                            "model=aura-2-athena-en",
                            "sample_rate=24000",
                            "encoding=linear16",
                            "container=none",
                            "mip_opt_out=true",
                        ] {
                            assert!(query.contains(setting));
                        }
                        ([("content-type", "audio/linear16")], vec![1u8; SAMPLE_RATE])
                    },
                ),
            )
            .route("/busy", post(|| async { StatusCode::TOO_MANY_REQUESTS }))
            .route("/empty", post(|| async { Json(json!({})) }));
        let socket = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", socket.local_addr().unwrap());
        let task = tokio::spawn(async move { axum::serve(socket, api).await.unwrap() });
        let voice = Voice::new("test".into(), 500);
        let client = reqwest::Client::new();
        let request = async |path: &str| {
            voice
                .request(
                    &client,
                    &format!("{url}/{path}"),
                    "Oxygen enters the blood.",
                )
                .await
        };
        assert_eq!(request("speak").await.unwrap().len(), SAMPLE_RATE);
        assert_eq!(
            request("busy").await.unwrap_err(),
            StatusCode::TOO_MANY_REQUESTS
        );
        assert_eq!(request("empty").await.unwrap_err(), StatusCode::BAD_GATEWAY);
        task.abort();
    }

    #[test]
    fn usage_expires_on_a_rolling_hour() {
        let voice = Voice::new("test".into(), 50);
        let now = Instant::now();
        voice.reserve(20, now).unwrap();
        voice.reserve(30, now + Duration::from_secs(1)).unwrap();
        assert_eq!(voice.reserve(1, now), Err(StatusCode::TOO_MANY_REQUESTS));
        voice.reserve(20, now + HOUR).unwrap();
        assert!(voice.reserve(1, now + HOUR).is_err());
    }

    #[test]
    fn subscripts_are_spoken() {
        assert_eq!(
            pronounce("At the A₂A receptor, β cells."),
            "At the A two A receptor, beta cells."
        );
    }
}
