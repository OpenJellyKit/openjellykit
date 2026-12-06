import { describe, expect, it } from 'vitest';
import { codePoints, inspectNormalization, MAX_ROWS, normalize, visible } from './logic';

const E_ACUTE = '\u00e9';
const E_COMBINING = 'e\u0301';

describe('normalize', () => {
  it('composes in NFC and decomposes in NFD', () => {
    const nfc = normalize(`Caf${E_COMBINING}`, 'NFC');
    expect(nfc.output).toBe(`Caf${E_ACUTE}`);
    expect(nfc.changed).toBe(1);
    expect(nfc.changes).toEqual([{ from: E_COMBINING, to: E_ACUTE, count: 1 }]);
    expect(nfc.codePointsBefore).toBe(5);
    expect(nfc.codePointsAfter).toBe(4);

    const nfd = normalize(`Caf${E_ACUTE}`, 'NFD');
    expect(nfd.output).toBe(`Caf${E_COMBINING}`);
    expect(nfd.changes).toEqual([{ from: E_ACUTE, to: E_COMBINING, count: 1 }]);
  });

  it('replaces compatibility characters only in the K forms', () => {
    const text = '\ufb01 \uff21 \u2460 x\u00b2 \u00bd';
    expect(normalize(text, 'NFC').changed).toBe(0);
    const nfkc = normalize(text, 'NFKC');
    expect(nfkc.output).toBe('fi A 1 x2 1\u20442');
    expect(nfkc.changed).toBe(5);
  });

  it('maps canonical singletons in every form', () => {
    // The Kelvin and Angstrom signs are canonically the letters K and \u00c5.
    expect(normalize('\u212a', 'NFC').output).toBe('K');
    expect(normalize('\u212b', 'NFC').output).toBe('\u00c5');
    expect(normalize('\u212b', 'NFD').output).toBe('A\u030a');
  });

  it('puts combining marks in canonical order', () => {
    // Dot below (class 220) sorts before the circumflex (class 230).
    const result = normalize('a\u0302\u0323', 'NFD');
    expect(result.output).toBe('a\u0323\u0302');
    expect(result.changed).toBe(1);
  });

  it('composes and decomposes Hangul', () => {
    expect(normalize('\u1112\u1161\u11ab', 'NFC').output).toBe('\ud55c');
    expect(normalize('\ud55c', 'NFD').output).toBe('\u1112\u1161\u11ab');
  });

  it('groups repeated changes and orders them by frequency', () => {
    const result = normalize(`${E_COMBINING}a\u0308${E_COMBINING}${E_COMBINING}`, 'NFC');
    expect(result.changed).toBe(4);
    expect(result.changes.map((change) => [change.to, change.count])).toEqual([
      [E_ACUTE, 3],
      ['\u00e4', 1],
    ]);
  });

  it('leaves text that is already normal alone', () => {
    const text = 'Plain text, 😀 👍🏽 日本語 한국어 العربية';
    for (const form of ['NFC', 'NFKC'] as const) {
      const result = normalize(text, form);
      expect(result.output).toBe(text);
      expect(result.changed).toBe(0);
    }
  });

  it('handles empty input', () => {
    expect(normalize('', 'NFKD')).toEqual({
      output: '',
      changed: 0,
      changes: [],
      codePointsBefore: 0,
      codePointsAfter: 0,
    });
  });

  it('counts astral characters as one code point', () => {
    expect(normalize('😀', 'NFC').codePointsBefore).toBe(1);
  });

  it('is fast on large input', () => {
    const big = `Caf${E_COMBINING} \ufb01 `.repeat(50_000);
    const started = performance.now();
    const result = normalize(big, 'NFKC');
    expect(result.changed).toBe(100_000);
    expect(result.changes).toHaveLength(2);
    expect(performance.now() - started).toBeLessThan(5000);
  });
});

describe('codePoints and visible', () => {
  it('writes code points in U+ notation', () => {
    expect(codePoints(E_COMBINING)).toBe('U+0065 U+0301');
    expect(codePoints('😀')).toBe('U+1F600');
    expect(codePoints('')).toBe('');
  });

  it('puts a lone mark on a dotted circle', () => {
    expect(visible('\u0301')).toBe('\u25cc\u0301');
    expect(visible('e')).toBe('e');
  });
});

describe('inspectNormalization', () => {
  it('says when nothing changes', () => {
    const readout = inspectNormalization('abc', { form: 'NFC' });
    expect(readout.summary).toEqual({
      tone: 'ok',
      text: 'This text is already in NFC. Nothing changes.',
    });
    expect(readout.sections[0]).toMatchObject({ kind: 'code', text: 'abc' });
  });

  it('lists each change with its code points', () => {
    const readout = inspectNormalization(`Caf${E_COMBINING}`, { form: 'NFC' });
    expect(readout.summary?.text).toBe('1 character changes in NFC.');
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table).toMatchObject({
      rows: [[E_COMBINING, 'U+0065 U+0301', E_ACUTE, 'U+00E9', '1']],
    });
  });

  it('caps the table and says so', () => {
    let text = '';
    for (let point = 0xff01; point < 0xff01 + MAX_ROWS + 20; point += 1) {
      if (point <= 0xff5e) text += String.fromCodePoint(point);
    }
    // Full-width forms run out at U+FF5E, so add circled numbers and letters as well.
    for (let point = 0x2460; point < 0x24e9; point += 1) text += String.fromCodePoint(point);
    for (let point = 0x3300; point < 0x33ff; point += 1) text += String.fromCodePoint(point);
    const readout = inspectNormalization(text, { form: 'NFKC' });
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' ? table.rows.length : 0).toBe(MAX_ROWS);
    expect(readout.sections.at(-1)).toMatchObject({ kind: 'note' });
  });
});
