import { describe, expect, it } from 'vitest';
import { convert, toJsonText, withoutNulls } from './logic';
import type { Options } from './options';
import { s } from './strings';

const toJson: Options = { direction: 'toml-to-json', indent: '2' };
const toToml: Options = { direction: 'json-to-toml', indent: '2' };

describe('TOML to JSON', () => {
  it('converts the sample', async () => {
    const result = await convert(s.sample, toJson);
    expect(JSON.parse(result.output)).toEqual({
      title: 'Bücherei catalogue',
      version: '2.4.1',
      debug: false,
      server: {
        host: '127.0.0.1',
        port: 8080,
        timeout_seconds: 2.5,
        allowed_origins: ['https://example.com', 'https://staging.example.com'],
      },
      database: {
        url: 'postgres://localhost/books',
        pool_size: 12,
        started: '2026-03-14T09:30:00Z',
      },
      workers: [
        { name: 'indexer', threads: 4 },
        { name: 'mailer', threads: 1 },
      ],
    });
    expect(result.summary).toBe('Converted 17 keys to JSON.');
    expect(result.warnings).toEqual([
      '1 date or time was written as ISO 8601 text, as JSON has no date type.',
      'Comments are not carried over: JSON has no comments.',
    ]);
  });

  it('keeps 64-bit integers exact', async () => {
    const result = await convert('max = 9223372036854775807\nmin = -9223372036854775808', toJson);
    expect(result.output).toBe(
      '{\n  "max": 9223372036854775807,\n  "min": -9223372036854775808\n}',
    );
  });

  it('writes each kind of date in the form it was written', async () => {
    const result = await convert(
      'odt = 1979-05-27T07:32:00-08:00\nfrac = 1979-05-27T07:32:00.999Z\nldt = 1979-05-27T07:32:00\nld = 1979-05-27\nlt = 07:32:00',
      { ...toJson, indent: 'min' },
    );
    expect(JSON.parse(result.output)).toEqual({
      odt: '1979-05-27T07:32:00-08:00',
      frac: '1979-05-27T07:32:00.999Z',
      ldt: '1979-05-27T07:32:00',
      ld: '1979-05-27',
      lt: '07:32:00',
    });
  });

  it('writes nan and inf as text, with a warning', async () => {
    const result = await convert('a = nan\nb = inf\nc = -inf\nd = +inf', {
      ...toJson,
      indent: 'min',
    });
    expect(result.output).toBe('{"a":"nan","b":"inf","c":"-inf","d":"inf"}');
    expect(result.warnings).toEqual([
      '4 values (nan or inf) have no JSON number and were written as text.',
    ]);
  });

  it('indents with four spaces or minifies, and writes empty tables and lists', async () => {
    const doc = 'a = []\n[t]\n';
    expect((await convert(doc, { ...toJson, indent: '4' })).output).toBe(
      '{\n    "a": [],\n    "t": {}\n}',
    );
    expect((await convert(doc, { ...toJson, indent: 'min' })).output).toBe('{"a":[],"t":{}}');
    expect((await convert('', toJson)).output).toBe('{}');
  });

  it('keeps Unicode, escapes and a __proto__ key', async () => {
    const result = await convert(
      '"__proto__" = 1\n"名前" = "太郎 😀"\nesc = "tab\\there \\"q\\" \\u00e9"',
      { ...toJson, indent: 'min' },
    );
    expect(result.output).toBe('{"__proto__":1,"名前":"太郎 😀","esc":"tab\\there \\"q\\" é"}');
  });

  it('reports a syntax error with its line, column and reason', async () => {
    let caught: { message: string; detail?: string } | undefined;
    try {
      await convert('a = 1\nb = = 2', toJson);
    } catch (error) {
      caught = error as { message: string; detail?: string };
    }
    expect(caught?.message).toBe('That is not valid TOML.');
    expect(caught?.detail).toBe('Line 2, column 5: invalid value.');
    await expect(convert('a = 1\na = 2', toJson)).rejects.toThrow('That is not valid TOML.');
  });
});

describe('JSON to TOML', () => {
  it('writes tables, arrays of tables and values', async () => {
    const json = JSON.stringify({
      title: 'Demo',
      owner: { name: 'Zoë', active: true },
      ports: [8000, 8001],
      servers: [{ name: 'a' }, { name: 'b' }],
    });
    const result = await convert(json, toToml);
    expect(result.output).toBe(
      [
        'title = "Demo"',
        'ports = [ 8000, 8001 ]',
        '',
        '[owner]',
        'name = "Zoë"',
        'active = true',
        '',
        '[[servers]]',
        'name = "a"',
        '',
        '[[servers]]',
        'name = "b"',
        '',
      ].join('\n'),
    );
    expect(result.summary).toBe('Converted 8 keys to TOML.');
  });

  it('round-trips the sample through JSON and back', async () => {
    const json = (await convert(s.sample, toJson)).output;
    const toml = (await convert(json, toToml)).output;
    const again = (await convert(toml, toJson)).output;
    expect(JSON.parse(again)).toEqual(JSON.parse(json));
  });

  it('leaves out nulls and says how many', async () => {
    const result = await convert('{"a": null, "b": [1, null, 2], "c": {"d": null}}', toToml);
    expect(result.output).toBe('b = [ 1, 2 ]\n\n[c]\n');
    expect(result.warnings).toEqual(['3 null values were left out, as TOML has no null.']);
  });

  it('quotes keys that need it', async () => {
    const result = await convert('{"key with space": 1, "é": 2}', toToml);
    expect(result.output).toBe('"key with space" = 1\n"é" = 2\n');
  });

  it('warns about numbers too long to keep', async () => {
    const result = await convert('{"n": 12345678901234567890}', toToml);
    expect(result.warnings).toEqual([
      '1 number has more digits than JavaScript keeps exactly, so the last digits may differ. Quote long numbers to keep them exact.',
    ]);
  });

  it('refuses JSON that is not an object, invalid JSON and runaway nesting', async () => {
    await expect(convert('[1, 2]', toToml)).rejects.toThrow(
      'A TOML document is a table of keys, so the JSON must be an object at the top level.',
    );
    await expect(convert('"text"', toToml)).rejects.toThrow('must be an object');
    let detail: string | undefined;
    try {
      await convert('{"a": }', toToml);
    } catch (error) {
      expect((error as Error).message).toBe('That is not valid JSON.');
      detail = (error as { detail?: string }).detail;
    }
    expect(detail).toBe('Line 1, column 7.');
    const deep = `${'{"a":'.repeat(1100)}1${'}'.repeat(1100)}`;
    await expect(convert(deep, toToml)).rejects.toThrow(
      'The data is nested more than 1,000 levels deep, too deep to convert.',
    );
  });
});

describe('helpers', () => {
  it('toJsonText writes BigInt, nested values and null', () => {
    const counts = { keys: 0, nonFinite: 0, dates: 0 };
    expect(toJsonText({ a: [1n, null, { b: 'x' }] }, '', counts)).toBe('{"a":[1,null,{"b":"x"}]}');
    expect(counts.keys).toBe(2);
  });

  it('withoutNulls keeps a key called __proto__ as its own key', () => {
    const counts = { nulls: 0, keys: 0 };
    const value = withoutNulls(JSON.parse('{"__proto__": {"x": 1}}'), counts) as Record<
      string,
      unknown
    >;
    expect(Object.keys(value)).toEqual(['__proto__']);
    expect(counts.keys).toBe(2);
  });
});
