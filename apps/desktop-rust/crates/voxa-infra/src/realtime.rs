use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, RwLock};
use std::time::Duration;

use async_trait::async_trait;
use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use tokio::sync::{mpsc, oneshot, watch, Mutex};
use tokio::task::JoinHandle;
use tokio_tungstenite::connect_async;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::HeaderValue;
use tokio_tungstenite::tungstenite::Message;
use tracing::{debug, warn};
use url::Url;
use voxa_domain::errors::{DomainError, DomainResult};
use voxa_domain::events::RealtimeEvent;
use voxa_domain::ports::{RealtimeEventHandler, RealtimePort, RealtimeSubscriptionId};

const DEFAULT_ACK_TIMEOUT: Duration = Duration::from_secs(10);
const HANDSHAKE_TIMEOUT: Duration = Duration::from_secs(10);
const INITIAL_RECONNECT_DELAY: Duration = Duration::from_secs(1);
const MAX_RECONNECT_DELAY: Duration = Duration::from_secs(15);

/// Parsed Engine.IO v4 / Socket.IO v4 text frame.
#[derive(Debug, Clone, PartialEq)]
pub enum SocketIoPacket {
    /// Engine.IO `0{...}` open handshake.
    EngineOpen {
        sid: String,
        ping_interval_ms: u64,
        ping_timeout_ms: u64,
    },
    /// Engine.IO `1` close.
    EngineClose,
    /// Engine.IO `2` ping (must reply with `3`).
    EnginePing,
    /// Engine.IO `3` pong.
    EnginePong,
    /// Socket.IO `40` namespace connect acknowledgement.
    SocketConnect {
        namespace: String,
        payload: Option<Value>,
    },
    /// Socket.IO `41` namespace disconnect.
    SocketDisconnect { namespace: String },
    /// Socket.IO `42[event, payload]` or `42<id>[event, payload]`.
    SocketEvent {
        namespace: String,
        ack_id: Option<u64>,
        event: String,
        payload: Value,
    },
    /// Socket.IO `43<id>[ack_payload]`.
    SocketAck {
        namespace: String,
        ack_id: u64,
        payload: Value,
    },
    /// Socket.IO `44{...}` connect error (e.g. unauthorized handshake).
    SocketConnectError { namespace: String, payload: Value },
    /// Any other Engine.IO / Socket.IO packet.
    Other(String),
}

fn is_loopback_host(host: Option<&str>) -> bool {
    matches!(
        host.map(|h| h.to_ascii_lowercase()).as_deref(),
        Some("localhost") | Some("127.0.0.1") | Some("::1") | Some("[::1]")
    )
}

/// Converts an HTTP(S) or WS(S) origin into the Socket.IO v4 WebSocket endpoint URL.
///
/// Requires TLS (`wss://` / `https://`) for all non-loopback hosts; plaintext `ws://` /
/// `http://` is permitted only for `localhost`, `127.0.0.1`, and `::1`.
pub fn build_socketio_ws_url(raw_url: &str) -> DomainResult<String> {
    let trimmed = raw_url.trim().trim_end_matches('/');
    let mut url = Url::parse(trimmed).map_err(|err| {
        DomainError::Validation(format!("Invalid WebSocket URL '{trimmed}': {err}"))
    })?;

    match url.scheme() {
        "https" => {
            let _ = url.set_scheme("wss");
        }
        "wss" => {}
        "http" if is_loopback_host(url.host_str()) => {
            let _ = url.set_scheme("ws");
        }
        "ws" if is_loopback_host(url.host_str()) => {}
        "http" | "ws" => {
            return Err(DomainError::Validation(
                "Insecure WS/HTTP realtime URL is only allowed for loopback hosts".to_string(),
            ));
        }
        other => {
            return Err(DomainError::Validation(format!(
                "Unsupported WebSocket URL scheme '{other}'"
            )));
        }
    }

    let path = url.path().trim_end_matches('/');
    let new_path = if path.ends_with("/socket.io") {
        format!("{path}/")
    } else if path.is_empty() {
        "/socket.io/".to_string()
    } else {
        format!("{path}/socket.io/")
    };
    url.set_path(&new_path);
    url.set_query(Some("EIO=4&transport=websocket"));
    Ok(url.to_string())
}

/// Encodes a Socket.IO v4 `CONNECT` packet with `{ "token": "<jwt>" }`.
pub fn encode_connect_auth(token: &str) -> String {
    format!("40{}", json!({ "token": token }))
}

