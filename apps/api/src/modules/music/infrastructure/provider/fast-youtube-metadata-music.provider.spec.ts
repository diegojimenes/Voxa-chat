import { afterEach, describe, expect, it, vi } from 'vitest';
import type { YtDlpMusicProvider } from './yt-dlp-music.provider';
import { FastYouTubeMetadataMusicProvider } from './fast-youtube-metadata-music.provider';

function makeFallback(): YtDlpMusicProvider {
  return {
    search: vi.fn().mockResolvedValue([
      {
        trackId: 'fallback123',
        title: 'Fallback Song',
        channelName: 'Fallback Artist',
        durationSec: 180,
        thumbnailUrl: 'https://i.ytimg.com/vi/fallback123/hqdefault.jpg',
      },
    ]),
    inspect: vi.fn().mockResolvedValue({
      trackId: 'dQw4w9WgXcQ',
      title: 'Fallback Inspect',
      channelName: 'Artist',
      durationSec: 213,
      thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      isLive: false,
      isAvailable: true,
      canonicalUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    }),
    downloadAudio: vi.fn(),
  } as unknown as YtDlpMusicProvider;
}

describe('FastYouTubeMetadataMusicProvider', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('parses search results from ytInitialData without invoking yt-dlp and caches repeats', async () => {
    const fallback = makeFallback();
    const html = `<html><script>var ytInitialData = ${JSON.stringify({
      contents: {
        twoColumnSearchResultsRenderer: {
          primaryContents: {
            sectionListRenderer: {
              contents: [
                {
                  itemSectionRenderer: {
                    contents: [
                      {
                        videoRenderer: {
                          videoId: 'dQw4w9WgXcQ',
                          title: { runs: [{ text: 'Never Gonna Give You Up' }] },
                          ownerText: { runs: [{ text: 'Rick Astley' }] },
                          lengthText: { simpleText: '3:33' },
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        },
      },
    })};</script></html>`;

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      text: async () => html,
    });
    vi.stubGlobal('fetch', fetchMock);

    const provider = new FastYouTubeMetadataMusicProvider(fallback);
    const first = await provider.search('rick astley', {
      limit: 5,
      signal: new AbortController().signal,
    });
    const second = await provider.search('rick astley', {
      limit: 5,
      signal: new AbortController().signal,
    });

    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({
      trackId: 'dQw4w9WgXcQ',
      title: 'Never Gonna Give You Up',
      channelName: 'Rick Astley',
      durationSec: 213,
    });
    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fallback.search).not.toHaveBeenCalled();
  });

  it('parses inspect metadata from ytInitialPlayerResponse and falls back to yt-dlp on failure', async () => {
    const fallback = makeFallback();
    const watchHtml = `<html><script>var ytInitialPlayerResponse = ${JSON.stringify({
      playabilityStatus: { status: 'OK' },
      videoDetails: {
        videoId: 'dQw4w9WgXcQ',
        title: 'Never Gonna Give You Up',
        author: 'Rick Astley',
        lengthSeconds: '213',
        isLiveContent: false,
      },
    })};</script></html>`;

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, text: async () => watchHtml })
      .mockRejectedValueOnce(new Error('network down'));
    vi.stubGlobal('fetch', fetchMock);

    const provider = new FastYouTubeMetadataMusicProvider(fallback);
    const inspected = await provider.inspect('dQw4w9WgXcQ', {
      signal: new AbortController().signal,
    });
    expect(inspected).toMatchObject({
      trackId: 'dQw4w9WgXcQ',
      title: 'Never Gonna Give You Up',
      channelName: 'Rick Astley',
      durationSec: 213,
      isLive: false,
      isAvailable: true,
    });
    expect(fallback.inspect).not.toHaveBeenCalled();

    // Another trackId where fast fetch fails -> transparent fallback to yt-dlp
    await provider.inspect('aaaaaaaaaaa', {
      signal: new AbortController().signal,
    });
    expect(fallback.inspect).toHaveBeenCalledTimes(1);
  });
});
