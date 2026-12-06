import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { MAP_NAME, minifyJavaScript, savingsSummary, terserOptions } from './logic';
import type { Options } from './options';

const defaults: Options = {
  compress: true,
  mangle: true,
  topLevel: false,
  module: false,
  dropConsole: false,
  comments: 'licence',
  sourceMap: 'none',
};

async function failure(promise: Promise<unknown>): Promise<ToolError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

/** Runs code and returns what it hands to report(), to prove behaviour is kept. */
function run(source: string): unknown {
  let seen: unknown;
  // Test-only: runs our own fixture, in a separate context, before and after minifying.
  runInNewContext(source, {
    Math,
    report: (value: unknown) => {
      seen = value;
    },
  });
  return seen;
}

const program = `
function total(prices, taxRate) {
  var subtotal = 0;
  for (var index = 0; index < prices.length; index++) {
    subtotal += prices[index];
  }
  var withTax = subtotal * (1 + taxRate);
  return Math.round(withTax * 100) / 100;
}
report(total([9.99, 5, 20.01], 0.2));
`;

describe('minifyJavaScript', () => {
  it('shrinks code without changing what it does', async () => {
    const { output, summary } = await minifyJavaScript(program, defaults);
    expect(output.length).toBeLessThan(program.length * 0.6);
    expect(output).not.toContain('subtotal');
    expect(run(output)).toBe(run(program));
    expect(run(output)).toBe(42);
    expect(summary).toMatch(/smaller\.$/);
  });

  it('keeps names when mangling is off, and the shape when compressing is off', async () => {
    const plain = await minifyJavaScript(program, { ...defaults, compress: false, mangle: false });
    expect(plain.output).toContain('subtotal');
    expect(plain.output).toContain('for(var index=0;index<prices.length;index++)');
    expect(run(plain.output)).toBe(42);
  });

  it('shortens and removes top-level names only when asked', async () => {
    const source = 'function helper(a){return a*2}function unused(){}report(helper(21));';
    const kept = await minifyJavaScript(source, defaults);
    expect(kept.output).toContain('function helper(');
    const top = await minifyJavaScript(source, { ...defaults, topLevel: true });
    expect(top.output).not.toContain('helper');
    expect(top.output).not.toContain('unused');
    expect(run(top.output)).toBe(42);
  });

  it('removes console calls only when asked', async () => {
    const source = 'console.log("hi");report(1);';
    expect((await minifyJavaScript(source, defaults)).output).toContain('console.log');
    expect((await minifyJavaScript(source, { ...defaults, dropConsole: true })).output).toBe(
      'report(1);',
    );
  });

  it('keeps licence comments, all comments or none', async () => {
    const source = '/*! MIT licence */\n// a note\n/* @preserve keep */\nreport(1);';
    const licence = (await minifyJavaScript(source, defaults)).output;
    expect(licence).toContain('/*! MIT licence */');
    expect(licence).toContain('@preserve keep');
    expect(licence).not.toContain('a note');
    expect((await minifyJavaScript(source, { ...defaults, comments: 'all' })).output).toContain(
      '// a note',
    );
    expect((await minifyJavaScript(source, { ...defaults, comments: 'none' })).output).toBe(
      'report(1);',
    );
  });

  it('reads ES modules', async () => {
    const source = 'import { a } from "./a.js";\nexport const doubled = a * 2;';
    const { output } = await minifyJavaScript(source, { ...defaults, module: true });
    expect(output).toBe('import{a as o}from"./a.js";export const doubled=2*o;');
  });

  it('appends an inline source map that points back to the original', async () => {
    const { output } = await minifyJavaScript(program, { ...defaults, sourceMap: 'inline' });
    const match = /\/\/# sourceMappingURL=data:application\/json;charset=utf-8;base64,(\S+)$/.exec(
      output,
    );
    expect(match).not.toBeNull();
    const map = JSON.parse(Buffer.from(match?.[1] ?? '', 'base64').toString('utf8')) as {
      version: number;
      sources: string[];
      sourcesContent: string[];
    };
    expect(map.version).toBe(3);
    expect(map.sources).toEqual(['script.js']);
    expect(map.sourcesContent).toEqual([program]);
  });

  it('shows the map itself in map-file mode, with a note on where it goes', async () => {
    const result = await minifyJavaScript(program, { ...defaults, sourceMap: 'file' });
    const map = JSON.parse(result.output) as { version: number; file: string; mappings: string };
    expect(map.version).toBe(3);
    expect(map.file).toBe('script.min.js');
    expect(map.mappings.length).toBeGreaterThan(0);
    expect(result.note).toContain(MAP_NAME);
  });

  it('keeps Unicode identifiers and strings intact', async () => {
    const source = 'var café = "naïve 😀 世界"; report(café);';
    const { output } = await minifyJavaScript(source, defaults);
    expect(run(output)).toBe('naïve 😀 世界');
  });

  it('reports a syntax error with a 1-based line and column', async () => {
    const error = await failure(minifyJavaScript('let ok = 1;\nlet x = ;', defaults));
    expect(error.message).toBe('This JavaScript could not be read, so it was not minified.');
    expect(error.detail).toBe('Line 2, column 9: Unexpected token: punc (;)');
  });

  it('gives nothing for blank input and copes with a large file', async () => {
    expect(await minifyJavaScript('  \n', defaults)).toEqual({ output: '' });
    const big = program.repeat(2000);
    const { output } = await minifyJavaScript(big, defaults);
    expect(output.length).toBeLessThan(big.length * 0.6);
  });
});

describe('terserOptions', () => {
  it('turns compression and mangling fully off', () => {
    expect(terserOptions({ ...defaults, compress: false, mangle: false })).toMatchObject({
      compress: false,
      mangle: false,
    });
  });
});

describe('savingsSummary', () => {
  it('reports the saving, or that there was none', () => {
    expect(savingsSummary(2048, 512)).toBe('2 KB down to 512 B: 75% smaller.');
    expect(savingsSummary(10, 10)).toBe(
      '10 B. This code is already as small as the minifier can make it.',
    );
  });
});
