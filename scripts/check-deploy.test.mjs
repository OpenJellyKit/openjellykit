import { describe, expect, it } from 'vitest';
import { firstToolPath, offlineAnnotation, revalidates } from './check-deploy.mjs';

describe('revalidates', () => {
  it('accepts headers that force a check before reuse', () => {
    expect(revalidates('no-cache')).toBe(true);
    expect(revalidates('no-store')).toBe(true);
    expect(revalidates('public, max-age=0, must-revalidate')).toBe(true);
  });

  it('rejects long-lived or missing caching rules', () => {
    expect(revalidates('public, max-age=31536000, immutable')).toBe(false);
    expect(revalidates('public, max-age=86400')).toBe(false);
    expect(revalidates(null)).toBe(false);
  });
});

describe('offlineAnnotation', () => {
  it('reads the annotation build-offline appends', () => {
    const html = '<html></html>\n<!--offline {"assets":["/a.js"],"engines":["pdfjs"]}-->\n';
    expect(offlineAnnotation(html)).toEqual({ assets: ['/a.js'], engines: ['pdfjs'] });
  });

  it('rejects a page without it, with it in the middle, or with a broken one', () => {
    expect(offlineAnnotation('<html></html>')).toBeNull();
    expect(offlineAnnotation('<!--offline {"assets":[],"engines":[]}--><p>later</p>')).toBeNull();
    expect(offlineAnnotation('<html></html><!--offline {"assets":[}-->')).toBeNull();
    expect(offlineAnnotation('<html></html><!--offline {"assets":[]}-->')).toBeNull();
  });
});

describe('firstToolPath', () => {
  it('picks the first two-segment path and ignores the host', () => {
    const xml = [
      '<url><loc>https://example.org/</loc></url>',
      '<url><loc>https://example.org/text/</loc></url>',
      '<url><loc>https://example.org/text/case-converter/</loc></url>',
    ].join('');
    expect(firstToolPath(xml)).toBe('/text/case-converter/');
  });

  it('answers null when there is no tool page', () => {
    expect(firstToolPath('<url><loc>https://example.org/</loc></url>')).toBeNull();
  });
});
