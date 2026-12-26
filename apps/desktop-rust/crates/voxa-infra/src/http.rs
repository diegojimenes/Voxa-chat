use std::sync::{Arc, RwLock};
use std::time::Duration;

use async_trait::async_trait;
use reqwest::multipart::{Form, Part};
use reqwest::redirect::Policy as RedirectPolicy;
use reqwest::{Client, Method, RequestBuilder, Response, StatusCode};
use serde::de::DeserializeOwned;
use serde::Serialize;
use url::Url;
use voxa_domain::errors::{DomainError, DomainResult, HttpErrorResponse};
use voxa_domain::models::{
    AuthResponseDto, ChannelDto, ChannelListResponseDto, ChannelMessageResponseDto,
    ChannelMessagesResponse, ChannelResponseDto, ClientVersionDto, ConnectionActionResponseDto,
    ConnectionDto, ConnectionListResponseDto, ConnectionRequestDto, CreateChannelRequest,
    CreateFeedCommentRequest, CreateFeedCommentResponseDto, CreateFeedPostRequest,
    CreateFeedPostResponseDto, CreateGroupRequest, CreatePersonalInvitationResponseDto,
    CreateSoundpadSoundResponseDto, CreateStickerRequest, CreateStickerResponseDto, CursorPage,
    DeleteFeedCommentResponseDto, DirectConversationDto, DirectConversationListResponseDto,
    DirectConversationResponseDto, DirectMessageDto, DirectMessageResponseDto,
    DirectMessagesResponse, EditMessageRequest, FeedCommentDto, FeedPostDto, FeedScope,
    FollowUserResponseDto, GifSearchResponseDto, GroupDetailsDto, GroupDetailsResponseDto,
    GroupListResponseDto, GroupMemberDto, GroupMembersResponseDto, GroupSummaryDto,
    InvitationQuotaDto, JoinGroupRequest, LinkPreviewRequest, LinkPreviewResponseDto, LoginRequest,
    MeResponseDto, MediaPurpose, MediaUploadResponseDto, MessageDto, MessageReactionsResponseDto,
    MusicRoomStateDto, MusicSearchResponseDto, OpenDirectConversationRequest, PostEmbedDto,
    PostLikeResponseDto, PublicUserDto, PublicUserProfileResponseDto, RegenerateInviteResponseDto,
    RegisterRequest, SearchUsersResponseDto, SendMessageRequest, SoundpadListResponseDto,
    SoundpadScope, SoundpadSoundDto, StickerDto, StickerListResponseDto, StickerScope,
    ToggleReactionRequest, UpdateChannelRequest, UpdateGroupRequest,
    UpdateMemberRestrictionRequest, UpdateProfileRequest, UserDto, VoiceIceConfigDto,
    VoiceRoomStateDto,
};
use voxa_domain::ports::VoxaApiPort;

/// Default production API origin for Voxa.
pub const DEFAULT_PROD_API_URL: &str = "https://diegovps.tech";

const DEFAULT_TIMEOUT: Duration = Duration::from_secs(30);
const MAX_ERROR_BODY_BYTES: usize = 64 * 1024; // 64 KiB cap for error responses

/// REST API client backed by `reqwest` (`rustls-tls`) implementing [`VoxaApiPort`].
#[derive(Clone, Debug)]
pub struct VoxaHttpClient {
    client: Client,
    base_url: Arc<RwLock<String>>,
    access_token: Arc<RwLock<Option<String>>>,
}

impl VoxaHttpClient {
    /// Creates a new client targeting the given base URL (e.g. `https://diegovps.tech`).
    pub fn new(base_url: impl Into<String>) -> DomainResult<Self> {
        let normalized = normalize_base_url(&base_url.into());
        validate_api_base_url(&normalized)?;

        let client = Client::builder()
            .timeout(DEFAULT_TIMEOUT)
            .redirect(RedirectPolicy::none())
            .user_agent(concat!("VoxaDesktop/", env!("CARGO_PKG_VERSION")))
            .build()
            .map_err(|err| DomainError::Network(format!("Failed to build HTTP client: {err}")))?;

        Ok(Self {
            client,
            base_url: Arc::new(RwLock::new(normalized)),
            access_token: Arc::new(RwLock::new(None)),
        })
    }

