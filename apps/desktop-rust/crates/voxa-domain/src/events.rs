use serde::{Deserialize, Serialize};

use crate::errors::{DomainError, DomainResult};
use crate::models::{
    ChannelDto, ChannelMessageNewEvent, ChannelMessageNotifyEvent, ChannelMessageUpdatedEvent,
    ConnectionUpdatedEvent, DirectMessageNewEvent, DirectMessageUpdatedEvent, GroupSummaryDto,
    MessageReactionDto, MusicRoomStateDto, PresenceUpdateEvent, SoundpadPlayedEvent,
    VoiceChannelOccupancyEvent, VoicePeerJoinedEvent, VoicePeerLeftEvent, VoicePeerStateEvent,
    VoiceScreenStartedEvent, VoiceScreenStoppedEvent, VoiceSessionReplacedEvent,
    VoiceSignalAnswerEvent, VoiceSignalIceCandidateEvent, VoiceSignalOfferEvent,
    VoiceSignalPayload,
};

/// Exact Socket.IO event names from `packages/contracts/src/auth/auth.contracts.ts`.
#[derive(Debug, Clone, Copy)]
pub struct PresenceWsEvents {
    pub update: &'static str,
}

pub const PRESENCE_WS_EVENTS: PresenceWsEvents = PresenceWsEvents {
    update: "presence:update",
};

/// Exact Socket.IO event names from `packages/contracts/src/connections/connections.contracts.ts`.
#[derive(Debug, Clone, Copy)]
pub struct ConnectionWsEvents {
    pub updated: &'static str,
}

pub const CONNECTION_WS_EVENTS: ConnectionWsEvents = ConnectionWsEvents {
    updated: "connection:updated",
};

/// Group/channel broadcast event names.
///
/// The NestJS server joins authenticated sockets to `group:{groupId}` rooms
/// (via `GroupsWsHandler`) to broadcast `channel:message:notify` and `voice:channel:occupancy`.
/// `group:updated` and `channel:updated` are reserved for live group/channel metadata updates.
#[derive(Debug, Clone, Copy)]
pub struct GroupsWsEvents {
    pub group_updated: &'static str,
    pub channel_updated: &'static str,
}

pub const GROUPS_WS_EVENTS: GroupsWsEvents = GroupsWsEvents {
    group_updated: "group:updated",
    channel_updated: "channel:updated",
};

/// Exact Socket.IO event names from `packages/contracts/src/messaging/messaging.contracts.ts`.
#[derive(Debug, Clone, Copy)]
pub struct MessagingWsEvents {
    pub channel_subscribe: &'static str,
    pub channel_unsubscribe: &'static str,
    pub channel_message_send: &'static str,
    pub channel_message_new: &'static str,
    pub channel_message_notification: &'static str,
    pub channel_message_edit: &'static str,
    pub channel_message_updated: &'static str,
    pub channel_message_deleted: &'static str,
    pub dm_message_send: &'static str,
    pub dm_message_new: &'static str,
    pub dm_message_edit: &'static str,
    pub dm_message_updated: &'static str,
    pub dm_message_deleted: &'static str,
    pub message_reaction_updated: &'static str,
}

pub const MESSAGING_WS_EVENTS: MessagingWsEvents = MessagingWsEvents {
    channel_subscribe: "channel:subscribe",
    channel_unsubscribe: "channel:unsubscribe",
    channel_message_send: "channel:message:send",
    channel_message_new: "channel:message:new",
    channel_message_notification: "channel:message:notify",
    channel_message_edit: "channel:message:edit",
    channel_message_updated: "channel:message:updated",
    channel_message_deleted: "channel:message:deleted",
    dm_message_send: "dm:message:send",
    dm_message_new: "dm:message:new",
    dm_message_edit: "dm:message:edit",
    dm_message_updated: "dm:message:updated",
    dm_message_deleted: "dm:message:deleted",
    message_reaction_updated: "message:reaction:updated",
};

/// Exact Socket.IO event names from `packages/contracts/src/voice/voice.contracts.ts`.
#[derive(Debug, Clone, Copy)]
pub struct VoiceWsEvents {
    pub join: &'static str,
    pub leave: &'static str,
    pub heartbeat: &'static str,
    pub state_update: &'static str,
    pub peer_joined: &'static str,
    pub peer_left: &'static str,
    pub peer_state: &'static str,
    pub channel_occupancy: &'static str,
    pub session_replaced: &'static str,
    pub signal_offer: &'static str,
    pub signal_answer: &'static str,
    pub signal_ice_candidate: &'static str,
    pub screen_start: &'static str,
    pub screen_stop: &'static str,
    pub screen_started: &'static str,
    pub screen_stopped: &'static str,
}

