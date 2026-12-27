use anyhow::{Context, Result, ensure};
use reqwest::{Client, header};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{env, fs, path::Path, time::Duration};

fn checked(file: &str, bytes: &[u8]) -> bool {
    let Some((id, tail)) = file.split_once('.') else {
        return false;
    };
    !id.is_empty()
        && id
            .bytes()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
        && tail == format!("{:x}.bin", Sha256::digest(bytes))
}
async fn put(client: &Client, base: &str, token: &str, file: &str, bytes: Vec<u8>) -> Result<()> {
    ensure!(
        checked(file, &bytes),
        "Invalid geometry key or SHA-256: {file}"
    );
    let response = client
        .put(format!("{base}/models/{file}"))
        .bearer_auth(token)
        .header(header::CONTENT_TYPE, "application/octet-stream")
        .header(header::CACHE_CONTROL, "public, max-age=31536000, immutable")
        .body(bytes)
        .send()
        .await?
        .error_for_status()?;
    let result: Value = response.json().await?;
    ensure!(result["success"] == true, "R2 rejected {file}");
    Ok(())
}
pub async fn upload(dist: &Path) -> Result<()> {
    let account = env::var("CLOUDFLARE_ACCOUNT_ID").context("Set CLOUDFLARE_ACCOUNT_ID")?;
    let token =
        env::var("CLOUDFLARE_API_TOKEN").context("Set CLOUDFLARE_API_TOKEN for upload only")?;
    let bucket = env::var("R2_BUCKET").context("Set R2_BUCKET")?;
    ensure!(
        account.len() == 32 && account.bytes().all(|v| v.is_ascii_hexdigit()),
        "Invalid Cloudflare account"
    );
    ensure!(
        !token.is_empty()
            && !bucket.is_empty()
            && bucket
                .bytes()
                .all(|v| v.is_ascii_lowercase() || v.is_ascii_digit() || v == b'-'),
        "Invalid R2 configuration"
    );
    let url = format!(
        "https://api.cloudflare.com/client/v4/accounts/{account}/r2/buckets/{bucket}/objects"
    );
    let client = Client::builder()
        .timeout(Duration::from_secs(60))
        .redirect(reqwest::redirect::Policy::none())
        .build()?;
    let mut uploads = vec![];
    for file in
        fs::read_dir(dist.join("models")).context("Build the app before uploading models")?
    {
        let file = file?;
        let name = file
            .file_name()
            .into_string()
            .map_err(|_| anyhow::anyhow!("Unexpected filename"))?;
        if !name.ends_with(".bin") {
            continue;
        }
        ensure!(file.file_type()?.is_file(), "Unexpected model path");
        let bytes = fs::read(file.path())?;
        ensure!(checked(&name, &bytes), "Model checksum mismatch: {name}");
        uploads.push((name, bytes));
    }
    ensure!(!uploads.is_empty(), "Empty model directory");
    for (name, bytes) in uploads {
        put(&client, &url, &token, &name, bytes).await?;
        println!("Uploaded models/{name}");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{Json, Router, body::Bytes, http::HeaderMap, routing::put as upload_route};
    #[tokio::test]
    async fn uploads_verified_bytes_only() {
        let bytes = b"compressed model".to_vec();
        let key = format!("female.{:x}.bin", Sha256::digest(&bytes));
        let api = Router::new().route(
            &format!("/models/{key}"),
            upload_route(|h: HeaderMap, data: Bytes| async move {
                assert_eq!(h["authorization"], "Bearer test");
                assert_eq!(h["content-type"], "application/octet-stream");
                assert_eq!(&data[..], b"compressed model");
                Json(serde_json::json!({"success":true}))
            }),
        );
        let socket = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", socket.local_addr().unwrap());
        let task = tokio::spawn(async move { axum::serve(socket, api).await.unwrap() });
        let client = Client::new();
        put(&client, &base, "test", &key, bytes).await.unwrap();
        assert!(put(&client, &base, "test", &key, vec![0]).await.is_err());
        task.abort();
    }
}
