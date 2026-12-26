use std::collections::HashMap;
use std::sync::Arc;

use async_trait::async_trait;
use serde::{Deserialize, Serialize};

use crate::errors::DomainResult;
use crate::events::RealtimeEvent;
use crate::models::{
    AudioDeviceInfo, AuthResponseDto, ChannelDto, ChannelMessagesResponse, ClientVersionDto,
    ConnectionDto, ConnectionListResponseDto, ConnectionRequestDto, CreateChannelRequest,
    CreateFeedCommentRequest, CreateFeedCommentResponseDto, CreateFeedPostRequest,
    CreateGroupRequest, CreatePersonalInvitationResponseDto, CreateStickerRequest, CursorPage,
    DeleteFeedCommentResponseDto, DirectConversationDto, DirectMessageDto, DirectMessagesResponse,
    EditMessageRequest, FeedCommentDto, FeedPostDto, FeedScope, FollowUserResponseDto,
    GifSearchResponseDto, GroupDetailsDto, GroupMemberDto, GroupSummaryDto, IceServerDto,
    InvitationQuotaDto, JoinGroupRequest, LoginRequest, MediaPurpose, MediaUploadResponseDto,
    MessageDto, MessageReactionsResponseDto, MusicRoomStateDto, MusicSearchResponseDto,
    NoiseSuppressionMode, PostEmbedDto, PostLikeResponseDto, PublicUserDto,
    PublicUserProfileResponseDto, RegenerateInviteResponseDto, RegisterRequest, RtcIceCandidateDto,
    RtcSessionDescriptionDto, SendMessageRequest, SoundpadListResponseDto, SoundpadScope,
    SoundpadSoundDto, StickerDto, StickerListResponseDto, StickerScope, ToggleReactionRequest,
    UpdateChannelRequest, UpdateGroupRequest, UpdateProfileRequest, UserDto, VoiceIceConfigDto,
    VoiceRoomStateDto, VoiceSignalReason,
};

pub const DEFAULT_API_BASE_URL: &str = "http://localhost:3101";
pub const DEFAULT_WS_BASE_URL: &str = "ws://localhost:3101";

/// Persisted user authentication session stored locally on desktop.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredSession {
    pub access_token: String,
    pub user: UserDto,
}

/// Persisted desktop client preferences (network endpoints, audio devices, volumes, theme).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppPreferences {
    #[serde(default = "default_api_base_url")]
    pub api_base_url: String,
    #[serde(default = "default_ws_base_url")]
    pub ws_base_url: String,
    #[serde(default)]
    pub input_device_id: Option<String>,
    #[serde(default)]
    pub output_device_id: Option<String>,
    #[serde(default)]
    pub muted: bool,
    #[serde(default)]
    pub deafened: bool,
    #[serde(default = "default_music_volume")]
    pub music_volume: f32,
    #[serde(default = "default_soundpad_volume")]
    pub soundpad_volume: f32,
    #[serde(default)]
    pub participant_volumes: HashMap<String, f32>,
    #[serde(default = "default_dark_mode")]
    pub dark_mode: bool,
    #[serde(default)]
    pub noise_suppression_mode: NoiseSuppressionMode,
}

fn default_api_base_url() -> String {
    DEFAULT_API_BASE_URL.to_string()
}

fn default_ws_base_url() -> String {
    DEFAULT_WS_BASE_URL.to_string()
}

const fn default_music_volume() -> f32 {
    0.7
}

const fn default_soundpad_volume() -> f32 {
    0.8
}

const fn default_dark_mode() -> bool {
    true
}

impl Default for AppPreferences {
    fn default() -> Self {
        Self {
            api_base_url: default_api_base_url(),
            ws_base_url: default_ws_base_url(),
            input_device_id: None,
            output_device_id: None,
            muted: false,
            deafened: false,
            music_volume: default_music_volume(),
            soundpad_volume: default_soundpad_volume(),
            participant_volumes: HashMap::new(),
            dark_mode: default_dark_mode(),
            noise_suppression_mode: NoiseSuppressionMode::default(),
        }
    }
}

/// Identifier returned when subscribing to realtime events.
pub type RealtimeSubscriptionId = u64;

/// Callback invoked for each incoming `RealtimeEvent`.
pub type RealtimeEventHandler = Arc<dyn Fn(RealtimeEvent) + Send + Sync>;

/// Outbound REST API port matching `apps/api/src/modules/*`.
#[async_trait]
pub trait VoxaApiPort: Send + Sync {
    /// Updates the API server base URL (e.g. `https://voxa.example.com`).
    fn set_base_url(&self, base_url: String);

