import { describe, expect, it } from 'vitest';
import { encodeIndexedGif } from '@/engines/gif-encode';
import { frameRgba, readGif } from '@/engines/gif-decode';
import { ToolError } from '@/lib/errors';
import {
  activeLayer,
  addLayer,
  applyTool,
  checkDeclaredSize,
  colorToHex,
  composite,
  createDrawing,
  EMPTY,
  emptyPixels,
  exportScale,
  floodFill,
  fromRgba,
  hexToColor,
  lineCells,
  MAX_LAYERS,
  maxScale,
  mergeDown,
  mirrored,
  moveLayer,
  paintCells,
  rectCells,
  removeLayer,
  resizeDrawing,
  toggleLayer,
  toIndexed,
  toRgba,
  usedColors,
  withActivePixels,
  type Cell,
  type Drawing,
} from './logic';
import { PALETTES, SAMPLE_ROWS, sampleDrawing } from './palettes';

const RED = 0xff0000;
const BLUE = 0x0000ff;

function grid(pixels: Int32Array, width: number): string[] {
  const rows: string[] = [];
  for (let y = 0; y < pixels.length / width; y += 1) {
    rows.push(
      [...pixels.subarray(y * width, (y + 1) * width)]
        .map((c) => (c === EMPTY ? '.' : c === RED ? 'r' : c === BLUE ? 'b' : '?'))
        .join(''),
    );
  }
  return rows;
}

function messageOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    return (error as Error).message;
  }
  throw new Error('expected a ToolError');
}

describe('colors', () => {
  it('round-trips hex', () => {
    expect(hexToColor('#FF8000')).toBe(0xff8000);
    expect(colorToHex(0x00ff10)).toBe('#00ff10');
    expect(colorToHex(hexToColor('#000000'))).toBe('#000000');
  });

  it('refuses what is not #rrggbb', () => {
    expect(messageOf(() => hexToColor('red'))).toMatch(/“red” is not a color/);
    expect(() => hexToColor('#fff')).toThrow(ToolError);
  });
});

describe('lineCells', () => {
  it('draws a single cell for a zero-length line', () => {
    expect(lineCells([3, 3], [3, 3])).toEqual([[3, 3]]);
  });

  it('draws a 45° diagonal one cell per step', () => {
    expect(lineCells([0, 0], [3, 3])).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
      [3, 3],
    ]);
  });

  it('draws a shallow line with no gaps, both ways, ends included', () => {
    const forward = lineCells([0, 0], [7, 2]);
    expect(forward).toHaveLength(8);
    expect(forward[0]).toEqual([0, 0]);
    expect(forward.at(-1)).toEqual([7, 2]);
    for (let i = 1; i < forward.length; i += 1) {
      const [a, b] = [forward[i - 1] as Cell, forward[i] as Cell];
      expect(Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]))).toBe(1);
    }
    expect(lineCells([7, 2], [0, 0])).toHaveLength(8);
  });
});

describe('rectCells', () => {
  it('outlines a rectangle, each cell once', () => {
    const cells = rectCells([3, 2], [0, 0]);
    expect(cells).toHaveLength(10);
    expect(new Set(cells.map(String)).size).toBe(10);
  });

  it('handles a single row, a single column and a single cell', () => {
    expect(rectCells([0, 0], [4, 0])).toHaveLength(5);
    expect(rectCells([1, 0], [1, 3])).toHaveLength(4);
    expect(rectCells([2, 2], [2, 2])).toEqual([[2, 2]]);
  });
});

describe('mirrored', () => {
  it('reflects across the centre lines', () => {
    expect(mirrored([1, 0], 8, 4, 'x')).toEqual([
      [1, 0],
      [6, 0],
    ]);
    expect(mirrored([1, 0], 8, 4, 'y')).toEqual([
      [1, 0],
      [1, 3],
    ]);
    expect(mirrored([1, 0], 8, 4, 'both')).toHaveLength(4);
    expect(mirrored([1, 0], 8, 4, 'none')).toEqual([[1, 0]]);
  });

  it('does not repeat a cell on the centre line of an odd width', () => {
    expect(mirrored([2, 2], 5, 5, 'both')).toEqual([[2, 2]]);
  });
});