/// Encodes a Socket.IO v4 `EVENT` packet (`42["event", payload]`).
pub fn encode_event(event: &str, payload: &Value) -> String {
    format!("42{}", json!([event, payload]))
}

/// Encodes a Socket.IO v4 `EVENT` packet expecting an acknowledgement (`42<id>["event", payload]`).
pub fn encode_event_with_ack(ack_id: u64, event: &str, payload: &Value) -> String {
    format!("42{ack_id}{}", json!([event, payload]))
}

/// Parses an incoming Engine.IO v4 / Socket.IO v4 text packet.
pub fn parse_socketio_packet(raw: &str) -> Result<SocketIoPacket, String> {
    let mut chars = raw.chars();
    let first = chars
        .next()
        .ok_or_else(|| "Empty Socket.IO packet".to_string())?;
    let rest = chars.as_str();

    match first {
        '0' => {
            let val: Value = serde_json::from_str(rest)
                .map_err(|err| format!("Invalid Engine.IO open payload: {err}"))?;
            let sid = val
                .get("sid")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string();
            let ping_interval_ms = val
                .get("pingInterval")
                .and_then(Value::as_u64)
                .unwrap_or(25_000);
            let ping_timeout_ms = val
                .get("pingTimeout")
                .and_then(Value::as_u64)
                .unwrap_or(20_000);
            Ok(SocketIoPacket::EngineOpen {
                sid,
                ping_interval_ms,
                ping_timeout_ms,
            })
        }
        '1' => Ok(SocketIoPacket::EngineClose),
        '2' => Ok(SocketIoPacket::EnginePing),
        '3' => Ok(SocketIoPacket::EnginePong),
        '4' => parse_socketio_message(rest),
        _ => Ok(SocketIoPacket::Other(raw.to_string())),
    }
}

fn parse_socketio_message(body: &str) -> Result<SocketIoPacket, String> {
    let mut chars = body.chars();
    let packet_type = chars
        .next()
        .ok_or_else(|| "Empty Socket.IO message body".to_string())?;
    let mut rest = chars.as_str();

    // Optional namespace starting with '/' and terminated by ','
    let namespace = if rest.starts_with('/') {
        if let Some(comma_idx) = rest.find(',') {
            let ns = rest[..comma_idx].to_string();
            rest = &rest[comma_idx + 1..];
            ns
        } else {
            let ns = rest.to_string();
            rest = "";
            ns
        }
    } else {
        "/".to_string()
    };

    // Optional numeric ack ID before '[' or '{'
    let digit_len = rest.bytes().take_while(|b| b.is_ascii_digit()).count();
    let ack_id = if digit_len > 0 {
        let id = rest[..digit_len]
            .parse::<u64>()
            .map_err(|err| format!("Invalid Socket.IO ack id: {err}"))?;
        rest = &rest[digit_len..];
        Some(id)
    } else {
        None
    };

    match packet_type {
        '0' => {
            let payload = if rest.is_empty() {
                None
            } else {
                Some(
                    serde_json::from_str::<Value>(rest)
                        .map_err(|err| format!("Invalid Socket.IO CONNECT payload: {err}"))?,
                )
            };
            Ok(SocketIoPacket::SocketConnect { namespace, payload })
        }
        '1' => Ok(SocketIoPacket::SocketDisconnect { namespace }),
        '2' => {
            let arr: Vec<Value> = serde_json::from_str(rest)
                .map_err(|err| format!("Invalid Socket.IO EVENT array: {err}"))?;
            let event = arr
                .first()
                .and_then(Value::as_str)
                .ok_or_else(|| "Socket.IO EVENT missing event name".to_string())?
                .to_string();
            let payload = arr.get(1).cloned().unwrap_or(Value::Null);
            Ok(SocketIoPacket::SocketEvent {
                namespace,
                ack_id,
                event,
                payload,
            })
        }
        '3' => {
            let id = ack_id.ok_or_else(|| "Socket.IO ACK missing ack id".to_string())?;
            let arr: Vec<Value> = serde_json::from_str(rest)
                .map_err(|err| format!("Invalid Socket.IO ACK array: {err}"))?;
            let payload = arr.into_iter().next().unwrap_or(Value::Null);
            Ok(SocketIoPacket::SocketAck {
                namespace,
                ack_id: id,
                payload,
            })
        }
        '4' => {
            let payload = if rest.is_empty() {
                Value::Null
            } else {
                serde_json::from_str::<Value>(rest)
                    .unwrap_or_else(|_| Value::String(rest.to_string()))
            };
            Ok(SocketIoPacket::SocketConnectError { namespace, payload })
        }
        _ => Ok(SocketIoPacket::Other(format!("4{body}"))),
    }
}

