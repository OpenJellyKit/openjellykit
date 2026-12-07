import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { diffLines, graphemes, splitLines, type DiffRow } from './index';

const exact = { ignoreCase: false, ignoreWhitespace: false };

/** Rebuilds a side of the comparison from the rows. */
function side(rows: DiffRow[], which: 'left' | 'right'): string[] {
  const out: string[] = [];
  for (const row of rows) {
    if (row.kind === 'same') out.push(which === 'left' ? row.leftText : row.rightText);
    else if (row.kind === 'change')
      out.push((which === 'left' ? row.before : row.after).map((part) => part.text).join(''));
    else if (row.kind === 'remove' && which === 'left') out.push(row.text);
    else if (row.kind === 'add' && which === 'right') out.push(row.text);
  }
  return out;
}

describe('splitLines', () => {
  it('splits on every line ending and ignores a final one', () => {
    expect(splitLines('a\r\nb\rc\nd\n')).toEqual(['a', 'b', 'c', 'd']);
    expect(splitLines('')).toEqual([]);
    expect(splitLines('\n')).toEqual(['']);
  });
});

describe('graphemes', () => {
  it('keeps emoji sequences and combining marks whole', () => {
    expect(graphemes('é👩‍👩‍👧🇵🇹')).toEqual(['é', '👩‍👩‍👧', '🇵🇹']);
  });
});

