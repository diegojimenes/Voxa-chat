import type { PostLikeResponseDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { UnitOfWorkPort } from '../../../../shared/domain/ports/unit-of-work.port';
import type { PostRepository } from '../../domain/repositories/post.repository';

export class LikePostUseCase {
  constructor(
    private readonly posts: PostRepository,
    private readonly unitOfWork: UnitOfWorkPort,
    private readonly clock: ClockPort,
  ) {}

  async execute(userId: string, postId: string): Promise<PostLikeResponseDto> {
    const nowIso = this.clock.nowIso();
    const likesCount = await this.unitOfWork.runInTransaction(() =>
      this.posts.likePostSync(postId, userId, nowIso),
    );

    if (likesCount === null) {
      throw new DomainError('POST_NOT_FOUND', 'Post nao encontrado.');
    }

    return {
      postId,
      likesCount,
      likedByMe: true,
    };
  }
}
