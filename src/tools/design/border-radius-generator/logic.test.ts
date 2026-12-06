import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { buildCss, buildLonghand, radiusValue, shortest } from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);
const corners = (tl: number, tr: number, br: number, bl: number): Partial<Options> => ({
  tl,
  tr,
  br,
  bl,
});

describe('shortest', () => {
  it('collapses like the CSS shorthand', () => {
    expect(shortest(['1', '1', '1', '1'])).toBe('1');
    expect(shortest(['1', '2', '1', '2'])).toBe('1 2');
    expect(shortest(['1', '2', '3', '2'])).toBe('1 2 3');
    expect(shortest(['1', '2', '3', '4'])).toBe('1 2 3 4');
    expect(shortest(['1', '1', '1', '2'])).toBe('1 1 1 2');
  });
});

describe('border-radius-generator', () => {
  it('writes one value when every corner matches', () => {
    expect(buildCss(base)).toBe('border-radius: 24px;');
  });

  it('writes per-corner values in CSS order', () => {
    expect(radiusValue({ ...base, ...corners(0, 8, 16, 32) })).toBe('0 8px 16px 32px');
    expect(radiusValue({ ...base, ...corners(10, 0, 10, 0) })).toBe('10px 0');
  });

  it('uses percentages when asked, including above 100', () => {
    expect(radiusValue({ ...base, unit: '%', ...corners(50, 50, 50, 50) })).toBe('50%');
    expect(radiusValue({ ...base, unit: '%', ...corners(150, 0, 0, 0) })).toBe('150% 0 0');
  });

  it('adds the vertical radii after a slash for elliptical corners', () => {
    const options: Options = {
      ...base,
      unit: '%',
      elliptical: true,
      ...corners(30, 70, 70, 30),
      tlV: 30,
      trV: 30,
      brV: 70,
      blV: 70,
    };
    expect(radiusValue(options)).toBe('30% 70% 70% 30% / 30% 30% 70% 70%');
  });

  it('omits the slash when elliptical values equal the horizontal ones', () => {
    expect(radiusValue({ ...base, elliptical: true })).toBe('24px');
  });

  it('ignores the vertical sliders while elliptical is off', () => {
    expect(radiusValue({ ...base, tlV: 99 })).toBe('24px');
  });

  it('never writes a negative radius', () => {
    expect(radiusValue({ ...base, ...corners(-5, 0, 0, 0) })).toBe('0');
  });

  it('writes longhand declarations', () => {
    expect(buildLonghand({ ...base, elliptical: true, tlV: 12 })).toBe(
      [
        'border-top-left-radius: 24px 12px;',
        'border-top-right-radius: 24px;',
        'border-bottom-right-radius: 24px;',
        'border-bottom-left-radius: 24px;',
      ].join('\n'),
    );
  });
});
