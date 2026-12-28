mod bot;
mod manager;
mod protocol;
mod room;

use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        State,
    },
    http::StatusCode,
    response::IntoResponse,
    routing::get,
    Json, Router,
};
use futures_util::{SinkExt, StreamExt};
use manager::{QuickMatchResult, RoomManager};
use protocol::{
    sanitize_name, validate_player_input, validate_room_code, ClientMessage, ServerMessage,
    HEARTBEAT_INTERVAL_MS, MAX_WS_PAYLOAD_BYTES, PHYSICS_TICK_HZ, PHYSICS_TICK_MS,
};
use room::now_ms;
use serde_json::json;
use std::{
    collections::HashMap,
    net::SocketAddr,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    time::{Duration, Instant},
};
use tokio::{
    net::{TcpListener, TcpStream},
    sync::{mpsc, RwLock},
};
use uuid::Uuid;

struct AppState {
    clients: RwLock<HashMap<String, mpsc::UnboundedSender<Message>>>,
    rooms: RwLock<RoomManager>,
    shutting_down: AtomicBool,
    started_at: Instant,
}

impl AppState {
    fn new() -> Self {
        Self {
            clients: RwLock::new(HashMap::new()),
            rooms: RwLock::new(RoomManager::new()),
            shutting_down: AtomicBool::new(false),
            started_at: Instant::now(),
        }
    }

    async fn send_json(&self, player_id: &str, msg: &ServerMessage) {
        if let Ok(payload) = serde_json::to_string(msg) {
            self.send_text(player_id, payload).await;
        }
    }

    async fn send_text(&self, player_id: &str, payload: String) {
        let clients = self.clients.read().await;
        if let Some(tx) = clients.get(player_id) {
            let _ = tx.send(Message::Text(payload.into()));
        }
    }
}

struct NoDelayListener {
    inner: TcpListener,
}

impl axum::serve::Listener for NoDelayListener {
    type Io = TcpStream;
    type Addr = SocketAddr;

    async fn accept(&mut self) -> (Self::Io, Self::Addr) {
        loop {
            match self.inner.accept().await {
                Ok((stream, addr)) => {
                    let _ = stream.set_nodelay(true);
                    return (stream, addr);
                }
                Err(err) => {
                    eprintln!("[game-server-rs] accept error: {err}");
                    tokio::time::sleep(Duration::from_millis(50)).await;
                }
            }
        }
    }

    fn local_addr(&self) -> std::io::Result<Self::Addr> {
        self.inner.local_addr()
    }
}

async fn healthz(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    (
        StatusCode::OK,
        Json(json!({
            "status": "ok",
            "engine": "rust",
            "tickHz": PHYSICS_TICK_HZ,
            "uptimeSec": state.started_at.elapsed().as_secs()
        })),
    )
}

async fn readyz(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    if state.shutting_down.load(Ordering::Relaxed) {
        (StatusCode::SERVICE_UNAVAILABLE, Json(json!({ "status": "shutting_down" })))
    } else {
        (StatusCode::OK, Json(json!({ "status": "ready" })))
    }
}

async fn stats(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    let connected_clients = state.clients.read().await.len();
    let (active_rooms, queued_players) = {
        let rooms = state.rooms.read().await;
        (rooms.active_room_count(), rooms.queued_player_count())
    };
    (
        StatusCode::OK,
        Json(json!({
            "connectedClients": connected_clients,
            "activeRooms": active_rooms,
            "queuedPlayers": queued_players,
            "engine": "rust",
            "tickHz": PHYSICS_TICK_HZ
        })),
    )
}

async fn ws_handler(
    ws: WebSocketUpgrade,
    State(state): State<Arc<AppState>>,
) -> impl IntoResponse {
    ws.max_message_size(MAX_WS_PAYLOAD_BYTES)
        .on_upgrade(move |socket| handle_socket(socket, state))
}

