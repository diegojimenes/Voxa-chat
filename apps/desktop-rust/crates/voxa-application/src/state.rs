use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use voxa_domain::{
    AppPreferences, AudioDeviceInfo, ChannelDto, ClientVersionDto, ConnectionListResponseDto,
    DirectConversationDto, DirectMessageDto, FeedPostDto, GifItemDto, GroupDetailsDto,
    GroupMemberDto, GroupSummaryDto, MessageDto, MusicRoomStateDto, MusicSearchResultDto,
    PresenceStatus, PublicUserDto, SoundpadSoundDto, StickerPackDto, UserDto, VoiceRoomStateDto,
};

/// Top-level navigation sections in the Voxa desktop client.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum ActiveSection {
    #[default]
    Spaces,
    DirectMessages,
    Feed,
    Connections,
    Profile,
    Settings,
}

/// Complete, cheaply cloneable state snapshot read by the `egui` UI every frame.
#[derive(Debug, Clone, Default)]
pub struct AppState {
    // --- Session ---
    pub current_user: Option<UserDto>,
    pub access_token: Option<String>,
    pub is_authenticated: bool,
    pub auth_loading: bool,
    pub auth_error: Option<String>,

    // --- Preferences ---
    pub preferences: AppPreferences,

    // --- Client version / updates ---
    pub client_version_info: Option<ClientVersionDto>,
    pub update_available: bool,
    pub update_blocking: bool,

    // --- Navigation ---
    pub active_section: ActiveSection,

    // --- Spaces / Groups ---
    pub groups: Vec<GroupSummaryDto>,
    pub selected_group_id: Option<String>,
    pub group_details: Option<GroupDetailsDto>,
    pub group_members: Vec<GroupMemberDto>,
    pub channels: Vec<ChannelDto>,
    pub selected_text_channel_id: Option<String>,

    // --- Channel messages ---
    pub channel_messages: HashMap<String, Vec<MessageDto>>,

    // --- Direct messages ---
    pub dm_conversations: Vec<DirectConversationDto>,
    pub selected_dm_user_id: Option<String>,
    pub dm_messages: HashMap<String, Vec<DirectMessageDto>>,

    // --- Rich media pickers ---
    pub gif_results: Vec<GifItemDto>,
    pub sticker_packs: Vec<StickerPackDto>,

    // --- Connections / Friends ---
    pub connections: ConnectionListResponseDto,
    pub user_search_results: Vec<PublicUserDto>,

    // --- Voice ---
    pub voice_rooms: HashMap<String, VoiceRoomStateDto>,
    pub active_voice_channel_id: Option<String>,
    pub muted: bool,
    pub deafened: bool,
    pub input_devices: Vec<AudioDeviceInfo>,
    pub output_devices: Vec<AudioDeviceInfo>,
    pub input_level: f32,
    pub voice_error: Option<String>,

    // --- Music ---
    pub music_state: Option<MusicRoomStateDto>,
    pub music_search_results: Vec<MusicSearchResultDto>,
    pub music_loading: bool,
    pub music_error: Option<String>,

    // --- Soundpad ---
    pub soundpad_sounds: Vec<SoundpadSoundDto>,

    // --- Feed ---
    pub feed_posts: Vec<FeedPostDto>,

    // --- Presence ---
    pub online_users: HashMap<String, PresenceStatus>,

    // --- Realtime & banners ---
    pub realtime_connected: bool,
    pub status_banner: Option<String>,
    pub error_banner: Option<String>,
}

impl AppState {
    pub fn new() -> Self {
        Self::default()
    }

    /// Returns the active DM conversation matching `selected_dm_user_id`, if loaded.
    pub fn selected_dm_conversation(&self) -> Option<&DirectConversationDto> {
        let user_id = self.selected_dm_user_id.as_deref()?;
        self.dm_conversations
            .iter()
            .find(|conv| conv.peer.id == user_id)
    }

    /// Returns the voice room state for a given channel, if known.
    pub fn voice_room(&self, channel_id: &str) -> Option<&VoiceRoomStateDto> {
        self.voice_rooms.get(channel_id)
    }

    /// Returns whether a user is currently tracked as online.
    pub fn is_user_online(&self, user_id: &str) -> bool {
        self.online_users
            .get(user_id)
            .is_some_and(|status| status.is_online())
    }

    /// Clears transient session data upon logout while keeping local preferences and device lists.
    pub fn clear_session(&mut self) {
        self.current_user = None;
        self.access_token = None;
        self.is_authenticated = false;
        self.auth_loading = false;
        self.auth_error = None;
        self.groups.clear();
        self.selected_group_id = None;
        self.group_details = None;
        self.group_members.clear();
        self.channels.clear();
        self.selected_text_channel_id = None;
        self.channel_messages.clear();
        self.dm_conversations.clear();
        self.selected_dm_user_id = None;
        self.dm_messages.clear();
        self.gif_results.clear();
        self.sticker_packs.clear();
        self.connections = ConnectionListResponseDto::default();
        self.user_search_results.clear();
        self.voice_rooms.clear();
        self.active_voice_channel_id = None;
        self.voice_error = None;
        self.music_state = None;
        self.music_search_results.clear();
        self.music_loading = false;
        self.music_error = None;
        self.soundpad_sounds.clear();
        self.feed_posts.clear();
        self.online_users.clear();
        self.realtime_connected = false;
    }
}
