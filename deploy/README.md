# Deploy Human.exe

Firebase serves [the viewer](https://humanexe.web.app) and its content-addressed assets. The Rust service runs in Docker behind Caddy at [human-api.trydepth.xyz](https://human-api.trydepth.xyz/health). The browser can load geometry from Firebase without a storage token or an R2 account.

## Build a matching pair

Use the repository's pinned Rust toolchain and the client lockfile. Run the tests before the production build because the test script rebuilds the client.

```sh
cd client
npm ci
npm test
VITE_HUMAN_API_URL=https://human-api.trydepth.xyz npm run build
cd ..
cargo test --locked -p human-server
```

Keep this build's `client/dist/intents.json` with its server source. The Docker build copies the catalogue into the image. Firebase excludes the catalogue, private release manifest and precompressed sidecars. Hashed files under `/assets` and `/models` can be cached for a year.

## Prepare the API host once

Create the external Docker network `human-edge` and attach the Caddy container to it. Keep that attachment when replacing Caddy. Install [the site block](Caddyfile) in Caddy's configuration, validate the combined configuration and reload it. The proxied Cloudflare CNAME `human-api` targets `trydepth.xyz`, whose address points to the VPS. The API has no published host port.

Store the server environment in `/opt/human/shared/server.env` with mode 0600 outside the build context. Set `BOUNDLESS_API_KEY`, `BOUNDLESS_MODEL` and optionally `DEEPGRAM_API_KEY`. Set provider budgets with `HUMAN_AI_REQUESTS_PER_HOUR` and `HUMAN_SPEECH_CHARS_PER_HOUR`. The limits are per process. Use provider account limits for spend control. Only configure MongoDB when enabling device pairing.

For optional R2 delivery, upload the verified packs under `models/` using the [upload instructions](../readme.md#hosted-configuration). Enable GET from the viewer origin on the bucket. Set `R2_PUBLIC_URL` in the server environment only after verifying a pack from the public domain. Keep the Firebase copies for fallback. Upload credentials stay out of the API container.

## Release

In a fresh directory on the Docker build host, stage the files allowed by [the Docker context](../.dockerignore) plus `deploy/`. Use a unique release tag and preserve the previous image and matching client build.

```sh
export HUMAN_RELEASE=YOUR_RELEASE_TAG
DOCKER_BUILDKIT=1 docker build -f deploy/Dockerfile -t "human-api:$HUMAN_RELEASE" .
docker compose -f deploy/compose.yaml up -d --wait
curl -fsS https://human-api.trydepth.xyz/health
curl -fsS -H 'Origin: https://humanexe.web.app' https://human-api.trydepth.xyz/api/config
```

From the checkout with the complete production build, release only the Human.exe Hosting target. The Firebase project is shared. Confirm the CLI reports `hosting[humanexe]` and the URL below.

```sh
FIREBASE_HOSTING_UPLOAD_CONCURRENCY=3 firebase deploy --project tryrefloor --only hosting:humanexe
```

Open https://humanexe.web.app in a fresh browser session. Confirm both body references load. Run the coffee example, inspect a caffeine molecule, return to the paused frame and play again. Verify narration when configured.

To roll back, select the previous release for the `humanexe` site in Firebase Hosting and run Compose from the matching server release with its earlier `HUMAN_RELEASE` tag. Repeat the checks.