    /// Updates or clears the Bearer JWT used for authenticated REST calls.
    fn set_access_token(&self, token: Option<String>);

    // --- Client version ---
    async fn get_client_version(&self) -> DomainResult<ClientVersionDto>;

    // --- Auth & Users ---
    async fn login(&self, req: LoginRequest) -> DomainResult<AuthResponseDto>;
    async fn register(&self, req: RegisterRequest) -> DomainResult<AuthResponseDto>;
    async fn logout(&self) -> DomainResult<()>;
    async fn get_me(&self) -> DomainResult<UserDto>;
    async fn update_profile(&self, req: UpdateProfileRequest) -> DomainResult<UserDto>;
    async fn get_invitation_quota(&self) -> DomainResult<InvitationQuotaDto>;
    async fn create_personal_invitation(&self)
        -> DomainResult<CreatePersonalInvitationResponseDto>;
    async fn search_users(
        &self,
        query: &str,
        limit: Option<u32>,
    ) -> DomainResult<Vec<PublicUserDto>>;
    async fn suggest_users(&self, limit: Option<u32>) -> DomainResult<Vec<PublicUserDto>>;
    async fn get_public_profile(
        &self,
        username: &str,
    ) -> DomainResult<PublicUserProfileResponseDto>;
    async fn follow_user(&self, user_id: &str) -> DomainResult<FollowUserResponseDto>;
    async fn unfollow_user(&self, user_id: &str) -> DomainResult<FollowUserResponseDto>;

    // --- Groups ---
    async fn list_groups(&self) -> DomainResult<Vec<GroupSummaryDto>>;
    async fn create_group(&self, req: CreateGroupRequest) -> DomainResult<GroupDetailsDto>;
    async fn join_group(&self, req: JoinGroupRequest) -> DomainResult<GroupDetailsDto>;
    async fn get_group_details(&self, group_id: &str) -> DomainResult<GroupDetailsDto>;
    async fn update_group(
        &self,
        group_id: &str,
        req: UpdateGroupRequest,
    ) -> DomainResult<GroupDetailsDto>;
    async fn leave_group(&self, group_id: &str) -> DomainResult<()>;
    async fn regenerate_group_invite(
        &self,
        group_id: &str,
    ) -> DomainResult<RegenerateInviteResponseDto>;
    async fn list_group_members(&self, group_id: &str) -> DomainResult<Vec<GroupMemberDto>>;
    async fn remove_group_member(&self, group_id: &str, member_id: &str) -> DomainResult<()>;
    async fn update_member_restriction(
        &self,
        group_id: &str,
        member_id: &str,
        restricted: bool,
    ) -> DomainResult<()>;

    // --- Channels ---
    async fn list_channels(&self, group_id: &str) -> DomainResult<Vec<ChannelDto>>;
    async fn create_channel(
        &self,
        group_id: &str,
        req: CreateChannelRequest,
    ) -> DomainResult<ChannelDto>;
    async fn update_channel(
        &self,
        group_id: &str,
        channel_id: &str,
        req: UpdateChannelRequest,
    ) -> DomainResult<ChannelDto>;

    // --- Channel Messages & Reactions ---
    async fn list_channel_messages(
        &self,
        channel_id: &str,
        cursor: Option<&str>,
        limit: Option<u32>,
    ) -> DomainResult<ChannelMessagesResponse>;
    async fn send_channel_message(
        &self,
        channel_id: &str,
        req: SendMessageRequest,
    ) -> DomainResult<MessageDto>;
    async fn edit_channel_message(
        &self,
        channel_id: &str,
        message_id: &str,
        req: EditMessageRequest,
    ) -> DomainResult<MessageDto>;
    async fn delete_channel_message(&self, channel_id: &str, message_id: &str) -> DomainResult<()>;
    async fn toggle_channel_reaction(
        &self,
        channel_id: &str,
        message_id: &str,
        req: ToggleReactionRequest,
    ) -> DomainResult<MessageReactionsResponseDto>;

