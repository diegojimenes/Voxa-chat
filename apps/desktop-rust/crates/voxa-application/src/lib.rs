//! `voxa-application`: Clean Architecture application layer for the Voxa desktop client.
//!
//! Owns the clonable `AppState` snapshot, `AppCommand` enum, and `VoxaAppController`
//! which orchestrates domain ports (`VoxaApiPort`, `RealtimePort`, `StoragePort`, `AudioEnginePort`).

pub mod commands;
pub mod controller;
pub mod state;

pub use commands::AppCommand;
pub use controller::{is_version_older, VoxaAppController, VOICE_HEARTBEAT_INTERVAL};
pub use state::{ActiveSection, AppState};