describe('paintCells and applyTool', () => {
  it('paints with mirroring and skips cells outside', () => {
    const pixels = emptyPixels(4, 2);
    paintCells(
      pixels,
      4,
      2,
      [
        [0, 0],
        [9, 9],
        [-1, 0],
      ],
      RED,
      'x',
    );
    expect(grid(pixels, 4)).toEqual(['r..r', '....']);
  });

  it('erases along the stroke', () => {
    const pixels = new Int32Array(4).fill(RED);
    applyTool(pixels, 4, 1, 'eraser', [0, 0], [2, 0], RED, 'none');
    expect(grid(pixels, 4)).toEqual(['...r']);
  });

  it('draws a rectangle outline', () => {
    const pixels = emptyPixels(4, 3);
    applyTool(pixels, 4, 3, 'rect', [0, 0], [3, 2], BLUE, 'none');
    expect(grid(pixels, 4)).toEqual(['bbbb', 'b..b', 'bbbb']);
  });

  it('fills from each mirrored seed', () => {
    const pixels = emptyPixels(5, 1);
    pixels[2] = RED;
    applyTool(pixels, 5, 1, 'fill', [0, 0], [0, 0], BLUE, 'x');
    expect(grid(pixels, 5)).toEqual(['bbrbb']);
  });
});

describe('floodFill', () => {
  it('stays inside an outline and does not leak diagonally', () => {
    const pixels = emptyPixels(5, 5);
    paintCells(pixels, 5, 5, rectCells([0, 0], [4, 4]), RED);
    pixels[1 * 5 + 1] = EMPTY; // still enclosed
    const changed = floodFill(pixels, 5, 5, [2, 2], BLUE);
    expect(changed).toBe(9);
    expect(grid(pixels, 5)).toEqual(['rrrrr', 'rbbbr', 'rbbbr', 'rbbbr', 'rrrrr']);
  });

  it('changes nothing when the color is the same, or the seed is outside', () => {
    const pixels = new Int32Array(9).fill(RED);
    expect(floodFill(pixels, 3, 3, [1, 1], RED)).toBe(0);
    expect(floodFill(pixels, 3, 3, [5, 1], BLUE)).toBe(0);
  });

  it('fills the largest canvas without overflowing the stack', () => {
    const pixels = emptyPixels(128, 128);
    expect(floodFill(pixels, 128, 128, [64, 64], RED)).toBe(128 * 128);
  });
});

describe('layers', () => {
  function twoLayers(): Drawing {
    const drawing = addLayer(createDrawing(2, 1));
    const bottom = new Int32Array([RED, RED]);
    const top = new Int32Array([BLUE, EMPTY]);
    return {
      ...drawing,
      layers: [
        { ...drawing.layers[0]!, pixels: bottom },
        { ...drawing.layers[1]!, pixels: top },
      ],
    };
  }

  it('adds layers above the active one, up to the limit', () => {
    let drawing = createDrawing(4, 4);
    for (let i = 1; i < MAX_LAYERS; i += 1) drawing = addLayer(drawing);
    expect(drawing.layers).toHaveLength(MAX_LAYERS);
    expect(new Set(drawing.layers.map((layer) => layer.id)).size).toBe(MAX_LAYERS);
    expect(messageOf(() => addLayer(drawing))).toBe('A drawing can have up to 8 layers.');
  });

  it('composites the topmost drawn pixel of visible layers', () => {
    const drawing = twoLayers();
    expect(grid(composite(drawing), 2)).toEqual(['br']);
    expect(grid(composite(toggleLayer(drawing, 1)), 2)).toEqual(['rr']);
  });

  it('moves, merges and removes layers', () => {
    const drawing = twoLayers();
    const moved = moveLayer(drawing, -1);
    expect(moved.active).toBe(0);
    expect(grid(composite(moved), 2)).toEqual(['rr']);
    expect(moveLayer(moved, -1)).toBe(moved);
    const merged = mergeDown(drawing);
    expect(merged.layers).toHaveLength(1);
    expect(grid(activeLayer(merged).pixels, 2)).toEqual(['br']);
    const removed = removeLayer(drawing);
    expect(removed.layers).toHaveLength(1);
    expect(removed.active).toBe(0);
  });

  it('clears rather than deletes the last layer', () => {
    const one = withActivePixels(createDrawing(2, 1), new Int32Array([RED, RED]));
    const cleared = removeLayer(one);
    expect(cleared.layers).toHaveLength(1);
    expect(grid(activeLayer(cleared).pixels, 2)).toEqual(['..']);
  });

  it('never changes the drawing it was given', () => {
    const drawing = twoLayers();
    const before = grid(composite(drawing), 2);
    mergeDown(drawing);
    removeLayer(drawing);
    resizeDrawing(drawing, 1, 1);
    expect(grid(composite(drawing), 2)).toEqual(before);
  });
});

