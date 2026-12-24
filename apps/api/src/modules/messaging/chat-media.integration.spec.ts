import 'reflect-metadata';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  MESSAGING_WS_EVENTS,
  type ChannelMessageDto,
  type DirectConversationListResponseDto,
  type DirectMessageDto,
  type GifSearchResponseDto,
  type MediaUploadResponseDto,
  type StickerListResponseDto,
  type WsChannelMessageNotifyEvent,
} from '@voxa/contracts';
import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../app.module';
import { configureApp } from '../../bootstrap';
import {
  ENV_CONFIG,
  loadEnvConfig,
  type EnvConfig,
} from '../../shared/infrastructure/config/env.config';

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

const TINY_GIF89A = Buffer.from(
  '47494638396101000100800000000000ffffff21f90401000000002c00000000010001000002024401003b',
  'hex',
);

describe('Chat Media, Stickers & GIFs (REST + Socket.IO Integration)', () => {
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
  let tmpUploadDir: string;
  const openSockets: Socket[] = [];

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

  async function uploadFile(
    token: string,
    buffer: Buffer,
    filename: string,
    mimeType: string,
    purpose?: string,
  ): Promise<Response> {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(buffer)], { type: mimeType }), filename);
    const query = purpose ? `?purpose=${encodeURIComponent(purpose)}` : '';
    return fetch(`${baseUrl}/media/upload${query}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
  }

  function connectSocket(token: string): Promise<Socket> {
    return new Promise((resolve, reject) => {
      const s = io(originUrl, {
        auth: { token },
        reconnection: false,
        transports: ['websocket'],
      });
      openSockets.push(s);
      s.on('connect', () => resolve(s));
      s.on('connect_error', (err) => reject(err));
    });
  }

  beforeAll(async () => {
    tmpUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'voxa-chat-media-test-'));
    const testEnv: EnvConfig = loadEnvConfig({
      PORT: 0,
      SQLITE_PATH: ':memory:',
      INVITE_ADMIN_SECRET: 'test-invite-admin-secret-32-character-long',
      MEDIA_LOCAL_DIR: tmpUploadDir,
      MEDIA_PUBLIC_BASE_URL: '/api/v1/media',
      GIF_PROVIDER: 'local',
      JWT_SECRET: 'chat-media-integration-secret-32chars',
      CORS_ORIGIN: '*',
    });

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ENV_CONFIG)
      .useValue(testEnv)
      .compile();

    app = moduleRef.createNestApplication();
    configureApp(app, testEnv);
    await app.listen(0);

    const address = app.getHttpServer().address() as AddressInfo;
    originUrl = `http://127.0.0.1:${address.port}`;
    baseUrl = `${originUrl}/api/v1`;
  });

  afterAll(async () => {
    for (const s of openSockets) {
      s.disconnect();
    }
    if (app) {
      await app.close();
    }
    if (tmpUploadDir) {
      fs.rmSync(tmpUploadDir, { recursive: true, force: true });
    }
  });

  it('enforces upload purposes, magic bytes, relative URLs, nosniff headers, stickers CRUD + history preservation, GIF catalog + whitelist, and channel/DM attachments', async () => {
    const alice = await registerUser('alice_media', 'Alice', 'alice_media@voxa.dev');
    const bob = await registerUser('bob_media', 'Bob', 'bob_media@voxa.dev');

    // 1. Upload chat image (PNG) -> relative URL + nosniff
    const chatPngRes = await uploadFile(alice.accessToken, TINY_PNG, 'shot.png', 'image/png', 'chat');
    expect(chatPngRes.status).toBe(201);
    const chatPng = (await chatPngRes.json()) as MediaUploadResponseDto;
    expect(chatPng.mediaKey.startsWith('chat/')).toBe(true);
    expect(chatPng.url.startsWith(`/api/v1/media/${chatPng.mediaKey}?token=`)).toBe(true);
    expect(chatPng.purpose).toBe('chat');

    const servePng = await fetch(`${originUrl}${chatPng.url}`);
    expect(servePng.status).toBe(200);
    expect(servePng.headers.get('x-content-type-options')).toBe('nosniff');
    expect(servePng.headers.get('content-type')).toBe('image/png');

    // 2. Upload chat GIF (GIF89a) succeeds, feed GIF fails (415), SVG fails (415), oversized sticker fails (413)
    const chatGifRes = await uploadFile(alice.accessToken, TINY_GIF89A, 'anim.gif', 'image/gif', 'chat');
    expect(chatGifRes.status).toBe(201);
    const chatGif = (await chatGifRes.json()) as MediaUploadResponseDto;
    expect(chatGif.mimeType).toBe('image/gif');

    const feedGifRes = await uploadFile(alice.accessToken, TINY_GIF89A, 'anim.gif', 'image/gif', 'feed');
    expect(feedGifRes.status).toBe(415);

    const svgRes = await uploadFile(
      alice.accessToken,
      Buffer.from('<svg><script>alert(1)</script></svg>', 'utf8'),
      'evil.svg',
      'image/png',
      'chat',
    );
    expect(svgRes.status).toBe(415);

    const bigStickerBuf = Buffer.alloc(1024 * 1024 + 64);
    TINY_PNG.copy(bigStickerBuf, 0);
    const bigStickerRes = await uploadFile(alice.accessToken, bigStickerBuf, 'big.png', 'image/png', 'sticker');
    expect(bigStickerRes.status).toBe(413);

    // 3. Official sticker pack seeded & served cleanly
    const listStickersRes = await fetch(`${baseUrl}/stickers`, {
      headers: { Authorization: `Bearer ${alice.accessToken}` },
    });
    expect(listStickersRes.status).toBe(200);
    const stickerList = (await listStickersRes.json()) as StickerListResponseDto;
    const officialPack = stickerList.packs.find((p) => p.slug === 'voxa-oficial');
    expect(officialPack).toBeDefined();
    expect(officialPack!.stickers).toHaveLength(12);
    const firstOfficial = officialPack!.stickers[0];

    const officialAssetRes = await fetch(`${originUrl}${firstOfficial.url}`);
    expect(officialAssetRes.status).toBe(200);
    expect(officialAssetRes.headers.get('content-type')).toBe('image/png');
    expect(officialAssetRes.headers.get('x-content-type-options')).toBe('nosniff');

    // Cannot delete official sticker
    const delOfficialRes = await fetch(`${baseUrl}/stickers/${firstOfficial.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${alice.accessToken}` },
    });
    expect(delOfficialRes.status).toBe(403);

    // 4. Create custom sticker + block non-owner delete + preserve history on owner delete
    const stickerUploadRes = await uploadFile(alice.accessToken, TINY_PNG, 'my-sticker.png', 'image/png', 'sticker');
    expect(stickerUploadRes.status).toBe(201);
    const stickerMedia = (await stickerUploadRes.json()) as MediaUploadResponseDto;

    const createStickerRes = await fetch(`${baseUrl}/stickers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.accessToken}`,
      },
      body: JSON.stringify({ mediaKey: stickerMedia.mediaKey, label: 'Meu GG' }),
    });
    expect(createStickerRes.status).toBe(201);
    const { sticker: customSticker } = (await createStickerRes.json()) as {
      sticker: { id: string; url: string; mediaKey: string };
    };

    // Bob cannot delete Alice's custom sticker
    const bobDelRes = await fetch(`${baseUrl}/stickers/${customSticker.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${bob.accessToken}` },
    });
    expect(bobDelRes.status).toBe(403);

    // 5. GIF search + local GIF asset serving
    const gifSearchRes = await fetch(`${baseUrl}/gifs/search?q=vitoria`, {
      headers: { Authorization: `Bearer ${alice.accessToken}` },
    });
    expect(gifSearchRes.status).toBe(200);
    const gifSearch = (await gifSearchRes.json()) as GifSearchResponseDto;
    expect(gifSearch.provider).toBe('local');
    expect(gifSearch.items.length).toBeGreaterThan(0);
    const localGifItem = gifSearch.items[0];

    const gifAssetRes = await fetch(`${originUrl}${localGifItem.url}`);
    expect(gifAssetRes.status).toBe(200);
    expect(gifAssetRes.headers.get('content-type')).toBe('image/gif');
    expect(gifAssetRes.headers.get('x-content-type-options')).toBe('nosniff');
    const gifBytes = Buffer.from(await gifAssetRes.arrayBuffer());
    expect(gifBytes.subarray(0, 6).toString('ascii')).toBe('GIF89a');

    // 6. Create group + Bob joins + listen for channel:message:notify
    const groupRes = await fetch(`${baseUrl}/groups`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.accessToken}`,
      },
      body: JSON.stringify({ name: 'Grupo Midia' }),
    });
    const { group } = (await groupRes.json()) as {
      group: { id: string; inviteCode: string; channels: Array<{ id: string; type: string }> };
    };
    const textChannel = group.channels.find((c) => c.type === 'TEXT')!;

    await fetch(`${baseUrl}/groups/join`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bob.accessToken}`,
      },
      body: JSON.stringify({ inviteCode: group.inviteCode }),
    });

    const bobSocket = await connectSocket(bob.accessToken);
    const notifyPromise = new Promise<WsChannelMessageNotifyEvent>((resolve) => {
      bobSocket.once(MESSAGING_WS_EVENTS.CHANNEL_MESSAGE_NOTIFICATION, resolve);
    });

    // Send IMAGE with caption in channel
    const sendImgMsgRes = await fetch(`${baseUrl}/channels/${textChannel.id}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.accessToken}`,
      },
      body: JSON.stringify({
        content: 'olha esse print',
        attachment: { type: 'IMAGE', mediaKey: chatPng.mediaKey, width: 800, height: 600 },
      }),
    });
    expect(sendImgMsgRes.status).toBe(201);
    const notifyEvt = await notifyPromise;
    expect(notifyEvt.previewText).toBe('Imagem: olha esse print');
    expect(notifyEvt.message.attachment?.type).toBe('IMAGE');
    expect(notifyEvt.message.attachment?.url.split('?')[0]).toBe(
      chatPng.url.split('?')[0],
    );
    expect(notifyEvt.message.attachment?.url).toContain('?token=');

    // Send custom sticker in channel, then delete custom sticker -> historical message & media URL stay alive!
    const sendStickerMsgRes = await fetch(`${baseUrl}/channels/${textChannel.id}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.accessToken}`,
      },
      body: JSON.stringify({
        attachment: { type: 'STICKER', stickerId: customSticker.id },
      }),
    });
    expect(sendStickerMsgRes.status).toBe(201);

    // Reject sticker + text caption
    const badStickerCaptionRes = await fetch(`${baseUrl}/channels/${textChannel.id}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.accessToken}`,
      },
      body: JSON.stringify({
        content: 'nao pode legenda',
        attachment: { type: 'STICKER', stickerId: firstOfficial.id },
      }),
    });
    expect(badStickerCaptionRes.status).toBe(400);

    // Reject untrusted GIF URL
    const badGifUrlRes = await fetch(`${baseUrl}/channels/${textChannel.id}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.accessToken}`,
      },
      body: JSON.stringify({
        attachment: { type: 'GIF', url: 'https://evil.example.com/pixel.gif' },
      }),
    });
    expect(badGifUrlRes.status).toBe(400);
    const badGifBody = (await badGifUrlRes.json()) as { error: { code: string } };
    expect(badGifBody.error.code).toBe('INVALID_MEDIA_URL');

    // Delete custom sticker -> 204, removed from picker, but media file preserved for history
    const delCustomRes = await fetch(`${baseUrl}/stickers/${customSticker.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${alice.accessToken}` },
    });
    expect(delCustomRes.status).toBe(204);

    const mineAfterDel = (await (
      await fetch(`${baseUrl}/stickers?scope=mine`, {
        headers: { Authorization: `Bearer ${alice.accessToken}` },
      })
    ).json()) as StickerListResponseDto;
    expect(mineAfterDel.items).toHaveLength(0);

    const historyRes = (await (
      await fetch(`${baseUrl}/channels/${textChannel.id}/messages`, {
        headers: { Authorization: `Bearer ${alice.accessToken}` },
      })
    ).json()) as { items: ChannelMessageDto[] };
    const historicalStickerMsg = historyRes.items.find((m) => m.attachment?.type === 'STICKER');
    expect(historicalStickerMsg).toBeDefined();
    expect(historicalStickerMsg!.attachment!.stickerId).toBeNull();
    expect(historicalStickerMsg!.attachment!.url.split('?')[0]).toBe(
      customSticker.url.split('?')[0],
    );

    const preservedAssetRes = await fetch(`${originUrl}${historicalStickerMsg!.attachment!.url}`);
    expect(preservedAssetRes.status).toBe(200);

    // 7. DM with IMAGE (no caption) and local GIF + lastMessage.previewText & attachmentType
    const openDmRes = await fetch(`${baseUrl}/dms`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.accessToken}`,
      },
      body: JSON.stringify({ targetUserId: bob.user.id }),
    });
    const { conversation } = (await openDmRes.json()) as { conversation: { id: string } };

    const sendDmGifRes = await fetch(`${baseUrl}/dms/${conversation.id}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.accessToken}`,
      },
      body: JSON.stringify({
        attachment: { type: 'GIF', url: localGifItem.url, label: localGifItem.title },
      }),
    });
    expect(sendDmGifRes.status).toBe(201);
    const { message: dmGifMsg } = (await sendDmGifRes.json()) as { message: DirectMessageDto };
    expect(dmGifMsg.attachment?.type).toBe('GIF');
    expect(dmGifMsg.attachment?.url).toBe(localGifItem.url);

    const dmList = (await (
      await fetch(`${baseUrl}/dms`, {
        headers: { Authorization: `Bearer ${bob.accessToken}` },
      })
    ).json()) as DirectConversationListResponseDto;
    expect(dmList.items[0].lastMessage?.attachmentType).toBe('GIF');
    expect(dmList.items[0].lastMessage?.previewText).toBe('GIF');
  });
});
