import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { COMPARERS, sortJsonText } from './logic';
import type { Options } from './options';

const base: Options = { order: 'alpha', descending: false, indent: 'min' };
const run = (input: string, options: Partial<Options> = {}) =>
  sortJsonText(input, { ...base, ...options });

describe('sortJsonText', () => {
  it('sorts keys at every depth and keeps array order', () => {
    const { output, notice } = run('{"b":1,"a":{"d":[{"z":1,"y":2},3],"c":null}}');
    expect(output).toBe('{"a":{"c":null,"d":[{"y":2,"z":1},3]},"b":1}');
    expect(notice).toEqual({
      tone: 'ok',
      text: 'Sorted 6 keys in 3 objects. Arrays keep their order.',
    });
  });

  it('A to Z ignores case; code point puts capitals first', () => {
    const doc = '{"b":1,"B":2,"a":3,"Z":4}';
    expect(run(doc).output).toBe('{"a":3,"B":2,"b":1,"Z":4}');
    expect(run(doc, { order: 'strict' }).output).toBe('{"B":2,"Z":4,"a":3,"b":1}');
  });

  it('natural order compares digit runs by value', () => {
    const doc = '{"item10":0,"item2":0,"item1":0,"Item02":0,"x":0,"item":0}';
    expect(run(doc, { order: 'natural' }).output).toBe(
      '{"item":0,"item1":0,"item2":0,"Item02":0,"item10":0,"x":0}',
    );
    expect(run(doc, { order: 'alpha' }).output).toBe(
      '{"item":0,"Item02":0,"item1":0,"item10":0,"item2":0,"x":0}',
    );
    expect(COMPARERS.natural('n99999999999999999999', 'n100000000000000000000')).toBeLessThan(0);
  });

  it('reverses the order', () => {
    expect(run('{"a":1,"c":2,"b":3}', { descending: true }).output).toBe('{"c":2,"b":3,"a":1}');
  });

  it('indents as asked and keeps numbers exactly', () => {
    const doc = '{"b":12345678901234567890,"a":1.10}';
    expect(run(doc, { indent: '2' }).output).toBe(
      '{\n  "a": 1.10,\n  "b": 12345678901234567890\n}',
    );
    expect(run(doc, { indent: '4' }).output).toContain('\n    "a": 1.10');
    expect(run(doc, { indent: 'tab' }).output).toContain('\n\t"a": 1.10');
  });

  it('handles Unicode keys, __proto__ and empty containers', () => {
    expect(run('{"é":1,"😀":2,"__proto__":3,"e":{},"a":[]}', { order: 'strict' }).output).toBe(
      '{"__proto__":3,"a":[],"e":{},"é":1,"😀":2}',
    );
  });

  it('says when there is nothing to sort', () => {
    expect(run('[1,2,"x"]')).toEqual({
      output: '[1,2,"x"]',
      notice: {
        tone: 'ok',
        text: 'There are no objects in this JSON, so there is nothing to sort.',
      },
    });
  });

  it('warns about repeated keys', () => {
    expect(run('{"a":1,"a":2}').notice).toEqual({
      tone: 'warn',
      text: 'Sorted 1 key in 1 object. Arrays keep their order. 1 repeated key found, the first "a" at line 1, column 8. Only the last value of each was kept.',
    });
  });

  it('sorts a large document', () => {
    const big = Object.fromEntries(Array.from({ length: 50000 }, (_, i) => [`k${49999 - i}`, i]));
    const { output } = run(JSON.stringify(big), { order: 'natural' });
    expect(Object.keys(JSON.parse(output) as object)[0]).toBe('k0');
    expect(Object.keys(JSON.parse(output) as object)[49999]).toBe('k49999');
  });

  it('reports invalid JSON', () => {
    expect(() => run('{"a":}')).toThrow(ToolError);
    expect(() => run('{"a":}')).toThrow('That is not valid JSON.');
  });
});
