import { describe, expect, it } from 'vitest';
import { convertNdjson, MAX_DEPTH } from './logic';
import type { Options } from './options';
import meta from './meta';
import { s } from './strings';

const base: Options = { to: 'json', layout: 'lines', invalid: 'stop' };
const run = (input: string, options: Partial<Options> = {}) =>
  convertNdjson(input, { ...base, ...options });

describe('NDJSON to a JSON array', () => {
  it('collects the sample, skipping the blank line and keeping each line as written', () => {
    const result = run(s.sample);
    const lines = s.sample.split('\n').filter((line) => line.trim() !== '');
    expect(result.output).toBe(`[\n${lines.map((line) => `  ${line}`).join(',\n')}\n]\n`);
    expect(JSON.parse(result.output)).toHaveLength(4);
    expect(result.summary).toBe('4 lines collected into a JSON array.');
    expect(result.warnings).toEqual([]);
  });

  it('indents or minifies, and handles CRLF, scalars and Unicode', () => {
    const input = '{"a":1}\r\n"Zoë 👍🏽"\r\n[1, 2]\r\nnull\r\n  42  \r\n';
    expect(run(input, { layout: 'min' }).output).toBe('[{"a":1},"Zoë 👍🏽",[1,2],null,42]\n');
    expect(run('{"a":1}', { layout: '2' }).output).toBe('[\n  {\n    "a": 1\n  }\n]\n');
    expect(run('{"a":1}', { layout: '4' }).output).toBe('[\n    {\n        "a": 1\n    }\n]\n');
  });

  it('keeps big integers exactly in line layout, and warns when it cannot', () => {
    expect(run('{"id":12345678901234567890}').output).toBe('[\n  {"id":12345678901234567890}\n]\n');
    const minified = run('{"id":12345678901234567890}', { layout: 'min' });
    expect(minified.output).toBe('[{"id":12345678901234567000}]\n');
    expect(minified.warnings).toEqual([s.unsafe(1)]);
  });

  it('stops at the first invalid line, or leaves invalid lines out', () => {
    const input = '{"ok":1}\n{bad}\n{"ok":2}\n[1,]\n';
    expect(() => run(input)).toThrow(s.badLine(2, 2));
    const skipped = run(input, { invalid: 'skip' });
    expect(skipped.output).toBe('[\n  {"ok":1},\n  {"ok":2}\n]\n');
    expect(skipped.warnings).toEqual([s.skipped(2, '2, 4')]);
    expect(() => run('nope\nnah', { invalid: 'skip' })).toThrow(s.noValidLines);
  });

  it('counts repeated keys and a __proto__ key stays data', () => {
    const result = run('{"__proto__":1,"a":1,"a":2}', { layout: 'min' });
    expect(result.output).toBe('[{"__proto__":1,"a":2}]\n');
    expect(result.warnings).toEqual([s.duplicateKeys(1)]);
  });

  it('handles a large file and reports blank input and deep nesting', () => {
    const big = Array.from({ length: 50000 }, (_, i) => `{"n":${i}}`).join('\n');
    expect(run(big, { layout: 'min' }).summary).toBe('50,000 lines collected into a JSON array.');
    expect(() => run('  \n\n ')).toThrow(s.noValues);
    const deep = `${'['.repeat(MAX_DEPTH + 1)}${']'.repeat(MAX_DEPTH + 1)}`;
    expect(() => run(`1\n${deep}`)).toThrow(s.tooDeepLine(2, MAX_DEPTH));
  });
});

describe('JSON array to NDJSON', () => {
  it('writes one compact item per line', () => {
    const result = run('[\n  {"a": 1, "b": [1, 2]},\n  "Zoë",\n  null\n]', { to: 'ndjson' });
    expect(result.output).toBe('{"a":1,"b":[1,2]}\n"Zoë"\nnull\n');
    expect(result.summary).toBe('3 items written as NDJSON, one per line.');
    expect(run('[]', { to: 'ndjson' }).output).toBe('');
  });

  it('round-trips with the array direction', () => {
    const ndjson = run(s.sample, { to: 'ndjson' }).output;
    const back = run(ndjson, { layout: 'min' }).output;
    expect(JSON.parse(back)).toEqual(JSON.parse(run(s.sample, { layout: 'min' }).output));
  });

  it('checks and compacts input that is already NDJSON', () => {
    const result = run('{ "a" : 1 }\n{"b":2}\n', { to: 'ndjson' });
    expect(result.output).toBe('{"a":1}\n{"b":2}\n');
    expect(result.summary).toBe(s.revalidated(2));
    expect(() => run('{"a":1}\n{oops}', { to: 'ndjson' })).toThrow(s.badLine(2, 2));
  });

  it('explains what cannot be split', () => {
    expect(() => run('{"a":1}', { to: 'ndjson' })).toThrow(s.notArray);
    expect(() => run('[1,', { to: 'ndjson' })).toThrow(s.notJsonAt(1, 4));
  });
});

describe('search-result copy', () => {
  it('has a page title of 30 to 65 characters and a description of 100 to 160', () => {
    // The page title is the tool's title plus " · " and the site's name, eleven characters.
    expect(meta.title.length + 11).toBeGreaterThanOrEqual(30);
    expect(meta.title.length + 11).toBeLessThanOrEqual(65);
    expect(meta.description.length).toBeGreaterThanOrEqual(100);
    expect(meta.description.length).toBeLessThanOrEqual(160);
  });
});
