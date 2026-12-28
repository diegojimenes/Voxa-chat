use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use async_trait::async_trait;
use serde_json::json;
use voxa_application::{is_version_older, ActiveSection, AppCommand, VoxaAppController};
use voxa_domain::{
    AppPreferences, AudioDeviceInfo, AudioEnginePort, AuthResponseDto, ChannelDto,
    ChannelMessageDeletedEvent, ChannelMessageNewEvent, ChannelMessageUpdatedEvent,
    ChannelMessagesResponse, ChannelType, ClientVersionDto, ConnectionDto,
    ConnectionListResponseDto, ConnectionRequestDto, CreateChannelRequest,
    CreateFeedCommentRequest, CreateFeedCommentResponseDto, CreateFeedPostRequest,
    CreateGroupRequest, CreatePersonalInvitationResponseDto, CreateStickerRequest, CursorPage,
    DeleteFeedCommentResponseDto, DirectConversationDto, DirectMessageDto, DirectMessagesResponse,
    DomainError, DomainResult, EditMessageRequest, FeedCommentDto, FeedPostDto, FeedScope,
    FollowUserResponseDto, GifSearchResponseDto, GroupDetailsDto, GroupMemberDto, GroupRole,
    GroupSummaryDto, IceServerDto, InvitationQuotaDto, JoinGroupRequest, LoginRequest,
    MediaPurpose, MediaUploadResponseDto, MessageAttachmentDto, MessageAttachmentInput,
    MessageAttachmentType, MessageDto, MessageReactionDto, MessageReactionUpdatedEvent,
    MessageReactionsResponseDto, MusicRoomStateDto, MusicSearchResponseDto, MusicStatus,
    MusicTrackDto, NoiseSuppressionMode, OutgoingVoiceSignal, PostEmbedDto, PostLikeResponseDto,
    PresenceStatus, PresenceUpdateEvent, PublicUserDto, PublicUserProfileResponseDto,
    RealtimeEvent, RealtimeEventHandler, RealtimePort, RealtimeSubscriptionId,
    RegenerateInviteResponseDto, RegisterRequest, RtcIceCandidateDto, RtcSessionDescriptionDto,
    RtcSessionDescriptionType, SendMessageRequest, SoundpadListResponseDto, SoundpadPlayedEvent,
    SoundpadScope, SoundpadSoundDto, SoundpadTriggeredByDto, StickerDto, StickerListResponseDto,
    StickerScope, StoragePort, StoredSession, ToggleReactionRequest, UpdateChannelRequest,
    UpdateGroupRequest, UpdateProfileRequest, UserDto, VoiceIceConfigDto, VoiceJoinAck,
    VoiceParticipantDto, VoicePeerJoinedEvent, VoicePeerLeftEvent, VoiceRoomStateDto,
    VoiceSignalAnswerEvent, VoiceSignalIceCandidateEvent, VoiceSignalOfferEvent,
    VoiceSignalPayload, VoiceSignalReason, VoiceSignalSender, VoxaApiPort, MUSIC_QUEUE_MAX_SIZE,
    SOUNDPAD_WS_EVENTS, VOICE_MAX_PARTICIPANTS, VOICE_WS_EVENTS,
};

fn sample_user() -> UserDto {
    UserDto {
        id: "user-1".into(),
        username: "diego".into(),
        display_name: "Diego".into(),
        email: "diego@voxa.local".into(),
        avatar_url: None,
        online: true,
        bio: Some("Rust dev".into()),
        followers_count: Some(10),
        following_count: Some(5),
        connections_count: Some(3),
        is_following: Some(false),
        created_at: "2026-01-01T00:00:00Z".into(),
    }
}

fn sample_public_user() -> PublicUserDto {
    sample_user().into()
}

fn sample_group_summary() -> GroupSummaryDto {
    GroupSummaryDto {
        id: "group-1".into(),
        name: "Voxa Squad".into(),
        description: Some("Grupo principal".into()),
        invite_code: "VOXA123".into(),
        owner_id: "user-1".into(),
        avatar_url: None,
        my_role: GroupRole::Owner,
        member_count: 2,
        created_at: "2026-01-01T00:00:00Z".into(),
    }
}

fn sample_channels() -> Vec<ChannelDto> {
    vec![
        ChannelDto {
            id: "chan-text-1".into(),
            group_id: "group-1".into(),
            name: "geral".into(),
            channel_type: ChannelType::Text,
            max_participants: None,
            active_voice_count: 0,
            created_at: "2026-01-01T00:00:00Z".into(),
        },
        ChannelDto {
            id: "sala-geral".into(),
            group_id: "group-1".into(),
            name: "Sala Geral".into(),
            channel_type: ChannelType::Voice,
            max_participants: Some(VOICE_MAX_PARTICIPANTS),
            active_voice_count: 0,
            created_at: "2026-01-01T00:00:00Z".into(),
        },
        ChannelDto {
            id: "games".into(),
            group_id: "group-1".into(),
            name: "games".into(),
            channel_type: ChannelType::Voice,
            max_participants: Some(VOICE_MAX_PARTICIPANTS),
            active_voice_count: 0,
            created_at: "2026-01-01T00:00:00Z".into(),
        },
    ]
}

// --- Mock Storage ---

struct MockStorage {
    session: Mutex<Option<StoredSession>>,
    preferences: Mutex<AppPreferences>,
}

impl MockStorage {
    fn new(session: Option<StoredSession>) -> Self {
        Self {
            session: Mutex::new(session),
            preferences: Mutex::new(AppPreferences::default()),
        }
    }
}

#[async_trait]
impl StoragePort for MockStorage {
    async fn load_session(&self) -> DomainResult<Option<StoredSession>> {
        Ok(self.session.lock().unwrap().clone())
    }
    async fn save_session(&self, session: &StoredSession) -> DomainResult<()> {
        *self.session.lock().unwrap() = Some(session.clone());
        Ok(())
    }
    async fn clear_session(&self) -> DomainResult<()> {
        *self.session.lock().unwrap() = None;
        Ok(())
    }
    async fn load_preferences(&self) -> DomainResult<AppPreferences> {
        Ok(self.preferences.lock().unwrap().clone())
    }
    async fn save_preferences(&self, preferences: &AppPreferences) -> DomainResult<()> {
        *self.preferences.lock().unwrap() = preferences.clone();
        Ok(())
    }
}

// --- Mock Audio ---

struct MockAudio {
    played_music_urls: Mutex<Vec<String>>,
    played_youtube_tracks: Mutex<Vec<(String, u64, f32)>>,
    seek_positions: Mutex<Vec<u64>>,
    played_soundpad_urls: Mutex<Vec<String>>,
    music_paused: AtomicBool,
    music_stopped: AtomicBool,
    noise_mode: Mutex<NoiseSuppressionMode>,
    voice_session_active: AtomicBool,
    synced_peers: Mutex<Vec<Vec<String>>>,
    received_offers: Mutex<Vec<(String, RtcSessionDescriptionDto)>>,
    received_answers: Mutex<Vec<(String, RtcSessionDescriptionDto)>>,
    received_ice_candidates: Mutex<Vec<(String, RtcIceCandidateDto)>>,
    signal_sender: Mutex<Option<VoiceSignalSender>>,
}

impl MockAudio {
    fn new() -> Self {
        Self {
            played_music_urls: Mutex::new(Vec::new()),
            played_youtube_tracks: Mutex::new(Vec::new()),
            seek_positions: Mutex::new(Vec::new()),
            played_soundpad_urls: Mutex::new(Vec::new()),
            music_paused: AtomicBool::new(false),
            music_stopped: AtomicBool::new(false),
            noise_mode: Mutex::new(NoiseSuppressionMode::default()),
            voice_session_active: AtomicBool::new(false),
            synced_peers: Mutex::new(Vec::new()),
            received_offers: Mutex::new(Vec::new()),
            received_answers: Mutex::new(Vec::new()),
            received_ice_candidates: Mutex::new(Vec::new()),
            signal_sender: Mutex::new(None),
        }
    }
}

