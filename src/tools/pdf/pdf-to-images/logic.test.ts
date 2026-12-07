import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { SMALL_CANVAS_PIXELS } from '@/lib/files';
import { encoderQuality, FORMATS, pageFileName, pixelSize, scaleForDpi } from './logic';

describe('scaleForDpi', () => {
  it('maps DPI to a scale factor against 72 points per inch', () => {
    expect(scaleForDpi(72)).toBe(1);
    expect(scaleForDpi(144)).toBe(2);
    expect(scaleForDpi(300)).toBeCloseTo(4.1667, 4);
  });
});

describe('pixelSize', () => {
  it('computes the pixel size of common page sizes', () => {
    // US Letter is 612 x 792 points; A4 is 595.28 x 841.89.
    expect(pixelSize(612, 792, 72)).toEqual({ width: 612, height: 792 });
    expect(pixelSize(612, 792, 144)).toEqual({ width: 1224, height: 1584 });
    expect(pixelSize(612, 792, 300)).toEqual({ width: 2550, height: 3300 });
    expect(pixelSize(595.28, 841.89, 300)).toEqual({ width: 2480, height: 3507 });
  });

  it('never returns a zero-pixel side', () => {
    expect(pixelSize(0.2, 100, 72)).toEqual({ width: 1, height: 100 });
  });

  it('rejects pages a browser cannot draw, suggesting a fix', () => {
    expect(() => pixelSize(5000, 5000, 300)).toThrow(ToolError);
    try {
      pixelSize(4000, 100, 300);
      throw new Error('should have thrown');
    } catch (error) {
      expect((error as ToolError).detail).toBe(
        'It would be 16666 × 416 pixels. Choose a lower DPI.',
      );
    }
    expect(() => pixelSize(3000, 3000, 144)).not.toThrow();
    // Respects a lower browser canvas cap (e.g. iOS Safari 16.7 MP).
    expect(() => pixelSize(3000, 3000, 144, SMALL_CANVAS_PIXELS)).toThrow(ToolError);
    expect(() => pixelSize(612, 792, 300, SMALL_CANVAS_PIXELS)).not.toThrow();
  });
});

describe('pageFileName', () => {
  it('pads page numbers to the width of the page count', () => {
    expect(pageFileName('report.pdf', 3, 9, 'png')).toBe('report-page-03.png');
    expect(pageFileName('report.pdf', 3, 120, 'png')).toBe('report-page-003.png');
    expect(pageFileName('report.pdf', 120, 120, 'jpeg')).toBe('report-page-120.jpg');
    expect(pageFileName('report.pdf', 7, 1500, 'png')).toBe('report-page-0007.png');
  });

  it('sorts in page order as plain text', () => {
    const names = [10, 2, 1, 11].map((page) => pageFileName('a.pdf', page, 11, 'png'));
    expect([...names].sort()).toEqual([
      'a-page-01.png',
      'a-page-02.png',
      'a-page-10.png',
      'a-page-11.png',
    ]);
  });

  it('handles odd names', () => {
    expect(pageFileName('Scan.PDF', 1, 1, 'png')).toBe('Scan-page-01.png');
    expect(pageFileName('.pdf', 1, 1, 'png')).toBe('document-page-01.png');
    expect(pageFileName('notes', 1, 1, 'jpeg')).toBe('notes-page-01.jpg');
  });
});

describe('encoding', () => {
  it('uses quality only for JPEG', () => {
    expect(encoderQuality('jpeg', 85)).toBe(0.85);
    expect(encoderQuality('jpeg', 500)).toBe(1);
    expect(encoderQuality('png', 85)).toBeUndefined();
    expect(FORMATS.jpeg).toEqual({ mime: 'image/jpeg', extension: 'jpg' });
  });
});
