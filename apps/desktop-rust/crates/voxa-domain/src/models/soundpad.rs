use serde::{Deserialize, Serialize};

pub const SOUNDPAD_MAX_SIZE_BYTES: u64 = 2 * 1024 * 1024;
pub const SOUNDPAD_MAX_DURATION_MS: u32 = 10_000;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SoundpadScope {
    #[default]
    All,
    Official,
    Mine,
}

impl SoundpadScope {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::All => "all",
            Self::Official => "official",
            Self::Mine => "mine",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SoundpadSoundDto {
    pub id: String,
    pub label: String,
    #[serde(default)]
    pub emoji: Option<String>,
    pub mime_type: String,
    pub size_bytes: u64,
    pub duration_ms: u32,
    pub audio_url: String,
    #[serde(default)]
    pub owner_id: Option<String>,
    #[serde(default)]
    pub is_official: bool,
    pub created_at: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SoundpadListResponseDto {
    #[serde(default)]
    pub items: Vec<SoundpadSoundDto>,
    #[serde(default)]
    pub official_count: u32,
    #[serde(default)]
    pub personal_count: u32,
    #[serde(default)]
    pub max_personal_sounds: u32,
    #[serde(default)]
    pub cooldown_ms: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateSoundpadSoundResponseDto {
    pub sound: SoundpadSoundDto,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SoundpadTriggeredByDto {
    pub id: String,
    pub display_name: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SoundpadPlayPayload {
    pub channel_id: String,
    pub sound_id: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SoundpadPlayAck {
    pub playback_id: String,
    pub cooldown_ms: u32,
}

/// Server -> Client payload for `soundpad:played`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SoundpadPlayedEvent {
    pub playback_id: String,
    pub channel_id: String,
    pub sound: SoundpadSoundDto,
    pub triggered_by: SoundpadTriggeredByDto,
    pub triggered_at_ms: u64,
}