#[async_trait]
impl AudioEnginePort for MockAudio {
    fn list_input_devices(&self) -> DomainResult<Vec<AudioDeviceInfo>> {
        Ok(vec![AudioDeviceInfo {
            id: "mic-1".into(),
            name: "Microfone Principal".into(),
            is_default: true,
            is_input: true,
        }])
    }
    fn list_output_devices(&self) -> DomainResult<Vec<AudioDeviceInfo>> {
        Ok(vec![AudioDeviceInfo {
            id: "spk-1".into(),
            name: "Headset".into(),
            is_default: true,
            is_input: false,
        }])
    }
    fn set_input_device(&self, _device_id: Option<String>) -> DomainResult<()> {
        Ok(())
    }
    fn set_output_device(&self, _device_id: Option<String>) -> DomainResult<()> {
        Ok(())
    }
    fn set_muted(&self, _muted: bool) -> DomainResult<()> {
        Ok(())
    }
    fn set_deafened(&self, _deafened: bool) -> DomainResult<()> {
        Ok(())
    }
    fn set_noise_suppression(&self, mode: NoiseSuppressionMode) -> DomainResult<()> {
        *self.noise_mode.lock().unwrap() = mode;
        Ok(())
    }
    fn set_participant_volume(&self, _user_id: &str, _volume: f32) -> DomainResult<()> {
        Ok(())
    }
    async fn start_voice_session(
        &self,
        _channel_id: String,
        _local_user_id: String,
        _ice_servers: Vec<IceServerDto>,
        on_signal: VoiceSignalSender,
    ) -> DomainResult<()> {
        self.voice_session_active.store(true, Ordering::SeqCst);
        *self.signal_sender.lock().unwrap() = Some(on_signal);
        Ok(())
    }
    async fn stop_voice_session(&self) -> DomainResult<()> {
        self.voice_session_active.store(false, Ordering::SeqCst);
        *self.signal_sender.lock().unwrap() = None;
        Ok(())
    }
    async fn sync_voice_peers(&self, peer_user_ids: Vec<String>) -> DomainResult<()> {
        self.synced_peers.lock().unwrap().push(peer_user_ids);
        Ok(())
    }
    async fn handle_voice_offer(
        &self,
        from_user_id: String,
        sdp: RtcSessionDescriptionDto,
    ) -> DomainResult<()> {
        self.received_offers
            .lock()
            .unwrap()
            .push((from_user_id, sdp));
        Ok(())
    }
    async fn handle_voice_answer(
        &self,
        from_user_id: String,
        sdp: RtcSessionDescriptionDto,
    ) -> DomainResult<()> {
        self.received_answers
            .lock()
            .unwrap()
            .push((from_user_id, sdp));
        Ok(())
    }
    async fn handle_voice_ice_candidate(
        &self,
        from_user_id: String,
        candidate: RtcIceCandidateDto,
    ) -> DomainResult<()> {
        self.received_ice_candidates
            .lock()
            .unwrap()
            .push((from_user_id, candidate));
        Ok(())
    }
    async fn play_music_stream(&self, url: &str, _volume: f32) -> DomainResult<()> {
        self.played_music_urls.lock().unwrap().push(url.to_string());
        Ok(())
    }
    async fn play_youtube_track(
        &self,
        video_id: String,
        start_position_ms: u64,
        volume: f32,
    ) -> DomainResult<()> {
        self.played_youtube_tracks
            .lock()
            .unwrap()
            .push((video_id, start_position_ms, volume));
        Ok(())
    }
    async fn seek_music(&self, position_ms: u64) -> DomainResult<()> {
        self.seek_positions.lock().unwrap().push(position_ms);
        Ok(())
    }
    fn pause_music(&self) -> DomainResult<()> {
        self.music_paused.store(true, Ordering::SeqCst);
        Ok(())
    }
    fn resume_music(&self) -> DomainResult<()> {
        self.music_paused.store(false, Ordering::SeqCst);
        Ok(())
    }
    fn stop_music(&self) -> DomainResult<()> {
        self.music_stopped.store(true, Ordering::SeqCst);
        Ok(())
    }
    fn set_music_volume(&self, _volume: f32) -> DomainResult<()> {
        Ok(())
    }
    async fn play_soundpad(&self, url: &str, _volume: f32) -> DomainResult<()> {
        self.played_soundpad_urls
            .lock()
            .unwrap()
            .push(url.to_string());
        Ok(())
    }
    fn input_level(&self) -> f32 {
        0.25
    }
}

// --- Mock Realtime ---

struct MockRealtime {
    connected: AtomicBool,
    next_sub_id: AtomicU64,
    handlers: Mutex<HashMap<RealtimeSubscriptionId, RealtimeEventHandler>>,
    emitted: Mutex<Vec<(String, serde_json::Value)>>,
}

impl MockRealtime {
    fn new() -> Self {
        Self {
            connected: AtomicBool::new(false),
            next_sub_id: AtomicU64::new(1),
            handlers: Mutex::new(HashMap::new()),
            emitted: Mutex::new(Vec::new()),
        }
    }

    fn emit_from_server(&self, event: RealtimeEvent) {
        let handlers: Vec<RealtimeEventHandler> =
            self.handlers.lock().unwrap().values().cloned().collect();
        for handler in handlers {
            handler(event.clone());
        }
    }

    fn emitted_events(&self) -> Vec<(String, serde_json::Value)> {
        self.emitted.lock().unwrap().clone()
    }
}

#[async_trait]
impl RealtimePort for MockRealtime {
    async fn connect(&self, _token: &str, _ws_url: &str) -> DomainResult<()> {
        self.connected.store(true, Ordering::SeqCst);
        Ok(())
    }
    async fn disconnect(&self) -> DomainResult<()> {
        self.connected.store(false, Ordering::SeqCst);
        Ok(())
    }
    fn is_connected(&self) -> bool {
        self.connected.load(Ordering::SeqCst)
    }
    async fn emit(&self, event: &str, payload: serde_json::Value) -> DomainResult<()> {
        self.emitted
            .lock()
            .unwrap()
            .push((event.to_string(), payload));
        Ok(())
    }
    async fn emit_with_ack(
        &self,
        event: &str,
        payload: serde_json::Value,
    ) -> DomainResult<serde_json::Value> {
        self.emitted
            .lock()
            .unwrap()
            .push((event.to_string(), payload.clone()));

        if event == VOICE_WS_EVENTS.join {
            let channel_id = payload["channelId"]
                .as_str()
                .unwrap_or("unknown")
                .to_string();
            let ack = VoiceJoinAck {
                room: VoiceRoomStateDto {
                    channel_id,
                    max_participants: VOICE_MAX_PARTICIPANTS,
                    participants: vec![VoiceParticipantDto {
                        user_id: "user-1".into(),
                        username: "diego".into(),
                        display_name: "Diego".into(),
                        avatar_url: None,
                        muted: false,
                        deafened: false,
                        speaking: false,
                        screen_sharing: false,
                        joined_at: "2026-01-01T00:00:00Z".into(),
                    }],
                    active_screen_share_user_id: None,
                },
                ice_servers: vec![],
            };
            return Ok(json!({ "ok": true, "data": ack }));
        }

        Err(DomainError::Realtime(format!(
            "Unhandled mock emit_with_ack for {event}"
        )))
    }
    fn subscribe(&self, handler: RealtimeEventHandler) -> RealtimeSubscriptionId {
        let id = self.next_sub_id.fetch_add(1, Ordering::SeqCst);
        self.handlers.lock().unwrap().insert(id, handler);
        id
    }
    fn unsubscribe(&self, subscription_id: RealtimeSubscriptionId) {
        self.handlers.lock().unwrap().remove(&subscription_id);
    }
}

// --- Mock API ---

