import type { CursorPage, FeedScope, PostDto } from '@voxa/contracts';
import type { UserFollowReaderPort } from '../../../auth/domain/ports/user-follow-reader.port';
import type { UserProfileReaderPort } from '../../../auth/domain/ports/user-profile-reader.port';
import type { MediaAssetReaderPort } from '../../../media/domain/ports/media-asset-reader.port';
import type { PostRepository } from '../../domain/repositories/post.repository';
import { decodeFeedCursor, encodeFeedCursor } from '../feed-cursor.util';

export class ListFeedPostsUseCase {
  constructor(
    private readonly posts: PostRepository,
    private readonly mediaAssets: MediaAssetReaderPort,
    private readonly userProfiles: UserProfileReaderPort,
    private readonly followReader?: UserFollowReaderPort,
  ) {}

  async execute(
    viewerUserId: string,
    rawCursor?: string,
    limit = 20,
    scope: FeedScope = 'following',
  ): Promise<CursorPage<PostDto>> {
    const cursor = decodeFeedCursor(rawCursor);
    const page = await this.posts.listFeed(viewerUserId, cursor, limit, scope);

    const authorIds = page.items.map((item) => item.post.authorId);
    const [profiles, followSummaries] = await Promise.all([
      this.userProfiles.findPublicByIds(authorIds),
      this.followReader
        ? this.followReader.getSummariesForUsers(viewerUserId, authorIds)
        : Promise.resolve(null),
    ]);

    const items: PostDto[] = page.items.map(({ post, likedByMe }) => {
      const baseAuthor = profiles.get(post.authorId) ?? {
        id: post.authorId,
        username: 'usuario',
        displayName: 'Usuario',
        avatarUrl: null,
        online: false,
      };
      const summary = followSummaries?.get(post.authorId);
      const author = summary
        ? {
            ...baseAuthor,
            followersCount: summary.followersCount,
            followingCount: summary.followingCount,
            isFollowing: summary.isFollowing,
          }
        : baseAuthor;

      return {
        id: post.id,
        author,
        content: post.content,
        imageUrl: post.mediaKey
          ? this.mediaAssets.getPublicUrl(post.mediaKey)
          : null,
        embed: post.embed,
        likesCount: post.likesCount,
        likedByMe,
        commentsCount: post.commentsCount,
        createdAt: post.createdAt,
      };
    });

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