    /// Creates a new client using `VOXA_API_URL` or [`DEFAULT_PROD_API_URL`].
    pub fn from_env() -> DomainResult<Self> {
        let base_url = std::env::var("VOXA_API_URL")
            .ok()
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty())
            .unwrap_or_else(|| DEFAULT_PROD_API_URL.to_string());
        Self::new(base_url)
    }

    /// Returns the currently configured normalized base URL.
    pub fn base_url(&self) -> String {
        self.base_url
            .read()
            .map(|guard| guard.clone())
            .unwrap_or_else(|_| DEFAULT_PROD_API_URL.to_string())
    }

    /// Returns the current Bearer access token, if set.
    pub fn access_token(&self) -> Option<String> {
        self.access_token
            .read()
            .ok()
            .and_then(|guard| guard.clone())
    }

    /// Builds a full `/api/v1/...` URL from path segments, safely percent-encoding each segment.
    pub fn build_api_url(&self, segments: &[&str]) -> DomainResult<Url> {
        build_api_url_from_base(&self.base_url(), segments)
    }

    fn request(&self, method: Method, url: Url, authenticated: bool) -> RequestBuilder {
        let mut builder = self.client.request(method, url);
        if authenticated {
            if let Some(token) = self.access_token() {
                if !token.is_empty() {
                    builder = builder.bearer_auth(token);
                }
            }
        }
        builder
    }

    async fn send_json<T: DeserializeOwned>(&self, builder: RequestBuilder) -> DomainResult<T> {
        let response = builder
            .send()
            .await
            .map_err(|err| DomainError::Network(err.without_url().to_string()))?;
        parse_json_response(response).await
    }

    async fn send_empty(&self, builder: RequestBuilder) -> DomainResult<()> {
        let response = builder
            .send()
            .await
            .map_err(|err| DomainError::Network(err.without_url().to_string()))?;
        check_empty_response(response).await
    }

    async fn get_json<T: DeserializeOwned>(
        &self,
        segments: &[&str],
        query: &[(&str, String)],
        authenticated: bool,
    ) -> DomainResult<T> {
        let mut url = self.build_api_url(segments)?;
        if !query.is_empty() {
            let mut pairs = url.query_pairs_mut();
            for (k, v) in query {
                pairs.append_pair(k, v);
            }
        }
        let req = self.request(Method::GET, url, authenticated);
        self.send_json(req).await
    }

    async fn post_json<B: Serialize, T: DeserializeOwned>(
        &self,
        segments: &[&str],
        body: &B,
        authenticated: bool,
    ) -> DomainResult<T> {
        let url = self.build_api_url(segments)?;
        let req = self.request(Method::POST, url, authenticated).json(body);
        self.send_json(req).await
    }

    async fn post_no_body<T: DeserializeOwned>(
        &self,
        segments: &[&str],
        authenticated: bool,
    ) -> DomainResult<T> {
        let url = self.build_api_url(segments)?;
        let req = self.request(Method::POST, url, authenticated);
        self.send_json(req).await
    }

    async fn patch_json<B: Serialize, T: DeserializeOwned>(
        &self,
        segments: &[&str],
        body: &B,
        authenticated: bool,
    ) -> DomainResult<T> {
        let url = self.build_api_url(segments)?;
        let req = self.request(Method::PATCH, url, authenticated).json(body);
        self.send_json(req).await
    }

    async fn delete_empty(&self, segments: &[&str], authenticated: bool) -> DomainResult<()> {
        let url = self.build_api_url(segments)?;
        let req = self.request(Method::DELETE, url, authenticated);
        self.send_empty(req).await
    }

    async fn delete_json<T: DeserializeOwned>(
        &self,
        segments: &[&str],
        authenticated: bool,
    ) -> DomainResult<T> {
        let url = self.build_api_url(segments)?;
        let req = self.request(Method::DELETE, url, authenticated);
        self.send_json(req).await
    }
}

/// Normalizes a user-supplied base URL by trimming whitespace and trailing slashes.
pub fn normalize_base_url(raw: &str) -> String {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        DEFAULT_PROD_API_URL.to_string()
    } else {
        trimmed.to_string()
    }
}

