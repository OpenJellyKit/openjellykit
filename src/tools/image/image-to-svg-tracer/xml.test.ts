// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { traceImage, type TraceInput } from './logic';
import type { Options } from './options';

/*
 * The traced file read by a real XML parser: what a browser, an editor or a cutting machine's
 * software will do with it. logic.test.ts checks what the paths say; this checks that the file is
 * well-formed SVG at all.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

const DEFAULTS: Options = {
  mode: 'color',
  colors: 6,
  shades: 4,
  threshold: 128,
  invert: false,
  smoothing: 50,
  detail: 75,
  speckle: 8,
  clean: false,
  removeBackground: false,
};

function picture(
  width: number,
  height: number,
  paint: (x: number, y: number) => readonly [number, number, number, number],
): TraceInput {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) data.set(paint(x, y), (y * width + x) * 4);
  }
  return { data, width, height };
}

/** A ring, a dot in it and a bar beside it, in three colors on a fourth. */
const emblem = picture(96, 64, (x, y) => {
  const distance = Math.hypot(x + 0.5 - 32, y + 0.5 - 32);
  if (distance < 6) return [240, 190, 40, 255];
  if (distance > 14 && distance < 26) return [200, 30, 30, 255];
  if (x >= 68 && x < 84 && y >= 10 && y < 54) return [20, 60, 200, 255];
  return [250, 250, 245, 255];
});

function parse(svg: string): Document {
  const document = new DOMParser().parseFromString(svg, 'image/svg+xml');
  expect(document.querySelector('parsererror')).toBeNull();
  return document;
}

describe('the traced file as XML', () => {
  const cases: [string, Partial<Options>][] = [
    ['color', {}],
    ['color, background removed', { removeBackground: true }],
    ['color, straight edges', { smoothing: 0 }],
    ['grayscale', { mode: 'gray', shades: 3 }],
    ['black and white', { mode: 'bw' }],
    ['black and white, inverted', { mode: 'bw', invert: true }],
    ['nothing to draw', { mode: 'bw', threshold: 1 }],
  ];

  it.each(cases)('is well-formed SVG: %s', (_name, options) => {
    const result = traceImage(
      { ...emblem, sourceWidth: 480, sourceHeight: 320 },
      { ...DEFAULTS, ...options },
    );
    const root = parse(result.svg).documentElement;
    expect(root.localName).toBe('svg');
    expect(root.namespaceURI).toBe(SVG_NS);
    expect(root.getAttribute('width')).toBe('480');
    expect(root.getAttribute('height')).toBe('320');
    expect(root.getAttribute('viewBox')).toBe('0 0 96 64');

    // Groups of paths and nothing else: no script, no style, no link, no embedded picture.
    const elements = [...root.querySelectorAll('*')];
    expect(new Set(elements.map((element) => element.localName))).toEqual(
      new Set(elements.length ? ['g', 'path'] : []),
    );
    for (const element of elements) expect(element.namespaceURI).toBe(SVG_NS);

    const groups = [...root.children];
    expect(groups.map((group) => group.getAttribute('fill'))).toEqual(result.colors);
    const paths = [...root.querySelectorAll('path')];
    expect(paths).toHaveLength(result.paths);
    for (const path of paths) {
      expect(path.parentElement?.localName).toBe('g');
      expect(path.getAttribute('d')).toMatch(/^M[-\d. MLCZ]+Z$/);
      const names = path.getAttributeNames();
      expect(names.every((name) => name === 'd' || name === 'fill-rule')).toBe(true);
      // A hole is only ever cut with the even-odd rule.
      const loops = path.getAttribute('d')!.split('M').length - 1;
      expect(path.getAttribute('fill-rule')).toBe(loops > 1 ? 'evenodd' : null);
    }
    for (const group of groups) {
      const fill = group.getAttribute('fill')!;
      expect(fill).toMatch(/^#[0-9a-f]{6}$/);
      // The seam-closing outline is the shape's own color, or absent.
      expect([fill, null]).toContain(group.getAttribute('stroke'));
    }
    expect(result.outline).toBe(paths.map((path) => path.getAttribute('d')).join(''));
  });

  it('cuts the hole of a ring with the even-odd rule', () => {
    const result = traceImage(emblem, DEFAULTS);
    const document = parse(result.svg);
    const ring = document.querySelector('g[fill="#c81e1e"] path');
    expect(ring?.getAttribute('fill-rule')).toBe('evenodd');
    const bar = document.querySelector('g[fill="#143cc8"] path');
    expect(bar?.hasAttribute('fill-rule')).toBe(false);
    expect(bar?.getAttribute('d')).toBe('M68 10L84 10L84 54L68 54Z');
  });
});
