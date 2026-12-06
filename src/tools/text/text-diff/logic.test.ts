import { applyPatch, createTwoFilesPatch } from 'diff';
import { describe, expect, it } from 'vitest';
import {
  compareTexts,
  DIFF_LIMITS,
  diffReadout,
  diffTexts,
  splitCharacters,
  splitLines,
  splitWords,
  unifiedDiff,
  type DiffOptions,
} from './logic';

const lines: DiffOptions = { level: 'lines', ignoreCase: false, ignoreWhitespace: false };
const words: DiffOptions = { ...lines, level: 'words' };
const chars: DiffOptions = { ...lines, level: 'chars' };

const same = (value: string) => ({ value, added: false, removed: false });
const removed = (value: string) => ({ value, added: false, removed: true });
const added = (value: string) => ({ value, added: true, removed: false });

function rebuild(
  parts: { value: string; added: boolean; removed: boolean }[],
  side: 'original' | 'changed',
): string {
  return parts
    .filter((part) => (side === 'original' ? !part.added : !part.removed))
    .map((part) => part.value)
    .join('');
}

describe('diffTexts', () => {
  it('reports identical texts', async () => {
    const summary = await diffTexts('same\ntext\n', 'same\ntext\n', lines);
    expect(summary.identical).toBe(true);
    expect(summary).toMatchObject({ added: 0, removed: 0, unchanged: 2 });
  });

  it('counts added and removed lines', async () => {
    const summary = await diffTexts('a\nb\nc\n', 'a\nx\nc\nd\n', lines);
    expect(summary).toMatchObject({ added: 2, removed: 1, unchanged: 2, identical: false });
  });

  it('can always rebuild both sides from the parts', async () => {
    const original = 'The quick brown fox\njumps over\nthe lazy dog';
    const changed = 'The quick red fox\njumped over\nthe lazy dog\nagain';
    for (const options of [lines, words, chars]) {
      const { parts } = await diffTexts(original, changed, options);
      expect(rebuild(parts, 'original')).toBe(original);
      expect(rebuild(parts, 'changed')).toBe(changed);
    }
  });

  it('compares by word', async () => {
    const summary = await diffTexts('the quick brown fox', 'the slow brown fox', words);
    expect(summary).toMatchObject({ added: 1, removed: 1, unchanged: 3 });
    expect(summary.parts.find((part) => part.added)?.value).toBe('slow');
  });

  it('compares whole words in scripts other than Latin', async () => {
    const russian = await diffTexts('Мама мыла раму', 'Мама мила раму', words);
    expect(russian.parts).toEqual([same('Мама '), removed('мыла'), added('мила'), same(' раму')]);
    expect(russian).toMatchObject({ added: 1, removed: 1, unchanged: 2 });

    const greek = await diffTexts('καλημέρα κόσμε', 'καλησπέρα κόσμε', words);
    expect(greek.parts).toEqual([removed('καλημέρα'), added('καλησπέρα'), same(' κόσμε')]);

    // Vowel signs and viramas are combining marks: they must stay inside the word.
    const hindi = await diffTexts('नमस्ते दुनिया', 'नमस्ते भारत', words);
    expect(hindi.parts).toEqual([same('नमस्ते '), removed('दुनिया'), added('भारत')]);
    expect(hindi).toMatchObject({ added: 1, removed: 1, unchanged: 1 });

    const hebrew = await diffTexts('שלום עולם', 'שלום חבר', words);
    expect(hebrew.parts).toEqual([same('שלום '), removed('עולם'), added('חבר')]);
  });

  it('counts words, not the spacing and punctuation between them', async () => {
    const summary = await diffTexts("Well, we don't know.", 'Well, we do know!', words);
    expect(summary.parts).toEqual([
      same('Well, we '),
      removed("don't"),
      added('do'),
      same(' know'),
      removed('.'),
      added('!'),
    ]);
    expect(summary).toMatchObject({ added: 1, removed: 1, unchanged: 3 });
  });

  it('does not call texts identical when only the spacing between words differs', async () => {
    const doubleSpace = await diffTexts('a  b', 'a b', words);
    expect(doubleSpace.parts).toEqual([same('a'), removed('  '), added(' '), same('b')]);
    expect(doubleSpace).toMatchObject({ added: 0, removed: 0, unchanged: 2, identical: false });

    for (const [original, changed] of [
      ['one two three', 'one two\nthree'],
      ['para one\n\npara two', 'para one\npara two'],
      ['Stop. Go', 'Stop, Go'],
    ] as const) {
      const summary = await diffTexts(original, changed, words);
      expect(summary).toMatchObject({ added: 0, removed: 0, identical: false });
      expect(rebuild(summary.parts, 'original')).toBe(original);
      expect(rebuild(summary.parts, 'changed')).toBe(changed);
    }
  });

  it('compares by character, counting astral characters once', async () => {
    const summary = await diffTexts('cat', 'cart', chars);
    expect(summary).toMatchObject({ added: 1, removed: 0, unchanged: 3 });
    expect((await diffTexts('a', 'a😀', chars)).added).toBe(1);
  });

  it('compares by character as people see characters', async () => {
    const portugal = '\u{1F1F5}\u{1F1F9}';
    const poland = '\u{1F1F5}\u{1F1F1}';
    const withGirl = '\u{1F468}\u{200D}\u{1F469}\u{200D}\u{1F467}';
    const withBoy = '\u{1F468}\u{200D}\u{1F469}\u{200D}\u{1F466}';
    const summary = await diffTexts(
      `flag ${portugal} ${withGirl} e\u{301}`,
      `flag ${poland} ${withBoy} e`,
      chars,
    );
    // Neither flag is cut into regional indicators, the family is not cut at
    // its joiners, and the accent does not come off its letter.
    expect(summary.parts).toEqual([
      same('flag '),
      removed(portugal),
      added(poland),
      same(' '),
      removed(withGirl),
      added(withBoy),
      same(' '),
      removed('e\u{301}'),
      added('e'),
    ]);
    expect(summary).toMatchObject({ added: 3, removed: 3, unchanged: 7 });
  });

  it('can ignore case', async () => {
    expect(
      (await diffTexts('Hello World', 'hello world', { ...words, ignoreCase: true })).identical,
    ).toBe(true);
    expect((await diffTexts('Hello World', 'hello world', words)).identical).toBe(false);
    expect(
      (await diffTexts('ПРИВЕТ, Мир', 'привет, мир', { ...words, ignoreCase: true })).identical,
    ).toBe(true);
    expect(
      (await diffTexts('Straße É', 'STRAßE é', { ...chars, ignoreCase: true })).identical,
    ).toBe(true);
  });

  it('can ignore whitespace differences', async () => {
    const original = 'if (x) {\n    return 1;\n}\n';
    const changed = 'if (x) {\n\treturn 1;\n}\n';
    expect((await diffTexts(original, changed, lines)).identical).toBe(false);
    expect(
      (await diffTexts(original, changed, { ...lines, ignoreWhitespace: true })).identical,
    ).toBe(true);
    expect((await diffTexts('a  b', 'a b', { ...words, ignoreWhitespace: true })).identical).toBe(
      true,
    );
    // The option is what makes them equal: without it the spacing is a difference.
    expect((await diffTexts('a  b', 'a b', words)).identical).toBe(false);
    expect((await diffTexts('a  b', 'a b', chars)).identical).toBe(false);
    expect((await diffTexts('a  b', 'a b', { ...chars, ignoreWhitespace: true })).identical).toBe(
      true,
    );
  });

  it('ignores case at line level and treats a missing final newline as a change', async () => {
    expect(
      (await diffTexts('Alpha\nBeta\n', 'alpha\nBETA\n', { ...lines, ignoreCase: true })).identical,
    ).toBe(true);
    expect((await diffTexts('a\nb\n', 'a\nb', lines)).identical).toBe(false);
    expect(
      (await diffTexts('a\nb\n', 'a\nb', { ...lines, ignoreWhitespace: true })).identical,
    ).toBe(true);
  });

  it('shows the changed text where the two sides are equal but not the same', async () => {
    const summary = await diffTexts('Alpha\nbeta\n', 'ALPHA\ngamma\n', {
      ...lines,
      ignoreCase: true,
    });
    expect(summary.parts).toEqual([same('ALPHA\n'), removed('beta\n'), added('gamma\n')]);
  });

  it('splits lines keeping their endings', () => {
    expect(splitLines('a\n\nb')).toEqual(['a\n', '\n', 'b']);
    expect(splitLines('a\n')).toEqual(['a\n']);
    expect(splitLines('')).toEqual([]);
  });

  it('handles empty inputs', async () => {
    expect((await diffTexts('', '', lines)).identical).toBe(true);
    expect(await diffTexts('', 'new\n', lines)).toMatchObject({ added: 1, removed: 0 });
    expect(await diffTexts('old\n', '', lines)).toMatchObject({ added: 0, removed: 1 });
    for (const options of [words, chars]) {
      expect((await diffTexts('', '', options)).identical).toBe(true);
      expect(await diffTexts('', 'new', options)).toMatchObject({
        parts: [added('new')],
        identical: false,
      });
      expect(await diffTexts('old', '', options)).toMatchObject({
        parts: [removed('old')],
        identical: false,
      });
    }
  });
});