async fn handle_socket(socket: WebSocket, state: Arc<AppState>) {
    let player_id = Uuid::new_v4().to_string();
    let (mut ws_sender, mut ws_receiver) = socket.split();
    let (tx, mut rx) = mpsc::unbounded_channel::<Message>();

    {
        let mut clients = state.clients.write().await;
        clients.insert(player_id.clone(), tx.clone());
    }

    let connected = ServerMessage::Connected {
        player_id: player_id.clone(),
        server_time_ms: now_ms(),
    };
    if let Ok(payload) = serde_json::to_string(&connected) {
        let _ = tx.send(Message::Text(payload.into()));
    }

    let writer = tokio::spawn(async move {
        while let Some(msg) = rx.recv().await {
            if ws_sender.send(msg).await.is_err() {
                break;
            }
        }
    });

    let alive = Arc::new(AtomicBool::new(true));
    let alive_hb = Arc::clone(&alive);
    let tx_hb = tx.clone();
    let heartbeat = tokio::spawn(async move {
        let mut interval = tokio::time::interval(Duration::from_millis(HEARTBEAT_INTERVAL_MS));
        interval.tick().await;
        loop {
            interval.tick().await;
            if !alive_hb.swap(false, Ordering::Relaxed) {
                let _ = tx_hb.send(Message::Close(None));
                break;
            }
            if tx_hb.send(Message::Ping(Vec::new().into())).is_err() {
                break;
            }
        }
    });

    while let Some(Ok(msg)) = ws_receiver.next().await {
        alive.store(true, Ordering::Relaxed);
        match msg {
            Message::Text(text) => {
                process_text_message(&state, &player_id, &text).await;
            }
            Message::Pong(_) | Message::Ping(_) => {}
            Message::Close(_) => break,
            Message::Binary(_) => {
                state
                    .send_json(
                        &player_id,
                        &ServerMessage::Error {
                            code: "INVALID_JSON".to_string(),
                            message: "Message must be valid JSON.".to_string(),
                        },
                    )
                    .await;
            }
        }
    }

    heartbeat.abort();
    writer.abort();

    {
        let mut clients = state.clients.write().await;
        clients.remove(&player_id);
    }

    let left = state.rooms.write().await.leave_current(&player_id);
    if let Some(room_code) = left.room_code {
        let notice = ServerMessage::OpponentLeft { room_code };
        for other_id in left.remaining_humans {
            state.send_json(&other_id, &notice).await;
        }
    }
}

async fn process_text_message(state: &Arc<AppState>, player_id: &str, text: &str) {
    let parsed: ClientMessage = match serde_json::from_str(text) {
        Ok(msg) => msg,
        Err(_) => {
            state
                .send_json(
                    player_id,
                    &ServerMessage::Error {
                        code: "INVALID_JSON".to_string(),
                        message: "Message must be valid JSON.".to_string(),
                    },
                )
                .await;
            return;
        }
    };

    match parsed {
        ClientMessage::Ping { client_time_ms } => {
            if !client_time_ms.is_finite() || client_time_ms < 0.0 {
                send_invalid_payload(state, player_id).await;
                return;
            }
            state
                .send_json(
                    player_id,
                    &ServerMessage::Pong {
                        client_time_ms,
                        server_time_ms: now_ms(),
                    },
                )
                .await;
        }
        ClientMessage::CreateRoom { name } => {
            let Ok(clean_name) = sanitize_name(&name) else {
                send_invalid_payload(state, player_id).await;
                return;
            };
            let (room_code, mode, slot, snapshot) = state
                .rooms
                .write()
                .await
                .create_private_room(player_id.to_string(), clean_name, now_ms());
            state
                .send_json(
                    player_id,
                    &ServerMessage::RoomJoined {
                        room_code,
                        mode,
                        player_id: player_id.to_string(),
                        slot,
                    },
                )
                .await;
            state
                .send_json(player_id, &ServerMessage::Snapshot { snapshot })
                .await;
        }
        ClientMessage::JoinRoom { name, room_code } => {
            let (Ok(clean_name), Ok(clean_code)) =
                (sanitize_name(&name), validate_room_code(&room_code))
            else {
                send_invalid_payload(state, player_id).await;
                return;
            };
            let joined = state
                .rooms
                .write()
                .await
                .join_private_room(player_id.to_string(), clean_name, &clean_code);
            match joined {
                Ok((room_code, mode, slot)) => {
                    state
                        .send_json(
                            player_id,
                            &ServerMessage::RoomJoined {
                                room_code,
                                mode,
                                player_id: player_id.to_string(),
                                slot,
                            },
                        )
                        .await;
                }
                Err((code, message)) => {
                    state
                        .send_json(
                            player_id,
                            &ServerMessage::Error {
                                code: code.to_string(),
                                message,
                            },
                        )
                        .await;
                }
            }
        }
        ClientMessage::StartBot { name } => {
            let Ok(clean_name) = sanitize_name(&name) else {
                send_invalid_payload(state, player_id).await;
                return;
            };
            let (room_code, mode, slot) = state
                .rooms
                .write()
                .await
                .start_bot_match(player_id.to_string(), clean_name);
            state
                .send_json(
                    player_id,
                    &ServerMessage::RoomJoined {
                        room_code,
                        mode,
                        player_id: player_id.to_string(),
                        slot,
                    },
                )
                .await;
        }
        ClientMessage::JoinQuick { name } => {
            let Ok(clean_name) = sanitize_name(&name) else {
                send_invalid_payload(state, player_id).await;
                return;
            };
            let result = state
                .rooms
                .write()
                .await
                .enqueue_quick_match(player_id.to_string(), clean_name);
            match result {
                QuickMatchResult::Queued { position } => {
                    state
                        .send_json(player_id, &ServerMessage::Queued { position })
                        .await;
                }
                QuickMatchResult::Matched {
                    room_code,
                    mode,
                    players,
                } => {
                    for (pid, slot) in players {
                        state
                            .send_json(
                                &pid,
                                &ServerMessage::RoomJoined {
                                    room_code: room_code.clone(),
                                    mode,
                                    player_id: pid.clone(),
                                    slot,
                                },
                            )
                            .await;
                    }
                }
            }
        }
        ClientMessage::Input { input } => {
            if !validate_player_input(&input) {
                send_invalid_payload(state, player_id).await;
                return;
            }
            state.rooms.write().await.set_input(player_id, input);
        }
        ClientMessage::Rematch => {
            state.rooms.write().await.request_rematch(player_id);
        }
        ClientMessage::LeaveRoom => {
            let left = state.rooms.write().await.leave_current(player_id);
            state.send_json(player_id, &ServerMessage::LeftRoom).await;
            if let Some(room_code) = left.room_code {
                let notice = ServerMessage::OpponentLeft { room_code };
                for other_id in left.remaining_humans {
                    state.send_json(&other_id, &notice).await;
                }
            }
        }
    }
}

