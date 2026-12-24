import { z } from 'zod';

export const VOICE_MAX_PARTICIPANTS = 10;

export const iceServerDtoSchema = z.object({
  urls: z.union([z.string(), z.array(z.string())]),
  username: z.string().optional(),
  credential: z.string().optional(),
});
export type IceServerDto = z.infer<typeof iceServerDtoSchema>;

export const iceServersResponseSchema = z.object({
  iceServers: z.array(iceServerDtoSchema),
});
export type IceServersResponseDto = z.infer<typeof iceServersResponseSchema>;

export const voiceParticipantDtoSchema = z.object({
  userId: z.string().uuid(),
  username: z.string(),
  displayName: z.string(),
  avatarUrl: z.string().nullable(),
  muted: z.boolean(),
  deafened: z.boolean(),
  speaking: z.boolean(),
  screenSharing: z.boolean(),
  joinedAt: z.string(),
});
export type VoiceParticipantDto = z.infer<typeof voiceParticipantDtoSchema>;

export const voiceRoomStateDtoSchema = z.object({
  channelId: z.string().uuid(),
  maxParticipants: z.number().int().min(1).max(VOICE_MAX_PARTICIPANTS),
  participants: z.array(voiceParticipantDtoSchema),
  activeScreenShareUserId: z.string().uuid().nullable(),
});
export type VoiceRoomStateDto = z.infer<typeof voiceRoomStateDtoSchema>;

export const rtcSessionDescriptionInitSchema = z.object({
  type: z.enum(['offer', 'answer', 'pranswer', 'rollback']),
  sdp: z.string().max(65536).optional(),
});
export type RtcSessionDescriptionDto = z.infer<typeof rtcSessionDescriptionInitSchema>;

export const rtcIceCandidateInitSchema = z.object({
  candidate: z.string().max(4096).optional(),
  sdpMid: z.string().max(64).nullable().optional(),
  sdpMLineIndex: z.number().int().min(0).max(65535).nullable().optional(),
  usernameFragment: z.string().max(256).nullable().optional(),
});
export type RtcIceCandidateDto = z.infer<typeof rtcIceCandidateInitSchema>;

// Client -> Server payloads
export const voiceJoinPayloadSchema = z.object({
  channelId: z.string().uuid(),
  muted: z.boolean().optional(),
  deafened: z.boolean().optional(),
});
export type VoiceJoinPayload = z.infer<typeof voiceJoinPayloadSchema>;

export const voiceJoinAckDataSchema = z.object({
  room: voiceRoomStateDtoSchema,
  iceServers: z.array(iceServerDtoSchema),
});
export type VoiceJoinAckData = z.infer<typeof voiceJoinAckDataSchema>;

export const voiceLeavePayloadSchema = z.object({
  channelId: z.string().uuid(),
});
export type VoiceLeavePayload = z.infer<typeof voiceLeavePayloadSchema>;

export const voiceHeartbeatPayloadSchema = z.object({
  channelId: z.string().uuid(),
});
export type VoiceHeartbeatPayload = z.infer<typeof voiceHeartbeatPayloadSchema>;

export const voiceHeartbeatAckDataSchema = z.object({
  serverTime: z.string(),
});
export type VoiceHeartbeatAckData = z.infer<typeof voiceHeartbeatAckDataSchema>;

export const voiceStateUpdatePayloadSchema = z.object({
  channelId: z.string().uuid(),
  muted: z.boolean().optional(),
  deafened: z.boolean().optional(),
  speaking: z.boolean().optional(),
});
export type VoiceStateUpdatePayload = z.infer<typeof voiceStateUpdatePayloadSchema>;

export const voiceSignalReasonSchema = z.enum(['initial', 'renegotiate']);
export type VoiceSignalReason = z.infer<typeof voiceSignalReasonSchema>;

export const voiceSignalOfferPayloadSchema = z.object({
  channelId: z.string().uuid(),
  targetUserId: z.string().uuid(),
  sdp: rtcSessionDescriptionInitSchema,
  reason: voiceSignalReasonSchema,
});
export type VoiceSignalOfferPayload = z.infer<typeof voiceSignalOfferPayloadSchema>;

export const voiceSignalOfferEventSchema = z.object({
  channelId: z.string().uuid(),
  fromUserId: z.string().uuid(),
  sdp: rtcSessionDescriptionInitSchema,
  reason: voiceSignalReasonSchema,
});
export type VoiceSignalOfferEvent = z.infer<typeof voiceSignalOfferEventSchema>;

export const voiceSignalAnswerPayloadSchema = z.object({
  channelId: z.string().uuid(),
  targetUserId: z.string().uuid(),
  sdp: rtcSessionDescriptionInitSchema,
});
export type VoiceSignalAnswerPayload = z.infer<typeof voiceSignalAnswerPayloadSchema>;

