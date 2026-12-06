import { describe, expect, it } from 'vitest';
import { buildCss, buildGradient, describeGradient, type GradientOptions } from './logic';

const base: GradientOptions = {
  type: 'linear',
  angle: 135,
  shape: 'circle',
  start: '#0b7c78',
  end: '#7c3aed',
  useMiddle: false,
  middle: '#f59e0b',
  middleAt: 50,
  space: 'srgb',
};

describe('buildGradient', () => {
  it('builds a two-color linear gradient', () => {
    expect(buildGradient(base)).toBe('linear-gradient(135deg, #0b7c78 0%, #7c3aed 100%)');
  });

  it('adds the middle stop at its position', () => {
    expect(buildGradient({ ...base, useMiddle: true, middleAt: 30 })).toBe(
      'linear-gradient(135deg, #0b7c78 0%, #f59e0b 30%, #7c3aed 100%)',
    );
  });

  it('builds radial and conic gradients', () => {
    expect(buildGradient({ ...base, type: 'radial', shape: 'ellipse' })).toBe(
      'radial-gradient(ellipse at center, #0b7c78 0%, #7c3aed 100%)',
    );
    expect(buildGradient({ ...base, type: 'conic', angle: 90 })).toBe(
      'conic-gradient(from 90deg at center, #0b7c78 0%, #7c3aed 100%)',
    );
  });

  it('adds the interpolation color space', () => {
    expect(buildGradient({ ...base, space: 'oklch' })).toBe(
      'linear-gradient(135deg in oklch, #0b7c78 0%, #7c3aed 100%)',
    );
    expect(buildGradient({ ...base, type: 'radial', space: 'hsl' })).toBe(
      'radial-gradient(circle at center in hsl, #0b7c78 0%, #7c3aed 100%)',
    );
    expect(buildGradient({ ...base, type: 'conic', space: 'oklch' })).toBe(
      'conic-gradient(from 135deg at center in oklch, #0b7c78 0%, #7c3aed 100%)',
    );
  });

  it('normalises angles and clamps the middle position', () => {
    expect(buildGradient({ ...base, angle: 495 })).toContain('135deg');
    expect(buildGradient({ ...base, angle: -90 })).toContain('270deg');
    expect(buildGradient({ ...base, angle: 360 })).toContain('0deg');
    expect(buildGradient({ ...base, useMiddle: true, middleAt: 140 })).toContain('#f59e0b 100%');
    expect(buildGradient({ ...base, useMiddle: true, middleAt: -5 })).toContain('#f59e0b 0%');
  });
});

describe('buildCss', () => {
  it('is a single declaration in sRGB', () => {
    expect(buildCss(base)).toBe('background: linear-gradient(135deg, #0b7c78 0%, #7c3aed 100%);');
  });

  it('puts a plain fallback before a color-space gradient', () => {
    expect(buildCss({ ...base, space: 'oklch' })).toBe(
      'background: linear-gradient(135deg, #0b7c78 0%, #7c3aed 100%);\n' +
        'background: linear-gradient(135deg in oklch, #0b7c78 0%, #7c3aed 100%);',
    );
  });
});

describe('describeGradient', () => {
  it('describes the gradient for assistive technology', () => {
    expect(describeGradient(base)).toBe('Linear gradient, #0b7c78 to #7c3aed');
    expect(describeGradient({ ...base, type: 'conic', useMiddle: true })).toBe(
      'Conic gradient, #0b7c78, #f59e0b and #7c3aed',
    );
  });
});
