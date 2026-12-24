import { DomainError } from '../../../../shared/domain/errors/domain.error';

export type MessageAttachmentType = 'IMAGE' | 'GIF' | 'STICKER';

export interface MessageAttachment {
  type: MessageAttachmentType;
  url: string;
  mediaKey: string | null;
  stickerId: string | null;
  label: string | null;
  width: number | null;
  height: number | null;
}

export function assertValidMessageContentAndAttachment(
  content: string,
  attachment: MessageAttachment | null,
  maxLength: number,
): void {
  if (content.length > maxLength) {
    throw new DomainError(
      'VALIDATION_ERROR',
      `A mensagem deve ter no maximo ${maxLength} caracteres.`,
    );
  }

  if (content.length === 0 && !attachment) {
    throw new DomainError('EMPTY_MESSAGE', 'A mensagem nao pode estar vazia.');
  }

  if (!attachment) {
    return;
  }

  if (attachment.type === 'IMAGE' && !attachment.mediaKey) {
    throw new DomainError(
      'VALIDATION_ERROR',
      'Anexo de imagem requer uma mediaKey valida.',
    );
  }

  if (attachment.type === 'GIF' && !attachment.mediaKey && !attachment.url) {
    throw new DomainError(
      'VALIDATION_ERROR',
      'Anexo de GIF requer mediaKey ou url valida.',
    );
  }

  if (attachment.type === 'STICKER') {
    if (content.length > 0) {
      throw new DomainError(
        'VALIDATION_ERROR',
        'Figurinhas devem ser enviadas sem legenda de texto.',
      );
    }
    if (!attachment.mediaKey && !attachment.url) {
      throw new DomainError(
        'VALIDATION_ERROR',
        'Anexo de figurinha requer url ou mediaKey valida.',
      );
    }
  }
}