pub const VOICE_WS_EVENTS: VoiceWsEvents = VoiceWsEvents {
    join: "voice:join",
    leave: "voice:leave",
    heartbeat: "voice:heartbeat",
    state_update: "voice:state:update",
    peer_joined: "voice:peer:joined",
    peer_left: "voice:peer:left",
    peer_state: "voice:peer:state",
    channel_occupancy: "voice:channel:occupancy",
    session_replaced: "voice:session:replaced",
    signal_offer: "voice:signal:offer",
    signal_answer: "voice:signal:answer",
    signal_ice_candidate: "voice:signal:ice-candidate",
    screen_start: "voice:screen:start",
    screen_stop: "voice:screen:stop",
    screen_started: "voice:screen:started",
    screen_stopped: "voice:screen:stopped",
};

/// Exact Socket.IO event names from `packages/contracts/src/music/music.contracts.ts`.
#[derive(Debug, Clone, Copy)]
pub struct MusicWsEvents {
    pub state_get: &'static str,
    pub queue_add: &'static str,
    pub playback_pause: &'static str,
    pub playback_resume: &'static str,
    pub playback_skip: &'static str,
    pub playback_seek: &'static str,
    pub queue_remove: &'static str,
    pub playback_stop: &'static str,
    pub state_updated: &'static str,
}

pub const MUSIC_WS_EVENTS: MusicWsEvents = MusicWsEvents {
    state_get: "music:state:get",
    queue_add: "music:queue:add",
    playback_pause: "music:playback:pause",
    playback_resume: "music:playback:resume",
    playback_skip: "music:playback:skip",
    playback_seek: "music:playback:seek",
    queue_remove: "music:queue:remove",
    playback_stop: "music:playback:stop",
    state_updated: "music:state:updated",
};

/// Exact Socket.IO event names from `packages/contracts/src/soundpad/soundpad.contracts.ts`.
#[derive(Debug, Clone, Copy)]
pub struct SoundpadWsEvents {
    pub play: &'static str,
    pub played: &'static str,
}

