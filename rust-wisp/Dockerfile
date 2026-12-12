FROM rust:1-bookworm AS builder
RUN apt-get update && apt-get install -y git && rm -rf /var/lib/apt/lists/*
RUN git clone --depth 1 https://github.com/MercuryWorkshop/epoxy-tls.git /src
WORKDIR /src/server
RUN cargo build --release

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=builder /src/server/target/release/epoxy-server /usr/local/bin/epoxy-server
COPY rust-wisp/config.toml /etc/epoxy-server/config.toml
EXPOSE 8080
CMD ["epoxy-server", "/etc/epoxy-server/config.toml"]
