use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::de::DeserializeOwned;
use tokio::sync::{mpsc, watch, Notify};
use tracing::{debug, warn};
use voxa_domain::{
    AppPreferences, AudioEnginePort, ChannelDto, ChannelType, ConnectionRequestDto,
    CreateChannelRequest, CreateFeedPostRequest, CreateGroupRequest, DirectMessageDto,
    DomainResult, EditMessageRequest, FeedScope, GroupSummaryDto, JoinGroupRequest, LoginRequest,
    MediaPurpose, MessageAttachmentInput, MessageDto, MusicActionAck, MusicChannelPayload,
    MusicQueueAddAck, MusicQueueAddPayload, MusicQueueRemoveAck, MusicQueueRemovePayload,
    MusicRoomStateDto, MusicStatus, NoiseSuppressionMode, OutgoingVoiceSignal, RealtimeEvent,
    RealtimePort, RealtimeSubscriptionId, RegisterRequest, SendMessageRequest, SoundpadPlayPayload,
    StoragePort, StoredSession, ToggleReactionRequest, UpdateChannelRequest, UpdateGroupRequest,
    UpdateProfileRequest, VoiceChannelPayload, VoiceJoinAck, VoiceJoinPayload, VoiceRoomStateDto,
    VoiceSignalAnswerPayload, VoiceSignalIceCandidatePayload, VoiceSignalOfferPayload,
    VoiceSignalPayload, VoiceSignalSender, VoiceStateUpdatePayload, VoxaApiPort, WsAck,
    MESSAGING_WS_EVENTS, MUSIC_WS_EVENTS, SOUNDPAD_WS_EVENTS, VOICE_MAX_PARTICIPANTS,
    VOICE_WS_EVENTS,
};

use crate::commands::AppCommand;
use crate::state::{ActiveSection, AppState};

/// Periodic heartbeat interval while connected to a voice room.
pub const VOICE_HEARTBEAT_INTERVAL: Duration = Duration::from_secs(15);

#[derive(Debug, Default, Clone, PartialEq, Eq)]
struct MusicPlaybackTracker {
    track_id: Option<String>,
    stream_url: Option<String>,
    last_applied_status: Option<MusicStatus>,
}

struct ControllerInner {
    api: Arc<dyn VoxaApiPort>,
    realtime: Arc<dyn RealtimePort>,
    storage: Arc<dyn StoragePort>,
    audio: Arc<dyn AudioEnginePort>,
    state_tx: watch::Sender<AppState>,
    state_rx: watch::Receiver<AppState>,
    cmd_tx: mpsc::UnboundedSender<AppCommand>,
    realtime_sub_id: Mutex<Option<RealtimeSubscriptionId>>,
    music_tracker: Mutex<MusicPlaybackTracker>,
    music_generation: AtomicU64,
    shutdown_notify: Arc<Notify>,
}

/// Application controller orchestrating use cases, realtime events, voice heartbeat,
/// and non-blocking `AppState` snapshots for the `egui` UI.
#[derive(Clone)]
pub struct VoxaAppController {
    inner: Arc<ControllerInner>,
}

impl VoxaAppController {
    /// Creates a new controller, subscribes to realtime events, and spawns the background
    /// command/event/heartbeat loop on the current Tokio runtime.
    pub fn new(
        api: Arc<dyn VoxaApiPort>,
        realtime: Arc<dyn RealtimePort>,
        storage: Arc<dyn StoragePort>,
        audio: Arc<dyn AudioEnginePort>,
    ) -> Self {
        let (state_tx, state_rx) = watch::channel(AppState::new());
        let (cmd_tx, cmd_rx) = mpsc::unbounded_channel();
        let (rt_tx, rt_rx) = mpsc::unbounded_channel();
        let shutdown_notify = Arc::new(Notify::new());

        let rt_sender = rt_tx.clone();
        let sub_id = realtime.subscribe(Arc::new(move |event| {
            let _ = rt_sender.send(event);
        }));

        let inner = Arc::new(ControllerInner {
            api,
            realtime,
            storage,
            audio,
            state_tx,
            state_rx,
            cmd_tx,
            realtime_sub_id: Mutex::new(Some(sub_id)),
            music_tracker: Mutex::new(MusicPlaybackTracker::default()),
            music_generation: AtomicU64::new(0),
            shutdown_notify,
        });

        let controller = Self { inner };
        controller.spawn_worker(cmd_rx, rt_rx);
        controller
    }

    /// Returns a cloned snapshot of the latest `AppState` without blocking on I/O.
    pub fn snapshot(&self) -> AppState {
        self.inner.state_rx.borrow().clone()
    }

    /// Returns a watch receiver for observing state updates.
    pub fn subscribe_state(&self) -> watch::Receiver<AppState> {
        self.inner.state_rx.clone()
    }

    /// Returns a lightweight clone of the command sender channel.
    pub fn command_sender(&self) -> mpsc::UnboundedSender<AppCommand> {
        self.inner.cmd_tx.clone()
    }

    /// Enqueues a command for asynchronous execution without blocking the UI thread.
    pub fn dispatch(&self, command: AppCommand) {
        if let Err(err) = self.inner.cmd_tx.send(command) {
            warn!("Failed to dispatch AppCommand: {err}");
        }
    }

    /// Stops the background worker loop and unsubscribes from realtime events.
    pub fn shutdown(&self) {
        if let Ok(mut guard) = self.inner.realtime_sub_id.lock() {
            if let Some(sub_id) = guard.take() {
                self.inner.realtime.unsubscribe(sub_id);
            }
        }
        self.inner.music_generation.fetch_add(1, Ordering::SeqCst);
        let _ = self.inner.audio.stop_music();
        let audio = Arc::clone(&self.inner.audio);
        if let Ok(handle) = tokio::runtime::Handle::try_current() {
            handle.spawn(async move {
                let _ = audio.stop_voice_session().await;
            });
        }
        self.inner.shutdown_notify.notify_waiters();
    }

    fn spawn_worker(
        &self,
        mut cmd_rx: mpsc::UnboundedReceiver<AppCommand>,
        mut rt_rx: mpsc::UnboundedReceiver<RealtimeEvent>,
    ) {
        let controller = self.clone();
        let shutdown = self.inner.shutdown_notify.clone();

        tokio::spawn(async move {
            let mut heartbeat = tokio::time::interval(VOICE_HEARTBEAT_INTERVAL);
            heartbeat.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
            // Consume initial immediate tick.
            heartbeat.tick().await;

            loop {
                tokio::select! {
                    _ = shutdown.notified() => {
                        debug!("VoxaAppController worker shutting down");
                        break;
                    }
                    maybe_cmd = cmd_rx.recv() => {
                        match maybe_cmd {
                            Some(cmd) => controller.handle_command(cmd).await,
                            None => break,
                        }
                    }
                    maybe_event = rt_rx.recv() => {
                        match maybe_event {
                            Some(event) => controller.apply_realtime_event(event).await,
                            None => break,
                        }
                    }
                    _ = heartbeat.tick() => {
                        controller.send_voice_heartbeat().await;
                    }
                }
            }
        });
    }

    fn update_state(&self, f: impl FnOnce(&mut AppState)) {
        self.inner.state_tx.send_modify(f);
    }

    fn set_error(&self, message: impl Into<String>) {
        let msg = message.into();
        self.update_state(|state| {
            state.error_banner = Some(msg);
        });
    }

    fn clear_error(&self) {
        self.update_state(|state| {
            state.error_banner = None;
        });
    }

    fn set_status(&self, message: Option<String>) {
        self.update_state(|state| {
            state.status_banner = message;
        });
    }

    fn preferences(&self) -> AppPreferences {
        self.inner.state_rx.borrow().preferences.clone()
    }

    async fn save_preferences(&self, prefs: &AppPreferences) {
        if let Err(err) = self.inner.storage.save_preferences(prefs).await {
            warn!("Failed to persist preferences: {err}");
        }
    }

    /// Sends a heartbeat if currently joined to a voice room.
    pub async fn send_voice_heartbeat(&self) {
        let channel_id = self.inner.state_rx.borrow().active_voice_channel_id.clone();
        let Some(channel_id) = channel_id else {
            return;
        };
        if !self.inner.realtime.is_connected() {
            return;
        }
        let payload = serde_json::to_value(VoiceChannelPayload { channel_id })
            .unwrap_or(serde_json::Value::Null);
        if let Err(err) = self
            .inner
            .realtime
            .emit(VOICE_WS_EVENTS.heartbeat, payload)
            .await
        {
            debug!("Voice heartbeat failed: {err}");
        }
    }

