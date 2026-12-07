import { describe, expect, it } from 'vitest';
import { formatScriptWithPrettier } from '@/engines/prettier-format';
import { ToolError } from '@/lib/errors';
import { MAX_DEPTH, decodeEntities, htmlToJsx, styleObject, type Options } from './logic';
import { s } from './strings';

const defaults: Options = {
  wrap: 'none',
  componentName: 'MyComponent',
  keepComments: true,
  uncontrolled: true,
};

const jsx = (html: string, options: Partial<Options> = {}) =>
  htmlToJsx(html, { ...defaults, ...options }).output;

/** Proves the output is valid JSX by having a real parser read it. */
async function parses(code: string): Promise<void> {
  await formatScriptWithPrettier(`const x = (\n${code}\n);`, 'javascript', { indent: 2 });
}

function failure(run: () => unknown): ToolError {
  try {
    run();
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

describe('attributes', () => {
  it('renames class and for, camel-cases the rest, keeps data- and aria-', () => {
    expect(
      jsx(
        '<label class="a" for="e" tabindex="1" data-test-id="x" aria-label="L" accept-charset="utf-8">x</label>',
      ),
    ).toBe(
      '<label className="a" htmlFor="e" tabIndex="1" data-test-id="x" aria-label="L" acceptCharset="utf-8">\n  x\n</label>\n',
    );
  });

  it('camel-cases SVG attributes and keeps their case-sensitive names', () => {
    expect(
      jsx(
        '<svg viewBox="0 0 1 1"><path stroke-width="2" xlink:href="#a" fill-rule="evenodd"/></svg>',
      ),
    ).toBe(
      '<svg viewBox="0 0 1 1"><path strokeWidth="2" xlinkHref="#a" fillRule="evenodd" /></svg>\n',
    );
  });

  it('keeps boolean attributes bare and quotes values safely', () => {
    expect(jsx(`<input disabled required title='say "hi"'>`)).toBe(
      `<input disabled required title='say "hi"' />\n`,
    );
    expect(jsx(`<a title="it's &quot;x&quot;" data-x='a"b&apos;c'>t</a>`)).toBe(
      `<a title="it's &quot;x&quot;" data-x='a"b&apos;c'>t</a>\n`,
    );
    expect(jsx(`<a data-x=a"b'c&amp;>t</a>`)).toBe(`<a data-x={'a"b\\'c&'}>t</a>\n`);
  });

  it('turns value and checked into defaults on form fields only when asked', () => {
    expect(
      jsx('<input type="checkbox" checked><input value="v"><button value="b">B</button>'),
    ).toBe(
      '<>\n  <input type="checkbox" defaultChecked /><input defaultValue="v" /><button value="b">B</button>\n</>\n',
    );
    expect(jsx('<input value="v" checked>', { uncontrolled: false })).toBe(
      '<input value="v" checked />\n',
    );
  });

  it('removes inline event handlers and reports them', () => {
    const result = htmlToJsx(
      '<button onclick="go()" onClick="again()">Go</button><img onload="x()" src="a.png">',
      defaults,
    );
    expect(result.output).toBe('<>\n  <button>Go</button><img src="a.png" />\n</>\n');
    expect(result.removedHandlers).toEqual(['onclick', 'onload']);
  });

  it('removes and reports attribute names JSX cannot hold, such as template bindings', async () => {
    const result = htmlToJsx(
      '<button @click="go" :class="c" (tap)="t()" [value]="v" #ref x-on:click="z" type="button">Go</button>',
      defaults,
    );
    expect(result.output).toBe('<button xOnClick="z" type="button">Go</button>\n');
    expect(result.removedAttributes).toEqual(['@click', ':class', '(tap)', '[value]', '#ref']);
    await expect(parses(result.output)).resolves.toBeUndefined();
  });
});

describe('style attribute', () => {
  it('becomes an object with camel-cased keys', () => {
    expect(styleObject('color: red; font-size: 12px;')).toBe(
      "{{ color: 'red', fontSize: '12px' }}",
    );
  });

  it('handles vendor prefixes, custom properties and semicolons inside values', () => {
    expect(
      styleObject(
        '-webkit-transition: all 1s; -ms-transform: none; --brand: #0b7c78; background: url("data:image/png;base64,AA==")',
      ),
    ).toBe(
      `{{ WebkitTransition: 'all 1s', msTransform: 'none', '--brand': '#0b7c78', background: 'url("data:image/png;base64,AA==")' }}`,
    );
  });

  it('decodes entities and escapes quotes, and drops an empty style', () => {
    expect(styleObject("font-family: &quot;Noto Sans&quot;, 'Inter'")).toBe(
      `{{ fontFamily: '"Noto Sans", \\'Inter\\'' }}`,
    );
    expect(styleObject(' ; ')).toBeNull();
    expect(jsx('<p style="">x</p>')).toBe('<p>x</p>\n');
  });
});

describe('structure and text', () => {
  it('self-closes void and empty elements', () => {
    expect(jsx('<div><br><hr><img src="a.png" alt=""><span></span></div>')).toBe(
      '<div>\n  <br />\n  <hr />\n  <img src="a.png" alt="" /><span />\n</div>\n',
    );
  });

  it('keeps the spaces around inline elements and drops indentation between blocks', () => {
    expect(jsx('<div>\n  <p>Hello <b>big</b>\n  world</p>\n  <p>Two</p>\n</div>')).toBe(
      '<div>\n  <p>Hello <b>big</b> world</p>\n  <p>Two</p>\n</div>\n',
    );
  });

  it('escapes braces and angle brackets in text, and keeps entities', () => {
    expect(jsx('<code>if (a > b) { x() } &amp; 1 < 2</code>')).toBe(
      '<code>if (a &gt; b) &#123; x() &#125; &amp; 1 &lt; 2</code>\n',
    );
  });

  it('wraps several top-level nodes in a fragment', () => {
    expect(jsx('<h1>A</h1>\n<p>B</p>')).toBe('<>\n  <h1>A</h1>\n  <p>B</p>\n</>\n');
    expect(jsx('just text')).toBe('<>\n  just text\n</>\n');
  });

  it('turns comments into JSX comments, or drops them', () => {
    expect(jsx('<div><!-- note */ here --><p>x</p></div>')).toBe(
      '<div>\n  {/* note * / here */}\n  <p>x</p>\n</div>\n',
    );
    expect(jsx('<!-- top --><div>x</div>', { keepComments: false })).toBe('<div>x</div>\n');
  });

  it('lower-cases upper-case HTML tags and attributes, which JSX would read as components', () => {
    expect(jsx('<DIV CLASS="a" ID="b"><P>Hi<BR></P></DIV>')).toBe(
      '<div className="a" id="b"><p>Hi<br /></p></div>\n',
    );
    expect(jsx('<svg viewBox="0 0 1 1"><linearGradient /></svg>')).toBe(
      '<svg viewBox="0 0 1 1"><linearGradient /></svg>\n',
    );
  });

  it('keeps a comment inside running text on the text’s line, so its spaces survive', () => {
    expect(jsx('<p>Hello <!-- c --> world</p>')).toBe('<p>Hello {/* c */} world</p>\n');
  });

  it('closes implied end tags and ignores stray ones', () => {
    expect(jsx('<ul><li>One<li>Two</ul></span>')).toBe(
      '<ul>\n  <li>One</li>\n  <li>Two</li>\n</ul>\n',
    );
    expect(jsx('<p>One<div>Two</div>')).toBe('<>\n  <p>One</p>\n  <div>Two</div>\n</>\n');
    expect(jsx('<table><tr><td>1<td>2<tr><td>3</table>')).toBe(
      '<table>\n  <tr>\n    <td>1</td>\n    <td>2</td>\n  </tr>\n  <tr><td>3</td></tr>\n</table>\n',
    );
  });

  it('drops a doctype and keeps <pre> whitespace exactly', () => {
    expect(jsx('<!DOCTYPE html><pre>a\n  b &lt; c</pre>')).toBe('<pre>{"a\\n  b < c"}</pre>\n');
  });

  it('writes textarea content as defaultValue and script or style as a template literal', () => {
    expect(jsx('<textarea name="t">\nLine 1\n<b>not a tag</b></textarea>')).toBe(
      '<textarea name="t" defaultValue={"Line 1\\n<b>not a tag</b>"} />\n',
    );
    expect(jsx('<style>a { content: "`${x}`"; }</style>')).toBe(
      '<style>{`a { content: "\\`\\${x}\\`"; }`}</style>\n',
    );
  });

  it('keeps Unicode text and attribute values', () => {
    expect(jsx('<p title="naïve ✓">Grüße 😀 世界</p>')).toBe(
      '<p title="naïve ✓">Grüße 😀 世界</p>\n',
    );
  });
});

describe('component wrapper', () => {
  it('wraps the JSX in a named function component', () => {
    expect(jsx('<p>Hi</p>', { wrap: 'component', componentName: 'Greeting' })).toBe(
      'export default function Greeting() {\n  return (\n    <p>Hi</p>\n  );\n}\n',
    );
  });

  it('rejects a name React would treat as an HTML tag', () => {
    expect(
      failure(() =>
        htmlToJsx('<p>x</p>', { ...defaults, wrap: 'component', componentName: 'card' }),
      ).message,
    ).toBe(s.badComponentName('card'));
    expect(
      failure(() =>
        htmlToJsx('<p>x</p>', { ...defaults, wrap: 'component', componentName: 'My Card' }),
      ).message,
    ).toBe(s.badComponentName('My Card'));
  });
});

describe('robustness', () => {
  it('gives nothing for empty input', () => {
    expect(jsx('')).toBe('');
    expect(jsx('  \n ')).toBe('');
  });

  it('survives unterminated tags, attributes and comments', () => {
    expect(jsx('<div class="a')).toBe('<div className="a" />\n');
    expect(jsx('<p>x<!-- open')).toBe('<p>x{/* open */}</p>\n');
    expect(jsx('a < b')).toBe('<>\n  a &lt; b\n</>\n');
  });

  it('refuses nesting deeper than the limit instead of overflowing the stack', () => {
    expect(failure(() => jsx('<div>'.repeat(MAX_DEPTH + 5))).message).toBe(s.tooDeep(MAX_DEPTH));
    expect(jsx('<div>'.repeat(MAX_DEPTH - 1)).split('\n').length).toBeGreaterThan(MAX_DEPTH);
  });

  it('treats an attribute called __proto__ as an ordinary attribute', () => {
    expect(jsx('<div __proto__="x" constructor>y</div>')).toBe(
      '<div __proto__="x" constructor>y</div>\n',
    );
  });

  it('produces JSX a real parser accepts, for the sample and tricky input', async () => {
    for (const html of [
      s.sample,
      '<p>{ } < > &amp; "quotes" \'single\'</p>',
      `<a data-x='a"b&apos;c' title="it's">t</a>`,
      '<div><pre>x\n {y}</pre><textarea>`${z}`</textarea><script>if (a < b && c) {}</script></div>',
      '<!-- only a comment --><p>x</p>',
    ]) {
      await expect(parses(jsx(html))).resolves.toBeUndefined();
    }
    await expect(
      parses(jsx(s.sample, { wrap: 'component' }).replace('export default ', '')),
    ).resolves.toBeUndefined();
  });

  it('converts large HTML documents with many unquoted attributes and raw tags in linear time', () => {
    const chunk =
      '<div class=card data-id=123 tabindex=0><style>.a{color:red}</style><textarea>hi</textarea><script>if(a<b){}</script><title>T</title></div>';
    const large = `<div>${chunk.repeat(2000)}</div>`;
    const started = performance.now();
    const out = jsx(large);
    expect(performance.now() - started).toBeLessThan(1500);
    expect(out).toContain('className="card"');
    expect(out).toContain('data-id="123"');
    expect(out).toContain('tabIndex="0"');
    expect(out).toContain('<style>{`.a{color:red}`}</style>');
    expect(out).toContain('<textarea defaultValue={"hi"} />');
    expect(out).toContain('<script>{`if(a<b){}`}</script>');
    expect(out).toContain('<title>T</title>');
  });
});

describe('decodeEntities', () => {
  it('decodes numeric and common named references and leaves unknown ones', () => {
    expect(decodeEntities('&lt;&#65;&#x1F600;&nbsp;&bogus;&#0;')).toBe('<A😀 &bogus;�');
  });
});