fn is_loopback_host(host: Option<&str>) -> bool {
    matches!(
        host.map(|h| h.to_ascii_lowercase()).as_deref(),
        Some("localhost") | Some("127.0.0.1") | Some("::1") | Some("[::1]")
    )
}

/// Validates that the API base URL uses `https://`, or `http://` exclusively for
/// loopback hosts (`localhost`, `127.0.0.1`, `::1`).
pub fn validate_api_base_url(base_url: &str) -> DomainResult<Url> {
    let normalized = normalize_base_url(base_url);
    let url = Url::parse(&normalized).map_err(|err| {
        DomainError::Validation(format!("Invalid API base URL '{normalized}': {err}"))
    })?;

    match url.scheme() {
        "https" => Ok(url),
        "http" if is_loopback_host(url.host_str()) => Ok(url),
        "http" => Err(DomainError::Validation(
            "Insecure HTTP API URL is only allowed for loopback hosts (localhost/127.0.0.1/::1)"
                .to_string(),
        )),
        other => Err(DomainError::Validation(format!(
            "Unsupported API URL scheme '{other}'"
        ))),
    }
}

/// Constructs an `/api/v1/...` [`Url`] from a base URL and path segments.
pub fn build_api_url_from_base(base_url: &str, segments: &[&str]) -> DomainResult<Url> {
    let normalized = normalize_base_url(base_url);
    let mut url = validate_api_base_url(&normalized)?;

    let existing_path = url.path().trim_end_matches('/');
    let needs_prefix = !existing_path.ends_with("/api/v1");

    {
        let mut path_segments = url.path_segments_mut().map_err(|_| {
            DomainError::Validation(format!("Base URL cannot be a base: {normalized}"))
        })?;
        path_segments.pop_if_empty();
        if needs_prefix {
            path_segments.push("api");
            path_segments.push("v1");
        }
        for segment in segments {
            let clean = segment.trim_matches('/');
            if !clean.is_empty() {
                path_segments.push(clean);
            }
        }
    }

    Ok(url)
}

async fn read_capped_error_body(mut response: Response, max_bytes: usize) -> String {
    let mut bytes = Vec::new();
    while let Ok(Some(chunk)) = response.chunk().await {
        let remaining = max_bytes.saturating_sub(bytes.len());
        if remaining == 0 {
            break;
        }
        let take = chunk.len().min(remaining);
        bytes.extend_from_slice(&chunk[..take]);
        if bytes.len() >= max_bytes {
            break;
        }
    }
    String::from_utf8_lossy(&bytes).into_owned()
}

async fn map_error_response(response: Response) -> DomainError {
    let status = response.status();
    let status_code = status.as_u16();
    let body_text = read_capped_error_body(response, MAX_ERROR_BODY_BYTES).await;

    if let Ok(parsed) = serde_json::from_str::<HttpErrorResponse>(&body_text) {
        if status == StatusCode::UNAUTHORIZED && parsed.error.code == "UNAUTHORIZED" {
            return DomainError::Unauthorized(parsed.error.message);
        }
        return parsed.into_domain_error(status_code);
    }

    let message = if body_text.trim().is_empty() {
        status
            .canonical_reason()
            .unwrap_or("Unexpected HTTP error")
            .to_string()
    } else {
        body_text.trim().to_string()
    };

    if status == StatusCode::UNAUTHORIZED {
        return DomainError::Unauthorized(message);
    }

    DomainError::api(format!("HTTP_{status_code}"), message, status_code)
}

async fn parse_json_response<T: DeserializeOwned>(response: Response) -> DomainResult<T> {
    if !response.status().is_success() {
        return Err(map_error_response(response).await);
    }
    response
        .json::<T>()
        .await
        .map_err(|err| DomainError::Network(format!("Failed to decode JSON response: {err}")))
}

async fn check_empty_response(response: Response) -> DomainResult<()> {
    if !response.status().is_success() {
        return Err(map_error_response(response).await);
    }
    Ok(())
}

fn pagination_query(cursor: Option<&str>, limit: Option<u32>) -> Vec<(&'static str, String)> {
    let mut query = Vec::new();
    if let Some(c) = cursor {
        if !c.is_empty() {
            query.push(("cursor", c.to_string()));
        }
    }
    if let Some(l) = limit {
        query.push(("limit", l.to_string()));
    }
    query
}