async fn send_invalid_payload(state: &Arc<AppState>, player_id: &str) {
    state
        .send_json(
            player_id,
            &ServerMessage::Error {
                code: "INVALID_PAYLOAD".to_string(),
                message: "Invalid message payload.".to_string(),
            },
        )
        .await;
}

async fn shutdown_signal(state: Arc<AppState>) {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };

    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut sig) =
            tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            sig.recv().await;
        }
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => println!("[game-server-rs] received SIGINT, shutting down..."),
        _ = terminate => println!("[game-server-rs] received SIGTERM, shutting down..."),
    }

    state.shutting_down.store(true, Ordering::Relaxed);
}

#[tokio::main]
async fn main() {
    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(3001);
    let host = std::env::var("HOST").unwrap_or_else(|_| "0.0.0.0".to_string());
    let addr: SocketAddr = format!("{host}:{port}")
        .parse()
        .expect("valid bind address");

    let state = Arc::new(AppState::new());

    // 60Hz authoritative physics loop (emits 30Hz snapshots + immediate combat/phase events)
    let sim_state = Arc::clone(&state);
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(Duration::from_micros(
            (PHYSICS_TICK_MS * 1000.0).round() as u64,
        ));
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        let mut last = Instant::now();
        loop {
            interval.tick().await;
            if sim_state.shutting_down.load(Ordering::Relaxed) {
                break;
            }
            let now = Instant::now();
            let dt_ms = (now.duration_since(last).as_secs_f64() * 1000.0).min(100.0);
            last = now;
            let timestamp_ms = now_ms();

            let broadcasts = {
                let mut rooms = sim_state.rooms.write().await;
                rooms.tick_all(dt_ms, timestamp_ms)
            };

            if !broadcasts.is_empty() {
                let clients = sim_state.clients.read().await;
                for (recipients, payload) in broadcasts {
                    for pid in recipients {
                        if let Some(tx) = clients.get(&pid) {
                            let _ = tx.send(Message::Text(payload.clone().into()));
                        }
                    }
                }
            }
        }
    });

    let app = Router::new()
        .route("/api/healthz", get(healthz))
        .route("/healthz", get(healthz))
        .route("/api/readyz", get(readyz))
        .route("/readyz", get(readyz))
        .route("/api/stats", get(stats))
        .route("/ws", get(ws_handler))
        .with_state(Arc::clone(&state));

    let inner = TcpListener::bind(addr).await.expect("bind TCP listener");
    let listener = NoDelayListener { inner };
    println!(
        "[game-server-rs] listening on http://{addr} (ws path: /ws, physics: {PHYSICS_TICK_HZ}Hz, snapshots: 30Hz, heartbeat: {HEARTBEAT_INTERVAL_MS}ms)"
    );

    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal(state))
        .await
        .expect("server exited with error");
}
