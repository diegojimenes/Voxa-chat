import type {
  CreateSoundpadSoundResponseDto,
  SoundpadListResponseDto,
  SoundpadScope,
} from '@voxa/contracts';
import { apiClient, type ApiClient } from '../../../shared/infrastructure/http/api-client';
import type { UploadSoundpadSoundInput } from '../domain/soundpad.types';

export class SoundpadApi {
  constructor(private readonly client: ApiClient = apiClient) {}

  listSounds(
    scope: SoundpadScope = 'all',
    signal?: AbortSignal,
  ): Promise<SoundpadListResponseDto> {
    const params = new URLSearchParams({ scope });
    return this.client.get<SoundpadListResponseDto>(
      `/soundpad/sounds?${params.toString()}`,
      signal,
    );
  }

  uploadSound(
    input: UploadSoundpadSoundInput,
  ): Promise<CreateSoundpadSoundResponseDto> {
    const formData = new FormData();
    formData.append('file', input.file);
    formData.append('label', input.label.trim());
    if (input.emoji && input.emoji.trim().length > 0) {
      formData.append('emoji', input.emoji.trim());
    }
    return this.client.upload<CreateSoundpadSoundResponseDto>(
      '/soundpad/sounds',
      formData,
    );
  }

  deleteSound(soundId: string): Promise<void> {
    return this.client.delete<void>(`/soundpad/sounds/${soundId}`);
  }
}

export const soundpadApi = new SoundpadApi();
