use serde::{Deserialize, Serialize};

pub const VOICE_MAX_PARTICIPANTS: u32 = 10;

/// ICE server URL field (`string | string[]` in `@voxa/contracts`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum IceServerUrls {
    Single(String),
    Multiple(Vec<String>),
}

impl IceServerUrls {
    pub fn as_vec(&self) -> Vec<String> {
        match self {
            Self::Single(url) => vec![url.clone()],
            Self::Multiple(urls) => urls.clone(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IceServerDto {
    pub urls: IceServerUrls,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub username: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub credential: Option<String>,
}

/// Response from `GET /api/v1/voice/ice-servers`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceIceConfigDto {
    #[serde(default)]
    pub ice_servers: Vec<IceServerDto>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceParticipantDto {
    pub user_id: String,
    pub username: String,
    pub display_name: String,
    #[serde(default)]
    pub avatar_url: Option<String>,
    #[serde(default)]
    pub muted: bool,
    #[serde(default)]
    pub deafened: bool,
    #[serde(default)]
    pub speaking: bool,
    #[serde(default)]
    pub screen_sharing: bool,
    pub joined_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceRoomStateDto {
    pub channel_id: String,
    #[serde(default = "default_max_participants")]
    pub max_participants: u32,
    #[serde(default)]
    pub participants: Vec<VoiceParticipantDto>,
    #[serde(default)]
    pub active_screen_share_user_id: Option<String>,
}

const fn default_max_participants() -> u32 {
    VOICE_MAX_PARTICIPANTS
}

/// ACK data returned by `voice:join`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceJoinAck {
    pub room: VoiceRoomStateDto,
    #[serde(default)]
    pub ice_servers: Vec<IceServerDto>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceHeartbeatAck {
    pub server_time: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RtcSessionDescriptionType {
    Offer,
    Answer,
    Pranswer,
    Rollback,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RtcSessionDescriptionDto {
    #[serde(rename = "type")]
    pub sdp_type: RtcSessionDescriptionType,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sdp: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RtcIceCandidateDto {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub candidate: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sdp_mid: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sdp_m_line_index: Option<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub username_fragment: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum VoiceSignalReason {
    Initial,
    Renegotiate,
}

// --- Client -> Server payloads ---

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceJoinPayload {
    pub channel_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub muted: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub deafened: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceChannelPayload {
    pub channel_id: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceStateUpdatePayload {
    pub channel_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub muted: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub deafened: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub speaking: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceSignalOfferPayload {
    pub channel_id: String,
    pub target_user_id: String,
    pub sdp: RtcSessionDescriptionDto,
    pub reason: VoiceSignalReason,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceSignalAnswerPayload {
    pub channel_id: String,
    pub target_user_id: String,
    pub sdp: RtcSessionDescriptionDto,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceSignalIceCandidatePayload {
    pub channel_id: String,
    pub target_user_id: String,
    pub candidate: RtcIceCandidateDto,
}

// --- Server -> Client WebRTC signal events ---

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceSignalOfferEvent {
    pub channel_id: String,
    pub from_user_id: String,
    pub sdp: RtcSessionDescriptionDto,
    pub reason: VoiceSignalReason,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceSignalAnswerEvent {
    pub channel_id: String,
    pub from_user_id: String,
    pub sdp: RtcSessionDescriptionDto,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceSignalIceCandidateEvent {
    pub channel_id: String,
    pub from_user_id: String,
    pub candidate: RtcIceCandidateDto,
}

/// Unified incoming WebRTC signaling payload.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "signalKind", rename_all = "camelCase")]
pub enum VoiceSignalPayload {
    Offer(VoiceSignalOfferEvent),
    Answer(VoiceSignalAnswerEvent),
    IceCandidate(VoiceSignalIceCandidateEvent),
}

// --- Server -> Client room broadcast events ---

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoicePeerJoinedEvent {
    pub channel_id: String,
    pub participant: VoiceParticipantDto,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum VoiceLeaveReason {
    Left,
    Disconnect,
    Timeout,
    Replaced,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoicePeerLeftEvent {
    pub channel_id: String,
    pub user_id: String,
    pub reason: VoiceLeaveReason,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoicePeerStateEvent {
    pub channel_id: String,
    pub user_id: String,
    pub muted: bool,
    pub deafened: bool,
    pub speaking: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceChannelOccupancyEvent {
    pub group_id: String,
    pub channel_id: String,
    #[serde(default)]
    pub participants: Vec<VoiceParticipantDto>,
    #[serde(default)]
    pub active_screen_share_user_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceSessionReplacedEvent {
    pub previous_channel_id: String,
    pub new_channel_id: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceScreenStartedEvent {
    pub channel_id: String,
    pub user_id: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum VoiceScreenStopReason {
    Stopped,
    Disconnect,
    Timeout,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceScreenStoppedEvent {
    pub channel_id: String,
    pub user_id: String,
    pub reason: VoiceScreenStopReason,
}

/// Platform-agnostic audio input/output device metadata.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioDeviceInfo {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub is_default: bool,
    #[serde(default)]
    pub is_input: bool,
}

/// Native DSP noise suppression mode applied to microphone capture.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum NoiseSuppressionMode {
    Off,
    Standard,
    #[default]
    Strong,
}

impl NoiseSuppressionMode {
    /// Cycles `Strong -> Standard -> Off -> Strong` for compact toggle pills.
    pub const fn next(self) -> Self {
        match self {
            Self::Strong => Self::Standard,
            Self::Standard => Self::Off,
            Self::Off => Self::Strong,
        }
    }

    /// Short Portuguese label for UI controls.
    pub const fn label_pt(self) -> &'static str {
        match self {
            Self::Off => "Off",
            Self::Standard => "Padrão",
            Self::Strong => "Forte",
        }
    }
}