    /// Executes a single `AppCommand` immediately (also directly callable from unit tests).
    pub async fn handle_command(&self, command: AppCommand) {
        match command {
            AppCommand::Bootstrap => self.cmd_bootstrap().await,
            AppCommand::Login {
                identifier,
                password,
            } => self.cmd_login(identifier, password).await,
            AppCommand::Register {
                invite_code,
                username,
                display_name,
                email,
                password,
            } => {
                self.cmd_register(invite_code, username, display_name, email, password)
                    .await
            }
            AppCommand::Logout => self.cmd_logout().await,
            AppCommand::UpdateProfile {
                display_name,
                avatar_url,
                bio,
            } => self.cmd_update_profile(display_name, avatar_url, bio).await,
            AppCommand::UploadAvatar {
                file_name,
                mime_type,
                bytes,
            } => self.cmd_upload_avatar(file_name, mime_type, bytes).await,
            AppCommand::SelectSection(section) => self.cmd_select_section(section).await,
            AppCommand::LoadGroups => self.cmd_load_groups().await,
            AppCommand::SelectGroup(group_id) => self.cmd_select_group(group_id).await,
            AppCommand::CreateGroup { name, description } => {
                self.cmd_create_group(name, description).await
            }
            AppCommand::JoinGroupByInvite { invite_code } => self.cmd_join_group(invite_code).await,
            AppCommand::UpdateGroup {
                group_id,
                name,
                description,
                avatar_media_key,
            } => {
                self.cmd_update_group(group_id, name, description, avatar_media_key)
                    .await
            }
            AppCommand::RegenerateInvite { group_id } => self.cmd_regenerate_invite(group_id).await,
            AppCommand::CreateChannel {
                group_id,
                name,
                channel_type,
            } => self.cmd_create_channel(group_id, name, channel_type).await,
            AppCommand::UpdateChannel {
                group_id,
                channel_id,
                name,
            } => self.cmd_update_channel(group_id, channel_id, name).await,
            AppCommand::DeleteChannel {
                group_id: _,
                channel_id: _,
            } => {
                self.set_error("Exclusao de canal ainda nao esta disponivel no cliente desktop.");
            }
            AppCommand::KickMember {
                group_id,
                member_id,
            } => self.cmd_kick_member(group_id, member_id).await,
            AppCommand::RestrictMember {
                group_id,
                member_id,
                restricted,
            } => {
                self.cmd_restrict_member(group_id, member_id, restricted)
                    .await
            }
            AppCommand::SelectTextChannel(channel_id) => {
                self.cmd_select_text_channel(channel_id).await
            }
            AppCommand::SendChannelMessage {
                channel_id,
                content,
                attachment,
            } => {
                self.cmd_send_channel_message(channel_id, content, attachment)
                    .await
            }
            AppCommand::EditChannelMessage {
                channel_id,
                message_id,
                content,
            } => {
                self.cmd_edit_channel_message(channel_id, message_id, content)
                    .await
            }
            AppCommand::DeleteChannelMessage {
                channel_id,
                message_id,
            } => {
                self.cmd_delete_channel_message(channel_id, message_id)
                    .await
            }
            AppCommand::ToggleChannelReaction {
                channel_id,
                message_id,
                emoji,
            } => {
                self.cmd_toggle_channel_reaction(channel_id, message_id, emoji)
                    .await
            }
            AppCommand::UploadChatMedia {
                file_name,
                mime_type,
                bytes,
            } => {
                self.cmd_upload_chat_media(file_name, mime_type, bytes)
                    .await
            }
            AppCommand::SearchGifs { query, limit } => self.cmd_search_gifs(query, limit).await,
            AppCommand::LoadStickers => self.cmd_load_stickers().await,
            AppCommand::LoadDirectMessages => self.cmd_load_direct_messages().await,
            AppCommand::SelectDmUser(user_id) => self.cmd_select_dm_user(user_id).await,
            AppCommand::SendDmMessage {
                conversation_id,
                content,
                attachment,
            } => {
                self.cmd_send_dm_message(conversation_id, content, attachment)
                    .await
            }
            AppCommand::EditDmMessage {
                conversation_id,
                message_id,
                content,
            } => {
                self.cmd_edit_dm_message(conversation_id, message_id, content)
                    .await
            }
            AppCommand::DeleteDmMessage {
                conversation_id,
                message_id,
            } => {
                self.cmd_delete_dm_message(conversation_id, message_id)
                    .await
            }
            AppCommand::ToggleDmReaction {
                conversation_id,
                message_id,
                emoji,
            } => {
                self.cmd_toggle_dm_reaction(conversation_id, message_id, emoji)
                    .await
            }
            AppCommand::LoadConnections => self.cmd_load_connections().await,
            AppCommand::SendConnectionRequest { target_user_id } => {
                self.cmd_send_connection_request(target_user_id).await
            }
            AppCommand::RespondConnectionRequest {
                connection_id,
                accept,
            } => {
                self.cmd_respond_connection_request(connection_id, accept)
                    .await
            }
            AppCommand::SearchUsers { query } => self.cmd_search_users(query).await,
            AppCommand::JoinVoiceRoom(channel_id) => self.cmd_join_voice_room(channel_id).await,
            AppCommand::LeaveVoiceRoom => self.cmd_leave_voice_room().await,
            AppCommand::ToggleMute => self.cmd_toggle_mute().await,
            AppCommand::ToggleDeafen => self.cmd_toggle_deafen().await,
            AppCommand::SetNoiseSuppression(mode) => self.cmd_set_noise_suppression(mode).await,
            AppCommand::SelectInputDevice(device_id) => {
                self.cmd_select_input_device(device_id).await
            }
            AppCommand::SelectOutputDevice(device_id) => {
                self.cmd_select_output_device(device_id).await
            }
            AppCommand::SetParticipantVolume { user_id, volume } => {
                self.cmd_set_participant_volume(user_id, volume).await
            }
            AppCommand::SearchMusic { channel_id, query } => {
                self.cmd_search_music(channel_id, query).await
            }
            AppCommand::AddMusicToQueue {
                channel_id,
                track_id,
                url,
            } => self.cmd_add_music_to_queue(channel_id, track_id, url).await,
            AppCommand::MusicPlayPause => self.cmd_music_play_pause().await,
            AppCommand::MusicSkip => self.cmd_music_skip().await,
            AppCommand::MusicStop => self.cmd_music_stop().await,
            AppCommand::MusicRemoveTrack { track_id } => {
                self.cmd_music_remove_track(track_id).await
            }
            AppCommand::SetMusicVolume(volume) => self.cmd_set_music_volume(volume).await,
            AppCommand::LoadSoundpad => self.cmd_load_soundpad().await,
            AppCommand::PlaySoundpad { sound_id } => self.cmd_play_soundpad(sound_id).await,
            AppCommand::LoadFeed { scope } => self.cmd_load_feed(scope).await,
            AppCommand::CreateFeedPost {
                content,
                media_key,
                link_url,
            } => {
                self.cmd_create_feed_post(content, media_key, link_url)
                    .await
            }
            AppCommand::ToggleDarkMode => self.cmd_toggle_dark_mode().await,
            AppCommand::UpdateServerUrls {
                api_base_url,
                ws_base_url,
            } => self.cmd_update_server_urls(api_base_url, ws_base_url).await,
            AppCommand::DismissError => self.clear_error(),
            AppCommand::CheckClientVersion => self.cmd_check_client_version().await,
        }
    }

    // --- Lifecycle & Auth ---

    async fn cmd_bootstrap(&self) {
        let prefs = match self.inner.storage.load_preferences().await {
            Ok(p) => p,
            Err(err) => {
                warn!("Failed to load preferences, using defaults: {err}");
                AppPreferences::default()
            }
        };

        self.inner.api.set_base_url(prefs.api_base_url.clone());
        let input_devices = self.inner.audio.list_input_devices().unwrap_or_default();
        let output_devices = self.inner.audio.list_output_devices().unwrap_or_default();
        let _ = self
            .inner
            .audio
            .set_output_device(prefs.output_device_id.clone());
        let _ = self
            .inner
            .audio
            .set_input_device(prefs.input_device_id.clone());
        let _ = self.inner.audio.set_music_volume(prefs.music_volume);
        let _ = self.inner.audio.set_muted(prefs.muted);
        let _ = self.inner.audio.set_deafened(prefs.deafened);
        let _ = self
            .inner
            .audio
            .set_noise_suppression(prefs.noise_suppression_mode);

        self.update_state(|state| {
            state.muted = prefs.muted;
            state.deafened = prefs.deafened;
            state.preferences = prefs.clone();
            state.input_devices = input_devices;
            state.output_devices = output_devices;
        });

        self.cmd_check_client_version().await;

        let stored = match self.inner.storage.load_session().await {
            Ok(s) => s,
            Err(err) => {
                warn!("Failed to load session: {err}");
                None
            }
        };

        if let Some(session) = stored {
            self.inner
                .api
                .set_access_token(Some(session.access_token.clone()));
            match self.inner.api.get_me().await {
                Ok(user) => {
                    self.complete_authentication(session.access_token, user, &prefs.ws_base_url)
                        .await;
                }
                Err(err) => {
                    if err.is_unauthorized() {
                        let _ = self.inner.storage.clear_session().await;
                        self.inner.api.set_access_token(None);
                    } else {
                        self.set_error(err.to_string());
                    }
                }
            }
        }
    }

    async fn cmd_login(&self, identifier: String, password: String) {
        self.update_state(|state| {
            state.auth_loading = true;
            state.auth_error = None;
        });

        match self
            .inner
            .api
            .login(LoginRequest {
                identifier,
                password,
            })
            .await
        {
            Ok(resp) => {
                let ws_url = self.preferences().ws_base_url;
                self.complete_authentication(resp.access_token, resp.user, &ws_url)
                    .await;
            }
            Err(err) => {
                self.update_state(|state| {
                    state.auth_loading = false;
                    state.auth_error = Some(err.to_string());
                });
            }
        }
    }

