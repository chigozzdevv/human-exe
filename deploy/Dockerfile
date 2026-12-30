# syntax=docker/dockerfile:1
FROM rust:1.93.0-slim-bookworm AS build
WORKDIR /build
RUN apt-get update && apt-get install -y --no-install-recommends gcc libc6-dev \
    && rm -rf /var/lib/apt/lists/*

# Cargo resolves all workspace members even when only the API is built.
COPY Cargo.toml Cargo.lock ./
COPY engine/Cargo.toml engine/
COPY engine/src/lib.rs engine/src/
COPY tools/Cargo.toml tools/
COPY tools/src/lib.rs tools/src/catalog.rs tools/src/
COPY data/events/ data/events/
COPY data/parameters/circulation.json data/parameters/pronunciation.json data/parameters/
COPY server/ server/
ARG HUMAN_BUILD_JOBS=2
RUN --mount=type=cache,id=human-cargo,target=/usr/local/cargo/registry,sharing=locked \
    --mount=type=cache,id=human-target,target=/build/target,sharing=locked \
    CARGO_PROFILE_RELEASE_LTO=false cargo build --release --locked -p human-server -j "${HUMAN_BUILD_JOBS}" \
    && install -m 755 target/release/human-server /usr/local/bin/human-server

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /usr/local/bin/human-server /usr/local/bin/human-server
COPY --chown=65532:65532 client/dist/intents.json /app/dist/intents.json
ENV HUMAN_HOST=0.0.0.0 PORT=8787 HUMAN_DIST=/app/dist
USER 65532:65532
EXPOSE 8787
STOPSIGNAL SIGINT
CMD ["human-server", "serve"]
