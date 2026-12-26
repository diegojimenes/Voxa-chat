use std::sync::Arc;

use serde_json::json;
use voxa_domain::*;

#[test]
fn deserializes_auth_and_client_version_payloads() {
    let auth_json = json!({
        "accessToken": "jwt-token-123",
        "user": {
            "id": "11111111-1111-4111-8111-111111111111",
            "username": "diego",
            "displayName": "Diego",
            "email": "diego@voxa.local",
            "avatarUrl": "/api/v1/media/avatars/u1.png",
            "online": true,
            "bio": "Arquitetura e Rust",
            "followersCount": 12,
            "followingCount": 8,
            "connectionsCount": 5,
            "createdAt": "2026-12-20T12:00:00.000Z"
        }
    });

    let auth: AuthResponseDto = serde_json::from_value(auth_json).expect("valid auth response");
    assert_eq!(auth.access_token, "jwt-token-123");
    assert_eq!(auth.user.username, "diego");
    assert_eq!(auth.user.followers_count, Some(12));
    assert_eq!(auth.user.bio.as_deref(), Some("Arquitetura e Rust"));

    let version_json = json!({
        "requiredVersion": "1.2.0",
        "downloadUrl": "https://voxa.example.com/releases/v1.2.0",
        "blocking": true
    });
    let version: ClientVersionDto =
        serde_json::from_value(version_json).expect("valid client version");
    assert_eq!(version.required_version.as_deref(), Some("1.2.0"));
    assert!(version.blocking);

    let minimal_version: ClientVersionDto =
        serde_json::from_value(json!({})).expect("defaults work");
    assert_eq!(minimal_version.required_version, None);
    assert!(!minimal_version.blocking);
}

#[test]
fn serializes_update_profile_omitting_none_fields() {
    let req = UpdateProfileRequest {
        display_name: Some("Novo Nome".to_string()),
        avatar_url: None,
        bio: Some("Bio curta".to_string()),
    };
    let value = serde_json::to_value(&req).expect("serialize update profile");
    assert_eq!(
        value,
        json!({
            "displayName": "Novo Nome",
            "bio": "Bio curta"
        })
    );
}

#[test]
fn deserializes_group_details_channels_and_members() {
    let group_json = json!({
        "id": "22222222-2222-4222-8222-222222222222",
        "name": "Voxa Core",
        "description": "Espaco principal",
        "inviteCode": "VOXA1234",
        "ownerId": "11111111-1111-4111-8111-111111111111",
        "avatarUrl": null,
        "myRole": "OWNER",
        "memberCount": 4,
        "createdAt": "2026-12-20T12:00:00.000Z",
        "channels": [
            {
                "id": "33333333-3333-4333-8333-333333333333",
                "groupId": "22222222-2222-4222-8222-222222222222",
                "name": "geral",
                "type": "TEXT",
                "maxParticipants": null,
                "activeVoiceCount": 0,
                "createdAt": "2026-12-20T12:00:00.000Z"
            },
            {
                "id": "44444444-4444-4444-8444-444444444444",
                "groupId": "22222222-2222-4222-8222-222222222222",
                "name": "sala-voz",
                "type": "VOICE",
                "maxParticipants": 10,
                "activeVoiceCount": 3,
                "createdAt": "2026-12-20T12:01:00.000Z"
            }
        ]
    });

    let group: GroupDetailsDto = serde_json::from_value(group_json).expect("valid group details");
    assert_eq!(group.my_role, GroupRole::Owner);
    assert_eq!(group.channels.len(), 2);
    assert_eq!(group.channels[0].channel_type, ChannelType::Text);
    assert_eq!(group.channels[1].channel_type, ChannelType::Voice);
    assert_eq!(group.channels[1].active_voice_count, 3);

    let create_ch = CreateChannelRequest {
        name: "dev".to_string(),
        channel_type: ChannelType::Text,
    };
    assert_eq!(
        serde_json::to_value(create_ch).unwrap(),
        json!({ "name": "dev", "type": "TEXT" })
    );
}

