import { describe, expect, it } from 'vitest';
import type { EncodeType } from '@/engines/image-canvas';
import { narrowSelect } from '@/lib/fields';
import {
  chosenFormat,
  describeImage,
  encoderQuality,
  fitLongestSide,
  FORMATS,
  isAnimated,
  outputName,
  PREFERRED,
  PRESET_PREFERRED,
  sameFormatNote,
  savedFraction,
  TYPE_OF,
} from './logic';
import { fields } from './options';

/*
 * Real files, a few pixels across, written by other encoders (libvips for the
 * GIFs and WebPs, FFmpeg for the PNGs and the AVIF sequence), so the answers
 * here do not come from the code under test. For AVIF only the opening file
 * type box is kept: it is the part that says whether the file is a sequence.
 */
const fixture = (base64: string) => new Uint8Array(Buffer.from(base64, 'base64'));

const GIF_TWO_FRAMES = fixture(
  'R0lGODlhBAAEAIAAAExpcQAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQFCgAAACwAAAAABAAEAAACBIyPGQUAIfkEBQoAAAAsAAAAAAQABACATGlx////AgSMjxkFADs=',
);
const GIF_STILL = fixture('R0lGODlhBAAEAIAAAExpcf///yH5BAUAAAAALAAAAAAEAAQAAAIEjI8ZBQA7');
const WEBP_TWO_FRAMES = fixture(
  'UklGRoQAAABXRUJQVlA4WAoAAAACAAAAAwAAAwAAQU5JTQYAAAD/////AABBTk1GJgAAAAAAAAAAAAMAAAMAAGQAAAJWUDhMDgAAAC8DwAAABxAR/Q9ERP8DQU5NRioAAAAAAAAAAAADAAADAABkAAAAVlA4TBEAAAAvA8AAAAfQ//73v/+BiOh/AAA=',
);
const WEBP_STILL = fixture('UklGRh4AAABXRUJQVlA4TBEAAAAvA8AAAAfQ//73v/+BiOh/AAA=');
/** A still in the extended layout that animations also use: here it only adds transparency. */
const WEBP_STILL_EXTENDED = fixture(
  'UklGRkgAAABXRUJQVlA4WAoAAAAQAAAAAwAAAwAAQUxQSAoAAAABB1DAiAhERP8DVlA4IBgAAABQAQCdASoEAAQAAsBMJaQABHQAAORAAAA=',
);
const PNG_THREE_FRAMES = fixture(
  'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAACXBIWXMAAAABAAAAAQBPJcTWAAAACGFjVEwAAAADAAAAAM7tusAAAAAaZmNUTAAAAAAAAAAIAAAACAAAAAAAAAAAAAEABQAA+RL9XwAAAEZJREFUeJydjsENwDAMAjkpg2W0dLN2MmL8qPrJp/fAWNgSSLKEW/HrhxpjSk20XYK6y/IBGDrwI6gCelgZk6ozdaXnffzYNcAYG5LFY04AAAAaZmNUTAAAAAEAAAAIAAAAAgAAAAAAAAAGAAEABQAAZr5fpwAAAClmZEFUAAAAAnicY/xvzMBwgMGXh2ELQzHD2R4GB4bNXxh8GHpZGHAAABouB5GeuxnBAAAAGmZjVEwAAAADAAAACAAAAAIAAAAAAAAABgABAAUAAIsojE4AAAApZmRBVAAAAAR4nGP8n8ZwayaDAwPDc4ZlDLMi1dIZDjAwSDJEsTDgAAAlmQdeMTVw1wAAAABJRU5ErkJggg==',
);
const PNG_STILL = fixture(
  'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAACXBIWXMAAAABAAAAAQBPJcTWAAAARklEQVR4nJ2OwQ3AMAwCOSmDZbR0s3YyYvyo+smn98BY2BJIsoRb8euHGmNKTbRdgrrL8gEYOvAjqAJ6WBmTqjN1ped9/Ng1wBgbksVjTgAAAABJRU5ErkJggg==',
);
const AVIF_SEQUENCE_HEAD = fixture('AAAALGZ0eXBhdmlzAAAAAGF2aXNhdmlmbXNmMWlzbzhtaWYxbWlhZk1BMUI=');
const AVIF_STILL_HEAD = fixture('AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZg==');

const ascii = (text: string) => new TextEncoder().encode(text);

function concat(...parts: Uint8Array[]): Uint8Array {
  return new Uint8Array(parts.flatMap((part) => [...part]));
}

