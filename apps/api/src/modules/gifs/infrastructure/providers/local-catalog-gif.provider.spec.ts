import { describe, expect, it } from 'vitest';
import { LocalCatalogGifProvider } from './local-catalog-gif.provider';

describe('LocalCatalogGifProvider and GIF URL whitelist', () => {
  const provider = new LocalCatalogGifProvider();

  it('returns curated trending local GIFs when query is empty and searches accent-insensitively', async () => {
    const trending = await provider.search('', 20);
    expect(trending.provider).toBe('local');
    expect(trending.items.length).toBeGreaterThanOrEqual(12);
    expect(trending.items[0].url).toBe('/api/v1/gifs/assets/gg-vitoria.gif');

    const byAccent = await provider.search('vitória', 10);
    expect(byAccent.items.some((item) => item.id === 'local-gg-vitoria')).toBe(true);

    const byNoAccent = await provider.search('coracao', 10);
    expect(byNoAccent.items.some((item) => item.id === 'local-coracao')).toBe(true);

    const limited = await provider.search('', 3);
    expect(limited.items).toHaveLength(3);
  });

  it('enforces strict whitelist for local and external Tenor/GIPHY URLs', () => {
    expect(provider.isAllowedGifUrl('/api/v1/gifs/assets/gg-vitoria.gif')).toBe(true);
    expect(provider.isAllowedGifUrl('https://media.tenor.com/abc/voxa.gif')).toBe(true);
    expect(provider.isAllowedGifUrl('https://media2.giphy.com/media/123/giphy.gif')).toBe(true);

    // Rejected URLs
    expect(provider.isAllowedGifUrl('/api/v1/gifs/assets/unknown.gif')).toBe(false);
    expect(provider.isAllowedGifUrl('/api/v1/gifs/assets/../secret.gif')).toBe(false);
    expect(provider.isAllowedGifUrl('http://media.tenor.com/insecure.gif')).toBe(false);
    expect(provider.isAllowedGifUrl('https://evil.example.com/tracker.gif')).toBe(false);
    expect(provider.isAllowedGifUrl('https://user:pass@media.tenor.com/a.gif')).toBe(false);
    expect(provider.isAllowedGifUrl('javascript:alert(1)')).toBe(false);
  });
});