    // --- Direct Messages & Reactions ---
    async fn list_direct_conversations(&self) -> DomainResult<Vec<DirectConversationDto>>;
    async fn open_direct_conversation(
        &self,
        target_user_id: &str,
    ) -> DomainResult<DirectConversationDto>;
    async fn list_direct_messages(
        &self,
        conversation_id: &str,
        cursor: Option<&str>,
        limit: Option<u32>,
    ) -> DomainResult<DirectMessagesResponse>;
    async fn send_direct_message(
        &self,
        conversation_id: &str,
        req: SendMessageRequest,
    ) -> DomainResult<DirectMessageDto>;
    async fn edit_direct_message(
        &self,
        conversation_id: &str,
        message_id: &str,
        req: EditMessageRequest,
    ) -> DomainResult<DirectMessageDto>;
    async fn delete_direct_message(
        &self,
        conversation_id: &str,
        message_id: &str,
    ) -> DomainResult<()>;
    async fn toggle_direct_reaction(
        &self,
        conversation_id: &str,
        message_id: &str,
        req: ToggleReactionRequest,
    ) -> DomainResult<MessageReactionsResponseDto>;

    // --- Connections ---
    async fn list_connections(&self) -> DomainResult<ConnectionListResponseDto>;
    async fn request_connection(&self, req: ConnectionRequestDto) -> DomainResult<ConnectionDto>;
    async fn accept_connection(&self, connection_id: &str) -> DomainResult<ConnectionDto>;
    async fn decline_connection(&self, connection_id: &str) -> DomainResult<ConnectionDto>;
    async fn remove_connection(&self, connection_id: &str) -> DomainResult<()>;

    // --- Voice ---
    async fn get_voice_ice_config(&self) -> DomainResult<VoiceIceConfigDto>;
    async fn get_voice_room_state(&self, channel_id: &str) -> DomainResult<VoiceRoomStateDto>;

    // --- Music ---
    async fn search_music(
        &self,
        channel_id: &str,
        query: &str,
    ) -> DomainResult<MusicSearchResponseDto>;
    async fn get_music_room_state(&self, channel_id: &str) -> DomainResult<MusicRoomStateDto>;

    // --- Soundpad ---
    async fn list_soundpad_sounds(
        &self,
        scope: Option<SoundpadScope>,
    ) -> DomainResult<SoundpadListResponseDto>;
    async fn upload_soundpad_sound(
        &self,
        file_name: String,
        mime_type: String,
        bytes: Vec<u8>,
        label: String,
        emoji: Option<String>,
    ) -> DomainResult<SoundpadSoundDto>;
    async fn delete_soundpad_sound(&self, sound_id: &str) -> DomainResult<()>;

    // --- Feed ---
    async fn list_feed_posts(
        &self,
        scope: FeedScope,
        cursor: Option<&str>,
        limit: Option<u32>,
    ) -> DomainResult<CursorPage<FeedPostDto>>;
    async fn list_user_posts(
        &self,
        user_id: &str,
        cursor: Option<&str>,
        limit: Option<u32>,
    ) -> DomainResult<CursorPage<FeedPostDto>>;
    async fn create_feed_post(&self, req: CreateFeedPostRequest) -> DomainResult<FeedPostDto>;
    async fn delete_feed_post(&self, post_id: &str) -> DomainResult<()>;
    async fn like_feed_post(&self, post_id: &str) -> DomainResult<PostLikeResponseDto>;
    async fn unlike_feed_post(&self, post_id: &str) -> DomainResult<PostLikeResponseDto>;
    async fn preview_link(&self, url: &str) -> DomainResult<PostEmbedDto>;
    async fn list_feed_comments(
        &self,
        post_id: &str,
        cursor: Option<&str>,
        limit: Option<u32>,
    ) -> DomainResult<CursorPage<FeedCommentDto>>;
    async fn create_feed_comment(
        &self,
        post_id: &str,
        req: CreateFeedCommentRequest,
    ) -> DomainResult<CreateFeedCommentResponseDto>;
    async fn delete_feed_comment(
        &self,
        post_id: &str,
        comment_id: &str,
    ) -> DomainResult<DeleteFeedCommentResponseDto>;

    // --- GIFs, Stickers & Media Upload ---
    async fn search_gifs(
        &self,
        query: &str,
        limit: Option<u32>,
    ) -> DomainResult<GifSearchResponseDto>;
    async fn list_stickers(
        &self,
        scope: Option<StickerScope>,
    ) -> DomainResult<StickerListResponseDto>;
    async fn create_sticker(&self, req: CreateStickerRequest) -> DomainResult<StickerDto>;
    async fn delete_sticker(&self, sticker_id: &str) -> DomainResult<()>;
    async fn upload_media(
        &self,
        file_name: String,
        mime_type: String,
        bytes: Vec<u8>,
        purpose: MediaPurpose,
    ) -> DomainResult<MediaUploadResponseDto>;
}