describe('isAnimated', () => {
  it('recognises an animated GIF, WebP and PNG, and an AVIF sequence', () => {
    expect(isAnimated(GIF_TWO_FRAMES)).toBe(true);
    expect(isAnimated(WEBP_TWO_FRAMES)).toBe(true);
    expect(isAnimated(PNG_THREE_FRAMES)).toBe(true);
    expect(isAnimated(AVIF_SEQUENCE_HEAD)).toBe(true);
  });

  it('does not flag still images in the same formats', () => {
    expect(isAnimated(GIF_STILL)).toBe(false);
    expect(isAnimated(WEBP_STILL)).toBe(false);
    expect(isAnimated(WEBP_STILL_EXTENDED)).toBe(false);
    expect(isAnimated(PNG_STILL)).toBe(false);
    expect(isAnimated(AVIF_STILL_HEAD)).toBe(false);
  });

  it('reads the older GIF87a signature too', () => {
    const older = GIF_TWO_FRAMES.slice();
    older[4] = 0x37;
    expect(new TextDecoder().decode(older.subarray(0, 6))).toBe('GIF87a');
    expect(isAnimated(older)).toBe(true);
  });

  it('follows the GIF block structure instead of looking for marker bytes', () => {
    // A comment whose text is three image separators, placed before the only frame.
    const comment = Uint8Array.of(0x21, 0xfe, 0x03, 0x2c, 0x2c, 0x2c, 0x00);
    const withComment = concat(GIF_STILL.subarray(0, 19), comment, GIF_STILL.subarray(19));
    expect(isAnimated(withComment)).toBe(false);

    // The same comment between the two frames of the animation changes nothing either.
    const secondFrame = GIF_TWO_FRAMES.lastIndexOf(0x21);
    expect(
      isAnimated(
        concat(
          GIF_TWO_FRAMES.subarray(0, secondFrame),
          comment,
          GIF_TWO_FRAMES.subarray(secondFrame),
        ),
      ),
    ).toBe(true);
  });

  it('steps over a color table that belongs to one GIF frame', () => {
    // The first frame is given its own two-color table in place of the shared
    // one. libvips still reads one frame from the first file and two from the second.
    const withLocalTable = (gif: Uint8Array, ...table: number[]) => {
      const descriptor = gif.indexOf(0x2c);
      return concat(
        gif.subarray(0, descriptor + 9),
        Uint8Array.of(0x80),
        Uint8Array.from(table),
        gif.subarray(descriptor + 10),
      );
    };
    // Read as pixel data, this table would end at once and leave an image separator next.
    expect(isAnimated(withLocalTable(GIF_STILL, 0xff, 0x00, 0x2c, 0x00, 0x00, 0x00))).toBe(false);
    // And this one would look like the end of the file, hiding the second frame.
    expect(isAnimated(withLocalTable(GIF_TWO_FRAMES, 0, 0, 0, 0, 0, 0))).toBe(true);
  });

  it('counts frames, so a one-frame animation is a still image', () => {
    // The same PNG, with its animation header rewritten to announce one frame.
    const oneFrame = Buffer.from(PNG_THREE_FRAMES);
    const header = oneFrame.indexOf('acTL');
    expect(oneFrame.readUInt32BE(header + 4)).toBe(3);
    oneFrame.writeUInt32BE(1, header + 4);
    expect(isAnimated(new Uint8Array(oneFrame))).toBe(false);

    // The WebP animation cut off after its first frame, and the GIF likewise.
    const secondWebpFrame = Buffer.from(WEBP_TWO_FRAMES).lastIndexOf('ANMF');
    expect(isAnimated(WEBP_TWO_FRAMES.subarray(0, secondWebpFrame))).toBe(false);
    expect(isAnimated(GIF_TWO_FRAMES.subarray(0, GIF_TWO_FRAMES.lastIndexOf(0x21)))).toBe(false);
  });

  it('finds the AVIF sequence brand wherever it is listed, but not in the version field', () => {
    const box = (...fields: string[]) => {
      const body = ascii(`ftyp${fields.join('')}`);
      return concat(Uint8Array.of(0, 0, 0, body.length + 4), body);
    };
    expect(isAnimated(box('avif', '\0\0\0\0', 'mif1', 'avis'))).toBe(true);
    expect(isAnimated(box('avif', 'avis', 'mif1', 'miaf'))).toBe(false);
    // Brands are only read inside the box, not from whatever follows it.
    expect(isAnimated(concat(box('avif', '\0\0\0\0', 'mif1'), ascii('avis')))).toBe(false);
  });

  it('says no for other kinds of file', () => {
    expect(isAnimated(new Uint8Array(0))).toBe(false);
    expect(isAnimated(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46))).toBe(false);
    expect(isAnimated(ascii('GIF is not what this text file is'))).toBe(false);
    expect(isAnimated(ascii('RIFF\x24\0\0\0WAVEfmt ANMFANMF'))).toBe(false);
    expect(isAnimated(ascii('\0\0\0\x18ftypisom\0\0\0\0isommp42'))).toBe(false);
    expect(isAnimated(ascii('<svg xmlns="http://www.w3.org/2000/svg"><animate/></svg>'))).toBe(
      false,
    );
  });

  it('copes with a file cut off at any point', () => {
    for (const file of [GIF_TWO_FRAMES, WEBP_TWO_FRAMES, PNG_THREE_FRAMES, AVIF_SEQUENCE_HEAD]) {
      for (let length = 0; length < file.length; length += 1) {
        expect(typeof isAnimated(file.subarray(0, length))).toBe('boolean');
      }
    }
  });
});