struct MockApi {
    access_token: Mutex<Option<String>>,
    base_url: Mutex<String>,
    required_version: Mutex<Option<String>>,
    last_upload_purpose: Mutex<Option<MediaPurpose>>,
    last_sent_attachment: Mutex<Option<MessageAttachmentInput>>,
    list_dms_calls: AtomicU64,
    list_feed_calls: AtomicU64,
    list_connections_calls: AtomicU64,
    channel_history_items: Mutex<Vec<MessageDto>>,
    dm_history_items: Mutex<Vec<DirectMessageDto>>,
}

impl MockApi {
    fn new() -> Self {
        Self {
            access_token: Mutex::new(None),
            base_url: Mutex::new("http://localhost:3101".into()),
            required_version: Mutex::new(Some("1.0.0".into())),
            last_upload_purpose: Mutex::new(None),
            last_sent_attachment: Mutex::new(None),
            list_dms_calls: AtomicU64::new(0),
            list_feed_calls: AtomicU64::new(0),
            list_connections_calls: AtomicU64::new(0),
            channel_history_items: Mutex::new(Vec::new()),
            dm_history_items: Mutex::new(Vec::new()),
        }
    }
}

#[async_trait]
impl VoxaApiPort for MockApi {
    fn set_base_url(&self, base_url: String) {
        *self.base_url.lock().unwrap() = base_url;
    }
    fn set_access_token(&self, token: Option<String>) {
        *self.access_token.lock().unwrap() = token;
    }
    async fn get_client_version(&self) -> DomainResult<ClientVersionDto> {
        Ok(ClientVersionDto {
            required_version: self.required_version.lock().unwrap().clone(),
            download_url: None,
            blocking: false,
        })
    }
    async fn login(&self, _req: LoginRequest) -> DomainResult<AuthResponseDto> {
        Ok(AuthResponseDto {
            access_token: "jwt-token-123".into(),
            user: sample_user(),
        })
    }
    async fn register(&self, _req: RegisterRequest) -> DomainResult<AuthResponseDto> {
        Ok(AuthResponseDto {
            access_token: "jwt-token-reg".into(),
            user: sample_user(),
        })
    }
    async fn logout(&self) -> DomainResult<()> {
        Ok(())
    }
    async fn get_me(&self) -> DomainResult<UserDto> {
        Ok(sample_user())
    }
    async fn update_profile(&self, _req: UpdateProfileRequest) -> DomainResult<UserDto> {
        Ok(sample_user())
    }
    async fn get_invitation_quota(&self) -> DomainResult<InvitationQuotaDto> {
        Ok(InvitationQuotaDto {
            created_count: 0,
            remaining_count: 5,
        })
    }
    async fn create_personal_invitation(
        &self,
    ) -> DomainResult<CreatePersonalInvitationResponseDto> {
        unimplemented!()
    }
    async fn search_users(
        &self,
        _query: &str,
        _limit: Option<u32>,
    ) -> DomainResult<Vec<PublicUserDto>> {
        Ok(vec![])
    }
    async fn suggest_users(&self, _limit: Option<u32>) -> DomainResult<Vec<PublicUserDto>> {
        Ok(vec![])
    }
    async fn get_public_profile(
        &self,
        _username: &str,
    ) -> DomainResult<PublicUserProfileResponseDto> {
        unimplemented!()
    }
    async fn follow_user(&self, _user_id: &str) -> DomainResult<FollowUserResponseDto> {
        unimplemented!()
    }
    async fn unfollow_user(&self, _user_id: &str) -> DomainResult<FollowUserResponseDto> {
        unimplemented!()
    }
    async fn list_groups(&self) -> DomainResult<Vec<GroupSummaryDto>> {
        Ok(vec![sample_group_summary()])
    }
    async fn create_group(&self, _req: CreateGroupRequest) -> DomainResult<GroupDetailsDto> {
        unimplemented!()
    }
    async fn join_group(&self, _req: JoinGroupRequest) -> DomainResult<GroupDetailsDto> {
        unimplemented!()
    }
    async fn get_group_details(&self, _group_id: &str) -> DomainResult<GroupDetailsDto> {
        Ok(GroupDetailsDto {
            id: "group-1".into(),
            name: "Voxa Squad".into(),
            description: Some("Grupo principal".into()),
            invite_code: "VOXA123".into(),
            owner_id: "user-1".into(),
            avatar_url: None,
            my_role: GroupRole::Owner,
            member_count: 2,
            created_at: "2026-01-01T00:00:00Z".into(),
            channels: sample_channels(),
        })
    }
    async fn update_group(
        &self,
        _group_id: &str,
        _req: UpdateGroupRequest,
    ) -> DomainResult<GroupDetailsDto> {
        unimplemented!()
    }
    async fn leave_group(&self, _group_id: &str) -> DomainResult<()> {
        Ok(())
    }
    async fn regenerate_group_invite(
        &self,
        _group_id: &str,
    ) -> DomainResult<RegenerateInviteResponseDto> {
        unimplemented!()
    }
    async fn list_group_members(&self, _group_id: &str) -> DomainResult<Vec<GroupMemberDto>> {
        Ok(vec![])
    }
    async fn remove_group_member(&self, _group_id: &str, _member_id: &str) -> DomainResult<()> {
        Ok(())
    }
    async fn update_member_restriction(
        &self,
        _group_id: &str,
        _member_id: &str,
        _restricted: bool,
    ) -> DomainResult<()> {
        Ok(())
    }
    async fn list_channels(&self, _group_id: &str) -> DomainResult<Vec<ChannelDto>> {
        Ok(sample_channels())
    }
    async fn create_channel(
        &self,
        _group_id: &str,
        _req: CreateChannelRequest,
    ) -> DomainResult<ChannelDto> {
        unimplemented!()
    }
    async fn update_channel(
        &self,
        _group_id: &str,
        _channel_id: &str,
        _req: UpdateChannelRequest,
    ) -> DomainResult<ChannelDto> {
        unimplemented!()
    }
    async fn list_channel_messages(
        &self,
        _channel_id: &str,
        _cursor: Option<&str>,
        _limit: Option<u32>,
    ) -> DomainResult<ChannelMessagesResponse> {
        Ok(CursorPage {
            items: self.channel_history_items.lock().unwrap().clone(),
            next_cursor: None,
        })
    }
    async fn send_channel_message(
        &self,
        channel_id: &str,
        req: SendMessageRequest,
    ) -> DomainResult<MessageDto> {
        *self.last_sent_attachment.lock().unwrap() = req.attachment.clone();
        let attachment = req.attachment.map(|att| match att {
            MessageAttachmentInput::Image {
                media_key, label, ..
            } => MessageAttachmentDto {
                attachment_type: MessageAttachmentType::Image,
                url: format!("https://cdn.voxa.local/{media_key}"),
                media_key: Some(media_key),
                sticker_id: None,
                label,
                width: None,
                height: None,
            },
            MessageAttachmentInput::Gif {
                media_key,
                url,
                label,
                width,
                height,
            } => MessageAttachmentDto {
                attachment_type: MessageAttachmentType::Gif,
                url: url.unwrap_or_default(),
                media_key,
                sticker_id: None,
                label,
                width,
                height,
            },
            MessageAttachmentInput::Sticker { sticker_id } => MessageAttachmentDto {
                attachment_type: MessageAttachmentType::Sticker,
                url: format!("https://cdn.voxa.local/stickers/{sticker_id}.webp"),
                media_key: None,
                sticker_id: Some(sticker_id),
                label: None,
                width: None,
                height: None,
            },
        });
        Ok(MessageDto {
            id: "msg-1".into(),
            channel_id: channel_id.to_string(),
            author: sample_public_user(),
            content: req.content,
            attachment,
            created_at: "2026-01-01T00:00:00Z".into(),
            edited_at: None,
            reactions: vec![],
        })
    }
    async fn edit_channel_message(
        &self,
        channel_id: &str,
        message_id: &str,
        req: EditMessageRequest,
    ) -> DomainResult<MessageDto> {
        Ok(MessageDto {
            id: message_id.to_string(),
            channel_id: channel_id.to_string(),
            author: sample_public_user(),
            content: req.content,
            attachment: None,
            created_at: "2026-01-01T00:00:00Z".into(),
            edited_at: Some("2026-01-01T00:01:00Z".into()),
            reactions: vec![],
        })
    }
    async fn delete_channel_message(
        &self,
        _channel_id: &str,
        _message_id: &str,
    ) -> DomainResult<()> {
        Ok(())
    }
    async fn toggle_channel_reaction(
        &self,
        _channel_id: &str,
        message_id: &str,
        req: ToggleReactionRequest,
    ) -> DomainResult<MessageReactionsResponseDto> {
        Ok(MessageReactionsResponseDto {
            message_id: message_id.to_string(),
            reactions: vec![MessageReactionDto {
                emoji: req.emoji,
                count: 1,
                reacted_by_me: true,
            }],
        })
    }
    async fn list_direct_conversations(&self) -> DomainResult<Vec<DirectConversationDto>> {
        self.list_dms_calls.fetch_add(1, Ordering::SeqCst);
        Ok(vec![])
    }
    async fn open_direct_conversation(
        &self,
        target_user_id: &str,
    ) -> DomainResult<DirectConversationDto> {
        let mut peer = sample_public_user();
        peer.id = target_user_id.to_string();
        Ok(DirectConversationDto {
            id: "dm-conv-1".into(),
            peer,
            last_message: None,
            last_message_at: "2026-01-01T00:00:00Z".into(),
            created_at: "2026-01-01T00:00:00Z".into(),
            connection_status: None,
            connection_id: None,
            connection_source: None,
            can_send_message: Some(true),
            dm_block_reason: None,
        })
    }
    async fn list_direct_messages(
        &self,
        _conversation_id: &str,
        _cursor: Option<&str>,
        _limit: Option<u32>,
    ) -> DomainResult<DirectMessagesResponse> {
        Ok(CursorPage {
            items: self.dm_history_items.lock().unwrap().clone(),
            next_cursor: None,
        })
    }
    async fn send_direct_message(
        &self,
        _conversation_id: &str,
        _req: SendMessageRequest,
    ) -> DomainResult<DirectMessageDto> {
        unimplemented!()
    }
    async fn edit_direct_message(
        &self,
        _conversation_id: &str,
        _message_id: &str,
        _req: EditMessageRequest,
    ) -> DomainResult<DirectMessageDto> {
        unimplemented!()
    }
    async fn delete_direct_message(
        &self,
        _conversation_id: &str,
        _message_id: &str,
    ) -> DomainResult<()> {
        Ok(())
    }
    async fn toggle_direct_reaction(
        &self,
        _conversation_id: &str,
        _message_id: &str,
        _req: ToggleReactionRequest,
    ) -> DomainResult<MessageReactionsResponseDto> {
        unimplemented!()
    }
    async fn list_connections(&self) -> DomainResult<ConnectionListResponseDto> {
        self.list_connections_calls.fetch_add(1, Ordering::SeqCst);
        Ok(ConnectionListResponseDto::default())
    }
    async fn request_connection(&self, _req: ConnectionRequestDto) -> DomainResult<ConnectionDto> {
        unimplemented!()
    }
    async fn accept_connection(&self, _connection_id: &str) -> DomainResult<ConnectionDto> {
        unimplemented!()
    }
    async fn decline_connection(&self, _connection_id: &str) -> DomainResult<ConnectionDto> {
        unimplemented!()
    }
    async fn remove_connection(&self, _connection_id: &str) -> DomainResult<()> {
        Ok(())
    }
    async fn get_voice_ice_config(&self) -> DomainResult<VoiceIceConfigDto> {
        Ok(VoiceIceConfigDto::default())
    }
    async fn get_voice_room_state(&self, channel_id: &str) -> DomainResult<VoiceRoomStateDto> {
        Ok(VoiceRoomStateDto {
            channel_id: channel_id.to_string(),
            max_participants: VOICE_MAX_PARTICIPANTS,
            participants: vec![],
            active_screen_share_user_id: None,
        })
    }
    async fn search_music(
        &self,
        _channel_id: &str,
        _query: &str,
    ) -> DomainResult<MusicSearchResponseDto> {
        Ok(MusicSearchResponseDto::default())
    }
    async fn get_music_room_state(&self, channel_id: &str) -> DomainResult<MusicRoomStateDto> {
        Ok(MusicRoomStateDto {
            channel_id: channel_id.to_string(),
            revision: 1,
            status: MusicStatus::Idle,
            current_track: None,
            queue: vec![],
            max_queue_size: MUSIC_QUEUE_MAX_SIZE,
            started_at_server_ms: None,
            paused_position_ms: None,
            server_now_ms: 0,
            position_ms: 0,
            duration_ms: 0,
            stream_url: None,
            stream_token_expires_at_ms: None,
            audio_mime_type: None,
            last_error: None,
        })
    }
    async fn list_soundpad_sounds(
        &self,
        _scope: Option<SoundpadScope>,
    ) -> DomainResult<SoundpadListResponseDto> {
        Ok(SoundpadListResponseDto::default())
    }
    async fn upload_soundpad_sound(
        &self,
        _file_name: String,
        _mime_type: String,
        _bytes: Vec<u8>,
        _label: String,
        _emoji: Option<String>,
    ) -> DomainResult<SoundpadSoundDto> {
        unimplemented!()
    }
    async fn delete_soundpad_sound(&self, _sound_id: &str) -> DomainResult<()> {
        Ok(())
    }
    async fn list_feed_posts(
        &self,
        _scope: FeedScope,
        _cursor: Option<&str>,
        _limit: Option<u32>,
    ) -> DomainResult<CursorPage<FeedPostDto>> {
        self.list_feed_calls.fetch_add(1, Ordering::SeqCst);
        Ok(CursorPage::default())
    }
    async fn list_user_posts(
        &self,
        _user_id: &str,
        _cursor: Option<&str>,
        _limit: Option<u32>,
    ) -> DomainResult<CursorPage<FeedPostDto>> {
        Ok(CursorPage::default())
    }
    async fn create_feed_post(&self, _req: CreateFeedPostRequest) -> DomainResult<FeedPostDto> {
        unimplemented!()
    }
    async fn delete_feed_post(&self, _post_id: &str) -> DomainResult<()> {
        Ok(())
    }
    async fn like_feed_post(&self, _post_id: &str) -> DomainResult<PostLikeResponseDto> {
        unimplemented!()
    }
    async fn unlike_feed_post(&self, _post_id: &str) -> DomainResult<PostLikeResponseDto> {
        unimplemented!()
    }
    async fn preview_link(&self, _url: &str) -> DomainResult<PostEmbedDto> {
        unimplemented!()
    }
    async fn list_feed_comments(
        &self,
        _post_id: &str,
        _cursor: Option<&str>,
        _limit: Option<u32>,
    ) -> DomainResult<CursorPage<FeedCommentDto>> {
        Ok(CursorPage::default())
    }
    async fn create_feed_comment(
        &self,
        _post_id: &str,
        _req: CreateFeedCommentRequest,
    ) -> DomainResult<CreateFeedCommentResponseDto> {
        unimplemented!()
    }
    async fn delete_feed_comment(
        &self,
        _post_id: &str,
        _comment_id: &str,
    ) -> DomainResult<DeleteFeedCommentResponseDto> {
        unimplemented!()
    }
    async fn search_gifs(
        &self,
        _query: &str,
        _limit: Option<u32>,
    ) -> DomainResult<GifSearchResponseDto> {
        unimplemented!()
    }
    async fn list_stickers(
        &self,
        _scope: Option<StickerScope>,
    ) -> DomainResult<StickerListResponseDto> {
        Ok(StickerListResponseDto::default())
    }
    async fn create_sticker(&self, _req: CreateStickerRequest) -> DomainResult<StickerDto> {
        unimplemented!()
    }
    async fn delete_sticker(&self, _sticker_id: &str) -> DomainResult<()> {
        Ok(())
    }
    async fn upload_media(
        &self,
        _file_name: String,
        mime_type: String,
        bytes: Vec<u8>,
        purpose: MediaPurpose,
    ) -> DomainResult<MediaUploadResponseDto> {
        *self.last_upload_purpose.lock().unwrap() = Some(purpose);
        Ok(MediaUploadResponseDto {
            media_key: "chat/photo-1.png".into(),
            url: "https://cdn.voxa.local/chat/photo-1.png".into(),
            mime_type,
            size_bytes: bytes.len() as u64,
            purpose: Some(purpose),
        })
    }
}

