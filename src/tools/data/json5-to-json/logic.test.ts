import { describe, expect, it } from 'vitest';
import { json5ToJson, MAX_DEPTH } from './logic';
import type { Options } from './options';
import { s } from './strings';

const base: Options = { indent: '2', sortKeys: false };
const run = (input: string, options: Partial<Options> = {}) =>
  json5ToJson(input, { ...base, ...options });

describe('json5ToJson', () => {
  it('converts the sample to strict JSON', async () => {
    const result = await run(s.sample, { indent: 'min' });
    expect(result.output).toBe(
      '{"theme":"dark","fontSize":14,"lineHeight":5,"maxColumns":120,"files.exclude":{"**/.git":true,"**/node_modules":true},"rulers":[80,100,120],"greeting":"Hello, world","delta":1}\n',
    );
    expect(result.summary).toBe('14 values written as strict JSON.');
    expect(result.warnings).toEqual([]);
  });

  it('accepts JSONC: comments and trailing commas around plain JSON', async () => {
    const jsonc =
      '{\n  // compiler options\n  "strict": true, /* yes */\n  "paths": {"@/*": ["src/*",],},\n}';
    expect((await run(jsonc)).output).toBe(
      '{\n  "strict": true,\n  "paths": {\n    "@/*": [\n      "src/*"\n    ]\n  }\n}\n',
    );
  });

  it('indents with four spaces or a tab and sorts keys', async () => {
    expect((await run('{b:1,a:[2]}', { indent: '4', sortKeys: true })).output).toBe(
      '{\n    "a": [\n        2\n    ],\n    "b": 1\n}\n',
    );
    expect((await run('{b:1}', { indent: 'tab' })).output).toBe('{\n\t"b": 1\n}\n');
  });

  it('keeps Unicode, escapes and a __proto__ key', async () => {
    const result = await run("{'__proto__': {x: 1}, name: 'Zoë \\u674E 👍🏽', 'it\\'s': '\\x41'}", {
      indent: 'min',
    });
    expect(result.output).toBe('{"__proto__":{"x":1},"name":"Zoë 李 👍🏽","it\'s":"A"}\n');
  });

  it('warns about numbers JSON cannot hold', async () => {
    const result = await run('[Infinity, -Infinity, NaN, 12345678901234567890, 0x1F]', {
      indent: 'min',
    });
    expect(result.output).toBe('[null,null,null,12345678901234567000,31]\n');
    expect(result.warnings).toEqual([s.nonFinite(3), s.unsafe(1)]);
  });

  it('converts scalars and a large document', async () => {
    expect((await run("'text'")).output).toBe('"text"\n');
    expect((await run('null')).output).toBe('null\n');
    const big = `[${Array.from({ length: 100000 }, (_, i) => `{id: ${i}, tag: 'x',}`).join(',')}]`;
    expect((await run(big)).summary).toBe('300,001 values written as strict JSON.');
  });

  it('reports syntax errors with their line and column', async () => {
    await expect(run('{a: 1,\n  b: }')).rejects.toThrow(s.invalidAt(2, 6));
    await expect(run('{a: 1')).rejects.toThrow('This is not valid JSON5');
    await expect(run('{"a": undefined}')).rejects.toThrow(s.invalidAt(1, 7));
  });

  it('refuses nesting too deep to write', async () => {
    const ok = `${'['.repeat(MAX_DEPTH)}${']'.repeat(MAX_DEPTH)}`;
    expect((await run(ok, { indent: 'min' })).output).toBe(`${ok}\n`);
    const deep = `${'['.repeat(MAX_DEPTH + 1)}${']'.repeat(MAX_DEPTH + 1)}`;
    await expect(run(deep)).rejects.toThrow(s.tooDeep(MAX_DEPTH));
  });
});
