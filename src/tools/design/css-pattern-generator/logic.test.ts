import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { backgroundImage, buildCss, describePattern, previewStyle } from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);

describe('css-pattern-generator', () => {
  it('builds the default staggerless dot pattern', () => {
    // 24px tile, 40% thickness: radius 4.8px, soft edge from 4.3px to 5.3px.
    expect(buildCss(base)).toBe(
      'background-color: #f1f5f4;\n' +
        'background-image: radial-gradient(circle at center, #0b7c78 4.3px, transparent 5.3px);\n' +
        'background-size: 24px 24px;',
    );
  });

  it('gives the preview exactly what the CSS holds', () => {
    const options: Options = { ...base, kind: 'zigzag', size: 30 };
    const style = previewStyle(options);
    const css = buildCss(options);
    expect(css).toContain(`background-image: ${style.backgroundImage};`);
    expect(css).toContain(`background-position: ${style.backgroundPosition};`);
    expect(style.backgroundPosition).toBe('-15px 0, -15px 0, 0 0, 0 0');
    expect(style.backgroundColor).toBe('#f1f5f4');
  });

  it('drops the background color when transparent', () => {
    const options: Options = { ...base, transparent: true };
    expect(buildCss(options)).not.toContain('background-color');
    expect(previewStyle(options)).not.toHaveProperty('backgroundColor');
    expect(describePattern(options)).toBe(
      'Dots pattern in #0b7c78 on a transparent background, repeating every 24 pixels',
    );
  });

  it('honours every stripe direction and the stagger option', () => {
    expect(backgroundImage({ ...base, kind: 'stripes', direction: 'horizontal' })).toContain(
      'to bottom',
    );
    expect(backgroundImage({ ...base, kind: 'stripes', direction: 'vertical' })).toContain(
      'to right',
    );
    expect(backgroundImage({ ...base, kind: 'stripes', direction: 'diagonal-up' })).toContain(
      '135deg',
    );
    expect(backgroundImage({ ...base, kind: 'stripes', direction: 'diagonal-down' })).toContain(
      '225deg',
    );
    expect(buildCss({ ...base, stagger: true })).toContain('background-position: 0 0, 12px 12px;');
  });

  it('handles the smallest and largest tiles the controls allow', () => {
    expect(previewStyle({ ...base, kind: 'grid', size: 4 }).backgroundSize).toBe('4px 4px');
    expect(previewStyle({ ...base, kind: 'checks', size: 200 }).backgroundSize).toBe('200px 200px');
  });

  it('refuses a color that came from an edited link', () => {
    expect(() => buildCss({ ...base, foreground: 'url(x)' })).toThrow(
      '“url(x)” is not a color in #rrggbb form.',
    );
  });

  it('describes the pattern for screen readers', () => {
    expect(describePattern({ ...base, kind: 'checks', size: 16 })).toBe(
      'Checks pattern in #0b7c78 on #f1f5f4, repeating every 16 pixels',
    );
  });
});
