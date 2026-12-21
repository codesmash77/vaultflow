# Stage 1: Build React PWA bundle
FROM node:22-alpine AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: Build Rust Axum + redb server
FROM rust:1-bookworm AS rust-builder
WORKDIR /app
COPY Cargo.toml ./
COPY crates/ ./crates/
RUN cargo build --release -p budget-server

# Stage 3: Minimal runtime image
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app

COPY --from=rust-builder /app/target/release/budget-server /usr/local/bin/budget-server
COPY --from=frontend-builder /app/frontend/dist /app/frontend/dist

ENV VAULTFLOW_ADDR=0.0.0.0:8080
ENV VAULTFLOW_DB_PATH=/data/vaultflow.redb
ENV VAULTFLOW_STATIC_DIR=/app/frontend/dist
ENV RUST_LOG=info

VOLUME ["/data"]
EXPOSE 8080

CMD ["budget-server"]
