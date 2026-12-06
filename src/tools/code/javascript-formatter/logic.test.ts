import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { formatScript, scriptOptions } from './logic';
import type { Options } from './options';

const defaults: Options = {
  language: 'javascript',
  indent: '2',
  printWidth: '80',
  quotes: 'double',
  trailingComma: 'all',
  semicolons: true,
  arrowParens: true,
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

describe('scriptOptions', () => {
  it('maps every field onto the engine', () => {
    expect(scriptOptions(defaults)).toEqual({
      indent: 2,
      printWidth: 80,
      singleQuote: false,
      trailingComma: 'all',
      semicolons: true,
      arrowParens: true,
    });
    expect(
      scriptOptions({
        ...defaults,
        indent: 'tab',
        printWidth: '120',
        quotes: 'single',
        trailingComma: 'none',
        semicolons: false,
        arrowParens: false,
      }),
    ).toEqual({
      indent: 'tab',
      printWidth: 120,
      singleQuote: true,
      trailingComma: 'none',
      semicolons: false,
      arrowParens: false,
    });
    expect(scriptOptions({ ...defaults, indent: '4' }).indent).toBe(4);
  });
});

describe('formatScript', () => {
  it('formats JavaScript with JSX', async () => {
    expect(await formatScript('const a=<p className="x">{n}</p>;f(a,b)', defaults)).toBe(
      'const a = <p className="x">{n}</p>;\nf(a, b);\n',
    );
  });

  it('formats TypeScript when asked, and refuses it as JavaScript', async () => {
    const source = 'type P={id:number;name?:string};const f=(p:P):string=>p.name??"anon"';
    expect(await formatScript(source, { ...defaults, language: 'typescript' })).toBe(
      'type P = { id: number; name?: string };\nconst f = (p: P): string => p.name ?? "anon";\n',
    );
    const error = await failure(formatScript(source, defaults));
    expect(error.message).toBe('This JavaScript could not be read, so it was not formatted.');
    expect(error.detail).toMatch(/^Line 1, column \d+: /);
  });

  it('applies quotes, semicolons, commas and arrow parentheses', async () => {
    expect(
      await formatScript('const o={a:"x",b:[1,2]};xs.map(x=>x)', {
        ...defaults,
        quotes: 'single',
        semicolons: false,
        arrowParens: false,
        printWidth: '80',
      }),
    ).toBe("const o = { a: 'x', b: [1, 2] }\nxs.map(x => x)\n");
  });

  it('keeps comments, Unicode and string contents exactly', async () => {
    expect(await formatScript("// ünïcode ✓\nlet s='a  b 😀'", defaults)).toBe(
      '// ünïcode ✓\nlet s = "a  b 😀";\n',
    );
  });

  it('handles empty input and a large file', async () => {
    expect(await formatScript('', defaults)).toBe('');
    const big = 'const v=[1,2,3];\n'.repeat(5000);
    const out = await formatScript(big, defaults);
    expect(out.split('\n').length).toBe(5001);
  });
});
