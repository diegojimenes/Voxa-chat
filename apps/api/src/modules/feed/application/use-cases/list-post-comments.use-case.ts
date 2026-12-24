import type { CursorPage, FeedCommentDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { UserFollowReaderPort } from '../../../auth/domain/ports/user-follow-reader.port';
import type { UserProfileReaderPort } from '../../../auth/domain/ports/user-profile-reader.port';
import type { FeedCommentRepository } from '../../domain/repositories/feed-comment.repository';
import type { PostRepository } from '../../domain/repositories/post.repository';
import { decodeFeedCursor, encodeFeedCursor } from '../feed-cursor.util';

export class ListPostCommentsUseCase {
  constructor(
    private readonly posts: PostRepository,
    private readonly comments: FeedCommentRepository,
    private readonly userProfiles: UserProfileReaderPort,
    private readonly followReader: UserFollowReaderPort,
  ) {}

  async execute(
    viewerUserId: string,
    postId: string,
    rawCursor?: string,
    limit = 20,
  ): Promise<CursorPage<FeedCommentDto>> {
    const post = await this.posts.findById(postId);
    if (!post) {
      throw new DomainError('POST_NOT_FOUND', 'Post nao encontrado.');
    }

    const cursor = decodeFeedCursor(rawCursor);
    const page = await this.comments.listByPost(postId, cursor, limit);

    const authorIds = page.items.map((item) => item.authorId);
    const [profiles, followSummaries] = await Promise.all([
      this.userProfiles.findPublicByIds(authorIds),
      this.followReader.getSummariesForUsers(viewerUserId, authorIds),
    ]);

    const items: FeedCommentDto[] = page.items.map((comment) => {
      const baseAuthor = profiles.get(comment.authorId) ?? {
        id: comment.authorId,
        username: 'usuario',
        displayName: 'Usuario',
        avatarUrl: null,
        online: false,
      };
      const summary = followSummaries.get(comment.authorId);
      const author = {
        ...baseAuthor,
        followersCount: summary?.followersCount ?? 0,
        followingCount: summary?.followingCount ?? 0,
        isFollowing: summary?.isFollowing ?? false,
      };

      return {
        id: comment.id,
        postId: comment.postId,
        author,
        content: comment.content,
        sticker: comment.sticker
          ? {
              stickerId: comment.sticker.stickerId,
              url: comment.sticker.url,
              label: comment.sticker.label,
            }
          : null,
        createdAt: comment.createdAt,
      };
    });

    const last = page.items[page.items.length - 1];
    const nextCursor =
      page.hasMore && last
        ? encodeFeedCursor({ createdAt: last.createdAt, id: last.id })
        : null;

    return { items, nextCursor };
  }
}
