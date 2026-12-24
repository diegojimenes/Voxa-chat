import { Module } from '@nestjs/common';
import {
  CHANNEL_ACCESS_PORT,
  type ChannelAccessPort,
} from '../../shared/domain/ports/channel-access.port';
import {
  CLOCK_PORT,
  type ClockPort,
} from '../../shared/domain/ports/clock.port';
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
  USER_PROFILE_READER_PORT,
  type UserProfileReaderPort,
} from '../auth/domain/ports/user-profile-reader.port';
import {
  GIF_PROVIDER_PORT,
  type GifProviderPort,
} from '../gifs/domain/ports/gif-provider.port';
import {
  MEDIA_ASSET_READER_PORT,
  type MediaAssetReaderPort,
} from '../media/domain/ports/media-asset-reader.port';
import {
  STICKER_READER_PORT,
  type StickerReaderPort,
} from '../stickers/domain/ports/sticker-reader.port';
import { ListChannelMessagesUseCase } from './application/use-cases/list-channel-messages.use-case';
import { ListDirectConversationsUseCase } from './application/use-cases/list-direct-conversations.use-case';
import { ListDirectMessagesUseCase } from './application/use-cases/list-direct-messages.use-case';
import { OpenDirectConversationUseCase } from './application/use-cases/open-direct-conversation.use-case';
import { SendChannelMessageUseCase } from './application/use-cases/send-channel-message.use-case';
import { SendDirectMessageUseCase } from './application/use-cases/send-direct-message.use-case';
import {
  CHANNEL_MESSAGE_REPOSITORY,
  type ChannelMessageRepository,
} from './domain/repositories/channel-message.repository';
import {
  DIRECT_MESSAGE_REPOSITORY,
  type DirectMessageRepository,
} from './domain/repositories/direct-message.repository';
import { SqliteChannelMessageRepository } from './infrastructure/persistence/sqlite/sqlite-channel-message.repository';
import { SqliteDirectMessageRepository } from './infrastructure/persistence/sqlite/sqlite-direct-message.repository';
import { ChannelMessagesController } from './presentation/channel-messages.controller';
import { DirectMessagesController } from './presentation/direct-messages.controller';
import { MessagingWsHandler } from './presentation/messaging.ws-handler';

@Module({
  controllers: [ChannelMessagesController, DirectMessagesController],
  providers: [
    {
      provide: CHANNEL_MESSAGE_REPOSITORY,
      useClass: SqliteChannelMessageRepository,
    },
    {
      provide: DIRECT_MESSAGE_REPOSITORY,
      useClass: SqliteDirectMessageRepository,
    },
    {
      provide: SendChannelMessageUseCase,
      inject: [
        CHANNEL_MESSAGE_REPOSITORY,
        CHANNEL_ACCESS_PORT,
        USER_PROFILE_READER_PORT,
        ID_GENERATOR_PORT,
        CLOCK_PORT,
        REALTIME_EMITTER_PORT,
        MEDIA_ASSET_READER_PORT,
        STICKER_READER_PORT,
        GIF_PROVIDER_PORT,
      ],
      useFactory: (
        channelMessages: ChannelMessageRepository,
        channelAccess: ChannelAccessPort,
        userProfiles: UserProfileReaderPort,
        ids: IdGeneratorPort,
        clock: ClockPort,
        realtime: RealtimeEmitterPort,
        mediaAssets: MediaAssetReaderPort,
        stickerReader: StickerReaderPort,
        gifProvider: GifProviderPort,
      ) =>
        new SendChannelMessageUseCase(
          channelMessages,
          channelAccess,
          userProfiles,
          ids,
          clock,
          realtime,
          mediaAssets,
          stickerReader,
          gifProvider,
        ),
    },
    {
      provide: ListChannelMessagesUseCase,
      inject: [
        CHANNEL_MESSAGE_REPOSITORY,
        CHANNEL_ACCESS_PORT,
        USER_PROFILE_READER_PORT,
        MEDIA_ASSET_READER_PORT,
      ],
      useFactory: (
        channelMessages: ChannelMessageRepository,
        channelAccess: ChannelAccessPort,
        userProfiles: UserProfileReaderPort,
        mediaAssets: MediaAssetReaderPort,
      ) =>
        new ListChannelMessagesUseCase(
          channelMessages,
          channelAccess,
          userProfiles,
          mediaAssets,
        ),
    },
    {
      provide: OpenDirectConversationUseCase,
      inject: [
        DIRECT_MESSAGE_REPOSITORY,
        USER_PROFILE_READER_PORT,
        UNIT_OF_WORK_PORT,
        ID_GENERATOR_PORT,
        CLOCK_PORT,
      ],
      useFactory: (
        directMessages: DirectMessageRepository,
        userProfiles: UserProfileReaderPort,
        uow: UnitOfWorkPort,
        ids: IdGeneratorPort,
        clock: ClockPort,
      ) =>
        new OpenDirectConversationUseCase(
          directMessages,
          userProfiles,
          uow,
          ids,
          clock,
        ),
    },
    {
      provide: ListDirectConversationsUseCase,
      inject: [DIRECT_MESSAGE_REPOSITORY, USER_PROFILE_READER_PORT],
      useFactory: (
        directMessages: DirectMessageRepository,
        userProfiles: UserProfileReaderPort,
      ) => new ListDirectConversationsUseCase(directMessages, userProfiles),
    },
    {
      provide: SendDirectMessageUseCase,
      inject: [
        DIRECT_MESSAGE_REPOSITORY,
        USER_PROFILE_READER_PORT,
        UNIT_OF_WORK_PORT,
        ID_GENERATOR_PORT,
        CLOCK_PORT,
        REALTIME_EMITTER_PORT,
        MEDIA_ASSET_READER_PORT,
        STICKER_READER_PORT,
        GIF_PROVIDER_PORT,
      ],
      useFactory: (
        directMessages: DirectMessageRepository,
        userProfiles: UserProfileReaderPort,
        uow: UnitOfWorkPort,
        ids: IdGeneratorPort,
        clock: ClockPort,
        realtime: RealtimeEmitterPort,
        mediaAssets: MediaAssetReaderPort,
        stickerReader: StickerReaderPort,
        gifProvider: GifProviderPort,
      ) =>
        new SendDirectMessageUseCase(
          directMessages,
          userProfiles,
          uow,
          ids,
          clock,
          realtime,
          mediaAssets,
          stickerReader,
          gifProvider,
        ),
    },
    {
      provide: ListDirectMessagesUseCase,
      inject: [
        DIRECT_MESSAGE_REPOSITORY,
        USER_PROFILE_READER_PORT,
        MEDIA_ASSET_READER_PORT,
      ],
      useFactory: (
        directMessages: DirectMessageRepository,
        userProfiles: UserProfileReaderPort,
        mediaAssets: MediaAssetReaderPort,
      ) =>
        new ListDirectMessagesUseCase(
          directMessages,
          userProfiles,
          mediaAssets,
        ),
    },
    MessagingWsHandler,
  ],
})
export class MessagingModule {}
