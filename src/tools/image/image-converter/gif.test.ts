import { describe, expect, it } from 'vitest';
import { composeGif, readGif } from '@/engines/gif-decode';
import { ToolError } from '@/lib/errors';
import { ALPHA_THRESHOLD, census, checkGifSize, encodeStillGif } from './gif';
import { checkGifSource, gifNotes, outputFileName } from './logic';

type Pixel = [number, number, number, number];

function image(width: number, height: number, at: (x: number, y: number) => Pixel) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      rgba.set(at(x, y), (y * width + x) * 4);
    }
  }
  return rgba;
}

function decode(bytes: Uint8Array) {
  const gif = readGif(bytes);
  const first = composeGif(gif).next();
  if (first.done) throw new Error('no frame');
  return { gif, rgba: first.value.rgba };
}

function distinctOpaque(rgba: Uint8ClampedArray): number {
  const seen = new Set<number>();
  for (let i = 0; i < rgba.length; i += 4) {
    if ((rgba[i + 3] ?? 0) === 255) {
      seen.add(((rgba[i] ?? 0) << 16) | ((rgba[i + 1] ?? 0) << 8) | (rgba[i + 2] ?? 0));
    }
  }
  return seen.size;
}

/** A smooth 64 × 64 gradient with 4,096 distinct colours. */
const gradient = image(64, 64, (x, y) => [x * 4, y * 4, 128, 255]);

