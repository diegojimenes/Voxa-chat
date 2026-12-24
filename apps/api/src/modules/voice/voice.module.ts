import { Global, Module } from '@nestjs/common';
import {
  CHANNEL_ACCESS_PORT,
  type ChannelAccessPort,
} from '../../shared/domain/ports/channel-access.port';
import { CLOCK_PORT, type ClockPort } from '../../shared/domain/ports/clock.port';
import {
  GROUP_MEMBERSHIP_CHECKER_PORT,
  type GroupMembershipCheckerPort,
} from '../../shared/domain/ports/group-membership-checker.port';
import {
  REALTIME_EMITTER_PORT,
  type RealtimeEmitterPort,
} from '../../shared/domain/ports/realtime-emitter.port';
import { VOICE_OCCUPANCY_READER_PORT } from '../../shared/domain/ports/voice-occupancy-reader.port';
import { ENV_CONFIG, type EnvConfig } from '../../shared/infrastructure/config/env.config';
import {
  USER_PROFILE_READER_PORT,
  type UserProfileReaderPort,
} from '../auth/domain/ports/user-profile-reader.port';
import { CleanupStaleVoiceSessionsUseCase } from './application/use-cases/cleanup-stale-voice-sessions.use-case';
import { GetIceServersUseCase } from './application/use-cases/get-ice-servers.use-case';
import { GetVoiceRoomStateUseCase } from './application/use-cases/get-voice-room-state.use-case';
import { JoinVoiceRoomUseCase } from './application/use-cases/join-voice-room.use-case';
import { LeaveVoiceRoomUseCase } from './application/use-cases/leave-voice-room.use-case';
import { ProcessVoiceHeartbeatUseCase } from './application/use-cases/process-voice-heartbeat.use-case';
import { RelayWebRtcSignalUseCase } from './application/use-cases/relay-webrtc-signal.use-case';
import { StartScreenShareUseCase } from './application/use-cases/start-screen-share.use-case';
import { StopScreenShareUseCase } from './application/use-cases/stop-screen-share.use-case';
import { UpdateVoiceStateUseCase } from './application/use-cases/update-voice-state.use-case';
import { ICE_CONFIG_PORT, type IceConfigPort } from './domain/ports/ice-config.port';
import {
  VOICE_ROOM_LIFECYCLE_PORT,
  type VoiceRoomLifecyclePort,
} from './domain/ports/voice-room-lifecycle.port';
import {
  VOICE_ROOM_STATE_PORT,
  type VoiceRoomStatePort,
} from './domain/ports/voice-room-state.port';
import { InMemoryVoiceRoomLifecycleBus } from './infrastructure/events/in-memory-voice-room-lifecycle.bus';
import { EnvIceConfigProvider } from './infrastructure/ice/env-ice-config.provider';
import { VoiceHeartbeatSweeper } from './infrastructure/scheduler/voice-heartbeat.sweeper';
import { InMemoryVoiceRoomStore } from './infrastructure/state/in-memory-voice-room.store';
import { VoiceController } from './presentation/voice.controller';
import { VoiceWsHandler } from './presentation/voice.ws-handler';

