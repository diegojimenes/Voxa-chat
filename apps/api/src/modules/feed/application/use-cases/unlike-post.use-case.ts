import type { PostLikeResponseDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { UnitOfWorkPort } from '../../../../shared/domain/ports/unit-of-work.port';
import type { PostRepository } from '../../domain/repositories/post.repository';

export class UnlikePostUseCase {
  constructor(
    private readonly posts: PostRepository,
    private readonly unitOfWork: UnitOfWorkPort,
  ) {}

  async execute(userId: string, postId: string): Promise<PostLikeResponseDto> {
    const likesCount = await this.unitOfWork.runInTransaction(() =>
      this.posts.unlikePostSync(postId, userId),
    );

    if (likesCount === null) {
      throw new DomainError('POST_NOT_FOUND', 'Post nao encontrado.');
    }

    return {
      postId,
      likesCount,
      likedByMe: false,
    };
  }
}