describe('resizeDrawing', () => {
  it('crops and extends from the top-left corner', () => {
    const drawing = withActivePixels(
      createDrawing(3, 2),
      new Int32Array([RED, BLUE, RED, BLUE, RED, BLUE]),
    );
    expect(grid(activeLayer(resizeDrawing(drawing, 2, 1)).pixels, 2)).toEqual(['rb']);
    expect(grid(activeLayer(resizeDrawing(drawing, 4, 3)).pixels, 4)).toEqual([
      'rbr.',
      'brb.',
      '....',
    ]);
  });

  it('clamps sizes to 1–128', () => {
    const big = resizeDrawing(createDrawing(4, 4), 500, Number.NaN);
    expect([big.width, big.height]).toEqual([128, 1]);
  });
});

describe('fromRgba', () => {
  it('keeps pixels at least half opaque and empties the rest', () => {
    const rgba = Uint8Array.from([255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 127, 9, 9, 9, 0]);
    expect([...fromRgba(rgba, 4, 1)]).toEqual([RED, 0x00ff00, EMPTY, EMPTY]);
  });

  it('refuses images larger than the editor', () => {
    expect(messageOf(() => fromRgba(new Uint8Array(0), 129, 4))).toBe(
      'This image is 129 × 4 pixels. The editor opens images up to 128 × 128; shrink it first.',
    );
  });
});

describe('checkDeclaredSize', () => {
  // The first bytes of a PNG: signature, then the IHDR chunk with width and height (big-endian).
  const pngHead = (width: number, height: number) => {
    const head = new Uint8Array(33);
    head.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
    new DataView(head.buffer).setUint32(16, width);
    new DataView(head.buffer).setUint32(20, height);
    head.set([8, 6, 0, 0, 0], 24);
    return head;
  };
  // A GIF header: signature, then the logical screen width and height (little-endian).
  const gifHead = (width: number, height: number) => {
    const head = new Uint8Array(13);
    head.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);
    new DataView(head.buffer).setUint16(6, width, true);
    new DataView(head.buffer).setUint16(8, height, true);
    return head;
  };

  it('refuses a picture whose header declares it too large, before it is decoded', () => {
    // A small file can declare a huge picture; decoding it first could exhaust a phone's memory.
    expect(messageOf(() => checkDeclaredSize(pngHead(30_000, 30_000)))).toBe(
      'This image is 30000 × 30000 pixels. The editor opens images up to 128 × 128; shrink it first.',
    );
    expect(messageOf(() => checkDeclaredSize(gifHead(64, 4000)))).toMatch(/64 × 4000/);
  });

  it('lets through pictures within the limit and bytes it cannot read', () => {
    expect(() => checkDeclaredSize(pngHead(128, 128))).not.toThrow();
    expect(() => checkDeclaredSize(gifHead(1, 1))).not.toThrow();
    expect(() => checkDeclaredSize(new Uint8Array(0))).not.toThrow();
    expect(() => checkDeclaredSize(Uint8Array.from([1, 2, 3, 4, 5, 6]))).not.toThrow();
  });
});

