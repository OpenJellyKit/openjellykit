// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { keepLocalOnly } from './local-only';
import { s } from './strings';

describe('keepLocalOnly', () => {
  it('replaces images from the web and from the site with a placeholder', () => {
    const { html, removed } = keepLocalOnly(
      '<p>Plot: <img src="https://example.com/a.png" alt="sales chart"></p><img src="figures/b.png">',
    );
    expect(removed).toBe(2);
    expect(html).toBe(
      `<p>Plot: <span>${s.remoteImageNamed('sales chart')}</span></p><span>${s.remoteImage}</span>`,
    );
  });

  it('keeps embedded images and ordinary links', () => {
    const source =
      '<img src="data:image/png;base64,AAAA" alt="x"><a href="https://example.com">site</a>';
    expect(keepLocalOnly(source)).toEqual({ html: source, removed: 0 });
  });

  it('removes media sources, srcset, posters and background attributes', () => {
    const { html, removed } = keepLocalOnly(
      '<video poster="https://e/p.jpg"></video><picture><source srcset="https://e/x.webp"></picture><table background="https://e/bg.gif"><tbody><tr><td>1</td></tr></tbody></table><img src="data:image/png;base64,AA" srcset="https://e/2x.png 2x">',
    );
    expect(removed).toBe(4);
    expect(html).not.toMatch(/https:\/\/e\//);
    expect(html).toContain('<td>1</td>');
  });

  it('leaves nothing that fetches once the sanitiser has run too', async () => {
    const hostile = [
      '<div style="background:url(https://e/style.png)">a</div>',
      '<link rel="stylesheet" href="https://e/x.css">',
      '<style>p{background:url(https://e/css.png)}</style>',
      '<svg><image href="https://e/svg.png"></image></svg>',
      '<object data="https://e/obj"></object><embed src="https://e/embed">',
      '<iframe src="https://e/frame"></iframe><input type="image" src="https://e/in.png">',
      '<img src=" https://e/space.png" onerror="alert(1)">',
      '<video src="https://e/v.mp4"></video><audio><source src="https://e/a.mp3"></audio>',
      '<noscript><img src="https://e/ns.png"></noscript>',
      '<base href="https://e/"><meta http-equiv="refresh" content="0;url=https://e/r">',
      '<image src="https://e/image-tag.png">',
      '<p background="https://e/bg.png">b</p>',
    ].join('');
    const { sanitizeHtml } = await import('@/lib/sanitize');
    const clean = await sanitizeHtml(keepLocalOnly(hostile).html);
    expect(clean).not.toMatch(/https:\/\/e\//);
    expect(clean).not.toMatch(/onerror|<script|javascript:/i);
  });

  it('leaves plain text and Unicode untouched', () => {
    expect(keepLocalOnly('Grüße 👋 &amp; <b>bold</b>').html).toBe('Grüße 👋 &amp; <b>bold</b>');
    expect(keepLocalOnly('').html).toBe('');
  });
});