struct ActiveConnection {
    shutdown_tx: watch::Sender<bool>,
    task_handle: JoinHandle<()>,
}

/// Pure-Rust Socket.IO v4 / Engine.IO v4 client over `tokio-tungstenite` (`rustls`).
pub struct SocketIoRealtimeClient {
    connected: Arc<AtomicBool>,
    next_sub_id: AtomicU64,
    next_ack_id: AtomicU64,
    ack_timeout: Duration,
    subscribers: Arc<RwLock<HashMap<RealtimeSubscriptionId, RealtimeEventHandler>>>,
    pending_acks: Arc<Mutex<HashMap<u64, oneshot::Sender<DomainResult<Value>>>>>,
    outbound_tx: Arc<RwLock<Option<mpsc::UnboundedSender<String>>>>,
    active: Arc<Mutex<Option<ActiveConnection>>>,
}

impl Default for SocketIoRealtimeClient {
    fn default() -> Self {
        Self::new()
    }
}

impl SocketIoRealtimeClient {
    /// Creates a new Socket.IO realtime client with a 10-second ACK timeout.
    pub fn new() -> Self {
        Self::with_ack_timeout(DEFAULT_ACK_TIMEOUT)
    }

    /// Creates a new Socket.IO realtime client with a custom ACK timeout.
    pub fn with_ack_timeout(ack_timeout: Duration) -> Self {
        Self {
            connected: Arc::new(AtomicBool::new(false)),
            next_sub_id: AtomicU64::new(1),
            next_ack_id: AtomicU64::new(1),
            ack_timeout,
            subscribers: Arc::new(RwLock::new(HashMap::new())),
            pending_acks: Arc::new(Mutex::new(HashMap::new())),
            outbound_tx: Arc::new(RwLock::new(None)),
            active: Arc::new(Mutex::new(None)),
        }
    }

    fn dispatch_event(
        subscribers: &Arc<RwLock<HashMap<RealtimeSubscriptionId, RealtimeEventHandler>>>,
        event: RealtimeEvent,
    ) {
        let handlers: Vec<RealtimeEventHandler> = subscribers
            .read()
            .map(|map| map.values().cloned().collect())
            .unwrap_or_default();
        for handler in handlers {
            handler(event.clone());
        }
    }

    #[allow(clippy::type_complexity)]
    async fn fail_all_pending_acks(
        pending_acks: &Arc<Mutex<HashMap<u64, oneshot::Sender<DomainResult<Value>>>>>,
        reason: &str,
    ) {
        let drained: Vec<_> = {
            let mut map = pending_acks.lock().await;
            map.drain().collect()
        };
        for (_, tx) in drained {
            let _ = tx.send(Err(DomainError::Realtime(reason.to_string())));
        }
    }