#[async_trait]
impl VoxaApiPort for VoxaHttpClient {
    fn set_base_url(&self, base_url: String) {
        if let Ok(mut guard) = self.base_url.write() {
            *guard = normalize_base_url(&base_url);
        }
    }

    fn set_access_token(&self, token: Option<String>) {
        if let Ok(mut guard) = self.access_token.write() {
            *guard = token.filter(|t| !t.trim().is_empty());
        }
    }

    // --- Client version ---

    async fn get_client_version(&self) -> DomainResult<ClientVersionDto> {
        self.get_json(&["client", "version"], &[], false).await
    }

    // --- Auth & Users ---

    async fn login(&self, req: LoginRequest) -> DomainResult<AuthResponseDto> {
        let res: AuthResponseDto = self.post_json(&["auth", "login"], &req, false).await?;
        self.set_access_token(Some(res.access_token.clone()));
        Ok(res)
    }

    async fn register(&self, req: RegisterRequest) -> DomainResult<AuthResponseDto> {
        let res: AuthResponseDto = self.post_json(&["auth", "register"], &req, false).await?;
        self.set_access_token(Some(res.access_token.clone()));
        Ok(res)
    }

    async fn logout(&self) -> DomainResult<()> {
        let url = self.build_api_url(&["auth", "logout"])?;
        let req = self.request(Method::POST, url, true);
        let result = self.send_empty(req).await;
        self.set_access_token(None);
        result
    }

    async fn get_me(&self) -> DomainResult<UserDto> {
        let res: MeResponseDto = self.get_json(&["auth", "me"], &[], true).await?;
        Ok(res.user)
    }

    async fn update_profile(&self, req: UpdateProfileRequest) -> DomainResult<UserDto> {
        let res: MeResponseDto = self.patch_json(&["auth", "me"], &req, true).await?;
        Ok(res.user)
    }

    async fn get_invitation_quota(&self) -> DomainResult<InvitationQuotaDto> {
        self.get_json(&["auth", "invitations", "mine"], &[], true)
            .await
    }

    async fn create_personal_invitation(
        &self,
    ) -> DomainResult<CreatePersonalInvitationResponseDto> {
        self.post_no_body(&["auth", "invitations", "mine"], true)
            .await
    }

    async fn search_users(
        &self,
        query: &str,
        limit: Option<u32>,
    ) -> DomainResult<Vec<PublicUserDto>> {
        let mut params = vec![("q", query.to_string())];
        if let Some(l) = limit {
            params.push(("limit", l.to_string()));
        }
        let res: SearchUsersResponseDto =
            self.get_json(&["users", "search"], &params, true).await?;
        Ok(res.items)
    }

    async fn suggest_users(&self, limit: Option<u32>) -> DomainResult<Vec<PublicUserDto>> {
        let mut params = Vec::new();
        if let Some(l) = limit {
            params.push(("limit", l.to_string()));
        }
        let res: SearchUsersResponseDto = self
            .get_json(&["users", "suggestions"], &params, true)
            .await?;
        Ok(res.items)
    }

    async fn get_public_profile(
        &self,
        username: &str,
    ) -> DomainResult<PublicUserProfileResponseDto> {
        self.get_json(&["users", "profile", username], &[], true)
            .await
    }

    async fn follow_user(&self, user_id: &str) -> DomainResult<FollowUserResponseDto> {
        self.post_no_body(&["users", user_id, "follow"], true).await
    }

    async fn unfollow_user(&self, user_id: &str) -> DomainResult<FollowUserResponseDto> {
        self.delete_json(&["users", user_id, "follow"], true).await
    }

    // --- Groups ---

    async fn list_groups(&self) -> DomainResult<Vec<GroupSummaryDto>> {
        let res: GroupListResponseDto = self.get_json(&["groups"], &[], true).await?;
        Ok(res.items)
    }

    async fn create_group(&self, req: CreateGroupRequest) -> DomainResult<GroupDetailsDto> {
        let res: GroupDetailsResponseDto = self.post_json(&["groups"], &req, true).await?;
        Ok(res.group)
    }

    async fn join_group(&self, req: JoinGroupRequest) -> DomainResult<GroupDetailsDto> {
        let res: GroupDetailsResponseDto = self.post_json(&["groups", "join"], &req, true).await?;
        Ok(res.group)
    }

