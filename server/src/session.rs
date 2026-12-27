use crate::App;
use anyhow::{Context, Result, ensure};
use axum::{
    Json,
    body::to_bytes,
    extract::{Request, State},
    http::{Method, StatusCode, header},
    response::{IntoResponse, Response},
};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use mongodb::{Client, Collection, bson::doc, options::ReturnDocument};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::env;

#[derive(Serialize, Deserialize)]
pub struct Session {
    #[serde(rename = "_id")]
    account: String,
    revision: i64,
    snapshot: String,
}
impl Session {
    fn tag(&self) -> String {
        format!("\"{}.{}\"", self.account, self.revision)
    }
    fn response(&self, status: StatusCode) -> Response {
        let Ok(snapshot) = serde_json::from_str::<Value>(&self.snapshot) else {
            return StatusCode::INTERNAL_SERVER_ERROR.into_response();
        };
        (
            status,
            [(header::ETAG, self.tag())],
            Json(json!({"account":self.account,"revision":self.revision,"snapshot":snapshot})),
        )
            .into_response()
    }
}

pub async fn database() -> Result<Option<Collection<Session>>> {
    let Ok(uri) = env::var("MONGODB_URI") else {
        return Ok(None);
    };
    if uri.is_empty() {
        return Ok(None);
    }
    let client = Client::with_uri_str(uri)
        .await
        .context("MongoDB configuration")?;
    let db = client.database(&env::var("MONGODB_DATABASE").unwrap_or_else(|_| "human".into()));
    db.run_command(doc! {"ping":1}).await?;
    Ok(Some(db.collection("sessions")))
}
fn fingerprint(code: &str) -> String {
    format!("{:x}", Sha256::digest(code.as_bytes()))
}

pub async fn issue(db: &Collection<Session>) -> Result<()> {
    let code = URL_SAFE_NO_PAD.encode(rand::random::<[u8; 32]>());
    let record = Session {
        account: fingerprint(&code),
        revision: 0,
        snapshot: "null".into(),
    };
    db.insert_one(&record).await?;
    eprintln!("Account fingerprint {}", record.account);
    println!("{code}");
    Ok(())
}
pub async fn revoke(db: &Collection<Session>, id: &str) -> Result<()> {
    ensure!(
        id.len() == 64 && id.bytes().all(|c| c.is_ascii_hexdigit()),
        "Expected the 64-character account fingerprint"
    );
    ensure!(
        db.delete_one(doc! {"_id":id}).await?.deleted_count == 1,
        "Unknown account"
    );
    Ok(())
}

fn safe(v: &Value, depth: u8) -> bool {
    const BLOCKED: &[&str] = &[
        "__proto__",
        "prototype",
        "constructor",
        "prompt",
        "question",
        "answer",
        "token",
        "password",
        "credentials",
        "secret",
        "samples",
        "readings",
        "values",
        "raw",
        "text",
    ];
    match v {
        Value::Array(a) => depth < 10 && a.len() <= 32 && a.iter().all(|x| safe(x, depth + 1)),
        Value::Object(o) => {
            depth < 10
                && o.iter().all(|(k, v)| {
                    !BLOCKED.contains(&k.to_ascii_lowercase().as_str()) && safe(v, depth + 1)
                })
        }
        Value::String(s) => s.encode_utf16().count() <= 256,
        _ => true,
    }
}

fn valid(v: &Value) -> bool {
    if v.is_null() {
        return true;
    }
    v["plan"]
        .get("event")
        .or_else(|| v.get("event"))
        .and_then(Value::as_str)
        .is_some_and(|event| {
            !event.is_empty()
                && event.len() <= 128
                && !event.starts_with('-')
                && event
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || c == b'-')
        })
        && safe(v, 0)
}

fn unauthorized() -> Response {
    (
        StatusCode::UNAUTHORIZED,
        [(header::WWW_AUTHENTICATE, "Bearer")],
    )
        .into_response()
}
pub async fn route(State(app): State<App>, req: Request) -> Result<Response, StatusCode> {
    let db = app.db.ok_or(StatusCode::SERVICE_UNAVAILABLE)?;
    let Some(code) = req
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.strip_prefix("Bearer "))
        .filter(|s| {
            s.len() == 43
                && s.bytes()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'-'))
        })
    else {
        return Ok(unauthorized());
    };
    let id = fingerprint(code);
    let lookup = || async {
        db.find_one(doc! {"_id":&id})
            .await
            .map_err(|_| StatusCode::SERVICE_UNAVAILABLE)
    };
    let Some(record) = lookup().await? else {
        return Ok(unauthorized());
    };
    if req.method() == Method::GET {
        return Ok(record.response(StatusCode::OK));
    }
    let tag = req
        .headers()
        .get(header::IF_MATCH)
        .ok_or(StatusCode::PRECONDITION_REQUIRED)?;
    if tag != record.tag().as_str() {
        return Ok(record.response(StatusCode::PRECONDITION_FAILED));
    }
    if req
        .headers()
        .get(header::CONTENT_TYPE)
        .is_none_or(|v| v != "application/json")
    {
        return Err(StatusCode::UNSUPPORTED_MEDIA_TYPE);
    }
    let bytes = to_bytes(req.into_body(), 16384)
        .await
        .map_err(|_| StatusCode::PAYLOAD_TOO_LARGE)?;
    let value: Value = serde_json::from_slice(&bytes).map_err(|_| StatusCode::BAD_REQUEST)?;
    if !valid(&value) {
        return Err(StatusCode::BAD_REQUEST);
    }
    let data = value.to_string();
    if data.len() > 16384 {
        return Err(StatusCode::PAYLOAD_TOO_LARGE);
    }
    let increment = i64::from(data != record.snapshot);
    let updated = db
        .find_one_and_update(
            doc! {"_id":&id,"revision":record.revision},
            doc! {"$inc":{"revision":increment},"$set":{"snapshot":data}},
        )
        .return_document(ReturnDocument::After)
        .await
        .map_err(|_| StatusCode::SERVICE_UNAVAILABLE)?;
    if let Some(row) = updated {
        return Ok(row.response(StatusCode::OK));
    }
    Ok(lookup().await?.map_or_else(unauthorized, |row| {
        row.response(StatusCode::PRECONDITION_FAILED)
    }))
}

#[test]
fn rejects_private_data() {
    assert!(valid(&json!({"plan":{"event":"coffee"}})));
    assert!(valid(&Value::Null));
    for v in [
        json!({"event":"-bad"}),
        json!({"event":"coffee","x":[{"Prompt":"x"}]}),
        json!({"event":"a","s":vec![1;33]}),
    ] {
        assert!(!valid(&v));
    }
}
