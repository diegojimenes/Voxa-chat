import { Global, Module } from '@nestjs/common';
import { CHANNEL_ACCESS_PORT } from '../../shared/domain/ports/channel-access.port';
import {
  CLOCK_PORT,
  type ClockPort,
} from '../../shared/domain/ports/clock.port';
import {
  GROUP_MEMBERSHIP_CHECKER_PORT,
  type GroupMembershipCheckerPort,
} from '../../shared/domain/ports/group-membership-checker.port';
import {
  ID_GENERATOR_PORT,
  type IdGeneratorPort,
} from '../../shared/domain/ports/id-generator.port';
import {
  VOICE_OCCUPANCY_READER_PORT,
  type VoiceOccupancyReaderPort,
} from '../../shared/domain/ports/voice-occupancy-reader.port';
import { CreateChannelUseCase } from './application/use-cases/create-channel.use-case';
import { ListGroupChannelsUseCase } from './application/use-cases/list-group-channels.use-case';
import { UpdateChannelNameUseCase } from './application/use-cases/update-channel-name.use-case';
import {
  CHANNEL_REPOSITORY,
  type ChannelRepository,
} from './domain/repositories/channel.repository';
import { ChannelAccessAdapter } from './infrastructure/persistence/channel-access.adapter';
import { SqliteChannelRepository } from './infrastructure/persistence/sqlite/sqlite-channel.repository';
import { ChannelsController } from './presentation/channels.controller';

@Global()
@Module({
  controllers: [ChannelsController],
  providers: [
    {
      provide: CHANNEL_REPOSITORY,
      useClass: SqliteChannelRepository,
    },
    {
      provide: CHANNEL_ACCESS_PORT,
      useClass: ChannelAccessAdapter,
    },
    {
      provide: CreateChannelUseCase,
      inject: [
        CHANNEL_REPOSITORY,
        GROUP_MEMBERSHIP_CHECKER_PORT,
        ID_GENERATOR_PORT,
        CLOCK_PORT,
      ],
      useFactory: (
        channels: ChannelRepository,
        groupMembership: GroupMembershipCheckerPort,
        ids: IdGeneratorPort,
        clock: ClockPort,
      ) => new CreateChannelUseCase(channels, groupMembership, ids, clock),
    },
    {
      provide: ListGroupChannelsUseCase,
      inject: [
        CHANNEL_REPOSITORY,
        GROUP_MEMBERSHIP_CHECKER_PORT,
        { token: VOICE_OCCUPANCY_READER_PORT, optional: true },
      ],
      useFactory: (
        channels: ChannelRepository,
        groupMembership: GroupMembershipCheckerPort,
        voiceOccupancy?: VoiceOccupancyReaderPort,
      ) =>
        new ListGroupChannelsUseCase(
          channels,
          groupMembership,
          voiceOccupancy ?? null,
        ),
    },
    {
      provide: UpdateChannelNameUseCase,
      inject: [CHANNEL_REPOSITORY, GROUP_MEMBERSHIP_CHECKER_PORT],
      useFactory: (channels: ChannelRepository, membership: GroupMembershipCheckerPort) =>
        new UpdateChannelNameUseCase(channels, membership),
    },
  ],
  exports: [CHANNEL_ACCESS_PORT],
})
export class ChannelsModule {}