    async fn get_group_details(&self, group_id: &str) -> DomainResult<GroupDetailsDto> {
        let res: GroupDetailsResponseDto = self.get_json(&["groups", group_id], &[], true).await?;
        Ok(res.group)
    }

    async fn update_group(
        &self,
        group_id: &str,
        req: UpdateGroupRequest,
    ) -> DomainResult<GroupDetailsDto> {
        let res: GroupDetailsResponseDto =
            self.patch_json(&["groups", group_id], &req, true).await?;
        Ok(res.group)
    }

    async fn leave_group(&self, group_id: &str) -> DomainResult<()> {
        self.delete_empty(&["groups", group_id, "leave"], true)
            .await
    }

    async fn regenerate_group_invite(
        &self,
        group_id: &str,
    ) -> DomainResult<RegenerateInviteResponseDto> {
        self.post_no_body(&["groups", group_id, "invite", "regenerate"], true)
            .await
    }

    async fn list_group_members(&self, group_id: &str) -> DomainResult<Vec<GroupMemberDto>> {
        let res: GroupMembersResponseDto = self
            .get_json(&["groups", group_id, "members"], &[], true)
            .await?;
        Ok(res.items)
    }

    async fn remove_group_member(&self, group_id: &str, member_id: &str) -> DomainResult<()> {
        self.delete_empty(&["groups", group_id, "members", member_id], true)
            .await
    }

    async fn update_member_restriction(
        &self,
        group_id: &str,
        member_id: &str,
        restricted: bool,
    ) -> DomainResult<()> {
        let url = self.build_api_url(&["groups", group_id, "members", member_id, "restriction"])?;
        let req = self
            .request(Method::PATCH, url, true)
            .json(&UpdateMemberRestrictionRequest { restricted });
        self.send_empty(req).await
    }

    // --- Channels ---

    async fn list_channels(&self, group_id: &str) -> DomainResult<Vec<ChannelDto>> {
        let res: ChannelListResponseDto = self
            .get_json(&["groups", group_id, "channels"], &[], true)
            .await?;
        Ok(res.items)
    }

    async fn create_channel(
        &self,
        group_id: &str,
        req: CreateChannelRequest,
    ) -> DomainResult<ChannelDto> {
        let res: ChannelResponseDto = self
            .post_json(&["groups", group_id, "channels"], &req, true)
            .await?;
        Ok(res.channel)
    }

    async fn update_channel(
        &self,
        group_id: &str,
        channel_id: &str,
        req: UpdateChannelRequest,
    ) -> DomainResult<ChannelDto> {
        let res: ChannelResponseDto = self
            .patch_json(&["groups", group_id, "channels", channel_id], &req, true)
            .await?;
        Ok(res.channel)
    }

    // --- Channel Messages & Reactions ---

    async fn list_channel_messages(
        &self,
        channel_id: &str,
        cursor: Option<&str>,
        limit: Option<u32>,
    ) -> DomainResult<ChannelMessagesResponse> {
        let params = pagination_query(cursor, limit);
        self.get_json(&["channels", channel_id, "messages"], &params, true)
            .await
    }

    async fn send_channel_message(
        &self,
        channel_id: &str,
        req: SendMessageRequest,
    ) -> DomainResult<MessageDto> {
        let res: ChannelMessageResponseDto = self
            .post_json(&["channels", channel_id, "messages"], &req, true)
            .await?;
        Ok(res.message)
    }

    async fn edit_channel_message(
        &self,
        channel_id: &str,
        message_id: &str,
        req: EditMessageRequest,
    ) -> DomainResult<MessageDto> {
        let res: ChannelMessageResponseDto = self
            .patch_json(
                &["channels", channel_id, "messages", message_id],
                &req,
                true,
            )
            .await?;
        Ok(res.message)
    }

    async fn delete_channel_message(&self, channel_id: &str, message_id: &str) -> DomainResult<()> {
        self.delete_empty(&["channels", channel_id, "messages", message_id], true)
            .await
    }

    async fn toggle_channel_reaction(
        &self,
        channel_id: &str,
        message_id: &str,
        req: ToggleReactionRequest,
    ) -> DomainResult<MessageReactionsResponseDto> {
        self.post_json(
            &["channels", channel_id, "messages", message_id, "reactions"],
            &req,
            true,
        )
        .await
    }

