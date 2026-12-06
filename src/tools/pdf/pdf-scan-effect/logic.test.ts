import { PDFDocument } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { applyEffect } from '@/engines/image-filters';
import {
  checkPageCount,
  INK,
  MAX_PAGES,
  MAX_PIXELS,
  MAX_SIDE,
  outputName,
  PAPER,
  placePage,
  renderSize,
  roughen,
  scanEffects,
  scannerTone,
  scanSettings,
  seededRandom,
  seedFor,
  startScanPdf,
} from './logic';
import type { Options } from './options';

vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

const options = (overrides: Partial<Options> = {}): Options => ({
  color: 'gray',
  tilt: 'slight',
  noise: 35,
  blur: 30,
  dpi: '150',
  ...overrides,
});

function solid(width: number, height: number, value: number) {
  const data = new Uint8ClampedArray(width * height * 4).fill(value);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  return { data, width, height };
}

/** A smallest valid JPEG (1×1 grey), written out by hand from the baseline format. */
const TINY_JPEG = Uint8Array.from(
  atob(
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
  ),
  (char) => char.charCodeAt(0),
);

describe('scanSettings', () => {
  it('turns the options into effect strengths', () => {
    expect(scanSettings(options())).toEqual({
      dpi: 150,
      gray: true,
      tilt: 0.6,
      grain: 14,
      blur: 0.78,
    });
    expect(scanSettings(options({ color: 'color', tilt: 'strong', dpi: '200' }))).toMatchObject({
      gray: false,
      tilt: 1.6,
      dpi: 200,
    });
    expect(scanSettings(options({ tilt: 'none', noise: 0, blur: 0 }))).toMatchObject({
      tilt: 0,
      grain: 0,
      blur: 0,
    });
  });

  it('scales the blur with the resolution and clamps bad input', () => {
    expect(scanSettings(options({ blur: 100, dpi: '100' })).blur).toBeCloseTo(0.8);
    expect(scanSettings(options({ blur: 100, dpi: '200' })).blur).toBeCloseTo(1.6);
    expect(scanSettings(options({ blur: 500, noise: Number.NaN })).blur).toBeCloseTo(1.2);
    expect(scanSettings(options({ noise: -20 })).grain).toBe(0);
  });

  it('softens the page at every non-zero softness and resolution', () => {
    // Stripes one pixel wide: any real blur changes them.
    const stripes = () => {
      const data = new Uint8ClampedArray(16 * 16 * 4);
      for (let p = 0; p < 256; p += 1) {
        const value = p % 2 === 0 ? 0 : 255;
        data.set([value, value, value, 255], p * 4);
      }
      return { data, width: 16, height: 16 };
    };
    for (const dpi of ['100', '150', '200'] as const) {
      for (let blur = 5; blur <= 100; blur += 5) {
        const radius = scanSettings(options({ blur, dpi })).blur;
        const before = stripes();
        const after = applyEffect(stripes(), { kind: 'blur', radius });
        expect(after.data, `${blur}% at ${dpi} dpi`).not.toEqual(before.data);
      }
    }
  });
});

describe('seeds', () => {
  it('repeats exactly for the same seed and differs for another', () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    const first = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(first);
    expect(seededRandom(43)()).not.toBe(first[0]);
    for (const value of first) expect(value).toBeGreaterThanOrEqual(0);
    for (const value of first) expect(value).toBeLessThan(1);
  });

  it('derives a stable seed from name and size, Unicode included', () => {
    expect(seedFor('Résumé 📄.pdf', 1000)).toBe(seedFor('Résumé 📄.pdf', 1000));
    expect(seedFor('a.pdf', 1)).not.toBe(seedFor('a.pdf', 2));
    expect(seedFor('', 0)).toBeGreaterThanOrEqual(0);
  });
});

describe('placePage', () => {
  it('tilts within the limit, never quite straight, and the same way every time', () => {
    const settings = scanSettings(options({ tilt: 'strong' }));
    for (let page = 1; page <= 50; page += 1) {
      const placement = placePage(7, page, settings, 1000);
      expect(Math.abs(placement.angle)).toBeLessThanOrEqual(1.6);
      expect(Math.abs(placement.angle)).toBeGreaterThanOrEqual(1.6 * 0.35);
      expect(Math.abs(placement.dx)).toBeLessThanOrEqual(4);
      expect(placement.shade).toBeGreaterThanOrEqual(0.03);
      expect(placement.shade).toBeLessThanOrEqual(0.07);
    }
    expect(placePage(7, 3, settings, 1000)).toEqual(placePage(7, 3, settings, 1000));
    expect(placePage(7, 3, settings, 1000).angle).not.toBe(placePage(7, 4, settings, 1000).angle);
  });

  it('keeps the page straight and centred when tilt is off', () => {
    const placement = placePage(7, 1, scanSettings(options({ tilt: 'none' })), 1000);
    expect(placement).toMatchObject({ dx: 0, dy: 0 });
    expect(Math.abs(placement.angle)).toBe(0);
  });
});