describe('still GIF output', () => {
  it('keeps a picture of few colours exactly, with no palette loss and no transparency', async () => {
    const colours: Pixel[] = [
      [255, 0, 0, 255],
      [0, 128, 255, 255],
      [17, 34, 51, 255],
    ];
    const source = image(5, 3, (x, y) => colours[(x + y) % 3] as Pixel);
    const { bytes, report } = await encodeStillGif(source, 5, 3, {
      colors: 256,
      dither: 'floyd-steinberg',
    });
    expect(Array.from(bytes.subarray(0, 6), (b) => String.fromCharCode(b)).join('')).toBe('GIF89a');
    const { gif, rgba } = decode(bytes);
    expect([gif.width, gif.height]).toEqual([5, 3]);
    expect(gif.frames).toHaveLength(1);
    expect(gif.frames[0]?.transparentIndex).toBeNull();
    expect(Array.from(rgba)).toEqual(Array.from(source));
    expect(report).toEqual({
      partialPixels: 0,
      clearPixels: 0,
      sourceColors: 3,
      paletteColors: 3,
      reduced: false,
    });
  });

  it('makes every pixel either clear or solid at the stated threshold', async () => {
    expect(ALPHA_THRESHOLD).toBe(128);
    const alphas = [0, 1, 127, 128, 200, 255];
    const source = image(6, 1, (x) => [10, 200, 30, alphas[x] ?? 0]);
    const { bytes, report } = await encodeStillGif(source, 6, 1, {
      colors: 256,
      dither: 'none',
    });
    const { gif, rgba } = decode(bytes);
    expect(gif.frames[0]?.transparentIndex).not.toBeNull();
    expect([0, 1, 2, 3, 4, 5].map((p) => rgba[p * 4 + 3])).toEqual([0, 0, 0, 255, 255, 255]);
    // Solid pixels keep their own colour, whatever their alpha was.
    expect(Array.from(rgba.subarray(12, 15))).toEqual([10, 200, 30]);
    expect(report.partialPixels).toBe(4);
    expect(report.clearPixels).toBe(3);
    expect(report.sourceColors).toBe(1);
  });

  it('writes a picture that is clear all over', async () => {
    const source = image(4, 4, () => [255, 255, 255, 0]);
    const { bytes, report } = await encodeStillGif(source, 4, 4, { colors: 2, dither: 'none' });
    const { rgba } = decode(bytes);
    expect(rgba.every((value, i) => i % 4 !== 3 || value === 0)).toBe(true);
    expect(report).toMatchObject({ clearPixels: 16, sourceColors: 0, reduced: false });
  });

  it('reduces many colours to the palette size asked for', async () => {
    for (const colors of [2, 16, 256]) {
      const { bytes, report } = await encodeStillGif(gradient, 64, 64, {
        colors,
        dither: 'floyd-steinberg',
      });
      const { rgba } = decode(bytes);
      expect(report.reduced).toBe(true);
      expect(report.sourceColors).toBe(4096);
      expect(report.paletteColors).toBeLessThanOrEqual(colors);
      expect(distinctOpaque(rgba)).toBeLessThanOrEqual(colors);
      expect(rgba.every((value, i) => i % 4 !== 3 || value === 255)).toBe(true);
    }
  });

  it('keeps one palette entry for see-through areas', async () => {
    const source = image(64, 64, (x, y) => (x < 8 ? [0, 0, 0, 0] : [x * 4, y * 4, 128, 255]));
    const { bytes, report } = await encodeStillGif(source, 64, 64, { colors: 8, dither: 'none' });
    const { gif, rgba } = decode(bytes);
    expect(report.paletteColors).toBeLessThanOrEqual(7);
    expect(gif.frames[0]?.transparentIndex).toBe(report.paletteColors);
    expect(distinctOpaque(rgba)).toBeLessThanOrEqual(7);
    for (let y = 0; y < 64; y += 1) {
      expect(rgba[(y * 64 + 3) * 4 + 3]).toBe(0);
      expect(rgba[(y * 64 + 40) * 4 + 3]).toBe(255);
    }
  });

  it('keeps exactly 256 opaque colours, but needs one slot for transparency', async () => {
    const opaque = image(16, 16, (x, y) => [x * 16, y * 16, 7, 255]);
    const kept = await encodeStillGif(opaque, 16, 16, { colors: 256, dither: 'ordered' });
    expect(kept.report.reduced).toBe(false);
    expect(Array.from(decode(kept.bytes).rgba)).toEqual(Array.from(opaque));

    const withHole = new Uint8ClampedArray(opaque);
    withHole[3] = 0;
    const squeezed = await encodeStillGif(withHole, 16, 16, { colors: 256, dither: 'none' });
    expect(squeezed.report.sourceColors).toBe(255);
    expect(squeezed.report.reduced).toBe(false);

    const twoSlots = await encodeStillGif(opaque, 16, 16, { colors: 255, dither: 'none' });
    expect(twoSlots.report.reduced).toBe(true);
  });

  it('dithers: diffusion keeps the average colour of a gradient closer than none', async () => {
    const mean = (rgba: Uint8ClampedArray) => {
      let sum = 0;
      for (let i = 0; i < rgba.length; i += 4) sum += rgba[i] ?? 0;
      return sum / (rgba.length / 4);
    };
    const ramp = image(256, 8, (x) => [x, x, x, 255]);
    const target = mean(ramp);
    const errors: Record<string, number> = {};
    for (const dither of ['none', 'ordered', 'floyd-steinberg'] as const) {
      const { bytes } = await encodeStillGif(ramp, 256, 8, { colors: 4, dither });
      errors[dither] = Math.abs(mean(decode(bytes).rgba) - target);
    }
    expect(errors['floyd-steinberg']).toBeLessThan(2);
    expect(errors['floyd-steinberg']).toBeLessThanOrEqual(errors.none ?? 0);
  });

  it('clamps a colour count outside 2 to 256', async () => {
    const low = await encodeStillGif(gradient, 64, 64, { colors: 1, dither: 'none' });
    expect(low.report.paletteColors).toBeLessThanOrEqual(2);
    const high = await encodeStillGif(gradient, 64, 64, { colors: 9999, dither: 'none' });
    expect(high.report.paletteColors).toBeLessThanOrEqual(256);
  });

  it('handles a large noisy picture', async () => {
    let seed = 12345;
    const random = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return (seed >> 16) & 255;
    };
    const size = 512;
    const noise = image(size, size, () => [random(), random(), random(), 255]);
    const { bytes, report } = await encodeStillGif(noise, size, size, {
      colors: 256,
      dither: 'floyd-steinberg',
    });
    expect(report.reduced).toBe(true);
    expect(decode(bytes).gif.width).toBe(size);
  });

  it('refuses a picture past 4096 px a side, and pixels of the wrong length', async () => {
    expect(() => checkGifSize(4096, 4096)).not.toThrow();
    let error: unknown;
    try {
      checkGifSize(4097, 300);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(ToolError);
    expect((error as ToolError).message).toBe('This picture is too large to save as a GIF here.');
    expect((error as ToolError).detail).toBe(
      'It is 4097 × 300 px; GIF output takes up to 4096 px a side. Resize it first.',
    );
    await expect(
      encodeStillGif(new Uint8ClampedArray(12), 2, 2, { colors: 256, dither: 'none' }),
    ).rejects.toThrow('The picture could not be read for GIF output.');
  });
});

