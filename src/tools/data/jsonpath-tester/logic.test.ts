import { describe, expect, it } from 'vitest';
import type { Readout, ReadoutSection } from '@/lib/readout';
import {
  checkPath,
  describeLocation,
  previewValue,
  quoteName,
  RESULT_CHARS,
  runQuery,
  selectMatches,
  TABLE_ROWS,
  writeJson,
  type Options,
} from './logic';
import { s } from './strings';

const STORE = s.sample;

function options(path: string, copyAs: Options['copyAs'] = 'values'): Options {
  return { path, copyAs };
}

function section<K extends ReadoutSection['kind']>(
  readout: Readout,
  kind: K,
): Extract<ReadoutSection, { kind: K }> | undefined {
  return readout.sections.find((part) => part.kind === kind) as
    Extract<ReadoutSection, { kind: K }> | undefined;
}

function notes(readout: Readout): string[] {
  return readout.sections.flatMap((part) => (part.kind === 'note' ? [part.text] : []));
}

async function errorOf(promise: Promise<unknown> | (() => unknown)) {
  try {
    if (typeof promise === 'function') promise();
    else await promise;
  } catch (error) {
    return error as Error & { detail?: string };
  }
  throw new Error('expected an error');
}

describe('runQuery: known answers on the sample', () => {
  it('lists every title with its normalized path', async () => {
    const readout = await runQuery(STORE, options('$.store.book[*].title'));
    expect(readout.summary).toEqual({ tone: 'ok', text: '4 matches.' });
    expect(section(readout, 'table')?.rows).toEqual([
      ['1', "$['store']['book'][0]['title']", '"Sayings of the Century"'],
      ['2', "$['store']['book'][1]['title']", '"Sword of Honour"'],
      ['3', "$['store']['book'][2]['title']", '"Moby Dick"'],
      ['4', "$['store']['book'][3]['title']", '"The Lord of the Rings"'],
    ]);
    expect(JSON.parse(section(readout, 'code')!.text)).toEqual([
      'Sayings of the Century',
      'Sword of Honour',
      'Moby Dick',
      'The Lord of the Rings',
    ]);
  });

  it('finds every price at any depth with ..', async () => {
    const readout = await runQuery(STORE, options('$..price'));
    expect(JSON.parse(section(readout, 'code')!.text)).toEqual([8.95, 12.99, 8.99, 22.99, 19.95]);
    expect(readout.summary?.text).toBe('5 matches.');
  });

  it('handles negative indexes, unions and slices', async () => {
    const titles = async (path: string) =>
      JSON.parse(section(await runQuery(STORE, options(`${path}.title`)), 'code')!.text);
    expect(await titles('$.store.book[-1:]')).toEqual(['The Lord of the Rings']);
    expect(await titles('$.store.book[0,2]')).toEqual(['Sayings of the Century', 'Moby Dick']);
    expect(await titles('$.store.book[1:3]')).toEqual(['Sword of Honour', 'Moby Dick']);
    expect(await titles('$.store.book[::-1]')).toEqual([
      'The Lord of the Rings',
      'Moby Dick',
      'Sword of Honour',
      'Sayings of the Century',
    ]);
  });

  it('steps back to the parent with ^, the safe stand-in for an existence filter', async () => {
    const readout = await runQuery(STORE, options('$..book[*].isbn^', 'paths'));
    expect(section(readout, 'code')?.text).toBe("$['store']['book'][2]\n$['store']['book'][3]");
  });

  it('gives property names with ~', async () => {
    const readout = await runQuery(STORE, options('$.opening.*~'));
    expect(JSON.parse(section(readout, 'code')!.text)).toEqual(['weekdays', 'saturday']);
  });

  it('copies JSON Pointers', async () => {
    const readout = await runQuery(STORE, options('$.store.bicycle.*', 'pointers'));
    expect(section(readout, 'code')?.text).toBe('/store/bicycle/color\n/store/bicycle/price');
  });

  it('selects the root with $', async () => {
    const readout = await runQuery('[1,2]', options('$'));
    expect(section(readout, 'table')?.rows).toEqual([['1', '$', '[1,2]']]);
  });

  it('says plainly when nothing matches', async () => {
    const readout = await runQuery(STORE, options('$.store.magazine'));
    expect(readout.summary).toEqual({ tone: 'warn', text: s.noMatches });
    expect(section(readout, 'table')).toBeUndefined();
  });

  it('notes the engine reading length off an array', async () => {
    const readout = await runQuery(STORE, options('$.store.book.length'));
    expect(JSON.parse(section(readout, 'code')!.text)).toEqual([4]);
    expect(notes(readout)).toContain(s.lengthNote);
  });

  it('notes the engine reading length off a string', async () => {
    const readout = await runQuery(STORE, options('$.store.name.length'));
    expect(JSON.parse(section(readout, 'code')!.text)).toEqual([12]);
    expect(notes(readout)).toContain(s.lengthNote);
    expect(notes(await runQuery('"abc"', options('$.length')))).toContain(s.lengthNote);
  });

  it('notes the engine picking a character out of a string by index', async () => {
    const readout = await runQuery(STORE, options('$.store.name[0]'));
    expect(JSON.parse(section(readout, 'code')!.text)).toEqual(['C']);
    expect(notes(readout)).toContain(s.lengthNote);
  });

  it('explains a bracket the library cannot read instead of failing unexpectedly', async () => {
    for (const path of ['$.store.book[@]', '$.store.book[*][@]']) {
      const error = await errorOf(runQuery(STORE, options(path)));
      expect(error.name, path).toBe('ToolError');
      expect(error.message, path).toBe(s.unreadablePath);
    }
  });
});