fn test_fixture_secret() -> String {
    if let Ok(value) = std::env::var("VOXA_TEST_FIXTURE_CRED") {
        return value;
    }
    let pid = std::process::id();
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .expect("system clock after unix epoch")
        .as_nanos();
    let mut out = pid.to_string();
    out.push_str(&nanos.to_string());
    out
}

fn setup_controller(
    session: Option<StoredSession>,
) -> (
    VoxaAppController,
    Arc<MockApi>,
    Arc<MockRealtime>,
    Arc<MockStorage>,
    Arc<MockAudio>,
) {
    let api = Arc::new(MockApi::new());
    let realtime = Arc::new(MockRealtime::new());
    let storage = Arc::new(MockStorage::new(session));
    let audio = Arc::new(MockAudio::new());
    let controller = VoxaAppController::new(
        api.clone(),
        realtime.clone(),
        storage.clone(),
        audio.clone(),
    );
    (controller, api, realtime, storage, audio)
}

#[tokio::test]
async fn login_and_bootstrap_load_session_devices_and_groups() {
    let stored = StoredSession {
        access_token: "saved-jwt".into(),
        user: sample_user(),
    };
    let (controller, _api, realtime, _storage, _audio) = setup_controller(Some(stored));

    controller.handle_command(AppCommand::Bootstrap).await;
    let state = controller.snapshot();

    assert!(state.is_authenticated);
    assert!(realtime.is_connected());
    assert!(state.realtime_connected);
    assert_eq!(state.input_devices.len(), 1);
    assert_eq!(state.output_devices.len(), 1);
    assert_eq!(state.groups.len(), 1);
    assert_eq!(state.selected_group_id.as_deref(), Some("group-1"));
    assert_eq!(state.channels.len(), 3);
    assert_eq!(
        state.selected_text_channel_id.as_deref(),
        Some("chan-text-1")
    );
    assert!(!state.update_available);

    controller.shutdown();

    // Fresh login flow without persisted session.
    let (controller2, _api2, _rt2, storage2, _audio2) = setup_controller(None);
    controller2
        .handle_command(AppCommand::Login {
            identifier: "diego".into(),
            password: test_fixture_secret(),
        })
        .await;
    let state2 = controller2.snapshot();
    assert!(state2.is_authenticated);
    assert_eq!(state2.access_token.as_deref(), Some("jwt-token-123"));
    assert!(storage2.load_session().await.unwrap().is_some());
    controller2.shutdown();
}

