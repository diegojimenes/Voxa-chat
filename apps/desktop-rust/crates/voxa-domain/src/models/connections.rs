use serde::{Deserialize, Serialize};

use super::auth::PublicUserDto;

/// Relationship status from the current viewer's perspective.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ConnectionStatus {
    #[default]
    None,
    PendingSent,
    PendingReceived,
    Connected,
}

/// Raw database state of a connection record.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ConnectionRecordState {
    Pending,
    Accepted,
    Declined,
}

/// Origin of a connection request.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ConnectionSource {
    Connection,
    DmRequest,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionDto {
    pub id: String,
    pub peer: PublicUserDto,
    pub requester_id: String,
    pub status: ConnectionRecordState,
    pub viewer_status: ConnectionStatus,
    pub source: ConnectionSource,
    pub created_at: String,
    pub updated_at: String,
    #[serde(default)]
    pub accepted_at: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionRequestDto {
    pub target_user_id: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionActionResponseDto {
    pub connection: ConnectionDto,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionListResponseDto {
    #[serde(default)]
    pub connected: Vec<ConnectionDto>,
    #[serde(default)]
    pub incoming_pending: Vec<ConnectionDto>,
    #[serde(default)]
    pub outgoing_pending: Vec<ConnectionDto>,
}

/// Server -> Client payload for `connection:updated`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionUpdatedEvent {
    pub connection_id: String,
    pub peer_user_id: String,
    pub viewer_status: ConnectionStatus,
    #[serde(default)]
    pub record_status: Option<ConnectionRecordState>,
    #[serde(default)]
    pub source: Option<ConnectionSource>,
    #[serde(default)]
    pub requester_id: Option<String>,
    pub updated_at: String,
}
