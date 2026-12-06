import { describe, expect, it } from 'vitest';
import { DETAIL_LIMIT, findCodes, lookup, statusCodes } from './logic';

const codes = (query: string, group: Parameters<typeof findCodes>[1] = 'all') =>
  findCodes(query, group).map((entry) => entry.code);

describe('statusCodes', () => {
  it('has complete, unique entries in order', () => {
    const all = statusCodes();
    expect(all.length).toBe(62);
    expect(new Set(all.map((entry) => entry.code)).size).toBe(all.length);
    expect([...all].sort((a, b) => a.code - b.code)).toEqual(all);
    for (const entry of all) {
      expect(entry.name, String(entry.code)).not.toBe('');
      expect(entry.meaning.length, String(entry.code)).toBeGreaterThan(20);
      expect(entry.use.length, String(entry.code)).toBeGreaterThan(10);
      expect(entry.causes.length, String(entry.code)).toBeGreaterThan(10);
      expect(entry.spec).toMatch(/^RFC \d{4}/);
    }
  });

  it('uses the registered reason phrases', () => {
    const byCode = new Map(statusCodes().map((entry) => [entry.code, entry.name]));
    expect(byCode.get(200)).toBe('OK');
    expect(byCode.get(404)).toBe('Not Found');
    expect(byCode.get(413)).toBe('Content Too Large');
    expect(byCode.get(422)).toBe('Unprocessable Content');
    expect(byCode.get(418)).toBe('(Unused)');
    expect(byCode.get(511)).toBe('Network Authentication Required');
    expect(byCode.has(306)).toBe(false);
  });
});

describe('findCodes', () => {
  it('matches a number or its first digits', () => {
    expect(codes('404')).toEqual([404]);
    expect(codes('41')).toEqual([410, 411, 412, 413, 414, 415, 416, 417, 418]);
    expect(codes('5xx')).toEqual(codes('', '5'));
    expect(codes('999')).toEqual([]);
  });

  it('matches every word, in any case and any field', () => {
    expect(codes('REDIRECT')).toEqual(expect.arrayContaining([301, 302, 303, 307, 308]));
    expect(codes('rate limiting')).toEqual([429]);
    expect(codes('  captive   portals ')).toEqual([511]);
    expect(codes('websocket')).toEqual([101]);
  });

  it('filters by class', () => {
    expect(codes('', '2')).toEqual([200, 201, 202, 203, 204, 205, 206, 207, 208, 226]);
    expect(codes('timeout', '5')).toEqual([504]);
    expect(codes('404', '5')).toEqual([]);
  });

  it('copes with odd input', () => {
    expect(codes('🙂')).toEqual([]);
    expect(codes('__proto__')).toEqual([]);
    expect(codes('x'.repeat(200))).toEqual([]);
  });
});

describe('lookup', () => {
  it('lists everything as a table when nothing is narrowed', () => {
    const readout = lookup({ query: '', group: 'all' });
    expect(readout.summary).toEqual({ tone: 'neutral', text: 'All 62 codes.' });
    const table = readout.sections.find((entry) => entry.kind === 'table');
    expect(table?.kind === 'table' && table.rows[0]).toEqual([
      '100',
      'Continue',
      'The server has received the request headers and the client may send the body.',
    ]);
  });

  it('gives full entries for a narrow search, with the class explained', () => {
    const readout = lookup({ query: '404', group: 'all' });
    expect(readout.summary?.text).toBe('1 of 62 codes match.');
    expect(readout.sections[0]).toEqual({
      kind: 'note',
      tone: 'info',
      text: 'Client error: the request has a problem the client should fix.',
    });
    const entry = readout.sections[1];
    expect(entry?.kind === 'rows' && entry.title).toBe('404 Not Found');
    expect(entry?.kind === 'rows' && entry.rows.map((row) => row.label)).toEqual([
      'Meaning',
      'Typical use',
      'Common causes',
      'Defined in',
    ]);
  });

  it('switches to a table above the detail limit', () => {
    expect(codes('', '4').length).toBeGreaterThan(DETAIL_LIMIT);
    expect(lookup({ query: '', group: '4' }).sections.some((entry) => entry.kind === 'table')).toBe(
      true,
    );
    expect(
      lookup({ query: '', group: '1' }).sections.filter((e) => e.kind === 'rows'),
    ).toHaveLength(4);
  });

  it('says when nothing matches', () => {
    expect(lookup({ query: 'zzz', group: 'all' }).summary).toEqual({
      tone: 'warn',
      text: 'No status code matches that search.',
    });
  });
});
