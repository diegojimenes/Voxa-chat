import { apiClient, type ApiClient } from '../../../shared/infrastructure/http/api-client';
import type {
  CreatePostRequestDto,
  CreatePostResponseDto,
  CursorPage,
  MediaUploadResponseDto,
  PostDto,
  PostLikeResponseDto,
} from '../domain/feed.types';

export class FeedApi {
  constructor(private readonly client: ApiClient = apiClient) {}

  listPosts(cursor?: string | null, limit = 20): Promise<CursorPage<PostDto>> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (cursor) params.set('cursor', cursor);
    return this.client.get<CursorPage<PostDto>>(`/feed/posts?${params.toString()}`);
  }

  uploadMedia(file: File): Promise<MediaUploadResponseDto> {
    const formData = new FormData();
    formData.append('file', file);
    return this.client.upload<MediaUploadResponseDto>('/media/upload', formData);
  }

  createPost(input: CreatePostRequestDto): Promise<CreatePostResponseDto> {
    return this.client.post<CreatePostResponseDto>('/feed/posts', input);
  }

  deletePost(postId: string): Promise<void> {
    return this.client.delete<void>(`/feed/posts/${postId}`);
  }

  likePost(postId: string): Promise<PostLikeResponseDto> {
    return this.client.post<PostLikeResponseDto>(`/feed/posts/${postId}/like`);
  }

  unlikePost(postId: string): Promise<PostLikeResponseDto> {
    return this.client.delete<PostLikeResponseDto>(`/feed/posts/${postId}/like`);
  }
}

export const feedApi = new FeedApi();