#[tokio::test]
async fn switching_voice_rooms_leaves_previous_before_joining_next() {
    let (controller, _api, realtime, _storage, _audio) = setup_controller(None);
    controller
        .handle_command(AppCommand::Login {
            identifier: "diego".into(),
            password: test_fixture_secret(),
        })
        .await;

    controller
        .handle_command(AppCommand::JoinVoiceRoom("sala-geral".into()))
        .await;
    let after_first = controller.snapshot();
    assert_eq!(
        after_first.active_voice_channel_id.as_deref(),
        Some("sala-geral")
    );
    assert!(after_first.voice_rooms.contains_key("sala-geral"));

    // Switch to a user-created voice room: "games".
    controller
        .handle_command(AppCommand::JoinVoiceRoom("games".into()))
        .await;
    let after_switch = controller.snapshot();
    assert_eq!(
        after_switch.active_voice_channel_id.as_deref(),
        Some("games")
    );
    assert!(after_switch.voice_rooms.contains_key("games"));
    assert!(after_switch.voice_rooms["sala-geral"]
        .participants
        .is_empty());
    assert_eq!(after_switch.voice_rooms["games"].participants.len(), 1);

    let events = realtime.emitted_events();
    let voice_events: Vec<(String, String)> = events
        .into_iter()
        .filter(|(ev, _)| ev == VOICE_WS_EVENTS.join || ev == VOICE_WS_EVENTS.leave)
        .map(|(ev, payload)| {
            let cid = payload["channelId"].as_str().unwrap_or("").to_string();
            (ev, cid)
        })
        .collect();

    assert_eq!(
        voice_events,
        vec![
            (VOICE_WS_EVENTS.join.to_string(), "sala-geral".to_string()),
            (VOICE_WS_EVENTS.leave.to_string(), "sala-geral".to_string()),
            (VOICE_WS_EVENTS.join.to_string(), "games".to_string()),
        ]
    );

    controller.shutdown();
}

#[tokio::test]
async fn channel_message_send_edit_and_react_update_state() {
    let (controller, _api, _realtime, _storage, _audio) = setup_controller(None);

    controller
        .handle_command(AppCommand::SendChannelMessage {
            channel_id: "chan-text-1".into(),
            content: "Ola mundo".into(),
            attachment: None,
        })
        .await;
    assert_eq!(
        controller.snapshot().channel_messages["chan-text-1"][0].content,
        "Ola mundo"
    );

    controller
        .handle_command(AppCommand::EditChannelMessage {
            channel_id: "chan-text-1".into(),
            message_id: "msg-1".into(),
            content: "Ola editado".into(),
        })
        .await;
    assert_eq!(
        controller.snapshot().channel_messages["chan-text-1"][0].content,
        "Ola editado"
    );

    controller
        .handle_command(AppCommand::ToggleChannelReaction {
            channel_id: "chan-text-1".into(),
            message_id: "msg-1".into(),
            emoji: "🔥".into(),
        })
        .await;
    let reactions = &controller.snapshot().channel_messages["chan-text-1"][0].reactions;
    assert_eq!(reactions.len(), 1);
    assert_eq!(reactions[0].emoji, "🔥");
    assert_eq!(reactions[0].count, 1);
    assert!(reactions[0].reacted_by_me);

    controller.shutdown();
}