    async fn cmd_register(
        &self,
        invite_code: String,
        username: String,
        display_name: String,
        email: String,
        password: String,
    ) {
        self.update_state(|state| {
            state.auth_loading = true;
            state.auth_error = None;
        });

        match self
            .inner
            .api
            .register(RegisterRequest {
                invite_code,
                username,
                display_name,
                email,
                password,
            })
            .await
        {
            Ok(resp) => {
                let ws_url = self.preferences().ws_base_url;
                self.complete_authentication(resp.access_token, resp.user, &ws_url)
                    .await;
            }
            Err(err) => {
                self.update_state(|state| {
                    state.auth_loading = false;
                    state.auth_error = Some(err.to_string());
                });
            }
        }
    }

    async fn complete_authentication(
        &self,
        access_token: String,
        user: voxa_domain::UserDto,
        ws_url: &str,
    ) {
        self.inner.api.set_access_token(Some(access_token.clone()));
        let session = StoredSession {
            access_token: access_token.clone(),
            user: user.clone(),
        };
        if let Err(err) = self.inner.storage.save_session(&session).await {
            warn!("Failed to persist session: {err}");
        }

        self.update_state(|state| {
            state.current_user = Some(user);
            state.access_token = Some(access_token.clone());
            state.is_authenticated = true;
            state.auth_loading = false;
            state.auth_error = None;
        });

        match self.inner.realtime.connect(&access_token, ws_url).await {
            Ok(()) => {
                self.update_state(|state| {
                    state.realtime_connected = true;
                    state.status_banner = None;
                });
            }
            Err(err) => {
                warn!("Realtime connection failed: {err}");
                self.update_state(|state| {
                    state.realtime_connected = false;
                    state.status_banner = Some(format!("Offline realtime: {err}"));
                });
            }
        }

        self.cmd_load_groups().await;
        self.cmd_load_connections().await;
        self.cmd_load_direct_messages().await;
        self.cmd_load_soundpad().await;
        self.cmd_load_feed(FeedScope::Following).await;
    }

    async fn cmd_logout(&self) {
        if self
            .inner
            .state_rx
            .borrow()
            .active_voice_channel_id
            .is_some()
        {
            self.cmd_leave_voice_room().await;
        }
        let _ = self.inner.api.logout().await;
        let _ = self.inner.realtime.disconnect().await;
        let _ = self.inner.storage.clear_session().await;
        let _ = self.inner.audio.stop_voice_session().await;
        self.stop_and_reset_music();
        self.inner.api.set_access_token(None);
        self.update_state(|state| state.clear_session());
    }

