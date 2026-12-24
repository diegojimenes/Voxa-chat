import type { LinkPreviewResponseDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { FeedLinkPreviewPort } from '../../domain/ports/link-preview.port';

export class PreviewLinkUseCase {
  constructor(private readonly linkPreview: FeedLinkPreviewPort) {}

  async execute(rawUrl: string): Promise<LinkPreviewResponseDto> {
    const embed = await this.linkPreview.resolve(rawUrl, { strict: true });
    if (!embed) {
      throw new DomainError(
        'LINK_PREVIEW_UNAVAILABLE',
        'Não foi possível carregar a prévia deste link.',
      );
    }
    return { embed };
  }
}
