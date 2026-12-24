import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { UnitOfWorkPort } from '../../../../shared/domain/ports/unit-of-work.port';
import type { MediaAssetReaderPort } from '../../../media/domain/ports/media-asset-reader.port';
import type { MediaStoragePort } from '../../../media/domain/ports/media-storage.port';
import type { PostRepository } from '../../domain/repositories/post.repository';

export class DeletePostUseCase {
  constructor(
    private readonly posts: PostRepository,
    private readonly unitOfWork: UnitOfWorkPort,
    private readonly mediaAssets: MediaAssetReaderPort,
    private readonly mediaStorage: MediaStoragePort,
  ) {}

  async execute(userId: string, postId: string): Promise<void> {
    const post = await this.posts.findById(postId);
    if (!post) {
      throw new DomainError('POST_NOT_FOUND', 'Post nao encontrado.');
    }

    if (post.authorId !== userId) {
      throw new DomainError(
        'FORBIDDEN',
        'Apenas o autor pode excluir este post.',
      );
    }

    const deleted = await this.unitOfWork.runInTransaction(() =>
      this.posts.deletePostSync(postId),
    );
    if (!deleted) {
      throw new DomainError('POST_NOT_FOUND', 'Post nao encontrado.');
    }

    if (post.mediaKey) {
      const stillReferenced = await this.mediaAssets
        .isReferenced(post.mediaKey)
        .catch(() => true);
      if (!stillReferenced) {
        await this.mediaAssets.deleteAssetRecord(post.mediaKey).catch(() => undefined);
        await this.mediaStorage.delete(post.mediaKey).catch(() => undefined);
      }
    }
  }
}