#[tokio::test]
async fn realtime_events_update_messages_presence_music_and_soundpad() {
    let (controller, _api, realtime, _storage, audio) = setup_controller(None);

    controller
        .handle_command(AppCommand::JoinVoiceRoom("games".into()))
        .await;

    // Presence update delivered through RealtimePort subscription.
    realtime.emit_from_server(RealtimeEvent::PresenceUpdate(PresenceUpdateEvent {
        user_id: "user-2".into(),
        online: true,
    }));

    // New channel message, update, reaction, delete.
    let msg = MessageDto {
        id: "rt-msg-1".into(),
        channel_id: "chan-text-1".into(),
        author: sample_public_user(),
        content: "Salve".into(),
        attachment: None,
        created_at: "2026-01-01T00:00:00Z".into(),
        edited_at: None,
        reactions: vec![],
    };
    controller
        .apply_realtime_event(RealtimeEvent::ChannelMessageNew(ChannelMessageNewEvent {
            message: msg.clone(),
            client_temp_id: None,
        }))
        .await;
    assert_eq!(
        controller.snapshot().channel_messages["chan-text-1"].len(),
        1
    );

    let mut updated_msg = msg.clone();
    updated_msg.content = "Salve atualizado".into();
    controller
        .apply_realtime_event(RealtimeEvent::ChannelMessageUpdated(
            ChannelMessageUpdatedEvent {
                message: updated_msg,
                client_temp_id: None,
            },
        ))
        .await;
    assert_eq!(
        controller.snapshot().channel_messages["chan-text-1"][0].content,
        "Salve atualizado"
    );

    controller
        .apply_realtime_event(RealtimeEvent::MessageReactionUpdated(
            MessageReactionUpdatedEvent {
                channel_id: Some("chan-text-1".into()),
                conversation_id: None,
                message_id: "rt-msg-1".into(),
                reactions: vec![MessageReactionDto {
                    emoji: "👍".into(),
                    count: 2,
                    reacted_by_me: false,
                }],
            },
        ))
        .await;
    assert_eq!(
        controller.snapshot().channel_messages["chan-text-1"][0].reactions[0].count,
        2
    );

    controller
        .apply_realtime_event(RealtimeEvent::ChannelMessageDeleted(
            ChannelMessageDeletedEvent {
                channel_id: "chan-text-1".into(),
                message_id: "rt-msg-1".into(),
            },
        ))
        .await;
    assert!(controller.snapshot().channel_messages["chan-text-1"].is_empty());

    // Music state update triggers audio.play_music_stream.
    controller
        .apply_realtime_event(RealtimeEvent::MusicStateUpdated(MusicRoomStateDto {
            channel_id: "games".into(),
            revision: 2,
            status: MusicStatus::Playing,
            current_track: Some(MusicTrackDto {
                id: "track-1".into(),
                source: "youtube".into(),
                title: "Lofi".into(),
                channel_name: "Radio".into(),
                duration_sec: 180,
                thumbnail_url: "https://example.com/thumb.jpg".into(),
                requested_by: voxa_domain::MusicRequestedByDto {
                    id: "user-1".into(),
                    display_name: "Diego".into(),
                },
                added_at_ms: 1,
            }),
            queue: vec![],
            max_queue_size: MUSIC_QUEUE_MAX_SIZE,
            started_at_server_ms: None,
            paused_position_ms: None,
            server_now_ms: 1000,
            position_ms: 0,
            duration_ms: 180_000,
            stream_url: Some("https://stream.voxa.local/track-1.mp3".into()),
            stream_token_expires_at_ms: None,
            audio_mime_type: Some("audio/mpeg".into()),
            last_error: None,
        }))
        .await;
    assert_eq!(
        *audio.played_music_urls.lock().unwrap(),
        vec!["https://stream.voxa.local/track-1.mp3".to_string()]
    );

    // Soundpad event triggers audio.play_soundpad for active voice room.
    controller
        .apply_realtime_event(RealtimeEvent::SoundpadPlayed(SoundpadPlayedEvent {
            playback_id: "pb-1".into(),
            channel_id: "games".into(),
            sound: SoundpadSoundDto {
                id: "snd-1".into(),
                label: "Buzina".into(),
                emoji: Some("📣".into()),
                mime_type: "audio/mpeg".into(),
                size_bytes: 1024,
                duration_ms: 500,
                audio_url: "https://cdn.voxa.local/buzina.mp3".into(),
                owner_id: None,
                is_official: true,
                created_at: "2026-01-01T00:00:00Z".into(),
            },
            triggered_by: SoundpadTriggeredByDto {
                id: "user-1".into(),
                display_name: "Diego".into(),
            },
            triggered_at_ms: 1000,
        }))
        .await;
    assert_eq!(
        *audio.played_soundpad_urls.lock().unwrap(),
        vec!["https://cdn.voxa.local/buzina.mp3".to_string()]
    );

    // Ensure background worker processed subscription-delivered PresenceUpdate.
    tokio::time::sleep(std::time::Duration::from_millis(50)).await;
    assert_eq!(
        controller.snapshot().online_users.get("user-2"),
        Some(&PresenceStatus::Online)
    );

    // Ensure unused constant warning doesn't happen in test.
    let _ = SOUNDPAD_WS_EVENTS.played;

    controller.shutdown();
}

#[test]
fn version_comparison_uses_semver_ordering() {
    assert!(!is_version_older("1.0.0", "0.9.4"));
    assert!(!is_version_older("0.9.4", "0.9.4"));
    assert!(is_version_older("0.9.3", "0.9.4"));
    assert!(is_version_older("1.0.0", "1.1.0"));
    assert!(!is_version_older("v1.0.0", "v0.9.4"));
    assert!(is_version_older("1.0.0", "1.0.1-beta.1"));
}

#[tokio::test]
async fn check_client_version_does_not_flag_older_required_version() {
    let (controller, api, _rt, _storage, _audio) = setup_controller(None);
    *api.required_version.lock().unwrap() = Some("0.9.4".into());

    controller
        .handle_command(AppCommand::CheckClientVersion)
        .await;
    let state = controller.snapshot();
    assert!(!state.update_available);
    assert!(!state.update_blocking);

    *api.required_version.lock().unwrap() = Some("1.1.0".into());
    controller
        .handle_command(AppCommand::CheckClientVersion)
        .await;
    assert!(controller.snapshot().update_available);

    controller.shutdown();
}

#[tokio::test]
async fn upload_chat_media_sends_image_message_to_selected_channel() {
    let (controller, api, _rt, _storage, _audio) = setup_controller(None);
    controller
        .handle_command(AppCommand::SelectTextChannel("chan-text-1".into()))
        .await;

    controller
        .handle_command(AppCommand::UploadChatMedia {
            file_name: "foto.png".into(),
            mime_type: "image/png".into(),
            bytes: vec![1, 2, 3, 4],
        })
        .await;

    assert_eq!(
        *api.last_upload_purpose.lock().unwrap(),
        Some(MediaPurpose::Chat)
    );
    assert_eq!(
        *api.last_sent_attachment.lock().unwrap(),
        Some(MessageAttachmentInput::Image {
            media_key: "chat/photo-1.png".into(),
            label: Some("foto.png".into()),
            width: None,
            height: None,
        })
    );

    let state = controller.snapshot();
    let msgs = &state.channel_messages["chan-text-1"];
    assert_eq!(msgs.len(), 1);
    assert_eq!(
        msgs[0].attachment.as_ref().map(|a| a.url.as_str()),
        Some("https://cdn.voxa.local/chat/photo-1.png")
    );

    controller.shutdown();
}

#[tokio::test]
async fn select_section_loads_empty_tabs_when_authenticated() {
    let (controller, api, _rt, _storage, _audio) = setup_controller(None);
    controller
        .handle_command(AppCommand::Login {
            identifier: "diego".into(),
            password: test_fixture_secret(),
        })
        .await;

    let dms_before = api.list_dms_calls.load(Ordering::SeqCst);
    let feed_before = api.list_feed_calls.load(Ordering::SeqCst);
    let conn_before = api.list_connections_calls.load(Ordering::SeqCst);

    controller
        .handle_command(AppCommand::SelectSection(ActiveSection::DirectMessages))
        .await;
    controller
        .handle_command(AppCommand::SelectSection(ActiveSection::Feed))
        .await;
    controller
        .handle_command(AppCommand::SelectSection(ActiveSection::Connections))
        .await;

    assert_eq!(
        controller.snapshot().active_section,
        ActiveSection::Connections
    );
    assert_eq!(api.list_dms_calls.load(Ordering::SeqCst), dms_before + 1);
    assert_eq!(api.list_feed_calls.load(Ordering::SeqCst), feed_before + 1);
    assert_eq!(
        api.list_connections_calls.load(Ordering::SeqCst),
        conn_before + 1
    );

    controller.shutdown();
}

