import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  anchorOf,
  drawTextLines,
  fitText,
  fontFor,
  graphemes,
  layoutText,
  MAX_TILES,
  measureBlock,
  placeBlock,
  POSITIONS,
  rotatedBounds,
  tileCenters,
  wrapText,
  type Measure,
} from './index';

/** Every character is half the font size wide: easy to reason about by hand. */
const half: Measure = (text, size) => graphemes(text).length * size * 0.5;

describe('graphemes', () => {
  it('keeps emoji sequences and combining accents whole', () => {
    expect(graphemes('é👍🏽👨‍👩‍👧')).toEqual(['é', '👍🏽', '👨‍👩‍👧']);
  });

  it('gives nothing for empty text', () => {
    expect(graphemes('')).toEqual([]);
  });
});

describe('wrapText', () => {
  it('fills lines greedily by width', () => {
    // At size 10 each character is 5 px, so 50 px holds 10 characters.
    expect(wrapText('the quick brown fox jumps', 50, 10, half)).toEqual([
      'the quick',
      'brown fox',
      'jumps',
    ]);
  });

  it('keeps explicit line breaks and blank lines, in every newline style', () => {
    expect(wrapText('one\r\ntwo\n\nthree\rfour', 500, 10, half)).toEqual([
      'one',
      'two',
      '',
      'three',
      'four',
    ]);
  });

  it('collapses runs of spaces and tabs between words', () => {
    expect(wrapText('  a \t  b  ', 500, 10, half)).toEqual(['a b']);
  });

  it('breaks a word wider than the line between characters', () => {
    expect(wrapText('abcdefghijkl', 25, 10, half)).toEqual(['abcde', 'fghij', 'kl']);
  });

  it('never splits an emoji or an accented letter', () => {
    const lines = wrapText('👍🏽👍🏽👍🏽é́', 10, 10, half);
    expect(lines).toEqual(['👍🏽👍🏽', '👍🏽é́']);
  });

  it('still places one character per line when even one does not fit', () => {
    expect(wrapText('abc', 1, 10, half)).toEqual(['a', 'b', 'c']);
  });

  it('wraps non-Latin scripts the same way', () => {
    expect(wrapText('Привет мир مرحبا', 30, 10, half)).toEqual(['Привет', 'мир', 'مرحبا']);
  });

  it('gives no lines for empty or blank text', () => {
    expect(wrapText('', 100, 10, half)).toEqual([]);
    expect(wrapText(' \n\t ', 100, 10, half)).toEqual([]);
  });

  it('handles a long text quickly', () => {
    const text = 'word '.repeat(5000);
    const started = performance.now();
    const lines = wrapText(text, 200, 10, half);
    expect(performance.now() - started).toBeLessThan(1000);
    expect(lines.every((line) => half(line, 10) <= 200)).toBe(true);
    expect(lines.join(' ').split(' ')).toHaveLength(5000);
  });

  it('breaks one huge unspaced word (CJK-like) quickly and loses nothing', () => {
    const word = '字'.repeat(20000);
    const started = performance.now();
    const lines = wrapText(word, 100, 10, half);
    expect(performance.now() - started).toBeLessThan(1000);
    expect(lines).toHaveLength(1000);
    expect(lines.join('')).toBe(word);
  });

  it('keeps right-to-left text and lone surrogates without throwing', () => {
    expect(wrapText('שלום עולם', 1000, 10, half)).toEqual(['שלום עולם']);
    expect(wrapText('a\uD800b', 1000, 10, half)).toEqual(['a\uD800b']);
  });
});

describe('measureBlock and layoutText', () => {
  it('measures the widest line and the leading', () => {
    expect(measureBlock(['ab', 'abcd'], 10, 1.2, half)).toEqual({
      lines: ['ab', 'abcd'],
      fontSize: 10,
      lineHeight: 1.2,
      width: 20,
      height: 24,
    });
  });

  it('wraps then measures', () => {
    const block = layoutText('aa bb cc', 25, 10, 1, half);
    expect(block.lines).toEqual(['aa bb', 'cc']);
    expect(block.width).toBe(25);
    expect(block.height).toBe(20);
  });
});