describe('runQuery: falsy and scalar roots', () => {
  it.each([['null'], ['false'], ['0'], ['""']])('matches %s only at $', async (doc) => {
    const root = await runQuery(doc, options('$'));
    expect(JSON.parse(section(root, 'code')!.text)).toEqual([JSON.parse(doc)]);
    const child = await runQuery(doc, options('$.a'));
    expect(child.summary?.tone).toBe('warn');
  });

  it('finds nothing under a truthy scalar', async () => {
    expect((await runQuery('42', options('$..*'))).summary?.text).toBe(s.noMatches);
  });
});

describe('runQuery: Unicode and awkward keys', () => {
  const doc = JSON.stringify({
    "it's": 1,
    'a/b~c': 2,
    'back\\slash': 3,
    'tab\there': 4,
    'émoji😀': ['日本'],
    '': 5,
    '0': 'key, not index',
  });

  it('escapes names in normalized paths as RFC 9535 does', async () => {
    const readout = await runQuery(doc, options('$.*', 'paths'));
    expect(section(readout, 'code')?.text.split('\n')).toEqual([
      "$['0']",
      "$['it\\'s']",
      "$['a/b~c']",
      "$['back\\\\slash']",
      "$['tab\\there']",
      "$['émoji😀']",
      "$['']",
    ]);
  });

  it('escapes JSON Pointers as RFC 6901 does', async () => {
    const readout = await runQuery(doc, options("$['a/b~c']", 'pointers'));
    expect(section(readout, 'code')?.text).toBe('/a~1b~0c');
  });

  it('reads astral and CJK values intact', async () => {
    const readout = await runQuery(doc, options("$['émoji😀'][0]"));
    expect(JSON.parse(section(readout, 'code')!.text)).toEqual(['日本']);
  });

  it('tells an object key that looks like a number from an index', () => {
    expect(describeLocation({ '0': { a: 1 } }, '/0/a').path).toBe("$['0']['a']");
    expect(describeLocation([{ a: 1 }], '/0/a').path).toBe("$[0]['a']");
  });

  it('quotes control characters', () => {
    expect(quoteName('a\u0001b\nc')).toBe("'a\\u0001b\\nc'");
  });
});

