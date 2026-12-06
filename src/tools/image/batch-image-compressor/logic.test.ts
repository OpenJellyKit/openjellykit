import { describe, expect, it } from 'vitest';
import type { EncodeType } from '@/engines/image-canvas';
import { defaultValues } from '@/lib/fields';
import {
  compressedName,
  describeSource,
  outputType,
  planCompression,
  sameFormatNote,
} from './logic';
import { fields, type Options } from './options';

const ALL: EncodeType[] = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
const SAFARI: EncodeType[] = ['image/jpeg', 'image/png'];
const defaults = { ...defaultValues(fields), format: 'jpeg' } as Options;
const photo = { width: 4032, height: 3024 };

describe('Same as original', () => {
  const jpeg = { ...photo, format: 'jpeg' as const };

  it('is the default, and the existing values keep their names', () => {
    expect(fields.format.default).toBe('same');
    expect(fields.format.options.map((option) => option.value)).toEqual([
      'same',
      'webp',
      'jpeg',
      'png',
    ]);
  });

  it('writes a JPEG as a JPEG at quality 80, named so it does not replace the original', () => {
    const plan = planCompression(jpeg, defaultValues(fields) as Options, ALL);
    expect(plan).toMatchObject({ type: 'image/jpeg', aim: 'quality', quality: 80 });
    expect(compressedName('a.jpg', plan.type)).toBe('a-min.jpg');
  });

  it('keeps each format the browser writes, and falls to the nearest otherwise', () => {
    expect(outputType('same', 'png', SAFARI)).toBe('image/png');
    expect(outputType('same', 'webp', ALL)).toBe('image/webp');
    expect(outputType('same', 'webp', SAFARI)).toBe('image/png');
    expect(outputType('same', 'heic', ALL)).toBe('image/jpeg');
    expect(outputType('same', 'tiff', SAFARI)).toBe('image/jpeg');
    expect(outputType('jpeg', 'png', SAFARI)).toBe('image/jpeg');
  });

  it('fills transparency only when the file comes out as JPEG', () => {
    const same = defaultValues(fields) as Options;
    expect(planCompression({ ...photo, format: 'heic' }, same, ALL).background).toBe('#ffffff');
    expect(planCompression({ ...photo, format: 'png' }, same, ALL).background).toBeUndefined();
  });

  it('says in the queue when it cannot keep the format', () => {
    expect(sameFormatNote('heic', ALL)).toBe(
      'Same as original saves it as JPEG: browsers cannot save HEIC',
    );
    expect(sameFormatNote('webp', SAFARI)).toBe(
      'Same as original saves it as PNG: this browser cannot save WebP',
    );
    expect(sameFormatNote('jpeg', SAFARI)).toBeUndefined();
    expect(sameFormatNote(null, ALL)).toBeUndefined();
    expect(describeSource(photo, false, 'Note')).toBe('4032 × 3024 px. Note');
  });

  it('refuses a size target for a file that stays PNG', () => {
    const size = { ...(defaultValues(fields) as Options), aim: 'size' as const };
    expect(() => planCompression({ ...photo, format: 'png' }, size, ALL)).toThrow(
      'PNG is lossless, so it cannot be squeezed to a file size.',
    );
    expect(planCompression(jpeg, size, ALL).type).toBe('image/jpeg');
  });
});

describe('planCompression', () => {
  it('with JPEG chosen: quality 80, original size, white background', () => {
    expect(planCompression(photo, defaults, ALL)).toEqual({
      type: 'image/jpeg',
      size: photo,
      background: '#ffffff',
      aim: 'quality',
      quality: 80,
    });
  });

  it('turns a KB target into bytes (1 KB = 1024 bytes)', () => {
    const plan = planCompression(photo, { ...defaults, aim: 'size', targetKb: 200 }, ALL);
    expect(plan).toMatchObject({ aim: 'size', maxBytes: 204_800 });
    const small = planCompression(photo, { ...defaults, aim: 'size', targetKb: 1.5 }, ALL);
    expect(small).toMatchObject({ maxBytes: 1536 });
  });

  it('caps the longest side and keeps proportions', () => {
    const plan = planCompression(photo, { ...defaults, maxSide: 1000 }, ALL);
    expect(plan.size).toEqual({ width: 1000, height: 750 });
    const portrait = planCompression(
      { width: 3024, height: 4032 },
      { ...defaults, maxSide: 2000 },
      ALL,
    );
    expect(portrait.size).toEqual({ width: 1500, height: 2000 });
  });

  it('never enlarges a small picture', () => {
    const plan = planCompression({ width: 64, height: 48 }, { ...defaults, maxSide: 1920 }, ALL);
    expect(plan.size).toEqual({ width: 64, height: 48 });
  });

  it('fills transparency only for JPEG', () => {
    expect(planCompression(photo, { ...defaults, format: 'webp' }, ALL).background).toBeUndefined();
    expect(planCompression(photo, { ...defaults, format: 'png' }, ALL).background).toBeUndefined();
    expect(planCompression(photo, { ...defaults, background: '#000000' }, ALL).background).toBe(
      '#000000',
    );
  });

  it('allows PNG with a quality aim (the quality is then unused by the encoder)', () => {
    expect(planCompression(photo, { ...defaults, format: 'png' }, ALL).type).toBe('image/png');
  });

  it('refuses a size target with PNG, which is lossless', () => {
    expect(() => planCompression(photo, { ...defaults, format: 'png', aim: 'size' }, ALL)).toThrow(
      'PNG is lossless, so it cannot be squeezed to a file size.',
    );
  });

  it('refuses WebP where the browser cannot write it (Safari)', () => {
    expect(() => planCompression(photo, { ...defaults, format: 'webp' }, SAFARI)).toThrow(
      'This browser cannot save WebP images.',
    );
  });
});

describe('compressedName', () => {
  it('adds -min and the new extension', () => {
    expect(compressedName('holiday.jpg', 'image/jpeg')).toBe('holiday-min.jpg');
    expect(compressedName('scan.PNG', 'image/webp')).toBe('scan-min.webp');
    expect(compressedName('Ünïcödé 写真 📷.heic', 'image/jpeg')).toBe('Ünïcödé 写真 📷-min.jpg');
    expect(compressedName('', 'image/jpeg')).toBe('image-min.jpg');
  });
});

describe('describeSource', () => {
  it('gives the pixel size, and warns about animation', () => {
    expect(describeSource({ width: 800, height: 600 }, false)).toBe('800 × 600 px');
    expect(describeSource({ width: 1, height: 1 }, true)).toBe(
      'Animated, 1 × 1 px: only the first frame is kept',
    );
  });
});
