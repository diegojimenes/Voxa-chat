import type { CursorPage, PostDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { UserFollowReaderPort } from '../../../auth/domain/ports/user-follow-reader.port';
import type { UserProfileReaderPort } from '../../../auth/domain/ports/user-profile-reader.port';
import type { MediaAssetReaderPort } from '../../../media/domain/ports/media-asset-reader.port';
import type { PostRepository } from '../../domain/repositories/post.repository';
import { decodeFeedCursor, encodeFeedCursor } from '../feed-cursor.util';

export class ListUserPostsUseCase {
  constructor(
    private readonly posts: PostRepository,
    private readonly mediaAssets: MediaAssetReaderPort,
    private readonly userProfiles: UserProfileReaderPort,
    private readonly followReader: UserFollowReaderPort,
  ) {}

  async execute(
    authorId: string,
    viewerUserId: string,
    rawCursor?: string,
    limit = 20,
  ): Promise<CursorPage<PostDto>> {
    const authorProfile = await this.userProfiles.findPublicById(authorId);
    if (!authorProfile) {
      throw new DomainError('USER_NOT_FOUND', 'Usuário não encontrado.');
    }

    const cursor = decodeFeedCursor(rawCursor);
    const [page, followSummaries] = await Promise.all([
      this.posts.listByAuthor(authorId, viewerUserId, cursor, limit),
      this.followReader.getSummariesForUsers(viewerUserId, [authorId]),
    ]);

    const summary = followSummaries.get(authorId);
    const hydratedAuthor = summary
      ? {
          ...authorProfile,
          followersCount: summary.followersCount,
          followingCount: summary.followingCount,
          isFollowing: summary.isFollowing,
        }
      : authorProfile;

    const items: PostDto[] = page.items.map(({ post, likedByMe }) => ({
      id: post.id,
      author: hydratedAuthor,
      content: post.content,
      imageUrl: post.mediaKey
        ? this.mediaAssets.getPublicUrl(post.mediaKey)
        : null,
      embed: post.embed,
      likesCount: post.likesCount,
      likedByMe,
      commentsCount: post.commentsCount,
      createdAt: post.createdAt,
    }));

    const lastRecord = page.items[page.items.length - 1];
    const nextCursor =
      page.hasMore && lastRecord
        ? encodeFeedCursor({
            createdAt: lastRecord.post.createdAt,
            id: lastRecord.post.id,
          })
        : null;

    return { items, nextCursor };
  }
}