describe('renderSize', () => {
  it('draws a Letter page at the chosen resolution', () => {
    expect(renderSize(612, 792, 150)).toEqual({ width: 1275, height: 1650, scale: 150 / 72 });
    expect(renderSize(595.28, 841.89, 100)).toMatchObject({ width: 826, height: 1169 });
  });

  it('shrinks pages that would pass what an iPhone can draw', () => {
    const poster = renderSize(2384, 3370, 200); // A0
    expect(poster.width).toBeLessThanOrEqual(MAX_SIDE);
    expect(poster.height).toBeLessThanOrEqual(MAX_SIDE);
    expect(poster.width * poster.height).toBeLessThanOrEqual(MAX_PIXELS);
    const banner = renderSize(14_400, 72, 200);
    expect(banner.width).toBeLessThanOrEqual(MAX_SIDE);
    expect(banner.height).toBeGreaterThanOrEqual(1);
  });
});

describe('scannerTone', () => {
  it('maps white to paper and black to toner, darker towards one edge', () => {
    const white = scannerTone(solid(10, 1, 255), { shadeAngle: 0, shade: 0.05 });
    expect(white.data[0]).toBe(PAPER);
    expect(white.data[(9 * 4) as number]).toBe(Math.round(PAPER * (1 - 0.05)));
    expect(white.data[3]).toBe(255);
    const black = scannerTone(solid(2, 2, 0), { shadeAngle: 1, shade: 0 });
    expect(black.data[0]).toBe(INK);
  });

  it('handles a single pixel', () => {
    expect(scannerTone(solid(1, 1, 128), { shadeAngle: 2, shade: 0.07 }).data[0]).toBe(
      Math.round(INK + (128 * (PAPER - INK)) / 255),
    );
  });
});

describe('scanEffects and roughen', () => {
  it('lists only the effects that are on', () => {
    expect(scanEffects(scanSettings(options()), 5).map((effect) => effect.kind)).toEqual([
      'grayscale',
      'blur',
      'grain',
    ]);
    expect(scanEffects(scanSettings(options({ color: 'color', noise: 0, blur: 0 })), 5)).toEqual(
      [],
    );
  });

  it('greys a coloured page and keeps it the same size', () => {
    const pixels = solid(8, 8, 0);
    for (let i = 0; i < pixels.data.length; i += 4) pixels.data[i] = 255;
    const out = roughen(
      pixels,
      scanSettings(options({ noise: 0 })),
      placePage(1, 1, scanSettings(options()), 8),
      9,
    );
    expect(out.width).toBe(8);
    expect(out.data[0]).toBe(out.data[1]);
    expect(out.data[1]).toBe(out.data[2]);
  });

  it('gives the same pixels for the same seed', () => {
    const settings = scanSettings(options({ noise: 100 }));
    const placement = placePage(3, 1, settings, 16);
    const a = roughen(solid(16, 16, 200), settings, placement, 11);
    const b = roughen(solid(16, 16, 200), settings, placement, 11);
    expect(Array.from(a.data)).toEqual(Array.from(b.data));
  });
});

describe('limits and names', () => {
  it('refuses more pages than it can hold', () => {
    expect(() => checkPageCount(MAX_PAGES)).not.toThrow();
    expect(() => checkPageCount(MAX_PAGES + 1)).toThrow(
      'This PDF has 501 pages; this tool scans up to 500 at a time.',
    );
  });

  it('names the output after the input', () => {
    expect(outputName('Signed form.PDF')).toBe('Signed form-scanned.pdf');
  });
});

describe('startScanPdf', () => {
  it('writes one page per picture at the original page size', async () => {
    const pdf = await startScanPdf();
    await pdf.addPage(TINY_JPEG, 612, 792);
    await pdf.addPage(TINY_JPEG, 842, 595);
    const out = await PDFDocument.load(await pdf.save());
    expect(out.getPages().map((page) => [page.getWidth(), page.getHeight()])).toEqual([
      [612, 792],
      [842, 595],
    ]);
  });
});