    async fn open_authenticated_socket(
        ws_endpoint: &str,
        token: &str,
    ) -> DomainResult<
        tokio_tungstenite::WebSocketStream<
            tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>,
        >,
    > {
        let mut request = ws_endpoint
            .into_client_request()
            .map_err(|err| DomainError::Realtime(format!("Invalid WS request: {err}")))?;

        if !token.is_empty() {
            if let Ok(header_val) = HeaderValue::from_str(&format!("Bearer {token}")) {
                request.headers_mut().insert("Authorization", header_val);
            }
        }

        let (mut ws_stream, _) = tokio::time::timeout(HANDSHAKE_TIMEOUT, connect_async(request))
            .await
            .map_err(|_| DomainError::Realtime("WebSocket connection timed out".to_string()))?
            .map_err(|err| DomainError::Realtime(format!("WebSocket connect failed: {err}")))?;

        // Step 1: Receive Engine.IO open packet (`0{...}`)
        let first_msg = tokio::time::timeout(HANDSHAKE_TIMEOUT, ws_stream.next())
            .await
            .map_err(|_| DomainError::Realtime("Engine.IO handshake timed out".to_string()))?
            .ok_or_else(|| {
                DomainError::Realtime("Socket closed during Engine.IO open".to_string())
            })?
            .map_err(|err| DomainError::Realtime(format!("WebSocket read error: {err}")))?;

        match first_msg {
            Message::Text(text) => match parse_socketio_packet(&text) {
                Ok(SocketIoPacket::EngineOpen { sid, .. }) => {
                    debug!(sid = %sid, "Engine.IO handshake opened");
                }
                Ok(other) => {
                    return Err(DomainError::Realtime(format!(
                        "Expected Engine.IO open packet, got {other:?}"
                    )));
                }
                Err(err) => return Err(DomainError::Realtime(err)),
            },
            other => {
                return Err(DomainError::Realtime(format!(
                    "Unexpected non-text Engine.IO open frame: {other:?}"
                )));
            }
        }

        // Step 2: Send Socket.IO namespace CONNECT with JWT token (`40{"token":"..."}`)
        ws_stream
            .send(Message::Text(encode_connect_auth(token).into()))
            .await
            .map_err(|err| {
                DomainError::Realtime(format!("Failed to send Socket.IO auth: {err}"))
            })?;

        // Step 3: Wait for Socket.IO CONNECT ack (`40...`) or CONNECT_ERROR (`44...`)
        let deadline = tokio::time::Instant::now() + HANDSHAKE_TIMEOUT;
        loop {
            let remaining = deadline.saturating_duration_since(tokio::time::Instant::now());
            if remaining.is_zero() {
                return Err(DomainError::Realtime(
                    "Timed out waiting for Socket.IO namespace connect".to_string(),
                ));
            }

            let next_msg = tokio::time::timeout(remaining, ws_stream.next())
                .await
                .map_err(|_| DomainError::Realtime("Socket.IO connect ack timed out".to_string()))?
                .ok_or_else(|| {
                    DomainError::Realtime("Socket closed during Socket.IO auth".to_string())
                })?
                .map_err(|err| DomainError::Realtime(format!("WebSocket read error: {err}")))?;

            if let Message::Text(text) = next_msg {
                match parse_socketio_packet(&text) {
                    Ok(SocketIoPacket::EnginePing) => {
                        let _ = ws_stream.send(Message::Text("3".into())).await;
                    }
                    Ok(SocketIoPacket::SocketConnect { .. }) => {
                        return Ok(ws_stream);
                    }
                    Ok(SocketIoPacket::SocketConnectError { payload, .. }) => {
                        let msg = payload
                            .get("message")
                            .and_then(Value::as_str)
                            .unwrap_or("Unauthorized realtime connection")
                            .to_string();
                        if msg.to_uppercase().contains("UNAUTHORIZED") {
                            return Err(DomainError::Unauthorized(msg));
                        }
                        return Err(DomainError::Realtime(msg));
                    }
                    Ok(SocketIoPacket::EngineClose) => {
                        return Err(DomainError::Realtime(
                            "Server closed Engine.IO connection during auth".to_string(),
                        ));
                    }
                    _ => {}
                }
            }
        }
    }

