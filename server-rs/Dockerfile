FROM rust:1-bookworm AS builder

WORKDIR /app

COPY Cargo.toml ./
RUN mkdir -p src && echo "fn main() {}" > src/main.rs && cargo build --release && rm -rf src

COPY src ./src
RUN touch src/main.rs && cargo build --release

FROM debian:bookworm-slim AS runtime

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd -g 1000 appgroup \
    && useradd -u 1000 -g 1000 -s /usr/sbin/nologin -M appuser

WORKDIR /app
COPY --from=builder --chown=1000:1000 /app/target/release/blade-arena-server-rs /app/blade-arena-server-rs

USER 1000:1000

ENV HOST=0.0.0.0
ENV PORT=3001
EXPOSE 3001

HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
    CMD curl -fsS http://127.0.0.1:3001/api/healthz || exit 1

CMD ["/app/blade-arena-server-rs"]
