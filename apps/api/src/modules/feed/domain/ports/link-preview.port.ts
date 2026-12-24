import type { PostEmbedDto } from '@voxa/contracts';

export const FEED_LINK_PREVIEW_PORT = Symbol('FEED_LINK_PREVIEW_PORT');

export interface FeedLinkPreviewPort {
  resolve(
    rawUrl: string,
    options?: { strict?: boolean },
  ): Promise<PostEmbedDto | null>;
}
