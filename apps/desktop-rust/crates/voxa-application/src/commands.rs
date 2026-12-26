use voxa_domain::{ChannelType, FeedScope, MessageAttachmentInput, NoiseSuppressionMode};

use crate::state::ActiveSection;

/// All user-initiated or lifecycle commands dispatched from the UI to `VoxaAppController`.
#[derive(Debug, Clone)]
pub enum AppCommand {
    // --- Lifecycle & Auth ---
    Bootstrap,
    Login {
        identifier: String,
        password: String,
    },
    Register {
        invite_code: String,
        username: String,
        display_name: String,
        email: String,
        password: String,
    },
    Logout,
    UpdateProfile {
        display_name: Option<String>,
        avatar_url: Option<String>,
        bio: Option<String>,
    },
    UploadAvatar {
        file_name: String,
        mime_type: String,
        bytes: Vec<u8>,
    },

    // --- Navigation ---
    SelectSection(ActiveSection),

    // --- Spaces / Groups ---
    LoadGroups,
    SelectGroup(String),
    CreateGroup {
        name: String,
        description: Option<String>,
    },
    JoinGroupByInvite {
        invite_code: String,
    },
    UpdateGroup {
        group_id: String,
        name: Option<String>,
        description: Option<String>,
        avatar_media_key: Option<String>,
    },
    RegenerateInvite {
        group_id: String,
    },
    CreateChannel {
        group_id: String,
        name: String,
        channel_type: ChannelType,
    },
    UpdateChannel {
        group_id: String,
        channel_id: String,
        name: String,
    },
    DeleteChannel {
        group_id: String,
        channel_id: String,
    },
    KickMember {
        group_id: String,
        member_id: String,
    },
    RestrictMember {
        group_id: String,
        member_id: String,
        restricted: bool,
    },

    // --- Channel Messaging ---
    SelectTextChannel(String),
    SendChannelMessage {
        channel_id: String,
        content: String,
        attachment: Option<MessageAttachmentInput>,
    },
    EditChannelMessage {
        channel_id: String,
        message_id: String,
        content: String,
    },
    DeleteChannelMessage {
        channel_id: String,
        message_id: String,
    },
    ToggleChannelReaction {
        channel_id: String,
        message_id: String,
        emoji: String,
    },
    UploadChatMedia {
        file_name: String,
        mime_type: String,
        bytes: Vec<u8>,
    },
    SearchGifs {
        query: String,
        limit: Option<u32>,
    },
    LoadStickers,

    // --- Direct Messages ---
    LoadDirectMessages,
    SelectDmUser(String),
    SendDmMessage {
        conversation_id: String,
        content: String,
        attachment: Option<MessageAttachmentInput>,
    },
    EditDmMessage {
        conversation_id: String,
        message_id: String,
        content: String,
    },
    DeleteDmMessage {
        conversation_id: String,
        message_id: String,
    },
    ToggleDmReaction {
        conversation_id: String,
        message_id: String,
        emoji: String,
    },

    // --- Connections ---
    LoadConnections,
    SendConnectionRequest {
        target_user_id: String,
    },
    RespondConnectionRequest {
        connection_id: String,
        accept: bool,
    },
    SearchUsers {
        query: String,
    },

    // --- Voice ---
    JoinVoiceRoom(String),
    LeaveVoiceRoom,
    ToggleMute,
    ToggleDeafen,
    SetNoiseSuppression(NoiseSuppressionMode),
    SelectInputDevice(Option<String>),
    SelectOutputDevice(Option<String>),
    SetParticipantVolume {
        user_id: String,
        volume: f32,
    },

    // --- Music ---
    SearchMusic {
        channel_id: String,
        query: String,
    },
    AddMusicToQueue {
        channel_id: String,
        track_id: Option<String>,
        url: Option<String>,
    },
    MusicPlayPause,
    MusicSkip,
    MusicStop,
    MusicRemoveTrack {
        track_id: String,
    },
    SetMusicVolume(f32),

    // --- Soundpad ---
    LoadSoundpad,
    PlaySoundpad {
        sound_id: String,
    },

    // --- Feed ---
    LoadFeed {
        scope: FeedScope,
    },
    CreateFeedPost {
        content: Option<String>,
        media_key: Option<String>,
        link_url: Option<String>,
    },

    // --- Settings & Misc ---
    ToggleDarkMode,
    UpdateServerUrls {
        api_base_url: String,
        ws_base_url: String,
    },
    DismissError,
    CheckClientVersion,
}