describe('runQuery: hostile input', () => {
  it('keeps a key named __proto__ as an ordinary member', async () => {
    const readout = await runQuery(
      '{"__proto__": {"polluted": true}}',
      options('$.__proto__.polluted'),
    );
    expect(JSON.parse(section(readout, 'code')!.text)).toEqual([true]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('does not reach inherited properties', async () => {
    const readout = await runQuery('{"a": 1}', options('$.constructor'));
    expect(readout.summary?.tone).toBe('warn');
  });

  it('reports a document too deep for recursive descent instead of crashing', async () => {
    const depth = 50_000;
    const doc = '{"a":'.repeat(depth) + '1' + '}'.repeat(depth);
    const error = await errorOf(runQuery(doc, options('$..a')));
    expect(error.message).toBe(s.tooDeep);
  });

  it('never evaluates a filter, even one that slips past the check', async () => {
    const error = await errorOf(selectMatches({ a: [1] }, '$.a[0,(@.length-1)]'));
    expect(error.message).toBe(s.scriptOff);
  });
});

describe('runQuery: large results', () => {
  it('caps the table rows but counts every match', async () => {
    const doc = JSON.stringify(Array.from({ length: 1200 }, (_, i) => i));
    const readout = await runQuery(doc, options('$[*]'));
    expect(readout.summary?.text).toBe('1,200 matches.');
    const table = section(readout, 'table')!;
    expect(table.rows).toHaveLength(TABLE_ROWS);
    expect(table.title).toBe(s.firstMatches(TABLE_ROWS));
    expect(JSON.parse(section(readout, 'code')!.text)).toHaveLength(1200);
  });

  it('cuts the copyable result short, and says so, rather than building gigabytes', async () => {
    const big = 'x'.repeat(600_000);
    const doc = JSON.stringify([big, big, big, big, big]);
    const readout = await runQuery(doc, options('$[*]'));
    const result = section(readout, 'code')!.text;
    expect(result.length).toBeLessThanOrEqual(RESULT_CHARS);
    expect(JSON.parse(result)).toHaveLength(3);
    expect(notes(readout)).toContain(s.resultTruncated(3, 5));
    expect(section(readout, 'table')!.rows[0]![2]).toHaveLength(161);
  });

  it('warns about integers that lose precision and repeated keys', async () => {
    const readout = await runQuery('{"id": 12345678901234567890, "a": 1, "a": 2}', options('$.a'));
    expect(notes(readout)).toEqual([s.unsafeIntegers(1), s.duplicateKeys(1)]);
    expect(JSON.parse(section(readout, 'code')!.text)).toEqual([2]);
  });
});

describe('runQuery: errors a person will see', () => {
  it('reports invalid JSON with its line and column', async () => {
    const error = await errorOf(runQuery('{\n  "a": 1,\n  "b" 2\n}', options('$.a')));
    expect(error.message).toBe(s.invalidJson(3, 7, '2'));
  });

  it('reports a document that ends too early', async () => {
    const error = await errorOf(runQuery('{"a": [1, 2', options('$.a')));
    expect(error.message).toBe(s.invalidJson(1, 12, ''));
  });

  it('asks for a document when there is none', async () => {
    expect((await errorOf(runQuery('  \n', options('$')))).message).toBe(s.emptyDocument);
  });
});

describe('checkPath', () => {
  it('accepts and trims valid paths', () => {
    expect(checkPath('  $.store.book[0]  ')).toBe('$.store.book[0]');
    expect(checkPath("$['a]b']")).toBe("$['a]b']");
    expect(checkPath('$["it\\"s"]')).toBe('$["it\\"s"]');
  });

  it('asks for a path when there is none', async () => {
    expect((await errorOf(() => checkPath('   '))).message).toBe(s.enterPath);
  });

  it('requires the root and suggests the fixed path', async () => {
    const error = await errorOf(() => checkPath('store.book'));
    expect(error.message).toBe(s.mustStartWithDollar);
    expect(error.detail).toBe(s.mustStartWithDollarDetail('$.store.book'));
    expect((await errorOf(() => checkPath('[0]'))).detail).toBe(
      s.mustStartWithDollarDetail('$[0]'),
    );
  });

  it('finds unclosed and stray brackets and quotes', async () => {
    expect((await errorOf(() => checkPath('$.a[0'))).message).toBe(s.unclosedBracket(4));
    expect((await errorOf(() => checkPath('$.a]'))).message).toBe(s.unexpectedClose(']', 4));
    expect((await errorOf(() => checkPath("$['a]"))).message).toBe(s.unclosedQuote(3));
    expect((await errorOf(() => checkPath('$.a[]'))).message).toBe(s.emptyBrackets(4));
    expect((await errorOf(() => checkPath('$.😀[0'))).message).toBe(s.unclosedBracket(4));
  });

  it('refuses filters and script expressions with a safe alternative', async () => {
    const filter = await errorOf(() => checkPath('$..book[?(@.price < 10)]'));
    expect(filter.message).toBe(s.filtersOff);
    expect(filter.detail).toBe(s.filtersOffDetail);
    expect((await errorOf(() => checkPath('$..book[?@.isbn]'))).message).toBe(s.filtersOff);
    const script = await errorOf(() => checkPath('$..book[ (@.length-1)]'));
    expect(script.message).toBe(s.scriptOff);
    expect(script.detail).toBe(s.scriptOffDetail);
  });

  it('refuses a path that ends with a dot', async () => {
    expect((await errorOf(() => checkPath('$.'))).message).toBe(s.trailingDot);
    expect((await errorOf(() => checkPath('$.a..'))).message).toBe(s.trailingDot);
  });
});

describe('writeJson and previewValue', () => {
  it('matches JSON.stringify when within the limit', () => {
    const value = { a: [1, { b: null }, 'x'], c: {}, d: [], e: 'é😀' };
    expect(writeJson(value, '', 1e6)).toEqual({ text: JSON.stringify(value), complete: true });
    expect(writeJson(value, '  ', 1e6).text).toBe(JSON.stringify(value, null, 2));
  });

  it('stops early on a huge value', () => {
    const { text, complete } = writeJson(
      Array.from({ length: 100_000 }, () => 'abc'),
      '',
      50,
    );
    expect(complete).toBe(false);
    expect(text.length).toBeLessThan(60);
    expect(previewValue('y'.repeat(500))).toBe(`"${'y'.repeat(159)}…`);
  });

  it('writes nesting deeper than the call stack allows', () => {
    let deep: unknown = 1;
    for (let i = 0; i < 100_000; i++) deep = [deep];
    const { text, complete } = writeJson(deep, '', 1e7);
    expect(complete).toBe(true);
    expect(text).toBe(`${'['.repeat(100_000)}1${']'.repeat(100_000)}`);
  });
});
