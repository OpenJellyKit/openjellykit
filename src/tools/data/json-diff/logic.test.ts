import { describe, expect, it } from 'vitest';
import { formatPath, parseJson, stringifyJson } from '@/engines/json-tree';
import type { Readout } from '@/lib/readout';
import { compareDocuments, diffJson, MAX_ROWS, preview } from './logic';
import type { Options } from './options';
import { s } from './strings';

type Row = [string, string, string?, string?];

/** The differences as [kind, path, before, after], compactly. */
function diff(a: string, b: string, arrays: Options['arrays'] = 'match'): Row[] {
  return diffJson(parseJson(a).value, parseJson(b).value, arrays).changes.map((change) => {
    const row: Row = [change.kind, formatPath(change.path)];
    if (change.before !== undefined) row[2] = stringifyJson(change.before);
    if (change.after !== undefined) row[3] = stringifyJson(change.after);
    return row.filter((cell) => cell !== undefined) as Row;
  });
}

function readout(a: string, b: string, arrays: Options['arrays'] = 'match'): Readout {
  const outcome = compareDocuments(a, b, { arrays });
  if (!outcome.ok) throw new Error(outcome.message);
  return outcome.readout;
}

describe('diffJson', () => {
  it('ignores key order and number spelling', () => {
    expect(diff('{"a":1,"b":{"c":[1,2.50]}}', '{"b":{"c":[1.0,25e-1]},"a":10E-1}')).toEqual([]);
  });

  it('lists added, removed and changed paths', () => {
    // Added rows carry only the new value, removed rows only the old one.
    expect(
      diff('{"a":1,"b":2,"c":{"d":true}}', '{"a":1,"c":{"d":false,"e":null},"f":"x"}'),
    ).toEqual([
      ['removed', '$.b', '2'],
      ['changed', '$.c.d', 'true', 'false'],
      ['added', '$.c.e', 'null'],
      ['added', '$.f', '"x"'],
    ]);
  });

  it('reports a change of type as a change', () => {
    expect(diff('{"a":"1"}', '{"a":1}')).toEqual([['changed', '$.a', '"1"', '1']]);
    expect(diff('{"a":[1]}', '{"a":{"0":1}}')).toEqual([['changed', '$.a', '[1]', '{"0":1}']]);
    expect(diff('1', '2')).toEqual([['changed', '$', '1', '2']]);
  });

  it('tells apart long numbers that round to the same double', () => {
    expect(diff('[12345678901234567890]', '[12345678901234567891]')).toEqual([
      ['changed', '$[0]', '12345678901234567890', '12345678901234567891'],
    ]);
  });

  it('matches moved items so an insertion is one change', () => {
    const a = '["a","b","c","d"]';
    const b = '["a","x","b","c","d"]';
    expect(diff(a, b, 'match')).toEqual([['added', '$[1]', '"x"']]);
    expect(diff(a, b, 'index')).toEqual([
      ['changed', '$[1]', '"b"', '"x"'],
      ['changed', '$[2]', '"c"', '"b"'],
      ['changed', '$[3]', '"d"', '"c"'],
      ['added', '$[4]', '"d"'],
    ]);
  });

  it('pairs an edited item with its replacement and recurses into it', () => {
    const a = '[{"id":1,"v":"a"},{"id":2,"v":"b"},{"id":3,"v":"c"}]';
    const b = '[{"id":1,"v":"a"},{"id":2,"v":"B"},{"id":3,"v":"c"},{"id":4,"v":"d"}]';
    expect(diff(a, b)).toEqual([
      ['changed', '$[1].v', '"b"', '"B"'],
      ['added', '$[3]', '{"id":4,"v":"d"}'],
    ]);
    expect(diff('[1,2,3]', '[1,3]')).toEqual([['removed', '$[1]', '2']]);
    expect(diff('[]', '[1,2]')).toEqual([
      ['added', '$[0]', '1'],
      ['added', '$[1]', '2'],
    ]);
  });

  it('quotes awkward keys in paths and handles Unicode and __proto__', () => {
    expect(diff('{"a b":{"__proto__":1},"é":"😀"}', '{"a b":{"__proto__":2},"é":"😃"}')).toEqual([
      ['changed', '$["a b"].__proto__', '1', '2'],
      ['changed', '$["é"]', '"😀"', '"😃"'],
    ]);
  });

  it('falls back to positions for arrays too long to align', () => {
    const a = JSON.stringify(Array.from({ length: 3000 }, (_, i) => i));
    const b = JSON.stringify(Array.from({ length: 3000 }, (_, i) => (i % 2 ? i : -i - 1)));
    const result = diffJson(parseJson(a).value, parseJson(b).value, 'match');
    expect(result.fellBack).toBe(true);
    expect(result.changes).toHaveLength(1500);
  });

  it('aligns long arrays that differ only near one end without filling a table', () => {
    const items = Array.from({ length: 100000 }, (_, i) => ({ id: i }));
    const a = JSON.stringify(items);
    const b = JSON.stringify([...items.slice(0, 50000), { id: 'new' }, ...items.slice(50000)]);
    const result = diffJson(parseJson(a).value, parseJson(b).value, 'match');
    expect(result.fellBack).toBe(false);
    expect(result.changes).toEqual([
      { kind: 'added', path: [50000], after: expect.any(Map) as unknown },
    ]);
  });
});

