import type { VoiceParticipantDto, VoiceRoomStateDto } from '@voxa/contracts';

export const VOICE_ROOM_STATE_PORT = Symbol('VOICE_ROOM_STATE_PORT');

export interface JoinVoiceParticipantInput {
  userId: string;
  socketId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  muted: boolean;
  deafened: boolean;
  joinedAt: string;
  nowMs: number;
}

export interface ReplacedPreviousSession {
  channelId: string;
  groupId: string;
  previousSocketId: string;
  clearedScreenShare: boolean;
  roomState: VoiceRoomStateDto;
}

export interface TryJoinRoomResult {
  groupId: string;
  room: VoiceRoomStateDto;
  participant: VoiceParticipantDto;
  replacedSession: ReplacedPreviousSession | null;
}

export interface LeaveRoomResult {
  channelId: string;
  groupId: string;
  userId: string;
  socketId: string;
  clearedScreenShare: boolean;
  roomState: VoiceRoomStateDto;
}

export interface UpdateVoiceStateResult {
  groupId: string;
  participant: VoiceParticipantDto;
  roomState: VoiceRoomStateDto;
}

export interface ScreenShareMutationResult {
  groupId: string;
  roomState: VoiceRoomStateDto;
}

export interface VoiceRoomStatePort {
  tryJoinRoom(
    channelId: string,
    groupId: string,
    maxParticipants: number,
    input: JoinVoiceParticipantInput,
  ): TryJoinRoomResult;

  leaveRoom(channelId: string, userId: string, socketId?: string): LeaveRoomResult;

  leaveBySocketId(socketId: string): LeaveRoomResult | null;

  updateState(
    channelId: string,
    userId: string,
    patch: { muted?: boolean; deafened?: boolean; speaking?: boolean },
  ): UpdateVoiceStateResult;

  heartbeat(channelId: string, userId: string, socketId: string, nowMs: number): void;

  tryStartScreenShare(channelId: string, userId: string): ScreenShareMutationResult;

  stopScreenShare(channelId: string, userId: string): ScreenShareMutationResult;

  getParticipantSocketInRoom(channelId: string, userId: string): string | null;

  isUserInRoom(channelId: string, userId: string): boolean;

  getRoomState(channelId: string, defaultMaxParticipants?: number): VoiceRoomStateDto;

  removeStaleSessions(nowMs: number, ttlMs: number): LeaveRoomResult[];
}
