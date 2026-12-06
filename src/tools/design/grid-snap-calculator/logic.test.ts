import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { MAX_LIST, nearbyValues, parseSizes, snap, snapReadout } from './logic';
import { fields, type Inputs } from './options';

const base: Inputs = { ...defaultValues(fields) };

describe('snap', () => {
  it('snaps to the nearest multiple of 8', () => {
    expect(snap(13, 8)).toEqual({ value: 13, down: 8, up: 16, nearest: 16, tie: false });
    expect(snap(11, 8).nearest).toBe(8);
    expect(snap(37, 8)).toMatchObject({ down: 32, up: 40, nearest: 40 });
    expect(snap(35.9, 8).nearest).toBe(32);
  });

  it('rounds exactly halfway up and says so', () => {
    expect(snap(12, 8)).toMatchObject({ nearest: 16, tie: true });
    expect(snap(2, 4)).toMatchObject({ nearest: 4, tie: true });
  });

  it('leaves values on the grid alone', () => {
    expect(snap(24, 8)).toEqual({ value: 24, down: 24, up: 24, nearest: 24, tie: false });
    expect(snap(0, 8)).toMatchObject({ down: 0, up: 0, nearest: 0 });
  });

  it('copes with fractional grids without float noise', () => {
    expect(snap(0.3, 0.1)).toMatchObject({ down: 0.3, up: 0.3, nearest: 0.3 });
    expect(snap(10, 4.5)).toMatchObject({ down: 9, up: 13.5, nearest: 9 });
  });

  it('snaps negative sizes, rounding halfway towards the larger value', () => {
    expect(snap(-13, 8)).toMatchObject({ down: -16, up: -8, nearest: -16 });
    expect(snap(-12, 8)).toMatchObject({ nearest: -8, tie: true });
  });

  it('refuses a zero or negative grid', () => {
    expect(() => snap(10, 0)).toThrow('The grid step must be greater than zero.');
    expect(() => snap(10, -8)).toThrow('The grid step must be greater than zero.');
    expect(() => snap(10, Number.NaN)).toThrow('The grid step must be greater than zero.');
    expect(() => snap(Number.NaN, 8)).toThrow('Every value must be a number.');
  });

  it('holds the nearest-line property for every whole size up to 1000', () => {
    for (let value = 0; value <= 1000; value++) {
      const result = snap(value, 8);
      expect(result.nearest % 8).toBe(0);
      expect(Math.abs(result.nearest - value)).toBeLessThanOrEqual(4);
    }
  });
});

describe('nearbyValues', () => {
  it('lists grid lines each side of the nearest', () => {
    expect(nearbyValues(13, 8, 2)).toEqual([
      { multiple: 0, px: 0 },
      { multiple: 1, px: 8 },
      { multiple: 2, px: 16 },
      { multiple: 3, px: 24 },
      { multiple: 4, px: 32 },
    ]);
  });

  it('keeps the count in range', () => {
    expect(nearbyValues(100, 8, 0)).toHaveLength(3);
    expect(nearbyValues(100, 8, 1000)).toHaveLength(25);
  });
});

describe('parseSizes', () => {
  it('reads separated numbers, with an optional px', () => {
    expect(parseSizes('13, 22px;37\n50.5')).toEqual([13, 22, 37, 50.5]);
    expect(parseSizes('')).toEqual([]);
  });

  it('names a value it cannot read', () => {
    expect(() => parseSizes('13, 2rem')).toThrow('“2rem” is not a number.');
    expect(() => parseSizes('١٣')).toThrow('“١٣” is not a number.');
  });

  it('caps the list', () => {
    expect(() =>
      parseSizes(
        Array(MAX_LIST + 1)
          .fill('1')
          .join(','),
      ),
    ).toThrow('up to 500 sizes');
  });
});

describe('snapReadout', () => {
  it('summarises the snap', () => {
    expect(snapReadout(base).summary?.text).toBe('13px snaps to 16px on the 8px grid, 3px away.');
    expect(snapReadout({ ...base, value: 24 }).summary?.text).toBe(
      '24px is already on the 8px grid.',
    );
  });

  it('adds a table for a list', () => {
    const readout = snapReadout({ ...base, list: '5 20' });
    expect(readout.sections.at(-1)).toMatchObject({
      kind: 'table',
      rows: [
        ['5', '8', '0', '8'],
        ['20', '24', '16', '24'],
      ],
    });
    expect(snapReadout(base).sections).toHaveLength(2);
  });
});
