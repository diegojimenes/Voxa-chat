import type { CreatePostResponseDto, PublicUserDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { IdGeneratorPort } from '../../../../shared/domain/ports/id-generator.port';
import type { UserProfileReaderPort } from '../../../auth/domain/ports/user-profile-reader.port';
import type { MediaAssetReaderPort } from '../../../media/domain/ports/media-asset-reader.port';
import { Post } from '../../domain/entities/post.entity';
import type { PostRepository } from '../../domain/repositories/post.repository';

export interface CreatePostCommand {
  content?: string | null;
  mediaKey?: string | null;
}

export class CreatePostUseCase {
  constructor(
    private readonly posts: PostRepository,
    private readonly mediaAssets: MediaAssetReaderPort,
    private readonly userProfiles: UserProfileReaderPort,
    private readonly idGenerator: IdGeneratorPort,
    private readonly clock: ClockPort,
  ) {}

  async execute(
    userId: string,
    input: CreatePostCommand,
  ): Promise<CreatePostResponseDto> {
    const post = Post.create({
      id: this.idGenerator.generate(),
      authorId: userId,
      content: input.content,
      mediaKey: input.mediaKey,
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

    return {
      post: {
        id: post.id,
        author: author as PublicUserDto,
        content: post.content,
        imageUrl: post.mediaKey
          ? this.mediaAssets.getPublicUrl(post.mediaKey)
          : null,
        likesCount: post.likesCount,
        likedByMe: false,
        createdAt: post.createdAt,
      },
    };
  }
}
