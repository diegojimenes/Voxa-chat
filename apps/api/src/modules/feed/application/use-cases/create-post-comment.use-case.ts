import type { CreateFeedCommentResponseDto, PublicUserDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { IdGeneratorPort } from '../../../../shared/domain/ports/id-generator.port';
import type { UnitOfWorkPort } from '../../../../shared/domain/ports/unit-of-work.port';
import type { UserFollowReaderPort } from '../../../auth/domain/ports/user-follow-reader.port';
import type { UserProfileReaderPort } from '../../../auth/domain/ports/user-profile-reader.port';
import type { StickerReaderPort } from '../../../stickers/domain/ports/sticker-reader.port';
import {
  FeedComment,
  type FeedCommentStickerSnapshot,
} from '../../domain/entities/feed-comment.entity';
import type { FeedCommentRepository } from '../../domain/repositories/feed-comment.repository';
import type { PostRepository } from '../../domain/repositories/post.repository';

export interface CreatePostCommentCommand {
  content?: string | null;
  stickerId?: string | null;
}

export class CreatePostCommentUseCase {
  constructor(
    private readonly posts: PostRepository,
    private readonly comments: FeedCommentRepository,
    private readonly stickers: StickerReaderPort,
    private readonly userProfiles: UserProfileReaderPort,
    private readonly followReader: UserFollowReaderPort,
    private readonly uow: UnitOfWorkPort,
    private readonly idGenerator: IdGeneratorPort,
    private readonly clock: ClockPort,
  ) {}

  async execute(
    userId: string,
    postId: string,
    input: CreatePostCommentCommand,
  ): Promise<CreateFeedCommentResponseDto> {
    const post = await this.posts.findById(postId);
    if (!post) {
      throw new DomainError('POST_NOT_FOUND', 'Post nao encontrado.');
    }

    let stickerSnapshot: FeedCommentStickerSnapshot | null = null;
    if (input.stickerId) {
      const sticker = await this.stickers.findById(input.stickerId);
      if (!sticker) {
        throw new DomainError('STICKER_NOT_FOUND', 'Figurinha não encontrada.');
      }
      if (!sticker.isOfficial && sticker.ownerId !== userId) {
        throw new DomainError(
          'FORBIDDEN',
          'Você não pode usar uma figurinha privada de outro usuário.',
        );
      }
      stickerSnapshot = {
        stickerId: sticker.id,
        url: sticker.url,
        mediaKey: sticker.mediaKey,
        label: sticker.label,
      };
    }

    const comment = FeedComment.create({
      id: this.idGenerator.generate(),
      postId,
      authorId: userId,
      content: input.content,
      sticker: stickerSnapshot,
      nowIso: this.clock.nowIso(),
    });

    const commentsCount = await this.uow.runInTransaction(() =>
      this.comments.createCommentSync(comment),
    );
    if (commentsCount === null) {
      throw new DomainError('POST_NOT_FOUND', 'Post nao encontrado.');
    }

    const [author, summaries] = await Promise.all([
      this.userProfiles.findPublicById(userId),
      this.followReader.getSummariesForUsers(userId, [userId]),
    ]);
    if (!author) {
      throw new DomainError('NOT_FOUND', 'Autor do comentário não encontrado.');
    }

    const summary = summaries.get(userId);
    const hydratedAuthor: PublicUserDto = {
      ...author,
      followersCount: summary?.followersCount ?? 0,
      followingCount: summary?.followingCount ?? 0,
      isFollowing: summary?.isFollowing ?? false,
    };

    return {
      comment: {
        id: comment.id,
        postId: comment.postId,
        author: hydratedAuthor,
        content: comment.content,
        sticker: comment.sticker
          ? {
              stickerId: comment.sticker.stickerId,
              url: comment.sticker.url,
              label: comment.sticker.label,
            }
          : null,
        createdAt: comment.createdAt,
      },
      commentsCount,
    };
  }
}