export const voiceSignalAnswerEventSchema = z.object({
  channelId: z.string().uuid(),
  fromUserId: z.string().uuid(),
  sdp: rtcSessionDescriptionInitSchema,
});
export type VoiceSignalAnswerEvent = z.infer<typeof voiceSignalAnswerEventSchema>;

export const voiceSignalIceCandidatePayloadSchema = z.object({
  channelId: z.string().uuid(),
  targetUserId: z.string().uuid(),
  candidate: rtcIceCandidateInitSchema,
});
export type VoiceSignalIceCandidatePayload = z.infer<
  typeof voiceSignalIceCandidatePayloadSchema
>;

export const voiceSignalIceCandidateEventSchema = z.object({
  channelId: z.string().uuid(),
  fromUserId: z.string().uuid(),
  candidate: rtcIceCandidateInitSchema,
});
export type VoiceSignalIceCandidateEvent = z.infer<
  typeof voiceSignalIceCandidateEventSchema
>;

export const voiceScreenStartPayloadSchema = z.object({
  channelId: z.string().uuid(),
});
export type VoiceScreenStartPayload = z.infer<typeof voiceScreenStartPayloadSchema>;

export const voiceScreenStopPayloadSchema = z.object({
  channelId: z.string().uuid(),
});
export type VoiceScreenStopPayload = z.infer<typeof voiceScreenStopPayloadSchema>;

// Server -> Client broadcast events
export const voicePeerJoinedEventSchema = z.object({
  channelId: z.string().uuid(),
  participant: voiceParticipantDtoSchema,
});
export type VoicePeerJoinedEvent = z.infer<typeof voicePeerJoinedEventSchema>;

export const voiceLeaveReasonSchema = z.enum([
  'left',
  'disconnect',
  'timeout',
  'replaced',
]);
export type VoiceLeaveReason = z.infer<typeof voiceLeaveReasonSchema>;

export const voicePeerLeftEventSchema = z.object({
  channelId: z.string().uuid(),
  userId: z.string().uuid(),
  reason: voiceLeaveReasonSchema,
});
export type VoicePeerLeftEvent = z.infer<typeof voicePeerLeftEventSchema>;

export const voicePeerStateEventSchema = z.object({
  channelId: z.string().uuid(),
  userId: z.string().uuid(),
  muted: z.boolean(),
  deafened: z.boolean(),
  speaking: z.boolean(),
});
export type VoicePeerStateEvent = z.infer<typeof voicePeerStateEventSchema>;

export const voiceChannelOccupancyEventSchema = z.object({
  groupId: z.string().uuid(),
  channelId: z.string().uuid(),
  participants: z.array(voiceParticipantDtoSchema),
  activeScreenShareUserId: z.string().uuid().nullable(),
});
export type VoiceChannelOccupancyEvent = z.infer<typeof voiceChannelOccupancyEventSchema>;

export const voiceSessionReplacedEventSchema = z.object({
  previousChannelId: z.string().uuid(),
  newChannelId: z.string().uuid(),
});
export type VoiceSessionReplacedEvent = z.infer<typeof voiceSessionReplacedEventSchema>;

export const voiceScreenStartedEventSchema = z.object({
  channelId: z.string().uuid(),
  userId: z.string().uuid(),
});
export type VoiceScreenStartedEvent = z.infer<typeof voiceScreenStartedEventSchema>;

export const voiceScreenStopReasonSchema = z.enum(['stopped', 'disconnect', 'timeout']);
export type VoiceScreenStopReason = z.infer<typeof voiceScreenStopReasonSchema>;

export const voiceScreenStoppedEventSchema = z.object({
  channelId: z.string().uuid(),
  userId: z.string().uuid(),
  reason: voiceScreenStopReasonSchema,
});
export type VoiceScreenStoppedEvent = z.infer<typeof voiceScreenStoppedEventSchema>;

export const VOICE_WS_EVENTS = {
  JOIN: 'voice:join',
  LEAVE: 'voice:leave',
  HEARTBEAT: 'voice:heartbeat',
  STATE_UPDATE: 'voice:state:update',
  PEER_JOINED: 'voice:peer:joined',
  PEER_LEFT: 'voice:peer:left',
  PEER_STATE: 'voice:peer:state',
  CHANNEL_OCCUPANCY: 'voice:channel:occupancy',
  SESSION_REPLACED: 'voice:session:replaced',
  SIGNAL_OFFER: 'voice:signal:offer',
  SIGNAL_ANSWER: 'voice:signal:answer',
  SIGNAL_ICE_CANDIDATE: 'voice:signal:ice-candidate',
  SCREEN_START: 'voice:screen:start',
  SCREEN_STOP: 'voice:screen:stop',
  SCREEN_STARTED: 'voice:screen:started',
  SCREEN_STOPPED: 'voice:screen:stopped',
} as const;
