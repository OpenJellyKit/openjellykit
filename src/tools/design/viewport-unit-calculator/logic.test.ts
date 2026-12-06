import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { COMMON_VIEWPORTS, pixelsPerUnit, pxToUnits, unitsToPx, viewportReadout } from './logic';
import { fields, type Inputs } from './options';

const base: Inputs = { ...defaultValues(fields) };

describe('pixelsPerUnit', () => {
  it('takes 1% of the right side', () => {
    expect(pixelsPerUnit('vw', 1440, 900)).toBe(14.4);
    expect(pixelsPerUnit('vh', 1440, 900)).toBe(9);
    expect(pixelsPerUnit('vmin', 1440, 900)).toBe(9);
    expect(pixelsPerUnit('vmax', 1440, 900)).toBe(14.4);
    expect(pixelsPerUnit('vmin', 390, 844)).toBe(3.9);
    expect(pixelsPerUnit('vmax', 390, 844)).toBe(8.44);
  });

  it('treats a square viewport alike in every unit', () => {
    for (const unit of ['vw', 'vh', 'vmin', 'vmax'] as const)
      expect(pixelsPerUnit(unit, 500, 500)).toBe(5);
  });

  it('refuses an empty viewport', () => {
    expect(() => pixelsPerUnit('vw', 0, 900)).toThrow(
      'The viewport width and height must be greater than zero.',
    );
    expect(() => pixelsPerUnit('vh', 1440, -1)).toThrow('greater than zero');
    expect(() => pixelsPerUnit('vh', Number.NaN, 900)).toThrow('Every value must be a number.');
  });
});

describe('conversions', () => {
  it('converts both ways', () => {
    expect(unitsToPx(50, 'vw', 1440, 900)).toBe(720);
    expect(unitsToPx(100, 'vh', 390, 844)).toBe(844);
    expect(pxToUnits(720, 'vw', 1440, 900)).toBe(50);
    expect(pxToUnits(9, 'vmin', 1440, 900)).toBe(1);
  });

  it('round-trips', () => {
    for (const { width, height } of COMMON_VIEWPORTS)
      for (const value of [0, 1, 33.3, 100, -5])
        expect(
          pxToUnits(unitsToPx(value, 'vmax', width, height), 'vmax', width, height),
        ).toBeCloseTo(value, 10);
  });
});

describe('viewportReadout', () => {
  it('converts viewport units to pixels', () => {
    const readout = viewportReadout(base);
    expect(readout.summary?.text).toBe('50vw is 720px in a 1440px × 900px viewport.');
    expect(readout.sections[1]).toMatchObject({
      kind: 'table',
      rows: [
        ['50vw', '720', '1% of the width'],
        ['50vh', '450', '1% of the height'],
        ['50vmin', '450', '1% of the smaller side'],
        ['50vmax', '720', '1% of the larger side'],
      ],
    });
  });

  it('converts pixels to every viewport unit', () => {
    const readout = viewportReadout({ ...base, direction: 'from-px', value: 360 });
    expect(readout.summary?.text).toBe('360px is 25vw in a 1440px × 900px viewport.');
    expect(readout.sections[0]).toMatchObject({
      kind: 'rows',
      rows: [{ value: '25vw' }, { value: '40vh' }, { value: '40vmin' }, { value: '25vmax' }],
    });
  });

  it('rounds awkward fractions', () => {
    const readout = viewportReadout({ ...base, direction: 'from-px', value: 100, width: 390 });
    expect(readout.summary?.text).toBe('100px is 25.641vw in a 390px × 900px viewport.');
  });
});
