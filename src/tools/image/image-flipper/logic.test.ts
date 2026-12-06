import { describe, expect, it } from 'vitest';
import { flips, outputName, outputType, QUALITY } from './logic';

describe('flips', () => {
  it('maps each direction to the mirror axes', () => {
    expect(flips('horizontal')).toEqual({ flipH: true, flipV: false });
    expect(flips('vertical')).toEqual({ flipH: false, flipV: true });
    expect(flips('both')).toEqual({ flipH: true, flipV: true });
  });
});

describe('outputType', () => {
  const all = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] as const;
  const safari = ['image/jpeg', 'image/png'] as const;

  it('keeps a format the browser can write', () => {
    expect(outputType('jpeg', all)).toBe('image/jpeg');
    expect(outputType('png', safari)).toBe('image/png');
    expect(outputType('webp', all)).toBe('image/webp');
    expect(outputType('avif', all)).toBe('image/avif');
  });

  it('falls back to PNG for formats it cannot write or never writes', () => {
    expect(outputType('webp', safari)).toBe('image/png');
    expect(outputType('avif', safari)).toBe('image/png');
    expect(outputType('gif', all)).toBe('image/png');
    expect(outputType('bmp', all)).toBe('image/png');
    expect(outputType('heic', all)).toBe('image/png');
    expect(outputType(null, all)).toBe('image/png');
    expect(outputType('jpeg', [])).toBe('image/png');
  });

  it('re-encodes lossy formats at a high quality', () => {
    expect(QUALITY).toBeGreaterThanOrEqual(90);
  });
});

describe('outputName', () => {
  it('names what was done and uses the output extension', () => {
    expect(outputName('beach.JPG', 'horizontal', 'image/jpeg')).toBe('beach-mirrored.jpg');
    expect(outputName('logo.webp', 'vertical', 'image/png')).toBe('logo-flipped.png');
    expect(outputName('a.b.png', 'both', 'image/png')).toBe('a.b-mirrored-flipped.png');
  });

  it('keeps Unicode names and names a nameless file', () => {
    expect(outputName('東京 🌸.png', 'horizontal', 'image/png')).toBe('東京 🌸-mirrored.png');
    expect(outputName('', 'horizontal', 'image/png')).toBe('image-mirrored.png');
    expect(outputName('   ', 'both', 'image/webp')).toBe('image-mirrored-flipped.webp');
  });
});
