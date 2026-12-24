import type { VoiceParticipantDto } from '@voxa/contracts';

export interface VoiceParticipantProps {
  userId: string;
  socketId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  muted: boolean;
  deafened: boolean;
  speaking: boolean;
  screenSharing: boolean;
  joinedAt: string;
  lastHeartbeatAt: number;
}

export class VoiceParticipant {
  private readonly props: VoiceParticipantProps;

  constructor(props: VoiceParticipantProps) {
    this.props = { ...props };
  }

  get userId(): string {
    return this.props.userId;
  }

  get socketId(): string {
    return this.props.socketId;
  }

  get username(): string {
    return this.props.username;
  }

  get displayName(): string {
    return this.props.displayName;
  }

  get avatarUrl(): string | null {
    return this.props.avatarUrl;
  }

  get muted(): boolean {
    return this.props.muted;
  }

  get deafened(): boolean {
    return this.props.deafened;
  }

  get speaking(): boolean {
    return this.props.speaking;
  }

  get screenSharing(): boolean {
    return this.props.screenSharing;
  }

  get joinedAt(): string {
    return this.props.joinedAt;
  }

  get lastHeartbeatAt(): number {
    return this.props.lastHeartbeatAt;
  }

  withState(patch: {
    muted?: boolean;
    deafened?: boolean;
    speaking?: boolean;
    screenSharing?: boolean;
  }): VoiceParticipant {
    const nextDeafened = patch.deafened ?? this.props.deafened;
    const nextMuted = nextDeafened ? true : (patch.muted ?? this.props.muted);
    const nextSpeaking = nextMuted ? false : (patch.speaking ?? this.props.speaking);
    const nextScreenSharing = patch.screenSharing ?? this.props.screenSharing;

    return new VoiceParticipant({
      ...this.props,
      muted: nextMuted,
      deafened: nextDeafened,
      speaking: nextSpeaking,
      screenSharing: nextScreenSharing,
    });
  }

  withHeartbeat(nowMs: number): VoiceParticipant {
    return new VoiceParticipant({
      ...this.props,
      lastHeartbeatAt: nowMs,
    });
  }

  toDto(): VoiceParticipantDto {
    return {
      userId: this.props.userId,
      username: this.props.username,
      displayName: this.props.displayName,
      avatarUrl: this.props.avatarUrl,
      muted: this.props.muted,
      deafened: this.props.deafened,
      speaking: this.props.speaking,
      screenSharing: this.props.screenSharing,
      joinedAt: this.props.joinedAt,
    };
  }
}
