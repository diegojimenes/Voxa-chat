use serde::{Deserialize, Serialize};

use super::auth::PublicUserDto;
use super::common::CursorPage;
use super::connections::{ConnectionSource, ConnectionStatus};

pub const MESSAGE_MAX_LENGTH: usize = 2000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum MessageAttachmentType {
    Image,
    Gif,
    Sticker,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "SCREAMING_SNAKE_CASE")]
pub enum MessageAttachmentInput {
    Image {
        #[serde(rename = "mediaKey")]
        media_key: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        label: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        width: Option<u32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        height: Option<u32>,
    },
    Gif {
        #[serde(rename = "mediaKey", default, skip_serializing_if = "Option::is_none")]
        media_key: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        url: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        label: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        width: Option<u32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        height: Option<u32>,
    },
    Sticker {
        #[serde(rename = "stickerId")]
        sticker_id: String,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MessageAttachmentDto {
    #[serde(rename = "type")]
    pub attachment_type: MessageAttachmentType,
    pub url: String,
    #[serde(default)]
    pub media_key: Option<String>,
    #[serde(default)]
    pub sticker_id: Option<String>,
    #[serde(default)]
    pub label: Option<String>,
    #[serde(default)]
    pub width: Option<u32>,
    #[serde(default)]
    pub height: Option<u32>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MessageReactionDto {
    pub emoji: String,
    pub count: u32,
    pub reacted_by_me: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MessageReactionsResponseDto {
    pub message_id: String,
    #[serde(default)]
    pub reactions: Vec<MessageReactionDto>,
}

/// Channel message (`ChannelMessageDto` in `@voxa/contracts`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MessageDto {
    pub id: String,
    pub channel_id: String,
    pub author: PublicUserDto,
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub attachment: Option<MessageAttachmentDto>,
    pub created_at: String,
    #[serde(default)]
    pub edited_at: Option<String>,
    #[serde(default)]
    pub reactions: Vec<MessageReactionDto>,
}

pub type ChannelMessageDto = MessageDto;
pub type ChannelMessagesResponse = CursorPage<MessageDto>;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelMessageResponseDto {
    pub message: MessageDto,
}

/// Direct message (`DirectMessageDto` in `@voxa/contracts`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectMessageDto {
    pub id: String,
    pub conversation_id: String,
    pub sender: PublicUserDto,
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub attachment: Option<MessageAttachmentDto>,
    pub created_at: String,
    #[serde(default)]
    pub edited_at: Option<String>,
    #[serde(default)]
    pub reactions: Vec<MessageReactionDto>,
}

pub type DirectMessagesResponse = CursorPage<DirectMessageDto>;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectMessageResponseDto {
    pub message: DirectMessageDto,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectConversationLastMessageDto {
    pub id: String,
    pub sender_id: String,
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub attachment_type: Option<MessageAttachmentType>,
    pub preview_text: String,
    pub created_at: String,
    #[serde(default)]
    pub edited_at: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum DmBlockReason {
    PendingAcceptance,
    NeedAcceptanceToReply,
    Declined,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectConversationDto {
    pub id: String,
    pub peer: PublicUserDto,
    #[serde(default)]
    pub last_message: Option<DirectConversationLastMessageDto>,
    pub last_message_at: String,
    pub created_at: String,
    #[serde(default)]
    pub connection_status: Option<ConnectionStatus>,
    #[serde(default)]
    pub connection_id: Option<String>,
    #[serde(default)]
    pub connection_source: Option<ConnectionSource>,
    #[serde(default)]
    pub can_send_message: Option<bool>,
    #[serde(default)]
    pub dm_block_reason: Option<DmBlockReason>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectConversationResponseDto {
    pub conversation: DirectConversationDto,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectConversationListResponseDto {
    #[serde(default)]
    pub items: Vec<DirectConversationDto>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenDirectConversationRequest {
    pub target_user_id: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SendMessageRequest {
    #[serde(default)]
    pub content: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub attachment: Option<MessageAttachmentInput>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EditMessageRequest {
    pub content: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToggleReactionRequest {
    pub emoji: String,
}

// --- GIFs ---

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum GifProviderType {
    Local,
    Tenor,
    Giphy,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GifItemDto {
    pub id: String,
    pub title: String,
    pub url: String,
    pub preview_url: String,
    pub width: u32,
    pub height: u32,
    pub provider: GifProviderType,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GifSearchResponseDto {
    pub provider: GifProviderType,
    pub query: String,
    #[serde(default)]
    pub items: Vec<GifItemDto>,
}

// --- Stickers ---

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum StickerScope {
    #[default]
    All,
    Official,
    Mine,
}

impl StickerScope {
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
pub struct StickerDto {
    pub id: String,
    pub pack_slug: String,
    pub pack_name: String,
    pub label: String,
    pub url: String,
    #[serde(default)]
    pub media_key: Option<String>,
    #[serde(default)]
    pub owner_id: Option<String>,
    #[serde(default)]
    pub is_official: bool,
    pub created_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StickerPackDto {
    pub slug: String,
    pub name: String,
    #[serde(default)]
    pub is_official: bool,
    #[serde(default)]
    pub stickers: Vec<StickerDto>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StickerListResponseDto {
    #[serde(default)]
    pub packs: Vec<StickerPackDto>,
    #[serde(default)]
    pub items: Vec<StickerDto>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateStickerRequest {
    pub media_key: String,
    pub label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pack_name: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateStickerResponseDto {
    pub sticker: StickerDto,
}

// --- Media Upload ---

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MediaPurpose {
    #[default]
    Feed,
    Chat,
    Sticker,
    Avatar,
    Space,
}

impl MediaPurpose {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Feed => "feed",
            Self::Chat => "chat",
            Self::Sticker => "sticker",
            Self::Avatar => "avatar",
            Self::Space => "space",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaUploadResponseDto {
    pub media_key: String,
    pub url: String,
    pub mime_type: String,
    pub size_bytes: u64,
    #[serde(default)]
    pub purpose: Option<MediaPurpose>,
}

// --- Messaging WebSocket payloads & events ---

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelSubscribePayload {
    pub channel_id: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WsSendChannelMessagePayload {
    pub channel_id: String,
    #[serde(default)]
    pub content: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub attachment: Option<MessageAttachmentInput>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub client_temp_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WsEditChannelMessagePayload {
    pub channel_id: String,
    pub message_id: String,
    pub content: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub client_temp_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WsSendDirectMessagePayload {
    pub conversation_id: String,
    #[serde(default)]
    pub content: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub attachment: Option<MessageAttachmentInput>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub client_temp_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WsEditDirectMessagePayload {
    pub conversation_id: String,
    pub message_id: String,
    pub content: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub client_temp_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelMessageNewEvent {
    pub message: MessageDto,
    #[serde(default)]
    pub client_temp_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelMessageNotifyEvent {
    pub group_id: String,
    pub channel_id: String,
    pub channel_name: String,
    pub preview_text: String,
    pub message: MessageDto,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelMessageUpdatedEvent {
    pub message: MessageDto,
    #[serde(default)]
    pub client_temp_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectMessageNewEvent {
    pub message: DirectMessageDto,
    #[serde(default)]
    pub client_temp_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectMessageUpdatedEvent {
    pub message: DirectMessageDto,
    #[serde(default)]
    pub client_temp_id: Option<String>,
}