describe('export', () => {
  it('limits the scale so the longest side stays within 4096', () => {
    expect(maxScale(16, 16)).toBe(256);
    expect(maxScale(128, 10)).toBe(32);
    expect(exportScale(64, 128, 128)).toBe(32);
    expect(exportScale(0, 8, 8)).toBe(1);
  });

  it('scales each pixel to a solid square and keeps empty cells transparent', () => {
    const rgba = toRgba(new Int32Array([RED, EMPTY]), 2, 1, 2);
    expect(rgba).toHaveLength(4 * 2 * 4);
    const pixel = (x: number, y: number) => [
      ...rgba.subarray((y * 4 + x) * 4, (y * 4 + x) * 4 + 4),
    ];
    expect(pixel(0, 0)).toEqual([255, 0, 0, 255]);
    expect(pixel(1, 1)).toEqual([255, 0, 0, 255]);
    expect(pixel(2, 0)).toEqual([0, 0, 0, 0]);
    expect(pixel(3, 1)).toEqual([0, 0, 0, 0]);
  });

  it('builds an exact palette with a transparent entry for empty cells', () => {
    const image = toIndexed(new Int32Array([RED, EMPTY, BLUE, RED]), 2, 2, 1);
    expect(image.palette).toEqual([
      [255, 0, 0],
      [0, 0, 255],
      [0, 0, 0],
    ]);
    expect(image.transparentIndex).toBe(2);
    expect([...image.indices]).toEqual([0, 2, 1, 0]);
  });

  it('leaves out the transparent entry when every cell is drawn', () => {
    const image = toIndexed(new Int32Array([RED, RED]), 2, 1, 3);
    expect(image.transparentIndex).toBeUndefined();
    expect([image.width, image.height]).toEqual([6, 3]);
  });

  it('refuses more colors than a GIF holds, in words', () => {
    // 256 colors plus empty cells: one entry too many once transparency takes its slot.
    const many = Int32Array.from({ length: 17 * 16 }, (_, i) => (i < 256 ? i : EMPTY));
    expect(messageOf(() => toIndexed(many, 17, 16, 1))).toBe(
      'This drawing uses 256 colors, and a GIF can hold 255 here. Save it as PNG, or use fewer colors.',
    );
    // 256 colors with no empty cell fit exactly.
    const full = Int32Array.from({ length: 256 }, (_, i) => i);
    expect(toIndexed(full, 16, 16, 1).palette).toHaveLength(256);
  });

  it('round-trips through a real GIF with every color exact', async () => {
    const drawing = sampleDrawing();
    const flat = composite(drawing);
    const bytes = await encodeIndexedGif(toIndexed(flat, 16, 16, 2));
    const gif = readGif(bytes);
    expect([gif.width, gif.height]).toEqual([32, 32]);
    const rgba = frameRgba(gif.frames[0]!);
    for (let y = 0; y < 16; y += 1) {
      for (let x = 0; x < 16; x += 1) {
        const at = (y * 2 * 32 + x * 2) * 4;
        const color = flat[y * 16 + x] ?? EMPTY;
        if (color === EMPTY) expect(rgba[at + 3]).toBe(0);
        else
          expect(((rgba[at] ?? 0) << 16) | ((rgba[at + 1] ?? 0) << 8) | (rgba[at + 2] ?? 0)).toBe(
            color,
          );
      }
    }
  });
});

describe('palettes and sample', () => {
  it('lists valid, distinct colors', () => {
    for (const palette of Object.values(PALETTES)) {
      for (const hex of palette) expect(() => hexToColor(hex)).not.toThrow();
      expect(new Set(palette).size).toBe(palette.length);
    }
  });

  it('draws a 16 × 16 sample with four colors', () => {
    expect(SAMPLE_ROWS.every((row) => row.length === 16)).toBe(true);
    expect(usedColors(composite(sampleDrawing()))).toHaveLength(4);
  });
});
