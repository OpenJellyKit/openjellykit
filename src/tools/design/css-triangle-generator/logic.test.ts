import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import {
  borderTriangle,
  buildCss,
  clipTriangle,
  POLYGONS,
  tooltipParts,
  triangleProps,
  type Direction,
} from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);
const at = (patch: Partial<Options>): Options => ({ ...base, ...patch });
const DIRECTIONS = Object.keys(POLYGONS) as Direction[];

/**
 * An independent model of how a browser paints the borders of an empty box: each border is the
 * triangle between its two outer corners and the single inner point. Returns the colored one, in
 * percentages of the outer box.
 */
function paintedCorners(props: Record<string, string>): string[] {
  const widthOf = (side: string) => Number.parseFloat(props[`border-${side}`] ?? '0') || 0;
  const [top, right, bottom, left] = ['top', 'right', 'bottom', 'left'].map(widthOf) as [
    number,
    number,
    number,
    number,
  ];
  const W = left + right;
  const H = top + bottom;
  const inner: [number, number] = [left, top];
  const corners: Record<string, [number, number][]> = {
    top: [[0, 0], [W, 0], inner],
    right: [[W, 0], [W, H], inner],
    bottom: [[W, H], [0, H], inner],
    left: [[0, H], [0, 0], inner],
  };
  const colored = Object.keys(corners).find(
    (side) => props[`border-${side}`] && !props[`border-${side}`]?.includes('transparent'),
  );
  expect(colored).toBeDefined();
  return (corners[colored ?? 'top'] ?? []).map(
    ([x, y]) => `${Math.round((x / W) * 100)}% ${Math.round((y / H) * 100)}%`,
  );
}

describe('borderTriangle', () => {
  it('writes the classic upward triangle', () => {
    expect(borderTriangle('up', 80, 60, '#1E293B')).toEqual({
      width: '0',
      height: '0',
      'border-left': '40px solid transparent',
      'border-right': '40px solid transparent',
      'border-bottom': '60px solid #1e293b',
    });
  });

  it('keeps half pixels for odd widths', () => {
    expect(borderTriangle('down', 15, 10, '#000')['border-left']).toBe('7.5px solid transparent');
  });

  it.each(DIRECTIONS)('paints the same triangle as clip-path when pointing %s', (direction) => {
    const painted = paintedCorners(borderTriangle(direction, 120, 70, '#ff0000'));
    expect(painted.sort()).toEqual(POLYGONS[direction].split(', ').sort());
  });

  it('makes an outer box of exactly the asked size', () => {
    for (const direction of DIRECTIONS) {
      const props = borderTriangle(direction, 90, 50, '#000000');
      const w = (side: string) => Number.parseFloat(props[`border-${side}`] ?? '0') || 0;
      expect(w('left') + w('right')).toBe(90);
      expect(w('top') + w('bottom')).toBe(50);
    }
  });

  it('clamps hostile sizes', () => {
    const props = borderTriangle('up', Number.NaN, 1e9, '#000');
    expect(props['border-left']).toBe('0 solid transparent');
    expect(props['border-bottom']).toBe('400px solid #000000');
  });

  it('rejects a color that is not hex', () => {
    expect(() => borderTriangle('up', 10, 10, 'red')).toThrow(/red/);
  });
});

describe('clipTriangle', () => {
  it('cuts a full-size box', () => {
    expect(clipTriangle('right', 30, 40, '#abcdef')).toEqual({
      width: '30px',
      height: '40px',
      background: '#abcdef',
      'clip-path': 'polygon(0% 0%, 100% 50%, 0% 100%)',
    });
  });

  it('is chosen by the technique option', () => {
    expect(triangleProps(at({ technique: 'clip-path' }))).toHaveProperty('clip-path');
    expect(triangleProps(at({ technique: 'border' }))).not.toHaveProperty('clip-path');
  });
});

describe('tooltipParts', () => {
  it('hangs a downward arrow under the bubble', () => {
    const { bubble, arrow } = tooltipParts(
      at({ make: 'tooltip', side: 'bottom', arrowBase: 16, arrowLength: 8, position: 50 }),
    );
    expect(bubble.position).toBe('relative');
    expect(arrow).toMatchObject({
      content: '""',
      position: 'absolute',
      top: '100%',
      left: 'calc(50% - 8px)',
      'border-left': '8px solid transparent',
      'border-right': '8px solid transparent',
      'border-top': '8px solid #1e293b',
    });
  });

  it('puts a left arrow outside the left edge, pointing left', () => {
    const { arrow } = tooltipParts(
      at({ make: 'tooltip', side: 'left', arrowBase: 20, arrowLength: 6, position: 30 }),
    );
    expect(arrow).toMatchObject({
      right: '100%',
      top: 'calc(30% - 10px)',
      'border-top': '10px solid transparent',
      'border-bottom': '10px solid transparent',
      'border-right': '6px solid #1e293b',
    });
  });

  it('chooses readable text for the bubble', () => {
    expect(tooltipParts(at({ make: 'tooltip', color: '#000000' })).bubble.color).toBe('#ffffff');
    expect(tooltipParts(at({ make: 'tooltip', color: '#ffffff' })).bubble.color).toBe('#111111');
  });
});

describe('buildCss', () => {
  it('writes one rule for a triangle', () => {
    const css = buildCss(base);
    expect(css.startsWith('.triangle {')).toBe(true);
    expect(css.match(/\{/g)).toHaveLength(1);
  });

  it('writes the bubble and its ::after arrow for a tooltip', () => {
    const css = buildCss(at({ make: 'tooltip' }));
    expect(css).toContain('.tooltip {');
    expect(css).toContain('.tooltip::after {');
    expect(css).toContain('content: "";');
  });

  it('never lets the tooltip text into the CSS', () => {
    expect(buildCss(at({ make: 'tooltip', tip: '}</style><b>😀' }))).not.toContain('😀');
  });
});
