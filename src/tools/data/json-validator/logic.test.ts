import { describe, expect, it } from 'vitest';
import type { ReadoutSection } from '@/lib/readout';
import { MAX_LISTED_WARNINGS, validateJson } from './logic';
import { s } from './strings';

function rowsOf(sections: ReadoutSection[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const section of sections) {
    if (section.kind === 'rows') for (const row of section.rows) out[row.label] = row.value;
  }
  return out;
}

function section<K extends ReadoutSection['kind']>(
  sections: ReadoutSection[],
  kind: K,
): Extract<ReadoutSection, { kind: K }> | undefined {
  return sections.find((x): x is Extract<ReadoutSection, { kind: K }> => x.kind === kind);
}

describe('validateJson: valid input', () => {
  it('reports valid JSON with its shape', () => {
    const readout = validateJson('{"name": "Zoë", "tags": ["a", "日本"], "n": 1.5, "ok": true}');
    expect(readout.summary).toEqual({ tone: 'ok', text: s.valid });
    const stats = section(readout.sections, 'stats')?.stats ?? [];
    expect(stats.map((x) => [x.label, x.value])).toEqual([
      [s.rootType, s.typeObject],
      [s.values, '7'],
      [s.keys, '4'],
      [s.depth, s.levels(2)],
      [s.size, expect.any(String) as string],
      [s.lines, '1'],
    ]);
    expect(rowsOf(readout.sections)[s.strings]).toBe('3');
  });

  it('describes a scalar document', () => {
    const readout = validateJson('  "just a string"  ');
    expect(readout.summary?.tone).toBe('ok');
    expect(section(readout.sections, 'stats')?.stats[0]?.value).toBe(s.typeString);
  });

  it('lists warnings with line, column and path', () => {
    const readout = validateJson('{\n  "id": 9007199254740993,\n  "id": 2\n}');
    expect(readout.summary).toEqual({ tone: 'warn', text: s.validWithWarnings(2) });
    const table = section(readout.sections, 'table');
    expect(table?.rows).toEqual([
      ['2', '9', '$.id', s.warnUnsafeInteger('9007199254740993')],
      ['3', '3', '$', s.warnDuplicateKey('id')],
    ]);
  });

  it('caps the warning table and says how many there are', () => {
    const text = `{${Array.from({ length: 300 }, () => '"k": 1').join(',')}}`;
    const readout = validateJson(text);
    expect(section(readout.sections, 'table')?.rows).toHaveLength(MAX_LISTED_WARNINGS);
    const notes = readout.sections.filter((x) => x.kind === 'note');
    expect(notes).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: s.warningsCapped(MAX_LISTED_WARNINGS, 299),
    });
  });

  it('validates a multi-megabyte document', () => {
    const big = JSON.stringify(
      Array.from({ length: 40_000 }, (_, k) => ({
        id: k,
        label: `row ${k} ✓`,
        flags: [k % 2 === 0],
      })),
    );
    expect(big.length).toBeGreaterThan(1_000_000);
    const readout = validateJson(big);
    expect(readout.summary?.tone).toBe('ok');
    expect(section(readout.sections, 'stats')?.stats[1]?.value).toBe('200,001');
  });
});