describe('still GIF output, edge cases', () => {
  /** 17 × 17 pixels in 289 colours, a third at alpha 127 (clear) and a third at 128 (solid). */
  const mixed = image(17, 17, (x, y) => [
    (x * 15) & 255,
    (y * 15) & 255,
    (x * y) & 255,
    [127, 128, 255][(x + y) % 3] ?? 255,
  ]);

  it('leaves exactly the pixels under alpha 128 clear in every dither mode, the same way each run', async () => {
    for (const dither of ['none', 'ordered', 'floyd-steinberg'] as const) {
      for (const colors of [2, 3, 256]) {
        const first = await encodeStillGif(mixed, 17, 17, { colors, dither });
        const again = await encodeStillGif(mixed, 17, 17, { colors, dither });
        expect(Array.from(again.bytes)).toEqual(Array.from(first.bytes));
        const { gif, rgba } = decode(first.bytes);
        expect(first.report.reduced).toBe(colors < 256);
        expect(gif.frames[0]?.transparentIndex).toBe(first.report.paletteColors);
        expect(first.report.paletteColors).toBeLessThanOrEqual(colors - 1);
        for (let p = 0; p < 17 * 17; p += 1) {
          expect(rgba[p * 4 + 3]).toBe((mixed[p * 4 + 3] ?? 0) >= 128 ? 255 : 0);
        }
      }
    }
  });

  it('keeps 256 solid colours plus see-through areas as 255 colours and the clear entry', async () => {
    const source = image(17, 16, (x, y) => (x === 16 ? [0, 0, 0, 0] : [x * 16, y * 16, 7, 255]));
    const { bytes, report } = await encodeStillGif(source, 17, 16, { colors: 256, dither: 'none' });
    expect(report).toMatchObject({ sourceColors: 256, reduced: true });
    expect(report.paletteColors).toBeLessThanOrEqual(255);
    const { gif, rgba } = decode(bytes);
    expect(gif.frames[0]?.transparentIndex).toBe(report.paletteColors);
    for (let y = 0; y < 16; y += 1) {
      expect(rgba[(y * 17 + 16) * 4 + 3]).toBe(0);
      for (let x = 0; x < 16; x += 1) expect(rgba[(y * 17 + x) * 4 + 3]).toBe(255);
    }
  });

  it('writes a 1 x 1 picture, solid or clear, on either side of the threshold', async () => {
    const cases: [Pixel, number[]][] = [
      [
        [1, 2, 3, 255],
        [1, 2, 3, 255],
      ],
      [
        [1, 2, 3, 0],
        [0, 0, 0, 0],
      ],
      [
        [9, 9, 9, 127],
        [0, 0, 0, 0],
      ],
      [
        [9, 9, 9, 128],
        [9, 9, 9, 255],
      ],
    ];
    for (const [pixel, expected] of cases) {
      const { bytes } = await encodeStillGif(
        image(1, 1, () => pixel),
        1,
        1,
        {
          colors: 2,
          dither: 'floyd-steinberg',
        },
      );
      expect(Array.from(decode(bytes).rgba)).toEqual(expected);
    }
  });
});

