import { describe, expect, it } from 'vitest';
import type { Readout } from '@/lib/readout';
import { inspectQuery, parseQuery, queryPart, toJson } from './logic';
import { s } from './strings';

const pairs = (text: string, plus = true) =>
  parseQuery(text, plus).parameters.map(({ name, value }) => [name, value]);

function section(readout: Readout, kind: string) {
  return readout.sections.find((entry) => entry.kind === kind);
}

describe('parseQuery', () => {
  it('agrees with URLSearchParams on well-formed input', () => {
    for (const query of [
      'a=1&b=2&a=3',
      'q=trail+running&city=K%C3%B6ln&emoji=%F0%9F%91%9F',
      '=empty-name&flag&x==y&&tail=',
      'k%26=v%3D1&%2B=%2B+',
      '日本=語&a b=c d',
    ]) {
      expect(pairs(query)).toEqual([...new URLSearchParams(query)]);
    }
  });

  it('takes the query from a URL and ignores the fragment', () => {
    expect(pairs(s.sample)).toEqual([
      ['q', 'trail running shoes'],
      ['size', '42'],
      ['color', 'blue'],
      ['color', 'black'],
      ['price_max', '120'],
      ['sort', ''],
      ['in_stock', ''],
      ['city', 'Köln'],
      ['emoji', '👟'],
    ]);
    expect(pairs('?a=1#b=2')).toEqual([['a', '1']]);
  });

  it('keeps + when asked', () => {
    expect(pairs('a=1+1&b=%2B', false)).toEqual([
      ['a', '1+1'],
      ['b', '+'],
    ]);
  });

  it('splits pasted lines as well as &', () => {
    expect(pairs('a=1\r\nb=2\nc=3')).toEqual([
      ['a', '1'],
      ['b', '2'],
      ['c', '3'],
    ]);
  });

  it('keeps undecodable sequences and counts them', () => {
    const parsed = parseQuery('a=%C3%A9%FF%41&b=100%&c=%E2%82');
    expect(parsed.parameters).toEqual([
      { name: 'a', value: 'é%FFA' },
      { name: 'b', value: '100%' },
      { name: 'c', value: '%E2%82' },
    ]);
    expect(parsed.malformed).toBe(3);
  });

  it('knows a URL without a query from an empty query string', () => {
    expect(queryPart('https://example.com/path')).toEqual({ query: '', hasQuery: false });
    expect(queryPart('https://example.com/?')).toEqual({ query: '', hasQuery: true });
    expect(queryPart('  a=1  ')).toEqual({ query: 'a=1', hasQuery: true });
  });
});

describe('toJson', () => {
  it('groups repeated names into lists and keeps hostile names as keys', () => {
    const json = toJson(parseQuery('a=1&__proto__=x&a=2&constructor=y').parameters);
    expect(JSON.parse(json)).toEqual(
      JSON.parse('{"a":["1","2"],"__proto__":"x","constructor":"y"}'),
    );
    expect(json).toContain('"__proto__": "x"');
  });
});

describe('inspectQuery', () => {
  it('summarises and tabulates', () => {
    const readout = inspectQuery(s.sample, { view: 'table', plusAsSpace: true });
    expect(readout.summary).toEqual({ tone: 'ok', text: '9 parameters found.' });
    const stats = section(readout, 'stats');
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '9',
      '8',
      '1',
    ]);
    const table = section(readout, 'table');
    expect(table?.kind === 'table' && table.rows[3]).toEqual(['4', 'color', 'black']);
    expect(readout.sections.at(-1)).toEqual({
      kind: 'note',
      tone: 'info',
      text: 'Repeated: color.',
    });
  });

  it('shows JSON when asked', () => {
    const readout = inspectQuery('a=1&a=2', { view: 'json', plusAsSpace: true });
    const code = section(readout, 'code');
    expect(code?.kind === 'code' && code.text).toBe('{\n  "a": [\n    "1",\n    "2"\n  ]\n}');
    expect(section(readout, 'table')).toBeUndefined();
  });

  it('says when there is nothing to list', () => {
    expect(
      inspectQuery('https://example.com/', { view: 'table', plusAsSpace: true }).summary,
    ).toEqual({ tone: 'neutral', text: 'This URL has no query string.' });
    expect(inspectQuery('?&&', { view: 'table', plusAsSpace: true }).summary?.text).toBe(
      'There are no parameters in this text.',
    );
  });

  it('warns about undecodable sequences', () => {
    const readout = inspectQuery('a=%FF', { view: 'table', plusAsSpace: true });
    expect(readout.sections.at(-1)).toEqual({
      kind: 'note',
      tone: 'warn',
      text: '1 percent sequence could not be decoded and is shown as written.',
    });
  });

  it('caps the table for huge inputs, not the JSON', () => {
    const query = Array.from({ length: 5000 }, (_, index) => `k${index}=${index}`).join('&');
    const table = inspectQuery(query, { view: 'table', plusAsSpace: true });
    const rows = section(table, 'table');
    expect(rows?.kind === 'table' && rows.rows.length).toBe(1000);
    const json = section(inspectQuery(query, { view: 'json', plusAsSpace: true }), 'code');
    expect(json?.kind === 'code' && Object.keys(JSON.parse(json.text)).length).toBe(5000);
  });
});
