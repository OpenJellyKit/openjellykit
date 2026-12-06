import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { fields } from './options';
import { LANGUAGE_LOADERS, highlightLines } from './highlight';
import {
  MAX_COLUMNS,
  MAX_LINES,
  buildSvg,
  checkPixels,
  checkSource,
  colorFor,
  computeLayout,
  decodeEntities,
  expandTabs,
  lineText,
  parseHighlighted,
  plainLines,
  type Look,
} from './logic';
import { SAMPLE_CODE, SAMPLE_TOKENS } from './sample';
import { THEMES } from './themes';

const fixed = (text: string) => Array.from(text).length * 9;
const options = { fontSize: 15, padding: 56, window: true, title: '', lineNumbers: false };
const look: Look = {
  theme: 'night',
  background: 'dusk',
  backgroundColor: '#123456',
  fontSize: 15,
  window: true,
  title: 'a.ts',
  lineNumbers: true,
};

describe('parseHighlighted', () => {
  it('reads nested spans, entities and line breaks', () => {
    const html =
      '<span class="hljs-keyword">const</span> a = <span class="hljs-string">&quot;x&lt;y&amp;z&#x27;&quot;</span>;\n<span class="hljs-comment">// one\ntwo</span>';
    expect(parseHighlighted(html)).toEqual([
      [
        { text: 'const', scope: 'keyword' },
        { text: ' a = ', scope: null },
        { text: '"x<y&z\'"', scope: 'string' },
        { text: ';', scope: null },
      ],
      [{ text: '// one', scope: 'comment' }],
      [{ text: 'two', scope: 'comment' }],
    ]);
  });

  it('uses the first hljs class and the innermost span', () => {
    expect(
      parseHighlighted(
        '<span class="hljs-title function_">f</span><span class="hljs-params">(<span class="hljs-number">1</span>)</span>',
      ),
    ).toEqual([
      [
        { text: 'f', scope: 'title' },
        { text: '(', scope: 'params' },
        { text: '1', scope: 'number' },
        { text: ')', scope: 'params' },
      ],
    ]);
    expect(parseHighlighted('<span class="other">x</span>')).toEqual([
      [{ text: 'x', scope: null }],
    ]);
  });

  it('keeps empty lines and Unicode', () => {
    expect(parseHighlighted('a\n\nb')).toEqual([
      [{ text: 'a', scope: null }],
      [],
      [{ text: 'b', scope: null }],
    ]);
    expect(parseHighlighted('')).toEqual([[]]);
    expect(decodeEntities('&#128512; &#x1F600; &bogus; &#xFFFFFFF;')).toBe(
      '😀 😀 &bogus; &#xFFFFFFF;',
    );
  });
});

describe('highlightLines', () => {
  it('matches the stored tokens of the sample', async () => {
    const lines = await highlightLines(SAMPLE_CODE, 'typescript');
    expect(lines.map((line) => line.map((token) => [token.text, token.scope]))).toEqual(
      SAMPLE_TOKENS,
    );
  });

  it('rebuilds the source exactly in every language', async () => {
    const source = 'if (a < b && c > "d") {\n\treturn \'é😀\'; // <tag>\n}\n';
    for (const language of Object.keys(LANGUAGE_LOADERS) as (keyof typeof LANGUAGE_LOADERS)[]) {
      const lines = await highlightLines(source, language);
      expect(lines.map(lineText).join('\n'), language).toBe(source);
    }
    expect((await highlightLines(source, 'plain')).map(lineText).join('\n')).toBe(source);
  });

  it('offers a loader for every language in the menu', () => {
    for (const option of fields.language.options) {
      if (option.value !== 'plain')
        expect(Object.hasOwn(LANGUAGE_LOADERS, option.value)).toBe(true);
    }
  });
});

describe('expandTabs', () => {
  it('moves to the next tab stop across tokens, counting code points', () => {
    const lines = expandTabs(
      [
        [
          { text: 'ab\t', scope: null },
          { text: 'c\td', scope: 'x' },
        ],
        [{ text: '😀\tz', scope: null }],
      ],
      4,
    );
    expect(lines.map(lineText)).toEqual(['ab  c   d', '😀   z']);
    expect(lines[0]?.[1]?.scope).toBe('x');
    expect(expandTabs(plainLines('\t'), 2).map(lineText)).toEqual(['  ']);
  });
});

