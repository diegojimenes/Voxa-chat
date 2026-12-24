import { describe, expect, it } from 'vitest';
import { parseHtmlMetadata } from './html-metadata.parser';

describe('HtmlMetadataParser', () => {
  it('extracts and sanitizes OG/Twitter/Title metadata and resolves relative og:image', () => {
    const html = `
      <!doctype html>
      <html>
        <head>
          <title>Fallback &amp; Title</title>
          <meta property="og:title" content="<b>Voxa</b> &amp; Friends &quot;2026&quot;" />
          <meta name="description" content="Resumo &lt;seguro&gt; do artigo" />
          <meta property="og:image" content="/assets/cover.png" />
          <meta property="og:site_name" content="Blog Voxa" />
        </head>
      </html>
    `;
    const meta = parseHtmlMetadata(html, 'https://blog.example.com/posts/1');
    expect(meta).toEqual({
      title: 'Voxa & Friends "2026"',
      description: 'Resumo <seguro> do artigo',
      imageUrl: 'https://blog.example.com/assets/cover.png',
      siteName: 'Blog Voxa',
    });
  });

  it('rejects private/non-http image URLs in og:image', () => {
    const html = `
      <html><head>
        <meta property="og:title" content="Safe" />
        <meta property="og:image" content="http://169.254.169.254/latest/meta-data/" />
      </head></html>
    `;
    const meta = parseHtmlMetadata(html, 'https://example.com');
    expect(meta.title).toBe('Safe');
    expect(meta.imageUrl).toBeNull();
  });
});