#[test]
fn deserializes_messaging_attachments_reactions_and_dms() {
    let page_json = json!({
        "items": [
            {
                "id": "55555555-5555-4555-8555-555555555555",
                "channelId": "33333333-3333-4333-8333-333333333333",
                "author": {
                    "id": "11111111-1111-4111-8111-111111111111",
                    "username": "diego",
                    "displayName": "Diego",
                    "avatarUrl": null,
                    "online": true
                },
                "content": "Oi pessoal!",
                "attachment": {
                    "type": "IMAGE",
                    "url": "/api/v1/media/chat/img.webp?token=abc",
                    "mediaKey": "chat/img.webp",
                    "stickerId": null,
                    "label": "Screenshot",
                    "width": 1280,
                    "height": 720
                },
                "createdAt": "2026-12-25T10:00:00.000Z",
                "editedAt": "2026-12-25T10:02:00.000Z",
                "reactions": [
                    { "emoji": "🔥", "count": 2, "reactedByMe": true }
                ]
            }
        ],
        "nextCursor": "cursor-abc"
    });

    let page: ChannelMessagesResponse =
        serde_json::from_value(page_json).expect("valid channel messages page");
    assert_eq!(page.items.len(), 1);
    assert_eq!(page.next_cursor.as_deref(), Some("cursor-abc"));
    assert_eq!(
        page.items[0].attachment.as_ref().unwrap().attachment_type,
        MessageAttachmentType::Image
    );
    assert_eq!(page.items[0].reactions[0].count, 2);
    assert!(page.items[0].reactions[0].reacted_by_me);

    let send_sticker = SendMessageRequest {
        content: String::new(),
        attachment: Some(MessageAttachmentInput::Sticker {
            sticker_id: "66666666-6666-4666-8666-666666666666".to_string(),
        }),
    };
    assert_eq!(
        serde_json::to_value(&send_sticker).unwrap(),
        json!({
            "content": "",
            "attachment": {
                "type": "STICKER",
                "stickerId": "66666666-6666-4666-8666-666666666666"
            }
        })
    );

    let dm_conv_json = json!({
        "id": "77777777-7777-4777-8777-777777777777",
        "peer": {
            "id": "88888888-8888-4888-8888-888888888888",
            "username": "ana",
            "displayName": "Ana",
            "avatarUrl": null,
            "online": false
        },
        "lastMessage": {
            "id": "99999999-9999-4999-8999-999999999999",
            "senderId": "11111111-1111-4111-8111-111111111111",
            "content": "Tudo bem?",
            "attachmentType": null,
            "previewText": "Tudo bem?",
            "createdAt": "2026-12-25T11:00:00.000Z"
        },
        "lastMessageAt": "2026-12-25T11:00:00.000Z",
        "createdAt": "2026-12-25T11:00:00.000Z",
        "connectionStatus": "PENDING_SENT",
        "connectionId": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        "connectionSource": "DM_REQUEST",
        "canSendMessage": false,
        "dmBlockReason": "PENDING_ACCEPTANCE"
    });
    let conv: DirectConversationDto =
        serde_json::from_value(dm_conv_json).expect("valid dm conversation");
    assert_eq!(conv.connection_status, Some(ConnectionStatus::PendingSent));
    assert_eq!(conv.dm_block_reason, Some(DmBlockReason::PendingAcceptance));
    assert_eq!(conv.can_send_message, Some(false));
}

