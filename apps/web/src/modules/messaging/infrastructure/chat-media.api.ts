import { apiClient, type ApiClient } from '../../../shared/infrastructure/http/api-client';
import type {
  CreateStickerRequestDto,
  CreateStickerResponseDto,
  GifSearchResponseDto,
  MediaPurpose,
  MediaUploadResponseDto,
  StickerListResponseDto,
  StickerScope,
} from '../domain/messaging.types';

export class ChatMediaApi {
  constructor(private readonly client: ApiClient = apiClient) {}

  uploadChatMedia(
    file: File,
    purpose: Extract<MediaPurpose, 'chat' | 'sticker'> = 'chat',
  ): Promise<MediaUploadResponseDto> {
    const formData = new FormData();
    formData.append('file', file);
    return this.client.upload<MediaUploadResponseDto>(
      `/media/upload?purpose=${encodeURIComponent(purpose)}`,
      formData,
    );
  }

  listStickers(scope: StickerScope = 'all'): Promise<StickerListResponseDto> {
    const params = new URLSearchParams({ scope });
    return this.client.get<StickerListResponseDto>(`/stickers?${params.toString()}`);
  }

  createSticker(
    input: CreateStickerRequestDto,
  ): Promise<CreateStickerResponseDto> {
    return this.client.post<CreateStickerResponseDto>('/stickers', input);
  }

  deleteSticker(stickerId: string): Promise<void> {
    return this.client.delete<void>(`/stickers/${stickerId}`);
  }

  searchGifs(
    query: string,
    limit = 20,
    signal?: AbortSignal,
  ): Promise<GifSearchResponseDto> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (query.trim().length > 0) {
      params.set('q', query.trim());
    }
    return this.client.get<GifSearchResponseDto>(
      `/gifs/search?${params.toString()}`,
      signal,
    );
  }
}

export const chatMediaApi = new ChatMediaApi();
