import { Global, Module } from '@nestjs/common';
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
  DIRECT_CONVERSATION_LOOKUP_PORT,
  type DirectConversationLookupPort,
} from '../auth/application/use-cases/get-public-profile.use-case';
import {
  USER_PROFILE_READER_PORT,
  type UserProfileReaderPort,
} from '../auth/domain/ports/user-profile-reader.port';
import {
  DM_CONNECTION_GATE_PORT,
  type DmConnectionGatePort,
} from '../connections/domain/ports/dm-connection-gate.port';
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
import { DeleteChannelMessageUseCase } from './application/use-cases/delete-channel-message.use-case';
import { DeleteDirectMessageUseCase } from './application/use-cases/delete-direct-message.use-case';
import { EditChannelMessageUseCase } from './application/use-cases/edit-channel-message.use-case';
import { EditDirectMessageUseCase } from './application/use-cases/edit-direct-message.use-case';
import { ToggleChannelReactionUseCase } from './application/use-cases/toggle-channel-reaction.use-case';
import { ToggleDirectReactionUseCase } from './application/use-cases/toggle-direct-reaction.use-case';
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
import { SqliteMessageReactionRepository } from './infrastructure/persistence/sqlite/sqlite-message-reaction.repository';
import { MESSAGE_REACTION_REPOSITORY, type MessageReactionRepository } from './domain/repositories/message-reaction.repository';
import { ChannelMessagesController } from './presentation/channel-messages.controller';
import { DirectMessagesController } from './presentation/direct-messages.controller';
import { MessagingWsHandler } from './presentation/messaging.ws-handler';