describe('tokens', () => {
  const tricky =
    "  Мама мыла раму,\tdon't  stop!\r\nनमस्ते\n\n3.5 kg\u{A0}\u{2764}\u{FE0F} \u{1F1F5}\u{1F1F9}";

  it('splits into words, spacing and punctuation without losing anything', () => {
    expect(splitWords('Мама мыла, раму!\nда')).toEqual([
      'Мама',
      ' ',
      'мыла',
      ',',
      ' ',
      'раму',
      '!',
      '\n',
      'да',
    ]);
    expect(splitWords("don't stop")).toEqual(["don't", ' ', 'stop']);
    expect(splitWords(tricky).join('')).toBe(tricky);
    expect(splitWords('')).toEqual([]);
  });

  it('splits words the same way where the browser has no segmenter', () => {
    for (const text of ['Мама мыла, раму!\nда', "don't stop", 'नमस्ते दुनिया', 'a  b\r\nc_d 42']) {
      expect(splitWords(text, null)).toEqual(splitWords(text));
    }
    expect(splitWords(tricky, null).join('')).toBe(tricky);
    expect(splitWords('', null)).toEqual([]);
  });

  it('splits into characters as people see them', () => {
    expect(splitCharacters('e\u{301}a\u{1F1F5}\u{1F1F9}\r\n\u{1F600}')).toEqual([
      'e\u{301}',
      'a',
      '\u{1F1F5}\u{1F1F9}',
      '\r\n',
      '\u{1F600}',
    ]);
    expect(splitCharacters(tricky).join('')).toBe(tricky);
    // Without a segmenter each code point stands alone, which still never splits a surrogate pair.
    expect(splitCharacters('a\u{1F600}e\u{301}', null)).toEqual(['a', '\u{1F600}', 'e', '\u{301}']);
  });
});

