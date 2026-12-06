import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { minifyCss, processCss, savingsSummary } from './logic';
import type { Options } from './options';

const format: Options = { mode: 'format', indent: '2', mergeRules: true, keepImportant: true };
const minify: Options = { ...format, mode: 'minify' };

async function failure(promise: Promise<unknown>): Promise<ToolError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

describe('format mode', () => {
  it('writes one declaration per line, nested at-rules indented', async () => {
    const { output, summary } = await processCss(
      '@media (min-width:48em){@supports (display:grid){.a{display:grid;gap:1rem}}}',
      format,
    );
    expect(output).toBe(
      '@media (min-width: 48em) {\n  @supports (display: grid) {\n    .a {\n      display: grid;\n      gap: 1rem;\n    }\n  }\n}\n',
    );
    expect(summary).toBeUndefined();
  });

  it('honours the indent option', async () => {
    expect((await processCss('a{b:c}', { ...format, indent: '4' })).output).toBe(
      'a {\n    b: c;\n}\n',
    );
    expect((await processCss('a{b:c}', { ...format, indent: 'tab' })).output).toBe(
      'a {\n\tb: c;\n}\n',
    );
  });

  it('gives nothing for blank input', async () => {
    expect((await processCss(' \n ', format)).output).toBe('');
  });

  it('normalises quotes and leading zeros, and keeps comments', async () => {
    expect((await processCss("/* note */a{opacity:.5;content:'x'}", format)).output).toBe(
      '/* note */\na {\n  opacity: 0.5;\n  content: "x";\n}\n',
    );
  });
});

describe('minify mode', () => {
  it('removes whitespace and ordinary comments and merges identical rules', async () => {
    const { output } = await processCss(
      '/* card */\n.a {\n  color: red;\n}\n\n.b {\n  color: red;\n}\n',
      minify,
    );
    expect(output).toBe('.a,.b{color:red}');
  });

  it('keeps rules apart when merging is off', async () => {
    const { output } = await processCss('.a{color:red} .b{color:red}', {
      ...minify,
      mergeRules: false,
    });
    expect(output).toBe('.a{color:red}.b{color:red}');
  });

  it('keeps /*! notices unless told not to', async () => {
    const source = '/*! (c) Example */\n.a { color: red }';
    expect((await processCss(source, minify)).output).toBe('/*! (c) Example */\n.a{color:red}');
    expect((await processCss(source, { ...minify, keepImportant: false })).output).toBe(
      '.a{color:red}',
    );
  });

  it('preserves strings, Unicode and old browser hacks', async () => {
    const { output } = await processCss(
      '.x { content: "  ✓ 日本 🎉  "; *zoom: 1; _height: 1px; }',
      minify,
    );
    expect(output).toBe('.x{content:"  ✓ 日本 🎉  ";*zoom:1;_height:1px}');
  });

  it('reports the savings', async () => {
    const { summary } = await processCss('.a {\n  color: red;\n}\n', minify);
    expect(summary).toBe('21 B down to 13 B: 38.1% smaller.');
  });

  it('says so when nothing could be saved', async () => {
    expect((await minifyCss('a{b:c}', minify)).summary).toBe(
      '6 B. This CSS is already as small as the minifier can make it.',
    );
  });

  it('reports a parse error instead of dropping the text', async () => {
    const error = await failure(processCss('.a { color: red }\n}', minify));
    expect(error.message).toBe('This CSS could not be read, so it was not minified.');
    expect(error.detail).toBe('Line 2, column 1: Selector is expected');
  });

  it('handles a large stylesheet', async () => {
    const rule = '.item-NUM {\n  margin: 0 auto;\n  padding: 4px 8px;\n}\n';
    const big = Array.from({ length: 5000 }, (_, i) => rule.replace('NUM', String(i))).join('');
    const { output } = await processCss(big, { ...minify, mergeRules: false });
    expect(output.startsWith('.item-0{margin:0 auto;padding:4px 8px}')).toBe(true);
    expect(output.length).toBeLessThan(big.length);
  });

  it('gives nothing for blank input', async () => {
    expect(await processCss('', minify)).toEqual({ output: '' });
  });
});

describe('savingsSummary', () => {
  it('rounds to one decimal and handles kilobytes', () => {
    expect(savingsSummary(3000, 1000)).toBe('2.93 KB down to 1000 B: 66.7% smaller.');
  });
});
