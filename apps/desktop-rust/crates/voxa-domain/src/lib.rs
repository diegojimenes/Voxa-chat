//! `voxa-domain`: Pure Rust Clean Architecture domain layer for the Voxa desktop client.
//!
//! Contains error types, wire-compatible DTO models, Socket.IO event contracts, and
//! outbound port traits (`VoxaApiPort`, `RealtimePort`, `StoragePort`, `AudioEnginePort`)
//! with zero dependencies on HTTP, WebSocket, OS, or UI crates.

pub mod errors;
pub mod events;
pub mod models;
pub mod ports;

pub use errors::{ApiErrorPayload, DomainError, DomainResult, HttpErrorResponse, WsAck};
pub use events::{
    ChannelMessageDeletedEvent, DirectMessageDeletedEvent, MessageReactionUpdatedEvent,
    RealtimeEvent, CONNECTION_WS_EVENTS, GROUPS_WS_EVENTS, MESSAGING_WS_EVENTS, MUSIC_WS_EVENTS,
    PRESENCE_WS_EVENTS, SOUNDPAD_WS_EVENTS, VOICE_WS_EVENTS,
};
pub use models::*;
pub use ports::{
    AppPreferences, AudioEnginePort, OutgoingVoiceSignal, RealtimeEventHandler, RealtimePort,
    RealtimeSubscriptionId, StoragePort, StoredSession, VoiceSignalSender, VoxaApiPort,
    DEFAULT_API_BASE_URL, DEFAULT_WS_BASE_URL,
};
