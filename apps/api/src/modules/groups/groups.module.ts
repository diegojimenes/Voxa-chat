import { Global, Module } from '@nestjs/common';
import {
  CLOCK_PORT,
  type ClockPort,
} from '../../shared/domain/ports/clock.port';
import { GROUP_MEMBERSHIP_CHECKER_PORT } from '../../shared/domain/ports/group-membership-checker.port';
import {
  ID_GENERATOR_PORT,
  type IdGeneratorPort,
} from '../../shared/domain/ports/id-generator.port';
import {
  REALTIME_EMITTER_PORT,
  type RealtimeEmitterPort,
} from '../../shared/domain/ports/realtime-emitter.port';
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from '../../shared/domain/ports/unit-of-work.port';
import {
  VOICE_OCCUPANCY_READER_PORT,
  type VoiceOccupancyReaderPort,
} from '../../shared/domain/ports/voice-occupancy-reader.port';
import {
  USER_PROFILE_READER_PORT,
  type UserProfileReaderPort,
} from '../auth/domain/ports/user-profile-reader.port';
import {
  VOICE_ROOM_LIFECYCLE_PORT,
  type VoiceRoomLifecyclePort,
} from '../voice/domain/ports/voice-room-lifecycle.port';
import {
  VOICE_ROOM_STATE_PORT,
  type VoiceRoomStatePort,
} from '../voice/domain/ports/voice-room-state.port';
import { CreateGroupUseCase } from './application/use-cases/create-group.use-case';
import { GetGroupDetailsUseCase } from './application/use-cases/get-group-details.use-case';
import { JoinGroupByCodeUseCase } from './application/use-cases/join-group-by-code.use-case';
import { LeaveGroupUseCase } from './application/use-cases/leave-group.use-case';
import { ListGroupMembersUseCase } from './application/use-cases/list-group-members.use-case';
import { ListUserGroupsUseCase } from './application/use-cases/list-user-groups.use-case';
import { RegenerateInviteCodeUseCase } from './application/use-cases/regenerate-invite-code.use-case';
import { UpdateGroupSettingsUseCase } from './application/use-cases/update-group-settings.use-case';
import { RemoveGroupMemberUseCase } from './application/use-cases/remove-group-member.use-case';
import { UpdateMemberRestrictionUseCase } from './application/use-cases/update-member-restriction.use-case';
import {
  MEDIA_ASSET_READER_PORT,
  type MediaAssetReaderPort,
} from '../media/domain/ports/media-asset-reader.port';
import {
  INVITE_CODE_GENERATOR_PORT,
  type InviteCodeGeneratorPort,
} from './domain/ports/invite-code-generator.port';
import {
  GROUP_REPOSITORY,
  type GroupRepository,
} from './domain/repositories/group.repository';
import { GroupMembershipCheckerAdapter } from './infrastructure/persistence/group-membership-checker.adapter';
import { SqliteGroupRepository } from './infrastructure/persistence/sqlite/sqlite-group.repository';
import { CryptoInviteCodeGenerator } from './infrastructure/security/crypto-invite-code.generator';
import { GroupsController } from './presentation/groups.controller';
import { GroupsWsHandler } from './presentation/groups.ws-handler';

