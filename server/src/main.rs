mod assets;
mod assistant;
mod release;
mod session;

use anyhow::{Context, Result, ensure};
use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, Request, State},
    http::{HeaderValue, Method, StatusCode, header},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use mongodb::Collection;
use serde_json::json;
use std::{
    env,
    path::{Path, PathBuf},
    sync::Arc,
    time::Duration,
};
use tower_http::{services::ServeDir, timeout::TimeoutLayer};

#[derive(Clone)]
struct App {
    db: Option<Collection<session::Session>>,
    origin: HeaderValue,
    provider: Option<Arc<assistant::Provider>>,
    assets: Option<String>,
}

async fn guard(State(app): State<App>, req: Request, next: Next) -> Response {
    if req
        .headers()
        .get(header::ORIGIN)
        .is_some_and(|s| s != app.origin)
    {
        return StatusCode::FORBIDDEN.into_response();
    }
    let mut res = if req.method() == Method::OPTIONS {
        (
            StatusCode::NO_CONTENT,
            [
                (header::ACCESS_CONTROL_ALLOW_METHODS, "GET, PUT, POST"),
                (
                    header::ACCESS_CONTROL_ALLOW_HEADERS,
                    "Authorization, Content-Type, If-Match",
                ),
            ],
        )
            .into_response()
    } else {
        next.run(req).await
    };
    let h = res.headers_mut();
    h.insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, app.origin);
    h.insert(
        header::ACCESS_CONTROL_EXPOSE_HEADERS,
        HeaderValue::from_static("ETag"),
    );
    h.insert(header::VARY, HeaderValue::from_static("Origin"));
    h.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    res
}

async fn cache(req: Request, next: Next) -> Response {
    let path = req.uri().path();
    let asset = path.starts_with("/models/") || path.starts_with("/assets/");
    let api = path.starts_with("/api/");
    let mut response = next.run(req).await;
    if !api && response.status().is_success() {
        let h = response.headers_mut();
        h.append(header::VARY, HeaderValue::from_static("Accept-Encoding"));
        h.insert(
            header::CACHE_CONTROL,
            HeaderValue::from_static(if asset {
                "public, max-age=31536000, immutable"
            } else {
                "no-cache"
            }),
        );
    }
    response
}

fn api(app: App) -> Router {
    Router::new()
        .route("/api/config",get(|State(s):State<App>| async move {
            Json(json!({
                "assistant":s.provider.is_some(), "assets":s.assets, "sync":s.db.is_some(),
                "narration":s.provider.is_some(), "speech":s.provider.is_some_and(|p| p.has_voice()),
            }))
        }))
        .route("/api/session",get(session::route).put(session::route).options(||async{}))
        .route("/api/assistant",post(assistant::route).options(||async{}).layer(DefaultBodyLimit::max(49152)))
        .route("/api/narration",post(assistant::narration::script).options(||async{}).layer(DefaultBodyLimit::max(49152)))
        .route("/api/narration/{id}/{index}",post(assistant::narration::audio).options(||async{}))
        .layer(DefaultBodyLimit::max(8192))
        .layer(middleware::from_fn_with_state(app.clone(),guard))
        .layer(TimeoutLayer::with_status_code(StatusCode::REQUEST_TIMEOUT,Duration::from_secs(26)))
        .with_state(app)
}

#[tokio::main]
async fn main() -> Result<()> {
    let mut args = env::args().skip(1);
    let command = args.next().unwrap_or_else(|| "serve".into());
    let dir = env::var_os("HUMAN_DIST")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../client/dist"));
    if matches!(command.as_str(), "stage" | "activate" | "rollback") {
        let root = args.next().context("Expected a release directory")?;
        let target = Path::new(&root);
        let key = (command == "activate")
            .then(|| args.next().context("Expected release ID"))
            .transpose()?;
        ensure!(args.next().is_none(), "Unexpected argument");
        let id = if command == "stage" {
            release::stage(&dir, target)?
        } else {
            release::activate(target, key.as_deref())?
        };
        println!("{id}");
        return Ok(());
    }
    if command == "upload" {
        return assets::upload(&release::resolve(dir)?.0).await;
    }
    let db = session::database().await?;
    match command.as_str() {
        "issue" => return session::issue(&db.context("Set MONGODB_URI")?).await,
        "revoke" => {
            return session::revoke(
                &db.context("Set MONGODB_URI")?,
                &args.next().context("Expected account fingerprint")?,
            )
            .await;
        }
        "serve" => (),
        _ => anyhow::bail!(
            "Usage: human-server [serve | issue | revoke ACCOUNT | upload | stage DIR | activate DIR ID | rollback DIR]"
        ),
    }
    let host = env::var("HUMAN_HOST").unwrap_or_else(|_| "127.0.0.1".into());
    let port = env::var("PORT")
        .unwrap_or_else(|_| "8787".into())
        .parse::<u16>()?;
    let socket = tokio::net::TcpListener::bind((host.as_str(), port)).await?;
    let address = socket.local_addr()?;
    let origin = env::var("HUMAN_APP_ORIGIN").unwrap_or_else(|_| format!("http://{address}"));
    let assets = env::var("R2_PUBLIC_URL").ok().filter(|s| !s.is_empty());
    if let Some(base) = &assets {
        let url = reqwest::Url::parse(base)?;
        ensure!(
            url.scheme() == "https"
                && url.username().is_empty()
                && url.password().is_none()
                && url.query().is_none()
                && url.fragment().is_none(),
            "Use a public HTTPS R2 base URL without credentials or query parameters"
        );
    }
    let (active, previous) = release::resolve(dir)?;
    let provider = assistant::Provider::configured(&active)?;
    let app = App {
        db,
        provider,
        origin: origin.parse()?,
        assets,
    };

    let serve = |dir| ServeDir::new(dir).precompressed_br().precompressed_gzip();
    let site = serve(active);
    let router = api(app).route("/health", get(|| async { "ok" }));
    let router = if let Some(backup) = previous {
        router.fallback_service(site.fallback(serve(backup)))
    } else {
        router.fallback_service(site)
    }
    .layer(middleware::from_fn(cache));
    println!("Listening on http://{address}");
    axum::serve(socket, router)
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await?;
    Ok(())
}
