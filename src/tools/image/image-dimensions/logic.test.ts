import { describe, expect, it } from 'vitest';
import { aspectRatio, buildReadout, megapixels, type Measurement } from './logic';

describe('aspectRatio', () => {
  it('reduces common sizes to their familiar ratios', () => {
    expect(aspectRatio(1920, 1080)).toBe('16:9');
    expect(aspectRatio(4000, 3000)).toBe('4:3');
    expect(aspectRatio(3024, 4032)).toBe('3:4');
    expect(aspectRatio(1080, 1080)).toBe('1:1');
    expect(aspectRatio(2560, 1080)).toBe('2.37:1');
  });

  it('falls back to a decimal for awkward terms', () => {
    expect(aspectRatio(1366, 768)).toBe('1.78:1');
    expect(aspectRatio(768, 1366)).toBe('1:1.78');
    expect(aspectRatio(1, 16_384)).toBe('1:16,384');
    expect(aspectRatio(16_384, 1)).toBe('16,384:1');
  });

  it('returns nothing for empty sizes', () => {
    expect(aspectRatio(0, 10)).toBe('');
    expect(aspectRatio(10, 0)).toBe('');
  });
});

describe('megapixels', () => {
  it('rounds to one place, or two below a megapixel', () => {
    expect(megapixels(4000, 3000)).toBe('12');
    expect(megapixels(4032, 3024)).toBe('12.2');
    expect(megapixels(640, 480)).toBe('0.31');
    expect(megapixels(1, 1)).toBe('0');
  });
});

const photo: Measurement = {
  name: 'IMG_0001.HEIC',
  bytes: 2_500_000,
  format: 'jpeg',
  animated: false,
  width: 3024,
  height: 4032,
  upright: true,
};

describe('buildReadout', () => {
  it('tabulates each image with a CSV copy', () => {
    const readout = buildReadout([photo], 1);
    expect(readout.summary).toEqual({ tone: 'ok', text: 'Measured 1 image' });
    const table = readout.sections[0];
    expect(table?.kind).toBe('table');
    if (table?.kind !== 'table') return;
    expect(table.rows[0]).toEqual([
      'IMG_0001.HEIC',
      'JPEG',
      '3,024 px',
      '4,032 px',
      '3:4',
      '12.2',
      expect.any(String),
    ]);
    const csv = readout.sections.at(-1);
    expect(csv?.kind === 'code' && csv.text.split('\n')[1]).toBe(
      'IMG_0001.HEIC,JPEG,3024,4032,3:4,12.2,2500000',
    );
  });

  it('quotes awkward names in the CSV and keeps Unicode', () => {
    const readout = buildReadout([{ ...photo, name: 'café, "best" 🌅.jpg' }], 1);
    const csv = readout.sections.at(-1);
    expect(csv?.kind === 'code' && csv.text.split('\n')[1]).toMatch(/^"café, ""best"" 🌅\.jpg",/);
  });

  it('notes animation, header-only sizes and failures', () => {
    const readout = buildReadout(
      [
        { ...photo, name: 'loop.gif', format: 'gif', animated: true },
        { ...photo, name: 'scan.tiff', format: 'tiff', upright: false },
        {
          name: 'notes.txt',
          bytes: 12,
          format: null,
          animated: false,
          upright: false,
          error: 'Nope.',
        },
      ],
      3,
    );
    expect(readout.summary).toEqual({ tone: 'warn', text: 'Measured 2 images' });
    const notes = readout.sections.filter((section) => section.kind === 'note');
    expect(notes.map((note) => note.kind === 'note' && note.text)).toEqual([
      'Animated: loop.gif. The size shown is the size of every frame.',
      'This browser could not open scan.tiff, so the size is read from the file header as stored, before any camera rotation.',
      'notes.txt: Nope.',
    ]);
    const table = readout.sections[0];
    expect(table?.kind === 'table' && table.rows[2]?.slice(0, 3)).toEqual([
      'notes.txt',
      'Unknown',
      'Not measured',
    ]);
  });

  it('reports progress while files remain', () => {
    expect(buildReadout([photo], 4).summary?.text).toBe('Measured 1 of 4 images');
  });

  it('handles a large batch', () => {
    const many = Array.from({ length: 500 }, (_, i) => ({ ...photo, name: `p${i}.jpg` }));
    const readout = buildReadout(many, 500);
    expect(readout.summary?.text).toBe('Measured 500 images');
    const table = readout.sections[0];
    expect(table?.kind === 'table' && table.rows.length).toBe(500);
  });
});

describe('review probes', () => {
  it('handles extreme ratios and zero sizes', () => {
    expect(aspectRatio(1, 100000)).toMatch(/^1:/);
    expect(aspectRatio(0, 5)).toBe('');
    expect(aspectRatio(4032, 3024)).toBe('4:3');
    expect(megapixels(1, 1)).toBe('0');
  });
});