    async fn cmd_update_profile(
        &self,
        display_name: Option<String>,
        avatar_url: Option<String>,
        bio: Option<String>,
    ) {
        let req = UpdateProfileRequest {
            display_name,
            avatar_url,
            bio,
        };
        match self.inner.api.update_profile(req).await {
            Ok(user) => {
                let token = self.inner.state_rx.borrow().access_token.clone();
                if let Some(access_token) = token {
                    let _ = self
                        .inner
                        .storage
                        .save_session(&StoredSession {
                            access_token,
                            user: user.clone(),
                        })
                        .await;
                }
                self.update_state(|state| {
                    state.current_user = Some(user);
                    state.status_banner = Some("Perfil atualizado.".to_string());
                });
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    async fn cmd_upload_avatar(&self, file_name: String, mime_type: String, bytes: Vec<u8>) {
        match self
            .inner
            .api
            .upload_media(file_name, mime_type, bytes, MediaPurpose::Avatar)
            .await
        {
            Ok(uploaded) => {
                self.cmd_update_profile(None, Some(uploaded.url), None)
                    .await;
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    // --- Spaces / Groups ---

    async fn cmd_load_groups(&self) {
        match self.inner.api.list_groups().await {
            Ok(groups) => {
                let first_id = self
                    .inner
                    .state_rx
                    .borrow()
                    .selected_group_id
                    .clone()
                    .or_else(|| groups.first().map(|g| g.id.clone()));
                self.update_state(|state| {
                    state.groups = groups;
                });
                if let Some(group_id) = first_id {
                    self.cmd_select_group(group_id).await;
                }
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    async fn cmd_select_group(&self, group_id: String) {
        self.update_state(|state| {
            state.selected_group_id = Some(group_id.clone());
        });

        let details = match self.inner.api.get_group_details(&group_id).await {
            Ok(d) => Some(d),
            Err(err) => {
                self.set_error(err.to_string());
                None
            }
        };

        let members = self
            .inner
            .api
            .list_group_members(&group_id)
            .await
            .unwrap_or_default();

        let channels = if let Some(ref d) = details {
            if !d.channels.is_empty() {
                d.channels.clone()
            } else {
                self.inner
                    .api
                    .list_channels(&group_id)
                    .await
                    .unwrap_or_default()
            }
        } else {
            self.inner
                .api
                .list_channels(&group_id)
                .await
                .unwrap_or_default()
        };

        let first_text_channel = channels
            .iter()
            .find(|c| c.channel_type == ChannelType::Text)
            .map(|c| c.id.clone());

        self.update_state(|state| {
            state.group_details = details;
            state.group_members = members;
            state.channels = channels;
        });

        if let Some(channel_id) = first_text_channel {
            self.cmd_select_text_channel(channel_id).await;
        }
    }

    async fn cmd_create_group(&self, name: String, description: Option<String>) {
        match self
            .inner
            .api
            .create_group(CreateGroupRequest { name, description })
            .await
        {
            Ok(details) => {
                let summary: GroupSummaryDto = details.clone().into();
                let group_id = details.id.clone();
                self.update_state(|state| {
                    state.groups.push(summary);
                    state.selected_group_id = Some(group_id.clone());
                    state.group_details = Some(details.clone());
                    state.channels = details.channels.clone();
                });
                self.cmd_select_group(group_id).await;
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    async fn cmd_join_group(&self, invite_code: String) {
        match self
            .inner
            .api
            .join_group(JoinGroupRequest { invite_code })
            .await
        {
            Ok(details) => {
                let summary: GroupSummaryDto = details.clone().into();
                let group_id = details.id.clone();
                self.update_state(|state| {
                    if !state.groups.iter().any(|g| g.id == summary.id) {
                        state.groups.push(summary);
                    }
                    state.selected_group_id = Some(group_id.clone());
                });
                self.cmd_select_group(group_id).await;
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    async fn cmd_update_group(
        &self,
        group_id: String,
        name: Option<String>,
        description: Option<String>,
        avatar_media_key: Option<String>,
    ) {
        match self
            .inner
            .api
            .update_group(
                &group_id,
                UpdateGroupRequest {
                    name,
                    description,
                    avatar_media_key,
                },
            )
            .await
        {
            Ok(details) => {
                let summary: GroupSummaryDto = details.clone().into();
                self.update_state(|state| {
                    upsert_group(&mut state.groups, summary);
                    if state.selected_group_id.as_deref() == Some(group_id.as_str()) {
                        state.group_details = Some(details);
                    }
                });
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    async fn cmd_regenerate_invite(&self, group_id: String) {
        match self.inner.api.regenerate_group_invite(&group_id).await {
            Ok(resp) => {
                self.update_state(|state| {
                    if let Some(group) = state.groups.iter_mut().find(|g| g.id == group_id) {
                        group.invite_code = resp.invite_code.clone();
                    }
                    if let Some(ref mut details) = state.group_details {
                        if details.id == group_id {
                            details.invite_code = resp.invite_code;
                        }
                    }
                });
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    async fn cmd_create_channel(&self, group_id: String, name: String, channel_type: ChannelType) {
        match self
            .inner
            .api
            .create_channel(&group_id, CreateChannelRequest { name, channel_type })
            .await
        {
            Ok(channel) => {
                self.update_state(|state| {
                    if state.selected_group_id.as_deref() == Some(group_id.as_str()) {
                        upsert_channel(&mut state.channels, channel.clone());
                    }
                    if let Some(ref mut details) = state.group_details {
                        if details.id == group_id {
                            upsert_channel(&mut details.channels, channel);
                        }
                    }
                });
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    async fn cmd_update_channel(&self, group_id: String, channel_id: String, name: String) {
        match self
            .inner
            .api
            .update_channel(&group_id, &channel_id, UpdateChannelRequest { name })
            .await
        {
            Ok(channel) => {
                self.update_state(|state| {
                    upsert_channel(&mut state.channels, channel.clone());
                    if let Some(ref mut details) = state.group_details {
                        if details.id == group_id {
                            upsert_channel(&mut details.channels, channel);
                        }
                    }
                });
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    async fn cmd_kick_member(&self, group_id: String, member_id: String) {
        match self
            .inner
            .api
            .remove_group_member(&group_id, &member_id)
            .await
        {
            Ok(()) => {
                self.update_state(|state| {
                    state.group_members.retain(|m| m.user.id != member_id);
                });
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    async fn cmd_restrict_member(&self, group_id: String, member_id: String, restricted: bool) {
        match self
            .inner
            .api
            .update_member_restriction(&group_id, &member_id, restricted)
            .await
        {
            Ok(()) => {
                self.update_state(|state| {
                    if let Some(member) = state
                        .group_members
                        .iter_mut()
                        .find(|m| m.user.id == member_id)
                    {
                        member.restricted = restricted;
                    }
                });
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    // --- Channel Messaging ---

    async fn cmd_select_text_channel(&self, channel_id: String) {
        let previous = self
            .inner
            .state_rx
            .borrow()
            .selected_text_channel_id
            .clone();

        if self.inner.realtime.is_connected() {
            if let Some(prev_id) = previous.filter(|id| id != &channel_id) {
                let _ = self
                    .inner
                    .realtime
                    .emit(
                        MESSAGING_WS_EVENTS.channel_unsubscribe,
                        serde_json::json!({ "channelId": prev_id }),
                    )
                    .await;
            }
            let _ = self
                .inner
                .realtime
                .emit(
                    MESSAGING_WS_EVENTS.channel_subscribe,
                    serde_json::json!({ "channelId": channel_id }),
                )
                .await;
        }

        self.update_state(|state| {
            state.selected_text_channel_id = Some(channel_id.clone());
        });

        match self
            .inner
            .api
            .list_channel_messages(&channel_id, None, Some(50))
            .await
        {
            Ok(mut page) => {
                sort_channel_messages(&mut page.items);
                self.update_state(|state| {
                    state.channel_messages.insert(channel_id, page.items);
                });
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    async fn cmd_send_channel_message(
        &self,
        channel_id: String,
        content: String,
        attachment: Option<voxa_domain::MessageAttachmentInput>,
    ) {
        match self
            .inner
            .api
            .send_channel_message(
                &channel_id,
                SendMessageRequest {
                    content,
                    attachment,
                },
            )
            .await
        {
            Ok(message) => {
                self.update_state(|state| {
                    let list = state.channel_messages.entry(channel_id).or_default();
                    upsert_channel_message(list, message);
                });
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    async fn cmd_edit_channel_message(
        &self,
        channel_id: String,
        message_id: String,
        content: String,
    ) {
        match self
            .inner
            .api
            .edit_channel_message(&channel_id, &message_id, EditMessageRequest { content })
            .await
        {
            Ok(message) => {
                self.update_state(|state| {
                    let list = state.channel_messages.entry(channel_id).or_default();
                    upsert_channel_message(list, message);
                });
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    async fn cmd_delete_channel_message(&self, channel_id: String, message_id: String) {
        match self
            .inner
            .api
            .delete_channel_message(&channel_id, &message_id)
            .await
        {
            Ok(()) => {
                self.update_state(|state| {
                    if let Some(list) = state.channel_messages.get_mut(&channel_id) {
                        list.retain(|m| m.id != message_id);
                    }
                });
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    async fn cmd_toggle_channel_reaction(
        &self,
        channel_id: String,
        message_id: String,
        emoji: String,
    ) {
        match self
            .inner
            .api
            .toggle_channel_reaction(&channel_id, &message_id, ToggleReactionRequest { emoji })
            .await
        {
            Ok(resp) => {
                self.update_state(|state| {
                    if let Some(list) = state.channel_messages.get_mut(&channel_id) {
                        if let Some(msg) = list.iter_mut().find(|m| m.id == resp.message_id) {
                            msg.reactions = resp.reactions;
                        }
                    }
                });
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    async fn cmd_select_section(&self, section: ActiveSection) {
        let should_load = {
            let state = self.inner.state_rx.borrow();
            if !state.is_authenticated {
                false
            } else {
                match section {
                    ActiveSection::Spaces => state.groups.is_empty(),
                    ActiveSection::DirectMessages => state.dm_conversations.is_empty(),
                    ActiveSection::Feed => state.feed_posts.is_empty(),
                    ActiveSection::Connections => {
                        state.connections.connected.is_empty()
                            && state.connections.incoming_pending.is_empty()
                            && state.connections.outgoing_pending.is_empty()
                    }
                    ActiveSection::Profile | ActiveSection::Settings => false,
                }
            }
        };

        self.update_state(|state| state.active_section = section);

        if should_load {
            match section {
                ActiveSection::Spaces => self.cmd_load_groups().await,
                ActiveSection::DirectMessages => self.cmd_load_direct_messages().await,
                ActiveSection::Feed => self.cmd_load_feed(FeedScope::Following).await,
                ActiveSection::Connections => self.cmd_load_connections().await,
                ActiveSection::Profile | ActiveSection::Settings => {}
            }
        }
    }

    async fn cmd_upload_chat_media(&self, file_name: String, mime_type: String, bytes: Vec<u8>) {
        let label = file_name.clone();
        match self
            .inner
            .api
            .upload_media(file_name, mime_type, bytes, MediaPurpose::Chat)
            .await
        {
            Ok(uploaded) => {
                let channel_id = self
                    .inner
                    .state_rx
                    .borrow()
                    .selected_text_channel_id
                    .clone();
                if let Some(channel_id) = channel_id {
                    self.cmd_send_channel_message(
                        channel_id,
                        String::new(),
                        Some(MessageAttachmentInput::Image {
                            media_key: uploaded.media_key.clone(),
                            label: Some(label),
                            width: None,
                            height: None,
                        }),
                    )
                    .await;
                    self.set_status(Some(format!("Imagem enviada: {}", uploaded.media_key)));
                } else {
                    self.set_status(Some(format!("Midia enviada: {}", uploaded.media_key)));
                }
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    async fn cmd_search_gifs(&self, query: String, limit: Option<u32>) {
        match self.inner.api.search_gifs(&query, limit).await {
            Ok(resp) => {
                self.update_state(|state| {
                    state.gif_results = resp.items;
                });
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    async fn cmd_load_stickers(&self) {
        match self.inner.api.list_stickers(None).await {
            Ok(resp) => {
                self.update_state(|state| {
                    state.sticker_packs = resp.packs;
                });
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    // --- Direct Messages ---

    async fn cmd_load_direct_messages(&self) {
        match self.inner.api.list_direct_conversations().await {
            Ok(conversations) => {
                self.update_state(|state| {
                    state.dm_conversations = conversations;
                });
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    async fn cmd_select_dm_user(&self, user_id: String) {
        self.update_state(|state| {
            state.selected_dm_user_id = Some(user_id.clone());
        });

        let conversation = match self.inner.api.open_direct_conversation(&user_id).await {
            Ok(conv) => conv,
            Err(err) => {
                self.set_error(err.to_string());
                return;
            }
        };

        let conv_id = conversation.id.clone();
        self.update_state(|state| {
            if let Some(existing) = state.dm_conversations.iter_mut().find(|c| c.id == conv_id) {
                *existing = conversation;
            } else {
                state.dm_conversations.insert(0, conversation);
            }
        });

        match self
            .inner
            .api
            .list_direct_messages(&conv_id, None, Some(50))
            .await
        {
            Ok(mut page) => {
                sort_direct_messages(&mut page.items);
                self.update_state(|state| {
                    state.dm_messages.insert(conv_id, page.items);
                });
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    async fn cmd_send_dm_message(
        &self,
        conversation_id: String,
        content: String,
        attachment: Option<voxa_domain::MessageAttachmentInput>,
    ) {
        match self
            .inner
            .api
            .send_direct_message(
                &conversation_id,
                SendMessageRequest {
                    content,
                    attachment,
                },
            )
            .await
        {
            Ok(message) => {
                self.update_state(|state| {
                    let list = state.dm_messages.entry(conversation_id).or_default();
                    upsert_direct_message(list, message);
                });
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    async fn cmd_edit_dm_message(
        &self,
        conversation_id: String,
        message_id: String,
        content: String,
    ) {
        match self
            .inner
            .api
            .edit_direct_message(
                &conversation_id,
                &message_id,
                EditMessageRequest { content },
            )
            .await
        {
            Ok(message) => {
                self.update_state(|state| {
                    let list = state.dm_messages.entry(conversation_id).or_default();
                    upsert_direct_message(list, message);
                });
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    async fn cmd_delete_dm_message(&self, conversation_id: String, message_id: String) {
        match self
            .inner
            .api
            .delete_direct_message(&conversation_id, &message_id)
            .await
        {
            Ok(()) => {
                self.update_state(|state| {
                    if let Some(list) = state.dm_messages.get_mut(&conversation_id) {
                        list.retain(|m| m.id != message_id);
                    }
                });
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    async fn cmd_toggle_dm_reaction(
        &self,
        conversation_id: String,
        message_id: String,
        emoji: String,
    ) {
        match self
            .inner
            .api
            .toggle_direct_reaction(
                &conversation_id,
                &message_id,
                ToggleReactionRequest { emoji },
            )
            .await
        {
            Ok(resp) => {
                self.update_state(|state| {
                    if let Some(list) = state.dm_messages.get_mut(&conversation_id) {
                        if let Some(msg) = list.iter_mut().find(|m| m.id == resp.message_id) {
                            msg.reactions = resp.reactions;
                        }
                    }
                });
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    // --- Connections ---

    async fn cmd_load_connections(&self) {
        match self.inner.api.list_connections().await {
            Ok(connections) => {
                self.update_state(|state| {
                    state.connections = connections;
                });
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    async fn cmd_send_connection_request(&self, target_user_id: String) {
        match self
            .inner
            .api
            .request_connection(ConnectionRequestDto { target_user_id })
            .await
        {
            Ok(_) => self.cmd_load_connections().await,
            Err(err) => self.set_error(err.to_string()),
        }
    }

    async fn cmd_respond_connection_request(&self, connection_id: String, accept: bool) {
        let result = if accept {
            self.inner.api.accept_connection(&connection_id).await
        } else {
            self.inner.api.decline_connection(&connection_id).await
        };
        match result {
            Ok(_) => self.cmd_load_connections().await,
            Err(err) => self.set_error(err.to_string()),
        }
    }

    async fn cmd_search_users(&self, query: String) {
        match self.inner.api.search_users(&query, Some(20)).await {
            Ok(items) => {
                self.update_state(|state| {
                    state.user_search_results = items;
                });
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    // --- Voice ---

    async fn cmd_join_voice_room(&self, channel_id: String) {
        let (prev_channel_id, muted, deafened, current_user_id) = {
            let state = self.inner.state_rx.borrow();
            (
                state.active_voice_channel_id.clone(),
                state.muted,
                state.deafened,
                state.current_user.as_ref().map(|u| u.id.clone()),
            )
        };

        if prev_channel_id.as_deref() == Some(channel_id.as_str()) {
            return;
        }

        // Always leave the previous voice room cleanly before joining a different one.
        if let Some(prev_id) = prev_channel_id {
            self.leave_voice_room_internal(&prev_id, current_user_id.as_deref())
                .await;
        }

        let payload = serde_json::to_value(VoiceJoinPayload {
            channel_id: channel_id.clone(),
            muted: Some(muted),
            deafened: Some(deafened),
        })
        .unwrap_or(serde_json::Value::Null);

        match self
            .inner
            .realtime
            .emit_with_ack(VOICE_WS_EVENTS.join, payload)
            .await
        {
            Ok(raw_ack) => match decode_ws_ack::<VoiceJoinAck>(raw_ack) {
                Ok(join_ack) => {
                    let room_channel_id = join_ack.room.channel_id.clone();
                    let local_uid = current_user_id.clone().unwrap_or_default();
                    let remote_peer_ids: Vec<String> = join_ack
                        .room
                        .participants
                        .iter()
                        .map(|p| p.user_id.clone())
                        .filter(|id| id != &local_uid)
                        .collect();
                    let ice_servers = if !join_ack.ice_servers.is_empty() {
                        join_ack.ice_servers
                    } else {
                        self.inner
                            .api
                            .get_voice_ice_config()
                            .await
                            .map(|cfg| cfg.ice_servers)
                            .unwrap_or_default()
                    };

                    self.update_state(|state| {
                        state
                            .voice_rooms
                            .insert(room_channel_id.clone(), join_ack.room);
                        state.active_voice_channel_id = Some(room_channel_id.clone());
                        state.voice_error = None;
                    });

                    let rt_for_signals = Arc::clone(&self.inner.realtime);
                    let on_signal: VoiceSignalSender = Arc::new(move |signal| {
                        let rt = Arc::clone(&rt_for_signals);
                        tokio::spawn(async move {
                            let (event_name, payload) = match signal {
                                OutgoingVoiceSignal::Offer {
                                    channel_id,
                                    target_user_id,
                                    sdp,
                                    reason,
                                } => (
                                    VOICE_WS_EVENTS.signal_offer,
                                    serde_json::to_value(VoiceSignalOfferPayload {
                                        channel_id,
                                        target_user_id,
                                        sdp,
                                        reason,
                                    }),
                                ),
                                OutgoingVoiceSignal::Answer {
                                    channel_id,
                                    target_user_id,
                                    sdp,
                                } => (
                                    VOICE_WS_EVENTS.signal_answer,
                                    serde_json::to_value(VoiceSignalAnswerPayload {
                                        channel_id,
                                        target_user_id,
                                        sdp,
                                    }),
                                ),
                                OutgoingVoiceSignal::IceCandidate {
                                    channel_id,
                                    target_user_id,
                                    candidate,
                                } => (
                                    VOICE_WS_EVENTS.signal_ice_candidate,
                                    serde_json::to_value(VoiceSignalIceCandidatePayload {
                                        channel_id,
                                        target_user_id,
                                        candidate,
                                    }),
                                ),
                            };
                            if let Ok(json_val) = payload {
                                if let Err(err) = rt.emit(event_name, json_val).await {
                                    debug!("Failed to emit {event_name}: {err}");
                                }
                            }
                        });
                    });

                    if let Err(err) = self
                        .inner
                        .audio
                        .start_voice_session(room_channel_id, local_uid, ice_servers, on_signal)
                        .await
                    {
                        self.update_state(|state| {
                            state.voice_error = Some(err.to_string());
                        });
                    } else if let Err(err) =
                        self.inner.audio.sync_voice_peers(remote_peer_ids).await
                    {
                        debug!("Failed to sync initial voice peers: {err}");
                    }

                    if let Ok(music) = self.inner.api.get_music_room_state(&channel_id).await {
                        self.apply_music_state(music).await;
                    }
                }
                Err(err) => {
                    self.update_state(|state| {
                        state.voice_error = Some(err.to_string());
                    });
                }
            },
            Err(err) => {
                self.update_state(|state| {
                    state.voice_error = Some(err.to_string());
                });
            }
        }
    }

    async fn cmd_leave_voice_room(&self) {
        let (active_channel_id, current_user_id) = {
            let state = self.inner.state_rx.borrow();
            (
                state.active_voice_channel_id.clone(),
                state.current_user.as_ref().map(|u| u.id.clone()),
            )
        };
        if let Some(channel_id) = active_channel_id {
            self.leave_voice_room_internal(&channel_id, current_user_id.as_deref())
                .await;
        }
        self.stop_and_reset_music();
    }

    async fn leave_voice_room_internal(&self, channel_id: &str, current_user_id: Option<&str>) {
        self.stop_and_reset_music();
        let _ = self.inner.audio.stop_voice_session().await;

        let payload = serde_json::to_value(VoiceChannelPayload {
            channel_id: channel_id.to_string(),
        })
        .unwrap_or(serde_json::Value::Null);

        let _ = self
            .inner
            .realtime
            .emit(VOICE_WS_EVENTS.leave, payload)
            .await;

        self.update_state(|state| {
            if let Some(user_id) = current_user_id {
                if let Some(room) = state.voice_rooms.get_mut(channel_id) {
                    room.participants.retain(|p| p.user_id != user_id);
                }
            }
            if state.active_voice_channel_id.as_deref() == Some(channel_id) {
                state.active_voice_channel_id = None;
            }
            state.voice_error = None;
        });
    }

    async fn cmd_toggle_mute(&self) {
        let (muted, deafened, channel_id) = {
            let state = self.inner.state_rx.borrow();
            (
                !state.muted,
                state.deafened,
                state.active_voice_channel_id.clone(),
            )
        };
        let _ = self.inner.audio.set_muted(muted);
        let mut prefs = self.preferences();
        prefs.muted = muted;
        self.save_preferences(&prefs).await;
        self.update_state(|state| {
            state.muted = muted;
            state.preferences.muted = muted;
        });
        if let Some(channel_id) = channel_id {
            self.emit_voice_state_update(channel_id, muted, deafened)
                .await;
        }
    }

    async fn cmd_toggle_deafen(&self) {
        let (deafened, muted, channel_id) = {
            let state = self.inner.state_rx.borrow();
            let next_deafened = !state.deafened;
            let next_muted = if next_deafened { true } else { state.muted };
            (
                next_deafened,
                next_muted,
                state.active_voice_channel_id.clone(),
            )
        };
        let _ = self.inner.audio.set_deafened(deafened);
        let _ = self.inner.audio.set_muted(muted);
        let mut prefs = self.preferences();
        prefs.deafened = deafened;
        prefs.muted = muted;
        self.save_preferences(&prefs).await;
        self.update_state(|state| {
            state.deafened = deafened;
            state.muted = muted;
            state.preferences.deafened = deafened;
            state.preferences.muted = muted;
        });
        if let Some(channel_id) = channel_id {
            self.emit_voice_state_update(channel_id, muted, deafened)
                .await;
        }
    }

    async fn emit_voice_state_update(&self, channel_id: String, muted: bool, deafened: bool) {
        let payload = serde_json::to_value(VoiceStateUpdatePayload {
            channel_id,
            muted: Some(muted),
            deafened: Some(deafened),
            speaking: None,
        })
        .unwrap_or(serde_json::Value::Null);
        let _ = self
            .inner
            .realtime
            .emit(VOICE_WS_EVENTS.state_update, payload)
            .await;
    }

    async fn cmd_set_noise_suppression(&self, mode: NoiseSuppressionMode) {
        if let Err(err) = self.inner.audio.set_noise_suppression(mode) {
            self.update_state(|state| state.voice_error = Some(err.to_string()));
            return;
        }
        let mut prefs = self.preferences();
        prefs.noise_suppression_mode = mode;
        self.save_preferences(&prefs).await;
        self.update_state(|state| {
            state.preferences.noise_suppression_mode = mode;
        });
    }

    async fn cmd_select_input_device(&self, device_id: Option<String>) {
        if let Err(err) = self.inner.audio.set_input_device(device_id.clone()) {
            self.update_state(|state| state.voice_error = Some(err.to_string()));
            return;
        }
        let mut prefs = self.preferences();
        prefs.input_device_id = device_id.clone();
        self.save_preferences(&prefs).await;
        self.update_state(|state| {
            state.preferences.input_device_id = device_id;
        });
    }

    async fn cmd_select_output_device(&self, device_id: Option<String>) {
        if let Err(err) = self.inner.audio.set_output_device(device_id.clone()) {
            self.update_state(|state| state.voice_error = Some(err.to_string()));
            return;
        }
        let mut prefs = self.preferences();
        prefs.output_device_id = device_id.clone();
        self.save_preferences(&prefs).await;
        self.update_state(|state| {
            state.preferences.output_device_id = device_id;
        });
    }

    async fn cmd_set_participant_volume(&self, user_id: String, volume: f32) {
        let clamped = volume.clamp(0.0, 2.0);
        let _ = self.inner.audio.set_participant_volume(&user_id, clamped);
        let mut prefs = self.preferences();
        prefs.participant_volumes.insert(user_id.clone(), clamped);
        self.save_preferences(&prefs).await;
        self.update_state(|state| {
            state
                .preferences
                .participant_volumes
                .insert(user_id, clamped);
        });
    }

    // --- Music ---

    async fn cmd_search_music(&self, channel_id: String, query: String) {
        self.update_state(|state| {
            state.music_loading = true;
            state.music_error = None;
        });
        match self.inner.api.search_music(&channel_id, &query).await {
            Ok(resp) => {
                self.update_state(|state| {
                    state.music_search_results = resp.results;
                    state.music_loading = false;
                });
            }
            Err(err) => {
                self.update_state(|state| {
                    state.music_loading = false;
                    state.music_error = Some(err.to_string());
                });
            }
        }
    }

    async fn cmd_add_music_to_queue(
        &self,
        channel_id: String,
        track_id: Option<String>,
        url: Option<String>,
    ) {
        let payload = serde_json::to_value(MusicQueueAddPayload {
            channel_id,
            track_id,
            url,
        })
        .unwrap_or(serde_json::Value::Null);
        match self
            .inner
            .realtime
            .emit_with_ack(MUSIC_WS_EVENTS.queue_add, payload)
            .await
        {
            Ok(raw) => match decode_ws_ack::<MusicQueueAddAck>(raw) {
                Ok(ack) => self.apply_music_state(ack.state).await,
                Err(err) => self.update_state(|state| state.music_error = Some(err.to_string())),
            },
            Err(err) => self.update_state(|state| state.music_error = Some(err.to_string())),
        }
    }

    async fn cmd_music_play_pause(&self) {
        let (channel_id, status) = {
            let state = self.inner.state_rx.borrow();
            (
                state.active_voice_channel_id.clone(),
                state.music_state.as_ref().map(|m| m.status),
            )
        };
        let Some(channel_id) = channel_id else {
            return;
        };
        let event = match status {
            Some(MusicStatus::Playing) => MUSIC_WS_EVENTS.playback_pause,
            _ => MUSIC_WS_EVENTS.playback_resume,
        };
        self.emit_music_channel_action(event, channel_id).await;
    }

    async fn cmd_music_skip(&self) {
        let Some(channel_id) = self.inner.state_rx.borrow().active_voice_channel_id.clone() else {
            return;
        };
        self.emit_music_channel_action(MUSIC_WS_EVENTS.playback_skip, channel_id)
            .await;
    }

    async fn cmd_music_stop(&self) {
        let Some(channel_id) = self.inner.state_rx.borrow().active_voice_channel_id.clone() else {
            return;
        };
        self.emit_music_channel_action(MUSIC_WS_EVENTS.playback_stop, channel_id)
            .await;
    }

    async fn cmd_music_remove_track(&self, track_id: String) {
        let Some(channel_id) = self.inner.state_rx.borrow().active_voice_channel_id.clone() else {
            return;
        };
        let payload = serde_json::to_value(MusicQueueRemovePayload {
            channel_id,
            track_id,
        })
        .unwrap_or(serde_json::Value::Null);
        match self
            .inner
            .realtime
            .emit_with_ack(MUSIC_WS_EVENTS.queue_remove, payload)
            .await
        {
            Ok(raw) => match decode_ws_ack::<MusicQueueRemoveAck>(raw) {
                Ok(ack) => self.apply_music_state(ack.state).await,
                Err(err) => self.update_state(|state| state.music_error = Some(err.to_string())),
            },
            Err(err) => self.update_state(|state| state.music_error = Some(err.to_string())),
        }
    }

    async fn emit_music_channel_action(&self, event: &str, channel_id: String) {
        let payload = serde_json::to_value(MusicChannelPayload { channel_id })
            .unwrap_or(serde_json::Value::Null);
        match self.inner.realtime.emit_with_ack(event, payload).await {
            Ok(raw) => match decode_ws_ack::<MusicActionAck>(raw) {
                Ok(ack) => self.apply_music_state(ack.state).await,
                Err(err) => self.update_state(|state| state.music_error = Some(err.to_string())),
            },
            Err(err) => self.update_state(|state| state.music_error = Some(err.to_string())),
        }
    }

    async fn cmd_set_music_volume(&self, volume: f32) {
        let clamped = volume.clamp(0.0, 1.0);
        let _ = self.inner.audio.set_music_volume(clamped);
        let mut prefs = self.preferences();
        prefs.music_volume = clamped;
        self.save_preferences(&prefs).await;
        self.update_state(|state| {
            state.preferences.music_volume = clamped;
        });
    }

    fn stop_and_reset_music(&self) {
        self.inner.music_generation.fetch_add(1, Ordering::SeqCst);
        let _ = self.inner.audio.stop_music();
        if let Ok(mut guard) = self.inner.music_tracker.lock() {
            *guard = MusicPlaybackTracker::default();
        }
        self.update_state(|state| {
            state.music_state = None;
        });
    }

    async fn apply_music_state(&self, room_state: MusicRoomStateDto) {
        let active_voice = self.inner.state_rx.borrow().active_voice_channel_id.clone();
        if active_voice.as_deref() != Some(room_state.channel_id.as_str()) {
            if active_voice.is_none() {
                self.stop_and_reset_music();
            }
            return;
        }

        let sync_snapshot = room_state.clone();
        self.update_state(|state| {
            state.music_state = Some(room_state);
            state.music_error = None;
        });

        self.sync_music_audio_from_state(&sync_snapshot).await;
    }

    async fn sync_music_audio_from_state(&self, room_state: &MusicRoomStateDto) {
        let volume = self.preferences().music_volume;
        let status = room_state.status;

        match status {
            MusicStatus::Playing => {
                let Some(track) = room_state.current_track.as_ref() else {
                    self.inner.music_generation.fetch_add(1, Ordering::SeqCst);
                    let _ = self.inner.audio.stop_music();
                    if let Ok(mut guard) = self.inner.music_tracker.lock() {
                        *guard = MusicPlaybackTracker::default();
                    }
                    return;
                };

                let target_ms = if room_state.position_ms > 0 {
                    room_state.position_ms
                } else if let Some(started_at) = room_state.started_at_server_ms {
                    room_state.server_now_ms.saturating_sub(started_at)
                } else {
                    0
                };

                let tracker_snapshot = self
                    .inner
                    .music_tracker
                    .lock()
                    .map(|g| g.clone())
                    .unwrap_or_default();

                if let Some(url) = room_state.stream_url.as_deref() {
                    let same_stream = tracker_snapshot.track_id.as_deref()
                        == Some(track.id.as_str())
                        && tracker_snapshot.stream_url.as_deref() == Some(url);
                    let was_active = matches!(
                        tracker_snapshot.last_applied_status,
                        Some(MusicStatus::Playing) | Some(MusicStatus::Paused)
                    );

                    if !same_stream || !was_active {
                        let gen_before = self.inner.music_generation.load(Ordering::SeqCst);
                        let res = self.inner.audio.play_music_stream(url, volume).await;
                        let still_active = self.inner.music_generation.load(Ordering::SeqCst)
                            == gen_before
                            && self
                                .inner
                                .state_rx
                                .borrow()
                                .active_voice_channel_id
                                .as_deref()
                                == Some(room_state.channel_id.as_str());
                        if !still_active {
                            let _ = self.inner.audio.stop_music();
                            return;
                        }
                        if let Err(err) = res {
                            self.update_state(|state| {
                                state.music_error = Some(err.to_string());
                            });
                        } else if let Ok(mut guard) = self.inner.music_tracker.lock() {
                            guard.track_id = Some(track.id.clone());
                            guard.stream_url = Some(url.to_string());
                            guard.last_applied_status = Some(MusicStatus::Playing);
                        }
                    } else if tracker_snapshot.last_applied_status == Some(MusicStatus::Paused) {
                        let _ = self.inner.audio.resume_music();
                        if let Ok(mut guard) = self.inner.music_tracker.lock() {
                            guard.last_applied_status = Some(MusicStatus::Playing);
                        }
                    }
                } else {
                    let same_track = tracker_snapshot.track_id.as_deref()
                        == Some(track.id.as_str())
                        && tracker_snapshot.stream_url.is_none();
                    let was_active = matches!(
                        tracker_snapshot.last_applied_status,
                        Some(MusicStatus::Playing) | Some(MusicStatus::Paused)
                    );

                    if !same_track || !was_active {
                        let gen_before = self.inner.music_generation.load(Ordering::SeqCst);
                        let res = self
                            .inner
                            .audio
                            .play_youtube_track(track.id.clone(), target_ms, volume)
                            .await;
                        let still_active = self.inner.music_generation.load(Ordering::SeqCst)
                            == gen_before
                            && self
                                .inner
                                .state_rx
                                .borrow()
                                .active_voice_channel_id
                                .as_deref()
                                == Some(room_state.channel_id.as_str());
                        if !still_active {
                            let _ = self.inner.audio.stop_music();
                            return;
                        }
                        if let Err(err) = res {
                            self.update_state(|state| {
                                state.music_error = Some(err.to_string());
                            });
                        } else if let Ok(mut guard) = self.inner.music_tracker.lock() {
                            guard.track_id = Some(track.id.clone());
                            guard.stream_url = None;
                            guard.last_applied_status = Some(MusicStatus::Playing);
                        }
                    } else if tracker_snapshot.last_applied_status == Some(MusicStatus::Paused) {
                        let _ = self.inner.audio.resume_music();
                        let _ = self.inner.audio.seek_music(target_ms).await;
                        if let Ok(mut guard) = self.inner.music_tracker.lock() {
                            guard.last_applied_status = Some(MusicStatus::Playing);
                        }
                    }
                }
            }
            MusicStatus::Paused => {
                let _ = self.inner.audio.pause_music();
                if let Ok(mut guard) = self.inner.music_tracker.lock() {
                    guard.last_applied_status = Some(MusicStatus::Paused);
                }
            }
            MusicStatus::Idle => {
                self.inner.music_generation.fetch_add(1, Ordering::SeqCst);
                let _ = self.inner.audio.stop_music();
                if let Ok(mut guard) = self.inner.music_tracker.lock() {
                    *guard = MusicPlaybackTracker::default();
                }
            }
            MusicStatus::Loading => {
                if let Ok(mut guard) = self.inner.music_tracker.lock() {
                    guard.last_applied_status = Some(MusicStatus::Loading);
                }
            }
        }
    }

    // --- Soundpad ---

    async fn cmd_load_soundpad(&self) {
        match self.inner.api.list_soundpad_sounds(None).await {
            Ok(resp) => {
                self.update_state(|state| {
                    state.soundpad_sounds = resp.items;
                });
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    async fn cmd_play_soundpad(&self, sound_id: String) {
        let Some(channel_id) = self.inner.state_rx.borrow().active_voice_channel_id.clone() else {
            self.set_error("Entre em uma sala de voz para tocar sons no soundpad.");
            return;
        };
        let payload = serde_json::to_value(SoundpadPlayPayload {
            channel_id,
            sound_id,
        })
        .unwrap_or(serde_json::Value::Null);
        if let Err(err) = self
            .inner
            .realtime
            .emit(SOUNDPAD_WS_EVENTS.play, payload)
            .await
        {
            self.set_error(err.to_string());
        }
    }

    // --- Feed ---

    async fn cmd_load_feed(&self, scope: FeedScope) {
        match self.inner.api.list_feed_posts(scope, None, Some(20)).await {
            Ok(page) => {
                self.update_state(|state| {
                    state.feed_posts = page.items;
                });
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    async fn cmd_create_feed_post(
        &self,
        content: Option<String>,
        media_key: Option<String>,
        link_url: Option<String>,
    ) {
        match self
            .inner
            .api
            .create_feed_post(CreateFeedPostRequest {
                content,
                media_key,
                link_url,
            })
            .await
        {
            Ok(post) => {
                self.update_state(|state| {
                    state.feed_posts.insert(0, post);
                });
            }
            Err(err) => self.set_error(err.to_string()),
        }
    }

    // --- Settings & Version ---

    async fn cmd_toggle_dark_mode(&self) {
        let mut prefs = self.preferences();
        prefs.dark_mode = !prefs.dark_mode;
        self.save_preferences(&prefs).await;
        self.update_state(|state| {
            state.preferences.dark_mode = prefs.dark_mode;
        });
    }

    async fn cmd_update_server_urls(&self, api_base_url: String, ws_base_url: String) {
        let mut prefs = self.preferences();
        prefs.api_base_url = api_base_url.clone();
        prefs.ws_base_url = ws_base_url.clone();
        self.inner.api.set_base_url(api_base_url.clone());
        self.save_preferences(&prefs).await;
        self.update_state(|state| {
            state.preferences.api_base_url = api_base_url;
            state.preferences.ws_base_url = ws_base_url;
            state.status_banner = Some("URLs do servidor atualizadas.".to_string());
        });
    }

    async fn cmd_check_client_version(&self) {
        if let Ok(info) = self.inner.api.get_client_version().await {
            let current = env!("CARGO_PKG_VERSION");
            let update_available = info
                .required_version
                .as_deref()
                .is_some_and(|req| !req.is_empty() && is_version_older(current, req));
            let update_blocking = update_available && info.blocking;
            self.update_state(|state| {
                state.client_version_info = Some(info);
                state.update_available = update_available;
                state.update_blocking = update_blocking;
            });
        }
    }

    // --- Realtime event reducer ---

    /// Applies an incoming `RealtimeEvent` directly to `AppState` and triggers audio side effects.
    pub async fn apply_realtime_event(&self, event: RealtimeEvent) {
        match event {
            RealtimeEvent::Connected => {
                self.update_state(|state| {
                    state.realtime_connected = true;
                    state.status_banner = None;
                });
            }
            RealtimeEvent::Disconnected { reason } => {
                self.update_state(|state| {
                    state.realtime_connected = false;
                    state.status_banner =
                        reason.or_else(|| Some("Conexao realtime perdida.".to_string()));
                });
            }
            RealtimeEvent::PresenceUpdate(ev) => {
                let status = ev.status();
                self.update_state(|state| {
                    state.online_users.insert(ev.user_id, status);
                });
            }
            RealtimeEvent::ConnectionUpdated(_) => {
                if self.inner.state_rx.borrow().is_authenticated {
                    self.cmd_load_connections().await;
                }
            }
            RealtimeEvent::ChannelMessageNew(ev) => {
                let channel_id = ev.message.channel_id.clone();
                self.update_state(|state| {
                    let list = state.channel_messages.entry(channel_id).or_default();
                    upsert_channel_message(list, ev.message);
                });
            }
            RealtimeEvent::ChannelMessageNotify(ev) => {
                let channel_id = ev.channel_id;
                self.update_state(|state| {
                    let list = state.channel_messages.entry(channel_id).or_default();
                    upsert_channel_message(list, ev.message);
                });
            }
            RealtimeEvent::ChannelMessageUpdated(ev) => {
                let channel_id = ev.message.channel_id.clone();
                self.update_state(|state| {
                    let list = state.channel_messages.entry(channel_id).or_default();
                    upsert_channel_message(list, ev.message);
                });
            }
            RealtimeEvent::ChannelMessageDeleted(ev) => {
                self.update_state(|state| {
                    if let Some(list) = state.channel_messages.get_mut(&ev.channel_id) {
                        list.retain(|m| m.id != ev.message_id);
                    }
                });
            }
            RealtimeEvent::DirectMessageNew(ev) => {
                let conv_id = ev.message.conversation_id.clone();
                self.update_state(|state| {
                    let list = state.dm_messages.entry(conv_id).or_default();
                    upsert_direct_message(list, ev.message);
                });
            }
            RealtimeEvent::DirectMessageUpdated(ev) => {
                let conv_id = ev.message.conversation_id.clone();
                self.update_state(|state| {
                    let list = state.dm_messages.entry(conv_id).or_default();
                    upsert_direct_message(list, ev.message);
                });
            }
            RealtimeEvent::DirectMessageDeleted(ev) => {
                self.update_state(|state| {
                    if let Some(list) = state.dm_messages.get_mut(&ev.conversation_id) {
                        list.retain(|m| m.id != ev.message_id);
                    }
                });
            }
            RealtimeEvent::MessageReactionUpdated(ev) => {
                self.update_state(|state| {
                    if let Some(ref channel_id) = ev.channel_id {
                        if let Some(list) = state.channel_messages.get_mut(channel_id) {
                            if let Some(msg) = list.iter_mut().find(|m| m.id == ev.message_id) {
                                msg.reactions = ev.reactions.clone();
                            }
                        }
                    }
                    if let Some(ref conv_id) = ev.conversation_id {
                        if let Some(list) = state.dm_messages.get_mut(conv_id) {
                            if let Some(msg) = list.iter_mut().find(|m| m.id == ev.message_id) {
                                msg.reactions = ev.reactions.clone();
                            }
                        }
                    }
                });
            }
            RealtimeEvent::VoiceChannelOccupancy(ev) => {
                self.update_state(|state| {
                    let room = state
                        .voice_rooms
                        .entry(ev.channel_id.clone())
                        .or_insert_with(|| VoiceRoomStateDto {
                            channel_id: ev.channel_id.clone(),
                            max_participants: VOICE_MAX_PARTICIPANTS,
                            participants: Vec::new(),
                            active_screen_share_user_id: None,
                        });
                    room.participants = ev.participants;
                    room.active_screen_share_user_id = ev.active_screen_share_user_id;
                });
            }
            RealtimeEvent::VoicePeerJoined(ev) => {
                let channel_id = ev.channel_id.clone();
                self.update_state(|state| {
                    let room = state
                        .voice_rooms
                        .entry(ev.channel_id.clone())
                        .or_insert_with(|| VoiceRoomStateDto {
                            channel_id: ev.channel_id.clone(),
                            max_participants: VOICE_MAX_PARTICIPANTS,
                            participants: Vec::new(),
                            active_screen_share_user_id: None,
                        });
                    if let Some(existing) = room
                        .participants
                        .iter_mut()
                        .find(|p| p.user_id == ev.participant.user_id)
                    {
                        *existing = ev.participant;
                    } else {
                        room.participants.push(ev.participant);
                    }
                });
                self.sync_active_voice_room_peers(&channel_id).await;
            }
            RealtimeEvent::VoicePeerLeft(ev) => {
                let channel_id = ev.channel_id.clone();
                let is_self_left = {
                    let state = self.inner.state_rx.borrow();
                    state
                        .current_user
                        .as_ref()
                        .is_some_and(|u| u.id == ev.user_id)
                        && state.active_voice_channel_id.as_deref() == Some(ev.channel_id.as_str())
                };
                self.update_state(|state| {
                    if let Some(room) = state.voice_rooms.get_mut(&ev.channel_id) {
                        room.participants.retain(|p| p.user_id != ev.user_id);
                    }
                    if is_self_left {
                        state.active_voice_channel_id = None;
                    }
                });
                if is_self_left {
                    self.stop_and_reset_music();
                    let _ = self.inner.audio.stop_voice_session().await;
                } else {
                    self.sync_active_voice_room_peers(&channel_id).await;
                }
            }
            RealtimeEvent::VoicePeerState(ev) => {
                self.update_state(|state| {
                    if let Some(room) = state.voice_rooms.get_mut(&ev.channel_id) {
                        if let Some(peer) = room
                            .participants
                            .iter_mut()
                            .find(|p| p.user_id == ev.user_id)
                        {
                            peer.muted = ev.muted;
                            peer.deafened = ev.deafened;
                            peer.speaking = ev.speaking;
                        }
                    }
                });
            }
            RealtimeEvent::VoiceSessionReplaced(_ev) => {
                self.stop_and_reset_music();
                let _ = self.inner.audio.stop_voice_session().await;
                self.update_state(|state| {
                    state.active_voice_channel_id = None;
                    state.music_state = None;
                    state.voice_error = Some(
                        "Sessao de voz substituida em outro dispositivo ou canal.".to_string(),
                    );
                });
            }
            RealtimeEvent::VoiceScreenStarted(ev) => {
                self.update_state(|state| {
                    if let Some(room) = state.voice_rooms.get_mut(&ev.channel_id) {
                        room.active_screen_share_user_id = Some(ev.user_id);
                    }
                });
            }
            RealtimeEvent::VoiceScreenStopped(ev) => {
                self.update_state(|state| {
                    if let Some(room) = state.voice_rooms.get_mut(&ev.channel_id) {
                        if room.active_screen_share_user_id.as_deref() == Some(ev.user_id.as_str())
                        {
                            room.active_screen_share_user_id = None;
                        }
                    }
                });
            }
            RealtimeEvent::MusicStateUpdated(room_state) => {
                self.apply_music_state(room_state).await;
            }
            RealtimeEvent::SoundpadPlayed(ev) => {
                let active_voice = self.inner.state_rx.borrow().active_voice_channel_id.clone();
                if active_voice.as_deref() == Some(ev.channel_id.as_str()) {
                    let volume = self.preferences().soundpad_volume;
                    if let Err(err) = self
                        .inner
                        .audio
                        .play_soundpad(&ev.sound.audio_url, volume)
                        .await
                    {
                        debug!("Failed to play soundpad audio: {err}");
                    }
                }
            }
            RealtimeEvent::GroupUpdated(group) => {
                self.update_state(|state| {
                    upsert_group(&mut state.groups, group);
                });
            }
            RealtimeEvent::ChannelUpdated(channel) => {
                self.update_state(|state| {
                    if state.selected_group_id.as_deref() == Some(channel.group_id.as_str()) {
                        upsert_channel(&mut state.channels, channel);
                    }
                });
            }
            RealtimeEvent::VoiceSignal(signal) => {
                let active_channel = self.inner.state_rx.borrow().active_voice_channel_id.clone();
                match signal {
                    VoiceSignalPayload::Offer(ev) => {
                        if active_channel.as_deref() == Some(ev.channel_id.as_str()) {
                            if let Err(err) = self
                                .inner
                                .audio
                                .handle_voice_offer(ev.from_user_id, ev.sdp)
                                .await
                            {
                                debug!("Failed to handle voice offer: {err}");
                            }
                        }
                    }
                    VoiceSignalPayload::Answer(ev) => {
                        if active_channel.as_deref() == Some(ev.channel_id.as_str()) {
                            if let Err(err) = self
                                .inner
                                .audio
                                .handle_voice_answer(ev.from_user_id, ev.sdp)
                                .await
                            {
                                debug!("Failed to handle voice answer: {err}");
                            }
                        }
                    }
                    VoiceSignalPayload::IceCandidate(ev) => {
                        if active_channel.as_deref() == Some(ev.channel_id.as_str()) {
                            if let Err(err) = self
                                .inner
                                .audio
                                .handle_voice_ice_candidate(ev.from_user_id, ev.candidate)
                                .await
                            {
                                debug!("Failed to handle voice ICE candidate: {err}");
                            }
                        }
                    }
                }
            }
            RealtimeEvent::Unknown { .. } => {}
        }
    }

    async fn sync_active_voice_room_peers(&self, channel_id: &str) {
        let peer_ids: Option<Vec<String>> = {
            let state = self.inner.state_rx.borrow();
            if state.active_voice_channel_id.as_deref() != Some(channel_id) {
                None
            } else {
                let local_uid = state
                    .current_user
                    .as_ref()
                    .map(|u| u.id.as_str())
                    .unwrap_or("");
                let ids = state
                    .voice_rooms
                    .get(channel_id)
                    .map(|room| {
                        room.participants
                            .iter()
                            .map(|p| p.user_id.clone())
                            .filter(|id| id != local_uid)
                            .collect()
                    })
                    .unwrap_or_default();
                Some(ids)
            }
        };

        if let Some(ids) = peer_ids {
            if let Err(err) = self.inner.audio.sync_voice_peers(ids).await {
                debug!("Failed to sync voice peers: {err}");
            }
        }
    }
}

/// Returns `true` when `current` is strictly older than `required` using numeric semver comparison.
pub fn is_version_older(current: &str, required: &str) -> bool {
    let parse_parts = |raw: &str| -> Vec<u64> {
        let trimmed = raw.trim().trim_start_matches(['v', 'V']);
        let core = trimmed.split(['-', '+']).next().unwrap_or(trimmed);
        core.split('.')
            .filter(|part| !part.is_empty())
            .map(|part| part.parse::<u64>().unwrap_or(0))
            .collect()
    };

    let cur = parse_parts(current);
    let req = parse_parts(required);
    let max_len = cur.len().max(req.len());
    for i in 0..max_len {
        let c = cur.get(i).copied().unwrap_or(0);
        let r = req.get(i).copied().unwrap_or(0);
        if r > c {
            return true;
        }
        if r < c {
            return false;
        }
    }
    false
}

fn decode_ws_ack<T: DeserializeOwned>(raw: serde_json::Value) -> DomainResult<T> {
    if raw.get("ok").is_some() {
        let ack: WsAck<T> = serde_json::from_value(raw)
            .map_err(|err| voxa_domain::DomainError::Realtime(format!("Invalid WS ACK: {err}")))?;
        ack.into_result()
    } else {
        serde_json::from_value(raw)
            .map_err(|err| voxa_domain::DomainError::Realtime(format!("Invalid WS ACK: {err}")))
    }
}

fn upsert_group(groups: &mut Vec<GroupSummaryDto>, incoming: GroupSummaryDto) {
    if let Some(existing) = groups.iter_mut().find(|g| g.id == incoming.id) {
        *existing = incoming;
    } else {
        groups.push(incoming);
    }
}

fn upsert_channel(channels: &mut Vec<ChannelDto>, incoming: ChannelDto) {
    if let Some(existing) = channels.iter_mut().find(|c| c.id == incoming.id) {
        *existing = incoming;
    } else {
        channels.push(incoming);
    }
}

fn sort_channel_messages(messages: &mut [MessageDto]) {
    messages.sort_by(|a, b| {
        a.created_at
            .cmp(&b.created_at)
            .then_with(|| a.id.cmp(&b.id))
    });
}

fn sort_direct_messages(messages: &mut [DirectMessageDto]) {
    messages.sort_by(|a, b| {
        a.created_at
            .cmp(&b.created_at)
            .then_with(|| a.id.cmp(&b.id))
    });
}

fn upsert_channel_message(messages: &mut Vec<MessageDto>, incoming: MessageDto) {
    if let Some(existing) = messages.iter_mut().find(|m| m.id == incoming.id) {
        *existing = incoming;
    } else {
        messages.push(incoming);
    }
    sort_channel_messages(messages);
}

fn upsert_direct_message(messages: &mut Vec<DirectMessageDto>, incoming: DirectMessageDto) {
    if let Some(existing) = messages.iter_mut().find(|m| m.id == incoming.id) {
        *existing = incoming;
    } else {
        messages.push(incoming);
    }
    sort_direct_messages(messages);
}
