import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { outputName, removeSolid } from './logic';
import type { Options } from './options';

const base: Options = { mode: 'edges', pick: 'auto', color: '#ffffff', tolerance: 10, softness: 0 };

/** A picture from rows of characters: w white, k black, b sky blue, t transparent. */
function picture(rows: string[]) {
  const colors: Record<string, number[]> = {
    w: [255, 255, 255, 255],
    k: [0, 0, 0, 255],
    b: [135, 206, 235, 255],
    t: [0, 0, 0, 0],
  };
  const width = rows[0]!.length;
  const data = new Uint8ClampedArray(width * rows.length * 4);
  rows.forEach((row, y) => [...row].forEach((c, x) => data.set(colors[c]!, (y * width + x) * 4)));
  return { data, width, height: rows.length };
}

function alpha(data: Uint8ClampedArray, width: number): string[] {
  const rows: string[] = [];
  for (let p = 0; p < data.length / 4; p += width) {
    rows.push(
      Array.from({ length: width }, (_, x) => (data[(p + x) * 4 + 3] === 0 ? '.' : '#')).join(''),
    );
  }
  return rows;
}

// The letter O in black on a sky-blue page.
const letter = ['bbbbb', 'bkkkb', 'bkbkb', 'bkkkb', 'bbbbb'];

describe('removeSolid', () => {
  it('finds the background from the edges and keeps the enclosed counter', () => {
    const p = picture(letter);
    const { color, stats } = removeSolid(p.data, p.width, p.height, base);
    expect(color).toEqual({ r: 135, g: 206, b: 235 });
    expect(alpha(p.data, p.width)).toEqual(['.....', '.###.', '.###.', '.###.', '.....']);
    expect(stats.cleared).toBe(16);
  });

  it('clears the counter too in global mode', () => {
    const p = picture(letter);
    removeSolid(p.data, p.width, p.height, { ...base, mode: 'global' });
    expect(alpha(p.data, p.width)).toEqual(['.....', '.###.', '.#.#.', '.###.', '.....']);
  });

  it('uses the chosen colour instead of the detected one', () => {
    const p = picture(letter);
    removeSolid(p.data, p.width, p.height, {
      ...base,
      pick: 'custom',
      color: '#000000',
      mode: 'global',
    });
    expect(alpha(p.data, p.width)).toEqual(['#####', '#...#', '#.#.#', '#...#', '#####']);
  });

  it('says so when nothing would change, naming the colour', () => {
    const p = picture(letter);
    expect(() =>
      removeSolid(p.data, p.width, p.height, { ...base, pick: 'custom', color: '#ffffff' }),
    ).toThrow('No pixels were close enough to #ffffff to be removed');
    const clear = picture(['tt', 'tw']);
    expect(() =>
      removeSolid(clear.data, 2, 2, { ...base, pick: 'custom', color: '#ff0000' }),
    ).toThrow(ToolError);
  });

  it('refuses a bad colour and an all-transparent border', () => {
    const p = picture(letter);
    expect(() => removeSolid(p.data, 5, 5, { ...base, pick: 'custom', color: 'blue' })).toThrow(
      '“blue” is not a colour. Use the form #rrggbb.',
    );
    const ring = picture(['ttt', 'twt', 'ttt']);
    expect(() => removeSolid(ring.data, 3, 3, base)).toThrow('already transparent');
  });

  it('handles a single pixel', () => {
    const p = picture(['w']);
    removeSolid(p.data, 1, 1, base);
    expect(p.data[3]).toBe(0);
  });
});

describe('outputName', () => {
  it('always names a PNG and keeps the stem, Unicode included', () => {
    expect(outputName('logo.JPG')).toBe('logo-transparent.png');
    expect(outputName('café ☕.webp')).toBe('café ☕-transparent.png');
    expect(outputName('archive.tar.png')).toBe('archive.tar-transparent.png');
    expect(outputName('  ')).toBe('image-transparent.png');
  });
});