#[test]
fn deserializes_voice_music_soundpad_and_feed_payloads() {
    let voice_ack_json = json!({
        "room": {
            "channelId": "44444444-4444-4444-8444-444444444444",
            "maxParticipants": 10,
            "participants": [
                {
                    "userId": "11111111-1111-4111-8111-111111111111",
                    "username": "diego",
                    "displayName": "Diego",
                    "avatarUrl": null,
                    "muted": false,
                    "deafened": false,
                    "speaking": true,
                    "screenSharing": false,
                    "joinedAt": "2026-12-25T12:00:00.000Z"
                }
            ],
            "activeScreenShareUserId": null
        },
        "iceServers": [
            { "urls": "stun:stun.l.google.com:19302" },
            {
                "urls": ["turn:turn.voxa.local:3478?transport=udp", "turn:turn.voxa.local:3478?transport=tcp"],
                "username": "voxa",
                "credential": "secret"
            }
        ]
    });
    let voice_ack: VoiceJoinAck = serde_json::from_value(voice_ack_json).expect("valid voice ack");
    assert_eq!(voice_ack.room.participants.len(), 1);
    assert_eq!(voice_ack.ice_servers[0].urls.as_vec().len(), 1);
    assert_eq!(voice_ack.ice_servers[1].urls.as_vec().len(), 2);

    let music_state_json = json!({
        "channelId": "44444444-4444-4444-8444-444444444444",
        "revision": 7,
        "status": "playing",
        "currentTrack": {
            "id": "dQw4w9WgXcQ",
            "source": "youtube",
            "title": "Demo Track",
            "channelName": "Voxa FM",
            "durationSec": 212,
            "thumbnailUrl": "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
            "requestedBy": { "id": "u1", "displayName": "Diego" },
            "addedAtMs": 1735128000000u64
        },
        "queue": [],
        "maxQueueSize": 30,
        "startedAtServerMs": 1735128005000u64,
        "pausedPositionMs": null,
        "serverNowMs": 1735128015000u64,
        "positionMs": 10000,
        "durationMs": 212000,
        "streamUrl": "/api/v1/music/channels/44444444-4444-4444-8444-444444444444/stream/dQw4w9WgXcQ?token=xyz",
        "streamTokenExpiresAtMs": 1735129800000u64,
        "audioMimeType": "audio/mp4",
        "lastError": null
    });
    let music: MusicRoomStateDto =
        serde_json::from_value(music_state_json).expect("valid music state");
    assert_eq!(music.status, MusicStatus::Playing);
    assert_eq!(music.current_track.as_ref().unwrap().id, "dQw4w9WgXcQ");

    let soundpad_event_json = json!({
        "playbackId": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        "channelId": "44444444-4444-4444-8444-444444444444",
        "sound": {
            "id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
            "label": "Buzina",
            "emoji": "📣",
            "mimeType": "audio/wav",
            "sizeBytes": 120000,
            "durationMs": 1500,
            "audioUrl": "/api/v1/soundpad/assets/airhorn.wav",
            "ownerId": null,
            "isOfficial": true,
            "createdAt": "2026-12-24T09:00:00.000Z"
        },
        "triggeredBy": {
            "id": "11111111-1111-4111-8111-111111111111",
            "displayName": "Diego"
        },
        "triggeredAtMs": 1735128020000u64
    });
    let played: SoundpadPlayedEvent =
        serde_json::from_value(soundpad_event_json).expect("valid soundpad event");
    assert_eq!(played.sound.label, "Buzina");
    assert!(played.sound.is_official);

    let feed_post_json = json!({
        "id": "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
        "author": {
            "id": "11111111-1111-4111-8111-111111111111",
            "username": "diego",
            "displayName": "Diego",
            "avatarUrl": null,
            "online": true,
            "isFollowing": true
        },
        "content": "Confere esse som!",
        "imageUrl": null,
        "embed": {
            "provider": "spotify",
            "url": "https://open.spotify.com/track/123",
            "title": "Faixa Teste",
            "description": null,
            "imageUrl": "https://i.scdn.co/image/123",
            "siteName": "Spotify",
            "videoId": null,
            "embedUrl": "https://open.spotify.com/embed/track/123"
        },
        "likesCount": 5,
        "likedByMe": true,
        "commentsCount": 2,
        "createdAt": "2026-12-25T13:00:00.000Z"
    });
    let post: FeedPostDto = serde_json::from_value(feed_post_json).expect("valid feed post");
    assert_eq!(
        post.embed.as_ref().unwrap().provider,
        PostEmbedProvider::Spotify
    );
    assert_eq!(post.comments_count, 2);
}

