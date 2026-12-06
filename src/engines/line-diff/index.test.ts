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
});