    #[allow(clippy::too_many_arguments, clippy::type_complexity)]
    async fn run_session_loop(
        ws_endpoint: String,
        token: String,
        initial_stream: tokio_tungstenite::WebSocketStream<
            tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>,
        >,
        connected: Arc<AtomicBool>,
        subscribers: Arc<RwLock<HashMap<RealtimeSubscriptionId, RealtimeEventHandler>>>,
        pending_acks: Arc<Mutex<HashMap<u64, oneshot::Sender<DomainResult<Value>>>>>,
        outbound_tx_slot: Arc<RwLock<Option<mpsc::UnboundedSender<String>>>>,
        mut shutdown_rx: watch::Receiver<bool>,
    ) {
        let mut current_stream = Some(initial_stream);
        let mut backoff = INITIAL_RECONNECT_DELAY;

        loop {
            let ws_stream = match current_stream.take() {
                Some(stream) => stream,
                None => {
                    if *shutdown_rx.borrow() {
                        break;
                    }
                    tokio::select! {
                        _ = tokio::time::sleep(backoff) => {}
                        _ = shutdown_rx.changed() => {
                            if *shutdown_rx.borrow() {
                                break;
                            }
                        }
                    }
                    if *shutdown_rx.borrow() {
                        break;
                    }
                    match Self::open_authenticated_socket(&ws_endpoint, &token).await {
                        Ok(stream) => {
                            backoff = INITIAL_RECONNECT_DELAY;
                            stream
                        }
                        Err(DomainError::Unauthorized(msg)) => {
                            warn!("Realtime reconnect rejected (unauthorized): {msg}");
                            Self::dispatch_event(
                                &subscribers,
                                RealtimeEvent::Disconnected { reason: Some(msg) },
                            );
                            break;
                        }
                        Err(err) => {
                            warn!("Realtime reconnect failed: {err}");
                            backoff = (backoff * 2).min(MAX_RECONNECT_DELAY);
                            continue;
                        }
                    }
                }
            };

            let (mut write_half, mut read_half) = ws_stream.split();
            let (tx, mut rx) = mpsc::unbounded_channel::<String>();
            if let Ok(mut guard) = outbound_tx_slot.write() {
                *guard = Some(tx.clone());
            }
            connected.store(true, Ordering::SeqCst);
            Self::dispatch_event(&subscribers, RealtimeEvent::Connected);

            let disconnect_reason: Option<String>;

            loop {
                tokio::select! {
                    changed = shutdown_rx.changed() => {
                        if changed.is_err() || *shutdown_rx.borrow() {
                            let _ = write_half.send(Message::Text("41".into())).await;
                            let _ = write_half.close().await;
                            disconnect_reason = Some("client_disconnect".to_string());
                            break;
                        }
                    }
                    outgoing = rx.recv() => {
                        match outgoing {
                            Some(frame) => {
                                if let Err(err) = write_half.send(Message::Text(frame.into())).await {
                                    disconnect_reason = Some(format!("write_error: {err}"));
                                    break;
                                }
                            }
                            None => {
                                disconnect_reason = Some("channel_closed".to_string());
                                break;
                            }
                        }
                    }
                    incoming = read_half.next() => {
                        match incoming {
                            Some(Ok(Message::Text(text))) => {
                                match parse_socketio_packet(&text) {
                                    Ok(SocketIoPacket::EnginePing) => {
                                        let _ = tx.send("3".to_string());
                                    }
                                    Ok(SocketIoPacket::EngineClose)
                                    | Ok(SocketIoPacket::SocketDisconnect { .. }) => {
                                        disconnect_reason = Some("server_disconnect".to_string());
                                        break;
                                    }
                                    Ok(SocketIoPacket::SocketEvent { event, payload, .. }) => {
                                        match RealtimeEvent::from_wire(&event, payload) {
                                            Ok(rt_event) => {
                                                Self::dispatch_event(&subscribers, rt_event);
                                            }
                                            Err(err) => {
                                                warn!("Failed to decode realtime event '{event}': {err}");
                                            }
                                        }
                                    }
                                    Ok(SocketIoPacket::SocketAck { ack_id, payload, .. }) => {
                                        let sender = {
                                            let mut map = pending_acks.lock().await;
                                            map.remove(&ack_id)
                                        };
                                        if let Some(ack_tx) = sender {
                                            let _ = ack_tx.send(Ok(payload));
                                        }
                                    }
                                    Ok(_) => {}
                                    Err(err) => {
                                        warn!("Malformed Socket.IO packet ignored: {err}");
                                    }
                                }
                            }
                            Some(Ok(Message::Ping(data))) => {
                                let _ = write_half.send(Message::Pong(data)).await;
                            }
                            Some(Ok(Message::Close(_))) | None => {
                                disconnect_reason = Some("transport_closed".to_string());
                                break;
                            }
                            Some(Err(err)) => {
                                disconnect_reason = Some(format!("transport_error: {err}"));
                                break;
                            }
                            Some(Ok(_)) => {}
                        }
                    }
                }
            }

            connected.store(false, Ordering::SeqCst);
            if let Ok(mut guard) = outbound_tx_slot.write() {
                *guard = None;
            }
            Self::fail_all_pending_acks(
                &pending_acks,
                disconnect_reason.as_deref().unwrap_or("disconnected"),
            )
            .await;
            Self::dispatch_event(
                &subscribers,
                RealtimeEvent::Disconnected {
                    reason: disconnect_reason,
                },
            );

            if *shutdown_rx.borrow() {
                break;
            }
        }
    }
}