describe('limits', () => {
  const numbered = Array.from({ length: 200 }, (_, index) => `line ${index}\n`);
  const forwards = numbered.join('');
  const backwards = numbered.toReversed().join('');

  it('stops with an explanation when the texts are too different to line up', async () => {
    // The same lines in the opposite order: every line occurs on both sides and
    // all but one has to move, which takes 398 edits.
    await expect(
      diffTexts(forwards, backwards, lines, { timeoutMs: 60_000, maxEdits: 100 }),
    ).rejects.toThrow(
      'These texts differ in too many places to line up. Compare shorter sections.',
    );
    await expect(
      diffTexts(forwards, backwards, words, { timeoutMs: 60_000, maxEdits: 100 }),
    ).rejects.toThrow(
      'These texts differ in too many places to line up word by word. Compare by lines, or compare shorter sections.',
    );
    await expect(
      diffTexts('abcdefghij'.repeat(20), 'jihgfedcba'.repeat(20), chars, {
        timeoutMs: 60_000,
        maxEdits: 10,
      }),
    ).rejects.toThrow(
      'These texts differ in too many places to line up character by character. Compare by words or lines, or compare shorter sections.',
    );
  });

  it('allows five seconds by default, as the page says', () => {
    expect(DIFF_LIMITS).toEqual({ timeoutMs: 5000, maxEdits: Infinity });
  });

  it('stops when the time allowed has run out', async () => {
    // A limit that has already passed, so the outcome does not depend on the machine.
    const expired = { ...DIFF_LIMITS, timeoutMs: -1 };
    await expect(diffTexts(forwards, backwards, lines, expired)).rejects.toMatchObject({
      name: 'ToolError',
      message: 'These texts differ in too many places to line up. Compare shorter sections.',
    });
    await expect(compareTexts(forwards, backwards, lines, expired)).rejects.toMatchObject({
      name: 'ToolError',
    });
  });

  it('finishes the same comparison when it is given room', async () => {
    const summary = await diffTexts(forwards, backwards, lines);
    expect(summary).toMatchObject({ added: 199, removed: 199, unchanged: 1, identical: false });
    expect(rebuild(summary.parts, 'original')).toBe(forwards);
    expect(rebuild(summary.parts, 'changed')).toBe(backwards);
  });

  it('needs no search at all for long texts whose lines were all rewritten', async () => {
    const count = 20_000;
    const monday = Array.from({ length: count }, (_, index) => `Mon 10:${index} job ${index} ok\n`);
    const tuesday = Array.from(
      { length: count },
      (_, index) => `Tue 11:${index} job ${index} failed\n`,
    );
    // No line occurs on both sides, so a budget of zero edits is enough. Lining
    // these up by search took tens of seconds and froze the page.
    const summary = await diffTexts(monday.join(''), tuesday.join(''), lines, {
      timeoutMs: 60_000,
      maxEdits: 0,
    });
    expect(summary.parts).toEqual([removed(monday.join('')), added(tuesday.join(''))]);
    expect(summary).toMatchObject({ added: count, removed: count, unchanged: 0, identical: false });
  });

  it('needs no search when the lines that changed are new on both sides', async () => {
    const count = 6000;
    const original = Array.from({ length: count }, (_, index) => `row ${index}\n`);
    const changed = original.map((line, index) => (index % 2 ? `edited ${index}\n` : line));
    const summary = await diffTexts(original.join(''), changed.join(''), lines, {
      timeoutMs: 60_000,
      maxEdits: 0,
    });
    expect(summary).toMatchObject({ added: 3000, removed: 3000, unchanged: 3000 });
    expect(summary.parts.slice(0, 4)).toEqual([
      same('row 0\n'),
      removed('row 1\n'),
      added('edited 1\n'),
      same('row 2\n'),
    ]);
    expect(rebuild(summary.parts, 'original')).toBe(original.join(''));
    expect(rebuild(summary.parts, 'changed')).toBe(changed.join(''));
  });
});