/// Outbound Socket.IO v4 realtime port.
///
/// Uses a runtime-agnostic callback subscription (`Arc<dyn Fn(RealtimeEvent) + Send + Sync>`)
/// so `voxa-domain` remains free of async runtime or transport dependencies.
#[async_trait]
pub trait RealtimePort: Send + Sync {
    async fn connect(&self, token: &str, ws_url: &str) -> DomainResult<()>;
    async fn disconnect(&self) -> DomainResult<()>;
    fn is_connected(&self) -> bool;
    async fn emit(&self, event: &str, payload: serde_json::Value) -> DomainResult<()>;
    async fn emit_with_ack(
        &self,
        event: &str,
        payload: serde_json::Value,
    ) -> DomainResult<serde_json::Value>;
    fn subscribe(&self, handler: RealtimeEventHandler) -> RealtimeSubscriptionId;
    fn unsubscribe(&self, subscription_id: RealtimeSubscriptionId);
}

/// Local persistence port for session credentials and user preferences.
#[async_trait]
pub trait StoragePort: Send + Sync {
    async fn load_session(&self) -> DomainResult<Option<StoredSession>>;
    async fn save_session(&self, session: &StoredSession) -> DomainResult<()>;
    async fn clear_session(&self) -> DomainResult<()>;
    async fn load_preferences(&self) -> DomainResult<AppPreferences>;
    async fn save_preferences(&self, preferences: &AppPreferences) -> DomainResult<()>;
}

/// Outgoing WebRTC signaling message emitted by the audio/voice engine to be forwarded over Socket.IO.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum OutgoingVoiceSignal {
    Offer {
        channel_id: String,
        target_user_id: String,
        sdp: RtcSessionDescriptionDto,
        reason: VoiceSignalReason,
    },
    Answer {
        channel_id: String,
        target_user_id: String,
        sdp: RtcSessionDescriptionDto,
    },
    IceCandidate {
        channel_id: String,
        target_user_id: String,
        candidate: RtcIceCandidateDto,
    },
}

/// Callback invoked when the voice engine generates an outgoing WebRTC signal.
pub type VoiceSignalSender = Arc<dyn Fn(OutgoingVoiceSignal) + Send + Sync>;

/// Cross-platform audio engine port for voice devices, WebRTC voice mesh, music playback, and soundpad effects.
#[async_trait]
pub trait AudioEnginePort: Send + Sync {
    fn list_input_devices(&self) -> DomainResult<Vec<AudioDeviceInfo>>;
    fn list_output_devices(&self) -> DomainResult<Vec<AudioDeviceInfo>>;
    fn set_input_device(&self, device_id: Option<String>) -> DomainResult<()>;
    fn set_output_device(&self, device_id: Option<String>) -> DomainResult<()>;
    fn set_muted(&self, muted: bool) -> DomainResult<()>;
    fn set_deafened(&self, deafened: bool) -> DomainResult<()>;
    fn set_noise_suppression(&self, mode: NoiseSuppressionMode) -> DomainResult<()>;
    fn set_participant_volume(&self, user_id: &str, volume: f32) -> DomainResult<()>;
    async fn start_voice_session(
        &self,
        channel_id: String,
        local_user_id: String,
        ice_servers: Vec<IceServerDto>,
        on_signal: VoiceSignalSender,
    ) -> DomainResult<()>;
    async fn stop_voice_session(&self) -> DomainResult<()>;
    async fn sync_voice_peers(&self, peer_user_ids: Vec<String>) -> DomainResult<()>;
    async fn handle_voice_offer(
        &self,
        from_user_id: String,
        sdp: RtcSessionDescriptionDto,
    ) -> DomainResult<()>;
    async fn handle_voice_answer(
        &self,
        from_user_id: String,
        sdp: RtcSessionDescriptionDto,
    ) -> DomainResult<()>;
    async fn handle_voice_ice_candidate(
        &self,
        from_user_id: String,
        candidate: RtcIceCandidateDto,
    ) -> DomainResult<()>;
    async fn play_music_stream(&self, url: &str, volume: f32) -> DomainResult<()>;
    async fn play_youtube_track(
        &self,
        video_id: String,
        start_position_ms: u64,
        volume: f32,
    ) -> DomainResult<()>;
    async fn seek_music(&self, position_ms: u64) -> DomainResult<()>;
    fn pause_music(&self) -> DomainResult<()>;
    fn resume_music(&self) -> DomainResult<()>;
    fn stop_music(&self) -> DomainResult<()>;
    fn set_music_volume(&self, volume: f32) -> DomainResult<()>;
    async fn play_soundpad(&self, url: &str, volume: f32) -> DomainResult<()>;
    fn input_level(&self) -> f32;
}
