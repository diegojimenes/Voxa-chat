import 'reflect-metadata';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type {
  CreateFeedCommentResponseDto,
  CreatePostResponseDto,
  CursorPage,
  DeleteFeedCommentResponseDto,
  FeedCommentDto,
  FollowUserResponseDto,
  LinkPreviewResponseDto,
  PostDto,
  SearchUsersResponseDto,
} from '@voxa/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module';
import { configureApp } from '../bootstrap';
import {
  ENV_CONFIG,
  loadEnvConfig,
  type EnvConfig,
} from '../shared/infrastructure/config/env.config';

const TINY_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
  0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
  0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

describe('Voxa Feed Social (Follows, Scope, Comments with Stickers/Emojis & Anti-SSRF Embeds)', () => {
  let app: INestApplication;
  let originUrl: string;
  let baseUrl: string;  const inviteAdminSecret = 'test-invite-admin-secret-32-character-long';

  async function issueInviteCode(): Promise<string> {
    const response = await fetch(`${baseUrl}/auth/invitations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-invite-admin-secret': inviteAdminSecret },
      body: JSON.stringify({ count: 1 }),
    });
    if (!response.ok) throw new Error(`Could not create test invite: ${response.status}`);
    return ((await response.json()) as { codes: string[] }).codes[0]!;
  }
  let tmpRoot: string;

  async function registerUser(username: string, displayName: string, email: string) {
    const res = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inviteCode: await issueInviteCode(),
        username,
        displayName,
        email,
        password: 'Password123',
      }),
    });
    expect(res.status).toBe(201);
    return (await res.json()) as {
      accessToken: string;
      user: { id: string; username: string };
    };
  }

  beforeAll(async () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'voxa-feed-social-'));
    const env: EnvConfig = loadEnvConfig({
      PORT: 0,
      SQLITE_PATH: ':memory:',
      INVITE_ADMIN_SECRET: 'test-invite-admin-secret-32-character-long',
      MEDIA_LOCAL_DIR: path.join(tmpRoot, 'uploads'),
      SOUNDPAD_LOCAL_DIR: path.join(tmpRoot, 'soundpad'),
    });

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ENV_CONFIG)
      .useValue(env)
      .compile();

    app = moduleRef.createNestApplication();
    configureApp(app, env);
    await app.listen(0);
    const addr = app.getHttpServer().address() as AddressInfo;
    originUrl = `http://127.0.0.1:${addr.port}`;
    baseUrl = `${originUrl}/api/v1`;
  });

  afterAll(async () => {
    await app?.close();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('handles follows, suggestions, following/explore scopes, comments with emoji/stickers (preserving media on sticker delete) and anti-SSRF link preview', async () => {
    const userA = await registerUser('alice_feed', 'Alice', 'alice.feed@voxa.dev');
    const userB = await registerUser('bruno_feed', 'Bruno', 'bruno.feed@voxa.dev');
    const userC = await registerUser('carla_feed', 'Carla', 'carla.feed@voxa.dev');

    // 1. Self-follow rejected (400 SELF_FOLLOW_NOT_ALLOWED)
    const selfFollow = await fetch(`${baseUrl}/users/${userA.user.id}/follow`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userA.accessToken}` },
    });
    expect(selfFollow.status).toBe(400);
    expect(((await selfFollow.json()) as { error: { code: string } }).error.code).toBe(
      'SELF_FOLLOW_NOT_ALLOWED',
    );

    // 2. Suggestions exclude self and include social counts
    const sugRes = await fetch(`${baseUrl}/users/suggestions?limit=5`, {
      headers: { Authorization: `Bearer ${userA.accessToken}` },
    });
    expect(sugRes.status).toBe(200);
    const sugBody = (await sugRes.json()) as SearchUsersResponseDto;
    expect(sugBody.items.some((u) => u.id === userA.user.id)).toBe(false);
    expect(sugBody.items.some((u) => u.id === userB.user.id)).toBe(true);
    expect(sugBody.items[0]?.isFollowing).toBe(false);

    // 3. Posts by A, B, C -> default scope=following for A only shows A; explore shows all
    const postARes = await fetch(`${baseUrl}/feed/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userA.accessToken}`,
      },
      body: JSON.stringify({ content: 'Post da Alice http://localhost:5173 texto seguro' }),
    });
    expect(postARes.status).toBe(201);
    const postA = ((await postARes.json()) as CreatePostResponseDto).post;
    // Localhost URL in plain text is silently ignored (no embed, no error)
    expect(postA.embed).toBeNull();
    expect(postA.commentsCount).toBe(0);

    const postBRes = await fetch(`${baseUrl}/feed/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userB.accessToken}`,
      },
      body: JSON.stringify({ content: 'Post do Bruno' }),
    });
    expect(postBRes.status).toBe(201);
    const postB = ((await postBRes.json()) as CreatePostResponseDto).post;

    const followingBefore = (await (
      await fetch(`${baseUrl}/feed/posts`, {
        headers: { Authorization: `Bearer ${userA.accessToken}` },
      })
    ).json()) as CursorPage<PostDto>;
    expect(followingBefore.items.map((p) => p.id)).toEqual([postA.id]);

    const exploreAll = (await (
      await fetch(`${baseUrl}/feed/posts?scope=explore`, {
        headers: { Authorization: `Bearer ${userA.accessToken}` },
      })
    ).json()) as CursorPage<PostDto>;
    expect(exploreAll.items.map((p) => p.id)).toContain(postA.id);
    expect(exploreAll.items.map((p) => p.id)).toContain(postB.id);

    // 4. Alice follows Bruno (idempotent) -> Bruno's post appears in Alice's following feed
    const follow1 = await fetch(`${baseUrl}/users/${userB.user.id}/follow`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userA.accessToken}` },
    });
    expect(follow1.status).toBe(200);
    const follow1Body = (await follow1.json()) as FollowUserResponseDto;
    expect(follow1Body).toEqual({
      userId: userB.user.id,
      following: true,
      followersCount: 1,
      followingCount: 0,
      actorFollowingCount: 1,
    });

    const followingAfter = (await (
      await fetch(`${baseUrl}/feed/posts?scope=following`, {
        headers: { Authorization: `Bearer ${userA.accessToken}` },
      })
    ).json()) as CursorPage<PostDto>;
    expect(followingAfter.items.map((p) => p.id)).toContain(postB.id);
    const brunoPostInFeed = followingAfter.items.find((p) => p.id === postB.id)!;
    expect(brunoPostInFeed.author.isFollowing).toBe(true);
    expect(brunoPostInFeed.author.followersCount).toBe(1);

    // 5. Comments: empty rejected, emoji-only accepted, custom sticker-only accepted & preserved after sticker delete
    const emptyComment = await fetch(`${baseUrl}/feed/posts/${postA.id}/comments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userB.accessToken}`,
      },
      body: JSON.stringify({ content: '   ' }),
    });
    expect(emptyComment.status).toBe(400);
    expect(((await emptyComment.json()) as { error: { code: string } }).error.code).toBe(
      'EMPTY_COMMENT',
    );

    const emojiCommentRes = await fetch(`${baseUrl}/feed/posts/${postA.id}/comments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userB.accessToken}`,
      },
      body: JSON.stringify({ content: '🔥' }),
    });
    expect(emojiCommentRes.status).toBe(201);
    const emojiComment = (await emojiCommentRes.json()) as CreateFeedCommentResponseDto;
    expect(emojiComment.commentsCount).toBe(1);
    expect(emojiComment.comment.content).toBe('🔥');

    // Upload custom sticker by Bruno, comment with sticker-only, then delete custom sticker
    const stickerForm = new FormData();
    stickerForm.append('file', new Blob([new Uint8Array(TINY_PNG)], { type: 'image/png' }), 'st.png');
    const stUploadRes = await fetch(`${baseUrl}/media/upload?purpose=sticker`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userB.accessToken}` },
      body: stickerForm,
    });
    expect(stUploadRes.status).toBe(201);
    const stUploaded = (await stUploadRes.json()) as { mediaKey: string; url: string };

    const stCreateRes = await fetch(`${baseUrl}/stickers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userB.accessToken}`,
      },
      body: JSON.stringify({ mediaKey: stUploaded.mediaKey, label: 'Brabo' }),
    });
    expect(stCreateRes.status).toBe(201);
    const customSticker = ((await stCreateRes.json()) as { sticker: { id: string; url: string } }).sticker;

    const stickerCommentRes = await fetch(`${baseUrl}/feed/posts/${postA.id}/comments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userB.accessToken}`,
      },
      body: JSON.stringify({ stickerId: customSticker.id }),
    });
    expect(stickerCommentRes.status).toBe(201);
    const stickerComment = (await stickerCommentRes.json()) as CreateFeedCommentResponseDto;
    expect(stickerComment.commentsCount).toBe(2);
    expect(stickerComment.comment.sticker?.url).toBe(customSticker.url);

    // Delete custom sticker -> comment still keeps sticker.url and media asset still serves 200
    const delStickerRes = await fetch(`${baseUrl}/stickers/${customSticker.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userB.accessToken}` },
    });
    expect(delStickerRes.status).toBe(204);

    const mediaStillThere = await fetch(`${originUrl}${customSticker.url}`);
    expect(mediaStillThere.status).toBe(200);

    const commentsListRes = await fetch(`${baseUrl}/feed/posts/${postA.id}/comments`, {
      headers: { Authorization: `Bearer ${userA.accessToken}` },
    });
    expect(commentsListRes.status).toBe(200);
    const commentsPage = (await commentsListRes.json()) as CursorPage<FeedCommentDto>;
    expect(commentsPage.items).toHaveLength(2);
    expect(commentsPage.items[1]?.sticker?.stickerId).toBeNull();
    expect(commentsPage.items[1]?.sticker?.url).toBe(customSticker.url);

    // 6. Comment deletion permissions: Carla (third party) -> 403; Alice (post author) -> 200
    const carlaDel = await fetch(
      `${baseUrl}/feed/posts/${postA.id}/comments/${emojiComment.comment.id}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${userC.accessToken}` },
      },
    );
    expect(carlaDel.status).toBe(403);

    const aliceDel = await fetch(
      `${baseUrl}/feed/posts/${postA.id}/comments/${emojiComment.comment.id}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${userA.accessToken}` },
      },
    );
    expect(aliceDel.status).toBe(200);
    const aliceDelBody = (await aliceDel.json()) as DeleteFeedCommentResponseDto;
    expect(aliceDelBody.commentsCount).toBe(1);

    // 7. Anti-SSRF on POST /feed/link-preview
    for (const ssrfUrl of [
      'http://127.0.0.1/secret',
      'http://169.254.169.254/latest/meta-data/',
      'http://localhost:3101/api/v1/health',
      'http://[::1]/admin',
      'http://[::ffff:127.0.0.1]/admin',
    ]) {
      const ssrfRes = await fetch(`${baseUrl}/feed/link-preview`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userA.accessToken}`,
        },
        body: JSON.stringify({ url: ssrfUrl }),
      });
      expect(ssrfRes.status, ssrfUrl).toBe(400);
      expect(((await ssrfRes.json()) as { error: { code: string } }).error.code).toBe(
        'INVALID_EMBED_URL',
      );
    }

    // 8. Unfollow Bruno -> followersCount returns to 0
    const unfollowRes = await fetch(`${baseUrl}/users/${userB.user.id}/follow`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userA.accessToken}` },
    });
    expect(unfollowRes.status).toBe(200);
    expect((await unfollowRes.json()) as FollowUserResponseDto).toEqual({
      userId: userB.user.id,
      following: false,
      followersCount: 0,
      followingCount: 0,
      actorFollowingCount: 0,
    });
    void (null as unknown as LinkPreviewResponseDto);
  });
});
