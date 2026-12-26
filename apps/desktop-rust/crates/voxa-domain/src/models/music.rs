use serde::{Deserialize, Serialize};

pub const MUSIC_QUEUE_MAX_SIZE: u32 = 30;
pub const MUSIC_TRACK_MAX_DURATION_SEC: u32 = 1200;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MusicStatus {
    #[default]
    Idle,
    Loading,
    Playing,
    Paused,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicRequestedByDto {
    pub id: String,
    pub display_name: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicTrackDto {
    pub id: String,
    #[serde(default = "default_music_source")]
    pub source: String,
    pub title: String,
    #[serde(default)]
    pub channel_name: String,
    pub duration_sec: u32,
    pub thumbnail_url: String,
    pub requested_by: MusicRequestedByDto,
    #[serde(default)]
    pub added_at_ms: u64,
}

fn default_music_source() -> String {
    "youtube".to_string()
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicLastErrorDto {
    pub code: String,
    pub message: String,
    #[serde(default)]
    pub occurred_at_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicRoomStateDto {
    pub channel_id: String,
    #[serde(default)]
    pub revision: u64,
    #[serde(default)]
    pub status: MusicStatus,
    #[serde(default)]
    pub current_track: Option<MusicTrackDto>,
    #[serde(default)]
    pub queue: Vec<MusicTrackDto>,
    #[serde(default = "default_max_queue_size")]
    pub max_queue_size: u32,
    #[serde(default)]
    pub started_at_server_ms: Option<u64>,
    #[serde(default)]
    pub paused_position_ms: Option<u64>,
    #[serde(default)]
    pub server_now_ms: u64,
    #[serde(default)]
    pub position_ms: u64,
    #[serde(default)]
    pub duration_ms: u64,
    #[serde(default)]
    pub stream_url: Option<String>,
    #[serde(default)]
    pub stream_token_expires_at_ms: Option<u64>,
    #[serde(default)]
    pub audio_mime_type: Option<String>,
    #[serde(default)]
    pub last_error: Option<MusicLastErrorDto>,
}

const fn default_max_queue_size() -> u32 {
    MUSIC_QUEUE_MAX_SIZE
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicSearchResultDto {
    pub id: String,
    #[serde(default = "default_music_source")]
    pub source: String,
    pub title: String,
    #[serde(default)]
    pub channel_name: String,
    #[serde(default)]
    pub duration_sec: u32,
    pub thumbnail_url: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicSearchResponseDto {
    #[serde(default)]
    pub query: String,
    #[serde(default)]
    pub results: Vec<MusicSearchResultDto>,
}

// --- WebSocket payloads & ACKs ---

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicChannelPayload {
    pub channel_id: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicQueueAddPayload {
    pub channel_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub track_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicQueueRemovePayload {
    pub channel_id: String,
    pub track_id: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicSeekPayload {
    pub channel_id: String,
    pub position_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicActionAck {
    pub state: MusicRoomStateDto,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicQueueAddAck {
    pub state: MusicRoomStateDto,
    pub added_track: MusicTrackDto,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicQueueRemoveAck {
    pub state: MusicRoomStateDto,
    pub removed_track_id: String,
}