@Global()
@Module({
  controllers: [GroupsController],
  providers: [
    {
      provide: GROUP_REPOSITORY,
      useClass: SqliteGroupRepository,
    },
    {
      provide: INVITE_CODE_GENERATOR_PORT,
      useClass: CryptoInviteCodeGenerator,
    },
    {
      provide: GROUP_MEMBERSHIP_CHECKER_PORT,
      useClass: GroupMembershipCheckerAdapter,
    },
    {
      provide: CreateGroupUseCase,
      inject: [
        GROUP_REPOSITORY,
        UNIT_OF_WORK_PORT,
        ID_GENERATOR_PORT,
        CLOCK_PORT,
        INVITE_CODE_GENERATOR_PORT,
        REALTIME_EMITTER_PORT,
        { token: VOICE_OCCUPANCY_READER_PORT, optional: true },
      ],
      useFactory: (
        groups: GroupRepository,
        uow: UnitOfWorkPort,
        ids: IdGeneratorPort,
        clock: ClockPort,
        inviteCodes: InviteCodeGeneratorPort,
        realtime: RealtimeEmitterPort,
        voiceOccupancy?: VoiceOccupancyReaderPort,
      ) =>
        new CreateGroupUseCase(
          groups,
          uow,
          ids,
          clock,
          inviteCodes,
          realtime,
          voiceOccupancy ?? null,
        ),
    },
    {
      provide: ListUserGroupsUseCase,
      inject: [GROUP_REPOSITORY, MEDIA_ASSET_READER_PORT],
      useFactory: (groups: GroupRepository, mediaAssets: MediaAssetReaderPort) => new ListUserGroupsUseCase(groups, mediaAssets),
    },
    {
      provide: GetGroupDetailsUseCase,
      inject: [
        GROUP_REPOSITORY,
        { token: VOICE_OCCUPANCY_READER_PORT, optional: true },
        MEDIA_ASSET_READER_PORT,
      ],
      useFactory: (
        groups: GroupRepository,
        voiceOccupancy?: VoiceOccupancyReaderPort,
        mediaAssets?: MediaAssetReaderPort,
      ) => new GetGroupDetailsUseCase(groups, voiceOccupancy ?? null, mediaAssets ?? null),
    },
    {
      provide: JoinGroupByCodeUseCase,
      inject: [
        GROUP_REPOSITORY,
        UNIT_OF_WORK_PORT,
        CLOCK_PORT,
        REALTIME_EMITTER_PORT,
        { token: VOICE_OCCUPANCY_READER_PORT, optional: true },
        MEDIA_ASSET_READER_PORT,
      ],
      useFactory: (
        groups: GroupRepository,
        uow: UnitOfWorkPort,
        clock: ClockPort,
        realtime: RealtimeEmitterPort,
        voiceOccupancy?: VoiceOccupancyReaderPort,
        mediaAssets?: MediaAssetReaderPort,
      ) =>
        new JoinGroupByCodeUseCase(
          groups,
          uow,
          clock,
          realtime,
          voiceOccupancy ?? null,
          mediaAssets ?? null,
        ),
    },
    {
      provide: ListGroupMembersUseCase,
      inject: [GROUP_REPOSITORY, USER_PROFILE_READER_PORT],
      useFactory: (
        groups: GroupRepository,
        userProfiles: UserProfileReaderPort,
      ) => new ListGroupMembersUseCase(groups, userProfiles),
    },
    {
      provide: LeaveGroupUseCase,
      inject: [
        GROUP_REPOSITORY,
        REALTIME_EMITTER_PORT,
        { token: VOICE_ROOM_STATE_PORT, optional: true },
        { token: VOICE_ROOM_LIFECYCLE_PORT, optional: true },
      ],
      useFactory: (
        groups: GroupRepository,
        realtime: RealtimeEmitterPort,
        voiceRoomState?: VoiceRoomStatePort,
        voiceLifecycle?: VoiceRoomLifecyclePort,
      ) =>
        new LeaveGroupUseCase(
          groups,
          realtime,
          voiceRoomState ?? null,
          voiceLifecycle ?? null,
        ),
    },
    {
      provide: RegenerateInviteCodeUseCase,
      inject: [GROUP_REPOSITORY, CLOCK_PORT, INVITE_CODE_GENERATOR_PORT],
      useFactory: (
        groups: GroupRepository,
        clock: ClockPort,
        inviteCodes: InviteCodeGeneratorPort,
      ) => new RegenerateInviteCodeUseCase(groups, clock, inviteCodes),
    },
    {
      provide: UpdateGroupSettingsUseCase,
      inject: [GROUP_REPOSITORY, CLOCK_PORT, MEDIA_ASSET_READER_PORT],
      useFactory: (groups: GroupRepository, clock: ClockPort, mediaAssets: MediaAssetReaderPort) =>
        new UpdateGroupSettingsUseCase(groups, clock, mediaAssets),
    },
    {
      provide: RemoveGroupMemberUseCase,
      inject: [GROUP_REPOSITORY, REALTIME_EMITTER_PORT],
      useFactory: (groups: GroupRepository, realtime: RealtimeEmitterPort) => new RemoveGroupMemberUseCase(groups, realtime),
    },
    {
      provide: UpdateMemberRestrictionUseCase,
      inject: [GROUP_REPOSITORY, CLOCK_PORT],
      useFactory: (groups: GroupRepository, clock: ClockPort) => new UpdateMemberRestrictionUseCase(groups, clock),
    },
    GroupsWsHandler,
  ],
  exports: [GROUP_MEMBERSHIP_CHECKER_PORT],
})
export class GroupsModule {}
