import { describe, expect, it } from 'vitest';
import { num, polylinePath, smoothPath, svgDataUri } from './index';

const square = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
];

describe('num', () => {
  it('rounds without trailing zeros or negative zero', () => {
    expect(num(1.004, 2)).toBe('1');
    expect(num(2.5)).toBe('2.5');
    expect(num(-0.0001)).toBe('0');
    expect(num(12.3456, 1)).toBe('12.3');
  });
});

describe('polylinePath', () => {
  it('joins points with lines', () => {
    expect(
      polylinePath([
        { x: 0, y: 0 },
        { x: 10, y: 5 },
      ]),
    ).toBe('M0 0 L10 5');
  });

  it('closes when asked and is empty for no points', () => {
    expect(polylinePath([{ x: 1, y: 2 }], true)).toBe('M1 2 Z');
    expect(polylinePath([])).toBe('');
  });
});

describe('smoothPath', () => {
  it('draws collinear points as a straight line', () => {
    const d = smoothPath([
      { x: 0, y: 0 },
      { x: 3, y: 0 },
      { x: 6, y: 0 },
    ]);
    // An open end uses the end point itself as its neighbour.
    expect(d).toBe('M0 0 C0.5 0 2 0 3 0 C4 0 5.5 0 6 0');
  });

  it('has one segment per gap when open and one per point when closed', () => {
    expect(smoothPath(square).match(/C/g)).toHaveLength(3);
    const closed = smoothPath(square, { closed: true });
    expect(closed.match(/C/g)).toHaveLength(4);
    expect(closed.endsWith(' 0 0 Z')).toBe(true);
  });

  it('joins a closed curve without a corner', () => {
    const d = smoothPath(square, { closed: true, digits: 4 });
    const numbers = d.match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [];
    // The first control point leaving (0,0) and the last one arriving are mirror images.
    const out = { x: numbers[2] ?? NaN, y: numbers[3] ?? NaN };
    const arrive = { x: numbers.at(-4) ?? NaN, y: numbers.at(-3) ?? NaN };
    expect(out.x + arrive.x).toBeCloseTo(0);
    expect(out.y + arrive.y).toBeCloseTo(0);
  });

  it('with tension 0 puts the control points on the end points', () => {
    expect(
      smoothPath(
        [
          { x: 0, y: 0 },
          { x: 4, y: 4 },
          { x: 8, y: 0 },
        ],
        { tension: 0 },
      ),
    ).toBe('M0 0 C0 0 4 4 4 4 C4 4 8 0 8 0');
  });

  it('handles too few points', () => {
    expect(smoothPath([])).toBe('');
    expect(smoothPath([{ x: 1, y: 1 }])).toBe('M1 1');
    expect(
      smoothPath(
        [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
        { closed: true },
      ),
    ).toBe('M0 0 L1 1 Z');
  });

  it('stays well formed with many points', () => {
    const points = Array.from({ length: 20_000 }, (_, i) => ({ x: i, y: Math.sin(i) }));
    const d = smoothPath(points, { closed: true });
    expect(d.match(/C/g)).toHaveLength(20_000);
    expect(d).not.toMatch(/NaN|Infinity/);
  });
});

describe('svgDataUri', () => {
  it('escapes only what breaks a URL or a quoted CSS string', () => {
    expect(svgDataUri('<svg fill="#fff">\n</svg>')).toBe(
      'data:image/svg+xml,%3Csvg fill=%22%23fff%22%3E %3C/svg%3E',
    );
  });

  it('keeps non-Latin text as it is', () => {
    expect(svgDataUri('<text>日本 é</text>')).toBe(
      'data:image/svg+xml,%3Ctext%3E日本 é%3C/text%3E',
    );
  });
});