#[async_trait]
impl RealtimePort for SocketIoRealtimeClient {
    async fn connect(&self, token: &str, ws_url: &str) -> DomainResult<()> {
        // Disconnect any previous active connection first.
        self.disconnect().await?;

        let ws_endpoint = build_socketio_ws_url(ws_url)?;
        let initial_stream = Self::open_authenticated_socket(&ws_endpoint, token).await?;

        let (shutdown_tx, shutdown_rx) = watch::channel(false);
        let connected = Arc::clone(&self.connected);
        let subscribers = Arc::clone(&self.subscribers);
        let pending_acks = Arc::clone(&self.pending_acks);
        let outbound_tx_slot = Arc::clone(&self.outbound_tx);
        let token_owned = token.to_string();

        let task_handle = tokio::spawn(async move {
            Self::run_session_loop(
                ws_endpoint,
                token_owned,
                initial_stream,
                connected,
                subscribers,
                pending_acks,
                outbound_tx_slot,
                shutdown_rx,
            )
            .await;
        });

        let mut active = self.active.lock().await;
        *active = Some(ActiveConnection {
            shutdown_tx,
            task_handle,
        });

        Ok(())
    }

    async fn disconnect(&self) -> DomainResult<()> {
        let previous = {
            let mut active = self.active.lock().await;
            active.take()
        };

        if let Some(conn) = previous {
            let _ = conn.shutdown_tx.send(true);
            let mut handle = conn.task_handle;
            if tokio::time::timeout(Duration::from_secs(2), &mut handle)
                .await
                .is_err()
            {
                handle.abort();
            }
        }

        self.connected.store(false, Ordering::SeqCst);
        if let Ok(mut guard) = self.outbound_tx.write() {
            *guard = None;
        }
        Self::fail_all_pending_acks(&self.pending_acks, "disconnected").await;
        Ok(())
    }

    fn is_connected(&self) -> bool {
        self.connected.load(Ordering::SeqCst)
    }

    async fn emit(&self, event: &str, payload: Value) -> DomainResult<()> {
        let tx = self
            .outbound_tx
            .read()
            .ok()
            .and_then(|guard| guard.clone())
            .ok_or_else(|| DomainError::Realtime("Realtime socket is not connected".to_string()))?;

        let frame = encode_event(event, &payload);
        tx.send(frame)
            .map_err(|_| DomainError::Realtime("Realtime outbound channel closed".to_string()))
    }

    async fn emit_with_ack(&self, event: &str, payload: Value) -> DomainResult<Value> {
        let tx = self
            .outbound_tx
            .read()
            .ok()
            .and_then(|guard| guard.clone())
            .ok_or_else(|| DomainError::Realtime("Realtime socket is not connected".to_string()))?;

        let ack_id = self.next_ack_id.fetch_add(1, Ordering::SeqCst);
        let (ack_tx, ack_rx) = oneshot::channel();
        {
            let mut map = self.pending_acks.lock().await;
            map.insert(ack_id, ack_tx);
        }

        let frame = encode_event_with_ack(ack_id, event, &payload);
        if tx.send(frame).is_err() {
            let mut map = self.pending_acks.lock().await;
            map.remove(&ack_id);
            return Err(DomainError::Realtime(
                "Realtime outbound channel closed".to_string(),
            ));
        }

        match tokio::time::timeout(self.ack_timeout, ack_rx).await {
            Ok(Ok(result)) => result,
            Ok(Err(_)) => Err(DomainError::Realtime(
                "ACK waiter cancelled before response".to_string(),
            )),
            Err(_) => {
                let mut map = self.pending_acks.lock().await;
                map.remove(&ack_id);
                Err(DomainError::Realtime(format!(
                    "Timed out waiting for ACK on event '{event}'"
                )))
            }
        }
    }

    fn subscribe(&self, handler: RealtimeEventHandler) -> RealtimeSubscriptionId {
        let id = self.next_sub_id.fetch_add(1, Ordering::SeqCst);
        if let Ok(mut map) = self.subscribers.write() {
            map.insert(id, handler);
        }
        id
    }