describe('fitText', () => {
  const options = { minSize: 4, maxSize: 200, lineHeight: 1 };

  it('finds the largest size that fits on one line', () => {
    // "HELLO" is 2.5 × size wide: 100 px fits size 40 exactly; height 40 ≤ 50.
    const block = fitText('HELLO', { width: 100, height: 50 }, options, half);
    expect(block.fontSize).toBe(40);
    expect(block.lines).toEqual(['HELLO']);
    expect(block.fits).toBe(true);
  });

  it('is limited by height when the box is short', () => {
    const block = fitText('HELLO', { width: 1000, height: 30 }, options, half);
    expect(block.fontSize).toBe(30);
  });

  it('wraps onto more lines when that allows a bigger size', () => {
    // One line: 11 chars → size 18 (99 px). Two lines of 5: size 40 needs 80 px of height.
    const block = fitText('HELLO THERE', { width: 100, height: 80 }, options, half);
    expect(block.lines).toEqual(['HELLO', 'THERE']);
    expect(block.fontSize).toBe(40);
  });

  it('stops at the largest size allowed', () => {
    expect(
      fitText('A', { width: 1000, height: 1000 }, { ...options, maxSize: 64 }, half).fontSize,
    ).toBe(64);
  });

  it('says so when even the smallest size overflows', () => {
    const block = fitText('word '.repeat(200), { width: 40, height: 10 }, options, half);
    expect(block.fits).toBe(false);
    expect(block.fontSize).toBe(4);
  });

  it('fits empty text at the largest size with no lines', () => {
    const block = fitText('', { width: 100, height: 100 }, options, half);
    expect(block.lines).toEqual([]);
    expect(block.fits).toBe(true);
    expect(block.fontSize).toBe(200);
  });

  it('finds a size quickly even with an enormous maximum', () => {
    const block = fitText(
      'Hello world',
      { width: 1000, height: 1000 },
      { minSize: 1, maxSize: 1e9, lineHeight: 1 },
      half,
    );
    expect(block.fits).toBe(true);
    expect(block.width).toBeLessThanOrEqual(1000);
    expect(block.height).toBeLessThanOrEqual(1000);
  });

  it('copes with a minimum above the maximum', () => {
    expect(
      fitText('A', { width: 1000, height: 1000 }, { minSize: 50, maxSize: 10, lineHeight: 1 }, half)
        .fontSize,
    ).toBe(50);
  });
});

describe('placeBlock and anchors', () => {
  const area = { width: 1000, height: 500 };
  const block = { width: 200, height: 100 };

  it('puts every named position where it says', () => {
    expect(placeBlock(area, block, anchorOf('top-left'), 10)).toEqual({ x: 10, y: 10 });
    expect(placeBlock(area, block, anchorOf('center'), 10)).toEqual({ x: 400, y: 200 });
    expect(placeBlock(area, block, anchorOf('bottom-right'), 10)).toEqual({ x: 790, y: 390 });
    expect(placeBlock(area, block, anchorOf('top'))).toEqual({ x: 400, y: 0 });
    expect(placeBlock(area, block, anchorOf('left'))).toEqual({ x: 0, y: 200 });
  });

  it('has nine distinct positions', () => {
    const seen = new Set(POSITIONS.map((p) => JSON.stringify(anchorOf(p))));
    expect(seen.size).toBe(9);
  });
});

describe('rotatedBounds', () => {
  it('is unchanged at 0 and swapped at 90', () => {
    expect(rotatedBounds({ width: 40, height: 10 }, 0)).toEqual({ width: 40, height: 10 });
    const turned = rotatedBounds({ width: 40, height: 10 }, 90);
    expect(turned.width).toBeCloseTo(10, 9);
    expect(turned.height).toBeCloseTo(40, 9);
  });

  it('grows a square by √2 at 45°', () => {
    const turned = rotatedBounds({ width: 10, height: 10 }, -45);
    expect(turned.width).toBeCloseTo(10 * Math.SQRT2, 9);
  });
});

