import { describe, expect, it } from 'vitest';
import type { DiffRow } from '@/engines/line-diff';
import { ToolError } from '@/lib/errors';
import { canonicalJson, compareTexts, foldRows, MAX_JSON_DEPTH, MAX_ROWS } from './logic';
import type { Options } from './options';

const base: Options = {
  view: 'split',
  ignoreCase: false,
  ignoreWhitespace: false,
  asJson: false,
  showUnchanged: false,
};

function same(n: number): DiffRow {
  return { kind: 'same', left: n, right: n, leftText: `l${n}`, rightText: `l${n}` };
}

function caught(fn: () => unknown): ToolError {
  try {
    fn();
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

describe('foldRows', () => {
  it('keeps three unchanged lines around each change and folds the rest', () => {
    const rows: DiffRow[] = [
      ...Array.from({ length: 10 }, (_, i) => same(i + 1)),
      { kind: 'add', right: 11, text: 'new' },
      ...Array.from({ length: 10 }, (_, i) => same(i + 11)),
    ];
    const folded = foldRows(rows);
    expect(folded.map((row) => row.kind)).toEqual([
      'skip',
      'same',
      'same',
      'same',
      'add',
      'same',
      'same',
      'same',
      'skip',
    ]);
    expect(folded[0]).toEqual({ kind: 'skip', count: 7 });
    expect(folded[8]).toEqual({ kind: 'skip', count: 7 });
  });

  it('does not fold a gap shorter than the context on both sides', () => {
    const rows: DiffRow[] = [
      { kind: 'remove', left: 1, text: 'a' },
      ...Array.from({ length: 6 }, (_, i) => same(i + 2)),
      { kind: 'remove', left: 8, text: 'b' },
    ];
    expect(foldRows(rows).some((row) => row.kind === 'skip')).toBe(false);
  });

  it('folds everything away when nothing changed', () => {
    expect(foldRows([same(1), same(2)])).toEqual([]);
    expect(foldRows([])).toEqual([]);
  });
});

describe('canonicalJson', () => {
  it('sorts keys at every depth and indents by two spaces', () => {
    expect(canonicalJson('{"b":1,"a":{"d":[1,{"z":0,"y":null}],"c":"é🎉"}}', 'original')).toBe(
      '{\n  "a": {\n    "c": "é🎉",\n    "d": [\n      1,\n      {\n        "y": null,\n        "z": 0\n      }\n    ]\n  },\n  "b": 1\n}',
    );
  });

  it('keeps a __proto__ key and empty containers', () => {
    expect(canonicalJson('{"__proto__": {"x": 1}, "e": [], "o": {}}', 'original')).toBe(
      '{\n  "__proto__": {\n    "x": 1\n  },\n  "e": [],\n  "o": {}\n}',
    );
  });

  it('names the side that is not valid JSON', () => {
    const error = caught(() => canonicalJson('{oops}', 'changed'));
    expect(error.message).toBe('The changed text is not valid JSON.');
    expect(error.detail).toBe('Turn off "Compare as JSON" to compare it as plain text.');
    expect(caught(() => canonicalJson('[', 'original')).message).toBe(
      'The original text is not valid JSON.',
    );
  });

  it('refuses nesting beyond the limit', () => {
    const deep = '['.repeat(MAX_JSON_DEPTH + 2) + ']'.repeat(MAX_JSON_DEPTH + 2);
    expect(caught(() => canonicalJson(deep, 'original')).message).toBe(
      'The original JSON is nested too deeply to compare.',
    );
  });

  it('leaves blank input blank', () => {
    expect(canonicalJson('  ', 'original')).toBe('');
  });
});

describe('compareTexts', () => {
  it('counts added, removed and changed lines', async () => {
    const result = await compareTexts('a\nb\nc', 'a\nB\nc\nd', base);
    expect(result).toMatchObject({ added: 1, removed: 0, changed: 1, identical: false });
    expect(result.rows.map((row) => row.kind)).toEqual(['same', 'change', 'same', 'add']);
  });

  it('honours ignore case and ignore whitespace', async () => {
    expect((await compareTexts('Hello  World', 'hello world', base)).identical).toBe(false);
    expect(
      (
        await compareTexts('Hello  World', 'hello world', {
          ...base,
          ignoreCase: true,
          ignoreWhitespace: true,
        })
      ).identical,
    ).toBe(true);
  });

  it('compares JSON by content when asked, ignoring key order and layout', async () => {
    const a = '{"name":"x","port":80,"tags":["a"]}';
    const b = '{\n  "tags": ["a"],\n  "port": 8080,\n  "name": "x"\n}';
    expect((await compareTexts(a, b, base)).identical).toBe(false);
    const result = await compareTexts(a, b, { ...base, asJson: true });
    expect(result).toMatchObject({ changed: 1, added: 0, removed: 0 });
    const change = result.rows.find((row) => row.kind === 'change');
    if (change?.kind !== 'change') throw new Error('expected a changed row');
    expect(change.before.map((part) => part.text).join('')).toBe('  "port": 80,');
    expect(change.before.some((part) => part.changed)).toBe(false);
    expect(change.after.filter((part) => part.changed).map((part) => part.text)).toEqual(['80']);
  });

  it('shows every row when asked, and folds otherwise', async () => {
    const a = Array.from({ length: 30 }, (_, i) => `line ${i}`).join('\n');
    const b = a.replace('line 15', 'line fifteen');
    expect((await compareTexts(a, b, { ...base, showUnchanged: true })).rows).toHaveLength(30);
    expect((await compareTexts(a, b, base)).rows).toHaveLength(9);
  });

  it('reports identical texts with no rows', async () => {
    expect(await compareTexts('same\n', 'same\n', base)).toEqual({
      rows: [],
      added: 0,
      removed: 0,
      changed: 0,
      identical: true,
      total: 0,
    });
  });

  it('caps the rows drawn and says how many there were', async () => {
    const a = Array.from({ length: MAX_ROWS + 500 }, (_, i) => `l${i}`).join('\n');
    const result = await compareTexts(a, '', base);
    expect(result.rows).toHaveLength(MAX_ROWS);
    expect(result.total).toBe(MAX_ROWS + 500);
    expect(result.removed).toBe(MAX_ROWS + 500);
  });
});
