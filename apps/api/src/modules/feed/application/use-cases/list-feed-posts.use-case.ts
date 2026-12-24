import type { CursorPage, PostDto } from '@voxa/contracts';
import type { UserProfileReaderPort } from '../../../auth/domain/ports/user-profile-reader.port';
import type { MediaAssetReaderPort } from '../../../media/domain/ports/media-asset-reader.port';
import type { PostRepository } from '../../domain/repositories/post.repository';
import { decodeFeedCursor, encodeFeedCursor } from '../feed-cursor.util';

export class ListFeedPostsUseCase {
  constructor(
    private readonly posts: PostRepository,
    private readonly mediaAssets: MediaAssetReaderPort,
    private readonly userProfiles: UserProfileReaderPort,
  ) {}

  async execute(
    viewerUserId: string,
    rawCursor?: string,
    limit = 20,
  ): Promise<CursorPage<PostDto>> {
    const cursor = decodeFeedCursor(rawCursor);
    const page = await this.posts.listFeed(viewerUserId, cursor, limit);

    const profiles = await this.userProfiles.findPublicByIds(
      page.items.map((item) => item.post.authorId),
    );

    const items: PostDto[] = page.items.map(({ post, likedByMe }) => {
      const author = profiles.get(post.authorId) ?? {
        id: post.authorId,
        username: 'usuario',
        displayName: 'Usuario',
        avatarUrl: null,
        online: false,
      };
      return {
        id: post.id,
        author,
        content: post.content,
        imageUrl: post.mediaKey
          ? this.mediaAssets.getPublicUrl(post.mediaKey)
          : null,
        likesCount: post.likesCount,
        likedByMe,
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
