import type { SoundpadSoundDto } from '@voxa/contracts';
import type { SoundpadSound } from '../../domain/entities/soundpad-sound.entity';
import type { SoundpadStreamTokenPort } from '../../domain/ports/soundpad-stream-token.port';

export class SoundpadDtoMapper {
  constructor(private readonly tokens: SoundpadStreamTokenPort) {}

  toOwnerDto(sound: SoundpadSound): SoundpadSoundDto {
    const audioUrl = this.buildOwnerAudioUrl(sound);
    return this.buildDto(sound, audioUrl);
  }

  toRoomDto(sound: SoundpadSound, channelId: string): SoundpadSoundDto {
    const audioUrl = this.buildRoomAudioUrl(sound, channelId);
    return this.buildDto(sound, audioUrl);
  }

  private buildOwnerAudioUrl(sound: SoundpadSound): string {
    if (sound.isOfficial && sound.builtinAsset) {
      return `/api/v1/soundpad/assets/${sound.builtinAsset}`;
    }
    const { token } = this.tokens.signOwnerToken({
      soundId: sound.id,
      ownerId: sound.ownerId ?? '',
    });
    return `/api/v1/soundpad/sounds/${sound.id}/audio?token=${encodeURIComponent(token)}`;
  }

  private buildRoomAudioUrl(sound: SoundpadSound, channelId: string): string {
    if (sound.isOfficial && sound.builtinAsset) {
      return `/api/v1/soundpad/assets/${sound.builtinAsset}`;
    }
    const { token } = this.tokens.signRoomToken({
      soundId: sound.id,
      channelId,
    });
    return `/api/v1/soundpad/sounds/${sound.id}/audio?token=${encodeURIComponent(token)}`;
  }

  private buildDto(sound: SoundpadSound, audioUrl: string): SoundpadSoundDto {
    return {
      id: sound.id,
      label: sound.label,
      emoji: sound.emoji,
      mimeType: sound.mimeType,
      sizeBytes: sound.sizeBytes,
      durationMs: sound.durationMs,
      audioUrl,
      ownerId: sound.ownerId,
      isOfficial: sound.isOfficial,
      createdAt: sound.createdAt,
    };
  }
}
