import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { formatScriptWithPrettier, formatWithPrettier } from './index';

async function failure(promise: Promise<unknown>): Promise<ToolError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

describe('formatWithPrettier, CSS', () => {
  it('puts one declaration per line and indents nested at-rules', async () => {
    expect(
      await formatWithPrettier('@media (min-width:1px){a{color:red;margin:0}}', 'css', {
        indent: 2,
      }),
    ).toBe('@media (min-width: 1px) {\n  a {\n    color: red;\n    margin: 0;\n  }\n}\n');
  });

  it('indents with four spaces or tabs', async () => {
    expect(await formatWithPrettier('a{color:red}', 'css', { indent: 4 })).toBe(
      'a {\n    color: red;\n}\n',
    );
    expect(await formatWithPrettier('a{color:red}', 'css', { indent: 'tab' })).toBe(
      'a {\n\tcolor: red;\n}\n',
    );
  });

  it('keeps strings and non-Latin text as written', async () => {
    expect(
      await formatWithPrettier('a::before{content:"  ✓ 日本 🎉  "}', 'css', { indent: 2 }),
    ).toBe('a::before {\n  content: "  ✓ 日本 🎉  ";\n}\n');
  });

  it('returns nothing for empty or blank input', async () => {
    expect(await formatWithPrettier('', 'css', { indent: 2 })).toBe('');
    expect(await formatWithPrettier('  \n\t ', 'css', { indent: 2 })).toBe('');
  });

  it('names the line and column of a syntax error', async () => {
    const error = await failure(
      formatWithPrettier('a {\n  color: red;\n}\n}', 'css', { indent: 2 }),
    );
    expect(error.message).toBe('This CSS could not be read, so it was not formatted.');
    expect(error.detail).toBe('Line 4, column 1: Unexpected }');
  });

  it('reports an unclosed block', async () => {
    const error = await failure(formatWithPrettier('a{color:red', 'css', { indent: 2 }));
    expect(error.detail).toBe('Line 1, column 1: Unclosed block');
  });
});

describe('formatWithPrettier, HTML', () => {
  it('indents elements and formats embedded CSS and JavaScript', async () => {
    const out = await formatWithPrettier(
      '<div><style>a{b:c}</style><script>let a=1</script></div>',
      'html',
      { indent: 2 },
    );
    expect(out).toBe(
      '<div>\n  <style>\n    a {\n      b: c;\n    }\n  </style>\n  <script>\n    let a = 1;\n  </script>\n</div>\n',
    );
  });

  it('puts each attribute on its own line when a tag is too long and that is asked for', async () => {
    const out = await formatWithPrettier(
      '<input type="text" name="email-address" placeholder="you@example.com" autocomplete="email" required>',
      'html',
      { indent: 2, singleAttributePerLine: true },
    );
    expect(out).toBe(
      '<input\n  type="text"\n  name="email-address"\n  placeholder="you@example.com"\n  autocomplete="email"\n  required\n/>\n',
    );
  });

  it('respects the line width', async () => {
    const tag = '<p class="lead" id="intro" title="Welcome">Hi</p>';
    expect(await formatWithPrettier(tag, 'html', { indent: 2, printWidth: 120 })).toBe(`${tag}\n`);
  });

  it('reports a stray closing tag with its position', async () => {
    const error = await failure(formatWithPrettier('<div></span>', 'html', { indent: 2 }));
    expect(error.message).toBe('This HTML could not be read, so it was not formatted.');
    expect(error.detail).toMatch(/^Line 1, column 6: Unexpected closing tag "span"/);
  });

  it('stops when aborted before formatting', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      formatWithPrettier('<p>x</p>', 'html', { indent: 2 }, controller.signal),
    ).rejects.toThrow();
  });
});

describe('formatScriptWithPrettier', () => {
  it('lays out cramped JavaScript in Prettier’s standard style', async () => {
    expect(
      await formatScriptWithPrettier(
        "const a={b:1,c:'x'};function f(x){return x*2}",
        'javascript',
        {
          indent: 2,
        },
      ),
    ).toBe('const a = { b: 1, c: "x" };\nfunction f(x) {\n  return x * 2;\n}\n');
  });

  it('reads JSX as JavaScript, and TSX as TypeScript', async () => {
    expect(
      await formatScriptWithPrettier('const el=<div className="a">{x}</div>', 'javascript', {
        indent: 2,
      }),
    ).toBe('const el = <div className="a">{x}</div>;\n');
    expect(
      await formatScriptWithPrettier(
        'const El=(p:{n:number})=><b>{p.n}</b>;interface A{b?:string}',
        'typescript',
        { indent: 2 },
      ),
    ).toBe('const El = (p: { n: number }) => <b>{p.n}</b>;\ninterface A {\n  b?: string;\n}\n');
  });

  it('applies every style option', async () => {
    expect(
      await formatScriptWithPrettier(
        'const o = {a: "x", b: [1, 2]}; list.map(v => v)',
        'javascript',
        {
          indent: 4,
          semicolons: false,
          singleQuote: true,
          trailingComma: 'none',
          arrowParens: false,
          bracketSpacing: false,
          printWidth: 20,
        },
      ),
    ).toBe("const o = {\n    a: 'x',\n    b: [1, 2]\n}\nlist.map(v => v)\n");
    expect(
      await formatScriptWithPrettier('f(aaaaaaaaaa, bbbbbbbbbb)', 'javascript', {
        indent: 'tab',
        printWidth: 10,
        trailingComma: 'es5',
      }),
    ).toBe('f(\n\taaaaaaaaaa,\n\tbbbbbbbbbb\n);\n');
  });

  it('keeps Unicode and gives nothing for blank input', async () => {
    expect(
      await formatScriptWithPrettier("let s='héllo 😀 世界'", 'javascript', { indent: 2 }),
    ).toBe('let s = "héllo 😀 世界";\n');
    expect(await formatScriptWithPrettier('  \n ', 'typescript', { indent: 2 })).toBe('');
  });

  it('reports a syntax error with its position, per language', async () => {
    const js = await failure(formatScriptWithPrettier('let x = ;', 'javascript', { indent: 2 }));
    expect(js.message).toBe('This JavaScript could not be read, so it was not formatted.');
    expect(js.detail).toMatch(/^Line 1, column 9: /);
    const ts = await failure(formatScriptWithPrettier('let x: = 1', 'typescript', { indent: 2 }));
    expect(ts.message).toBe('This TypeScript could not be read, so it was not formatted.');
    expect(ts.detail).toMatch(/^Line 1, column \d+: /);
  });

  it('rejects TypeScript-only syntax in JavaScript mode', async () => {
    await expect(
      formatScriptWithPrettier('let n: number = 1', 'javascript', { indent: 2 }),
    ).rejects.toThrow(/could not be read/);
  });
});
