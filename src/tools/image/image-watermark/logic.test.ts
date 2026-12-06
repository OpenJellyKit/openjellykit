import { describe, expect, it } from 'vitest';
import { graphemes, MAX_TILES, type Measure } from '@/engines/image-text-layer';
import { ToolError } from '@/lib/errors';
import { defaultValues } from '@/lib/fields';
import {
  logoStamp,
  outputName,
  outputType,
  sameFormatFallback,
  stampCenters,
  textStamp,
  textStampStyle,
} from './logic';
import { fields, type Options } from './options';

const half: Measure = (text, size) => graphemes(text).length * size * 0.5;
const base: Options = defaultValues(fields);
const photo = { width: 2000, height: 1000 };

describe('textStamp', () => {
  it('sets the text height as a share of the image width', () => {
    const block = textStamp(photo, { ...base, text: '© Ana', size: 5 }, half);
    // 5% of 2000 = 100 px; 5 graphemes × 50 px = 250 px wide.
    expect(block.fontSize).toBe(100);
    expect(block.lines).toEqual(['© Ana']);
    expect(block.width).toBe(250);
    expect(block.height).toBe(120);
  });

  it('wraps a long text inside the margins', () => {
    const block = textStamp(photo, { ...base, text: 'word '.repeat(30), size: 5, margin: 0 }, half);
    expect(block.lines.length).toBeGreaterThan(1);
    expect(block.width).toBeLessThanOrEqual(2000);
  });

  it('keeps emoji and other scripts whole', () => {
    const block = textStamp(photo, { ...base, text: '📷 写真 ©' }, half);
    expect(block.lines).toEqual(['📷 写真 ©']);
  });

  it('refuses empty text with a message', () => {
    expect(() => textStamp(photo, { ...base, text: '   ' }, half)).toThrow(ToolError);
    expect(() => textStamp(photo, { ...base, text: '' }, half)).toThrow(
      'Type the watermark text, or set Stamp to Logo.',
    );
  });
});

describe('logoStamp', () => {
  it('scales the logo to a share of the image width in its own proportions', () => {
    expect(logoStamp(photo, { width: 400, height: 100 }, { size: 20 })).toEqual({
      width: 400,
      height: 100,
    });
    expect(logoStamp(photo, { width: 100, height: 100 }, { size: 10 })).toEqual({
      width: 200,
      height: 200,
    });
  });

  it('never shrinks below a pixel', () => {
    const size = logoStamp({ width: 10, height: 10 }, { width: 1000, height: 1 }, { size: 1 });
    expect(size).toEqual({ width: 1, height: 1 });
  });
});

describe('stampCenters', () => {
  const stamp = { width: 200, height: 100 };

  it('puts a single stamp in the chosen corner inside the margin', () => {
    // Margin 3% of 1000 = 30.
    expect(stampCenters(photo, stamp, { ...base, placement: 'bottom-right' })).toEqual([
      { x: 2000 - 30 - 100, y: 1000 - 30 - 50 },
    ]);
    expect(stampCenters(photo, stamp, { ...base, placement: 'top-left', margin: 0 })).toEqual([
      { x: 100, y: 50 },
    ]);
    expect(stampCenters(photo, stamp, { ...base, placement: 'center' })).toEqual([
      { x: 1000, y: 500 },
    ]);
  });

  it('keeps a turned stamp inside the margin by its bounding box', () => {
    const [center] = stampCenters(photo, stamp, {
      ...base,
      placement: 'bottom-right',
      rotation: 90,
      margin: 0,
    });
    // Turned a quarter, the 200 × 100 stamp occupies 100 × 200.
    expect(center!.x).toBeCloseTo(1950, 6);
    expect(center!.y).toBeCloseTo(900, 6);
  });

  it('tiles over the whole picture', () => {
    const centers = stampCenters(photo, stamp, { ...base, placement: 'tile', gap: 10 });
    expect(centers.length).toBeGreaterThan(20);
    expect(centers.some((c) => c.x <= 200 && c.y <= 150)).toBe(true);
    expect(centers.some((c) => c.x >= 1800 && c.y >= 850)).toBe(true);
  });

  it('refuses a tiling that would need too many copies', () => {
    expect(() =>
      stampCenters(
        { width: 16000, height: 16000 },
        { width: 10, height: 5 },
        {
          ...base,
          placement: 'tile',
          gap: 0,
        },
      ),
    ).toThrow(/more than this tool draws at once/);
    expect(MAX_TILES).toBe(4000);
  });
});

describe('textStampStyle', () => {
  it('adds a thin outline when asked', () => {
    expect(textStampStyle(base, 100).outline).toEqual({ width: 6, color: '#000000' });
    expect(textStampStyle({ ...base, outline: false }, 100).outline).toBeUndefined();
  });
});

describe('outputType and outputName', () => {
  it('keeps JPEG and WebP, and saves everything else as PNG', () => {
    expect(outputType('jpeg', 'same')).toBe('image/jpeg');
    expect(outputType('webp', 'same')).toBe('image/webp');
    expect(outputType('png', 'same')).toBe('image/png');
    expect(outputType('heic', 'same')).toBe('image/png');
    expect(outputType(null, 'same')).toBe('image/png');
  });

  it('falls back to PNG only when the original’s WebP cannot be written and no format was chosen', () => {
    expect(sameFormatFallback('image/webp', 'same')).toBe('image/png');
    expect(sameFormatFallback('image/jpeg', 'same')).toBeNull();
    expect(sameFormatFallback('image/png', 'same')).toBeNull();
    expect(sameFormatFallback('image/webp', 'webp')).toBeNull();
  });

  it('obeys an explicit choice', () => {
    expect(outputType('png', 'jpeg')).toBe('image/jpeg');
    expect(outputType('jpeg', 'png')).toBe('image/png');
    expect(outputType('jpeg', 'webp')).toBe('image/webp');
  });

  it('adds a suffix and the right extension', () => {
    expect(outputName('holiday.heic', 'image/jpeg')).toBe('holiday-watermarked.jpg');
    expect(outputName('a.b.PNG', 'image/png')).toBe('a.b-watermarked.png');
    expect(outputName('.hidden', 'image/webp')).toBe('.hidden-watermarked.webp');
    expect(outputName('日本.jpg', 'image/jpeg')).toBe('日本-watermarked.jpg');
  });
});