@Global()
@Module({
  controllers: [ChannelMessagesController, DirectMessagesController],
  providers: [
    {
      provide: DeleteChannelMessageUseCase,
      inject: [CHANNEL_MESSAGE_REPOSITORY, CHANNEL_ACCESS_PORT],
      useFactory: (messages: ChannelMessageRepository, channelAccess: ChannelAccessPort) =>
        new DeleteChannelMessageUseCase(messages, channelAccess),
    },
    {
      provide: DeleteDirectMessageUseCase,
      inject: [DIRECT_MESSAGE_REPOSITORY],
      useFactory: (messages: DirectMessageRepository) => new DeleteDirectMessageUseCase(messages),
    },
    {
      provide: EditChannelMessageUseCase,
      inject: [
        CHANNEL_MESSAGE_REPOSITORY,
        CHANNEL_ACCESS_PORT,
        USER_PROFILE_READER_PORT,
        CLOCK_PORT,
        REALTIME_EMITTER_PORT,
        MEDIA_ASSET_READER_PORT,
        MESSAGE_REACTION_REPOSITORY,
      ],
      useFactory: (
        messages: ChannelMessageRepository,
        access: ChannelAccessPort,
        profiles: UserProfileReaderPort,
        clock: ClockPort,
        realtime: RealtimeEmitterPort,
        mediaAssets: MediaAssetReaderPort,
        reactions: MessageReactionRepository,
      ) =>
        new EditChannelMessageUseCase(
          messages,
          access,
          profiles,
          clock,
          realtime,
          mediaAssets,
          reactions,
        ),
    },
    {
      provide: EditDirectMessageUseCase,
      inject: [
        DIRECT_MESSAGE_REPOSITORY,
        USER_PROFILE_READER_PORT,
        CLOCK_PORT,
        REALTIME_EMITTER_PORT,
        MEDIA_ASSET_READER_PORT,
        MESSAGE_REACTION_REPOSITORY,
      ],
      useFactory: (
        messages: DirectMessageRepository,
        profiles: UserProfileReaderPort,
        clock: ClockPort,
        realtime: RealtimeEmitterPort,
        mediaAssets: MediaAssetReaderPort,
        reactions: MessageReactionRepository,
      ) =>
        new EditDirectMessageUseCase(
          messages,
          profiles,
          clock,
          realtime,
          mediaAssets,
          reactions,
        ),
    },
    {
      provide: CHANNEL_MESSAGE_REPOSITORY,
      useClass: SqliteChannelMessageRepository,
    },
    {
      provide: MESSAGE_REACTION_REPOSITORY,
      useClass: SqliteMessageReactionRepository,
    },
    {
      provide: ToggleChannelReactionUseCase,
      inject: [MESSAGE_REACTION_REPOSITORY, CHANNEL_ACCESS_PORT, CLOCK_PORT, CHANNEL_MESSAGE_REPOSITORY],
      useFactory: (reactions: MessageReactionRepository, access: ChannelAccessPort, clock: ClockPort, messages: ChannelMessageRepository) =>
        new ToggleChannelReactionUseCase(reactions, access, clock, messages),
    },
    {
      provide: ToggleDirectReactionUseCase,
      inject: [MESSAGE_REACTION_REPOSITORY, DIRECT_MESSAGE_REPOSITORY, CLOCK_PORT],
      useFactory: (reactions: MessageReactionRepository, messages: DirectMessageRepository, clock: ClockPort) =>
        new ToggleDirectReactionUseCase(reactions, messages, clock),
    },
    {
      provide: DIRECT_MESSAGE_REPOSITORY,
      useClass: SqliteDirectMessageRepository,
    },
    {
      provide: DIRECT_CONVERSATION_LOOKUP_PORT,
      inject: [DIRECT_MESSAGE_REPOSITORY],
      useFactory: (
        directMessages: DirectMessageRepository,
      ): DirectConversationLookupPort => ({
        findConversationIdByPair: async (u1: string, u2: string) => {
          const conv = await directMessages.findConversationByPair(u1, u2);
          return conv?.id ?? null;
        },
      }),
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
        MESSAGE_REACTION_REPOSITORY,
      ],
      useFactory: (
        channelMessages: ChannelMessageRepository,
        channelAccess: ChannelAccessPort,
        userProfiles: UserProfileReaderPort,
        mediaAssets: MediaAssetReaderPort,
        reactions: MessageReactionRepository,
      ) =>
        new ListChannelMessagesUseCase(
          channelMessages,
          channelAccess,
          userProfiles,
          mediaAssets,
          reactions,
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
        { token: DM_CONNECTION_GATE_PORT, optional: true },
      ],
      useFactory: (
        directMessages: DirectMessageRepository,
        userProfiles: UserProfileReaderPort,
        uow: UnitOfWorkPort,
        ids: IdGeneratorPort,
        clock: ClockPort,
        dmGate?: DmConnectionGatePort,
      ) =>
        new OpenDirectConversationUseCase(
          directMessages,
          userProfiles,
          uow,
          ids,
          clock,
          dmGate,
        ),
    },
    {
      provide: ListDirectConversationsUseCase,
      inject: [
        DIRECT_MESSAGE_REPOSITORY,
        USER_PROFILE_READER_PORT,
        { token: DM_CONNECTION_GATE_PORT, optional: true },
      ],
      useFactory: (
        directMessages: DirectMessageRepository,
        userProfiles: UserProfileReaderPort,
        dmGate?: DmConnectionGatePort,
      ) => new ListDirectConversationsUseCase(directMessages, userProfiles, dmGate),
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
        { token: DM_CONNECTION_GATE_PORT, optional: true },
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
        dmGate?: DmConnectionGatePort,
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
          dmGate,
        ),
    },
    {
      provide: ListDirectMessagesUseCase,
      inject: [
        DIRECT_MESSAGE_REPOSITORY,
        USER_PROFILE_READER_PORT,
        MEDIA_ASSET_READER_PORT,
        MESSAGE_REACTION_REPOSITORY,
      ],
      useFactory: (
        directMessages: DirectMessageRepository,
        userProfiles: UserProfileReaderPort,
        mediaAssets: MediaAssetReaderPort,
        reactions: MessageReactionRepository,
      ) =>
        new ListDirectMessagesUseCase(
          directMessages,
          userProfiles,
          mediaAssets,
          reactions,
        ),
    },
    MessagingWsHandler,
  ],
  exports: [DIRECT_CONVERSATION_LOOKUP_PORT],
})
export class MessagingModule {}
