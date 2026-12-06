import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { buildCss, shadowLayers, shadowValue } from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);

describe('box-shadow-generator', () => {
  it('builds the default two-layer shadow', () => {
    expect(shadowValue(base)).toBe(
      '0 12px 32px -6px rgba(15, 23, 42, 0.22), 0 4px 8px -2px rgba(15, 23, 42, 0.12)',
    );
    expect(buildCss(base)).toBe(
      'box-shadow: 0 12px 32px -6px rgba(15, 23, 42, 0.22), 0 4px 8px -2px rgba(15, 23, 42, 0.12);',
    );
  });

  it('uses only as many layers as chosen', () => {
    expect(shadowLayers({ ...base, layers: '1' })).toHaveLength(1);
    expect(shadowLayers({ ...base, layers: '3' })).toHaveLength(3);
    expect(shadowValue({ ...base, layers: '3' }).split(', rgba').length).toBe(1);
    expect(shadowValue({ ...base, layers: '3' })).toContain('0 1px 0 1px rgba(15, 23, 42, 0.08)');
  });

  it('writes inset, negative offsets, zero blur and full opacity', () => {
    expect(
      shadowValue({
        ...base,
        layers: '1',
        x1: -8,
        y1: -4,
        blur1: 0,
        spread1: 0,
        opacity1: 100,
        color1: '#FF0000',
        inset1: true,
      }),
    ).toBe('inset -8px -4px 0 #ff0000');
  });

  it('keeps a fully transparent layer rather than dropping it', () => {
    expect(shadowValue({ ...base, layers: '1', opacity1: 0 })).toBe(
      '0 12px 32px -6px rgba(15, 23, 42, 0)',
    );
  });

  it('handles the extremes of every slider', () => {
    const value = shadowValue({
      ...base,
      layers: '1',
      x1: 100,
      y1: -100,
      blur1: 200,
      spread1: -100,
    });
    expect(value).toBe('100px -100px 200px -100px rgba(15, 23, 42, 0.22)');
  });

  it('falls back to one layer when the count is not a number', () => {
    expect(shadowLayers({ ...base, layers: 'x' as Options['layers'] })).toHaveLength(1);
  });
});
