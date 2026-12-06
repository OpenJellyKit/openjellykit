import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  chooseFormat,
  MAX_PIXELS,
  pageImageName,
  pagePixels,
  scaleForDpi,
  webpQuality,
} from './logic';

function refusal(run: () => unknown): ToolError {
  try {
    run();
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

describe('pagePixels', () => {
  it('scales points by dpi / 72', () => {
    expect(scaleForDpi(72)).toBe(1);
    expect(scaleForDpi(144)).toBe(2);
    expect(pagePixels(1, 595.28, 841.89, 72)).toEqual({ width: 595, height: 841 });
    expect(pagePixels(1, 595.28, 841.89, 144)).toEqual({ width: 1190, height: 1683 });
    expect(pagePixels(1, 612, 792, 300)).toEqual({ width: 2550, height: 3300 });
  });

  it('never gives a side of zero, and ignores the sign of a box', () => {
    expect(pagePixels(1, 0.1, 0.1, 72)).toEqual({ width: 1, height: 1 });
    expect(pagePixels(1, -612, -792, 72)).toEqual({ width: 612, height: 792 });
  });

  it('allows exactly the pixel budget and refuses one row more', () => {
    expect(4096 * 4096).toBe(MAX_PIXELS);
    expect(pagePixels(1, 4096, 4096, 72)).toEqual({ width: 4096, height: 4096 });
    const error = refusal(() => pagePixels(7, 4096, 4097, 72));
    expect(error.message).toBe('Page 7 is too large to render at that resolution.');
    expect(error.detail).toBe('It would be 4096 × 4097 pixels. Choose a lower DPI.');
  });

  it('refuses an A3 page at 300 DPI but takes it at 144', () => {
    expect(() => pagePixels(2, 841.89, 1190.55, 300)).toThrow(ToolError);
    expect(pagePixels(2, 841.89, 1190.55, 144)).toEqual({ width: 1683, height: 2381 });
  });

  it('refuses a side WebP cannot store, however thin', () => {
    expect(() => pagePixels(1, 16_384, 10, 72)).toThrow('Page 1 is too large');
    expect(pagePixels(1, 16_383, 10, 72)).toEqual({ width: 16_383, height: 10 });
  });

  it('refuses nonsense sizes', () => {
    expect(() => pagePixels(1, Infinity, 10, 72)).toThrow(ToolError);
    expect(() => pagePixels(1, Number.NaN, 10, 72)).toThrow(ToolError);
  });
});

describe('pageImageName', () => {
  it('pads page numbers to the width of the count', () => {
    expect(pageImageName('Report.pdf', 3, 120, 'webp')).toBe('Report-page-003.webp');
    expect(pageImageName('Report.PDF', 1, 5, 'webp')).toBe('Report-page-01.webp');
    expect(pageImageName('scan.pdf', 12, 12, 'png')).toBe('scan-page-12.png');
  });

  it('keeps Unicode names and names a nameless file', () => {
    expect(pageImageName('Résumé 📄.pdf', 1, 1, 'webp')).toBe('Résumé 📄-page-01.webp');
    expect(pageImageName('.pdf', 1, 1, 'webp')).toBe('document-page-01.webp');
    expect(pageImageName('notes', 2, 2, 'png')).toBe('notes-page-02.png');
  });
});

describe('webpQuality', () => {
  it('maps the slider to the encoder range and clamps it', () => {
    expect(webpQuality(80)).toBe(0.8);
    expect(webpQuality(100)).toBe(1);
    expect(webpQuality(0)).toBe(0.01);
    expect(webpQuality(250)).toBe(1);
    expect(webpQuality(55.6)).toBe(0.56);
    expect(webpQuality(Number.NaN)).toBe(0.8);
  });
});

describe('chooseFormat', () => {
  it('writes WebP where the browser can', () => {
    expect(chooseFormat(true, false)).toBe('webp');
    expect(chooseFormat(true, true)).toBe('webp');
  });

  it('falls back to PNG only when allowed', () => {
    expect(chooseFormat(false, true)).toBe('png');
    const error = refusal(() => chooseFormat(false, false));
    expect(error.message).toBe('This browser cannot save WebP images.');
    expect(error.detail).toContain('PDF to PNG');
  });
});