    // --- Direct Messages & Reactions ---

    async fn list_direct_conversations(&self) -> DomainResult<Vec<DirectConversationDto>> {
        let res: DirectConversationListResponseDto = self.get_json(&["dms"], &[], true).await?;
        Ok(res.items)
    }

    async fn open_direct_conversation(
        &self,
        target_user_id: &str,
    ) -> DomainResult<DirectConversationDto> {
        let body = OpenDirectConversationRequest {
            target_user_id: target_user_id.to_string(),
        };
        let res: DirectConversationResponseDto = self.post_json(&["dms"], &body, true).await?;
        Ok(res.conversation)
    }

    async fn list_direct_messages(
        &self,
        conversation_id: &str,
        cursor: Option<&str>,
        limit: Option<u32>,
    ) -> DomainResult<DirectMessagesResponse> {
        let params = pagination_query(cursor, limit);
        self.get_json(&["dms", conversation_id, "messages"], &params, true)
            .await
    }

    async fn send_direct_message(
        &self,
        conversation_id: &str,
        req: SendMessageRequest,
    ) -> DomainResult<DirectMessageDto> {
        let res: DirectMessageResponseDto = self
            .post_json(&["dms", conversation_id, "messages"], &req, true)
            .await?;
        Ok(res.message)
    }

    async fn edit_direct_message(
        &self,
        conversation_id: &str,
        message_id: &str,
        req: EditMessageRequest,
    ) -> DomainResult<DirectMessageDto> {
        let res: DirectMessageResponseDto = self
            .patch_json(
                &["dms", conversation_id, "messages", message_id],
                &req,
                true,
            )
            .await?;
        Ok(res.message)
    }

    async fn delete_direct_message(
        &self,
        conversation_id: &str,
        message_id: &str,
    ) -> DomainResult<()> {
        self.delete_empty(&["dms", conversation_id, "messages", message_id], true)
            .await
    }

    async fn toggle_direct_reaction(
        &self,
        conversation_id: &str,
        message_id: &str,
        req: ToggleReactionRequest,
    ) -> DomainResult<MessageReactionsResponseDto> {
        self.post_json(
            &["dms", conversation_id, "messages", message_id, "reactions"],
            &req,
            true,
        )
        .await
    }

    // --- Connections ---

    async fn list_connections(&self) -> DomainResult<ConnectionListResponseDto> {
        self.get_json(&["connections"], &[], true).await
    }

    async fn request_connection(&self, req: ConnectionRequestDto) -> DomainResult<ConnectionDto> {
        let res: ConnectionActionResponseDto = self
            .post_json(&["connections", "request"], &req, true)
            .await?;
        Ok(res.connection)
    }

    async fn accept_connection(&self, connection_id: &str) -> DomainResult<ConnectionDto> {
        let res: ConnectionActionResponseDto = self
            .post_no_body(&["connections", connection_id, "accept"], true)
            .await?;
        Ok(res.connection)
    }

    async fn decline_connection(&self, connection_id: &str) -> DomainResult<ConnectionDto> {
        let res: ConnectionActionResponseDto = self
            .post_no_body(&["connections", connection_id, "decline"], true)
            .await?;
        Ok(res.connection)
    }

    async fn remove_connection(&self, connection_id: &str) -> DomainResult<()> {
        self.delete_empty(&["connections", connection_id], true)
            .await
    }

    // --- Voice ---

    async fn get_voice_ice_config(&self) -> DomainResult<VoiceIceConfigDto> {
        self.get_json(&["voice", "ice-servers"], &[], true).await
    }

    async fn get_voice_room_state(&self, channel_id: &str) -> DomainResult<VoiceRoomStateDto> {
        self.get_json(&["channels", channel_id, "voice-state"], &[], true)
            .await
    }

    // --- Music ---

    async fn search_music(
        &self,
        channel_id: &str,
        query: &str,
    ) -> DomainResult<MusicSearchResponseDto> {
        let params = vec![
            ("channelId", channel_id.to_string()),
            ("q", query.to_string()),
        ];
        self.get_json(&["music", "search"], &params, true).await
    }