#[tokio::test]
async fn client_sync_music_plays_youtube_track_and_resumes_with_seek() {
    let (controller, _api, _realtime, _storage, audio) = setup_controller(None);

    controller
        .handle_command(AppCommand::JoinVoiceRoom("games".into()))
        .await;

    let track = MusicTrackDto {
        id: "dQw4w9WgXcQ".into(),
        source: "youtube".into(),
        title: "Never Gonna Give You Up".into(),
        channel_name: "Rick Astley".into(),
        duration_sec: 213,
        thumbnail_url: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg".into(),
        requested_by: voxa_domain::MusicRequestedByDto {
            id: "user-1".into(),
            display_name: "Diego".into(),
        },
        added_at_ms: 10_000,
    };

    // 1. Playing in client_sync mode (stream_url: None) derives start_position_ms from server clock.
    controller
        .apply_realtime_event(RealtimeEvent::MusicStateUpdated(MusicRoomStateDto {
            channel_id: "games".into(),
            revision: 1,
            status: MusicStatus::Playing,
            current_track: Some(track.clone()),
            queue: vec![],
            max_queue_size: MUSIC_QUEUE_MAX_SIZE,
            started_at_server_ms: Some(10_000),
            paused_position_ms: None,
            server_now_ms: 25_500,
            position_ms: 0,
            duration_ms: 213_000,
            stream_url: None,
            stream_token_expires_at_ms: None,
            audio_mime_type: None,
            last_error: None,
        }))
        .await;

    let yt_calls = audio.played_youtube_tracks.lock().unwrap().clone();
    assert_eq!(yt_calls.len(), 1);
    assert_eq!(yt_calls[0].0, "dQw4w9WgXcQ");
    assert_eq!(yt_calls[0].1, 15_500);
    assert!((yt_calls[0].2 - 0.7).abs() < 0.001);

    // 2. Paused pauses playback.
    controller
        .apply_realtime_event(RealtimeEvent::MusicStateUpdated(MusicRoomStateDto {
            channel_id: "games".into(),
            revision: 2,
            status: MusicStatus::Paused,
            current_track: Some(track.clone()),
            queue: vec![],
            max_queue_size: MUSIC_QUEUE_MAX_SIZE,
            started_at_server_ms: None,
            paused_position_ms: Some(42_000),
            server_now_ms: 52_000,
            position_ms: 42_000,
            duration_ms: 213_000,
            stream_url: None,
            stream_token_expires_at_ms: None,
            audio_mime_type: None,
            last_error: None,
        }))
        .await;
    assert!(audio.music_paused.load(Ordering::SeqCst));

    // 3. Resuming the same track calls resume_music + seek_music without redownloading.
    controller
        .apply_realtime_event(RealtimeEvent::MusicStateUpdated(MusicRoomStateDto {
            channel_id: "games".into(),
            revision: 3,
            status: MusicStatus::Playing,
            current_track: Some(track),
            queue: vec![],
            max_queue_size: MUSIC_QUEUE_MAX_SIZE,
            started_at_server_ms: Some(20_000),
            paused_position_ms: None,
            server_now_ms: 62_000,
            position_ms: 42_000,
            duration_ms: 213_000,
            stream_url: None,
            stream_token_expires_at_ms: None,
            audio_mime_type: None,
            last_error: None,
        }))
        .await;
    assert!(!audio.music_paused.load(Ordering::SeqCst));
    assert_eq!(audio.played_youtube_tracks.lock().unwrap().len(), 1);
    assert_eq!(*audio.seek_positions.lock().unwrap(), vec![42_000]);

    // 4. Idle stops playback.
    controller
        .apply_realtime_event(RealtimeEvent::MusicStateUpdated(MusicRoomStateDto {
            channel_id: "games".into(),
            revision: 4,
            status: MusicStatus::Idle,
            current_track: None,
            queue: vec![],
            max_queue_size: MUSIC_QUEUE_MAX_SIZE,
            started_at_server_ms: None,
            paused_position_ms: None,
            server_now_ms: 70_000,
            position_ms: 0,
            duration_ms: 0,
            stream_url: None,
            stream_token_expires_at_ms: None,
            audio_mime_type: None,
            last_error: None,
        }))
        .await;
    assert!(audio.music_stopped.load(Ordering::SeqCst));

    controller.shutdown();
}

#[tokio::test]
async fn set_noise_suppression_updates_audio_engine_and_persists_preference() {
    let (controller, _api, _rt, storage, audio) = setup_controller(None);

    controller.handle_command(AppCommand::Bootstrap).await;
    assert_eq!(
        *audio.noise_mode.lock().unwrap(),
        NoiseSuppressionMode::Strong
    );

    controller
        .handle_command(AppCommand::SetNoiseSuppression(
            NoiseSuppressionMode::Standard,
        ))
        .await;
    assert_eq!(
        *audio.noise_mode.lock().unwrap(),
        NoiseSuppressionMode::Standard
    );
    assert_eq!(
        controller.snapshot().preferences.noise_suppression_mode,
        NoiseSuppressionMode::Standard
    );
    assert_eq!(
        storage
            .load_preferences()
            .await
            .unwrap()
            .noise_suppression_mode,
        NoiseSuppressionMode::Standard
    );

    controller
        .handle_command(AppCommand::SetNoiseSuppression(NoiseSuppressionMode::Off))
        .await;
    assert_eq!(*audio.noise_mode.lock().unwrap(), NoiseSuppressionMode::Off);

    controller.shutdown();
}

#[tokio::test]
async fn voice_signals_forward_to_audio_engine_and_peer_changes_sync_mesh() {
    let (controller, _api, realtime, _storage, audio) = setup_controller(None);

    controller
        .handle_command(AppCommand::Login {
            identifier: "diego".into(),
            password: test_fixture_secret(),
        })
        .await;
    controller
        .handle_command(AppCommand::JoinVoiceRoom("sala-geral".into()))
        .await;

    assert!(audio.voice_session_active.load(Ordering::SeqCst));

    // Peer joins -> sync_voice_peers receives remote user ID.
    controller
        .apply_realtime_event(RealtimeEvent::VoicePeerJoined(VoicePeerJoinedEvent {
            channel_id: "sala-geral".into(),
            participant: VoiceParticipantDto {
                user_id: "user-2".into(),
                username: "gustavo".into(),
                display_name: "Gustavo".into(),
                avatar_url: None,
                muted: false,
                deafened: false,
                speaking: false,
                screen_sharing: false,
                joined_at: "2026-01-01T00:00:01Z".into(),
            },
        }))
        .await;
    assert_eq!(
        audio.synced_peers.lock().unwrap().last(),
        Some(&vec!["user-2".to_string()])
    );

    // Incoming Offer, Answer, ICE Candidate are forwarded to AudioEnginePort.
    let offer_sdp = RtcSessionDescriptionDto {
        sdp_type: RtcSessionDescriptionType::Offer,
        sdp: Some("v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\n".into()),
    };
    controller
        .apply_realtime_event(RealtimeEvent::VoiceSignal(VoiceSignalPayload::Offer(
            VoiceSignalOfferEvent {
                channel_id: "sala-geral".into(),
                from_user_id: "user-2".into(),
                sdp: offer_sdp.clone(),
                reason: VoiceSignalReason::Initial,
            },
        )))
        .await;
    assert_eq!(audio.received_offers.lock().unwrap().len(), 1);
    assert_eq!(audio.received_offers.lock().unwrap()[0].0, "user-2");

    let answer_sdp = RtcSessionDescriptionDto {
        sdp_type: RtcSessionDescriptionType::Answer,
        sdp: Some("v=0\r\no=- 2 2 IN IP4 127.0.0.1\r\n".into()),
    };
    controller
        .apply_realtime_event(RealtimeEvent::VoiceSignal(VoiceSignalPayload::Answer(
            VoiceSignalAnswerEvent {
                channel_id: "sala-geral".into(),
                from_user_id: "user-2".into(),
                sdp: answer_sdp,
            },
        )))
        .await;
    assert_eq!(audio.received_answers.lock().unwrap().len(), 1);

    let ice = RtcIceCandidateDto {
        candidate: Some("candidate:1 1 UDP 2122252543 127.0.0.1 50000 typ host".into()),
        sdp_mid: Some("0".into()),
        sdp_m_line_index: Some(0),
        username_fragment: None,
    };
    controller
        .apply_realtime_event(RealtimeEvent::VoiceSignal(
            VoiceSignalPayload::IceCandidate(VoiceSignalIceCandidateEvent {
                channel_id: "sala-geral".into(),
                from_user_id: "user-2".into(),
                candidate: ice,
            }),
        ))
        .await;
    assert_eq!(audio.received_ice_candidates.lock().unwrap().len(), 1);

    // Outgoing signal emitted via VoiceSignalSender reaches RealtimePort.
    if let Some(cb) = audio.signal_sender.lock().unwrap().clone() {
        cb(OutgoingVoiceSignal::Offer {
            channel_id: "sala-geral".into(),
            target_user_id: "user-2".into(),
            sdp: offer_sdp,
            reason: VoiceSignalReason::Initial,
        });
    }
    tokio::time::sleep(std::time::Duration::from_millis(30)).await;
    assert!(realtime
        .emitted_events()
        .iter()
        .any(|(ev, _)| ev == VOICE_WS_EVENTS.signal_offer));

    // Peer leaves -> sync_voice_peers becomes empty.
    controller
        .apply_realtime_event(RealtimeEvent::VoicePeerLeft(VoicePeerLeftEvent {
            channel_id: "sala-geral".into(),
            user_id: "user-2".into(),
            reason: voxa_domain::VoiceLeaveReason::Left,
        }))
        .await;
    assert_eq!(audio.synced_peers.lock().unwrap().last(), Some(&Vec::new()));

    // Leaving room stops voice session.
    controller.handle_command(AppCommand::LeaveVoiceRoom).await;
    assert!(!audio.voice_session_active.load(Ordering::SeqCst));

    controller.shutdown();
}

