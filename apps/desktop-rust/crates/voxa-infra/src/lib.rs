//! Infrastructure adapters for the Voxa native desktop client.
//!
//! Provides:
//! - [`VoxaHttpClient`]: REST client implementing [`voxa_domain::ports::VoxaApiPort`]
//! - [`SocketIoRealtimeClient`]: pure-Rust Socket.IO v4 / Engine.IO v4 client implementing
//!   [`voxa_domain::ports::RealtimePort`]
//! - [`LocalJsonStorage`]: cross-platform Windows/Linux JSON persistence implementing
//!   [`voxa_domain::ports::StoragePort`]

pub mod http;
pub mod realtime;
pub mod storage;

pub use http::{VoxaHttpClient, DEFAULT_PROD_API_URL};
pub use realtime::{build_socketio_ws_url, SocketIoPacket, SocketIoRealtimeClient};
pub use storage::{
    resolve_api_base_url, resolve_ws_base_url, LocalJsonStorage, DEFAULT_PROD_WS_URL,
};