#[test]
fn parses_ws_events_and_acks_accurately() {
    assert_eq!(PRESENCE_WS_EVENTS.update, "presence:update");
    assert_eq!(CONNECTION_WS_EVENTS.updated, "connection:updated");
    assert_eq!(
        MESSAGING_WS_EVENTS.channel_message_new,
        "channel:message:new"
    );
    assert_eq!(
        MESSAGING_WS_EVENTS.channel_message_notification,
        "channel:message:notify"
    );
    assert_eq!(MESSAGING_WS_EVENTS.dm_message_updated, "dm:message:updated");
    assert_eq!(
        VOICE_WS_EVENTS.signal_ice_candidate,
        "voice:signal:ice-candidate"
    );
    assert_eq!(MUSIC_WS_EVENTS.state_updated, "music:state:updated");
    assert_eq!(SOUNDPAD_WS_EVENTS.played, "soundpad:played");

    let presence = RealtimeEvent::from_wire(
        PRESENCE_WS_EVENTS.update,
        json!({ "userId": "11111111-1111-4111-8111-111111111111", "online": true }),
    )
    .expect("decode presence");
    match presence {
        RealtimeEvent::PresenceUpdate(ev) => {
            assert_eq!(ev.status(), PresenceStatus::Online);
        }
        other => panic!("unexpected event: {other:?}"),
    }

    let offer = RealtimeEvent::from_wire(
        VOICE_WS_EVENTS.signal_offer,
        json!({
            "channelId": "44444444-4444-4444-8444-444444444444",
            "fromUserId": "11111111-1111-4111-8111-111111111111",
            "sdp": { "type": "offer", "sdp": "v=0..." },
            "reason": "initial"
        }),
    )
    .expect("decode offer");
    assert!(matches!(
        offer,
        RealtimeEvent::VoiceSignal(VoiceSignalPayload::Offer(_))
    ));

    let ack_ok: WsAck<VoiceHeartbeatAck> = serde_json::from_value(json!({
        "ok": true,
        "data": { "serverTime": "2026-12-25T14:00:00.000Z" }
    }))
    .expect("decode ok ack");
    assert_eq!(
        ack_ok.into_result().unwrap().server_time,
        "2026-12-25T14:00:00.000Z"
    );

    let ack_err: WsAck<VoiceHeartbeatAck> = serde_json::from_value(json!({
        "ok": false,
        "error": {
            "code": "DM_REQUEST_PENDING_ACCEPTANCE",
            "message": "Aguardando aceite"
        }
    }))
    .expect("decode err ack");
    match ack_err.into_result() {
        Err(DomainError::ApiError { code, message, .. }) => {
            assert_eq!(code, "DM_REQUEST_PENDING_ACCEPTANCE");
            assert_eq!(message, "Aguardando aceite");
        }
        other => panic!("expected ApiError, got {other:?}"),
    }
}

#[test]
fn app_preferences_supports_defaults_and_partial_json() {
    let prefs: AppPreferences = serde_json::from_value(json!({
        "darkMode": false,
        "participantVolumes": { "u-1": 0.5 }
    }))
    .expect("deserialize partial preferences");

    assert_eq!(prefs.api_base_url, DEFAULT_API_BASE_URL);
    assert_eq!(prefs.ws_base_url, DEFAULT_WS_BASE_URL);
    assert!(!prefs.dark_mode);
    assert!((prefs.music_volume - 0.7).abs() < f32::EPSILON);
    assert_eq!(prefs.participant_volumes.get("u-1"), Some(&0.5));
}

#[test]
fn port_traits_are_object_safe_and_send_sync() {
    fn assert_send_sync<T: Send + Sync>() {}
    assert_send_sync::<Arc<dyn VoxaApiPort>>();
    assert_send_sync::<Arc<dyn RealtimePort>>();
    assert_send_sync::<Arc<dyn StoragePort>>();
    assert_send_sync::<Arc<dyn AudioEnginePort>>();
}
