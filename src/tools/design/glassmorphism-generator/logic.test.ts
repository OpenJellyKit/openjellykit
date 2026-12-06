import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { buildCss, cardTextColor, fallbackBackground, filterValue, glassProperties } from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);

describe('glassmorphism-generator', () => {
  it('builds the default card with the prefixed filter first', () => {
    expect(buildCss(base)).toBe(
      [
        '.glass {',
        '  background: rgba(255, 255, 255, 0.2);',
        '  -webkit-backdrop-filter: blur(12px) saturate(160%);',
        '  backdrop-filter: blur(12px) saturate(160%);',
        '  border: 1px solid rgba(255, 255, 255, 0.35);',
        '  border-radius: 16px;',
        '  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.15);',
        '}',
        '',
        '@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {',
        '  .glass {',
        '    background: rgba(255, 255, 255, 0.8);',
        '  }',
        '}',
      ].join('\n'),
    );
  });

  it('writes only the filters that do something', () => {
    expect(filterValue({ ...base, blur: 0 })).toBe('saturate(160%)');
    expect(filterValue({ ...base, saturate: 100 })).toBe('blur(12px)');
    expect(filterValue({ ...base, blur: 0, saturate: 100 })).toBe('none');
  });

  it('skips the fallback block when there is no filter', () => {
    const css = buildCss({ ...base, blur: 0, saturate: 100 });
    expect(css).not.toContain('@supports');
    expect(css).toContain('backdrop-filter: none;');
  });

  it('leaves out the border and the shadow when they are off', () => {
    const properties = glassProperties({ ...base, border: false, shadow: 0 });
    expect(properties.border).toBeUndefined();
    expect(properties['box-shadow']).toBeUndefined();
  });

  it('keeps a tint that is already opaque enough in the fallback', () => {
    expect(fallbackBackground({ ...base, opacity: 95 })).toBe('rgba(255, 255, 255, 0.95)');
    expect(fallbackBackground({ ...base, opacity: 100 })).toBe('#ffffff');
    expect(fallbackBackground({ ...base, tint: '#0f172a', opacity: 0 })).toBe(
      'rgba(15, 23, 42, 0.8)',
    );
  });

  it('clamps values from an edited address', () => {
    expect(filterValue({ ...base, blur: 999, saturate: 5 })).toBe('blur(40px)');
    expect(glassProperties({ ...base, opacity: -10 }).background).toBe('rgba(255, 255, 255, 0)');
    expect(glassProperties({ ...base, radius: 500 })['border-radius']).toBe('48px');
  });

  it('picks a preview text color that suits the tint', () => {
    expect(cardTextColor({ ...base, tint: '#ffffff', opacity: 100 })).toBe('#111111');
    expect(cardTextColor({ ...base, tint: '#000000', opacity: 100 })).toBe('#ffffff');
  });
});
