import type {
  MessageAttachmentDto,
  MessageAttachmentInputDto,
} from '@voxa/contracts';
import { DomainError } from '../../../shared/domain/errors/domain.error';
import type { GifProviderPort } from '../../gifs/domain/ports/gif-provider.port';
import type { MediaAssetReaderPort } from '../../media/domain/ports/media-asset-reader.port';
import type { StickerReaderPort } from '../../stickers/domain/ports/sticker-reader.port';
import type { MessageAttachment } from '../domain/entities/message-attachment';

export interface AttachmentResolutionPorts {
  mediaAssets?: MediaAssetReaderPort;
  stickerReader?: StickerReaderPort;
  gifProvider?: GifProviderPort;
}

export async function resolveMessageAttachment(
  userId: string,
  input: MessageAttachmentInputDto | null | undefined,
  ports: AttachmentResolutionPorts,
): Promise<MessageAttachment | null> {
  if (!input) {
    return null;
  }

  if (input.type === 'IMAGE') {
    if (!ports.mediaAssets) {
      throw new DomainError(
        'INTERNAL_SERVER_ERROR',
        'Servico de midia indisponivel.',
      );
    }
    const asset = await ports.mediaAssets.findByKey(input.mediaKey);
    if (!asset) {
      throw new DomainError(
        'MEDIA_NOT_FOUND',
        'Imagem informada nao encontrada.',
      );
    }
    if (asset.ownerId !== userId) {
      throw new DomainError(
        'FORBIDDEN',
        'Voce nao pode enviar uma imagem enviada por outro usuario.',
      );
    }
    if (asset.mimeType === 'image/gif') {
      throw new DomainError(
        'MEDIA_UNSUPPORTED_TYPE',
        'Arquivos GIF devem ser enviados como anexo do tipo GIF.',
      );
    }

    return {
      type: 'IMAGE',
      url: ports.mediaAssets.getPublicUrl(asset.mediaKey),
      mediaKey: asset.mediaKey,
      stickerId: null,
      label: input.label?.trim() || null,
      width: input.width ?? null,
      height: input.height ?? null,
    };
  }

  if (input.type === 'GIF') {
    if (input.mediaKey) {
      if (!ports.mediaAssets) {
        throw new DomainError(
          'INTERNAL_SERVER_ERROR',
          'Servico de midia indisponivel.',
        );
      }
      const asset = await ports.mediaAssets.findByKey(input.mediaKey);
      if (!asset) {
        throw new DomainError('MEDIA_NOT_FOUND', 'GIF informado nao encontrado.');
      }
      if (asset.ownerId !== userId) {
        throw new DomainError(
          'FORBIDDEN',
          'Voce nao pode enviar um GIF enviado por outro usuario.',
        );
      }
      if (asset.mimeType !== 'image/gif') {
        throw new DomainError(
          'MEDIA_UNSUPPORTED_TYPE',
          'O arquivo informado nao e um GIF valido.',
        );
      }

      return {
        type: 'GIF',
        url: ports.mediaAssets.getPublicUrl(asset.mediaKey),
        mediaKey: asset.mediaKey,
        stickerId: null,
        label: input.label?.trim() || null,
        width: input.width ?? null,
        height: input.height ?? null,
      };
    }

    const rawUrl = input.url?.trim() ?? '';
    if (!rawUrl || !ports.gifProvider?.isAllowedGifUrl(rawUrl)) {
      throw new DomainError(
        'INVALID_MEDIA_URL',
        'URL de GIF fora da lista permitida.',
      );
    }

    return {
      type: 'GIF',
      url: rawUrl,
      mediaKey: null,
      stickerId: null,
      label: input.label?.trim() || null,
      width: input.width ?? null,
      height: input.height ?? null,
    };
  }

  // STICKER
  if (!ports.stickerReader) {
    throw new DomainError(
      'INTERNAL_SERVER_ERROR',
      'Servico de figurinhas indisponivel.',
    );
  }
  const sticker = await ports.stickerReader.findById(input.stickerId);
  if (!sticker) {
    throw new DomainError('STICKER_NOT_FOUND', 'Figurinha nao encontrada.');
  }
  if (!sticker.isOfficial && sticker.ownerId !== userId) {
    throw new DomainError(
      'FORBIDDEN',
      'Voce nao tem permissao para enviar esta figurinha.',
    );
  }

  return {
    type: 'STICKER',
    url: sticker.url,
    mediaKey: sticker.mediaKey,
    stickerId: sticker.id,
    label: sticker.label,
    width: 256,
    height: 256,
  };
}

export function mapAttachmentToDto(
  attachment: MessageAttachment | null,
  mediaAssets?: MediaAssetReaderPort,
): MessageAttachmentDto | null {
  if (!attachment) {
    return null;
  }

  const resolvedUrl =
    attachment.mediaKey && mediaAssets
      ? mediaAssets.getPublicUrl(attachment.mediaKey)
      : attachment.url;

  return {
    type: attachment.type,
    url: resolvedUrl,
    mediaKey: attachment.mediaKey,
    stickerId: attachment.stickerId,
    label: attachment.label,
    width: attachment.width,
    height: attachment.height,
  };
}