pub const SOUNDPAD_WS_EVENTS: SoundpadWsEvents = SoundpadWsEvents {
    play: "soundpad:play",
    played: "soundpad:played",
};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelMessageDeletedEvent {
    pub channel_id: String,
    pub message_id: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectMessageDeletedEvent {
    pub conversation_id: String,
    pub message_id: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MessageReactionUpdatedEvent {
    #[serde(default)]
    pub channel_id: Option<String>,
    #[serde(default)]
    pub conversation_id: Option<String>,
    pub message_id: String,
    #[serde(default)]
    pub reactions: Vec<MessageReactionDto>,
}

/// Typed realtime events emitted by the Voxa Socket.IO server or connection lifecycle.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub enum RealtimeEvent {
    Connected,
    Disconnected {
        reason: Option<String>,
    },
    PresenceUpdate(PresenceUpdateEvent),
    ConnectionUpdated(ConnectionUpdatedEvent),
    ChannelMessageNew(ChannelMessageNewEvent),
    ChannelMessageNotify(ChannelMessageNotifyEvent),
    ChannelMessageUpdated(ChannelMessageUpdatedEvent),
    ChannelMessageDeleted(ChannelMessageDeletedEvent),
    DirectMessageNew(DirectMessageNewEvent),
    DirectMessageUpdated(DirectMessageUpdatedEvent),
    DirectMessageDeleted(DirectMessageDeletedEvent),
    MessageReactionUpdated(MessageReactionUpdatedEvent),
    VoicePeerJoined(VoicePeerJoinedEvent),
    VoicePeerLeft(VoicePeerLeftEvent),
    VoicePeerState(VoicePeerStateEvent),
    VoiceChannelOccupancy(VoiceChannelOccupancyEvent),
    VoiceSessionReplaced(VoiceSessionReplacedEvent),
    VoiceSignal(VoiceSignalPayload),
    VoiceScreenStarted(VoiceScreenStartedEvent),
    VoiceScreenStopped(VoiceScreenStoppedEvent),
    MusicStateUpdated(MusicRoomStateDto),
    SoundpadPlayed(SoundpadPlayedEvent),
    GroupUpdated(GroupSummaryDto),
    ChannelUpdated(ChannelDto),
    Unknown {
        event: String,
        payload: serde_json::Value,
    },
}

impl RealtimeEvent {
    /// Parses a raw Socket.IO `(event_name, json_payload)` frame into a typed `RealtimeEvent`.
    pub fn from_wire(event: &str, payload: serde_json::Value) -> DomainResult<Self> {
        let parse_err = |err: serde_json::Error| {
            DomainError::Realtime(format!("Failed to decode event '{event}': {err}"))
        };

        if event == PRESENCE_WS_EVENTS.update {
            return Ok(Self::PresenceUpdate(
                serde_json::from_value(payload).map_err(parse_err)?,
            ));
        }
        if event == CONNECTION_WS_EVENTS.updated {
            return Ok(Self::ConnectionUpdated(
                serde_json::from_value(payload).map_err(parse_err)?,
            ));
        }
        if event == MESSAGING_WS_EVENTS.channel_message_new {
            return Ok(Self::ChannelMessageNew(
                serde_json::from_value(payload).map_err(parse_err)?,
            ));
        }
        if event == MESSAGING_WS_EVENTS.channel_message_notification {
            return Ok(Self::ChannelMessageNotify(
                serde_json::from_value(payload).map_err(parse_err)?,
            ));
        }
        if event == MESSAGING_WS_EVENTS.channel_message_updated {
            return Ok(Self::ChannelMessageUpdated(
                serde_json::from_value(payload).map_err(parse_err)?,
            ));
        }
        if event == MESSAGING_WS_EVENTS.channel_message_deleted {
            return Ok(Self::ChannelMessageDeleted(
                serde_json::from_value(payload).map_err(parse_err)?,
            ));
        }
        if event == MESSAGING_WS_EVENTS.dm_message_new {
            return Ok(Self::DirectMessageNew(
                serde_json::from_value(payload).map_err(parse_err)?,
            ));
        }
        if event == MESSAGING_WS_EVENTS.dm_message_updated {
            return Ok(Self::DirectMessageUpdated(
                serde_json::from_value(payload).map_err(parse_err)?,
            ));
        }
        if event == MESSAGING_WS_EVENTS.dm_message_deleted {
            return Ok(Self::DirectMessageDeleted(
                serde_json::from_value(payload).map_err(parse_err)?,
            ));
        }
        if event == MESSAGING_WS_EVENTS.message_reaction_updated {
            return Ok(Self::MessageReactionUpdated(
                serde_json::from_value(payload).map_err(parse_err)?,
            ));
        }
        if event == VOICE_WS_EVENTS.peer_joined {
            return Ok(Self::VoicePeerJoined(
                serde_json::from_value(payload).map_err(parse_err)?,
            ));
        }
        if event == VOICE_WS_EVENTS.peer_left {
            return Ok(Self::VoicePeerLeft(
                serde_json::from_value(payload).map_err(parse_err)?,
            ));
        }
        if event == VOICE_WS_EVENTS.peer_state {
            return Ok(Self::VoicePeerState(
                serde_json::from_value(payload).map_err(parse_err)?,
            ));
        }
        if event == VOICE_WS_EVENTS.channel_occupancy {
            return Ok(Self::VoiceChannelOccupancy(
                serde_json::from_value(payload).map_err(parse_err)?,
            ));
        }
        if event == VOICE_WS_EVENTS.session_replaced {
            return Ok(Self::VoiceSessionReplaced(
                serde_json::from_value(payload).map_err(parse_err)?,
            ));
        }
        if event == VOICE_WS_EVENTS.signal_offer {
            let offer: VoiceSignalOfferEvent =
                serde_json::from_value(payload).map_err(parse_err)?;
            return Ok(Self::VoiceSignal(VoiceSignalPayload::Offer(offer)));
        }
        if event == VOICE_WS_EVENTS.signal_answer {
            let answer: VoiceSignalAnswerEvent =
                serde_json::from_value(payload).map_err(parse_err)?;
            return Ok(Self::VoiceSignal(VoiceSignalPayload::Answer(answer)));
        }
        if event == VOICE_WS_EVENTS.signal_ice_candidate {
            let candidate: VoiceSignalIceCandidateEvent =
                serde_json::from_value(payload).map_err(parse_err)?;
            return Ok(Self::VoiceSignal(VoiceSignalPayload::IceCandidate(
                candidate,
            )));
        }
        if event == VOICE_WS_EVENTS.screen_started {
            return Ok(Self::VoiceScreenStarted(
                serde_json::from_value(payload).map_err(parse_err)?,
            ));
        }
        if event == VOICE_WS_EVENTS.screen_stopped {
            return Ok(Self::VoiceScreenStopped(
                serde_json::from_value(payload).map_err(parse_err)?,
            ));
        }
        if event == MUSIC_WS_EVENTS.state_updated {
            return Ok(Self::MusicStateUpdated(
                serde_json::from_value(payload).map_err(parse_err)?,
            ));
        }
        if event == SOUNDPAD_WS_EVENTS.played {
            return Ok(Self::SoundpadPlayed(
                serde_json::from_value(payload).map_err(parse_err)?,
            ));
        }
        if event == GROUPS_WS_EVENTS.group_updated {
            return Ok(Self::GroupUpdated(
                serde_json::from_value(payload).map_err(parse_err)?,
            ));
        }
        if event == GROUPS_WS_EVENTS.channel_updated {
            return Ok(Self::ChannelUpdated(
                serde_json::from_value(payload).map_err(parse_err)?,
            ));
        }

        Ok(Self::Unknown {
            event: event.to_string(),
            payload,
        })
    }
}