describe('unifiedDiff', () => {
  const patchOf = async (original: string, changed: string) =>
    unifiedDiff((await diffTexts(original, changed, lines)).parts);

  it('produces a patch with hunk headers', async () => {
    const patch = await patchOf('a\nb\nc\n', 'a\nB\nc\n');
    expect(patch).toContain('--- original');
    expect(patch).toContain('+++ changed');
    expect(patch).toContain('@@ -1,3 +1,3 @@');
    expect(patch).toContain('-b\n+B');
  });

  it('writes the whole patch in the standard format', async () => {
    expect(
      await patchOf('one\ntwo\nthree\nfour\nfive\nsix\n', 'one\ntwo\nthree\nfour\n5\nsix'),
    ).toBe(
      [
        '===================================================================',
        '--- original',
        '+++ changed',
        '@@ -2,5 +2,5 @@',
        ' two',
        ' three',
        ' four',
        '-five',
        '-six',
        '+5',
        '+six',
        '\\ No newline at end of file',
        '',
      ].join('\n'),
    );
  });

  const book = Array.from({ length: 40 }, (_, index) => `line ${index + 1}\n`);
  const edit = (changes: Record<number, string | null>) =>
    book.flatMap((line, index) => {
      const change = changes[index + 1];
      return change === undefined ? [line] : change === null ? [] : [change];
    });

  const cases: Record<string, [string, string]> = {
    'one changed line': ['a\nb\nc\n', 'a\nB\nc\n'],
    'changes far apart, in separate hunks': [
      book.join(''),
      edit({ 4: 'four\n', 30: null }).join(''),
    ],
    'changes six lines apart, in one hunk': [
      book.join(''),
      edit({ 10: 'ten\n', 17: 'x\n' }).join(''),
    ],
    'changes seven lines apart, in two hunks': [
      book.join(''),
      edit({ 10: 'ten\n', 18: 'x\n' }).join(''),
    ],
    'changes on the first and last lines': [
      book.join(''),
      edit({ 1: 'first\n', 40: 'last\n' }).join(''),
    ],
    'lines inserted in the middle': [
      book.join(''),
      edit({ 20: 'line 20\nextra a\nextra b\n' }).join(''),
    ],
    'everything added': ['', 'new\ntext\n'],
    'everything removed': ['old\ntext\n', ''],
    'no final newline on either side': ['a\nb\nc', 'a\nB\nc'],
    'final newline added': ['a\nb', 'a\nb\n'],
    'final newline removed': ['a\nb\n', 'a\nb'],
    'lines added after an unterminated last line': ['a\nb', 'a\nb\nc\nd'],
    'Windows line endings': ['a\r\nb\r\nc\r\n', 'a\r\nB\r\nc\r\n'],
    'blank lines': ['a\n\n\nb\n', 'a\n\nb\n\n'],
    'nothing in common': ['a\nb\n', 'c\nd\ne\n'],
  };

  for (const [name, [original, changed]] of Object.entries(cases)) {
    it(`matches the reference implementation and applies cleanly: ${name}`, async () => {
      const patch = await patchOf(original, changed);
      expect(patch).toBe(
        createTwoFilesPatch('original', 'changed', original, changed, undefined, undefined, {
          context: 3,
        }),
      );
      expect(applyPatch(original, patch)).toBe(changed);
    });
  }
});

