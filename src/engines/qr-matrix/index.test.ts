import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  MAX_QR_CHARACTERS,
  darkRuns,
  decodeQrPixels,
  drawQr,
  encodeQr,
  layoutQr,
  matrixToPixels,
  qrToSvg,
} from './index';

async function roundTrip(text: string): Promise<string | null> {
  const { data, width, height } = matrixToPixels(encodeQr(text, 'M'));
  return decodeQrPixels(data, width, height);
}

describe('encodeQr', () => {
  it('makes a version 1 code (21 modules) for short text', () => {
    const matrix = encodeQr('HELLO', 'M');
    expect(matrix.size).toBe(21);
    expect(matrix.version).toBe(1);
    // Every code starts with a finder pattern: its top-left corner is dark.
    expect(matrix.isDark(0, 0)).toBe(true);
    expect(matrix.isDark(0, 7)).toBe(false);
  });

  it('grows the version with the content and with the error correction', () => {
    expect(encodeQr('x'.repeat(200), 'L').size).toBeLessThan(encodeQr('x'.repeat(200), 'H').size);
    expect(encodeQr('x'.repeat(10), 'M').size).toBeLessThan(encodeQr('x'.repeat(300), 'M').size);
  });

  it('refuses empty content', () => {
    expect(() => encodeQr('', 'M')).toThrow('There is nothing to put in the QR code yet.');
  });

  it('refuses content longer than any QR code holds, without trying', () => {
    const error = (() => {
      try {
        encodeQr('1'.repeat(MAX_QR_CHARACTERS + 1), 'L');
      } catch (caught) {
        return caught;
      }
      return null;
    })();
    expect(error).toBeInstanceOf(ToolError);
    expect((error as ToolError).message).toBe('That is too much content for a QR code.');
    expect((error as ToolError).detail).toContain('7,089');
  });

  it('suggests lowering error correction when that would help', () => {
    const text = 'a'.repeat(2000);
    expect(() => encodeQr(text, 'H')).toThrow('That is too much content for a QR code.');
    try {
      encodeQr(text, 'H');
    } catch (error) {
      expect((error as ToolError).detail).toBe(
        'Shorten the content or lower the error correction level.',
      );
    }
    try {
      encodeQr('é'.repeat(2000), 'L');
    } catch (error) {
      expect((error as ToolError).detail).toBe('Shorten the content.');
    }
  });
});

describe('round trip through the decoder', () => {
  it.each([
    'HELLO WORLD',
    'https://example.com/path?q=1&r=2',
    'WIFI:T:WPA;S:Caf\\;e;P:p\\:ss;;',
    'Grüße, Zürich — 東京 🎉',
  ])('reads back %s', async (text) => {
    expect(await roundTrip(text)).toBe(text);
  });

  it('reads a light-on-dark code', async () => {
    const { data, width, height } = matrixToPixels(encodeQr('inverted', 'M'));
    for (let index = 0; index < data.length; index += 4) {
      const value = 255 - (data[index] ?? 0);
      data[index] = value;
      data[index + 1] = value;
      data[index + 2] = value;
    }
    expect(await decodeQrPixels(data, width, height)).toBe('inverted');
  });

  it('returns null for a blank image and for pixels that do not match the size', async () => {
    const blank = new Uint8ClampedArray(100 * 100 * 4).fill(255);
    expect(await decodeQrPixels(blank, 100, 100)).toBeNull();
    expect(await decodeQrPixels(new Uint8ClampedArray(8), 100, 100)).toBeNull();
    expect(await decodeQrPixels(new Uint8ClampedArray(0), 0, 0)).toBeNull();
  });
});

describe('layoutQr', () => {
  it('uses whole-pixel modules that fit the requested size', () => {
    expect(layoutQr(21, 4, 512)).toEqual({ cell: 17, pixels: 493, total: 29, offset: 68 });
  });

  it('never goes below one pixel a module and rounds the margin', () => {
    expect(layoutQr(177, 4.4, 10)).toEqual({ cell: 1, pixels: 185, total: 185, offset: 4 });
    expect(layoutQr(21, -3, 21)).toEqual({ cell: 1, pixels: 21, total: 21, offset: 0 });
  });
});

describe('darkRuns and drawing', () => {
  it('covers exactly the dark modules', () => {
    const matrix = encodeQr('runs', 'Q');
    let dark = 0;
    for (let row = 0; row < matrix.size; row += 1)
      for (let column = 0; column < matrix.size; column += 1)
        if (matrix.isDark(row, column)) dark += 1;
    const runs = darkRuns(matrix);
    expect(runs.reduce((sum, run) => sum + run.length, 0)).toBe(dark);
    // The top row opens with the 7-module finder pattern.
    expect(runs[0]).toEqual({ row: 0, column: 0, length: 7 });
  });

  it('fills one rectangle per run at the given offset and cell size', () => {
    const matrix = encodeQr('draw', 'M');
    const rects: number[][] = [];
    const target = {
      fillStyle: '' as unknown,
      fillRect: (x: number, y: number, w: number, h: number) => rects.push([x, y, w, h]),
    };
    drawQr(target, matrix, { x: 10, y: 20, cell: 3, color: '#112233' });
    expect(target.fillStyle).toBe('#112233');
    expect(rects).toHaveLength(darkRuns(matrix).length);
    expect(rects[0]).toEqual([10, 20, 21, 3]);
  });
});

describe('qrToSvg', () => {
  it('writes one background and one path, with sanitised colors', () => {
    const svg = qrToSvg(encodeQr('svg', 'M'), {
      margin: 2,
      dark: '#ABCDEF',
      light: 'red"/><script>',
      pixels: 200,
    });
    expect(
      svg.startsWith(
        '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 25 25"',
      ),
    ).toBe(true);
    expect(svg).toContain('fill="#ffffff"');
    expect(svg).toContain('fill="#abcdef"');
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('d="M2 2h7v1h-7z');
  });
});