#[tokio::test]
async fn channel_and_dm_messages_are_ordered_chronologically_ascending() {
    let (controller, api, _rt, _storage, _audio) = setup_controller(None);

    // API returns newest-first (DESC), just like the NestJS backend.
    *api.channel_history_items.lock().unwrap() = vec![
        MessageDto {
            id: "m3".into(),
            channel_id: "chan-text-1".into(),
            author: sample_public_user(),
            content: "terceira".into(),
            attachment: None,
            created_at: "2026-01-01T00:03:00Z".into(),
            edited_at: None,
            reactions: vec![],
        },
        MessageDto {
            id: "m1".into(),
            channel_id: "chan-text-1".into(),
            author: sample_public_user(),
            content: "primeira".into(),
            attachment: None,
            created_at: "2026-01-01T00:01:00Z".into(),
            edited_at: None,
            reactions: vec![],
        },
        MessageDto {
            id: "m2".into(),
            channel_id: "chan-text-1".into(),
            author: sample_public_user(),
            content: "segunda".into(),
            attachment: None,
            created_at: "2026-01-01T00:02:00Z".into(),
            edited_at: None,
            reactions: vec![],
        },
    ];

    controller
        .handle_command(AppCommand::SelectTextChannel("chan-text-1".into()))
        .await;

    // Live Socket.IO message arrives after REST load.
    controller
        .apply_realtime_event(RealtimeEvent::ChannelMessageNew(ChannelMessageNewEvent {
            message: MessageDto {
                id: "m4".into(),
                channel_id: "chan-text-1".into(),
                author: sample_public_user(),
                content: "quarta".into(),
                attachment: None,
                created_at: "2026-01-01T00:04:00Z".into(),
                edited_at: None,
                reactions: vec![],
            },
            client_temp_id: None,
        }))
        .await;

    let ch_ids: Vec<String> = controller.snapshot().channel_messages["chan-text-1"]
        .iter()
        .map(|m| m.id.clone())
        .collect();
    assert_eq!(ch_ids, vec!["m1", "m2", "m3", "m4"]);

    // DM history also comes DESC from REST and must be sorted ASC.
    *api.dm_history_items.lock().unwrap() = vec![
        DirectMessageDto {
            id: "d2".into(),
            conversation_id: "dm-conv-1".into(),
            sender: sample_public_user(),
            content: "depois".into(),
            attachment: None,
            created_at: "2026-01-01T10:05:00Z".into(),
            edited_at: None,
            reactions: vec![],
        },
        DirectMessageDto {
            id: "d1".into(),
            conversation_id: "dm-conv-1".into(),
            sender: sample_public_user(),
            content: "antes".into(),
            attachment: None,
            created_at: "2026-01-01T10:01:00Z".into(),
            edited_at: None,
            reactions: vec![],
        },
    ];

    controller
        .handle_command(AppCommand::SelectDmUser("user-2".into()))
        .await;

    let dm_ids: Vec<String> = controller.snapshot().dm_messages["dm-conv-1"]
        .iter()
        .map(|m| m.id.clone())
        .collect();
    assert_eq!(dm_ids, vec!["d1", "d2"]);

    controller.shutdown();
}

#[tokio::test]
async fn voice_session_replaced_and_self_peer_left_stop_music_and_clear_state() {
    let (controller, _api, _rt, _storage, audio) = setup_controller(None);

    controller
        .handle_command(AppCommand::Login {
            identifier: "diego".into(),
            password: test_fixture_secret(),
        })
        .await;
    controller
        .handle_command(AppCommand::JoinVoiceRoom("sala-geral".into()))
        .await;

    let music_playing = MusicRoomStateDto {
        channel_id: "sala-geral".into(),
        revision: 1,
        status: MusicStatus::Playing,
        current_track: Some(MusicTrackDto {
            id: "b-PhvPKgWjY".into(),
            source: "youtube".into(),
            title: "Maquina do Tempo".into(),
            channel_name: "Matue".into(),
            duration_sec: 220,
            thumbnail_url: "https://i.ytimg.com/vi/b-PhvPKgWjY/hqdefault.jpg".into(),
            requested_by: voxa_domain::MusicRequestedByDto {
                id: "user-1".into(),
                display_name: "Diego".into(),
            },
            added_at_ms: 1_000,
        }),
        queue: vec![],
        max_queue_size: MUSIC_QUEUE_MAX_SIZE,
        started_at_server_ms: Some(1_000),
        paused_position_ms: None,
        server_now_ms: 5_000,
        position_ms: 4_000,
        duration_ms: 220_000,
        stream_url: None,
        stream_token_expires_at_ms: None,
        audio_mime_type: None,
        last_error: None,
    };

    controller
        .apply_realtime_event(RealtimeEvent::MusicStateUpdated(music_playing.clone()))
        .await;
    assert!(controller.snapshot().music_state.is_some());
    assert_eq!(audio.played_youtube_tracks.lock().unwrap().len(), 1);

    // 1. VoiceSessionReplaced (user joined voice on Web/another client) must stop music & voice.
    audio.music_stopped.store(false, Ordering::SeqCst);
    controller
        .apply_realtime_event(RealtimeEvent::VoiceSessionReplaced(
            voxa_domain::VoiceSessionReplacedEvent {
                previous_channel_id: "sala-geral".into(),
                new_channel_id: "games".into(),
            },
        ))
        .await;

    assert!(audio.music_stopped.load(Ordering::SeqCst));
    assert!(!audio.voice_session_active.load(Ordering::SeqCst));
    assert!(controller.snapshot().music_state.is_none());
    assert!(controller.snapshot().active_voice_channel_id.is_none());

    // 2. Self VoicePeerLeft must also stop music & voice.
    controller
        .handle_command(AppCommand::JoinVoiceRoom("sala-geral".into()))
        .await;
    controller
        .apply_realtime_event(RealtimeEvent::MusicStateUpdated(music_playing))
        .await;
    assert!(controller.snapshot().music_state.is_some());

    audio.music_stopped.store(false, Ordering::SeqCst);
    controller
        .apply_realtime_event(RealtimeEvent::VoicePeerLeft(VoicePeerLeftEvent {
            channel_id: "sala-geral".into(),
            user_id: "user-1".into(),
            reason: voxa_domain::VoiceLeaveReason::Replaced,
        }))
        .await;

    assert!(audio.music_stopped.load(Ordering::SeqCst));
    assert!(!audio.voice_session_active.load(Ordering::SeqCst));
    assert!(controller.snapshot().music_state.is_none());
    assert!(controller.snapshot().active_voice_channel_id.is_none());

    controller.shutdown();
}
