import { describe, expect, it } from 'vitest';
import { applyEffect, EFFECT_KINDS } from '@/engines/image-filters';
import { defaultValues } from '@/lib/fields';
import { checkPictureSize, effectFor, fileName, MAX_EFFECT_PIXELS } from './logic';
import { fields, type Options } from './options';

const defaults = defaultValues(fields);
const withEffect = (effect: Options['effect'], extra: Partial<Options> = {}): Options => ({
  ...defaults,
  effect,
  ...extra,
});

describe('effectFor', () => {
  it('covers every effect the engine has, and every one runs on a real picture', () => {
    const choices = fields.effect.options.map((o) => o.value);
    expect([...choices].sort()).toEqual([...EFFECT_KINDS].sort());
    for (const choice of choices) {
      const effect = effectFor(withEffect(choice));
      expect(effect.kind).toBe(choice);
      const data = new Uint8ClampedArray(16 * 16 * 4).map((_, i) => (i * 37) % 256);
      expect(applyEffect({ data, width: 16, height: 16 }, effect).data).toHaveLength(1024);
    }
  });

  it('passes each option to the engine under its engine name', () => {
    expect(effectFor(withEffect('look', { look: 'noir', intensity: 40 }))).toEqual({
      kind: 'look',
      look: 'noir',
      intensity: 40,
    });
    expect(effectFor(withEffect('blur', { radius: 12.5 }))).toEqual({ kind: 'blur', radius: 12.5 });
    expect(effectFor(withEffect('colorize', { tint: '#00ff00', strength: 30 }))).toEqual({
      kind: 'colorize',
      color: '#00ff00',
      strength: 30,
    });
    expect(effectFor(withEffect('duotone', { shadow: '#000000', highlight: '#ffffff' }))).toEqual({
      kind: 'duotone',
      shadow: '#000000',
      highlight: '#ffffff',
    });
    expect(effectFor(withEffect('edges', { threshold: 20, invert: true }))).toEqual({
      kind: 'edges',
      threshold: 20,
      invert: true,
    });
    expect(effectFor(withEffect('emboss', { angle: 45, depth: 2 }))).toEqual({
      kind: 'emboss',
      angle: 45,
      strength: 2,
    });
    expect(
      effectFor(withEffect('grain', { amount: 70, grainSize: 3, grainColor: 'color' })),
    ).toEqual({ kind: 'grain', amount: 70, size: 3, color: true });
    expect(effectFor(withEffect('grain', { grainColor: 'mono' }))).toMatchObject({ color: false });
    expect(effectFor(withEffect('gamma', { gamma: 2.2 }))).toEqual({ kind: 'gamma', gamma: 2.2 });
    expect(
      effectFor(withEffect('grayscale', { mix: 'custom', red: 100, green: -20, blue: 0 })),
    ).toEqual({ kind: 'grayscale', mix: 'custom', red: 100, green: -20, blue: 0 });
    expect(
      effectFor(
        withEffect('vignette', {
          vignetteAmount: 70,
          vignetteSize: 30,
          vignetteSoftness: 80,
          vignetteTone: 'light',
        }),
      ),
    ).toEqual({ kind: 'vignette', amount: 70, size: 30, softness: 80, light: true });
    expect(effectFor(withEffect('vignette'))).toEqual({
      kind: 'vignette',
      amount: 50,
      size: 50,
      softness: 50,
      light: false,
    });
  });

  it('the vignette preset starts on a visible darkening of the corners only', () => {
    const data = new Uint8ClampedArray(5 * 5 * 4).fill(200);
    applyEffect({ data, width: 5, height: 5 }, effectFor(withEffect('vignette')));
    expect(data[(2 * 5 + 2) * 4]).toBe(200);
    expect(data[0]).toBeLessThan(150);
  });

  it('starts from settings that change a picture visibly', () => {
    const data = new Uint8ClampedArray([40, 120, 200, 255]);
    applyEffect({ data, width: 1, height: 1 }, effectFor(defaults));
    expect(Array.from(data)).not.toEqual([40, 120, 200, 255]);
  });
});

describe('existing settings and presets', () => {
  it('keeps every option that was there before the vignette, with its default', () => {
    expect(defaults).toMatchObject({
      effect: 'look',
      look: 'vivid',
      intensity: 100,
      radius: 4,
      tint: '#c8742c',
      strength: 60,
      shadow: '#1d2b64',
      highlight: '#f8cdda',
      threshold: 0,
      invert: false,
      angle: 135,
      depth: 1,
      amount: 35,
      grainSize: 1,
      grainColor: 'mono',
      gamma: 1.4,
      mix: 'rec709',
      red: 40,
      green: 40,
      blue: 20,
    });
  });

  it('opens each existing preset on the same effect and settings as before', () => {
    const presets: [Partial<Options>, unknown][] = [
      [{ effect: 'grayscale' }, { kind: 'grayscale', mix: 'rec709', red: 40, green: 40, blue: 20 }],
      [{ effect: 'duotone' }, { kind: 'duotone', shadow: '#1d2b64', highlight: '#f8cdda' }],
      [{ effect: 'colorize' }, { kind: 'colorize', color: '#c8742c', strength: 60 }],
      [{ effect: 'grain' }, { kind: 'grain', amount: 35, size: 1, color: false }],
      [{ effect: 'edges' }, { kind: 'edges', threshold: 0, invert: false }],
      [{ effect: 'gamma' }, { kind: 'gamma', gamma: 1.4 }],
      [
        { effect: 'look', look: 'matte' },
        { kind: 'look', look: 'matte', intensity: 100 },
      ],
      [{ effect: 'emboss' }, { kind: 'emboss', angle: 135, strength: 1 }],
      [
        { effect: 'blur', radius: 8 },
        { kind: 'blur', radius: 8 },
      ],
    ];
    for (const [values, effect] of presets) {
      expect(effectFor({ ...defaults, ...values })).toEqual(effect);
    }
  });
});

describe('fileName', () => {
  it('names the result after the effect or the look', () => {
    expect(fileName(withEffect('look', { look: 'matte' }))).toBe('image-matte');
    expect(fileName(withEffect('blur'))).toBe('image-blurred');
    expect(fileName(withEffect('grayscale'))).toBe('image-black-and-white');
    expect(fileName(withEffect('vignette'))).toBe('image-vignette');
  });
});

describe('checkPictureSize', () => {
  it('takes a picture at the limit and refuses one past it', () => {
    expect(() => checkPictureSize({ width: 8000, height: 5000 }, 100_000_000)).not.toThrow();
    expect(8000 * 5000).toBe(MAX_EFFECT_PIXELS);
    expect(() => checkPictureSize({ width: 8000, height: 5001 }, 100_000_000)).toThrow();
  });
  it('keeps to the smaller canvas of iPhone Safari', () => {
    expect(() => checkPictureSize({ width: 4096, height: 4096 }, 4096 * 4096)).not.toThrow();
    expect(() => checkPictureSize({ width: 4097, height: 4096 }, 4096 * 4096)).toThrow();
  });
  it('refuses a side past what any browser can draw', () => {
    expect(() => checkPictureSize({ width: 20_000, height: 10 }, 100_000_000)).toThrow();
  });
});
