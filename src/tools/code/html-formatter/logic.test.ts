import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { processHtml, savingsSummary } from './logic';
import { minifyHtml, tokenize } from './minify';
import type { Options } from './options';

const format: Options = {
  mode: 'format',
  indent: '2',
  width: '80',
  attributes: 'wrap',
  removeComments: true,
  minifyCss: true,
  minifyJs: false,
};
const minify: Options = { ...format, mode: 'minify' };
const plain = { removeComments: true, minifyCss: false, minifyJs: false };

async function min(html: string, options: Partial<typeof plain> = {}): Promise<string> {
  return (await minifyHtml(html, { ...plain, ...options })).output;
}

describe('format mode', () => {
  it('indents nested elements', async () => {
    const { output } = await processHtml('<ul><li>One</li><li>Two</li></ul>', format);
    expect(output).toBe('<ul>\n  <li>One</li>\n  <li>Two</li>\n</ul>\n');
  });

  it('uses the chosen indent and puts one attribute per line when a tag wraps', async () => {
    const { output } = await processHtml(
      '<div><input type="email" id="email-address" name="email" autocomplete="email" placeholder="you@example.com" required></div>',
      { ...format, indent: '4', attributes: 'each' },
    );
    expect(output).toBe(
      '<div>\n    <input\n        type="email"\n        id="email-address"\n        name="email"\n        autocomplete="email"\n        placeholder="you@example.com"\n        required\n    />\n</div>\n',
    );
  });

  it('keeps a tag on one line when the width allows', async () => {
    const tag = '<a class="button button--primary" href="/checkout" title="Checkout">Pay now</a>';
    expect((await processHtml(tag, { ...format, width: '120' })).output).toBe(`${tag}\n`);
  });

  it('reports a stray closing tag', async () => {
    await expect(processHtml('<div></span>', format)).rejects.toBeInstanceOf(ToolError);
  });

  it('gives nothing for blank input', async () => {
    expect(await processHtml(' \n', format)).toEqual({ output: '', warnings: [] });
  });
});