describe('checkSource', () => {
  it('normalises line endings and trailing blank lines', () => {
    expect(checkSource('a\r\nb\rc\n\n\n', 2)).toEqual(['a', 'b', 'c']);
  });

  it('refuses empty, too long and too wide code', () => {
    expect(() => checkSource(' \n\t', 2)).toThrow('Type or paste some code.');
    expect(() => checkSource('x\n'.repeat(MAX_LINES + 1), 2)).toThrow(
      `That is ${MAX_LINES + 1} lines. This tool draws up to ${MAX_LINES}; trim the snippet to the part worth showing.`,
    );
    expect(checkSource('x\n'.repeat(MAX_LINES), 2)).toHaveLength(MAX_LINES);
    expect(() => checkSource(`ok\n${'y'.repeat(MAX_COLUMNS + 1)}`, 2)).toThrow(
      `Line 2 is ${MAX_COLUMNS + 1} characters wide. Lines can be up to ${MAX_COLUMNS}; wrap or shorten it.`,
    );
    expect(checkSource('😀'.repeat(MAX_COLUMNS), 2)).toHaveLength(1);
    expect(() => checkSource('\t'.repeat(61), 4)).toThrow(ToolError);
  });
});

describe('computeLayout', () => {
  it('sizes the frame from the widest line', () => {
    const layout = computeLayout(['abc', 'abcdefghijklmnopqrstuvwxyz'], options, fixed);
    // 26 chars × 9 = 234 wide, plus 21 px of padding each side; 56 px around the frame.
    expect(layout.frame.width).toBe(234 + 42);
    expect(layout.width).toBe(234 + 42 + 112);
    expect(layout.lineHeight).toBe(24);
    expect(layout.chromeHeight).toBe(36);
    expect(layout.height).toBe(36 + 36 + 2 * 24 + 112);
    expect(layout.textX).toBe(56 + 21);
  });

  it('keeps a minimum width, room for a title and a gutter for line numbers', () => {
    const narrow = computeLayout(['a'], options, fixed);
    expect(narrow.frame.width).toBe(16 * 9 + 42);
    const titled = computeLayout(['a'], { ...options, title: 'a-very-long-file-name.tsx' }, fixed);
    expect(titled.frame.width).toBe(25 * 9 + 160);
    const numbered = computeLayout(Array(120).fill('a'), { ...options, lineNumbers: true }, fixed);
    expect(numbered.gutter).toBe(27 + 21);
    const bare = computeLayout(['a'], { ...options, window: false, padding: 0 }, fixed);
    expect(bare.chromeHeight).toBe(0);
    expect(bare.frame.x).toBe(0);
  });
});

describe('checkPixels', () => {
  it('refuses images larger than browsers can draw', () => {
    const layout = computeLayout(
      Array(MAX_LINES).fill('x'.repeat(MAX_COLUMNS)),
      { ...options, fontSize: 28, padding: 128 },
      fixed,
    );
    expect(() => checkPixels(layout, 3)).toThrow(ToolError);
    expect(() => checkPixels(layout, 3)).toThrow(/Lower the export scale/);
    expect(() => checkPixels(computeLayout(['x'], options, fixed), 3)).not.toThrow();
  });
});

describe('colorFor', () => {
  it('maps scopes to theme colors and falls back to the text color', () => {
    const theme = THEMES.paper;
    expect(colorFor(theme, 'keyword')).toBe(theme.syntax.keyword);
    expect(colorFor(theme, 'built_in')).toBe(theme.syntax.type);
    expect(colorFor(theme, null)).toBe(theme.foreground);
    expect(colorFor(theme, 'params')).toBe(theme.foreground);
    expect(colorFor(theme, '__proto__')).toBe(theme.foreground);
    expect(colorFor(theme, 'constructor')).toBe(theme.foreground);
  });
});

describe('buildSvg', () => {
  it('escapes text, colors tokens and numbers lines', () => {
    const lines = [[{ text: '<a href="x">&</a>', scope: 'string' }], []];
    const layout = computeLayout(lines.map(lineText), { ...options, lineNumbers: true }, fixed);
    const svg = buildSvg(lines, layout, { ...look, title: '<b>"t"</b>' });
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg).toContain('&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
    expect(svg).toContain(`fill="${THEMES.night.syntax.string}"`);
    expect(svg).toContain('&lt;b&gt;&quot;t&quot;&lt;/b&gt;');
    expect(svg).not.toContain('<b>');
    expect(svg.match(/text-anchor="end"/g)).toHaveLength(2);
    expect(svg).toContain('url(#bg)');
  });

  it('draws solid, transparent and frameless variants', () => {
    const lines = [[{ text: 'x', scope: null }]];
    const layout = computeLayout(['x'], options, fixed);
    expect(buildSvg(lines, layout, { ...look, background: 'solid' })).toContain('fill="#123456"');
    const none = buildSvg(lines, layout, { ...look, background: 'none', window: false });
    expect(none).not.toContain('url(#bg)');
    expect(none).not.toContain('<circle');
  });

  it('writes well-formed XML when the code holds control characters', () => {
    // A form feed is common in older C and Python sources; XML 1.0 forbids it.
    const lines = [[{ text: 'a\fb\u0000c\u001bd', scope: null }]];
    const layout = computeLayout(['a b c d'], options, fixed);
    const svg = buildSvg(lines, layout, { ...look, title: 'x\u0007y' });
    expect(svg).not.toMatch(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/);
    expect(svg).toContain('>a�b�c�d<');
  });
});
