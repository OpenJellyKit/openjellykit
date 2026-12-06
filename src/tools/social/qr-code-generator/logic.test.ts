import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  buildMatrix,
  contrastRatio,
  layoutQr,
  MAX_QR_CHARACTERS,
  qrToSvg,
  scanWarnings,
  type ErrorCorrection,
} from './logic';
import meta from './meta';

/** The second line of the "too much text" error that this content must raise. */
function overflowDetail(text: string, level: ErrorCorrection): string | undefined {
  try {
    buildMatrix(text, level);
  } catch (error) {
    if (error instanceof ToolError && /too much text/.test(error.message)) return error.detail;
    throw error;
  }
  throw new Error('Expected the content not to fit.');
}

describe('buildMatrix', () => {
  it('encodes short text as a version 1 code of 21 modules', () => {
    const matrix = buildMatrix('hello', 'M');
    expect(matrix.version).toBe(1);
    expect(matrix.size).toBe(21);
  });

  it('draws the three finder patterns in the right corners', () => {
    const matrix = buildMatrix('https://example.com', 'M');
    const last = matrix.size - 1;
    // Each finder is a dark 7x7 ring with a dark 3x3 centre.
    for (const [row, column] of [
      [0, 0],
      [0, last - 6],
      [last - 6, 0],
    ] as const) {
      expect(matrix.isDark(row, column)).toBe(true);
      expect(matrix.isDark(row + 6, column + 6)).toBe(true);
      expect(matrix.isDark(row + 1, column + 1)).toBe(false);
      expect(matrix.isDark(row + 3, column + 3)).toBe(true);
    }
    // The bottom-right corner has no finder pattern.
    expect(
      matrix.isDark(last - 5, last - 5) &&
        matrix.isDark(last - 1, last - 1) &&
        matrix.isDark(last, last),
    ).toBe(false);
  });

  it('grows with more data and with stronger error correction', () => {
    const short = buildMatrix('a', 'L');
    const long = buildMatrix('a'.repeat(300), 'L');
    expect(long.size).toBeGreaterThan(short.size);
    expect(buildMatrix('a'.repeat(100), 'H').size).toBeGreaterThan(
      buildMatrix('a'.repeat(100), 'L').size,
    );
  });

  it('is deterministic and accepts Unicode', () => {
    const first = buildMatrix('Olá, mundo 👋', 'Q');
    const second = buildMatrix('Olá, mundo 👋', 'Q');
    let same = first.size === second.size;
    for (let row = 0; same && row < first.size; row += 1) {
      for (let column = 0; column < first.size; column += 1) {
        if (first.isDark(row, column) !== second.isDark(row, column)) same = false;
      }
    }
    expect(same).toBe(true);
  });

  it('rejects empty and oversized content with clear messages', () => {
    expect(() => buildMatrix('', 'M')).toThrow(/Enter the text or link/);
    expect(() => buildMatrix('x'.repeat(8000), 'H')).toThrow(/too much text/);
    expect(() => buildMatrix('x'.repeat(8000), 'H')).toThrow(ToolError);
  });

  // Capacities of the largest code (version 40) in the QR standard. The
  // "How much text fits?" answer in meta.ts quotes these figures.
  it('holds as much as the standard allows for each kind of content', () => {
    expect(buildMatrix('7'.repeat(7089), 'L').version).toBe(40);
    expect(() => buildMatrix('7'.repeat(7090), 'L')).toThrow(/too much text/);
    expect(buildMatrix('A'.repeat(4296), 'L').version).toBe(40);
    expect(() => buildMatrix('A'.repeat(4297), 'L')).toThrow(/too much text/);
    expect(buildMatrix('a'.repeat(2953), 'L').version).toBe(40);
    expect(() => buildMatrix('a'.repeat(2954), 'L')).toThrow(/too much text/);
    expect(buildMatrix('a'.repeat(1273), 'H').version).toBe(40);
    expect(() => buildMatrix('a'.repeat(1274), 'H')).toThrow(/too much text/);
  });

  it('fits half as many accented letters, and a quarter as many emoji, as plain ones', () => {
    expect(buildMatrix('é'.repeat(1476), 'L').version).toBe(40);
    expect(() => buildMatrix('é'.repeat(1477), 'L')).toThrow(/too much text/);
    expect(buildMatrix('é'.repeat(636), 'H').version).toBe(40);
    expect(() => buildMatrix('é'.repeat(637), 'H')).toThrow(/too much text/);
    expect(buildMatrix('😀'.repeat(738), 'L').version).toBe(40);
    expect(() => buildMatrix('😀'.repeat(739), 'L')).toThrow(/too much text/);
  });

  it('refuses text longer than any code can hold without trying to encode it', () => {
    expect(MAX_QR_CHARACTERS).toBe(7089);
    const hopeless = 'No QR code can hold more than 7,089 characters. Shorten the content.';
    expect(overflowDetail('7'.repeat(MAX_QR_CHARACTERS + 1), 'L')).toBe(hopeless);
    // A pasted document is turned away at once, not analysed for seconds.
    expect(overflowDetail('Table 12, order 3. '.repeat(200_000), 'M')).toBe(hopeless);
  });

  it('suggests lowering the error correction only when there is a lower level', () => {
    expect(overflowDetail('a'.repeat(2000), 'H')).toBe(
      'Shorten the content or lower the error correction level.',
    );
    expect(overflowDetail('a'.repeat(3000), 'L')).toBe('Shorten the content.');
  });
});

