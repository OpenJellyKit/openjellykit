import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { isToolError, type ToolError } from '@/lib/errors';
import { convertTypeScript, lineColumnAt } from './logic';
import type { Options } from './options';
import { s } from './strings';

const defaults: Options = {
  jsx: 'none',
  importSource: 'react',
  pragma: 'React.createElement',
  fragmentPragma: 'React.Fragment',
  modules: 'esm',
  keepUnusedImports: false,
  layout: 'keep',
};

const run = (source: string, options: Partial<Options> = {}) =>
  convertTypeScript(source, { ...defaults, ...options });
const js = async (source: string, options: Partial<Options> = {}) =>
  (await run(source, options)).output;

async function failure(source: string, options: Partial<Options> = {}): Promise<ToolError> {
  try {
    await run(source, options);
  } catch (error) {
    if (isToolError(error)) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

describe('types are removed', () => {
  it('removes annotations, interfaces, aliases, generics, assertions and modifiers', async () => {
    const source = [
      'interface A { x: number }',
      'type B = A | string;',
      'const f = <T,>(x: T): T => x;',
      'let v = <string>foo, w = bar as unknown as number, z = baz!;',
      'function g(this: Window, a?: number, ...rest: string[]): asserts a {}',
      'abstract class Q<T extends object = {}> implements A { abstract m(): void; private x?: T; static readonly y = 1; override n(): void {} }',
      'const o = { a: 1 } satisfies Record<string, number>;',
    ].join('\n');
    expect(await js(source)).toBe(
      [
        '',
        '',
        'const f = (x) => x;',
        'let v = foo, w = bar , z = baz;',
        'function g( a, ...rest) {}',
        ' class Q {   x; static  y = 1;  n() {} }',
        'const o = { a: 1 } ;',
      ].join('\n'),
    );
  });

  it('removes overload signatures and declare statements', async () => {
    expect(
      await js(
        'function over(a: string): string;\nfunction over(a: any) { return a }\ndeclare const g: number;\ndeclare global { interface Window { x: 1 } }',
      ),
    ).toBe('\nfunction over(a) { return a }\n\n');
  });

  it('compiles an enum to an object with a reverse mapping for numbers', async () => {
    const output = await js('enum Color { Red, Green = 5, Blue }\nconst c = Color.Blue;');
    expect(output).toContain('var Color; (function (Color) {');
    // Running the generated code (in a separate Node context, in this test only) proves the
    // values: Red 0, Green 5, Blue 6, and the reverse lookups.
    const color: unknown = runInNewContext(`${output}\nJSON.stringify(Color);`);
    expect(JSON.parse(String(color))).toEqual({
      0: 'Red',
      5: 'Green',
      6: 'Blue',
      Red: 0,
      Green: 5,
      Blue: 6,
    });
  });

  it('turns a const enum into an ordinary enum and says so', async () => {
    const result = await run("const enum K { A = 'a' }\nlet k = K.A;");
    expect(result.output).toBe(
      'var K; (function (K) { const A = \'a\'; K["A"] = A; })(K || (K = {}));\nlet k = K.A;',
    );
    expect(result.notes).toEqual([s.constEnums]);
  });

  it('compiles parameter properties into assignments', async () => {
    expect(
      await js('class P { constructor(private readonly a: number, public b?: string) {} }'),
    ).toBe('class P { constructor(  a,  b) {;this.a = a;this.b = b;} }');
  });

  it('keeps decorators as written and says so', async () => {
    const result = await run('@dec class C { @prop() x: number = 1; declare z: number }');
    expect(result.output).toBe('@dec class C { @prop() x = 1;  }');
    expect(result.notes).toEqual([s.decoratorsKept]);
  });

  it('removes type-only imports and exports', async () => {
    const source =
      "import type { A } from './a';\nimport { B, type C } from './b';\nimport { D } from './d';\nexport type { A };\nconst x: B = 1;\nexport { D };";
    expect(await js(source)).toBe("\n\nimport { D } from './d';\n;\nconst x = 1;\nexport { D };");
  });

  it('keeps imports used only as types when asked', async () => {
    expect(await js("import { B } from './b';\nlet x: B;", { keepUnusedImports: true })).toBe(
      "import { B } from './b';\nlet x;",
    );
    expect(await js("import { B } from './b';\nlet x: B;")).toBe('\nlet x;');
  });

  it('leaves newer syntax exactly as written', async () => {
    const source =
      'class A { x = 1; #p = 2; static { } }\nconst v = a?.b ?? 1_000;\ntry {} catch {}\nlet r = /(?<y>\\d{4})/v;\nawait using h = open();';
    expect(await js(source)).toBe(source);
  });

  it('gives empty output, with a note, when only types remain', async () => {
    const result = await run('export interface User { id: string }\nexport type Id = string;');
    expect(result).toEqual({ output: '', notes: [s.onlyTypes] });
  });

  it('gives empty output for empty input', async () => {
    expect(await run('')).toEqual({ output: '', notes: [] });
    expect(await run('  \n\t')).toEqual({ output: '', notes: [] });
  });

  it('keeps Unicode identifiers, strings and emoji', async () => {
    expect(await js("const café: string = 'naïve 😀 日本';\nlet π: number = 3.14;")).toBe(
      "const café = 'naïve 😀 日本';\nlet π = 3.14;",
    );
  });

  it('handles a large file', async () => {
    const block = 'export function add(a: number, b: number): number { return a + b; }\n';
    const output = await js(block.repeat(20_000));
    expect(output.split('\n')[19_999]).toBe('export function add(a, b) { return a + b; }');
  });
});

describe('namespaces', () => {
  it('removes namespaces that hold only types, and declared ones', async () => {
    expect(
      await js(
        'namespace T { export interface X {} export type Y = number }\ndeclare namespace D { const y: number; namespace E { let z: string } }\nconst a = 1;',
      ),
    ).toBe('\n\nconst a = 1;');
  });

  it('refuses a namespace that holds values, naming where it is', async () => {
    const error = await failure('const a = 1;\nexport namespace NS { export const x = 1; }');
    expect(error.message).toBe(s.namespaceWithValues(2, 8));
    expect(error.detail).toBe(s.namespaceDetail);
  });

  it('refuses a value hidden in a nested or dotted namespace', async () => {
    expect((await failure('namespace A { namespace B { export const x = 1 } }')).message).toBe(
      s.namespaceWithValues(1, 15),
    );
    expect((await failure('namespace A.B { export function f() {} }')).message).toBe(
      s.namespaceWithValues(1, 1),
    );
    expect((await failure('module Legacy { export class C {} }')).message).toBe(
      s.namespaceWithValues(1, 1),
    );
  });

  it('removes namespaces inside declare global and declare module blocks', async () => {
    expect(
      await js(
        "declare global { namespace App { const version: string } }\ndeclare module 'lib' { namespace N { let x: number; function f(): void } }\nexport const a = 1;",
      ),
    ).toBe('\n\nexport const a = 1;');
    expect(
      (await failure("declare module 'lib' {}\nnamespace V { export const x = 1 }")).message,
    ).toBe(s.namespaceWithValues(2, 1));
  });

  it('removes a namespace declared with export declare, and its nested namespaces', async () => {
    expect(
      await js('export declare namespace X { const y: number; namespace Z { let q: 1 } }'),
    ).toBe('');
  });

  it('refuses a namespace holding an enum or an import alias', async () => {
    expect((await failure('namespace T { export enum E { A } }')).message).toBe(
      s.namespaceWithValues(1, 1),
    );
    expect((await failure('namespace T { export import A = B.C; }')).message).toBe(
      s.namespaceWithValues(1, 1),
    );
  });

  it('does not mistake a variable called namespace for one', async () => {
    expect(await js('const namespace = 1;\nlet module = { namespace };')).toBe(
      'const namespace = 1;\nlet module = { namespace };',
    );
  });
});

describe('JSX', () => {
  const component = 'const el = <div className="a">{x}</div>;\nconst f = <></>;';

  it('keeps JSX when asked', async () => {
    expect(await js('const el = <div>{x as number}</div>;', { jsx: 'preserve' })).toBe(
      'const el = <div>{x }</div>;',
    );
  });

  it('compiles to the automatic runtime', async () => {
    expect(await js(component, { jsx: 'automatic' })).toBe(
      'import {jsx as _jsx, Fragment as _Fragment} from "react/jsx-runtime";const el = _jsx(\'div\', { className: "a", children: x});\nconst f = _jsx(_Fragment, {});',
    );
    expect(await js(component, { jsx: 'automatic', importSource: 'preact' })).toContain(
      'from "preact/jsx-runtime"',
    );
  });

  it('compiles to createElement calls with the chosen names', async () => {
    expect(await js(component, { jsx: 'classic' })).toBe(
      'const el = React.createElement(\'div\', { className: "a",}, x);\nconst f = React.createElement(React.Fragment, null);',
    );
    expect(await js(component, { jsx: 'classic', pragma: 'h', fragmentPragma: 'Fragment' })).toBe(
      'const el = h(\'div\', { className: "a",}, x);\nconst f = h(Fragment, null);',
    );
  });

  it('refuses names that are not identifiers or packages', async () => {
    expect((await failure(component, { jsx: 'classic', pragma: 'alert(1)' })).message).toBe(
      s.badPragma('alert(1)'),
    );
    expect((await failure(component, { jsx: 'automatic', importSource: 'a b' })).message).toBe(
      s.badImportSource,
    );
  });

  it('suggests a JSX option when JSX is met with JSX off', async () => {
    const error = await failure('const el = <div>hi</div>;');
    expect(error.message).toBe(s.syntaxError);
    expect(error.detail).toContain(s.hintJsx);
  });

  it('explains that <Type>value is JSX in a TSX file', async () => {
    const error = await failure('let v = <string>foo;', { jsx: 'preserve' });
    expect(error.detail).toContain(s.hintTypeAssertion);
  });

  it('looks for that hint quickly in a large file', async () => {
    // Many "<a>x" with one "</a>" at the very end once made the hint search quadratic.
    const source = `${'const t = "<a>x";\n'.repeat(60_000)}let = ;\n"</a>"`;
    const started = performance.now();
    const error = await failure(source, { jsx: 'preserve' });
    expect(error.detail).toBe(s.atLineColumn(60_001, 5, 'Unexpected token'));
    expect(performance.now() - started).toBeLessThan(5_000);
  }, 60_000);
});

describe('modules', () => {
  it('converts ES modules to CommonJS', async () => {
    const output = await js("import x from 'y';\nexport default x;\nexport const z: number = 1;", {
      modules: 'commonjs',
    });
    expect(output).toContain("var _y = require('y');");
    expect(output).toContain('exports. default = _y2.default;');
    expect(output).toContain('const z = 1; exports.z = z;');
  });

  it('turns import = require and export = into CommonJS', async () => {
    expect(await js('import fs = require("fs");\nexport = fs;')).toBe(
      'const fs = require("fs");\nmodule.exports = fs;',
    );
  });
});

describe('reformatting', () => {
  it('lays the result out again and follows the source quote style', async () => {
    const output = await js(
      "import type { A } from './a';\nclass P { constructor(private a: number) {} }\nconst s: string = 'x';",
      { layout: 'reformat' },
    );
    expect(output).toBe("class P {\n  constructor(a) {\n    this.a = a;\n  }\n}\nconst s = 'x';\n");
  });

  it('reformats decorators and JSX', async () => {
    expect(await js('@dec class C {}', { layout: 'reformat' })).toBe('@dec\nclass C {}\n');
    expect(await js('const e = <a   b="c"/>;', { layout: 'reformat', jsx: 'preserve' })).toBe(
      'const e = <a b="c" />;\n',
    );
  });
});

describe('syntax errors', () => {
  it('reports the line and column', async () => {
    const error = await failure('let a = 1;\nlet x: number = ;');
    expect(error.message).toBe(s.syntaxError);
    expect(error.detail).toBe(s.atLineColumn(2, 17, 'Unexpected token'));
  });

  it('counts an emoji as one column', async () => {
    const error = await failure('const e = "😀"; let x: = 1');
    expect(error.detail).toBe(s.atLineColumn(1, 23, 'Unexpected token'));
  });

  it('explains parameter decorators', async () => {
    const error = await failure('class S { constructor(@Inject(A) private a: A) {} }');
    expect(error.detail).toBe(
      `${s.atLineColumn(1, 23, 'Unexpected token')} ${s.hintParameterDecorator}`,
    );
  });

  it('survives hostile input', async () => {
    expect((await failure('('.repeat(50_000))).message).toBe(s.syntaxError);
    expect(await js('const __proto__: number = 1; ({ __proto__: null });')).toBe(
      'const __proto__ = 1; ({ __proto__: null });',
    );
  });
});

describe('lineColumnAt', () => {
  it('is 1-based and counts characters', () => {
    expect(lineColumnAt('ab\ncd', 0)).toEqual({ line: 1, column: 1 });
    expect(lineColumnAt('ab\ncd', 4)).toEqual({ line: 2, column: 2 });
    expect(lineColumnAt('😀x', 2)).toEqual({ line: 1, column: 2 });
  });
});
