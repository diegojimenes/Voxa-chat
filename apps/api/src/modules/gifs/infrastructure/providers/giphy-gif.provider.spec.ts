import { afterEach, describe, expect, it, vi } from 'vitest';
import { GiphyGifProvider } from './giphy-gif.provider';

describe('GiphyGifProvider', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('truncates titles longer than 120 characters and accepts numbered GIPHY shards', async () => {
    const longTitle = `  ${'A'.repeat(150)}  `;
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [
            {
              id: 'gif-1',
              title: longTitle,
              images: {
                downsized_medium: {
                  url: 'https://media12.giphy.com/media/gif-1/giphy.gif',
                  width: '400',
                  height: '300',
                },
                fixed_width: {
                  url: 'https://media0.giphy.com/media/gif-1/200w.gif',
                  width: '200',
                  height: '150',
                },
              },
            },
            {
              id: 'gif-2',
              title: '   ',
              images: {
                original: {
                  url: 'https://i.giphy.com/media/gif-2/giphy.gif',
                  width: '320',
                  height: '240',
                },
              },
            },
            {
              id: 'gif-blocked',
              title: 'Blocked host',
              images: {
                original: {
                  url: 'https://media.giphy.com.evil.com/media/gif-blocked/giphy.gif',
                  width: '320',
                  height: '240',
                },
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );

    const provider = new GiphyGifProvider('test-key', 5000);
    const result = await provider.search('party', 10);

    expect(result.provider).toBe('giphy');
    expect(result.items).toHaveLength(2);
    expect(result.items[0]?.title).toBe('A'.repeat(120));
    expect(result.items[0]?.title.length).toBe(120);
    expect(result.items[0]?.url).toBe('https://media12.giphy.com/media/gif-1/giphy.gif');
    expect(result.items[1]?.title).toBe('GIF');
  });
});
