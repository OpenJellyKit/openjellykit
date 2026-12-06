// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { sanitizeHtml } from '@/lib/sanitize';
import {
  buildMsg,
  isMismatchedLink,
  readMailboxMessage,
  readMsg,
  secureEmailHtml,
  type EmailFile,
} from './index';

const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const logo: EmailFile = {
  name: 'logo.png',
  originalName: 'logo.png',
  type: 'image/png',
  size: png.length,
  bytes: png,
  contentId: 'Logo@Example',
  message: false,
};

/** Every attribute value and URL-bearing text left in the output. */
function references(html: string): string[] {
  const document = new DOMParser().parseFromString(html, 'text/html');
  const found: string[] = [];
  for (const element of Array.from(document.querySelectorAll('*'))) {
    for (const attribute of Array.from(element.attributes)) {
      if (element.localName === 'a' && attribute.name === 'href') continue;
      if (element.localName === 'a' && attribute.name === 'title') continue;
      if (/^(?:https?:|\/\/|\/|\.)/i.test(attribute.value) || /url\(/i.test(attribute.value))
        found.push(`${element.localName}[${attribute.name}]`);
    }
  }
  for (const element of Array.from(
    document.querySelectorAll(
      'style,link,script,iframe,object,embed,video,audio,source,base,meta,form,svg',
    ),
  ))
    found.push(element.localName);
  return found;
}

describe('secureEmailHtml', () => {
  it('blocks remote images and tracking pixels, and keeps their alternative text', () => {
    const result = secureEmailHtml(
      '<p>Hi <img src="https://cdn.example.com/banner.jpg" alt="Spring sale"></p>' +
        '<img src="http://t.example.net/open?id=42" width="1" height="1">' +
        '<img src="//proto.example/relative.png" style="display:none">' +
        '<img src="/relative/to/site.png">' +
        '<img srcset="https://a.example/1x.png 1x, https://a.example/2x.png 2x">',
    );
    expect(result.blockedImages).toBe(5);
    expect(result.trackingPixels).toBe(2);
    expect(result.html).toBe('<p>Hi <span>Spring sale</span></p>');
    expect(references(result.html)).toEqual([]);
  });

  it('shows images the message carries, by Content-ID, as data URLs', () => {
    const result = secureEmailHtml(
      '<p><img src="cid:logo@example" alt="Logo"><img src="cid:missing@x" alt="Gone"></p>',
      [logo],
    );
    expect(result.inlineImages).toBe(1);
    expect(result.blockedImages).toBe(0);
    expect(result.html).toBe(
      `<p><img src="data:image/png;base64,${Buffer.from(png).toString('base64')}" alt="Logo"><span>Gone</span></p>`,
    );
  });

  it('keeps data: images but not data: images of other kinds', () => {
    const ok = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
    const result = secureEmailHtml(
      `<img src="${ok}" alt="a"><img src="data:image/svg+xml;base64,PHN2Zz4=" alt="b">`,
    );
    expect(result.html).toBe(`<img src="${ok}" alt="a"><span>b</span>`);
    expect(result.blockedImages).toBe(1);
  });

  it('removes styles that fetch, background attributes, fonts and stylesheets', () => {
    const result = secureEmailHtml(
      '<html><head><link rel="stylesheet" href="https://css.example/a.css">' +
        '<style>@import "https://css.example/b.css"; body { background: url(https://bg.example/x.png) } @font-face { src: url("https://f.example/f.woff2") } .a { background: url(data:image/png;base64,AA==) }</style></head>' +
        '<body background="https://bg.example/body.jpg"><table background="https://bg.example/t.jpg" bgcolor="#ffffff"><tr><td style="background-image:url(\'https://bg.example/td.png\');color:red">Cell</td></tr></table>' +
        '<font color="#000000">Text</font></body></html>',
    );
    expect(result.blockedStyles).toBe(5);
    expect(result.blockedImages).toBe(2);
    expect(result.html).toBe(
      '<table><tbody><tr><td>Cell</td></tr></tbody></table><font>Text</font>',
    );
    expect(references(result.html)).toEqual([]);
  });

  it('removes media, frames, objects, forms, scripts and base and meta elements', () => {
    const result = secureEmailHtml(
      '<base href="https://evil.example/"><meta http-equiv="refresh" content="0;url=https://evil.example">' +
        '<video src="https://v.example/a.mp4" poster="https://v.example/p.jpg"></video><audio><source src="https://a.example/a.mp3"></audio>' +
        '<iframe src="https://f.example"></iframe><object data="https://o.example/x.swf"></object><embed src="https://e.example/x">' +
        '<form action="https://f.example/post"><input type="image" src="https://i.example/btn.png"><input name="q"></form>' +
        '<script src="https://s.example/x.js"></script><svg><image href="https://s.example/i.png"/></svg>' +
        '<p data="https://x.example" poster="https://y.example">Kept</p><p>Text</p>',
    );
    expect(result.html).toBe('<p>Kept</p><p>Text</p>');
    expect(result.blockedImages).toBe(1);
    expect(result.blockedOther).toBeGreaterThanOrEqual(8);
    expect(references(result.html)).toEqual([]);
  });

  it('lists links with where they really go, marks deceptive ones and never removes them', () => {
    const result = secureEmailHtml(
      '<a href="https://evil.example/login">https://bank.example.com/login</a> ' +
        '<a href="https://news.example.com/r?id=1">news.example.com</a> ' +
        '<a href="https://www.shop.example/sale">Sale now on</a> ' +
        '<a href="mailto:help@example.com">help@example.com</a> ' +
        '<a href="https://track.example/x">report.pdf</a>',
    );
    expect(result.links).toEqual([
      {
        href: 'https://evil.example/login',
        text: 'https://bank.example.com/login',
        host: 'evil.example',
        mismatch: true,
      },
      {
        href: 'https://news.example.com/r?id=1',
        text: 'news.example.com',
        host: 'news.example.com',
        mismatch: false,
      },
      {
        href: 'https://www.shop.example/sale',
        text: 'Sale now on',
        host: 'www.shop.example',
        mismatch: false,
      },
      { href: 'mailto:help@example.com', text: 'help@example.com', host: null, mismatch: false },
      {
        href: 'https://track.example/x',
        text: 'report.pdf',
        host: 'track.example',
        mismatch: false,
      },
    ]);
    expect(result.linkCount).toBe(5);
    expect(result.html).toContain(
      '<a href="https://evil.example/login" title="https://evil.example/login">',
    );
  });

  it('counts the links whose text names another site, beyond the listed ones too', () => {
    const deceptive = '<a href="https://evil.example/">https://bank.example.com/</a>';
    const honest = '<a href="https://x.example/">x</a>';
    const result = secureEmailHtml(honest.repeat(1000) + deceptive.repeat(2));
    expect(result.links).toHaveLength(1000);
    expect(result.mismatchedLinks).toBe(2);
    expect(secureEmailHtml(honest).mismatchedLinks).toBe(0);
  });

  it('caps the list of links but counts them all', () => {
    const result = secureEmailHtml('<a href="https://x.example/">x</a>'.repeat(1200));
    expect(result.links).toHaveLength(1000);
    expect(result.linkCount).toBe(1200);
  });

  it('removes what reappears when the output is parsed again', () => {
    // Nested noscript and comment tricks that change shape on a second parse.
    const result = secureEmailHtml(
      '<noscript><p title="</noscript><img src=https://x.example/a.png>"></noscript>' +
        '<!--<img src="https://x.example/b.png">--><p>ok</p>',
    );
    expect(references(result.html)).toEqual([]);
    expect(result.html).toContain('<p>ok</p>');
  });

  it('keeps no class, id, name, focus or ARIA attribute, and no image map', () => {
    // The page's own utility classes would let a message cover the site
    // ("fixed inset-0"), ids and names shadow the page's, a tabindex jump the
    // focus order and a live region speak in the site's voice.
    const result = secureEmailHtml(
      '<div class="fixed inset-0 z-50 bg-surface" id="__next" tabindex="1" role="alert" aria-live="assertive" aria-hidden="true" accesskey="s" autofocus popover>Cover</div>' +
        '<p NAME="location" Class="sr-only" ARIA-LABEL="x" ROLE="button">Text</p>' +
        '<a name="top" id="main-content" class="btn" href="https://x.example/">x</a>' +
        '<map name="m"><area href="https://evil.example/" coords="0,0,9,9"></map>' +
        '<img usemap="#m" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="a">',
    );
    expect(result.html).toBe(
      '<div>Cover</div><p>Text</p><a href="https://x.example/" title="https://x.example/">x</a>' +
        '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="a">',
    );
    expect(result.linkCount).toBe(1);
  });

  it('handles empty and plain HTML', () => {
    expect(secureEmailHtml('').html).toBe('');
    expect(secureEmailHtml('plain <b>bold</b> & more').html).toBe('plain <b>bold</b> &amp; more');
  });
});

describe('secureEmailHtml on hostile HTML from every reader', () => {
  const hostile =
    '<p onclick="alert(1)" ONMOUSEOVER="alert(1)">Hi</p><script>alert(1)</script>' +
    '<a href="jav&#x09;ascript:alert(1)">a</a><a href="java\nscript:alert(1)">b</a>' +
    '<a href="data:text/html,&lt;script&gt;alert(1)&lt;/script&gt;">c</a>' +
    '<iframe src="https://f.example"></iframe><object data="https://o.example"></object>' +
    '<embed src="https://e.example"><form action="https://f.example"><input formaction="https://f.example"></form>' +
    '<meta http-equiv="refresh" content="0;url=https://r.example"><base href="https://b.example/">' +
    '<link rel="stylesheet" href="https://s.example/a.css"><svg><use href="https://u.example/#x"/><foreignObject><img src="https://i.example"></foreignObject></svg>' +
    '<math><mtext><img src="https://m.example"></mtext></math><template><img src="https://t.example"></template>' +
    '<noscript><img src="https://n.example"></noscript>' +
    '<img src="https://p.example/1.gif" width="1" height="1"><img srcset="https://p.example/2.png 2x">' +
    '<video poster="https://v.example/p.jpg"></video><table background="https://bg.example/t.png"><tr><td>t</td></tr></table>' +
    '<style>@import "https://c.example/i.css"; @font-face { src: url(https://f.example/f.woff) } body { background: image-set("https://i.example/a.png" 1x) }</style>' +
    '<div style="position:fixed;inset:0;background:url(https://bg.example/x.png)">cover</div>';

  // As the viewer shows it: secured here, then sanitised by <SafeHtml>.
  async function check(html: string) {
    const result = secureEmailHtml(html);
    const shown = await sanitizeHtml(result.html);
    expect(shown).not.toMatch(
      /https?:|<script|<iframe|<object|<embed|<form|<svg|<math|<style|on[a-z]+=|style=/i,
    );
    expect(shown).not.toMatch(/javascript|data:text/i);
    expect(shown).toContain('<p>Hi</p>');
    expect(shown).toContain('<div>cover</div>');
    expect(result.blockedImages).toBeGreaterThanOrEqual(3);
    expect(result.trackingPixels).toBe(1);
  }

  it('cleans the same way whether the HTML came from an .eml, a .msg or a mailbox', async () => {
    await check(hostile);
    await check((await readMsg(await buildMsg({ subject: 's', html: hostile }))).html ?? '');
    const box = new TextEncoder().encode(
      `From: a@x.example\nContent-Type: text/html; charset=utf-8\n\n${hostile}\n`,
    );
    await check((await readMailboxMessage(box)).html ?? '');
  });
});

describe('isMismatchedLink', () => {
  it('compares the site the text names with the site the link opens', () => {
    expect(isMismatchedLink('www.example.com', 'https://example.com/a')).toBe(false);
    expect(isMismatchedLink('example.com', 'https://mail.example.com/a')).toBe(false);
    expect(isMismatchedLink('paypal.com', 'https://paypal.com.evil.example/a')).toBe(true);
    expect(isMismatchedLink('https://x.example', 'javascript:alert(1)')).toBe(true);
    expect(isMismatchedLink('Click here', 'https://evil.example')).toBe(false);
  });
});