    async fn get_music_room_state(&self, channel_id: &str) -> DomainResult<MusicRoomStateDto> {
        self.get_json(&["music", "channels", channel_id, "state"], &[], true)
            .await
    }

    // --- Soundpad ---

    async fn list_soundpad_sounds(
        &self,
        scope: Option<SoundpadScope>,
    ) -> DomainResult<SoundpadListResponseDto> {
        let mut params = Vec::new();
        if let Some(s) = scope {
            params.push(("scope", s.as_str().to_string()));
        }
        self.get_json(&["soundpad", "sounds"], &params, true).await
    }

    async fn upload_soundpad_sound(
        &self,
        file_name: String,
        mime_type: String,
        bytes: Vec<u8>,
        label: String,
        emoji: Option<String>,
    ) -> DomainResult<SoundpadSoundDto> {
        let url = self.build_api_url(&["soundpad", "sounds"])?;
        let file_part = Part::bytes(bytes)
            .file_name(file_name)
            .mime_str(&mime_type)
            .map_err(|err| {
                DomainError::Validation(format!("Invalid MIME type '{mime_type}': {err}"))
            })?;
        let mut form = Form::new().part("file", file_part).text("label", label);
        if let Some(e) = emoji {
            if !e.trim().is_empty() {
                form = form.text("emoji", e);
            }
        }
        let req = self.request(Method::POST, url, true).multipart(form);
        let res: CreateSoundpadSoundResponseDto = self.send_json(req).await?;
        Ok(res.sound)
    }

    async fn delete_soundpad_sound(&self, sound_id: &str) -> DomainResult<()> {
        self.delete_empty(&["soundpad", "sounds", sound_id], true)
            .await
    }

    // --- Feed ---

    async fn list_feed_posts(
        &self,
        scope: FeedScope,
        cursor: Option<&str>,
        limit: Option<u32>,
    ) -> DomainResult<CursorPage<FeedPostDto>> {
        let mut params = pagination_query(cursor, limit);
        params.push(("scope", scope.as_str().to_string()));
        self.get_json(&["feed", "posts"], &params, true).await
    }

    async fn list_user_posts(
        &self,
        user_id: &str,
        cursor: Option<&str>,
        limit: Option<u32>,
    ) -> DomainResult<CursorPage<FeedPostDto>> {
        let params = pagination_query(cursor, limit);
        self.get_json(&["feed", "users", user_id, "posts"], &params, true)
            .await
    }

    async fn create_feed_post(&self, req: CreateFeedPostRequest) -> DomainResult<FeedPostDto> {
        let res: CreateFeedPostResponseDto = self.post_json(&["feed", "posts"], &req, true).await?;
        Ok(res.post)
    }

    async fn delete_feed_post(&self, post_id: &str) -> DomainResult<()> {
        self.delete_empty(&["feed", "posts", post_id], true).await
    }

    async fn like_feed_post(&self, post_id: &str) -> DomainResult<PostLikeResponseDto> {
        self.post_no_body(&["feed", "posts", post_id, "like"], true)
            .await
    }

    async fn unlike_feed_post(&self, post_id: &str) -> DomainResult<PostLikeResponseDto> {
        self.delete_json(&["feed", "posts", post_id, "like"], true)
            .await
    }

    async fn preview_link(&self, url: &str) -> DomainResult<PostEmbedDto> {
        let body = LinkPreviewRequest {
            url: url.to_string(),
        };
        let res: LinkPreviewResponseDto = self
            .post_json(&["feed", "link-preview"], &body, true)
            .await?;
        Ok(res.embed)
    }

    async fn list_feed_comments(
        &self,
        post_id: &str,
        cursor: Option<&str>,
        limit: Option<u32>,
    ) -> DomainResult<CursorPage<FeedCommentDto>> {
        let params = pagination_query(cursor, limit);
        self.get_json(&["feed", "posts", post_id, "comments"], &params, true)
            .await
    }

    async fn create_feed_comment(
        &self,
        post_id: &str,
        req: CreateFeedCommentRequest,
    ) -> DomainResult<CreateFeedCommentResponseDto> {
        self.post_json(&["feed", "posts", post_id, "comments"], &req, true)
            .await
    }

    async fn delete_feed_comment(
        &self,
        post_id: &str,
        comment_id: &str,
    ) -> DomainResult<DeleteFeedCommentResponseDto> {
        self.delete_json(&["feed", "posts", post_id, "comments", comment_id], true)
            .await
    }

