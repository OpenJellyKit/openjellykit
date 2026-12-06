import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { buildCss, clipProperties, gradientValue, stopColors, stopList } from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);
const at = (patch: Partial<Options>): Options => ({ ...base, ...patch });

describe('stopColors', () => {
  it('takes as many colors as asked, normalised', () => {
    expect(stopColors(at({ stops: '2', color1: '#ABC', color2: '#FF0000' }))).toEqual([
      '#aabbcc',
      '#ff0000',
    ]);
    expect(stopColors(at({ stops: '4' }))).toHaveLength(4);
  });

  it('throws a readable error for a color that is not hex', () => {
    expect(() => stopColors(at({ color1: 'purple' }))).toThrow(/purple/);
  });
});

describe('stopList', () => {
  it('spaces blended stops evenly', () => {
    expect(
      stopList(at({ stops: '3', color1: '#000000', color2: '#808080', color3: '#ffffff' })),
    ).toBe('#000000 0%, #808080 50%, #ffffff 100%');
  });

  it('writes equal hard bands, with thirds rounded to two places', () => {
    expect(
      stopList(
        at({ stops: '3', hard: true, color1: '#111111', color2: '#222222', color3: '#333333' }),
      ),
    ).toBe('#111111 0% 33.33%, #222222 33.33% 66.67%, #333333 66.67% 100%');
  });

  it('closes a blended conic gradient on its first color', () => {
    expect(stopList(at({ type: 'conic', stops: '2', color1: '#ff0000', color2: '#0000ff' }))).toBe(
      '#ff0000 0%, #0000ff 50%, #ff0000 100%',
    );
  });

  it('does not repeat the first color for hard conic bands', () => {
    expect(
      stopList(at({ type: 'conic', hard: true, stops: '2', color1: '#ff0000', color2: '#0000ff' })),
    ).toBe('#ff0000 0% 50%, #0000ff 50% 100%');
  });
});

describe('gradientValue', () => {
  const two = { stops: '2' as const, color1: '#7c3aed', color2: '#db2777' };

  it('writes a linear gradient with the angle', () => {
    expect(gradientValue(at({ ...two, angle: 135 }))).toBe(
      'linear-gradient(135deg, #7c3aed 0%, #db2777 100%)',
    );
  });

  it('wraps 360° to 0°', () => {
    expect(gradientValue(at({ ...two, angle: 360 }))).toMatch(/^linear-gradient\(0deg/);
  });

  it('writes the radial shape and ignores the angle', () => {
    expect(gradientValue(at({ ...two, type: 'radial', shape: 'circle', angle: 45 }))).toBe(
      'radial-gradient(circle, #7c3aed 0%, #db2777 100%)',
    );
    expect(gradientValue(at({ ...two, type: 'radial' }))).toMatch(/^radial-gradient\(ellipse,/);
  });

  it('starts a conic gradient from the angle', () => {
    expect(gradientValue(at({ ...two, type: 'conic', angle: 30 }))).toMatch(
      /^conic-gradient\(from 30deg, /,
    );
  });
});

describe('buildCss', () => {
  it('puts the fallback outside @supports and the gradient inside it', () => {
    const css = buildCss(at({ fallback: '#123456', stops: '2' }));
    const [plain, guarded] = css.split('@supports');
    expect(plain).toContain('color: #123456;');
    expect(plain).not.toContain('background-clip');
    expect(guarded).toContain('-webkit-background-clip: text;');
    expect(guarded).toContain('background-clip: text;');
    expect(guarded).toContain('-webkit-text-fill-color: transparent;');
    expect(guarded).toContain('background-image: linear-gradient(90deg,');
  });

  it('has balanced braces', () => {
    const css = buildCss(base);
    expect(css.split('{').length).toBe(css.split('}').length);
  });

  it('is unaffected by the preview text, emoji included', () => {
    expect(buildCss(at({ text: 'Ünïcødé 🎨' }))).toBe(buildCss(at({ text: '' })));
  });
});

describe('clipProperties', () => {
  it('lists the prefixed clip before the standard one', () => {
    const keys = Object.keys(clipProperties(base));
    expect(keys.indexOf('-webkit-background-clip')).toBeLessThan(keys.indexOf('background-clip'));
  });
});

describe('angle help', () => {
  it('describes the angle for conic gradients too, since it is shown for them', () => {
    expect(fields.angle.when?.(at({ type: 'conic' }))).toBe(true);
    expect(fields.angle.help).toMatch(/conic/i);
    expect(fields.angle.help).toMatch(/linear/i);
  });
});
