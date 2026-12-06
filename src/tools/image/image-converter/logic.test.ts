import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { fields } from './options';
import {
  assertWritable,
  conversionOptions,
  describeSource,
  fieldsFor,
  listFormats,
  outputFileName,
  startingFormat,
  unwritable,
} from './logic';

const base = { format: 'png', quality: 85, background: '#ffffff' } as const;

describe('conversionOptions', () => {
  it('maps every format to its MIME type', () => {
    expect(conversionOptions({ ...base, format: 'jpeg' }).type).toBe('image/jpeg');
    expect(conversionOptions({ ...base, format: 'png' }).type).toBe('image/png');
    expect(conversionOptions({ ...base, format: 'webp' }).type).toBe('image/webp');
    expect(conversionOptions({ ...base, format: 'avif' }).type).toBe('image/avif');
  });

  it('flattens only JPEG onto the background, keeping transparency elsewhere', () => {
    expect(conversionOptions({ ...base, format: 'jpeg', background: '#112233' }).background).toBe(
      '#112233',
    );
    expect(
      conversionOptions({ ...base, format: 'png', background: '#112233' }).background,
    ).toBeUndefined();
    expect(
      conversionOptions({ ...base, format: 'webp', background: '#112233' }).background,
    ).toBeUndefined();
  });

  it('passes the quality through', () => {
    expect(conversionOptions({ ...base, format: 'webp', quality: 1 }).quality).toBe(1);
    expect(conversionOptions({ ...base, format: 'webp', quality: 100 }).quality).toBe(100);
  });

  it('defaults to PNG, which every browser writes', () => {
    expect(fields.format.default).toBe('png');
  });
});

describe('outputFileName', () => {
  it('swaps the extension whatever its case', () => {
    expect(outputFileName('holiday.HEIC', 'jpeg')).toBe('holiday.jpg');
    expect(outputFileName('scan.final.png', 'webp')).toBe('scan.final.webp');
    expect(outputFileName('icon', 'avif')).toBe('icon.avif');
  });

  it('keeps Unicode names and names a nameless file', () => {
    expect(outputFileName('café 🌅.webp', 'png')).toBe('café 🌅.png');
    expect(outputFileName('  ', 'png')).toBe('image.png');
    expect(outputFileName('', 'jpeg')).toBe('image.jpg');
  });
});

describe('writability', () => {
  it('lists formats in plain English', () => {
    expect(listFormats([])).toBe('');
    expect(listFormats(['image/jpeg'])).toBe('JPEG');
    expect(listFormats(['image/jpeg', 'image/png'])).toBe('JPEG and PNG');
    expect(listFormats(['image/jpeg', 'image/png', 'image/webp'])).toBe('JPEG, PNG and WebP');
  });

  it('marks and disables in the menu only the formats this browser cannot write', () => {
    const shown = fieldsFor(['image/jpeg', 'image/png', 'image/webp']);
    expect(shown.format.options).toEqual([
      { value: 'jpeg', label: 'JPEG' },
      { value: 'png', label: 'PNG' },
      { value: 'webp', label: 'WebP' },
      { value: 'avif', label: 'AVIF (not in this browser)', disabled: true },
      { value: 'gif', label: 'GIF' },
    ]);
    // The other fields, and the default, are untouched.
    expect(shown.format.default).toBe('png');
    expect(shown.quality).toBe(fields.quality);
    // Until the browser has been asked, the menu is as declared.
    expect(fieldsFor(null)).toBe(fields);
    expect(
      fieldsFor(['image/jpeg', 'image/png', 'image/webp', 'image/avif']).format.options,
    ).toEqual(fields.format.options);
  });

  it('starts on the preset format, or the default for anything else', () => {
    expect(startingFormat('webp')).toBe('webp');
    expect(startingFormat('gif')).toBe('gif');
    expect(startingFormat(undefined)).toBe('png');
    expect(startingFormat('bmp')).toBe('png');
    expect(startingFormat(3)).toBe('png');
  });

  it('finds what this browser cannot write', () => {
    expect(unwritable(['image/jpeg', 'image/png'])).toEqual(['image/webp', 'image/avif']);
    expect(unwritable(['image/jpeg', 'image/png', 'image/webp', 'image/avif'])).toEqual([]);
  });

  it('refuses an unwritable choice with the alternatives', () => {
    expect(() => assertWritable('png', ['image/png'])).not.toThrow();
    let error: unknown;
    try {
      assertWritable('webp', ['image/jpeg', 'image/png']);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(ToolError);
    expect((error as ToolError).message).toBe('This browser cannot save WebP images.');
    expect((error as ToolError).detail).toBe(
      'It can save JPEG and PNG. Choose one of those instead.',
    );
  });
});

describe('describeSource', () => {
  it('names the format and size, preferring the decoded (upright) size', () => {
    const jpeg = {
      format: 'jpeg',
      mime: 'image/jpeg',
      animated: false,
      width: 4000,
      height: 3000,
    } as const;
    expect(describeSource(jpeg)).toBe('JPEG, 4000 × 3000 px');
    expect(describeSource(jpeg, { width: 3000, height: 4000 })).toBe('JPEG, 3000 × 4000 px');
  });

  it('warns that animation is dropped', () => {
    const gif = {
      format: 'gif',
      mime: 'image/gif',
      animated: true,
      width: 10,
      height: 20,
    } as const;
    expect(describeSource(gif)).toBe('Animated GIF, 10 × 20 px: only the first frame is kept');
    expect(describeSource({ format: 'avif', mime: 'image/avif', animated: true })).toBe(
      'Animated AVIF: only the first frame is kept',
    );
  });

  it('copes with unsized and unknown files', () => {
    expect(describeSource({ format: 'heic', mime: 'image/heic', animated: false })).toBe(
      'HEIC image',
    );
    expect(describeSource(null)).toBe('Unrecognised file');
  });
});

describe('review probes', () => {
  it('names Unicode, dotted and extensionless files sensibly', () => {
    expect(outputFileName('фото 😀.HEIC', 'jpeg')).toBe('фото 😀.jpg');
    expect(outputFileName('archive.tar.png', 'webp')).toBe('archive.tar.webp');
    expect(outputFileName('noext', 'avif')).toBe('noext.avif');
    expect(outputFileName('.png', 'jpeg')).not.toBe('.jpg');
  });
});