    fn unsubscribe(&self, subscription_id: RealtimeSubscriptionId) {
        if let Ok(mut map) = self.subscribers.write() {
            map.remove(&subscription_id);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_socketio_ws_url_for_https_and_http() {
        assert_eq!(
            build_socketio_ws_url("https://diegovps.tech").unwrap(),
            "wss://diegovps.tech/socket.io/?EIO=4&transport=websocket"
        );
        assert_eq!(
            build_socketio_ws_url("http://localhost:3101/").unwrap(),
            "ws://localhost:3101/socket.io/?EIO=4&transport=websocket"
        );
        assert_eq!(
            build_socketio_ws_url("wss://diegovps.tech/socket.io/").unwrap(),
            "wss://diegovps.tech/socket.io/?EIO=4&transport=websocket"
        );
    }

    #[test]
    fn parses_engine_open_and_ping_pong() {
        let open = parse_socketio_packet(
            r#"0{"sid":"abc123","upgrades":[],"pingInterval":10000,"pingTimeout":5000}"#,
        )
        .expect("open packet");
        assert_eq!(
            open,
            SocketIoPacket::EngineOpen {
                sid: "abc123".to_string(),
                ping_interval_ms: 10000,
                ping_timeout_ms: 5000,
            }
        );

        assert_eq!(
            parse_socketio_packet("2").unwrap(),
            SocketIoPacket::EnginePing
        );
        assert_eq!(
            parse_socketio_packet("3").unwrap(),
            SocketIoPacket::EnginePong
        );
        assert_eq!(
            parse_socketio_packet("1").unwrap(),
            SocketIoPacket::EngineClose
        );
    }

    #[test]
    fn parses_socketio_connect_event_and_ack_packets() {
        let connect = parse_socketio_packet(r#"40{"sid":"ns-1"}"#).expect("connect");
        assert_eq!(
            connect,
            SocketIoPacket::SocketConnect {
                namespace: "/".to_string(),
                payload: Some(json!({ "sid": "ns-1" })),
            }
        );

        let ev = parse_socketio_packet(r#"42["presence:update",{"userId":"u1","online":true}]"#)
            .expect("event");
        assert_eq!(
            ev,
            SocketIoPacket::SocketEvent {
                namespace: "/".to_string(),
                ack_id: None,
                event: "presence:update".to_string(),
                payload: json!({ "userId": "u1", "online": true }),
            }
        );

        let ack = parse_socketio_packet(r#"437[{"ok":true,"data":{"serverTime":"2026-01-01"}}]"#)
            .expect("ack");
        assert_eq!(
            ack,
            SocketIoPacket::SocketAck {
                namespace: "/".to_string(),
                ack_id: 7,
                payload: json!({ "ok": true, "data": { "serverTime": "2026-01-01" } }),
            }
        );

        let err_pkt =
            parse_socketio_packet(r#"44{"message":"UNAUTHORIZED"}"#).expect("connect error");
        assert_eq!(
            err_pkt,
            SocketIoPacket::SocketConnectError {
                namespace: "/".to_string(),
                payload: json!({ "message": "UNAUTHORIZED" }),
            }
        );
    }

    #[test]
    fn encodes_auth_event_and_ack_frames() {
        assert_eq!(encode_connect_auth("tok"), r#"40{"token":"tok"}"#);
        assert_eq!(
            encode_event("voice:leave", &json!({ "channelId": "c1" })),
            r#"42["voice:leave",{"channelId":"c1"}]"#
        );
        assert_eq!(
            encode_event_with_ack(42, "voice:join", &json!({ "channelId": "c1" })),
            r#"4242["voice:join",{"channelId":"c1"}]"#
        );
    }

    #[test]
    fn rejects_non_loopback_insecure_ws_urls() {
        assert!(build_socketio_ws_url("ws://localhost:3101").is_ok());
        assert!(build_socketio_ws_url("ws://127.0.0.1:3101").is_ok());
        assert!(build_socketio_ws_url("http://[::1]:3101").is_ok());

        assert!(build_socketio_ws_url("ws://diegovps.tech").is_err());
        assert!(build_socketio_ws_url("http://diegovps.tech").is_err());
        assert!(build_socketio_ws_url("ws://10.0.0.5:3101").is_err());
    }

    #[test]
    fn handles_multibyte_utf8_after_engine_message_prefix_without_panic() {
        let res = parse_socketio_packet("4é");
        assert_eq!(res, Ok(SocketIoPacket::Other("4é".to_string())));

        let res_emoji = parse_socketio_packet("4🚀payload");
        assert_eq!(
            res_emoji,
            Ok(SocketIoPacket::Other("4🚀payload".to_string()))
        );

        let res_open = parse_socketio_packet("0é");
        assert!(res_open.is_err());
    }
}