describe('diffLines', () => {
  it('finds added, removed and changed lines', async () => {
    const result = await diffLines('one\ntwo\nthree\nfour', 'one\n2\nthree\nfive\nsix', exact);
    expect(result.rows.map((row) => row.kind)).toEqual(['same', 'change', 'same', 'change', 'add']);
    expect(result).toMatchObject({ added: 1, removed: 0, changed: 2 });
  });

  it('marks only the characters that changed', async () => {
    const { rows } = await diffLines('const total = 10;', 'const total = 12;', exact);
    expect(rows[0]).toEqual({
      kind: 'change',
      left: 1,
      right: 1,
      before: [
        { text: 'const total = 1', changed: false },
        { text: '0', changed: true },
        { text: ';', changed: false },
      ],
      after: [
        { text: 'const total = 1', changed: false },
        { text: '2', changed: true },
        { text: ';', changed: false },
      ],
    });
  });

  it('never splits an emoji or accent in a highlight', async () => {
    const { rows } = await diffLines('👩‍👩‍👧 café', '👩‍👩‍👦 cafe', exact);
    const row = rows[0];
    expect(row?.kind).toBe('change');
    if (row?.kind !== 'change') return;
    expect(row.before.filter((p) => p.changed).map((p) => p.text)).toEqual(['👩‍👩‍👧', 'é']);
    expect(row.after.filter((p) => p.changed).map((p) => p.text)).toEqual(['👩‍👩‍👦', 'e']);
  });

  it('marks a rewritten line as a whole', async () => {
    const { rows } = await diffLines('the quick brown fox', 'lazy dogs sleep all day', exact);
    expect(rows[0]).toMatchObject({
      before: [{ text: 'the quick brown fox', changed: true }],
      after: [{ text: 'lazy dogs sleep all day', changed: true }],
    });
  });

  it('can ignore case and whitespace changes', async () => {
    const a = 'Hello World\n  indented\tline';
    const b = 'hello world\nindented line  ';
    expect((await diffLines(a, b, exact)).changed).toBe(2);
    expect((await diffLines(a, b, { ignoreCase: true, ignoreWhitespace: true })).changed).toBe(0);
    expect((await diffLines(a, b, { ignoreCase: true, ignoreWhitespace: false })).changed).toBe(1);
  });

  it('keeps both texts recoverable from the rows', async () => {
    const a = 'alpha\nbeta\ngamma\ndelta\n日本語\n';
    const b = 'alpha\nBETA\ngamma\nepsilon\nzeta\n日本\n';
    const { rows } = await diffLines(a, b, exact);
    expect(side(rows, 'left')).toEqual(splitLines(a));
    expect(side(rows, 'right')).toEqual(splitLines(b));
  });

  it('handles empty sides', async () => {
    expect(await diffLines('', '', exact)).toEqual({ rows: [], added: 0, removed: 0, changed: 0 });
    expect((await diffLines('', 'a\nb', exact)).added).toBe(2);
    expect((await diffLines('a\nb', '', exact)).removed).toBe(2);
  });

  it('numbers lines on both sides', async () => {
    const { rows } = await diffLines('x\na\nb', 'a\nb\ny', exact);
    expect(rows).toEqual([
      { kind: 'remove', left: 1, text: 'x' },
      { kind: 'same', left: 2, right: 1, leftText: 'a', rightText: 'a' },
      { kind: 'same', left: 3, right: 2, leftText: 'b', rightText: 'b' },
      { kind: 'add', right: 3, text: 'y' },
    ]);
  });

  it('compares large, similar files quickly', async () => {
    const lines = Array.from({ length: 20000 }, (_, i) => `line ${i}`);
    const edited = [...lines];
    edited[500] = 'changed';
    edited.splice(15000, 1);
    const started = Date.now();
    const result = await diffLines(lines.join('\n'), edited.join('\n'), exact);
    expect(Date.now() - started).toBeLessThan(3000);
    expect(result).toMatchObject({ changed: 1, removed: 1, added: 0 });
  });

  it('gives up with a message when the texts are too different to compare in time', async () => {
    const a = Array.from({ length: 4000 }, (_, i) => `a${i}`).join('\n');
    const b = Array.from({ length: 4000 }, (_, i) => `b${i}`).join('\n');
    await expect(diffLines(a, b, { ...exact, timeoutMs: 1 })).rejects.toBeInstanceOf(ToolError);
  });

  describe('UTF-16 prefix/suffix trimming and Unicode boundary safety', () => {
    function hasLoneSurrogate(text: string): boolean {
      for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        if (code >= 0xd800 && code <= 0xdbff) {
          const next = text.charCodeAt(i + 1);
          if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
          i++;
        } else if (code >= 0xdc00 && code <= 0xdfff) {
          return true;
        }
      }
      return false;
    }

    it('never splits surrogate pairs sharing a high or low surrogate at trim boundaries', async () => {
      // 😀 (\uD83D\uDE00) vs 😁 (\uD83D\uDE01) share high surrogate \uD83D.
      const high = await diffLines('prefix 😀 suffix', 'prefix 😁 suffix', exact);
      const highRow = high.rows[0];
      expect(highRow?.kind).toBe('change');
      if (highRow?.kind !== 'change') return;
      expect(highRow.before).toEqual([
        { text: 'prefix ', changed: false },
        { text: '😀', changed: true },
        { text: ' suffix', changed: false },
      ]);
      expect(highRow.after).toEqual([
        { text: 'prefix ', changed: false },
        { text: '😁', changed: true },
        { text: ' suffix', changed: false },
      ]);

      // \uD83D\uDC00 vs \uD83E\uDC00 share low surrogate \uDC00.
      const low = await diffLines('a\uD83D\uDC00z', 'a\uD83E\uDC00z', exact);
      const lowRow = low.rows[0];
      expect(lowRow?.kind).toBe('change');
      if (lowRow?.kind !== 'change') return;
      expect(lowRow.before).toEqual([
        { text: 'a', changed: false },
        { text: '\uD83D\uDC00', changed: true },
        { text: 'z', changed: false },
      ]);
      expect(lowRow.after).toEqual([
        { text: 'a', changed: false },
        { text: '\uD83E\uDC00', changed: true },
        { text: 'z', changed: false },
      ]);
      for (const seg of [...highRow.before, ...highRow.after, ...lowRow.before, ...lowRow.after]) {
        expect(hasLoneSurrogate(seg.text)).toBe(false);
      }
    });

    it('never splits combining diacritics at prefix or suffix boundaries', async () => {
      // NFD e + combining acute vs plain e at prefix boundary.
      const prefixCase = await diffLines('order cafe\u0301', 'order cafe', exact);
      const prefixRow = prefixCase.rows[0];
      expect(prefixRow?.kind).toBe('change');
      if (prefixRow?.kind !== 'change') return;
      expect(prefixRow.before).toEqual([
        { text: 'order caf', changed: false },
        { text: 'e\u0301', changed: true },
      ]);
      expect(prefixRow.after).toEqual([
        { text: 'order caf', changed: false },
        { text: 'e', changed: true },
      ]);

      // Different base letters sharing the same combining mark at suffix boundary.
      const suffixCase = await diffLines('e\u0301 tail', 'a\u0301 tail', exact);
      const suffixRow = suffixCase.rows[0];
      expect(suffixRow?.kind).toBe('change');
      if (suffixRow?.kind !== 'change') return;
      expect(suffixRow.before).toEqual([
        { text: 'e\u0301', changed: true },
        { text: ' tail', changed: false },
      ]);
      expect(suffixRow.after).toEqual([
        { text: 'a\u0301', changed: true },
        { text: ' tail', changed: false },
      ]);
    });

    it('never splits ZWJ emojis, skin-tone modifiers, or flag sequences at trim boundaries', async () => {
      // ZWJ shared prefix (👩\u200D👩\u200D\uD83D) and shared suffix (\u200D👩\u200D👧).
      const zwjPrefix = await diffLines('hi 👩‍👩‍👧!', 'hi 👩‍👩‍👦!', exact);
      const zwjSuffix = await diffLines('👨‍👩‍👧 ok', '👩‍👩‍👧 ok', exact);
      const skinTone = await diffLines('rate 👍🏽!', 'rate 👍🏿!', exact);
      const flags = await diffLines('🇵🇹🇺🇸', '🇵🇹🇺🇰', exact);

      const assertSegments = (
        row: DiffRow | undefined,
        before: { text: string; changed: boolean }[],
        after: { text: string; changed: boolean }[],
      ) => {
        expect(row?.kind).toBe('change');
        if (row?.kind !== 'change') return;
        expect(row.before).toEqual(before);
        expect(row.after).toEqual(after);
        for (const seg of [...row.before, ...row.after]) {
          expect(hasLoneSurrogate(seg.text)).toBe(false);
        }
      };

      assertSegments(
        zwjPrefix.rows[0],
        [
          { text: 'hi ', changed: false },
          { text: '👩‍👩‍👧', changed: true },
          { text: '!', changed: false },
        ],
        [
          { text: 'hi ', changed: false },
          { text: '👩‍👩‍👦', changed: true },
          { text: '!', changed: false },
        ],
      );
      assertSegments(
        zwjSuffix.rows[0],
        [
          { text: '👨‍👩‍👧', changed: true },
          { text: ' ok', changed: false },
        ],
        [
          { text: '👩‍👩‍👧', changed: true },
          { text: ' ok', changed: false },
        ],
      );
      assertSegments(
        skinTone.rows[0],
        [
          { text: 'rate ', changed: false },
          { text: '👍🏽', changed: true },
          { text: '!', changed: false },
        ],
        [
          { text: 'rate ', changed: false },
          { text: '👍🏿', changed: true },
          { text: '!', changed: false },
        ],
      );
      assertSegments(
        flags.rows[0],
        [
          { text: '🇵🇹', changed: false },
          { text: '🇺🇸', changed: true },
        ],
        [
          { text: '🇵🇹', changed: false },
          { text: '🇺🇰', changed: true },
        ],
      );
    });

    it('highlights a small edit inside a massive minified line beyond MAX_CHAR_DIFF', async () => {
      const head = '{"items":[' + '{"k":"v","n":1},'.repeat(1500);
      const tail = '{"k":"v","n":2},'.repeat(1500) + ']}';
      const before = `${head}"status":"off",${tail}`;
      const after = `${head}"status":"run",${tail}`;
      const started = performance.now();
      const result = await diffLines(before, after, exact);
      expect(performance.now() - started).toBeLessThan(200);
      const row = result.rows[0];
      expect(row?.kind).toBe('change');
      if (row?.kind !== 'change') return;
      expect(row.before.filter((p) => p.changed).map((p) => p.text)).toEqual(['off']);
      expect(row.after.filter((p) => p.changed).map((p) => p.text)).toEqual(['run']);
      expect(side(result.rows, 'left')).toEqual([before]);
      expect(side(result.rows, 'right')).toEqual([after]);
    });
  });

  describe('global char-diff time budget', () => {
    it('falls back cleanly to whole-line spans when charDiffBudgetMs is 0', async () => {
      const a = 'same\nconst total = 10;\nconst count = 1;\nremoved\nend';
      const b = 'same\nconst total = 12;\nconst count = 2;\nadded\nend';
      const result = await diffLines(a, b, { ...exact, charDiffBudgetMs: 0 });
      expect(side(result.rows, 'left')).toEqual(splitLines(a));
      expect(side(result.rows, 'right')).toEqual(splitLines(b));
      const changes = result.rows.filter((row) => row.kind === 'change');
      expect(changes.length).toBeGreaterThanOrEqual(2);
      for (const row of changes) {
        expect(row.before).toEqual([
          { text: row.before.map((s) => s.text).join(''), changed: true },
        ]);
        expect(row.after).toEqual([{ text: row.after.map((s) => s.text).join(''), changed: true }]);
      }
    });

    it('bounds total intra-line diff time on many complex modified lines', async () => {
      const makeLine = (i: number, salt: string) =>
        Array.from({ length: 80 }, (_, k) => `${salt}_${(i * 31 + k * 17) % 97}`).join(',');
      const a = Array.from({ length: 400 }, (_, i) => `k${i}:${makeLine(i, 'a')}`).join('\n');
      const b = Array.from({ length: 400 }, (_, i) => `k${i}:${makeLine(i, 'b')}`).join('\n');
      const started = performance.now();
      const result = await diffLines(a, b, { ...exact, charDiffBudgetMs: 10 });
      expect(performance.now() - started).toBeLessThan(1000);
      expect(result.changed).toBe(400);
      expect(side(result.rows, 'left')).toEqual(splitLines(a));
      expect(side(result.rows, 'right')).toEqual(splitLines(b));
    });
  });

  describe('similarity-based hunk pairing', () => {
    it('pairs a modified line accurately when new lines are inserted before it', async () => {
      const original = ['header', 'const total = computePrice(items, tax);', 'footer'].join('\n');
      const changed = [
        'header',
        '// Apply seasonal discount',
        'const discount = 0.15;',
        'const total = computePrice(items, tax, discount);',
        'footer',
      ].join('\n');

      const result = await diffLines(original, changed, exact);
      expect(result.rows.map((row) => row.kind)).toEqual(['same', 'add', 'add', 'change', 'same']);
      expect(result).toMatchObject({ added: 2, removed: 0, changed: 1 });
      const change = result.rows[3];
      expect(change?.kind).toBe('change');
      if (change?.kind !== 'change') return;
      expect(change.left).toBe(2);
      expect(change.right).toBe(4);
      expect(change.before.some((p) => p.changed)).toBe(false);
      expect(change.after.filter((p) => p.changed).map((p) => p.text)).toEqual([', discount']);
    });

    it('preserves monotone order across mixed deletions, insertions, and edits in one hunk', async () => {
      const original = [
        'top',
        'const obsoleteFlag = true;',
        'const alphaValue = 10;',
        'const betaValue = 20;',
        'bottom',
      ].join('\n');
      const changed = [
        'top',
        'const alphaValue = 15;',
        'const insertedMiddle = 99;',
        'const betaValue = 25;',
        'bottom',
      ].join('\n');

      const result = await diffLines(original, changed, exact);
      expect(result.rows.map((row) => row.kind)).toEqual([
        'same',
        'remove',
        'change',
        'add',
        'change',
        'same',
      ]);
      expect(result).toMatchObject({ added: 1, removed: 1, changed: 2 });
      expect(side(result.rows, 'left')).toEqual(splitLines(original));
      expect(side(result.rows, 'right')).toEqual(splitLines(changed));
    });

    it('falls back cleanly to positional pairing when a hunk exceeds maxPairLines', async () => {
      const original = Array.from({ length: 6 }, (_, i) => `item_${i} = old_val_${i}`).join('\n');
      const changed = [
        'completely_new_line_a',
        'completely_new_line_b',
        ...Array.from({ length: 6 }, (_, i) => `item_${i} = new_val_${i}`),
      ].join('\n');

      const result = await diffLines(original, changed, { ...exact, maxPairLines: 4 });
      expect(result).toMatchObject({ changed: 6, added: 2, removed: 0 });
      expect(side(result.rows, 'left')).toEqual(splitLines(original));
      expect(side(result.rows, 'right')).toEqual(splitLines(changed));
    });
  });

  it('diffs 5,000 minified long lines rapidly', async () => {
    const pad = '{"payload":"' + 'abcdefghij'.repeat(120) + '",';
    const leftLines = Array.from({ length: 5000 }, (_, i) => `${pad}"id":${i},"ok":true}`);
    const rightLines = leftLines.map((line, i) =>
      i % 25 === 0 ? line.replace('"ok":true}', '"ok":false}') : line,
    );
    const started = performance.now();
    const result = await diffLines(leftLines.join('\n'), rightLines.join('\n'), exact);
    expect(performance.now() - started).toBeLessThan(1500);
    expect(result).toMatchObject({ changed: 200, added: 0, removed: 0 });
    const firstChange = result.rows.find((row) => row.kind === 'change');
    expect(firstChange?.kind).toBe('change');
    if (firstChange?.kind === 'change') {
      expect(firstChange.before.filter((p) => p.changed).map((p) => p.text)).toEqual(['tru']);
      expect(firstChange.after.filter((p) => p.changed).map((p) => p.text)).toEqual(['fals']);
    }
    expect(side(result.rows, 'left')).toEqual(leftLines);
    expect(side(result.rows, 'right')).toEqual(rightLines);
  });
});
