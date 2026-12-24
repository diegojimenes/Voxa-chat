import type { CreatePostResponseDto, PostEmbedDto, PublicUserDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { IdGeneratorPort } from '../../../../shared/domain/ports/id-generator.port';
import type { UserFollowReaderPort } from '../../../auth/domain/ports/user-follow-reader.port';
import type { UserProfileReaderPort } from '../../../auth/domain/ports/user-profile-reader.port';
import type { MediaAssetReaderPort } from '../../../media/domain/ports/media-asset-reader.port';
import { Post } from '../../domain/entities/post.entity';
import type { FeedLinkPreviewPort } from '../../domain/ports/link-preview.port';
import type { PostRepository } from '../../domain/repositories/post.repository';
import { extractFirstUrlFromText } from '../../domain/value-objects/link-embed';

export interface CreatePostCommand {
  content?: string | null;
  mediaKey?: string | null;
  linkUrl?: string | null;
}

export class CreatePostUseCase {
  constructor(
    private readonly posts: PostRepository,
    private readonly mediaAssets: MediaAssetReaderPort,
    private readonly userProfiles: UserProfileReaderPort,
    private readonly idGenerator: IdGeneratorPort,
    private readonly clock: ClockPort,
    private readonly linkPreview?: FeedLinkPreviewPort,
    private readonly followReader?: UserFollowReaderPort,
  ) {}

  async execute(
    userId: string,
    input: CreatePostCommand,
  ): Promise<CreatePostResponseDto> {
    let embed: PostEmbedDto | null = null;
    const explicitLink = typeof input.linkUrl === 'string' ? input.linkUrl.trim() : '';

    if (explicitLink.length > 0 && this.linkPreview) {
      embed = await this.linkPreview.resolve(explicitLink, { strict: true });
    } else if (!explicitLink && typeof input.content === 'string' && this.linkPreview) {
      const detected = extractFirstUrlFromText(input.content);
      if (detected) {
        try {
          embed = await this.linkPreview.resolve(detected, { strict: false });
        } catch {
          // Silently ignore invalid/SSRF/unreachable URLs auto-detected in plain text
          embed = null;
        }
      }
    }

    const post = Post.create({
      id: this.idGenerator.generate(),
      authorId: userId,
      content: input.content,
      mediaKey: input.mediaKey,
      embed,
      nowIso: this.clock.nowIso(),
    });

    if (post.mediaKey) {
      const asset = await this.mediaAssets.findByKey(post.mediaKey);
      if (!asset) {
        throw new DomainError('MEDIA_NOT_FOUND', 'Imagem informada nao encontrada.');
      }
      if (asset.ownerId !== userId) {
        throw new DomainError(
          'FORBIDDEN',
          'Voce nao pode publicar uma imagem enviada por outro usuario.',
        );
      }
    }

    await this.posts.create(post);

    const author = await this.userProfiles.findPublicById(userId);
    if (!author) {
      throw new DomainError('NOT_FOUND', 'Autor do post nao encontrado.');
    }

    const summaries = this.followReader
      ? await this.followReader.getSummariesForUsers(userId, [userId])
      : null;
    const summary = summaries?.get(userId);
    const hydratedAuthor: PublicUserDto = summary
      ? {
          ...author,
          followersCount: summary.followersCount,
          followingCount: summary.followingCount,
          isFollowing: summary.isFollowing,
        }
      : author;

    return {
      post: {
        id: post.id,
        author: hydratedAuthor,
        content: post.content,
        imageUrl: post.mediaKey
          ? this.mediaAssets.getPublicUrl(post.mediaKey)
          : null,
        embed: post.embed,
        likesCount: post.likesCount,
        likedByMe: false,
        commentsCount: post.commentsCount,
        createdAt: post.createdAt,
      },
    };
  }
}