describe('Same as original', () => {
  const CHROME: EncodeType[] = ['image/jpeg', 'image/png', 'image/webp'];
  const SAFARI: EncodeType[] = ['image/jpeg', 'image/png'];

  it('is the default, and the preset values keep their names', () => {
    expect(fields.format.default).toBe('same');
    expect(fields.format.options.map((option) => option.value)).toEqual([
      'same',
      'webp',
      'jpeg',
      'png',
    ]);
    expect(fields.format.options.find((option) => option.value === 'webp')?.label).toBe(
      'WebP (usually smallest)',
    );
  });

  it('gives a JPEG back for a JPEG, and so on for every format the browser writes', () => {
    expect(chosenFormat('same', 'jpeg', CHROME)).toBe('jpeg');
    expect(outputName('a.jpg', chosenFormat('same', 'jpeg', CHROME))).toBe('a-min.jpg');
    expect(chosenFormat('same', 'png', SAFARI)).toBe('png');
    expect(chosenFormat('same', 'webp', CHROME)).toBe('webp');
  });

  it('falls to the nearest format the browser writes, and says so', () => {
    expect(chosenFormat('same', 'heic', CHROME)).toBe('jpeg');
    expect(chosenFormat('same', 'tiff', SAFARI)).toBe('jpeg');
    expect(sameFormatNote('heic', CHROME)).toBe(
      'Same as original saves it as JPEG: browsers cannot save HEIC',
    );
    expect(chosenFormat('same', 'webp', SAFARI)).toBe('png');
    expect(sameFormatNote('webp', SAFARI)).toBe(
      'Same as original saves it as PNG: this browser cannot save WebP',
    );
    // This tool never writes AVIF, even where the browser could.
    expect(chosenFormat('same', 'avif', [...CHROME, 'image/avif'])).toBe('webp');
    expect(chosenFormat('same', 'gif', CHROME)).toBe('png');
  });

  it('says nothing when the format is kept or not recognised', () => {
    expect(sameFormatNote('jpeg', SAFARI)).toBeUndefined();
    expect(sameFormatNote('webp', CHROME)).toBeUndefined();
    expect(sameFormatNote(null, CHROME)).toBeUndefined();
  });

  it('leaves a named format alone', () => {
    expect(chosenFormat('webp', 'jpeg', CHROME)).toBe('webp');
    expect(chosenFormat('png', 'heic', SAFARI)).toBe('png');
  });
});

describe('describeImage', () => {
  it('gives the dimensions of a still image', () => {
    expect(describeImage({ width: 800, height: 600 }, false)).toBe('800 × 600 px');
  });

  it('adds what Same as original will do with the file', () => {
    expect(describeImage({ width: 4032, height: 3024 }, false, null, 'Note')).toBe(
      '4032 × 3024 px. Note',
    );
  });

  it('warns that an animation is reduced to its first frame', () => {
    expect(describeImage({ width: 480, height: 270 }, true)).toBe(
      '480 × 270 px, animated: only the first frame is kept',
    );
  });

  it('gives the real size of a picture this device opened smaller, and the size it opened at', () => {
    expect(describeImage({ width: 8160, height: 6120 }, false, { width: 5100, height: 3825 })).toBe(
      '8160 × 6120 px; this device can open it only at 5100 × 3825 px',
    );
  });
});

