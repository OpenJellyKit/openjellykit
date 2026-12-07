import { describe, expect, it } from 'vitest';
import { EFFECT_KINDS } from '@/engines/image-filters';
import { defaultValues } from '@/lib/fields';
import { checkPictureSize, effectFor, fileName, MAX_EFFECT_PIXELS, type Pixels } from './logic';
import { fields, type Options } from './options';
import { runEffect } from './run';

/** The effects of the pixel-effects engine this page offers: all of them. */
const PIXEL_KINDS = [
  'sepia',
  'invert',
  'hue',
  'posterize',
  'solarize',
  'sharpen',
  'threshold',
  'pixelate',
  'sketch',
] as const;

const defaults = defaultValues(fields);
const withEffect = (effect: Options['effect'], extra: Partial<Options> = {}): Options => ({
  ...defaults,
  effect,
  ...extra,
});

/** One row of pixels from [r, g, b, a] colours. */
function px(colors: number[][]): Pixels {
  return {
    width: colors.length,
    height: colors.length ? 1 : 0,
    data: Uint8ClampedArray.from(colors.flat()),
  };
}
/** The picture the page would show for these settings. */
const run = (pixels: Pixels, effect: Options['effect'], extra: Partial<Options> = {}) =>
  Array.from(runEffect(pixels, effectFor(withEffect(effect, extra))).data);

