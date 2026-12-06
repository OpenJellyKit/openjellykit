import { describe, expect, it } from 'vitest';
import { attach, build, buildQuery, parseRows } from './logic';
import type { BuilderOptions } from './options';
import { s } from './strings';

const options = (overrides: Partial<BuilderOptions> = {}): BuilderOptions => ({
  base: '',
  arrays: 'repeat',
  spaces: 'percent',
  ...overrides,
});

describe('parseRows', () => {
  it('reads name=value lines, trimming around them', () => {
    expect(parseRows(' a = 1 \n\nflag\nb=x=y\n')).toEqual([
      { name: 'a', value: '1', line: 1 },
      { name: 'flag', value: '', line: 3 },
      { name: 'b', value: 'x=y', line: 4 },
    ]);
    expect(parseRows('')).toEqual([]);
  });

  it('refuses a line with no name', () => {
    expect(() => parseRows('a=1\n = 2')).toThrow('Line 2 has no name before its = sign.');
  });
});

describe('buildQuery', () => {
  const rows = parseRows('tag=red\nq=a b&c\ntag=blue green');

  it('reads back to the same pairs through URLSearchParams', () => {
    const text = 'q=café & crème\nemoji=👋🏽\nk=a+b=c/d?e#f\n日本=語\n__proto__=x';
    for (const spaces of ['percent', 'plus'] as const) {
      const query = buildQuery(parseRows(text), options({ spaces }));
      expect([...new URLSearchParams(query)]).toEqual(
        parseRows(text).map((row) => [row.name, row.value]),
      );
    }
  });

  it('writes every list style', () => {
    expect(buildQuery(rows, options())).toBe('tag=red&q=a%20b%26c&tag=blue%20green');
    expect(buildQuery(rows, options({ arrays: 'brackets' }))).toBe(
      'tag[]=red&tag[]=blue%20green&q=a%20b%26c',
    );
    expect(buildQuery(rows, options({ arrays: 'indexed' }))).toBe(
      'tag[0]=red&tag[1]=blue%20green&q=a%20b%26c',
    );
    expect(buildQuery(rows, options({ arrays: 'comma', spaces: 'plus' }))).toBe(
      'tag=red,blue+green&q=a+b%26c',
    );
  });

  it('encodes a comma inside a value so comma lists stay unambiguous', () => {
    expect(buildQuery(parseRows('n=1,5\nn=2'), options({ arrays: 'comma' }))).toBe('n=1%2C5,2');
  });

  it('refuses half of a surrogate pair', () => {
    expect(() => buildQuery(parseRows('a=1\nb=\uD83D'), options())).toThrow(
      'Line 2 contains half of an emoji or other paired character, which cannot be encoded.',
    );
  });
});

describe('attach', () => {
  it('adds the query in the right place', () => {
    expect(attach('', 'a=1')).toBe('?a=1');
    expect(attach('', '')).toBe('');
    expect(attach('https://x.test/p', 'a=1')).toBe('https://x.test/p?a=1');
    expect(attach('https://x.test/p?z=0', 'a=1')).toBe('https://x.test/p?z=0&a=1');
    expect(attach('https://x.test/p?', 'a=1')).toBe('https://x.test/p?a=1');
    expect(attach(' https://x.test/p?z=0&#top ', 'a=1')).toBe('https://x.test/p?z=0&a=1#top');
    expect(attach('https://x.test/p', '')).toBe('https://x.test/p');
  });

  it('refuses a base it cannot read', () => {
    for (const base of ['example.com/search', 'javascript:alert(1)', 'not a url']) {
      expect(() => attach(base, 'a=1')).toThrow('The base URL could not be read.');
    }
  });
});

describe('build', () => {
  it('builds the sample', () => {
    expect(build(s.sample, options({ base: 'https://shop.example.com/search' }))).toEqual({
      output:
        'https://shop.example.com/search?q=trail%20running%20shoes&size=42&color=blue&color=black&price_max=120&city=K%C3%B6ln%20%26%20Bonn&in_stock=',
      parameters: 7,
      names: 6,
    });
  });

  it('handles many rows', () => {
    const text = Array.from({ length: 20_000 }, (_, index) => `k${index}=${index}`).join('\n');
    expect(build(text, options()).parameters).toBe(20_000);
  });
});
