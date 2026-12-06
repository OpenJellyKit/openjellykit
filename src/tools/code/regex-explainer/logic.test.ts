import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  DIAGRAM_MAX_NODES,
  explainRegex,
  explanationReadout,
  readInput,
  usesSetNotation,
  type Token,
} from './logic';
import { columns, diagramSize, layoutDiagram } from './railroad';
import { s } from './strings';

/** The token list flattened to "source → text" lines, depth shown by indentation. */
function lines(tokens: Token[], depth = 0): string[] {
  return tokens.flatMap((token) => [
    `${'  '.repeat(depth)}${token.source} → ${token.text}`,
    ...lines(token.children, depth + 1),
  ]);
}

async function explain(source: string, flags = ''): Promise<string[]> {
  return lines((await explainRegex(source, flags)).tokens);
}

async function texts(source: string, flags = ''): Promise<string[]> {
  const all: string[] = [];
  const walk = (tokens: Token[]) => {
    for (const token of tokens) {
      all.push(token.text);
      walk(token.children);
    }
  };
  walk((await explainRegex(source, flags)).tokens);
  return all;
}

async function failure(source: string, flags = ''): Promise<ToolError> {
  try {
    await explainRegex(source, flags);
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

describe('readInput', () => {
  it('takes a bare pattern and the flags box as they are', () => {
    expect(readInput('a+b', 'ig')).toEqual({ source: 'a+b', flags: 'gi' });
  });

  it('reads a /literal/ with flags and merges them with the box', () => {
    expect(readInput('/a+b/gi', 'm')).toEqual({ source: 'a+b', flags: 'gim' });
    expect(readInput('  /x\\/y/  ', '')).toEqual({ source: 'x\\/y', flags: '' });
  });

  it('lists each flag once, in a fixed order, keeping unknown letters for the browser to reject', () => {
    expect(readInput('a', 'yggi')).toEqual({ source: 'a', flags: 'giy' });
    expect(readInput('a', 'gx')).toEqual({ source: 'a', flags: 'gx' });
  });

  it('does not take a path with letters after the last slash for a literal', () => {
    expect(readInput('/path/to', '')).toEqual({ source: '/path/to', flags: '' });
  });
});

describe('explainRegex: literals and escapes', () => {
  it('reads a run of plain characters as one piece of text', async () => {
    expect(await explain('cat')).toEqual(['cat → The text “cat”, exactly.']);
    expect(await explain('cat', 'i')).toEqual([
      'cat → The text “cat”, in any mix of upper and lower case.',
    ]);
  });

  it('mentions case only for characters that have it', async () => {
    expect(await explain('7', 'i')).toEqual(['7 → The character “7”.']);
    expect(await explain('x', 'i')).toEqual(['x → The letter “x”, upper or lower case.']);
  });

  it('keeps escaped syntax characters in a run and explains them alone', async () => {
    expect(await explain(String.raw`a\.b`)).toEqual([String.raw`a\.b → The text “a.b”, exactly.`]);
    expect(await explain(String.raw`\.`)).toEqual([
      String.raw`\. → The character “.” itself. The backslash stops it having its special meaning.`,
    ]);
    expect(await explain(String.raw`\k`)).toEqual([
      String.raw`\k → The character “k”. The backslash in front of it changes nothing here.`,
    ]);
  });

  it('accepts an unescaped slash, as RegExp() does, and keeps the source as typed', async () => {
    expect(await explain('a/b')).toEqual(['a/b → The text “a/b”, exactly.']);
    expect(await explain('[/]')).toEqual([
      '[/] → One character from this set of 1 item:',
      '  / → The character “/”.',
    ]);
  });

  it('explains every character escape', async () => {
    const cases: [string, string][] = [
      ['.', s.anyChar],
      [String.raw`\d`, s.digit],
      [String.raw`\D`, s.notDigit],
      [String.raw`\w`, s.word],
      [String.raw`\W`, s.notWord],
      [String.raw`\s`, s.space],
      [String.raw`\S`, s.notSpace],
      [String.raw`\n`, s.newline],
      [String.raw`\r`, s.carriageReturn],
      [String.raw`\t`, s.tab],
      [String.raw`\v`, s.verticalTab],
      [String.raw`\f`, s.formFeed],
      [String.raw`\0`, s.nullChar],
    ];
    for (const [source, text] of cases) {
      expect(await explain(source)).toEqual([`${source} → ${text}`]);
    }
    expect(await explain('.', 's')).toEqual([`. → ${s.anyCharDotAll}`]);
  });

  it('decodes hex, Unicode and control escapes with their code points', async () => {
    expect(await explain(String.raw`\x41`)).toEqual([
      String.raw`\x41 → The character “A” (U+0041), written as a code.`,
    ]);
    expect(await explain('\\u00e9')).toEqual([
      '\\u00e9 → The character “é” (U+00E9), written as a code.',
    ]);
    expect(await explain(String.raw`\u{1F600}`, 'u')).toEqual([
      String.raw`\u{1F600} → The character “😀” (U+1F600), written as a code.`,
    ]);
    expect(await explain('\\u200B')).toEqual([
      '\\u200B → The character U+200B, written as a code.',
    ]);
    expect(await explain(String.raw`\cJ`)).toEqual([
      String.raw`\cJ → The control character Ctrl+J (U+000A).`,
    ]);
  });

  it('reads legacy octal and \\8 escapes the way the browser does without the u flag', async () => {
    // Checked against the engine: /\12/ is U+000A, /\8/ is the digit 8.
    expect(new RegExp(String.raw`^\12$`).test('\n')).toBe(true);
    expect(new RegExp(String.raw`^\8$`).test('8')).toBe(true);
    expect(await texts(String.raw`\12`)).toEqual([s.octalEscape('000A')]);
    expect(await texts(String.raw`\8`)).toEqual([s.digitEscape('8')]);
    expect(await texts(String.raw`(a)\2`)).toEqual([
      s.group(1),
      s.literalChar('a', false),
      s.octalEscape('0002'),
    ]);
  });

  it('describes invisible characters by code point', async () => {
    expect(await explain(' ')).toEqual(['  → The character U+00A0, which has no visible form.']);
    expect(await explain(' ')).toEqual(['  → A space.']);
  });

  it('keeps astral characters whole, and explains halves without the u flag', async () => {
    expect(await explain('😀', 'u')).toEqual(['😀 → The character “😀”.']);
    expect(await explain('😀')).toEqual(['😀 → The character “😀”.']);
    expect(await explain('ab😀', 'u')).toEqual(['ab😀 → The text “ab😀”, exactly.']);
    // Without u, the + applies to the low half only.
    expect(await texts('😀+')).toEqual([
      s.surrogateHalf('D83D'),
      s.oneOrMore(true),
      s.surrogateHalf('DE00'),
    ]);
  });

  it('reads a typed astral character as one character with the u or v flag', async () => {
    expect(await texts('😀+', 'u')).toEqual([s.oneOrMore(true), s.literalChar('😀', false)]);
    expect(await texts('a😀{2}', 'v')).toEqual([
      s.literalChar('a', false),
      s.exactly(2),
      s.literalChar('😀', false),
    ]);
    expect(await explain('[😀-😎]', 'u')).toEqual([
      '[😀-😎] → One character from this set of 1 item:',
      '  😀-😎 → Any character from “😀” to “😎”.',
    ]);
    expect(await explain('x😀y/😀', 'u')).toEqual(['x😀y/😀 → The text “x😀y/😀”, exactly.']);
    const diagram = (await explainRegex('😀+', 'u')).diagram;
    const boxes = diagram?.shapes.filter((shape) => shape.kind === 'text').map((t) => t.text);
    expect(boxes).toContain('😀');
  });

  it('handles non-Latin scripts and accents', async () => {
    expect(await explain('日本語')).toEqual(['日本語 → The text “日本語”, exactly.']);
    expect(await explain('Ölçü', 'i')).toEqual([
      'Ölçü → The text “Ölçü”, in any mix of upper and lower case.',
    ]);
  });
});

describe('explainRegex: classes and properties', () => {
  it('lists the members of a set and of a negated set', async () => {
    expect(await explain(String.raw`[a-z0-9_\-]`)).toEqual([
      String.raw`[a-z0-9_\-] → One character from this set of 4 items:`,
      '  a-z → Any character from “a” to “z”.',
      '  0-9 → Any character from “0” to “9”.',
      '  _ → The character “_”.',
      String.raw`  \- → The character “-” itself. The backslash stops it having its special meaning.`,
    ]);
    expect(await explain(String.raw`[^\s]`)).toEqual([
      String.raw`[^\s] → One character that is not in this set of 1 item:`,
      `  \\s → ${s.space}`,
    ]);
  });

  it('explains the empty sets and backspace inside brackets', async () => {
    expect(await texts('[]')).toEqual([s.emptySet]);
    expect(await texts('[^]')).toEqual([s.anyIncludingBreaks]);
    expect(await texts(String.raw`[\b]`)).toEqual([s.set(1), s.backspace]);
  });

  it('reads [\\d-z] without the u flag as three members, as the browser does', async () => {
    expect(/^[\d-z]$/.test('-')).toBe(true);
    expect(await texts(String.raw`[\d-z]`)).toEqual([
      s.set(3),
      s.digit,
      s.literalChar('-', false),
      s.literalChar('z', false),
    ]);
  });

  it('shows ranges of invisible characters by code point', async () => {
    expect(await texts(String.raw`[\x00-\x1F]`)).toEqual([s.set(1), s.rangeCodes('0000', '001F')]);
  });

  it('explains Unicode property escapes of every kind', async () => {
    expect(await texts(String.raw`\p{L}`, 'u')).toEqual([s.propertyCategory('Letter', false)]);
    expect(await texts(String.raw`\P{Lu}`, 'u')).toEqual([
      s.propertyCategory('Uppercase Letter', true),
    ]);
    expect(await texts(String.raw`\p{Script=Greek}`, 'u')).toEqual([
      s.propertyScript('Greek', false),
    ]);
    expect(await texts(String.raw`\p{sc=Grek}`, 'u')).toEqual([s.propertyScript('Greek', false)]);
    expect(await texts(String.raw`\p{scx=Latn}`, 'u')).toEqual([
      s.propertyScriptExtensions('Latin', false),
    ]);
    expect(await texts(String.raw`\p{ASCII_Hex_Digit}`, 'u')).toEqual([
      s.propertyBinary('ASCII_Hex_Digit', false),
    ]);
    expect(await texts(String.raw`[\p{L}\p{N}]`, 'u')).toEqual([
      s.set(2),
      s.propertyCategory('Letter', false),
      s.propertyCategory('Number', false),
    ]);
  });

  it('reads \\p{L} without the u flag as plain characters, as the browser does', async () => {
    expect(new RegExp(String.raw`^\p{L}$`).test('p{L}')).toBe(true);
    expect(await explain(String.raw`\p{L}`)).toEqual([
      String.raw`\p{L} → The text “p{L}”, exactly.`,
    ]);
    expect(await texts(String.raw`\p`)).toEqual([s.identityEscape('p')]);
  });
});

describe('explainRegex: structure', () => {
  it('explains groups of every kind and back-references to them', async () => {
    expect(await explain(String.raw`(a)(?<word>b)(?:c)\1\k<word>`)).toEqual([
      '(a) → Capturing group 1. Remembers the text it matches:',
      '  a → The character “a”.',
      '(?<word>b) → Capturing group 2, named “word”. Remembers the text it matches:',
      '  b → The character “b”.',
      '(?:c) → A group that does not capture. It only holds its contents together:',
      '  c → The character “c”.',
      String.raw`\1 → The same text that capturing group 1 matched.`,
      String.raw`\k<word> → The same text that the group named “word” matched.`,
    ]);
    expect(await texts('()')).toEqual([s.group(1), s.emptyGroupContent]);
  });

  it('reads references to groups that come later as references, as the browser does', async () => {
    const a = s.literalChar('a', false);
    const b = s.literalChar('b', false);
    const x = s.literalChar('x', false);
    expect(await texts('\\1(a)')).toEqual([s.backreference(1), s.group(1), a]);
    expect(await texts('(?:\\2)(a)(b)')).toEqual([
      s.nonCapturingGroup,
      s.backreference(2),
      s.group(1),
      a,
      s.group(2),
      b,
    ]);
    expect(await texts('\\1+(a)')).toEqual([s.oneOrMore(true), s.backreference(1), s.group(1), a]);
    // Inside brackets a number is always a character.
    expect(await texts('[\\1](a)')).toEqual([s.set(1), s.octalEscape('0001'), s.group(1), a]);
    expect(await explain('\\k<a>(?<a>x)')).toEqual([
      '\\k<a> → The same text that the group named “a” matched.',
      '(?<a>x) → Capturing group 1, named “a”. Remembers the text it matches:',
      '  x → The character “x”.',
    ]);
    expect(await explain('\\k<a>+(?<a>x)')).toEqual([
      '\\k<a>+ → One or more times, as many as possible:',
      '  \\k<a> → The same text that the group named “a” matched.',
      '(?<a>x) → Capturing group 1, named “a”. Remembers the text it matches:',
      '  x → The character “x”.',
    ]);
    expect(await texts('(?:\\k<b>)(?<b>x)', 'u')).toEqual([
      s.nonCapturingGroup,
      s.namedBackreference('b'),
      s.namedGroup(1, 'b'),
      x,
    ]);
  });

  it('reads \\k<name> as text when the pattern has no named groups, as the browser does', async () => {
    expect(await explain('\\k<a>+')).toEqual([
      '\\k<a → The text “k<a”, exactly.',
      '>+ → One or more times, as many as possible:',
      '  > → The character “>”.',
    ]);
    const diagram = (await explainRegex('\\k<a>+', '')).diagram;
    expect(diagram).not.toBeNull();
  });

  it('explains alternation, including empty alternatives', async () => {
    expect(await explain('cat|dog|')).toEqual([
      'cat|dog| → Either one of these 3 alternatives:',
      '  cat → Alternative 1:',
      '    cat → The text “cat”, exactly.',
      '  dog → Alternative 2:',
      '    dog → The text “dog”, exactly.',
      '   → Alternative 3: nothing. An empty alternative always matches.',
    ]);
  });

  it('explains every quantifier, greedy and lazy', async () => {
    const cases: [string, string][] = [
      ['a*', s.zeroOrMore(true)],
      ['a*?', s.zeroOrMore(false)],
      ['a+', s.oneOrMore(true)],
      ['a+?', s.oneOrMore(false)],
      ['a?', s.optional(true)],
      ['a??', s.optional(false)],
      ['a{3}', s.exactly(3)],
      ['a{1}', s.exactly(1)],
      ['a{2,}', s.atLeast(2, true)],
      ['a{2,}?', s.atLeast(2, false)],
      ['a{2,5}', s.between(2, 5, true)],
      ['a{0,1}?', s.between(0, 1, false)],
    ];
    for (const [source, text] of cases) {
      expect(await explain(source)).toEqual([`${source} → ${text}`, '  a → The character “a”.']);
    }
  });

  it('reads a brace that is not a quantifier as text, as the browser does without u', async () => {
    expect(await texts('a{,3}')).toEqual([s.literalText('a{,3}', false)]);
  });

  it('explains anchors, word boundaries and their multiline meaning', async () => {
    expect(await texts(String.raw`^\bx\B$`)).toEqual([
      s.textStart,
      s.wordBoundary,
      s.literalChar('x', false),
      s.notWordBoundary,
      s.textEnd,
    ]);
    expect(await texts('^$', 'm')).toEqual([s.lineStart, s.lineEnd]);
  });

  it('explains lookahead and lookbehind, positive and negative', async () => {
    expect(await explain('(?=a)(?!b)(?<=c)(?<!d)')).toEqual([
      `(?=a) → ${s.lookahead}`,
      '  a → The character “a”.',
      `(?!b) → ${s.negativeLookahead}`,
      '  b → The character “b”.',
      `(?<=c) → ${s.lookbehind}`,
      '  c → The character “c”.',
      `(?<!d) → ${s.negativeLookbehind}`,
      '  d → The character “d”.',
    ]);
    expect(await texts('(?=)')).toEqual([s.lookahead, s.emptyLookaround]);
  });

  it('counts parts and capturing groups', async () => {
    const result = await explainRegex(s.samplePattern, '');
    expect(result.groups).toBe(3);
    expect(result.parts).toBeGreaterThan(10);
    expect(explanationReadout(result).summary?.text).toBe(s.summary(result.parts, 3));
  });
});

describe('explainRegex: flags', () => {
  it('explains each flag, and says so when there are none', async () => {
    const result = await explainRegex('a', 'dgimsuy');
    const readout = explanationReadout(result);
    const rows = readout.sections.find((section) => section.kind === 'rows');
    expect(rows?.kind === 'rows' && rows.rows.map((row) => row.value)).toEqual([
      s.flagD,
      s.flagG,
      s.flagI,
      s.flagM,
      s.flagS,
      s.flagU,
      s.flagY,
    ]);
    const none = explanationReadout(await explainRegex('a', ''));
    expect(
      none.sections.some((section) => section.kind === 'note' && section.text === s.noFlags),
    ).toBe(true);
  });

  it('explains the v flag and reads its patterns like u ones', async () => {
    const readout = explanationReadout(await explainRegex(String.raw`\p{L}`, 'v'));
    const rows = readout.sections.find((section) => section.kind === 'rows');
    expect(rows?.kind === 'rows' && rows.rows[0]?.value).toBe(s.flagV);
    expect(await texts(String.raw`[\p{L}a]`, 'v')).toEqual([
      s.set(2),
      s.propertyCategory('Letter', false),
      s.literalChar('a', false),
    ]);
  });

  it('refuses the v flag set notation it cannot explain, in words', async () => {
    expect(usesSetNotation(String.raw`[\p{L}--[a-z]]`)).toBe(true);
    expect(usesSetNotation(String.raw`[\w&&\d]`)).toBe(true);
    expect(usesSetNotation(String.raw`[\q{abc}]`)).toBe(true);
    expect(usesSetNotation(String.raw`[a\-\-b]`)).toBe(false);
    expect(usesSetNotation('a--b&&c')).toBe(false);
    expect((await failure(String.raw`[\p{L}--[a-z]]`, 'v')).message).toBe(s.setNotation);
  });
});

describe('explainRegex: errors and hostile input', () => {
  it('reports the browser engine’s reason for a syntax error', async () => {
    const error = await failure('a(b');
    expect(error.message).toBe('That pattern is not a valid regular expression.');
    expect(error.detail).toMatch(/group/i);
    expect((await failure('a', 'gg')).message).toBe(
      'That pattern is not a valid regular expression.',
    );
    expect((await failure('a', 'x')).message).toBe(
      'That pattern is not a valid regular expression.',
    );
  });

  it('refuses an empty pattern', async () => {
    expect((await failure('')).message).toBe('Enter a pattern.');
  });

  it('says so in words when the parser cannot read what the engine accepts', async () => {
    // Pattern modifiers are newer than the parser; skip where this engine lacks them too.
    let supported = true;
    try {
      new RegExp('(?i:a)');
    } catch {
      supported = false;
    }
    if (supported) expect((await failure('(?i:a)')).message).toBe(s.cannotExplain);
  });

  it('accepts duplicate group names in separate alternatives where the engine does', async () => {
    let supported = true;
    try {
      new RegExp('(?<y>a)|(?<y>b)');
    } catch {
      supported = false;
    }
    if (supported) expect((await explainRegex('(?<y>a)|(?<y>b)', '')).groups).toBe(2);
  });

  it('copes with a long pattern quickly, leaving out the diagram past its limit', async () => {
    const pattern = '(?:ab|cd)'.repeat(220);
    const started = Date.now();
    const result = await explainRegex(pattern, '');
    expect(Date.now() - started).toBeLessThan(3000);
    expect(result.diagram).toBeNull();
    expect(result.diagramNote).toMatch(String(DIAGRAM_MAX_NODES));
    expect(result.tokens).toHaveLength(220);
  });

  it('copes with deep nesting, leaving out the diagram past its depth limit', async () => {
    const pattern = `${'('.repeat(600)}a${')'.repeat(600)}`;
    const result = await explainRegex(pattern, '');
    expect(result.groups).toBe(600);
    expect(result.diagram).toBeNull();
    expect(result.diagramNote).toBeTruthy();
  });

  it('draws the diagram up to exactly its limits and no further', async () => {
    // A sequence of n boxes is n + 1 nodes; each capturing group nests one level deeper.
    const atLimit = await explainRegex('\\d'.repeat(DIAGRAM_MAX_NODES - 1), '');
    expect(atLimit.diagram).not.toBeNull();
    const overLimit = await explainRegex('\\d'.repeat(DIAGRAM_MAX_NODES), '');
    expect(overLimit.diagram).toBeNull();
    expect(overLimit.diagramNote).toBe(s.diagramTooLarge(DIAGRAM_MAX_NODES + 1, DIAGRAM_MAX_NODES));
    expect(overLimit.tokens).toHaveLength(DIAGRAM_MAX_NODES);
    const nest = (levels: number) => `${'('.repeat(levels)}a${')'.repeat(levels)}`;
    expect((await explainRegex(nest(23), '')).diagram).not.toBeNull();
    const deep = await explainRegex(nest(24), '');
    expect(deep.diagram).toBeNull();
    expect(deep.diagramNote).toBe(s.diagramTooDeep(25, 24));
  });

  it('explains the largest pattern the tool takes in full, quickly', async () => {
    // 2 KB of nested groups, the most nesting the size limit allows.
    const pattern = `${'('.repeat(1023)}a${')'.repeat(1023)}`;
    expect(new TextEncoder().encode(pattern).length).toBeLessThanOrEqual(2048);
    const started = Date.now();
    const result = await explainRegex(pattern, '');
    expect(Date.now() - started).toBeLessThan(3000);
    expect(result.groups).toBe(1023);
    expect(result.parts).toBe(1024);
    expect(result.diagram).toBeNull();
  });

  it('never runs the pattern: a catastrophic one is explained at once', async () => {
    const started = Date.now();
    const result = await explainRegex('(a+)+$', '');
    expect(Date.now() - started).toBeLessThan(2000);
    expect(result.groups).toBe(1);
  });

  it('keeps hostile group names as plain text, or says it cannot read them', async () => {
    expect(await texts('(?<constructor>a)\\k<constructor>')).toEqual([
      s.namedGroup(1, 'constructor'),
      s.literalChar('a', false),
      s.namedBackreference('constructor'),
    ]);
    expect((await failure('(?<__proto__>a)\\k<__proto__>')).message).toBe(s.cannotExplain);
  });
});

describe('railroad diagram', () => {
  it('draws a box for each part, inside the stated size', async () => {
    const result = await explainRegex('a|bc', '');
    const diagram = result.diagram;
    expect(diagram).not.toBeNull();
    if (!diagram) return;
    const labels = diagram.shapes.flatMap((shape) => (shape.kind === 'text' ? [shape.text] : []));
    expect(labels).toEqual(['a', 'bc']);
    for (const shape of diagram.shapes) {
      if (shape.kind === 'rect') {
        expect(shape.x).toBeGreaterThanOrEqual(0);
        expect(shape.y).toBeGreaterThanOrEqual(0);
        expect(shape.x + shape.w).toBeLessThanOrEqual(diagram.width);
        expect(shape.y + shape.h).toBeLessThanOrEqual(diagram.height);
      }
    }
  });

  it('labels loops, groups and lookarounds, and shows invisible characters by code', async () => {
    const result = await explainRegex('(?<n>x)+?(?!y) {2,3}.', '');
    const labels = (result.diagram?.shapes ?? []).flatMap((shape) =>
      shape.kind === 'text' ? [shape.text] : [],
    );
    expect(labels).toEqual(
      expect.arrayContaining([
        s.frameNamedGroup(1, 'n'),
        s.loopTimes(1, null, false),
        s.frameNegativeLookahead,
        'U+00A0',
        s.loopTimes(2, 3, true),
        s.boxAnyChar,
      ]),
    );
  });

  it('cuts long boxes and measures wide characters', () => {
    expect(columns('ab')).toBe(2);
    expect(columns('日本')).toBe(4);
    const diagram = layoutDiagram({ kind: 'box', label: 'x', tone: 'literal' });
    expect(diagram.width).toBeGreaterThan(0);
    expect(diagramSize({ kind: 'seq', items: [] })).toEqual({ nodes: 1, depth: 1 });
  });

  it('draws every path with finite numbers', async () => {
    const result = await explainRegex(String.raw`^(?:(\d{1,3})\.){3}\d{1,3}$|^$|a*?(?<=b)`, '');
    for (const shape of result.diagram?.shapes ?? []) {
      if (shape.kind === 'path') expect(shape.d).not.toMatch(/NaN|Infinity/);
    }
  });
});
