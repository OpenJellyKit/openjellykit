import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { minifyJson, percentSaved } from './logic';

describe('minifyJson', () => {
  it('removes whitespace between tokens and matches JSON.stringify', () => {
    const doc = '{\n  "a": [1, 2, { "b": null }],\n  "c": "  keep  these  spaces  "\n}\n';
    const result = minifyJson(doc);
    expect(result.output).toBe(JSON.stringify(JSON.parse(doc)));
    expect(result.output).toBe('{"a":[1,2,{"b":null}],"c":"  keep  these  spaces  "}');
  });

  it('reports sizes in UTF-8 bytes', () => {
    const doc = '{ "name" : "Zoë 😀" }';
    const result = minifyJson(doc);
    expect(result.output).toBe('{"name":"Zoë 😀"}');
    // 20 characters, with ë (2 bytes) and the emoji (4 bytes).
    expect(result.bytesBefore).toBe(24);
    expect(result.bytesAfter).toBe(20);
    expect(result.notice).toEqual({
      tone: 'ok',
      text: '24 B down to 20 B: 16.7% smaller, 4 bytes removed.',
    });
  });

  it('says when nothing could be removed', () => {
    expect(minifyJson('[1,2]').notice.text).toBe(
      'This JSON is already as compact as it can be (5 B). Nothing was removed.',
    );
  });

  it('keeps numbers and escapes exactly', () => {
    expect(minifyJson('[ 12345678901234567890 , 1.10 , 1e400 ]').output).toBe(
      '[12345678901234567890,1.10,1e400]',
    );
    expect(minifyJson('"\\u00e9\\n"').output).toBe('"é\\n"');
  });

  it('warns about repeated keys', () => {
    expect(minifyJson('{"a": 1, "a": 2, "a": 3}').notice).toEqual({
      tone: 'warn',
      text: '24 B down to 7 B: 70.8% smaller, 17 bytes removed. 2 keys are repeated in the same object, the first "a" at line 1, column 10. Only the last value of each was kept.',
    });
  });

  it('minifies a large indented document', () => {
    const value = Array.from({ length: 20000 }, (_, i) => ({ id: i, tags: ['a', 'b'] }));
    const result = minifyJson(JSON.stringify(value, null, 4));
    expect(result.output).toBe(JSON.stringify(value));
    expect(result.bytesAfter).toBeLessThan(result.bytesBefore / 2);
  });

  it('rejects what is not JSON', () => {
    expect(() => minifyJson('{a: 1}')).toThrow(ToolError);
    expect(() => minifyJson('   ')).toThrow('There is no JSON here yet.');
  });
});

describe('percentSaved', () => {
  it('rounds to one decimal and never hides a saving', () => {
    expect(percentSaved(200, 100)).toBe('50');
    expect(percentSaved(3, 2)).toBe('33.3');
    expect(percentSaved(100000, 99999)).toBe('< 0.1');
    expect(percentSaved(10, 10)).toBe('0');
    expect(percentSaved(0, 0)).toBe('0');
  });
});
