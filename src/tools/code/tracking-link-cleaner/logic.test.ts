import { describe, expect, it } from 'vitest';
import { cleanLink, cleanText, isTracker, summarize } from './logic';
import { s } from './strings';

describe('isTracker', () => {
  it('knows the common trackers, in any case', () => {
    for (const name of [
      'utm_source',
      'UTM_Campaign',
      'fbclid',
      'gclid',
      'mc_eid',
      'msclkid',
      '_hsenc',
      'mtm_kwd',
      'pk_campaign',
    ]) {
      expect(isTracker(name, 'all')).toBe(true);
    }
  });

  it('leaves functional parameters alone', () => {
    for (const name of [
      'q',
      'id',
      'page',
      'v',
      't',
      'ref',
      'lang',
      'size',
      'utm',
      'pk_id',
      'gclid_x',
    ]) {
      expect(isTracker(name, 'all')).toBe(false);
    }
  });

  it('touches only utm_ in that mode', () => {
    expect(isTracker('utm_term', 'utm')).toBe(true);
    expect(isTracker('fbclid', 'utm')).toBe(false);
  });
});

describe('cleanLink', () => {
  it('removes trackers and keeps the rest exactly as written', () => {
    expect(
      cleanLink('https://ex.com/a?q=caf%C3%A9+au+lait&utm_source=x&b=%2F&gclid=1#top', 'all'),
    ).toEqual({
      url: 'https://ex.com/a?q=caf%C3%A9+au+lait&b=%2F#top',
      removed: ['utm_source', 'gclid'],
    });
  });

  it('drops the question mark when nothing is left', () => {
    expect(cleanLink('https://ex.com/?utm_source=a&fbclid=b', 'all').url).toBe('https://ex.com/');
    expect(cleanLink('https://ex.com/p?utm_medium=e#frag', 'all').url).toBe(
      'https://ex.com/p#frag',
    );
  });

  it('returns an untouched link unchanged, odd encoding and empty pairs included', () => {
    for (const link of [
      'https://ex.com/a?b=1&&c',
      'https://ex.com/a?',
      'https://ex.com/#?utm_source=x',
      'https://ex.com/%E2%9C%93',
    ]) {
      expect(cleanLink(link, 'all')).toEqual({ url: link, removed: [] });
    }
  });

  it('recognises an encoded or repeated tracker name', () => {
    expect(cleanLink('https://ex.com/?utm%5Fsource=a&utm_source=b&x=1', 'all')).toEqual({
      url: 'https://ex.com/?x=1',
      removed: ['utm_source', 'utm_source'],
    });
  });

  it('keeps a parameter whose name cannot be decoded', () => {
    expect(cleanLink('https://ex.com/?%E0%A4%A=1&utm_id=2', 'all').url).toBe(
      'https://ex.com/?%E0%A4%A=1',
    );
  });

  it('keeps other trackers in utm mode', () => {
    expect(cleanLink('https://ex.com/?utm_source=a&fbclid=b', 'utm').url).toBe(
      'https://ex.com/?fbclid=b',
    );
  });
});

describe('cleanText', () => {
  it('cleans every link in running text and keeps the text around them', () => {
    const text =
      'See https://a.example/x?utm_source=n. Also (https://b.example/y?id=7&fbclid=Q) and\n“https://c.example/z?gclid=1”, then https://d.example/w_(disambiguation)?utm_medium=e!';
    expect(cleanText(text, 'all')).toEqual({
      output:
        'See https://a.example/x. Also (https://b.example/y?id=7) and\n“https://c.example/z”, then https://d.example/w_(disambiguation)!',
      links: 4,
      changed: 4,
      removed: ['utm_source', 'fbclid', 'gclid', 'utm_medium'],
    });
  });

  it('leaves text without links or trackers as it was', () => {
    expect(cleanText('no links here, just www.example.com', 'all')).toEqual({
      output: 'no links here, just www.example.com',
      links: 0,
      changed: 0,
      removed: [],
    });
    expect(cleanText('', 'all').links).toBe(0);
  });

  it('handles Unicode in links and around them', () => {
    expect(cleanText("'https://w.example/wiki/O'Brien?utm_source=x'", 'all').output).toBe(
      "'https://w.example/wiki/O'Brien'",
    );
    expect(cleanText('日本 https://例え.jp/パス?utm_source=x&q=猫 🐱', 'all').output).toBe(
      '日本 https://例え.jp/パス?q=猫 🐱',
    );
  });

  it('cleans many links quickly', () => {
    const line = 'https://shop.example.com/item?id=1&utm_source=a&utm_medium=b\n';
    const result = cleanText(line.repeat(50_000), 'all');
    expect(result.changed).toBe(50_000);
    expect(result.output.startsWith('https://shop.example.com/item?id=1\n')).toBe(true);
  });

  it('stays linear on a link ending in a long run of brackets or punctuation', () => {
    const started = performance.now();
    const parens = cleanText(`(https://a.example/?utm_source=x${')'.repeat(200_000)}`, 'all');
    expect(parens.output).toBe(`(https://a.example/${')'.repeat(200_000)}`);
    const dots = cleanText(`https://a.example/?utm_source=x&${'.'.repeat(200_000)}x`, 'all');
    expect(dots.output).toBe(`https://a.example/?${'.'.repeat(200_000)}x`);
    const mixed = cleanText(`https://a.example/?utm_source=x${'.)'.repeat(100_000)}`, 'all');
    expect(mixed.output).toBe(`https://a.example/${'.)'.repeat(100_000)}`);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe('summarize', () => {
  it('says what was removed', () => {
    expect(summarize(cleanText(s.sample, 'all'))).toBe(
      'Removed 5 parameters from 3 of 4 links: utm_source, utm_medium, utm_campaign, fbclid, gclid.',
    );
    expect(summarize(cleanText(s.sample, 'utm'))).toBe(
      'Removed 3 parameters from 1 of 4 links: utm_source, utm_medium, utm_campaign.',
    );
  });

  it('shortens a long list of names', () => {
    const names = ['utm_a', 'utm_b', 'utm_c', 'utm_d', 'utm_e', 'utm_f', 'utm_g', 'utm_h'];
    const link = `https://ex.com/?${names.map((name) => `${name}=1`).join('&')}`;
    expect(summarize(cleanText(link, 'all'))).toBe(
      'Removed 8 parameters from 1 of 1 link: utm_a, utm_b, utm_c, utm_d, utm_e, utm_f and 2 more.',
    );
  });

  it('says when there was nothing to do', () => {
    expect(summarize(cleanText('plain', 'all'))).toBe(
      'No links starting with http:// or https:// were found.',
    );
    expect(summarize(cleanText('https://ex.com/?a=1 https://ex.org', 'all'))).toBe(
      'No tracking parameters found in 2 links. Nothing was changed.',
    );
  });
});