describe('census', () => {
  it('counts distinct solid colours exactly, ignoring clear pixels', () => {
    const many = image(256, 256, (x, y) => [x, y, 0, 255]);
    expect(census(many)).toEqual({ partialPixels: 0, clearPixels: 0, colors: 65536 });
    const mixed = image(4, 1, (x) => [x === 3 ? 9 : 1, 2, 3, [255, 255, 50, 255][x] ?? 0]);
    expect(census(mixed)).toEqual({ partialPixels: 1, clearPixels: 1, colors: 2 });
    expect(census(new Uint8ClampedArray(0))).toEqual({
      partialPixels: 0,
      clearPixels: 0,
      colors: 0,
    });
  });
});

describe('GIF notes and names', () => {
  const clean = {
    partialPixels: 0,
    clearPixels: 0,
    sourceColors: 12,
    paletteColors: 12,
    reduced: false,
  };

  it('says nothing when nothing was lost and the file got smaller', () => {
    expect(gifNotes('icon.png', clean, 5000, 1200)).toEqual([]);
  });

  it('warns about partial transparency, merged colours and a larger file', () => {
    const notes = gifNotes(
      'logo 😀.png',
      { ...clean, partialPixels: 1, sourceColors: 48213, paletteColors: 255, reduced: true },
      200 * 1024,
      1536 * 1024,
    );
    expect(notes).toEqual([
      'logo 😀.png: 1 pixel was partly see-through. GIF has no partial transparency, so each is now fully clear (under half opaque) or fully solid (half opaque or more), and soft edges look jagged.',
      'logo 😀.png: the picture has 48,213 colours and the GIF keeps 255, so gradients and fine shading are approximated.',
      'logo 😀.png: the GIF (1.5 MB) is larger than the original (200 KB). GIF compresses photos poorly; JPEG or WebP will usually be smaller.',
    ]);
    expect(gifNotes('a.png', { ...clean, partialPixels: 2500 }, 1, 1)[0]).toContain(
      '2,500 pixels were partly see-through',
    );
  });

  it('names GIF output files', () => {
    expect(outputFileName('photo.JPG', 'gif')).toBe('photo.gif');
    expect(outputFileName('', 'gif')).toBe('image.gif');
    expect(outputFileName('фото.webp', 'gif')).toBe('фото.gif');
  });
});

describe('checkGifSource', () => {
  /** The first bytes of a PNG: signature and an IHDR chunk with this size, and nothing after. */
  function pngHeader(width: number, height: number): Blob {
    const bytes = new Uint8Array(33);
    bytes.set([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52,
    ]);
    const view = new DataView(bytes.buffer);
    view.setUint32(16, width);
    view.setUint32(20, height);
    bytes.set([8, 6, 0, 0, 0], 24);
    return new Blob([bytes], { type: 'image/png' });
  }

  it('refuses a picture past 4096 px a side from its header, before any pixel is decoded', async () => {
    // Only the header exists: decoding would fail as a damaged file, so the size must be read first.
    await expect(checkGifSource(pngHeader(5000, 10))).rejects.toThrow(
      'This picture is too large to save as a GIF here.',
    );
    await expect(checkGifSource(pngHeader(10, 8064))).rejects.toBeInstanceOf(ToolError);
  });

  it('lets through a picture within the limit, or one whose header gives no size', async () => {
    await expect(checkGifSource(pngHeader(4096, 4096))).resolves.toBeUndefined();
    await expect(checkGifSource(new Blob([new Uint8Array(8)]))).resolves.toBeUndefined();
  });
});