describe('tileCenters', () => {
  it('covers the area to every edge in a brick pattern', () => {
    const area = { width: 300, height: 200 };
    const centers = tileCenters(area, { width: 50, height: 20 }, 10);
    // Every corner pixel is inside some stamp.
    for (const [px, py] of [
      [0, 0],
      [299, 0],
      [0, 199],
      [299, 199],
      [150, 100],
    ] as const) {
      const covered = centers.some((c) => Math.abs(c.x - px) <= 30 && Math.abs(c.y - py) <= 15);
      expect(covered).toBe(true);
    }
    // Row spacing is height + gap; alternate rows shift by half a step.
    const middleRow = centers.filter((c) => c.y === 100).map((c) => c.x);
    const nextRow = centers.filter((c) => c.y === 130).map((c) => c.x);
    expect(middleRow).toContain(150);
    expect(nextRow).toContain(180);
    // Nothing returned lies wholly outside the area.
    expect(centers.every((c) => c.x > -25 && c.x < 325 && c.y > -10 && c.y < 210)).toBe(true);
  });

  it('spaces rotated stamps by their bounding box', () => {
    const centers = tileCenters({ width: 100, height: 100 }, { width: 10, height: 10 }, 0, 45);
    const row = centers
      .filter((c) => c.y === 50)
      .map((c) => c.x)
      .sort((a, b) => a - b);
    expect(row[1]! - row[0]!).toBeCloseTo(10 * Math.SQRT2, 9);
  });

  it('refuses a pattern that would need too many stamps', () => {
    expect(() => tileCenters({ width: 4000, height: 4000 }, { width: 5, height: 5 }, 0)).toThrow(
      ToolError,
    );
    expect(() => tileCenters({ width: 4000, height: 4000 }, { width: 5, height: 5 }, 0)).toThrow(
      /more than this tool draws at once/,
    );
  });

  it('stays under the cap when it returns', () => {
    const centers = tileCenters({ width: 1500, height: 1500 }, { width: 40, height: 20 }, 0);
    expect(centers.length).toBeLessThanOrEqual(MAX_TILES);
    expect(centers.length).toBeGreaterThan(1000);
  });

  it('returns no stamps rather than looping on a nonsense gap or size', () => {
    expect(tileCenters({ width: 100, height: 100 }, { width: 10, height: 10 }, Number.NaN)).toEqual(
      [],
    );
    expect(() =>
      tileCenters({ width: 100, height: 100 }, { width: Number.NaN, height: 10 }, 0),
    ).toThrow(ToolError);
  });

  it('refuses a stamp with no size', () => {
    expect(() => tileCenters({ width: 100, height: 100 }, { width: 0, height: 0 }, 5)).toThrow(
      'There is nothing to tile: the stamp has no size.',
    );
  });
});

describe('fontFor', () => {
  it('builds the CSS font shorthand', () => {
    expect(fontFor(32, { family: 'serif' })).toBe(
      '400 32px Georgia, "Times New Roman", Times, serif',
    );
    expect(fontFor(10, { family: 'display', bold: true, italic: true })).toMatch(
      /^italic 700 10px Impact/,
    );
  });
});

type Call = [string, ...unknown[]];

function recorder() {
  const calls: Call[] = [];
  const state: Record<string, unknown> = { globalAlpha: 1 };
  const context = new Proxy(state, {
    get(target, key: string) {
      if (key in target) return target[key];
      return (...args: unknown[]) => calls.push([key, ...args]);
    },
    set(target, key: string, value) {
      target[key] = value;
      calls.push([`set ${key}`, value]);
      return true;
    },
  });
  return { calls, context: context as unknown as CanvasRenderingContext2D };
}

describe('drawTextLines', () => {
  it('fills each line at its centre, aligned within the box', () => {
    const { calls, context } = recorder();
    drawTextLines(context, ['one', '', 'three'], { x: 10, y: 20, width: 100 }, 10, 1.5, 'right', {
      family: 'sans',
      color: '#ff0000',
    });
    const fills = calls.filter((c) => c[0] === 'fillText');
    expect(fills).toEqual([
      ['fillText', 'one', 110, 27.5],
      ['fillText', 'three', 110, 57.5],
    ]);
    expect(calls.some((c) => c[0] === 'strokeText')).toBe(false);
    expect(calls[0]?.[0]).toBe('save');
    expect(calls.at(-1)?.[0]).toBe('restore');
  });

  it('strokes the outline at twice its width before filling, and casts the shadow once', () => {
    const { calls, context } = recorder();
    drawTextLines(context, ['hi'], { x: 0, y: 0, width: 50 }, 20, 1, 'left', {
      family: 'sans',
      color: '#fff',
      outline: { width: 3, color: '#000' },
      shadow: { color: '#000', blur: 4, offsetX: 2, offsetY: 2 },
    });
    const order = calls
      .filter((c) => ['strokeText', 'fillText', 'set lineWidth', 'set shadowBlur'].includes(c[0]))
      .map((c) => `${c[0]}:${String(c[1])}`);
    expect(order).toEqual([
      'set shadowBlur:4',
      'set lineWidth:6',
      'strokeText:hi',
      'set shadowBlur:0',
      'fillText:hi',
    ]);
  });

  it('draws nothing at zero opacity or with no lines', () => {
    const empty = recorder();
    drawTextLines(empty.context, [], { x: 0, y: 0, width: 10 }, 10, 1, 'left', {
      family: 'sans',
      color: '#000',
    });
    const clear = recorder();
    drawTextLines(clear.context, ['a'], { x: 0, y: 0, width: 10 }, 10, 1, 'left', {
      family: 'sans',
      color: '#000',
      opacity: 0,
    });
    expect(empty.calls).toEqual([]);
    expect(clear.calls).toEqual([]);
  });
});
