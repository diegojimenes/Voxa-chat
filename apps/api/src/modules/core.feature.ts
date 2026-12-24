import type { DynamicModule, ForwardReference, Type } from '@nestjs/common';
import { ChannelsModule } from './channels/channels.module';
import { ConnectionsModule } from './connections/connections.module';
import { FeedModule } from './feed/feed.module';
import { GifsModule } from './gifs/gifs.module';
import { GroupsModule } from './groups/groups.module';
import { MediaModule } from './media/media.module';
import { MessagingModule } from './messaging/messaging.module';
import { StickersModule } from './stickers/stickers.module';

type NestModuleImport =
  | Type<unknown>
  | DynamicModule
  | Promise<DynamicModule>
  | ForwardReference;

/**
 * Extension point for core domain modules without editing app.module.ts.
 */
export const CORE_FEATURE_MODULES: NestModuleImport[] = [
  ConnectionsModule,
  MediaModule,
  StickersModule,
  GifsModule,
  GroupsModule,
  ChannelsModule,
  MessagingModule,
  FeedModule,
];
