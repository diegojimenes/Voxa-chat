import {
  SOUNDPAD_EMOJI_MAX_LENGTH,
  SOUNDPAD_LABEL_MAX_LENGTH,
  SOUNDPAD_MAX_DURATION_MS,
  SOUNDPAD_MAX_SIZE_BYTES,
  type SoundpadMimeType,
} from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';

export interface SoundpadSoundProps {
  id: string;
  ownerId: string | null;
  label: string;
  emoji: string | null;
  mimeType: SoundpadMimeType;
  sizeBytes: number;
  durationMs: number;
  storageKey: string | null;
  builtinAsset: string | null;
  createdAt: string;
}

export class SoundpadSound {
  readonly id: string;
  readonly ownerId: string | null;
  readonly label: string;
  readonly emoji: string | null;
  readonly mimeType: SoundpadMimeType;
  readonly sizeBytes: number;
  readonly durationMs: number;
  readonly storageKey: string | null;
  readonly builtinAsset: string | null;
  readonly createdAt: string;

  private constructor(props: SoundpadSoundProps) {
    this.id = props.id;
    this.ownerId = props.ownerId;
    this.label = props.label;
    this.emoji = props.emoji;
    this.mimeType = props.mimeType;
    this.sizeBytes = props.sizeBytes;
    this.durationMs = props.durationMs;
    this.storageKey = props.storageKey;
    this.builtinAsset = props.builtinAsset;
    this.createdAt = props.createdAt;
  }

  static create(props: SoundpadSoundProps): SoundpadSound {
    const label = props.label.trim();
    if (label.length < 1 || label.length > SOUNDPAD_LABEL_MAX_LENGTH) {
      throw new DomainError(
        'VALIDATION_ERROR',
        `O nome do som deve ter entre 1 e ${SOUNDPAD_LABEL_MAX_LENGTH} caracteres.`,
      );
    }

    const emoji = props.emoji !== null ? props.emoji.trim() || null : null;
    if (emoji !== null && emoji.length > SOUNDPAD_EMOJI_MAX_LENGTH) {
      throw new DomainError(
        'VALIDATION_ERROR',
        `O ícone do som deve ter no máximo ${SOUNDPAD_EMOJI_MAX_LENGTH} caracteres.`,
      );
    }

    if (!Number.isInteger(props.sizeBytes) || props.sizeBytes <= 0) {
      throw new DomainError('SOUNDPAD_INVALID_AUDIO', 'Arquivo de áudio inválido.');
    }
    if (props.sizeBytes > SOUNDPAD_MAX_SIZE_BYTES) {
      throw new DomainError(
        'SOUNDPAD_AUDIO_TOO_LARGE',
        'O arquivo de áudio excede o limite de 2 MB.',
      );
    }

    if (!Number.isInteger(props.durationMs) || props.durationMs <= 0) {
      throw new DomainError('SOUNDPAD_INVALID_AUDIO', 'Não foi possível validar a duração do áudio.');
    }
    if (props.durationMs > SOUNDPAD_MAX_DURATION_MS) {
      throw new DomainError(
        'SOUNDPAD_AUDIO_TOO_LONG',
        'O áudio deve ter no máximo 10 segundos.',
      );
    }

    const isOfficial = props.ownerId === null;
    if (isOfficial && (!props.builtinAsset || props.storageKey !== null)) {
      throw new DomainError('VALIDATION_ERROR', 'Som oficial com referência de asset inválida.');
    }
    if (!isOfficial && (!props.storageKey || props.builtinAsset !== null)) {
      throw new DomainError('VALIDATION_ERROR', 'Som pessoal com chave de armazenamento inválida.');
    }

    return new SoundpadSound({
      ...props,
      label,
      emoji,
    });
  }

  get isOfficial(): boolean {
    return this.ownerId === null;
  }

  canBePlayedBy(userId: string): boolean {
    return this.isOfficial || this.ownerId === userId;
  }

  canBeDeletedBy(userId: string): boolean {
    return !this.isOfficial && this.ownerId === userId;
  }
}