describe('validateJson: invalid input', () => {
  it('points at a trailing comma with a fix', () => {
    const readout = validateJson(s.sample);
    expect(readout.summary).toEqual({ tone: 'danger', text: s.invalid(9, 53) });
    const rows = rowsOf(readout.sections);
    expect(rows[s.problem]).toBe(s.pTrailingComma);
    expect(rows[s.where]).toBe(s.lineColumn(9, 53));
    expect(rows[s.hint]).toBe(s.hTrailingComma);
    const excerpt = section(readout.sections, 'segments');
    expect(excerpt?.title).toBe(s.excerptTitle(9));
    expect(excerpt?.segments[1]).toEqual({ text: ',', tone: 'hit' });
  });

  it('says where an unclosed bracket was opened', () => {
    const readout = validateJson('{\n  "a": [1, 2\n');
    const rows = rowsOf(readout.sections);
    expect(rows[s.problem]).toBe(s.pUnexpectedEnd);
    expect(rows[s.hint]).toBe(s.hUnexpectedEndWithOpener('[', ']', 2, 8));
    expect(rows[s.opened]).toBe(s.lineColumn(2, 8));
    expect(section(readout.sections, 'segments')?.segments[1]?.text).toBe(s.endOfInput);
  });

  it('explains a mismatched bracket', () => {
    const rows = rowsOf(validateJson('{"a": [1}').sections);
    expect(rows[s.problem]).toBe(s.pMismatchedBracket('}', '['));
    expect(rows[s.hint]).toBe(s.hMismatchedBracket('[', ']', 1, 7));
  });

  it.each([
    ["{'a': 1}", s.pSingleQuote, s.hSingleQuote],
    ['{a: 1}', s.pUnquotedKey('a'), s.hUnquotedKey],
    ['[1 2]', s.pMissingComma('2'), s.hMissingComma],
    ['{"a" 1}', s.pMissingColon('1'), s.hMissingColon],
    ['[1,,2]', s.pMissingValue(','), s.hMissingValue],
    ['{,}', s.pMissingKey(','), s.hMissingKey],
    ['{"a": 1} // c', s.pComment, s.hComment],
    ['[NaN]', s.pNonJsonLiteral('NaN'), s.hNonJsonLiteral],
    ['{"ok": True}', s.pWrongCaseLiteral('True'), s.hWrongCaseLiteral],
    ['[yes]', s.pUnquotedString('yes'), s.hUnquotedString],
    ['[007]', s.pBadNumber('007'), s.hLeadingZero],
    ['[+1]', s.pBadNumber('+1'), s.hPlusSign],
    ['[.5]', s.pBadNumber('.5'), s.hLeadingDot],
    ['[0xFF]', s.pBadNumber('0xFF'), s.hHex],
    ['[1e]', s.pBadNumber('1e'), s.hMissingDigits],
    ['[1.2.3]', s.pBadNumber('1.2.3'), s.hMalformed],
    ['["a\tb"]', s.pControlChar, s.hControlChar],
    ['["a\nb"]', s.pNewlineInString, s.hNewlineInString],
    ['["C:\\temp\\x"]', s.pBadEscape('\\x'), s.hBadEscape],
    ['["\\u12"]', s.pBadUnicodeEscape('\\u12"]'), s.hBadUnicodeEscape],
    ['["open', s.pUnterminatedString, s.hUnterminatedString],
    ['{} {}', s.pExtraContent('{'), s.hExtraContent],
    ['{"q": “x”}', s.pSmartQuote('“'), s.hSmartQuote],
    ['@', s.pUnexpectedChar('@'), s.hUnexpectedChar],
    ['\ufeff[]', s.pByteOrderMark, s.hByteOrderMark],
  ])('%j', (text, problem, hint) => {
    const readout = validateJson(text);
    expect(readout.summary?.tone).toBe('danger');
    const rows = rowsOf(readout.sections);
    expect(rows[s.problem]).toBe(problem);
    expect(rows[s.hint]).toBe(hint);
  });

  it('says that blank input has nothing to check, without an excerpt', () => {
    const readout = validateJson(' \n\t ');
    expect(rowsOf(readout.sections)[s.problem]).toBe(s.pEmpty);
    expect(section(readout.sections, 'segments')).toBeUndefined();
  });

  it('makes an invisible offending character visible', () => {
    const readout = validateJson('["a\tb"]');
    expect(section(readout.sections, 'segments')?.segments.map((x) => x.text)).toEqual([
      '["a',
      '\\t',
      'b"]',
    ]);
  });

  it('names a pasted non-breaking space by its code point instead of asking for quotes', () => {
    const readout = validateJson('{"a": 1}');
    const rows = rowsOf(readout.sections);
    expect(rows[s.problem]).toBe(s.pUnexpectedChar('U+00A0'));
    expect(rows[s.hint]).toBe(s.hUnexpectedChar);
    expect(section(readout.sections, 'segments')?.segments[1]?.text).toBe('U+00A0');
  });

  it('counts columns in characters, not code units', () => {
    const readout = validateJson('{"emoji": "😀😀", x}');
    expect(rowsOf(readout.sections)[s.where]).toBe(s.lineColumn(1, 17));
  });

  it('clips a very long line around the error', () => {
    const text = `[${'1,'.repeat(5000)}x]`;
    const excerpt = section(validateJson(text).sections, 'segments');
    expect(excerpt?.segments[0]?.text.startsWith(s.ellipsis)).toBe(true);
    expect(Array.from(excerpt?.segments[0]?.text ?? '').length).toBeLessThanOrEqual(61);
  });

  it('mentions warnings found before the error', () => {
    const readout = validateJson('{"a": 1, "a": 2,}');
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'warn',
      text: s.warningsBeforeError(1),
    });
  });

  it('copes with hostile keys and deep nesting', () => {
    expect(validateJson('{"__proto__": {"constructor": 1}}').summary?.tone).toBe('ok');
    const deep = '['.repeat(100_000) + ']'.repeat(99_999);
    const rows = rowsOf(validateJson(deep).sections);
    expect(rows[s.problem]).toBe(s.pUnexpectedEnd);
    expect(rows[s.opened]).toBe(s.lineColumn(1, 1));
  });
});
