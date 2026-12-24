import type { DeleteFeedCommentResponseDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { UnitOfWorkPort } from '../../../../shared/domain/ports/unit-of-work.port';
import type { FeedCommentRepository } from '../../domain/repositories/feed-comment.repository';
import type { PostRepository } from '../../domain/repositories/post.repository';

export class DeletePostCommentUseCase {
  constructor(
    private readonly posts: PostRepository,
    private readonly comments: FeedCommentRepository,
    private readonly uow: UnitOfWorkPort,
  ) {}

  async execute(
    userId: string,
    postId: string,
    commentId: string,
  ): Promise<DeleteFeedCommentResponseDto> {
    const post = await this.posts.findById(postId);
    if (!post) {
      throw new DomainError('POST_NOT_FOUND', 'Post nao encontrado.');
    }

    const comment = await this.comments.findById(commentId);
    if (!comment || comment.postId !== postId) {
      throw new DomainError('COMMENT_NOT_FOUND', 'Comentário não encontrado.');
    }

    if (!comment.canBeDeletedBy(userId, post.authorId)) {
      throw new DomainError(
        'FORBIDDEN',
        'Apenas o autor do comentário ou do post pode excluí-lo.',
      );
    }

    const commentsCount = await this.uow.runInTransaction(() =>
      this.comments.deleteCommentSync(postId, commentId),
    );
    if (commentsCount === null) {
      throw new DomainError('COMMENT_NOT_FOUND', 'Comentário não encontrado.');
    }

    return {
      postId,
      commentId,
      commentsCount,
    };
  }
}