describe('fitLongestSide', () => {
  it('scales the longest side down to the limit, keeping proportions', () => {
    expect(fitLongestSide({ width: 4000, height: 3000 }, 2000)).toEqual({
      width: 2000,
      height: 1500,
    });
    expect(fitLongestSide({ width: 3000, height: 4000 }, 2000)).toEqual({
      width: 1500,
      height: 2000,
    });
    expect(fitLongestSide({ width: 1000, height: 1000 }, 250)).toEqual({ width: 250, height: 250 });
  });

  it('never enlarges and treats 0 as no limit', () => {
    expect(fitLongestSide({ width: 800, height: 600 }, 2000)).toEqual({ width: 800, height: 600 });
    expect(fitLongestSide({ width: 800, height: 600 }, 800)).toEqual({ width: 800, height: 600 });
    expect(fitLongestSide({ width: 8000, height: 6000 }, 0)).toEqual({ width: 8000, height: 6000 });
    expect(fitLongestSide({ width: 8000, height: 6000 }, -5)).toEqual({
      width: 8000,
      height: 6000,
    });
  });

  it('keeps at least one pixel on the short side', () => {
    expect(fitLongestSide({ width: 5000, height: 2 }, 100)).toEqual({ width: 100, height: 1 });
  });

  it('returns a copy, not the input object', () => {
    const size = { width: 10, height: 10 };
    expect(fitLongestSide(size, 100)).not.toBe(size);
  });
});

describe('encoderQuality', () => {
  it('scales and clamps for lossy formats', () => {
    expect(encoderQuality('jpeg', 80)).toBe(0.8);
    expect(encoderQuality('webp', 100)).toBe(1);
    expect(encoderQuality('webp', 0)).toBe(0.01);
    expect(encoderQuality('jpeg', 150)).toBe(1);
  });

  it('is undefined for PNG', () => {
    expect(encoderQuality('png', 50)).toBeUndefined();
  });
});

describe('outputName', () => {
  it('changes the extension when converting', () => {
    expect(outputName('photo.png', 'webp')).toBe('photo.webp');
    expect(outputName('scan.JPEG', 'png')).toBe('scan.png');
    expect(outputName('my.holiday.photo.png', 'jpeg')).toBe('my.holiday.photo.jpg');
  });

  it('marks the file when the format is unchanged, so the original is not overwritten', () => {
    expect(outputName('photo.jpg', 'jpeg')).toBe('photo-min.jpg');
    expect(outputName('photo.JPEG', 'jpeg')).toBe('photo-min.jpg');
    expect(outputName('logo.png', 'png')).toBe('logo-min.png');
    expect(outputName('pic.webp', 'webp')).toBe('pic-min.webp');
  });

  it('copes with names that have no extension', () => {
    expect(outputName('screenshot', 'webp')).toBe('screenshot.webp');
  });
});

describe('formats', () => {
  it('knows which formats are lossy and which keep transparency', () => {
    expect(FORMATS.jpeg).toMatchObject({ lossy: true, alpha: false, mime: 'image/jpeg' });
    expect(FORMATS.png).toMatchObject({ lossy: false, alpha: true });
    expect(FORMATS.webp).toMatchObject({ lossy: true, alpha: true });
  });
});

describe('savedFraction', () => {
  it('reports savings and growth', () => {
    expect(savedFraction(1000, 250)).toBe(0.75);
    expect(savedFraction(1000, 1200)).toBeCloseTo(-0.2, 10);
    expect(savedFraction(0, 100)).toBe(0);
  });
});

describe('where the format choice starts', () => {
  const start = (preferred: readonly string[], writable: readonly EncodeType[]) => {
    const writes = (value: string) => {
      const type = TYPE_OF[value as keyof typeof TYPE_OF];
      return type === null || writable.includes(type);
    };
    return narrowSelect(fields.format, writes, preferred.find(writes)).default;
  };

  it('starts on Same as original in every browser', () => {
    expect(start(PREFERRED, ['image/jpeg', 'image/png', 'image/webp'])).toBe('same');
    expect(start(PREFERRED, ['image/jpeg', 'image/png'])).toBe('same');
  });

  it('starts a format preset on WebP, or on JPEG where WebP cannot be written', () => {
    expect(start(PRESET_PREFERRED, ['image/jpeg', 'image/png', 'image/webp'])).toBe('webp');
    expect(start(PRESET_PREFERRED, ['image/jpeg', 'image/png'])).toBe('jpeg');
  });
});