@Global()
@Module({
  controllers: [VoiceController],
  providers: [
    InMemoryVoiceRoomStore,
    {
      provide: VOICE_ROOM_STATE_PORT,
      useExisting: InMemoryVoiceRoomStore,
    },
    {
      provide: VOICE_OCCUPANCY_READER_PORT,
      useExisting: InMemoryVoiceRoomStore,
    },
    {
      provide: ICE_CONFIG_PORT,
      useClass: EnvIceConfigProvider,
    },
    InMemoryVoiceRoomLifecycleBus,
    {
      provide: VOICE_ROOM_LIFECYCLE_PORT,
      useExisting: InMemoryVoiceRoomLifecycleBus,
    },
    {
      provide: JoinVoiceRoomUseCase,
      inject: [
        VOICE_ROOM_STATE_PORT,
        ICE_CONFIG_PORT,
        USER_PROFILE_READER_PORT,
        REALTIME_EMITTER_PORT,
        CLOCK_PORT,
        ENV_CONFIG,
        { token: CHANNEL_ACCESS_PORT, optional: true },
        { token: GROUP_MEMBERSHIP_CHECKER_PORT, optional: true },
        { token: VOICE_ROOM_LIFECYCLE_PORT, optional: true },
      ],
      useFactory: (
        roomState: VoiceRoomStatePort,
        iceConfig: IceConfigPort,
        userProfiles: UserProfileReaderPort,
        realtime: RealtimeEmitterPort,
        clock: ClockPort,
        env: EnvConfig,
        channelAccess?: ChannelAccessPort,
        groupMembership?: GroupMembershipCheckerPort,
        lifecycle?: VoiceRoomLifecyclePort,
      ) =>
        new JoinVoiceRoomUseCase(
          roomState,
          iceConfig,
          userProfiles,
          realtime,
          clock,
          env.VOICE_MAX_PARTICIPANTS,
          channelAccess,
          groupMembership,
          lifecycle,
        ),
    },
    {
      provide: LeaveVoiceRoomUseCase,
      inject: [VOICE_ROOM_STATE_PORT, REALTIME_EMITTER_PORT, { token: VOICE_ROOM_LIFECYCLE_PORT, optional: true }],
      useFactory: (
        roomState: VoiceRoomStatePort,
        realtime: RealtimeEmitterPort,
        lifecycle?: VoiceRoomLifecyclePort,
      ) => new LeaveVoiceRoomUseCase(roomState, realtime, lifecycle),
    },
    {
      provide: UpdateVoiceStateUseCase,
      inject: [VOICE_ROOM_STATE_PORT, REALTIME_EMITTER_PORT],
      useFactory: (roomState: VoiceRoomStatePort, realtime: RealtimeEmitterPort) =>
        new UpdateVoiceStateUseCase(roomState, realtime),
    },
    {
      provide: RelayWebRtcSignalUseCase,
      inject: [VOICE_ROOM_STATE_PORT, REALTIME_EMITTER_PORT],
      useFactory: (roomState: VoiceRoomStatePort, realtime: RealtimeEmitterPort) =>
        new RelayWebRtcSignalUseCase(roomState, realtime),
    },
    {
      provide: StartScreenShareUseCase,
      inject: [VOICE_ROOM_STATE_PORT, REALTIME_EMITTER_PORT],
      useFactory: (roomState: VoiceRoomStatePort, realtime: RealtimeEmitterPort) =>
        new StartScreenShareUseCase(roomState, realtime),
    },
    {
      provide: StopScreenShareUseCase,
      inject: [VOICE_ROOM_STATE_PORT, REALTIME_EMITTER_PORT],
      useFactory: (roomState: VoiceRoomStatePort, realtime: RealtimeEmitterPort) =>
        new StopScreenShareUseCase(roomState, realtime),
    },
    {
      provide: ProcessVoiceHeartbeatUseCase,
      inject: [VOICE_ROOM_STATE_PORT, CLOCK_PORT],
      useFactory: (roomState: VoiceRoomStatePort, clock: ClockPort) =>
        new ProcessVoiceHeartbeatUseCase(roomState, clock),
    },
    {
      provide: CleanupStaleVoiceSessionsUseCase,
      inject: [
        VOICE_ROOM_STATE_PORT,
        REALTIME_EMITTER_PORT,
        CLOCK_PORT,
        ENV_CONFIG,
        { token: VOICE_ROOM_LIFECYCLE_PORT, optional: true },
      ],
      useFactory: (
        roomState: VoiceRoomStatePort,
        realtime: RealtimeEmitterPort,
        clock: ClockPort,
        env: EnvConfig,
        lifecycle?: VoiceRoomLifecyclePort,
      ) =>
        new CleanupStaleVoiceSessionsUseCase(
          roomState,
          realtime,
          clock,
          env.VOICE_HEARTBEAT_TTL_MS,
          lifecycle,
        ),
    },
    {
      provide: GetVoiceRoomStateUseCase,
      inject: [
        VOICE_ROOM_STATE_PORT,
        ENV_CONFIG,
        { token: CHANNEL_ACCESS_PORT, optional: true },
        { token: GROUP_MEMBERSHIP_CHECKER_PORT, optional: true },
      ],
      useFactory: (
        roomState: VoiceRoomStatePort,
        env: EnvConfig,
        channelAccess?: ChannelAccessPort,
        groupMembership?: GroupMembershipCheckerPort,
      ) =>
        new GetVoiceRoomStateUseCase(
          roomState,
          env.VOICE_MAX_PARTICIPANTS,
          channelAccess,
          groupMembership,
        ),
    },
    {
      provide: GetIceServersUseCase,
      inject: [ICE_CONFIG_PORT],
      useFactory: (iceConfig: IceConfigPort) => new GetIceServersUseCase(iceConfig),
    },
    VoiceHeartbeatSweeper,
    VoiceWsHandler,
  ],
  exports: [
    VOICE_OCCUPANCY_READER_PORT,
    VOICE_ROOM_STATE_PORT,
    VOICE_ROOM_LIFECYCLE_PORT,
    ICE_CONFIG_PORT,
  ],
})
export class VoiceModule {}
