import type { SoundpadMimeType } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { SoundpadAudioStoragePort } from '../../domain/ports/soundpad-audio-storage.port';
import type { SoundpadRoomPresencePort } from '../../domain/ports/soundpad-room-presence.port';
import type {
  SoundpadStreamTokenPort,
  VerifiedSoundpadToken,
} from '../../domain/ports/soundpad-stream-token.port';
import type { SoundpadSoundRepository } from '../../domain/repositories/soundpad-sound.repository';
import {
  mimeToSoundpadExtension,
  type SoundpadAudioExtension,
} from '../../domain/value-objects/audio-format';

export interface ResolvedSoundpadAudioMetadata {
  soundId: string;
  storageKey: string;
  mimeType: SoundpadMimeType;
  extension: SoundpadAudioExtension;
  sizeBytes: number;
}

export class StreamSoundpadAudioUseCase {
  constructor(
    private readonly repository: SoundpadSoundRepository,
    private readonly storage: SoundpadAudioStoragePort,
    private readonly tokens: SoundpadStreamTokenPort,
    private readonly roomPresence?: SoundpadRoomPresencePort,
  ) {}

  async resolveForStream(input: {
    soundId: string;
    token?: string;
    authenticatedUserId?: string;
  }): Promise<ResolvedSoundpadAudioMetadata> {
    const rawToken = typeof input.token === 'string' ? input.token.trim() : '';
    let verifiedToken: VerifiedSoundpadToken | null = null;
    let tokenError: unknown = null;
    try {
      verifiedToken = this.tokens.verify(rawToken, input.soundId);
    } catch (error: unknown) {
      tokenError = error;
    }

    let authorizedOwnerId: string | null = null;
    let authorizedByRoomToken = false;

    if (verifiedToken) {
      if (verifiedToken.scope === 'owner') {
        authorizedOwnerId = verifiedToken.ownerId ?? null;
      } else {
        if (
          !verifiedToken.channelId ||
          (this.roomPresence?.hasActiveParticipants &&
            !this.roomPresence.hasActiveParticipants(verifiedToken.channelId))
        ) {
          throw new DomainError(
            'SOUNDPAD_STREAM_TOKEN_INVALID',
            'Token de sala expirado ou sala de voz inativa.',
          );
        }
        authorizedByRoomToken = true;
      }
    } else if (input.authenticatedUserId && rawToken.length === 0) {
      authorizedOwnerId = input.authenticatedUserId;
    } else {
      throw (
        tokenError ??
        new DomainError(
          'SOUNDPAD_STREAM_TOKEN_INVALID',
          'Token de áudio ausente ou inválido.',
        )
      );
    }

    const sound = await this.repository.findById(input.soundId);
    if (!sound || sound.isOfficial || !sound.storageKey) {
      throw new DomainError('SOUNDPAD_SOUND_NOT_FOUND', 'Som não encontrado.');
    }

    if (!authorizedByRoomToken && sound.ownerId !== authorizedOwnerId) {
      throw new DomainError(
        'FORBIDDEN',
        'Você não tem permissão para acessar este som.',
      );
    }

    const stat = await this.storage.stat(sound.storageKey);
    if (!stat || stat.sizeBytes <= 0) {
      throw new DomainError('SOUNDPAD_SOUND_NOT_FOUND', 'Arquivo de som não encontrado.');
    }

    return {
      soundId: sound.id,
      storageKey: sound.storageKey,
      mimeType: sound.mimeType,
      extension: mimeToSoundpadExtension(sound.mimeType),
      sizeBytes: stat.sizeBytes,
    };
  }

  async openStream(
    storageKey: string,
    range: { start: number; end: number },
  ): Promise<unknown> {
    const opened = await this.storage.openReadStream(storageKey, range);
    if (!opened) {
      throw new DomainError('SOUNDPAD_SOUND_NOT_FOUND', 'Arquivo de som não encontrado.');
    }
    return opened.stream;
  }
}
