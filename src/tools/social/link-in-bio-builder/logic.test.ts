import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import {
  buildPage,
  colorsFor,
  initials,
  isAvatarDataUrl,
  labelFor,
  MAX_LINKS,
  parseLinks,
  squareCrop,
  THEMES,
  toHref,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const base = defaultValues(fields) as Options;
const opts = (patch: Partial<Options> = {}): Options => ({ ...base, ...patch });

describe('toHref', () => {
  it('keeps web, mail and phone addresses', () => {
    expect(toHref('https://example.com/a?b=1')).toBe('https://example.com/a?b=1');
    expect(toHref('http://example.com')).toBe('http://example.com/');
    expect(toHref('mailto:me@example.com')).toBe('mailto:me@example.com');
    expect(toHref('tel:+15551234567')).toBe('tel:+15551234567');
  });

  it('completes a bare domain or an email address', () => {
    expect(toHref('example.com/shop')).toBe('https://example.com/shop');
    expect(toHref('shop.example.co.uk')).toBe('https://shop.example.co.uk/');
    expect(toHref('example.com:8080/x')).toBe('https://example.com:8080/x');
    expect(toHref('me@example.com')).toBe('mailto:me@example.com');
  });

  it('refuses scripts and other schemes', () => {
    expect(toHref('javascript:alert(1)')).toBe('blocked');
    expect(toHref('JavaScript:alert(1)')).toBe('blocked');
    expect(toHref('data:text/html,<b>x</b>')).toBe('blocked');
    expect(toHref('ftp://example.com')).toBe('blocked');
  });

  it('is not fooled by words', () => {
    expect(toHref('hello')).toBeNull();
    expect(toHref('')).toBeNull();
    expect(toHref('https://')).toBeNull();
    expect(toHref('v1.2')).toBeNull();
  });

  it('refuses a mail or phone link with nothing after the scheme', () => {
    expect(toHref('mailto:')).toBeNull();
    expect(toHref('tel:')).toBeNull();
    expect(parseLinks('Write to me mailto:').links).toEqual([]);
  });
});

describe('parseLinks', () => {
  it('reads labels and addresses in several shapes', () => {
    const { links, problems } = parseLinks(
      'Shop | https://example.com/shop\nBlog: example.com/blog\nhttps://example.org\nme@example.com\nCall me +1 (555) 123-4567\n\n',
    );
    expect(problems).toEqual([]);
    expect(links).toEqual([
      { label: 'Shop', href: 'https://example.com/shop' },
      { label: 'Blog', href: 'https://example.com/blog' },
      { label: 'example.org', href: 'https://example.org/' },
      { label: 'me@example.com', href: 'mailto:me@example.com' },
      { label: 'Call me', href: 'tel:+15551234567' },
    ]);
  });

  it('keeps Unicode labels', () => {
    expect(parseLinks('Café menu ☕ — https://example.com').links[0]?.label).toBe('Café menu ☕');
  });

  it('reports lines without an address and blocked schemes, and keeps the rest', () => {
    const { links, problems } = parseLinks(
      'Just text\nBad | javascript:alert(1)\nOk https://x.com',
    );
    expect(links).toEqual([{ label: 'Ok', href: 'https://x.com/' }]);
    expect(problems).toEqual([s.noAddress('Just text'), s.badScheme('Bad | javascript:alert(1)')]);
  });

  it('asks for a link when there are none, and caps the number', () => {
    expect(parseLinks(' \n ').problems).toEqual([s.noLinks]);
    const many = Array.from({ length: MAX_LINKS + 3 }, (_, i) => `L${i} example.com/${i}`).join(
      '\n',
    );
    const result = parseLinks(many);
    expect(result.links).toHaveLength(MAX_LINKS);
    expect(result.problems).toEqual([s.tooManyLinks(MAX_LINKS)]);
  });

  it('stays fast on a hostile line', () => {
    const started = Date.now();
    parseLinks(`${'1 '.repeat(3000)}x`);
    expect(Date.now() - started).toBeLessThan(300);
  });

  it('parses the default links', () => {
    expect(parseLinks(s.defaultLinks)).toMatchObject({ problems: [] });
    expect(parseLinks(s.defaultLinks).links).toHaveLength(5);
  });
});

describe('helpers', () => {
  it('labels bare addresses', () => {
    expect(labelFor('https://example.com/')).toBe('example.com');
    expect(labelFor('mailto:a@b.co')).toBe('a@b.co');
    expect(labelFor('tel:+1555')).toBe('+1555');
  });

  it('makes initials from the first two words', () => {
    expect(initials('sam rivera jones')).toBe('SR');
    expect(initials('Émile')).toBe('É');
    expect(initials('  ')).toBe('');
    expect(initials('😀 smile')).toBe('😀S');
  });

  it('crops to a centred square', () => {
    expect(squareCrop(400, 300)).toEqual({ x: 50, y: 0, side: 300 });
    expect(squareCrop(300, 500)).toEqual({ x: 0, y: 100, side: 300 });
  });

  it('accepts only image data URLs it made', () => {
    expect(isAvatarDataUrl('data:image/jpeg;base64,/9j/4AAQ==')).toBe(true);
    expect(isAvatarDataUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(isAvatarDataUrl('data:image/jpeg;base64,abc" onerror="x')).toBe(false);
    expect(isAvatarDataUrl('https://example.com/a.jpg')).toBe(false);
  });

  it('uses theme colors, or valid custom ones', () => {
    expect(colorsFor(opts({ theme: 'midnight' }))).toEqual(THEMES.midnight);
    expect(
      colorsFor(opts({ theme: 'custom', pageColor: '#000000', textColor: 'red;}' })),
    ).toMatchObject({ page: '#000000', text: THEMES.paper.text });
  });
});

describe('buildPage', () => {
  it('builds a complete page with every link', () => {
    const values = opts();
    const html = buildPage(values, parseLinks(values.links).links, null);
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('<title>Sam Rivera</title>');
    expect(html).toContain(
      '<a href="https://example.com/shop" rel="noopener">Shop the latest pieces</a>',
    );
    expect(html).toContain(
      '<a href="mailto:hello@example.com" rel="noopener">hello@example.com</a>',
    );
    expect(html).toContain('<div class="avatar initials" aria-hidden="true">SR</div>');
    expect(html).not.toContain('<script');
  });

  it('escapes everything the person typed', () => {
    const html = buildPage(
      opts({ name: '<script>alert(1)</script>', bio: 'a "quote" & <b>\nnext line' }),
      [{ label: '<img src=x onerror=alert(1)>', href: 'https://example.com/?q="x"' }],
      null,
    );
    expect(html).not.toMatch(/<script>|<img src=x|<b>/);
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('a &quot;quote&quot; &amp; &lt;b&gt;<br>next line');
    expect(html).toContain('href="https://example.com/?q=&quot;x&quot;"');
  });

  it('embeds a photo it made, and ignores anything else', () => {
    const good = 'data:image/jpeg;base64,/9j/4AAQ';
    expect(buildPage(opts(), [], good)).toContain(`<img class="avatar" src="${good}"`);
    expect(buildPage(opts(), [], 'javascript:alert(1)')).not.toContain('javascript:');
  });

  it('applies the shape, the typeface and a missing name', () => {
    const html = buildPage(opts({ shape: 'pill', font: 'mono', name: '', bio: '' }), [], null);
    expect(html).toContain('border-radius: 999px');
    expect(html).toContain('ui-monospace');
    expect(html).toContain(`<title>${s.untitled}</title>`);
    expect(html).not.toContain('class="bio"');
    expect(html).not.toContain('class="avatar initials"');
  });
});