describe('effectFor', () => {
  it('covers every effect both engines have, and every one runs on a real picture', () => {
    const choices = fields.effect.options.map((o) => o.value);
    expect([...choices].sort()).toEqual([...EFFECT_KINDS, ...PIXEL_KINDS].sort());
    for (const choice of choices) {
      const effect = effectFor(withEffect(choice));
      expect(effect.kind).toBe(choice);
      const data = new Uint8ClampedArray(16 * 16 * 4).map((_, i) => (i * 37) % 256);
      const result = runEffect({ data, width: 16, height: 16 }, effect);
      expect(result).toMatchObject({ width: 16, height: 16 });
      expect(result.data).toHaveLength(1024);
    }
  });

  it('shows the controls of the chosen effect and of no other', () => {
    const owners = new Map<string, string[]>();
    for (const choice of fields.effect.options.map((o) => o.value)) {
      // Custom mix and a fixed cutoff bring out the controls that hide behind another choice.
      const values = withEffect(choice, { mix: 'custom', cutoffMode: 'manual' });
      for (const [name, definition] of Object.entries(fields)) {
        if (name === 'effect') continue;
        expect(definition.when, name).toBeTypeOf('function');
        if (definition.when?.(values)) owners.set(name, [...(owners.get(name) ?? []), choice]);
      }
    }
    const shared = [...owners].filter(([, effects]) => effects.length !== 1);
    // Only the strength of a look is shared: sepia is a look with nothing else to set.
    expect(shared).toEqual([['intensity', ['look', 'sepia']]]);
    expect([...owners.keys()].sort()).toEqual(
      Object.keys(fields)
        .filter((name) => name !== 'effect')
        .sort(),
    );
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

  it('passes the options of the pixel effects to their engine', () => {
    expect(effectFor(withEffect('sepia', { intensity: 40 }))).toEqual({
      kind: 'sepia',
      amount: 40,
    });
    expect(effectFor(withEffect('invert', { invertAlpha: true }))).toEqual({
      kind: 'invert',
      alpha: true,
    });
    expect(effectFor(withEffect('hue', { hue: -120 }))).toEqual({ kind: 'hue', degrees: -120 });
    expect(effectFor(withEffect('posterize', { levels: 6 }))).toEqual({
      kind: 'posterize',
      levels: 6,
    });
    expect(effectFor(withEffect('solarize', { solarizeThreshold: 200 }))).toEqual({
      kind: 'solarize',
      threshold: 200,
    });
    expect(
      effectFor(
        withEffect('sharpen', { sharpenAmount: 250, sharpenRadius: 3.5, sharpenThreshold: 8 }),
      ),
    ).toEqual({ kind: 'sharpen', amount: 250, radius: 3.5, threshold: 8 });
    expect(
      effectFor(withEffect('threshold', { cutoffMode: 'auto', cutoff: 90, dither: 'ordered' })),
    ).toEqual({ kind: 'threshold', cutoff: 90, auto: true, dither: 'ordered' });
    expect(effectFor(withEffect('pixelate', { block: 12, palette: '0' }))).toEqual({
      kind: 'pixelate',
      block: 12,
      colors: 0,
    });
    expect(effectFor(withEffect('pixelate', { block: 2, palette: '64' }))).toMatchObject({
      colors: 64,
    });
    expect(effectFor(withEffect('sketch', { pencilWidth: 25 }))).toEqual({
      kind: 'sketch',
      radius: 25,
    });
  });

  it('keeps the settings of one effect out of another that shares a word', () => {
    // Three effects have a threshold and three a radius or an amount; each reads its own field.
    const values = withEffect('edges', {
      threshold: 7,
      solarizeThreshold: 99,
      sharpenThreshold: 33,
      radius: 60,
      sharpenRadius: 4,
      pencilWidth: 12,
      amount: 80,
      sharpenAmount: 300,
    });
    expect(effectFor(values)).toMatchObject({ threshold: 7 });
    expect(effectFor({ ...values, effect: 'solarize' })).toEqual({
      kind: 'solarize',
      threshold: 99,
    });
    expect(effectFor({ ...values, effect: 'sharpen' })).toEqual({
      kind: 'sharpen',
      amount: 300,
      radius: 4,
      threshold: 33,
    });
    expect(effectFor({ ...values, effect: 'blur' })).toEqual({ kind: 'blur', radius: 60 });
    expect(effectFor({ ...values, effect: 'sketch' })).toEqual({ kind: 'sketch', radius: 12 });
    expect(effectFor({ ...values, effect: 'grain' })).toMatchObject({ amount: 80 });
  });

  it('the vignette preset starts on a visible darkening of the corners only', () => {
    const data = new Uint8ClampedArray(5 * 5 * 4).fill(200);
    runEffect({ data, width: 5, height: 5 }, effectFor(withEffect('vignette')));
    expect(data[(2 * 5 + 2) * 4]).toBe(200);
    expect(data[0]).toBeLessThan(150);
  });

  it('starts from settings that change a picture visibly', () => {
    const data = new Uint8ClampedArray([40, 120, 200, 255]);
    runEffect({ data, width: 1, height: 1 }, effectFor(defaults));
    expect(Array.from(data)).not.toEqual([40, 120, 200, 255]);
  });
});

describe('runEffect', () => {
  it('hands back the same buffer from a filter and a new one from a pixel effect', () => {
    const tinted = px([[40, 120, 200, 255]]);
    expect(runEffect(tinted, effectFor(withEffect('gamma'))).data).toBe(tinted.data);
    const original = px([[40, 120, 200, 255]]);
    const inverted = runEffect(original, effectFor(withEffect('invert')));
    expect(inverted.data).not.toBe(original.data);
    expect(Array.from(original.data)).toEqual([40, 120, 200, 255]);
    expect(Array.from(inverted.data)).toEqual([215, 135, 55, 255]);
  });

  it('tones with the CSS sepia matrix, blended by the intensity', () => {
    // 0.393·100 + 0.769·150 + 0.189·200 = 192.4; 0.349·100 + 0.686·150 + 0.168·200 = 171.4;
    // 0.272·100 + 0.534·150 + 0.131·200 = 133.5 (rounds to even).
    expect(run(px([[100, 150, 200, 255]]), 'sepia')).toEqual([192, 171, 134, 255]);
    expect(run(px([[100, 150, 200, 255]]), 'sepia', { intensity: 50 })).toEqual([
      146, 161, 167, 255,
    ]);
    expect(run(px([[100, 150, 200, 255]]), 'sepia', { intensity: 0 })).toEqual([
      100, 150, 200, 255,
    ]);
  });

  it('inverts colour, and transparency only when asked', () => {
    expect(run(px([[10, 20, 30, 128]]), 'invert')).toEqual([245, 235, 225, 128]);
    expect(run(px([[10, 20, 30, 128]]), 'invert', { invertAlpha: true })).toEqual([
      245, 235, 225, 127,
    ]);
  });

  it('turns hue round the wheel and leaves grays alone', () => {
    const colours = [
      [255, 0, 0, 255],
      [90, 90, 90, 40],
    ];
    expect(run(px(colours), 'hue', { hue: 120 })).toEqual([0, 255, 0, 255, 90, 90, 90, 40]);
    expect(run(px(colours), 'hue', { hue: -120 })).toEqual([0, 0, 255, 255, 90, 90, 90, 40]);
    expect(run(px(colours), 'hue', { hue: 0 })).toEqual(colours.flat());
  });

  it('posterizes each channel to evenly spaced levels', () => {
    // Four levels are 0, 85, 170 and 255.
    expect(run(px([[40, 100, 200, 9]]), 'posterize')).toEqual([0, 85, 170, 9]);
    expect(run(px([[40, 100, 200, 9]]), 'posterize', { levels: 2 })).toEqual([0, 0, 255, 9]);
  });

  it('solarizes only the values above the threshold', () => {
    expect(run(px([[100, 200, 128, 255]]), 'solarize')).toEqual([100, 55, 128, 255]);
    expect(run(px([[100, 200, 128, 255]]), 'solarize', { solarizeThreshold: 255 })).toEqual([
      100, 200, 128, 255,
    ]);
  });

  it('sharpens an edge and leaves flat areas and a zero amount alone', () => {
    const flat = { width: 8, height: 8, data: new Uint8ClampedArray(8 * 8 * 4).fill(120) };
    expect(Array.from(runEffect(flat, effectFor(withEffect('sharpen'))).data)).toEqual(
      Array.from(flat.data),
    );
    const edge = px(
      Array.from({ length: 16 }, (_, x) => (x < 8 ? [60, 60, 60, 255] : [180, 180, 180, 255])),
    );
    const sharp = run(edge, 'sharpen');
    // The dark side of the edge gets darker and the light side lighter.
    expect(sharp[7 * 4]).toBeLessThan(60);
    expect(sharp[8 * 4]).toBeGreaterThan(180);
    expect(run(edge, 'sharpen', { sharpenAmount: 0 })).toEqual(Array.from(edge.data));
    // A threshold above the size of the step leaves the edge as it was.
    expect(run(edge, 'sharpen', { sharpenThreshold: 64, sharpenRadius: 1 })).toEqual(
      Array.from(edge.data),
    );
  });

  it('splits into pure black and white at the cutoff, by brightness', () => {
    const picture = px([
      [127, 127, 127, 255],
      [128, 128, 128, 255],
      [255, 0, 0, 77],
    ]);
    // Pure red has brightness 0.299 × 255 = 76.
    expect(run(picture, 'threshold')).toEqual([0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 77]);
    expect(run(picture, 'threshold', { cutoff: 76 })).toEqual([
      255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 77,
    ]);
  });

  it('finds a cutoff between ink and paper automatically, whatever the slider says', () => {
    const ink = [30, 30, 30, 255];
    const paper = [230, 230, 230, 255];
    const page = [ink, paper, paper, paper, ink, paper];
    expect(run(px(page), 'threshold', { cutoffMode: 'auto', cutoff: 0 })).toEqual(
      page.flatMap((colour) => (colour === ink ? [0, 0, 0, 255] : [255, 255, 255, 255])),
    );
  });

  it('dithers a mid-gray into a mix of black and white only', () => {
    for (const dither of ['diffusion', 'ordered'] as const) {
      const gray = { width: 16, height: 16, data: new Uint8ClampedArray(16 * 16 * 4).fill(128) };
      const out = run(gray, 'threshold', { dither });
      expect([...new Set(out.filter((_, i) => i % 4 !== 3))].sort()).toEqual([0, 255]);
    }
  });

  it('fills each block with its average and limits the palette when asked', () => {
    const three = px([
      [0, 0, 0, 255],
      [100, 50, 20, 255],
      [255, 255, 255, 255],
    ]);
    expect(run(three, 'pixelate', { block: 2, palette: '0' })).toEqual([
      50, 25, 10, 255, 50, 25, 10, 255, 255, 255, 255, 255,
    ]);
    const many = Array.from({ length: 64 }, (_, i) => [i * 4, 255 - i * 4, (i * 37) % 256, 255]);
    const out = run(px(many), 'pixelate', { block: 2, palette: '4' });
    const distinct = new Set<string>();
    for (let i = 0; i < out.length; i += 4) distinct.add(out.slice(i, i + 3).join());
    expect(distinct.size).toBeLessThanOrEqual(4);
    expect(distinct.size).toBeGreaterThan(1);
  });

  it('sketches flat areas as white paper and an edge as a gray line', () => {
    const flat = { width: 8, height: 8, data: new Uint8ClampedArray(8 * 8 * 4).fill(70) };
    const paper = Array.from(runEffect(flat, effectFor(withEffect('sketch'))).data);
    expect(paper.filter((_, i) => i % 4 !== 3).every((v) => v === 255)).toBe(true);
    expect(paper[3]).toBe(70);
    const edge = px(
      Array.from({ length: 32 }, (_, x) => (x < 16 ? [40, 40, 40, 255] : [220, 220, 220, 255])),
    );
    const drawn = run(edge, 'sketch', { pencilWidth: 2 });
    expect(drawn[0]).toBe(255);
    expect(drawn[16 * 4]).toBe(drawn[16 * 4 + 1]);
    expect(Math.min(...drawn.filter((_, i) => i % 4 === 0))).toBeLessThan(250);
  });

  it('handles an empty picture in every pixel effect', () => {
    for (const kind of PIXEL_KINDS) expect(run(px([]), kind)).toEqual([]);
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

  it('opens each route that used to be a tool of its own on the settings that tool started with', () => {
    const presets: [Options['effect'], unknown][] = [
      ['sepia', { kind: 'sepia', amount: 100 }],
      ['invert', { kind: 'invert', alpha: false }],
      ['hue', { kind: 'hue', degrees: 90 }],
      ['posterize', { kind: 'posterize', levels: 4 }],
      ['solarize', { kind: 'solarize', threshold: 128 }],
      ['sharpen', { kind: 'sharpen', amount: 100, radius: 2, threshold: 0 }],
      ['threshold', { kind: 'threshold', cutoff: 128, auto: false, dither: 'none' }],
      ['pixelate', { kind: 'pixelate', block: 8, colors: 16 }],
      ['sketch', { kind: 'sketch', radius: 10 }],
    ];
    for (const [effect, expected] of presets) {
      expect(effectFor({ ...defaults, effect })).toEqual(expected);
    }
  });
});

describe('fileName', () => {
  it('names the result after the effect or the look', () => {
    expect(fileName(withEffect('look', { look: 'matte' }))).toBe('image-matte');
    expect(fileName(withEffect('blur'))).toBe('image-blurred');
    expect(fileName(withEffect('grayscale'))).toBe('image-black-and-white');
    expect(fileName(withEffect('vignette'))).toBe('image-vignette');
    expect(fileName(withEffect('sepia'))).toBe('image-sepia');
    expect(fileName(withEffect('invert'))).toBe('image-inverted');
    expect(fileName(withEffect('hue'))).toBe('image-hue-shifted');
    expect(fileName(withEffect('posterize'))).toBe('image-posterized');
    expect(fileName(withEffect('solarize'))).toBe('image-solarized');
    expect(fileName(withEffect('sharpen'))).toBe('image-sharpened');
    expect(fileName(withEffect('threshold'))).toBe('image-black-white');
    expect(fileName(withEffect('pixelate'))).toBe('image-pixel-art');
    expect(fileName(withEffect('sketch'))).toBe('image-sketch');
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
