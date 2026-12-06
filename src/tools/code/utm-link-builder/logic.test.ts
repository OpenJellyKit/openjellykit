import { describe, expect, it } from 'vitest';
import { buildUtmUrl, normaliseValue, readPageUrl } from './logic';
import type { Options } from './options';

const options = (overrides: Partial<Options> = {}): Options => ({
  url: 'https://example.com/spring-sale',
  channel: 'custom',
  source: 'newsletter',
  medium: 'email',
  campaign: 'spring_sale',
  term: '',
  content: '',
  lowercase: true,
  spaces: 'keep',
  ...overrides,
});

describe('buildUtmUrl', () => {
  it('adds the three required parameters in the usual order', () => {
    expect(buildUtmUrl(options())).toBe(
      'https://example.com/spring-sale?utm_source=newsletter&utm_medium=email&utm_campaign=spring_sale',
    );
  });

  it('adds term and content when given', () => {
    expect(buildUtmUrl(options({ term: 'running shoes', content: 'banner-a' }))).toBe(
      'https://example.com/spring-sale?utm_source=newsletter&utm_medium=email&utm_campaign=spring_sale&utm_term=running%20shoes&utm_content=banner-a',
    );
  });

  it('uses a channel preset instead of the typed source and medium', () => {
    const url = new URL(buildUtmUrl(options({ channel: 'facebook-ads', source: 'ignored' })));
    expect(url.searchParams.get('utm_source')).toBe('facebook');
    expect(url.searchParams.get('utm_medium')).toBe('paid_social');
    expect(
      new URL(buildUtmUrl(options({ channel: 'qr-code' }))).searchParams.get('utm_medium'),
    ).toBe('print');
  });

  it('keeps other parameters and the anchor, and replaces old utm values', () => {
    expect(
      buildUtmUrl(
        options({
          url: 'https://shop.example/p?id=7&utm_source=old&UTM_Medium=x&q=a+b#reviews',
        }),
      ),
    ).toBe(
      'https://shop.example/p?id=7&q=a+b&utm_source=newsletter&utm_medium=email&utm_campaign=spring_sale#reviews',
    );
  });

  it('adds https:// when the scheme is left off', () => {
    expect(buildUtmUrl(options({ url: 'example.com' }))).toBe(
      'https://example.com/?utm_source=newsletter&utm_medium=email&utm_campaign=spring_sale',
    );
    expect(buildUtmUrl(options({ url: 'example.com:8080/x' }))).toMatch(
      /^https:\/\/example\.com:8080\/x\?/,
    );
    expect(buildUtmUrl(options({ url: '//cdn.example.org/a' }))).toMatch(
      /^https:\/\/cdn\.example\.org\/a\?/,
    );
    expect(buildUtmUrl(options({ url: 'http://example.com' }))).toMatch(/^http:\/\//);
  });

  it('lower-cases and handles spaces as chosen', () => {
    const value = (overrides: Partial<Options>) =>
      new URL(buildUtmUrl(options({ campaign: '  Spring   Sale ', ...overrides }))).search;
    expect(value({})).toContain('utm_campaign=spring%20sale');
    expect(value({ spaces: 'underscore' })).toContain('utm_campaign=spring_sale');
    expect(value({ spaces: 'hyphen', lowercase: false })).toContain('utm_campaign=Spring-Sale');
  });

  it('encodes Unicode and reserved characters', () => {
    const url = buildUtmUrl(options({ campaign: 'été & 春 🎉 #1', lowercase: false }));
    expect(url).toContain('utm_campaign=%C3%A9t%C3%A9%20%26%20%E6%98%A5%20%F0%9F%8E%89%20%231');
    expect(new URL(url).searchParams.get('utm_campaign')).toBe('été & 春 🎉 #1');
    expect(new URL(url).hash).toBe('');
  });

  it('explains what is missing or wrong', () => {
    expect(() => buildUtmUrl(options({ url: '  ' }))).toThrow('Enter the address of the page');
    expect(() => buildUtmUrl(options({ source: ' ' }))).toThrow('Fill in the source');
    expect(() => buildUtmUrl(options({ medium: '' }))).toThrow('Fill in the medium');
    expect(() => buildUtmUrl(options({ campaign: '' }))).toThrow('Fill in the campaign');
    expect(() => buildUtmUrl(options({ url: 'javascript:alert(1)' }))).toThrow(
      'has to start with http or https',
    );
    expect(() => buildUtmUrl(options({ url: 'mailto:a@example.com' }))).toThrow(
      'has to start with http or https',
    );
    expect(() => buildUtmUrl(options({ url: 'ftp://example.com/file' }))).toThrow(
      'has to start with http or https',
    );
    expect(() => buildUtmUrl(options({ url: 'http://exa mple.com' }))).toThrow(
      'is not a web address',
    );
    expect(() => buildUtmUrl(options({ url: 'https://' }))).toThrow('is not a web address');
  });
});

describe('helpers', () => {
  it('normalises values', () => {
    expect(normaliseValue(' A  B ', { lowercase: true, spaces: 'keep' })).toBe('a b');
    expect(normaliseValue('', { lowercase: true, spaces: 'hyphen' })).toBe('');
    expect(normaliseValue('İstanbul', { lowercase: false, spaces: 'keep' })).toBe('İstanbul');
  });

  it('reads page addresses', () => {
    expect(readPageUrl('EXAMPLE.com/Path').href).toBe('https://example.com/Path');
  });

  it('copes with a very long address', () => {
    const long = `https://example.com/?${'k=v&'.repeat(400)}`;
    expect(buildUtmUrl(options({ url: long })).length).toBeGreaterThan(1600);
  });
});

describe('hostile and unusual input', () => {
  it('encodes reserved characters and Unicode in values', () => {
    const url = new URL(buildUtmUrl(options({ campaign: 'a&b=c#d café', lowercase: false })));
    expect(url.searchParams.get('utm_campaign')).toBe('a&b=c#d café');
    expect(url.hash).toBe('');
  });

  it('replaces encoded and upper-case utm keys but keeps the anchor', () => {
    const result = buildUtmUrl(
      options({ url: 'https://example.com/p?%75tm_source=old&UTM_MEDIUM=old&ref&x=1#top' }),
    );
    expect(result).toBe(
      'https://example.com/p?ref&x=1&utm_source=newsletter&utm_medium=email&utm_campaign=spring_sale#top',
    );
  });

  it('refuses script and data addresses in any case', () => {
    expect(() => buildUtmUrl(options({ url: 'JavaScript:alert(1)' }))).toThrow();
    expect(() => buildUtmUrl(options({ url: ' data:text/html,x' }))).toThrow();
  });

  it('treats a value of only spaces as missing', () => {
    expect(() => buildUtmUrl(options({ campaign: '   ' }))).toThrow();
  });
});
