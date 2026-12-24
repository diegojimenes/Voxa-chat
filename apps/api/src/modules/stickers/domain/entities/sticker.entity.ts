import { DomainError } from '../../../../shared/domain/errors/domain.error';

export const STICKER_LABEL_MAX_LENGTH = 40;
export const STICKER_PACK_NAME_MAX_LENGTH = 40;

export interface StickerProps {
  id: string;
  packSlug: string;
  packName: string;
  label: string;
  mediaKey: string | null;
  builtinAsset: string | null;
  ownerId: string | null;
  createdAt: string;
}

export interface CreateCustomStickerInput {
  id: string;
  ownerId: string;
  mediaKey: string;
  label: string;
  packName?: string;
  nowIso: string;
}

export class Sticker {
  private readonly props: StickerProps;

  private constructor(props: StickerProps) {
    this.props = props;
  }

  static createCustom(input: CreateCustomStickerInput): Sticker {
    const label = input.label.trim();
    if (!label || label.length > STICKER_LABEL_MAX_LENGTH) {
      throw new DomainError(
        'VALIDATION_ERROR',
        `O nome da figurinha deve ter entre 1 e ${STICKER_LABEL_MAX_LENGTH} caracteres.`,
      );
    }

    const packName = (input.packName?.trim() || 'Minhas Figurinhas').slice(
      0,
      STICKER_PACK_NAME_MAX_LENGTH,
    );
    const mediaKey = input.mediaKey.trim();
    if (!mediaKey) {
      throw new DomainError('VALIDATION_ERROR', 'Informe a imagem da figurinha.');
    }

    return new Sticker({
      id: input.id,
      packSlug: 'custom',
      packName,
      label,
      mediaKey,
      builtinAsset: null,
      ownerId: input.ownerId,
      createdAt: input.nowIso,
    });
  }

  static rehydrate(props: StickerProps): Sticker {
    return new Sticker(props);
  }

  get id(): string {
    return this.props.id;
  }

  get packSlug(): string {
    return this.props.packSlug;
  }

  get packName(): string {
    return this.props.packName;
  }

  get label(): string {
    return this.props.label;
  }

  get mediaKey(): string | null {
    return this.props.mediaKey;
  }

  get builtinAsset(): string | null {
    return this.props.builtinAsset;
  }

  get ownerId(): string | null {
    return this.props.ownerId;
  }

  get isOfficial(): boolean {
    return this.props.ownerId === null;
  }

  get createdAt(): string {
    return this.props.createdAt;
  }
}
