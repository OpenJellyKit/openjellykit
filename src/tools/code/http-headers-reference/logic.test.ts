import { describe, expect, it } from 'vitest';
import { DETAIL_LIMIT, findHeaders, headers, lookup } from './logic';

const names = (query: string, direction: Parameters<typeof findHeaders>[1] = 'all') =>
  findHeaders(query, direction).map((entry) => entry.name);

describe('headers', () => {
  it('has a purpose, an example and a source for every header, without duplicates', () => {
    const all = headers();
    expect(all.length).toBe(67);
    expect(new Set(all.map((entry) => entry.name.toLowerCase())).size).toBe(all.length);
    for (const entry of all) {
      expect(entry.purpose.length, entry.name).toBeGreaterThan(20);
      expect(entry.example.length, entry.name).toBeGreaterThan(0);
      expect(entry.spec === null || entry.spec.length > 3, entry.name).toBe(true);
      expect(entry.name).toMatch(/^[A-Za-z]+(?:-[A-Za-z]+)*$/);
    }
  });

  it('is sorted by name', () => {
    const list = names('');
    expect(list[0]).toBe('Accept');
    expect(list.at(-1)).toBe('X-Requested-With');
  });
});

describe('findHeaders', () => {
  it('finds by name, with or without hyphens or a colon, in any case', () => {
    expect(names('content-type')).toEqual(['Content-Type', 'X-Content-Type-Options']);
    expect(names('x-content-type-options')).toEqual(['X-Content-Type-Options']);
    expect(names('cookie')[0]).toBe('Cookie');
    expect(names('cookie', 'response')).not.toContain('Cookie');
    expect(names('Content-Type:')[0]).toBe('Content-Type');
    expect(names('x-forwarded-for')).toEqual(['X-Forwarded-For']);
    expect(names('content type')).toContain('Content-Type');
    expect(names('ETAG')).toContain('ETag');
  });

  it('finds by words in the purpose', () => {
    expect(names('cookie')).toEqual(
      expect.arrayContaining(['Cookie', 'Set-Cookie', 'Access-Control-Allow-Credentials']),
    );
    expect(names('preflight')).toEqual([
      'Access-Control-Allow-Headers',
      'Access-Control-Allow-Methods',
      'Access-Control-Max-Age',
      'Access-Control-Request-Headers',
      'Access-Control-Request-Method',
    ]);
  });

  it('filters by direction, keeping headers used both ways', () => {
    const requests = names('', 'request');
    expect(requests).toContain('Authorization');
    expect(requests).toContain('Content-Type');
    expect(requests).not.toContain('Set-Cookie');
    expect(names('', 'response')).not.toContain('Cookie');
  });

  it('copes with odd input', () => {
    expect(names('🙂')).toEqual([]);
    expect(names('__proto__')).toEqual([]);
    expect(names('a'.repeat(200))).toEqual([]);
  });
});

describe('lookup', () => {
  it('shows a table when the list is long', () => {
    const readout = lookup({ query: '', direction: 'all' });
    expect(readout.summary).toEqual({ tone: 'neutral', text: 'All 67 headers.' });
    expect(readout.sections[0]?.kind).toBe('table');
  });

  it('gives full entries for a narrow search', () => {
    const readout = lookup({ query: 'strict transport', direction: 'all' });
    expect(readout.summary?.text).toBe('1 of 67 headers match.');
    const entry = readout.sections[0];
    expect(entry?.kind === 'rows' && entry.title).toBe('Strict-Transport-Security');
    expect(entry?.kind === 'rows' && entry.rows[1]).toEqual({
      label: 'Example',
      value: 'Strict-Transport-Security: max-age=63072000; includeSubDomains; preload',
      mono: true,
      copy: true,
    });
    expect(entry?.kind === 'rows' && entry.rows[2]?.value).toBe('Responses');
  });

  it('switches at the detail limit', () => {
    expect(names('access-control').length).toBeLessThanOrEqual(DETAIL_LIMIT);
    expect(lookup({ query: 'access-control', direction: 'all' }).sections[0]?.kind).toBe('rows');
  });

  it('says when nothing matches', () => {
    expect(lookup({ query: 'zzz', direction: 'all' }).summary).toEqual({
      tone: 'warn',
      text: 'No header matches that search.',
    });
  });
});