describe('minify mode', () => {
  it('removes comments and whitespace between blocks, and reports savings', async () => {
    const result = await processHtml(
      '<div>\n  <!-- note -->\n  <p>Hello   <b>big</b>\n  world</p>\n</div>\n',
      minify,
    );
    expect(result.output).toBe('<div><p>Hello <b>big</b> world</p></div>');
    expect(result.summary).toMatch(/^65 B down to 40 B: 38\.5% smaller\.$/);
  });

  it('keeps one space between inline elements', async () => {
    expect(await min('<p>\n  <a href="#">a</a>\n  <span>b</span>\n</p>')).toBe(
      '<p><a href="#">a</a> <span>b</span></p>',
    );
    expect(await min('<label>Name</label>  <input>  <button>Go</button>')).toBe(
      '<label>Name</label> <input> <button>Go</button>',
    );
  });

  it('keeps pre and textarea content exactly', async () => {
    const pre = '<pre>\n  a   b\n\t<b> c </b>\n</pre>';
    expect(await min(`<div>\n${pre}\n</div>`)).toBe(`<div>${pre}</div>`);
    const area = '<textarea>  line one\n\n  line two  </textarea>';
    expect(await min(`<form> ${area} </form>`)).toBe(`<form>${area}</form>`);
  });

  it('keeps comments when asked, and conditional comments always', async () => {
    expect(await min('<p>a <!-- b --> c</p>', { removeComments: false })).toBe(
      '<p>a <!-- b --> c</p>',
    );
    const conditional = '<!--[if IE]><p>Old browser</p><![endif]-->';
    expect(await min(`<body>\n${conditional}\n</body>`)).toBe(`<body>${conditional}</body>`);
  });

  it('joins the text on either side of a removed comment', async () => {
    expect(await min('<p>a<!-- x -->b  <!-- y -->  c</p>')).toBe('<p>ab c</p>');
  });

  it('leaves attributes, their quotes and their case alone', async () => {
    expect(
      await min(
        '<svg viewBox="0 0 10 10"  data-x=\'{"a": 1}\'  hidden>\n <foreignObject width=10></foreignObject></svg>',
      ),
    ).toBe(
      '<svg viewBox="0 0 10 10" data-x=\'{"a": 1}\' hidden><foreignObject width=10></foreignObject></svg>',
    );
  });

  it('keeps a no-break space, Unicode and entities', async () => {
    expect(await min('<p>  Grüße&nbsp;🎉   日本語 </p>')).toBe('<p>  Grüße&nbsp;🎉 日本語</p>');
  });

  it('keeps the doctype and collapses its spacing', async () => {
    expect(await min('<!DOCTYPE   html>\n<html>\n<body>x</body>\n</html>')).toBe(
      '<!DOCTYPE html><html><body>x</body></html>',
    );
  });

  it('minifies inline CSS in style blocks and style attributes', async () => {
    expect(
      await min(
        '<style>\n  a { color : red ; }\n</style><p style="margin: 0px ; color: red">x</p>',
        {
          minifyCss: true,
        },
      ),
    ).toBe('<style>a{color:red}</style><p style="margin:0;color:red">x</p>');
  });

  it('keeps a style block it cannot read, and says so', async () => {
    const result = await minifyHtml('<p>x</p>\n<style>a{{{ ;</style>', {
      ...plain,
      minifyCss: true,
    });
    expect(result.output).toBe('<p>x</p><style>a{{{ ;</style>');
    expect(result.warnings).toEqual([
      'The <style> block on line 2 has CSS that could not be read, so it was left as written.',
    ]);
  });

  it('leaves scripts alone unless JavaScript minifying is on', async () => {
    const script = '<script>\n  const total = 1 + 2;\n  console.log(total);\n</script>';
    expect(await min(script)).toBe(script);
    expect(await min(script, { minifyJs: true })).toBe(
      '<script>const total=3;console.log(3);</script>',
    );
  });

  it('does not touch JSON, templates or other script types', async () => {
    const json = '<script type="application/ld+json">\n { "a": 1 }\n</script>';
    expect(await min(json, { minifyJs: true })).toBe(json);
  });

  it('keeps a script it cannot parse, and says so', async () => {
    const result = await minifyHtml('<script>let = ;</script>', { ...plain, minifyJs: true });
    expect(result.output).toBe('<script>let = ;</script>');
    expect(result.warnings[0]).toMatch(/line 1 has JavaScript that could not be read/);
  });

  it('keeps </script> inside a string from closing the block', async () => {
    const output = await min('<script>var s = "<\\/script>";</script>', { minifyJs: true });
    expect(output).toBe('<script>var s="<\\/script>";</script>');
  });

  it('treats a lone < and unfinished tags as text', async () => {
    expect(await min('<p>1 < 2   and 3 > 2</p>')).toBe('<p>1 < 2 and 3 > 2</p>');
    expect(await min('<p>broken <a href="x')).toBe('<p>broken <a href="x');
  });

  it('keeps an unterminated comment as it is, without losing content', async () => {
    expect(await min('<p>x</p><!-- open')).toBe('<p>x</p>');
    expect(await min('<p>x</p><!-- open', { removeComments: false })).toBe('<p>x</p><!-- open');
  });

  it('handles a large document quickly', async () => {
    const row = '<tr>\n  <td> cell </td>\n  <td> <a href="#"> link </a> </td>\n</tr>\n';
    const html = `<table>\n${row.repeat(20000)}</table>`;
    const started = Date.now();
    const output = await min(html);
    expect(Date.now() - started).toBeLessThan(3000);
    expect(output.startsWith('<table><tr><td>cell</td><td><a href="#"> link </a></td></tr>')).toBe(
      true,
    );
  });

  it('finds end tags after text whose lower case is longer', async () => {
    expect(await min('<p>İİ</p>\n<SCRIPT>if (a<b) x()</SCRIPT>\n<p>z</p>')).toBe(
      '<p>İİ</p><SCRIPT>if (a<b) x()</SCRIPT><p>z</p>',
    );
  });

  it('copes with thousands of style and script blocks', async () => {
    const html = '<style>a { color: red }</style>\n<script>x()</script>\n'.repeat(5000);
    const started = Date.now();
    const output = await min(html, { minifyCss: true });
    expect(Date.now() - started).toBeLessThan(3000);
    expect(output.startsWith('<style>a{color:red}</style><script>x()</script><style>')).toBe(true);
  });

  it('keeps the space between words around a script or style inside text', async () => {
    expect(await min('<p>Year <script>w(1)</script> Co</p>')).toBe(
      '<p>Year <script>w(1)</script> Co</p>',
    );
    expect(await min('<p>a <style>b{}</style> c</p>')).toBe('<p>a <style>b{}</style> c</p>');
    expect(await min('<div>\n<script>x()</script>\n</div>')).toBe(
      '<div><script>x()</script></div>',
    );
  });

  it('keeps the space before and after an SVG tspan', async () => {
    expect(await min('<svg><text>a <tspan>b</tspan> c</text></svg>')).toBe(
      '<svg><text>a <tspan>b</tspan> c</text></svg>',
    );
  });

  it('ends an abruptly closed empty comment where browsers do', async () => {
    expect(await min('<p>a<!-->b</p>')).toBe('<p>ab</p>');
    expect(await min('<p>a<!--->b</p>')).toBe('<p>ab</p>');
  });

  it('gives nothing for blank input', async () => {
    expect(await processHtml('', minify)).toEqual({ output: '', warnings: [] });
  });
});

describe('tokenize', () => {
  it('treats the contents of script and style as raw text', () => {
    expect(tokenize('<script>if (a < b) {}</script>').map((t) => t.kind)).toEqual([
      'open',
      'raw',
      'close',
    ]);
  });
});

describe('savingsSummary', () => {
  it('describes a saving and the absence of one', () => {
    expect(savingsSummary(2048, 1024)).toBe('2 KB down to 1 KB: 50% smaller.');
    expect(savingsSummary(10, 10)).toBe(
      '10 B. This HTML is already as small as the minifier can make it.',
    );
  });
});
