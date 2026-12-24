import { apiClient, type ApiClient } from '../../../shared/infrastructure/http/api-client';
import type {
  CreateFeedCommentRequestDto,
  CreateFeedCommentResponseDto,
  CreatePostRequestDto,
  CreatePostResponseDto,
  CursorPage,
  DeleteFeedCommentResponseDto,
  FeedCommentDto,
  FeedScope,
  FollowUserResponseDto,
  LinkPreviewResponseDto,
  MediaUploadResponseDto,
  PostDto,
  PostLikeResponseDto,
  SearchUsersResponseDto,
  StickerListResponseDto,
} from '../domain/feed.types';

export class FeedApi {
  constructor(private readonly client: ApiClient = apiClient) {}

  listPosts(
    cursor?: string | null,
    limit = 20,
    scope: FeedScope = 'following',
  ): Promise<CursorPage<PostDto>> {
    const params = new URLSearchParams({ limit: String(limit), scope });
    if (cursor) params.set('cursor', cursor);
    return this.client.get<CursorPage<PostDto>>(`/feed/posts?${params.toString()}`);
  }

  listUserPosts(
    userId: string,
    cursor?: string | null,
    limit = 20,
  ): Promise<CursorPage<PostDto>> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (cursor) params.set('cursor', cursor);
    return this.client.get<CursorPage<PostDto>>(
      `/feed/users/${userId}/posts?${params.toString()}`,
    );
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

  previewLink(url: string, signal?: AbortSignal): Promise<LinkPreviewResponseDto> {
    return this.client.request<LinkPreviewResponseDto>('/feed/link-preview', {
      method: 'POST',
      body: { url },
      signal,
    });
  }

  listComments(
    postId: string,
    cursor?: string | null,
    limit = 20,
  ): Promise<CursorPage<FeedCommentDto>> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (cursor) params.set('cursor', cursor);
    return this.client.get<CursorPage<FeedCommentDto>>(
      `/feed/posts/${postId}/comments?${params.toString()}`,
    );
  }

  createComment(
    postId: string,
    input: CreateFeedCommentRequestDto,
  ): Promise<CreateFeedCommentResponseDto> {
    return this.client.post<CreateFeedCommentResponseDto>(
      `/feed/posts/${postId}/comments`,
      input,
    );
  }

  deleteComment(
    postId: string,
    commentId: string,
  ): Promise<DeleteFeedCommentResponseDto> {
    return this.client.delete<DeleteFeedCommentResponseDto>(
      `/feed/posts/${postId}/comments/${commentId}`,
    );
  }

  listStickers(scope: 'all' | 'official' | 'mine' = 'all'): Promise<StickerListResponseDto> {
    const params = new URLSearchParams({ scope });
    return this.client.get<StickerListResponseDto>(`/stickers?${params.toString()}`);
  }

  getUserSuggestions(limit = 8): Promise<SearchUsersResponseDto> {
    const params = new URLSearchParams({ limit: String(limit) });
    return this.client.get<SearchUsersResponseDto>(`/users/suggestions?${params.toString()}`);
  }

  searchUsers(
    query: string,
    limit = 12,
    signal?: AbortSignal,
  ): Promise<SearchUsersResponseDto> {
    const params = new URLSearchParams({ q: query.trim(), limit: String(limit) });
    return this.client.get<SearchUsersResponseDto>(
      `/users/search?${params.toString()}`,
      signal,
    );
  }

  followUser(userId: string): Promise<FollowUserResponseDto> {
    return this.client.post<FollowUserResponseDto>(`/users/${userId}/follow`);
  }

  unfollowUser(userId: string): Promise<FollowUserResponseDto> {
    return this.client.delete<FollowUserResponseDto>(`/users/${userId}/follow`);
  }
}

export const feedApi = new FeedApi();
