use serde::{Deserialize, Serialize};

use super::auth::PublicUserDto;

pub const FEED_POST_MAX_LENGTH: usize = 1000;
pub const FEED_COMMENT_MAX_LENGTH: usize = 300;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FeedScope {
    #[default]
    Following,
    Explore,
}

impl FeedScope {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Following => "following",
            Self::Explore => "explore",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PostEmbedProvider {
    Youtube,
    Spotify,
    Reddit,
    Link,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PostEmbedDto {
    pub provider: PostEmbedProvider,
    pub url: String,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub image_url: Option<String>,
    #[serde(default)]
    pub site_name: Option<String>,
    #[serde(default)]
    pub video_id: Option<String>,
    #[serde(default)]
    pub embed_url: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkPreviewRequest {
    pub url: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkPreviewResponseDto {
    pub embed: PostEmbedDto,
}

/// Feed post (`PostDto` in `@voxa/contracts`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FeedPostDto {
    pub id: String,
    pub author: PublicUserDto,
    #[serde(default)]
    pub content: Option<String>,
    #[serde(default)]
    pub image_url: Option<String>,
    #[serde(default)]
    pub embed: Option<PostEmbedDto>,
    #[serde(default)]
    pub likes_count: u32,
    #[serde(default)]
    pub liked_by_me: bool,
    #[serde(default)]
    pub comments_count: u32,
    pub created_at: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateFeedPostRequest {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub content: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub media_key: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub link_url: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateFeedPostResponseDto {
    pub post: FeedPostDto,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PostLikeResponseDto {
    pub post_id: String,
    #[serde(default)]
    pub likes_count: u32,
    #[serde(default)]
    pub liked_by_me: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FeedCommentStickerDto {
    #[serde(default)]
    pub sticker_id: Option<String>,
    pub url: String,
    #[serde(default)]
    pub label: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FeedCommentDto {
    pub id: String,
    pub post_id: String,
    pub author: PublicUserDto,
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub sticker: Option<FeedCommentStickerDto>,
    pub created_at: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateFeedCommentRequest {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub content: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sticker_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateFeedCommentResponseDto {
    pub comment: FeedCommentDto,
    #[serde(default)]
    pub comments_count: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeleteFeedCommentResponseDto {
    pub post_id: String,
    pub comment_id: String,
    #[serde(default)]
    pub comments_count: u32,
}