describe('page copy', () => {
  // The tool has one free-text field. It does not build Wi-Fi (WIFI:...) or
  // contact (vCard) payloads, so its listing must not promise those codes.
  it('promises only the kinds of code the tool builds', () => {
    const claims = [meta.description, meta.intro, ...meta.keywords].join(' ');
    expect(claims).not.toMatch(/\b(wi-?fi|contacts?|vcards?)\b/i);
  });
});

describe('layoutQr', () => {
  it('uses whole-pixel modules that fit the requested size', () => {
    expect(layoutQr(21, 4, 512)).toEqual({ cell: 17, pixels: 493, total: 29 });
    expect(layoutQr(21, 0, 210)).toEqual({ cell: 10, pixels: 210, total: 21 });
  });

  it('never drops below one pixel per module', () => {
    expect(layoutQr(177, 4, 64)).toEqual({ cell: 1, pixels: 185, total: 185 });
  });

  it('treats a negative margin as none', () => {
    expect(layoutQr(21, -3, 210).total).toBe(21);
  });
});

describe('qrToSvg', () => {
  const matrix = buildMatrix('hello', 'M');
  const svg = qrToSvg(matrix, { margin: 4, dark: '#112233', light: '#FFFFFF' });

  it('is a self-contained SVG with the right view box and colors', () => {
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg).toContain('viewBox="0 0 29 29"');
    expect(svg).toContain('fill="#ffffff"');
    expect(svg).toContain('fill="#112233"');
    expect(svg.endsWith('</svg>')).toBe(true);
  });

  it('covers exactly the dark modules', () => {
    let dark = 0;
    for (let row = 0; row < matrix.size; row += 1) {
      for (let column = 0; column < matrix.size; column += 1)
        if (matrix.isDark(row, column)) dark += 1;
    }
    const runs = [...svg.matchAll(/M\d+ \d+h(\d+)v1/g)].map((match) => Number(match[1]));
    expect(runs.reduce((sum, length) => sum + length, 0)).toBe(dark);
  });

  it('offsets modules by the margin', () => {
    // The top-left finder starts at the margin, and is 7 modules wide.
    expect(svg).toContain('M4 4h7v1h-7z');
    expect(qrToSvg(matrix, { margin: 0, dark: '#000000', light: '#ffffff' })).toContain(
      'M0 0h7v1h-7z',
    );
  });

  it('never lets an invalid color into the markup', () => {
    const unsafe = qrToSvg(matrix, {
      margin: 1,
      dark: '"/><script>alert(1)</script>',
      light: 'red',
    });
    expect(unsafe).not.toContain('script');
    expect(unsafe).toContain('fill="#000000"');
    expect(unsafe).toContain('fill="#ffffff"');
  });

  it('honours an explicit pixel size', () => {
    expect(
      qrToSvg(matrix, { margin: 4, dark: '#000000', light: '#ffffff', pixels: 600 }),
    ).toContain('width="600" height="600"');
  });
});

describe('scan warnings', () => {
  it('computes contrast', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#ffffff', '#ffffff')).toBe(1);
  });

  it('is quiet for a standard code', () => {
    expect(scanWarnings({ dark: '#000000', light: '#ffffff', margin: 4 })).toEqual([]);
  });

  it('warns about low contrast, inversion and thin margins', () => {
    expect(scanWarnings({ dark: '#777777', light: '#888888', margin: 4 })[0]).toMatch(
      /too similar/,
    );
    expect(scanWarnings({ dark: '#ffffff', light: '#000000', margin: 4 })[0]).toMatch(/inverted/);
    expect(scanWarnings({ dark: '#000000', light: '#ffffff', margin: 1 })[0]).toMatch(/margin/);
    expect(scanWarnings({ dark: '#eeeeee', light: '#ffffff', margin: 0 })).toHaveLength(2);
  });
});
