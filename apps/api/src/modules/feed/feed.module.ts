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
  USER_FOLLOW_READER_PORT,
  type UserFollowReaderPort,
} from '../auth/domain/ports/user-follow-reader.port';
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
import {
  STICKER_READER_PORT,
  type StickerReaderPort,
} from '../stickers/domain/ports/sticker-reader.port';
import { CreatePostCommentUseCase } from './application/use-cases/create-post-comment.use-case';
import { CreatePostUseCase } from './application/use-cases/create-post.use-case';
import { DeletePostCommentUseCase } from './application/use-cases/delete-post-comment.use-case';
import { DeletePostUseCase } from './application/use-cases/delete-post.use-case';
import { LikePostUseCase } from './application/use-cases/like-post.use-case';
import { ListFeedPostsUseCase } from './application/use-cases/list-feed-posts.use-case';
import { ListPostCommentsUseCase } from './application/use-cases/list-post-comments.use-case';
import { ListUserPostsUseCase } from './application/use-cases/list-user-posts.use-case';
import { PreviewLinkUseCase } from './application/use-cases/preview-link.use-case';
import { UnlikePostUseCase } from './application/use-cases/unlike-post.use-case';
import {
  FEED_LINK_PREVIEW_PORT,
  type FeedLinkPreviewPort,
} from './domain/ports/link-preview.port';
import {
  FEED_COMMENT_REPOSITORY,
  type FeedCommentRepository,
} from './domain/repositories/feed-comment.repository';
import {
  POST_REPOSITORY,
  type PostRepository,
} from './domain/repositories/post.repository';
import { InMemoryLinkPreviewCache } from './infrastructure/links/in-memory-link-preview.cache';
import { SafeLinkMetadataFetcher } from './infrastructure/links/safe-link-metadata.fetcher';
import { SqliteFeedCommentRepository } from './infrastructure/persistence/sqlite/sqlite-feed-comment.repository';
import { SqlitePostRepository } from './infrastructure/persistence/sqlite/sqlite-post.repository';
import { FeedController } from './presentation/feed.controller';

@Module({
  controllers: [FeedController],
  providers: [
    InMemoryLinkPreviewCache,
    SafeLinkMetadataFetcher,
    {
      provide: FEED_LINK_PREVIEW_PORT,
      useExisting: SafeLinkMetadataFetcher,
    },
    {
      provide: POST_REPOSITORY,
      useClass: SqlitePostRepository,
    },
    {
      provide: FEED_COMMENT_REPOSITORY,
      useClass: SqliteFeedCommentRepository,
    },
    {
      provide: CreatePostUseCase,
      inject: [
        POST_REPOSITORY,
        MEDIA_ASSET_READER_PORT,
        USER_PROFILE_READER_PORT,
        ID_GENERATOR_PORT,
        CLOCK_PORT,
        FEED_LINK_PREVIEW_PORT,
        USER_FOLLOW_READER_PORT,
      ],
      useFactory: (
        posts: PostRepository,
        mediaAssets: MediaAssetReaderPort,
        userProfiles: UserProfileReaderPort,
        ids: IdGeneratorPort,
        clock: ClockPort,
        linkPreview: FeedLinkPreviewPort,
        followReader: UserFollowReaderPort,
      ) =>
        new CreatePostUseCase(
          posts,
          mediaAssets,
          userProfiles,
          ids,
          clock,
          linkPreview,
          followReader,
        ),
    },
    {
      provide: ListFeedPostsUseCase,
      inject: [
        POST_REPOSITORY,
        MEDIA_ASSET_READER_PORT,
        USER_PROFILE_READER_PORT,
        USER_FOLLOW_READER_PORT,
      ],
      useFactory: (
        posts: PostRepository,
        mediaAssets: MediaAssetReaderPort,
        userProfiles: UserProfileReaderPort,
        followReader: UserFollowReaderPort,
      ) => new ListFeedPostsUseCase(posts, mediaAssets, userProfiles, followReader),
    },
    {
      provide: ListUserPostsUseCase,
      inject: [
        POST_REPOSITORY,
        MEDIA_ASSET_READER_PORT,
        USER_PROFILE_READER_PORT,
        USER_FOLLOW_READER_PORT,
      ],
      useFactory: (
        posts: PostRepository,
        mediaAssets: MediaAssetReaderPort,
        userProfiles: UserProfileReaderPort,
        followReader: UserFollowReaderPort,
      ) => new ListUserPostsUseCase(posts, mediaAssets, userProfiles, followReader),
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
    {
      provide: PreviewLinkUseCase,
      inject: [FEED_LINK_PREVIEW_PORT],
      useFactory: (linkPreview: FeedLinkPreviewPort) =>
        new PreviewLinkUseCase(linkPreview),
    },
    {
      provide: ListPostCommentsUseCase,
      inject: [
        POST_REPOSITORY,
        FEED_COMMENT_REPOSITORY,
        USER_PROFILE_READER_PORT,
        USER_FOLLOW_READER_PORT,
      ],
      useFactory: (
        posts: PostRepository,
        comments: FeedCommentRepository,
        userProfiles: UserProfileReaderPort,
        followReader: UserFollowReaderPort,
      ) => new ListPostCommentsUseCase(posts, comments, userProfiles, followReader),
    },
    {
      provide: CreatePostCommentUseCase,
      inject: [
        POST_REPOSITORY,
        FEED_COMMENT_REPOSITORY,
        STICKER_READER_PORT,
        USER_PROFILE_READER_PORT,
        USER_FOLLOW_READER_PORT,
        UNIT_OF_WORK_PORT,
        ID_GENERATOR_PORT,
        CLOCK_PORT,
      ],
      useFactory: (
        posts: PostRepository,
        comments: FeedCommentRepository,
        stickers: StickerReaderPort,
        userProfiles: UserProfileReaderPort,
        followReader: UserFollowReaderPort,
        uow: UnitOfWorkPort,
        ids: IdGeneratorPort,
        clock: ClockPort,
      ) =>
        new CreatePostCommentUseCase(
          posts,
          comments,
          stickers,
          userProfiles,
          followReader,
          uow,
          ids,
          clock,
        ),
    },
    {
      provide: DeletePostCommentUseCase,
      inject: [POST_REPOSITORY, FEED_COMMENT_REPOSITORY, UNIT_OF_WORK_PORT],
      useFactory: (
        posts: PostRepository,
        comments: FeedCommentRepository,
        uow: UnitOfWorkPort,
      ) => new DeletePostCommentUseCase(posts, comments, uow),
    },
  ],
})
export class FeedModule {}
