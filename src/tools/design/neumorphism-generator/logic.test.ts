import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { background, buildCss, lostShadow, shadowValue, tones } from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);

describe('neumorphism-generator', () => {
  it('derives the dark and light tones from the base color', () => {
    expect(tones(base)).toEqual({ base: '#e0e5ec', dark: '#babfc6', light: '#ffffff' });
  });

  it('builds the default flat element', () => {
    expect(buildCss(base)).toBe(
      [
        '.neumorphic {',
        '  border-radius: 32px;',
        '  background: #e0e5ec;',
        '  box-shadow: 12px 12px 24px #babfc6, -12px -12px 24px #ffffff;',
        '}',
      ].join('\n'),
    );
  });

  it('casts the dark shadow away from the light', () => {
    expect(shadowValue({ ...base, light: 'top-right', distance: 5, blur: 10 })).toBe(
      '-5px 5px 10px #babfc6, 5px -5px 10px #ffffff',
    );
    expect(shadowValue({ ...base, light: 'bottom-right', distance: 5, blur: 10 })).toBe(
      '-5px -5px 10px #babfc6, 5px 5px 10px #ffffff',
    );
    expect(shadowValue({ ...base, light: 'bottom-left', distance: 5, blur: 0 })).toBe(
      '5px -5px 0 #babfc6, -5px 5px 0 #ffffff',
    );
  });

  it('insets both shadows when pressed', () => {
    expect(shadowValue({ ...base, shape: 'pressed' })).toBe(
      'inset 12px 12px 24px #babfc6, inset -12px -12px 24px #ffffff',
    );
    expect(background({ ...base, shape: 'pressed' })).toBe('#e0e5ec');
  });

  it('runs convex from light to dark and concave the other way', () => {
    expect(background({ ...base, shape: 'convex', intensity: 20 })).toBe(
      'linear-gradient(145deg, #faffff, #c7ccd3)',
    );
    expect(background({ ...base, shape: 'concave', intensity: 20 })).toBe(
      'linear-gradient(145deg, #c7ccd3, #faffff)',
    );
    expect(background({ ...base, shape: 'convex', light: 'bottom-left' })).toMatch(
      /^linear-gradient\(35deg, /,
    );
  });

  it('warns when a shadow cannot show', () => {
    expect(lostShadow(base)).toBeNull();
    expect(lostShadow({ ...base, color: '#ffffff' })).toBe('light');
    expect(lostShadow({ ...base, color: '#000000' })).toBe('dark');
  });

  it('normalises the color and clamps edited values', () => {
    expect(tones({ ...base, color: '#E0E5EC' }).base).toBe('#e0e5ec');
    expect(shadowValue({ ...base, distance: 500, blur: -3 })).toBe(
      '50px 50px 0 #babfc6, -50px -50px 0 #ffffff',
    );
    expect(() => tones({ ...base, color: 'nope' })).toThrow('is not a color');
  });
});