describe('compareDocuments', () => {
  it('says when the documents are equivalent', () => {
    expect(readout('{"a":[1,{"b":2}]}', '{ "a" : [ 1.0 , { "b" : 2 } ] }')).toEqual({
      summary: { tone: 'ok', text: s.equivalent },
      sections: [],
    });
  });

  it('builds counts and a table', () => {
    const result = readout(s.sampleOriginal, s.sampleChanged);
    expect(result.summary).toEqual({ tone: 'info', text: '6 differences found.' });
    expect(result.sections[0]).toEqual({
      kind: 'stats',
      stats: [
        { label: 'Added', value: '2' },
        { label: 'Removed', value: '0' },
        { label: 'Changed', value: '4' },
      ],
    });
    expect(result.sections[1]).toEqual({
      kind: 'table',
      columns: ['Change', 'Path', 'Before', 'After'],
      rows: [
        ['Changed', '$.version', '"2.3.0"', '"2.4.0"'],
        ['Added', '$.features[1]', '', '"wishlist"'],
        ['Changed', '$.database.pool', '10', '20'],
        ['Changed', '$.database.ssl', 'false', 'true'],
        ['Added', '$.database.timeoutMs', '', '5000'],
        ['Changed', '$.owners[1].role', '"dev"', '"maintainer"'],
      ],
    });
  });

  it('caps the table and says so', () => {
    const a = JSON.stringify(
      Object.fromEntries(Array.from({ length: 800 }, (_, i) => [`k${i}`, i])),
    );
    const result = readout(a, '{}');
    const table = result.sections[1];
    expect(table?.kind === 'table' && table.rows).toHaveLength(MAX_ROWS);
    expect(result.sections[2]).toEqual({
      kind: 'note',
      tone: 'info',
      text: 'Showing the first 500 of 800 differences.',
    });
  });

  it('warns about repeated keys', () => {
    const result = readout('{"a":1,"a":2}', '{"a":2}');
    expect(result.sections).toEqual([
      {
        kind: 'note',
        tone: 'warn',
        text: 'The original repeats the key "a" in one object (first at line 1, column 8); only its last value was compared.',
      },
    ]);
  });

  it('reports which document is invalid, with the position', () => {
    expect(compareDocuments('{"a":}', '{}', { arrays: 'match' })).toEqual({
      ok: false,
      message: 'The original is not valid JSON.',
      detail: 'Line 1, column 6: expected a value, found "}"',
    });
    expect(compareDocuments('{}', '[1,', { arrays: 'match' })).toEqual({
      ok: false,
      message: 'The changed document is not valid JSON.',
      detail: 'Line 1, column 4: expected a value, found the end of the input',
    });
    expect(compareDocuments('{}', '[[[[', { arrays: 'index' })).toMatchObject({ ok: false });
  });
});

describe('preview', () => {
  it('shortens long values by characters, not code units', () => {
    expect(preview(parseJson('"short"').value)).toBe('"short"');
    const long = preview(parseJson(JSON.stringify('😀'.repeat(200))).value);
    expect(Array.from(long)).toHaveLength(120);
    expect(long.endsWith('😀…')).toBe(true);
    expect(preview(undefined)).toBe('');
  });
});