describe('diffReadout', () => {
  it('summarises with correct singular and plural units', async () => {
    const readout = diffReadout(await diffTexts('a\nb\n', 'a\nc\nd\n', lines), 'lines');
    expect(readout.summary?.text).toBe('2 lines added, 1 line removed, 1 line unchanged.');
  });

  it('marks segments and includes the patch when given', async () => {
    const readout = diffReadout(await diffTexts('one two', 'one three', words), 'words', 'PATCH');
    const [changes, patch] = readout.sections;
    expect(changes?.kind === 'segments' && changes.segments.map((segment) => segment.tone)).toEqual(
      [undefined, 'remove', 'add'],
    );
    expect(patch).toMatchObject({ kind: 'code', text: 'PATCH' });
  });

  it('shows no sections when nothing changed', async () => {
    const readout = diffReadout(await diffTexts('x', 'x', chars), 'chars');
    expect(readout.sections).toEqual([]);
    expect(readout.summary?.tone).toBe('ok');
  });

  it('shows a spacing-only change instead of calling the texts identical', async () => {
    const readout = diffReadout(await diffTexts('a  b', 'a b', words), 'words');
    expect(readout.summary).toEqual({
      tone: 'info',
      text: 'No words were added or removed. Only spacing, punctuation or symbols differ.',
    });
    const [changes] = readout.sections;
    expect(changes?.kind === 'segments' && changes.segments).toEqual([
      { text: 'a' },
      { text: '  ', tone: 'remove' },
      { text: ' ', tone: 'add' },
      { text: 'b' },
    ]);
  });

  it('counts characters as people see them', async () => {
    const readout = diffReadout(
      await diffTexts('\u{1F1F5}\u{1F1F9} ole\u{301}', '\u{1F1F5}\u{1F1F1} ole', chars),
      'chars',
    );
    expect(readout.summary?.text).toBe(
      '2 characters added, 2 characters removed, 3 characters unchanged.',
    );
  });
});

describe('compareTexts', () => {
  const kinds = async (original: string, changed: string, options: DiffOptions) =>
    (await compareTexts(original, changed, options)).sections.map((section) => section.kind);

  it('adds a patch to an exact line comparison, built from the same comparison', async () => {
    const original = 'a\nb\nc\n';
    const changed = 'a\nB\nc\nd\n';
    const readout = await compareTexts(original, changed, lines);
    expect(readout.summary?.text).toBe('2 lines added, 1 line removed, 2 lines unchanged.');
    const [changes, patch] = readout.sections;
    expect(changes).toMatchObject({ kind: 'segments', title: 'Changes' });
    expect(patch).toEqual({
      kind: 'code',
      title: 'Unified diff',
      text: await unifiedDiff((await diffTexts(original, changed, lines)).parts),
    });
    expect(patch?.kind === 'code' && applyPatch(original, patch.text)).toBe(changed);
  });

  it('offers no patch when the comparison is not exact or not by line', async () => {
    expect(await kinds('a\nb\n', 'a\nc\n', lines)).toEqual(['segments', 'code']);
    expect(await kinds('a\nb\n', 'a\nc\n', { ...lines, ignoreCase: true })).toEqual(['segments']);
    expect(await kinds('a\nb\n', 'a\nc\n', { ...lines, ignoreWhitespace: true })).toEqual([
      'segments',
    ]);
    expect(await kinds('a\nb\n', 'a\nc\n', words)).toEqual(['segments']);
    expect(await kinds('a\nb\n', 'a\nc\n', chars)).toEqual(['segments']);
  });

  it('reports identical texts without sections', async () => {
    const readout = await compareTexts('same\n', 'same\n', lines);
    expect(readout).toEqual({
      summary: { tone: 'ok', text: 'The two texts are identical with the current settings.' },
      sections: [],
    });
  });

  it('reports a spacing-only change at word level', async () => {
    const readout = await compareTexts('one two three', 'one two\nthree', words);
    expect(readout.summary?.text).toBe(
      'No words were added or removed. Only spacing, punctuation or symbols differ.',
    );
    expect(readout.sections).toHaveLength(1);
  });
});