    // --- GIFs, Stickers & Media Upload ---

    async fn search_gifs(
        &self,
        query: &str,
        limit: Option<u32>,
    ) -> DomainResult<GifSearchResponseDto> {
        let mut params = vec![("q", query.to_string())];
        if let Some(l) = limit {
            params.push(("limit", l.to_string()));
        }
        self.get_json(&["gifs", "search"], &params, true).await
    }

    async fn list_stickers(
        &self,
        scope: Option<StickerScope>,
    ) -> DomainResult<StickerListResponseDto> {
        let mut params = Vec::new();
        if let Some(s) = scope {
            params.push(("scope", s.as_str().to_string()));
        }
        self.get_json(&["stickers"], &params, true).await
    }

    async fn create_sticker(&self, req: CreateStickerRequest) -> DomainResult<StickerDto> {
        let res: CreateStickerResponseDto = self.post_json(&["stickers"], &req, true).await?;
        Ok(res.sticker)
    }

    async fn delete_sticker(&self, sticker_id: &str) -> DomainResult<()> {
        self.delete_empty(&["stickers", sticker_id], true).await
    }

    async fn upload_media(
        &self,
        file_name: String,
        mime_type: String,
        bytes: Vec<u8>,
        purpose: MediaPurpose,
    ) -> DomainResult<MediaUploadResponseDto> {
        let mut url = self.build_api_url(&["media", "upload"])?;
        url.query_pairs_mut()
            .append_pair("purpose", purpose.as_str());

        let file_part = Part::bytes(bytes)
            .file_name(file_name)
            .mime_str(&mime_type)
            .map_err(|err| {
                DomainError::Validation(format!("Invalid MIME type '{mime_type}': {err}"))
            })?;
        let form = Form::new()
            .part("file", file_part)
            .text("purpose", purpose.as_str().to_string());

        let req = self.request(Method::POST, url, true).multipart(form);
        self.send_json(req).await
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_api_v1_urls_without_duplicate_prefix() {
        let url = build_api_url_from_base("https://diegovps.tech/", &["auth", "login"])
            .expect("valid url");
        assert_eq!(url.as_str(), "https://diegovps.tech/api/v1/auth/login");

        let url_already_prefixed = build_api_url_from_base(
            "https://diegovps.tech/api/v1/",
            &["groups", "123", "channels"],
        )
        .expect("valid url");
        assert_eq!(
            url_already_prefixed.as_str(),
            "https://diegovps.tech/api/v1/groups/123/channels"
        );
    }

    #[test]
    fn percent_encodes_dynamic_segments() {
        let url =
            build_api_url_from_base("http://localhost:3101", &["users", "profile", "john doe"])
                .expect("valid url");
        assert_eq!(
            url.as_str(),
            "http://localhost:3101/api/v1/users/profile/john%20doe"
        );
    }

    #[test]
    fn updates_base_url_and_token_thread_safely() {
        let client = VoxaHttpClient::new("https://diegovps.tech").expect("client");
        assert_eq!(client.base_url(), "https://diegovps.tech");
        assert_eq!(client.access_token(), None);

        client.set_base_url("http://127.0.0.1:3101/".to_string());
        client.set_access_token(Some("jwt-token-123".to_string()));

        assert_eq!(client.base_url(), "http://127.0.0.1:3101");
        assert_eq!(client.access_token().as_deref(), Some("jwt-token-123"));

        client.set_access_token(Some("   ".to_string()));
        assert_eq!(client.access_token(), None);
    }

    #[test]
    fn rejects_non_loopback_http_api_urls() {
        assert!(VoxaHttpClient::new("https://diegovps.tech").is_ok());
        assert!(VoxaHttpClient::new("http://localhost:3101").is_ok());
        assert!(VoxaHttpClient::new("http://127.0.0.1:3101").is_ok());
        assert!(VoxaHttpClient::new("http://[::1]:3101").is_ok());

        assert!(VoxaHttpClient::new("http://diegovps.tech").is_err());
        assert!(VoxaHttpClient::new("http://192.168.0.10:3101").is_err());
        assert!(build_api_url_from_base("http://example.com", &["auth", "login"]).is_err());
    }
}
