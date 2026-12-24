import { Module } from '@nestjs/common';
import {
  CLOCK_PORT,
  type ClockPort,
} from '../../shared/domain/ports/clock.port';
import {
  ID_GENERATOR_PORT,
  type IdGeneratorPort,
} from '../../shared/domain/ports/id-generator.port';
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from '../../shared/domain/ports/unit-of-work.port';
import {
  USER_PROFILE_READER_PORT,
  type UserProfileReaderPort,
} from '../auth/domain/ports/user-profile-reader.port';
import {
  MEDIA_ASSET_READER_PORT,
  type MediaAssetReaderPort,
} from '../media/domain/ports/media-asset-reader.port';
import {
  MEDIA_STORAGE_PORT,
  type MediaStoragePort,
} from '../media/domain/ports/media-storage.port';
import { CreatePostUseCase } from './application/use-cases/create-post.use-case';
import { DeletePostUseCase } from './application/use-cases/delete-post.use-case';
import { LikePostUseCase } from './application/use-cases/like-post.use-case';
import { ListFeedPostsUseCase } from './application/use-cases/list-feed-posts.use-case';
import { UnlikePostUseCase } from './application/use-cases/unlike-post.use-case';
import {
  POST_REPOSITORY,
  type PostRepository,
} from './domain/repositories/post.repository';
import { SqlitePostRepository } from './infrastructure/persistence/sqlite/sqlite-post.repository';
import { FeedController } from './presentation/feed.controller';

@Module({
  controllers: [FeedController],
  providers: [
    {
      provide: POST_REPOSITORY,
      useClass: SqlitePostRepository,
    },
    {
      provide: CreatePostUseCase,
      inject: [
        POST_REPOSITORY,
        MEDIA_ASSET_READER_PORT,
        USER_PROFILE_READER_PORT,
        ID_GENERATOR_PORT,
        CLOCK_PORT,
      ],
      useFactory: (
        posts: PostRepository,
        mediaAssets: MediaAssetReaderPort,
        userProfiles: UserProfileReaderPort,
        ids: IdGeneratorPort,
        clock: ClockPort,
      ) =>
        new CreatePostUseCase(posts, mediaAssets, userProfiles, ids, clock),
    },
    {
      provide: ListFeedPostsUseCase,
      inject: [
        POST_REPOSITORY,
        MEDIA_ASSET_READER_PORT,
        USER_PROFILE_READER_PORT,
      ],
      useFactory: (
        posts: PostRepository,
        mediaAssets: MediaAssetReaderPort,
        userProfiles: UserProfileReaderPort,
      ) => new ListFeedPostsUseCase(posts, mediaAssets, userProfiles),
    },
    {
      provide: DeletePostUseCase,
      inject: [
        POST_REPOSITORY,
        UNIT_OF_WORK_PORT,
        MEDIA_ASSET_READER_PORT,
        MEDIA_STORAGE_PORT,
      ],
      useFactory: (
        posts: PostRepository,
        uow: UnitOfWorkPort,
        mediaAssets: MediaAssetReaderPort,
        mediaStorage: MediaStoragePort,
      ) => new DeletePostUseCase(posts, uow, mediaAssets, mediaStorage),
    },
    {
      provide: LikePostUseCase,
      inject: [POST_REPOSITORY, UNIT_OF_WORK_PORT, CLOCK_PORT],
      useFactory: (
        posts: PostRepository,
        uow: UnitOfWorkPort,
        clock: ClockPort,
      ) => new LikePostUseCase(posts, uow, clock),
    },
    {
      provide: UnlikePostUseCase,
      inject: [POST_REPOSITORY, UNIT_OF_WORK_PORT],
      useFactory: (posts: PostRepository, uow: UnitOfWorkPort) =>
        new UnlikePostUseCase(posts, uow),
    },
  ],
})
export class FeedModule {}
