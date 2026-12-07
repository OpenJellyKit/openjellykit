import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  amend,
  aspectRatio,
  ASPECTS,
  backdropCss,
  backdropOf,
  barParts,
  canUndo,
  checkSource,
  flattenColor,
  gradientLine,
  growToAspect,
  hexToRgb,
  HISTORY_LIMIT,
  inkOn,
  INK_DARK,
  INK_LIGHT,
  isHexColor,
  layoutStudio,
  luminance,
  MARK_KINDS,
  metricsOf,
  NO_MARKS,
  planExport,
  PRESETS,
  record,
  shadowLayers,
  stageSize,
  studioName,
  undo,
  unitOf,
  withAlpha,
  type BackdropChoice,
  type FrameOptions,
  type Mark,
  type Marks,
  type Rect,
  type Size,
} from './logic';
import {
  arrowOutline,
  arrowTo,
  badgeNumber,
  centredMark,
  clampPoint,
  distanceToSegment,
  handlePoint,
  handlesOf,
  hitsMark,
  hitTest,
  markBounds,
  markName,
  markPlace,
  moveMark,
  nextId,
  nudgeMark,
  putMark,
  recolorMark,
  rectAround,
  rectBetween,
  redactionGrid,
  removeMark,
  resizeMark,
  toSourcePoint,
  toStagePercent,
} from './marks';
import { fields } from './options';

const SQUARE: Size = { width: 1000, height: 1000 };
const WIDE: Size = { width: 1600, height: 900 };
/** One unit per pixel: a picture of a million pixels. */
const METRICS = metricsOf(SQUARE);

const PLAIN: FrameOptions = {
  aspect: 'auto',
  padding: 0,
  radius: 0,
  shadow: 0,
  inset: false,
  bar: 'none',
};

const CHOICE: BackdropChoice = {
  background: 'preset',
  preset: 'lagoon',
  solid: '#112233',
  from: '#ff0000',
  to: '#0000ff',
  angle: 90,
};

const redact = (id: number, rect: Rect): Mark => ({ id, kind: 'redact', rect });
const box = (id: number, rect: Rect): Mark => ({ id, kind: 'box', rect, color: '#e5383b' });
const arrow = (id: number, fx: number, fy: number, tx: number, ty: number): Mark => ({
  id,
  kind: 'arrow',
  from: { x: fx, y: fy },
  to: { x: tx, y: ty },
  color: '#e5383b',
});
const badge = (id: number, x: number, y: number): Mark => ({
  id,
  kind: 'badge',
  at: { x, y },
  color: '#2f6fed',
});

function insideBounds(rect: Rect, bounds: Size): boolean {
  return (
    rect.x >= 0 &&
    rect.y >= 0 &&
    rect.x + rect.width <= bounds.width &&
    rect.y + rect.height <= bounds.height
  );
}

describe('the screenshot', () => {
  it('refuses a picture with no pixels, in words', () => {
    for (const size of [
      { width: 0, height: 10 },
      { width: 10, height: 0 },
      { width: -4, height: 10 },
      { width: Number.NaN, height: 10 },
      { width: 10, height: Number.POSITIVE_INFINITY },
      { width: 10.5, height: 10 },
    ]) {
      expect(() => checkSource(size)).toThrow(ToolError);
      expect(() => checkSource(size)).toThrow('This picture has no pixels to work with.');
    }
    expect(() => checkSource({ width: 1, height: 1 })).not.toThrow();
  });

  it('measures everything in a unit that follows the picture, within limits', () => {
    expect(unitOf(SQUARE)).toBe(1);
    expect(unitOf({ width: 2000, height: 2000 })).toBe(2);
    expect(unitOf(WIDE)).toBeCloseTo(1.2, 10);
    expect(unitOf({ width: 10, height: 10 })).toBe(0.4);
    expect(unitOf({ width: 16000, height: 16000 })).toBe(4);
  });
});

describe('colors', () => {
  it('recognises #rrggbb and nothing else', () => {
    expect(isHexColor('#a1B2c3')).toBe(true);
    for (const value of ['#abc', 'a1b2c3', '#a1b2c3d4', '#gggggg', '', 'red', null, 7, undefined]) {
      expect(isHexColor(value)).toBe(false);
    }
  });

  it('reads channels, and black for what is not a color', () => {
    expect(hexToRgb('#ff8000')).toEqual([255, 128, 0]);
    expect(hexToRgb('#FFFFFF')).toEqual([255, 255, 255]);
    expect(hexToRgb('url(x)')).toEqual([0, 0, 0]);
  });

  it('writes transparency the way canvas and CSS read it', () => {
    expect(withAlpha('#ff8000', 0.5)).toBe('rgba(255, 128, 0, 0.5)');
    expect(withAlpha('#000000', 0)).toBe('rgba(0, 0, 0, 0)');
    expect(withAlpha('#ffffff', 7)).toBe('rgba(255, 255, 255, 1)');
    expect(withAlpha('#ffffff', 1 / 3)).toBe('rgba(255, 255, 255, 0.333)');
  });

  it('computes relative luminance as WCAG defines it', () => {
    expect(luminance('#000000')).toBe(0);
    expect(luminance('#ffffff')).toBeCloseTo(1, 10);
    expect(luminance('#ff0000')).toBeCloseTo(0.2126, 4);
    expect(luminance('#00ff00')).toBeCloseTo(0.7152, 4);
    expect(luminance('#808080')).toBeCloseTo(0.2159, 3);
  });

  it('writes a badge number in white, or near black on a pale badge', () => {
    expect(inkOn('#16181d')).toBe(INK_LIGHT);
    expect(inkOn('#2f6fed')).toBe(INK_LIGHT);
    expect(inkOn('#e5383b')).toBe(INK_LIGHT);
    expect(inkOn('#ffffff')).toBe(INK_DARK);
    expect(inkOn('#f7b500')).toBe(INK_DARK);
  });
});

describe('backdrops', () => {
  it('offers exactly the gallery the options name', () => {
    expect(fields.preset.options.map((option) => option.value)).toEqual(Object.keys(PRESETS));
    for (const backdrop of Object.values(PRESETS)) {
      expect(backdrop.colors.length).toBeGreaterThanOrEqual(2);
      for (const color of backdrop.colors) expect(isHexColor(color)).toBe(true);
      for (const glow of backdrop.glows) {
        expect(isHexColor(glow.color)).toBe(true);
        expect(glow.alpha).toBeGreaterThan(0);
        expect(glow.alpha).toBeLessThanOrEqual(1);
      }
    }
  });

  it('turns each background choice into what is drawn', () => {
    expect(backdropOf(CHOICE)).toBe(PRESETS.lagoon);
    expect(backdropOf({ ...CHOICE, preset: 'night' })).toBe(PRESETS.night);
    expect(backdropOf({ ...CHOICE, background: 'none' })).toEqual({ kind: 'none' });
    expect(backdropOf({ ...CHOICE, background: 'solid', solid: '#AABBCC' })).toEqual({
      kind: 'solid',
      color: '#aabbcc',
    });
    expect(backdropOf({ ...CHOICE, background: 'custom' })).toEqual({
      kind: 'gradient',
      angle: 90,
      colors: ['#ff0000', '#0000ff'],
      glows: [],
    });
  });

  it('falls back safely on a preset or a color that is not one', () => {
    for (const preset of ['', 'nope', '__proto__', 'constructor', 'toString']) {
      expect(backdropOf({ ...CHOICE, preset })).toBe(PRESETS.lagoon);
    }
    expect(backdropOf({ ...CHOICE, background: 'solid', solid: 'url(javascript:1)' })).toEqual({
      kind: 'solid',
      color: '#ffffff',
    });
    const custom = backdropOf({ ...CHOICE, background: 'custom', from: 'x', angle: Number.NaN });
    expect(custom).toMatchObject({ angle: 135, colors: ['#ffffff', '#0000ff'] });
  });

  it('runs a gradient along the line CSS uses', () => {
    const size = { width: 400, height: 200 };
    const close = (
      line: ReturnType<typeof gradientLine>,
      fx: number,
      fy: number,
      tx: number,
      ty: number,
    ) => {
      expect(line.from.x).toBeCloseTo(fx, 9);
      expect(line.from.y).toBeCloseTo(fy, 9);
      expect(line.to.x).toBeCloseTo(tx, 9);
      expect(line.to.y).toBeCloseTo(ty, 9);
    };
    // 0deg is "to top", 90deg "to right", 180deg "to bottom", 270deg "to left".
    close(gradientLine(0, size), 200, 200, 200, 0);
    close(gradientLine(90, size), 0, 100, 400, 100);
    close(gradientLine(180, size), 200, 0, 200, 200);
    close(gradientLine(270, size), 400, 100, 0, 100);
    // On a square, 45deg runs corner to corner.
    close(gradientLine(45, { width: 100, height: 100 }), 0, 100, 100, 0);
    close(gradientLine(Number.NaN, size), 200, 200, 200, 0);
  });

  it('gives a gradient line the length the CSS specification states', () => {
    const size = { width: 640, height: 360 };
    for (let angle = 0; angle <= 360; angle += 15) {
      const { from, to } = gradientLine(angle, size);
      const radians = (angle * Math.PI) / 180;
      const expected =
        Math.abs(size.width * Math.sin(radians)) + Math.abs(size.height * Math.cos(radians));
      expect(Math.hypot(to.x - from.x, to.y - from.y)).toBeCloseTo(expected, 8);
      expect((from.x + to.x) / 2).toBeCloseTo(320, 8);
      expect((from.y + to.y) / 2).toBeCloseTo(180, 8);
    }
  });

  it('describes a backdrop to CSS for its swatch', () => {
    expect(backdropCss({ kind: 'none' })).toBe('transparent');
    expect(backdropCss({ kind: 'solid', color: '#123456' })).toBe('#123456');
    expect(backdropCss(PRESETS.paper)).toBe('linear-gradient(180deg, #fbfaf7, #efede8)');
    const lagoon = backdropCss(PRESETS.lagoon);
    expect(lagoon).toContain('radial-gradient(circle at 12% 10%, rgba(127, 240, 216, 0.7)');
    expect(lagoon.endsWith('linear-gradient(135deg, #0fb5ba, #3a7bd5, #5b4fcf)')).toBe(true);
  });
});

describe('canvas shape', () => {
  it('knows every shape the options offer', () => {
    expect(fields.aspect.options.map((option) => option.value)).toEqual(Object.keys(ASPECTS));
    expect(aspectRatio('auto')).toBeNull();
    expect(aspectRatio('16:9')).toBeCloseTo(16 / 9, 12);
    expect(aspectRatio('4:5')).toBe(0.8);
    expect(aspectRatio('1:1')).toBe(1);
    expect(aspectRatio('__proto__')).toBeNull();
    expect(aspectRatio('7:3')).toBeNull();
  });

  it('grows a canvas to a shape and never shrinks it', () => {
    expect(growToAspect({ width: 1200, height: 1200 }, 16 / 9)).toEqual({
      width: 2133,
      height: 1200,
    });
    expect(growToAspect({ width: 1200, height: 1200 }, 9 / 16)).toEqual({
      width: 1200,
      height: 2133,
    });
    expect(growToAspect({ width: 1600, height: 900 }, 16 / 9)).toEqual({
      width: 1600,
      height: 900,
    });
    expect(growToAspect({ width: 300, height: 200 }, 1)).toEqual({ width: 300, height: 300 });
    const same = { width: 640, height: 480 };
    for (const ratio of [null, 0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(growToAspect(same, ratio)).toBe(same);
    }
  });

  it('holds the shape to within a pixel for any size', () => {
    for (const [width, height] of [
      [1, 1],
      [37, 911],
      [1440, 900],
      [2559, 1337],
      [4000, 3],
    ] as const) {
      for (const id of Object.keys(ASPECTS)) {
        const ratio = aspectRatio(id);
        const grown = growToAspect({ width, height }, ratio);
        expect(grown.width).toBeGreaterThanOrEqual(width);
        expect(grown.height).toBeGreaterThanOrEqual(height);
        expect(Number.isInteger(grown.width) && Number.isInteger(grown.height)).toBe(true);
        if (ratio !== null) {
          // One side is exact and the other rounded: at most half a pixel off.
          const off = Math.min(
            Math.abs(grown.width - grown.height * ratio),
            Math.abs(grown.height - grown.width / ratio),
          );
          expect(off).toBeLessThanOrEqual(0.5 + 1e-9);
        }
      }
    }
  });
});

describe('layout', () => {
  it('with everything off, the picture is the screenshot', () => {
    const layout = layoutStudio(WIDE, PLAIN);
    expect(layout.canvas).toEqual(WIDE);
    expect(layout.screen).toEqual({ x: 0, y: 0, ...WIDE });
    expect(layout.card).toEqual(layout.screen);
    expect(layout.frame).toEqual(layout.screen);
    expect(layout.bar).toBeNull();
    expect(layout.cardRadius).toBe(0);
    expect(layout.frameRadius).toBe(0);
    expect(layout.shadow).toEqual([]);
  });

  it('adds padding as a share of the shorter side', () => {
    const layout = layoutStudio(WIDE, { ...PLAIN, padding: 10 });
    expect(layout.canvas).toEqual({ width: 1780, height: 1080 });
    expect(layout.screen).toEqual({ x: 90, y: 90, width: 1600, height: 900 });
    expect(layoutStudio(SQUARE, { ...PLAIN, padding: 30 }).canvas).toEqual({
      width: 1600,
      height: 1600,
    });
  });

  it('puts a window bar above the screenshot, inside the card', () => {
    const layout = layoutStudio(SQUARE, { ...PLAIN, bar: 'light', padding: 10 });
    expect(layout.bar).toEqual({ x: 100, y: 100, width: 1000, height: 40 });
    expect(layout.card).toEqual({ x: 100, y: 100, width: 1000, height: 1040 });
    expect(layout.screen).toEqual({ x: 100, y: 140, width: 1000, height: 1000 });
    expect(layout.canvas).toEqual({ width: 1200, height: 1240 });
    expect(layoutStudio(SQUARE, { ...PLAIN, bar: 'dark' }).bar?.height).toBe(40);
    expect(layoutStudio(SQUARE, { ...PLAIN, bar: 'chrome' }).bar).toBeNull();
    // The bar is sized to the capture.
    expect(
      layoutStudio({ width: 2000, height: 2000 }, { ...PLAIN, bar: 'light' }).bar?.height,
    ).toBe(80);
  });

  it('rounds corners by a share of the card, and a mat follows them', () => {
    expect(layoutStudio(SQUARE, { ...PLAIN, radius: 50 }).cardRadius).toBe(60);
    expect(layoutStudio(SQUARE, { ...PLAIN, radius: 100 }).cardRadius).toBe(120);
    expect(layoutStudio(WIDE, { ...PLAIN, radius: 100 }).cardRadius).toBe(108);
    const matted = layoutStudio(SQUARE, { ...PLAIN, radius: 50, inset: true });
    expect(matted.frame).toEqual({ x: 0, y: 0, width: 1018, height: 1018 });
    expect(matted.card).toEqual({ x: 9, y: 9, width: 1000, height: 1000 });
    expect(matted.frameRadius).toBe(69);
    expect(matted.canvas).toEqual({ width: 1018, height: 1018 });
    // A square card keeps a square mat.
    expect(layoutStudio(SQUARE, { ...PLAIN, inset: true }).frameRadius).toBe(0);
  });

  it('centres the frame on a canvas of a fixed shape', () => {
    const layout = layoutStudio(SQUARE, { ...PLAIN, padding: 10, aspect: '16:9' });
    expect(layout.canvas).toEqual({ width: 2133, height: 1200 });
    expect(layout.screen).toEqual({ x: 567, y: 100, width: 1000, height: 1000 });
    const tall = layoutStudio(WIDE, { ...PLAIN, aspect: '9:16' });
    expect(tall.canvas).toEqual({ width: 1600, height: 2844 });
    expect(tall.screen).toEqual({ x: 0, y: 972, width: 1600, height: 900 });
  });

  it('casts a shadow in two layers that deepen together', () => {
    expect(shadowLayers(0, 1)).toEqual([]);
    expect(shadowLayers(-5, 1)).toEqual([]);
    expect(shadowLayers(Number.NaN, 1)).toEqual([]);
    const full = shadowLayers(100, 1);
    expect(full).toEqual([
      { blur: 96, offsetY: 34, alpha: 0.36 },
      { blur: 16, offsetY: 5, alpha: 0.18 },
    ]);
    const half = shadowLayers(50, 2);
    expect(half[0]).toEqual({ blur: 96, offsetY: 34, alpha: 0.23 });
    expect(shadowLayers(500, 1)).toEqual(full);
    for (let value = 10; value <= 100; value += 10) {
      const [wide, tight] = shadowLayers(value, 1.3);
      const [wideBefore, tightBefore] = shadowLayers(value - 5, 1.3);
      expect(wide?.blur).toBeGreaterThan(wideBefore?.blur ?? 0);
      expect(tight?.alpha).toBeGreaterThan(tightBefore?.alpha ?? 0);
      expect(wide?.alpha).toBeLessThanOrEqual(0.36);
    }
  });

  it('keeps the screenshot whole, at its own size, on whole pixels, whatever is asked', () => {
    const sizes: Size[] = [
      { width: 1, height: 1 },
      { width: 3, height: 977 },
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
      { width: 5120, height: 2880 },
    ];
    const hostile: FrameOptions[] = [
      { aspect: '16:9', padding: 17, radius: 33, shadow: 80, inset: true, bar: 'dark' },
      { aspect: '9:16', padding: 30, radius: 100, shadow: 100, inset: true, bar: 'light' },
      { aspect: 'nope', padding: -50, radius: -1, shadow: -1, inset: false, bar: '' },
      {
        aspect: '1:1',
        padding: Number.NaN,
        radius: Number.POSITIVE_INFINITY,
        shadow: 1e9,
        inset: true,
        bar: '__proto__',
      },
      { aspect: '4:5', padding: 1e9, radius: 1e9, shadow: 50, inset: false, bar: 'dark' },
    ];
    for (const source of sizes) {
      for (const options of hostile) {
        const layout = layoutStudio(source, options);
        expect(layout.screen.width).toBe(source.width);
        expect(layout.screen.height).toBe(source.height);
        for (const rect of [layout.screen, layout.card, layout.frame]) {
          expect(insideBounds(rect, layout.canvas)).toBe(true);
          for (const value of Object.values(rect)) expect(Number.isInteger(value)).toBe(true);
        }
        expect(Number.isInteger(layout.canvas.width)).toBe(true);
        expect(Number.isInteger(layout.canvas.height)).toBe(true);
        // Padding stops at 30% of the shorter side, however much is asked.
        const most =
          Math.max(layout.frame.width, layout.frame.height) +
          2 * Math.round(0.3 * Math.min(source.width, source.height));
        if (aspectRatio(options.aspect) === null) {
          expect(Math.max(layout.canvas.width, layout.canvas.height)).toBeLessThanOrEqual(most);
        }
        expect(layout.cardRadius).toBeLessThanOrEqual(
          Math.min(layout.card.width, layout.card.height) / 2,
        );
      }
    }
  });

  it('refuses to lay out a picture with no pixels', () => {
    expect(() => layoutStudio({ width: 0, height: 0 }, PLAIN)).toThrow(
      'This picture has no pixels to work with.',
    );
  });

  it('draws the bar from three dots and a blank pill, all inside it', () => {
    const bar = { x: 100, y: 50, width: 1000, height: 40 };
    const parts = barParts(bar, 1);
    expect(parts.dots).toEqual([
      { x: 120, y: 70 },
      { x: 139, y: 70 },
      { x: 158, y: 70 },
    ]);
    expect(parts.radius).toBe(5.5);
    expect(parts.pill).toEqual({ x: 420, y: 60, width: 360, height: 20 });
    // Too narrow for a pill: it goes, the dots stay.
    const narrow = barParts({ x: 0, y: 0, width: 120, height: 16 }, 1);
    expect(narrow.pill.width).toBe(0);
    for (const size of [200, 390, 1440, 5120]) {
      const unit = unitOf({ width: size, height: size });
      const at = { x: 7, y: 9, width: size, height: Math.round(40 * unit) };
      const made = barParts(at, unit);
      const last = made.dots.at(-1);
      expect(made.pill.width).toBeGreaterThanOrEqual(0);
      if (made.pill.width > 0 && last) {
        expect(made.pill.x).toBeGreaterThan(last.x + made.radius);
        expect(made.pill.x + made.pill.width).toBeLessThanOrEqual(at.x + at.width);
      }
    }
  });
});

describe('export', () => {
  const HUGE = 100_000_000;

  it('saves at the screenshot’s own resolution, or twice it', () => {
    const canvas = { width: 1780, height: 1080 };
    expect(planExport(canvas, 1, HUGE)).toEqual({
      width: 1780,
      height: 1080,
      scaleX: 1,
      scaleY: 1,
      asked: null,
    });
    expect(planExport(canvas, 2, HUGE)).toEqual({
      width: 3560,
      height: 2160,
      scaleX: 2,
      scaleY: 2,
      asked: null,
    });
  });

  it('brings a picture down to the pixels this browser can draw, and says what was asked', () => {
    // An iPhone: 4096 × 4096 in all.
    const phone = 4096 * 4096;
    const plan = planExport({ width: 3560, height: 2160 }, 2, phone);
    expect(plan.asked).toEqual({ width: 7120, height: 4320 });
    expect(plan.width * plan.height).toBeLessThanOrEqual(phone);
    expect(plan.width * plan.height).toBeGreaterThan(phone * 0.99);
    expect(plan.width / plan.height).toBeCloseTo(7120 / 4320, 2);
    expect(plan.scaleX).toBeCloseTo(plan.width / 3560, 12);
    expect(plan.scaleY).toBeCloseTo(plan.height / 2160, 12);
    // Exactly at the limit is not reduced.
    expect(planExport({ width: 4096, height: 4096 }, 1, phone).asked).toBeNull();
    expect(planExport({ width: 4097, height: 4096 }, 1, phone).asked).not.toBeNull();
  });

  it('never passes the longest side a canvas can have', () => {
    const plan = planExport({ width: 12000, height: 300 }, 2, HUGE);
    expect(plan.asked).toEqual({ width: 24000, height: 600 });
    expect(plan.width).toBe(16384);
    expect(plan.height).toBe(409);
    const custom = planExport({ width: 1000, height: 500 }, 1, HUGE, 400);
    expect(custom).toMatchObject({ width: 400, height: 200 });
  });

  it('stays within both limits for any size and factor', () => {
    for (const [width, height] of [
      [1, 1],
      [9, 16000],
      [5120, 2880],
      [16384, 16384],
      [20000, 20000],
    ] as const) {
      for (const factor of [1, 2, 0, -3, Number.NaN, 1e9]) {
        for (const limit of [4096 * 4096, HUGE, 1]) {
          const plan = planExport({ width, height }, factor, limit);
          expect(plan.width).toBeGreaterThanOrEqual(1);
          expect(plan.height).toBeGreaterThanOrEqual(1);
          expect(plan.width).toBeLessThanOrEqual(16384);
          expect(plan.height).toBeLessThanOrEqual(16384);
          if (limit > 1) expect(plan.width * plan.height).toBeLessThanOrEqual(limit);
          expect(Number.isInteger(plan.width) && Number.isInteger(plan.height)).toBe(true);
        }
      }
    }
  });

  it('names the file after the screenshot', () => {
    expect(studioName('Dashboard.PNG', 'image/png')).toBe('Dashboard-studio.png');
    expect(studioName('Dashboard.PNG', 'image/webp')).toBe('Dashboard-studio.webp');
    expect(studioName('shot 2026-12-07 at 09.41.heic', 'image/jpeg')).toBe(
      'shot 2026-12-07 at 09.41-studio.jpg',
    );
    expect(studioName('Bildschirmfoto – Übersicht 📸.png', 'image/png')).toBe(
      'Bildschirmfoto – Übersicht 📸-studio.png',
    );
    expect(studioName('sample-screenshot.png', 'image/png')).toBe('sample-screenshot-studio.png');
    expect(studioName('', 'image/png')).toBe('image-studio.png');
    expect(studioName('noextension', 'image/webp')).toBe('noextension-studio.webp');
  });

  it('puts white under a JPEG with no backdrop, and nothing under anything else', () => {
    expect(flattenColor('image/jpeg', { kind: 'none' })).toBe('#ffffff');
    expect(flattenColor('image/png', { kind: 'none' })).toBeNull();
    expect(flattenColor('image/webp', { kind: 'none' })).toBeNull();
    expect(flattenColor('image/jpeg', { kind: 'solid', color: '#000000' })).toBeNull();
    expect(flattenColor('image/jpeg', PRESETS.dusk)).toBeNull();
  });
});

describe('the stage', () => {
  it('shows the picture as large as the room allows, at most three times its size', () => {
    expect(stageSize({ width: 1780, height: 1080 }, { width: 890, height: 600 })).toEqual({
      width: 890,
      height: 540,
    });
    expect(stageSize({ width: 1000, height: 2000 }, { width: 890, height: 600 })).toEqual({
      width: 300,
      height: 600,
    });
    expect(stageSize({ width: 64, height: 48 }, { width: 890, height: 600 })).toEqual({
      width: 192,
      height: 144,
    });
    for (const room of [
      { width: 0, height: 0 },
      { width: -10, height: 100 },
      { width: Number.NaN, height: 100 },
    ]) {
      expect(stageSize({ width: 100, height: 100 }, room)).toEqual({ width: 1, height: 1 });
    }
  });

  it('maps a point on the page to a pixel of the screenshot and back', () => {
    const layout = layoutStudio(WIDE, { ...PLAIN, padding: 10, bar: 'light' });
    const stage = { left: 40, top: 300, width: 890, height: 0 };
    stage.height = (stage.width * layout.canvas.height) / layout.canvas.width;
    // The top left corner of the screenshot.
    const corner = {
      x: stage.left + (layout.screen.x / layout.canvas.width) * stage.width,
      y: stage.top + (layout.screen.y / layout.canvas.height) * stage.height,
    };
    const origin = toSourcePoint(corner, stage, layout);
    expect(origin.x).toBeCloseTo(0, 9);
    expect(origin.y).toBeCloseTo(0, 9);
    // Outside the screenshot is outside: nothing is clamped here.
    expect(toSourcePoint({ x: stage.left, y: stage.top }, stage, layout)).toEqual({
      x: -layout.screen.x,
      y: -layout.screen.y,
    });
    // There and back.
    const rect = { x: 320, y: 180, width: 400, height: 90 };
    const percent = toStagePercent(rect, layout);
    const back = toSourcePoint(
      {
        x: stage.left + (percent.left / 100) * stage.width,
        y: stage.top + (percent.top / 100) * stage.height,
      },
      stage,
      layout,
    );
    expect(back.x).toBeCloseTo(rect.x, 8);
    expect(back.y).toBeCloseTo(rect.y, 8);
    expect(percent.width).toBeCloseTo((400 / layout.canvas.width) * 100, 10);
    expect(toSourcePoint({ x: 5, y: 5 }, { left: 0, top: 0, width: 0, height: 0 }, layout)).toEqual(
      {
        x: 0,
        y: 0,
      },
    );
  });
});

describe('placing marks', () => {
  it('sizes marks to the capture', () => {
    expect(METRICS).toEqual({
      stroke: 4,
      boxRadius: 9,
      shaft: 5.5,
      head: 24,
      badge: 17,
      block: 14,
    });
    const large = metricsOf({ width: 4000, height: 4000 });
    expect(large.stroke).toBe(16);
    expect(large.block).toBe(56);
    // Never so small that it cannot be seen or leaves text readable.
    const tiny = metricsOf({ width: 20, height: 20 });
    expect(tiny.stroke).toBeGreaterThanOrEqual(2);
    expect(tiny.block).toBeGreaterThanOrEqual(6);
    expect(tiny.badge).toBeGreaterThanOrEqual(7);
  });

  it('keeps a point on the screenshot, on a whole pixel', () => {
    expect(clampPoint({ x: 12.4, y: 99.6 }, SQUARE)).toEqual({ x: 12, y: 100 });
    expect(clampPoint({ x: -50, y: 5000 }, SQUARE)).toEqual({ x: 0, y: 1000 });
  });

  it('makes a rectangle from any two corners', () => {
    const expected = { x: 100, y: 200, width: 300, height: 150 };
    expect(rectBetween({ x: 100, y: 200 }, { x: 400, y: 350 }, SQUARE)).toEqual(expected);
    expect(rectBetween({ x: 400, y: 350 }, { x: 100, y: 200 }, SQUARE)).toEqual(expected);
    expect(rectBetween({ x: 400, y: 200 }, { x: 100, y: 350 }, SQUARE)).toEqual(expected);
  });

  it('keeps a rectangle inside the screenshot and at least a pixel each way', () => {
    expect(rectBetween({ x: -200, y: -200 }, { x: 5000, y: 5000 }, SQUARE)).toEqual({
      x: 0,
      y: 0,
      width: 1000,
      height: 1000,
    });
    expect(rectBetween({ x: 500, y: 500 }, { x: 500, y: 500 }, SQUARE)).toEqual({
      x: 500,
      y: 500,
      width: 1,
      height: 1,
    });
    // A point on the far edge still gives a pixel inside.
    const edge = rectBetween({ x: 1000, y: 1000 }, { x: 1000, y: 1000 }, SQUARE);
    expect(edge).toEqual({ x: 999, y: 999, width: 1, height: 1 });
    expect(rectBetween({ x: 0, y: 0 }, { x: 9, y: 9 }, { width: 1, height: 1 })).toEqual({
      x: 0,
      y: 0,
      width: 1,
      height: 1,
    });
  });

  it('leaves a mark of a sensible size where a tap lands, inside the picture', () => {
    expect(rectAround({ x: 500, y: 500 }, SQUARE)).toEqual({
      x: 380,
      y: 430,
      width: 240,
      height: 140,
    });
    for (const point of [
      { x: 0, y: 0 },
      { x: 1000, y: 1000 },
      { x: -40, y: 990 },
    ]) {
      expect(insideBounds(rectAround(point, SQUARE), SQUARE)).toBe(true);
      const made = arrowTo(point, SQUARE, METRICS);
      expect(made.to).toEqual(clampPoint(point, SQUARE));
      expect(Math.hypot(made.to.x - made.from.x, made.to.y - made.from.y)).toBeGreaterThan(
        METRICS.head * 2,
      );
      for (const end of [made.from, made.to]) {
        expect(end.x).toBeGreaterThanOrEqual(0);
        expect(end.x).toBeLessThanOrEqual(1000);
        expect(end.y).toBeGreaterThanOrEqual(0);
        expect(end.y).toBeLessThanOrEqual(1000);
      }
    }
    expect(
      insideBounds(rectAround({ x: 0, y: 0 }, { width: 1, height: 1 }), { width: 1, height: 1 }),
    ).toBe(true);
  });

  it('gives each new mark an id of its own', () => {
    expect(nextId([])).toBe(1);
    expect(nextId([badge(4, 0, 0), badge(9, 0, 0), badge(2, 0, 0)])).toBe(10);
  });

  it('places a mark of each kind in the middle for the keyboard', () => {
    let marks: Marks = [];
    for (const kind of MARK_KINDS) {
      const mark = centredMark(kind, marks, WIDE, metricsOf(WIDE), '#1f9d55');
      expect(mark.kind).toBe(kind);
      expect(mark.id).toBe(marks.length + 1);
      const bounds = markBounds(mark, metricsOf(WIDE));
      expect(bounds.x + bounds.width / 2).toBeGreaterThan(WIDE.width * 0.3);
      expect(bounds.x + bounds.width / 2).toBeLessThan(WIDE.width * 0.7);
      if (mark.kind !== 'redact') expect(mark.color).toBe('#1f9d55');
      marks = putMark(marks, mark);
    }
    // Two in a row do not land on top of one another.
    const first = centredMark('badge', [], WIDE, metricsOf(WIDE), '#000000');
    const second = centredMark('badge', [first], WIDE, metricsOf(WIDE), '#000000');
    expect(second).not.toMatchObject({ at: (first as { at: unknown }).at });
    // On the smallest picture it still fits.
    for (const kind of MARK_KINDS) {
      const one = { width: 1, height: 1 };
      const mark = centredMark(kind, [], one, metricsOf(one), '#000000');
      if (mark.kind === 'redact' || mark.kind === 'box') {
        expect(insideBounds(mark.rect, one)).toBe(true);
      }
    }
  });

  it('numbers step badges in the order they were added, closing gaps', () => {
    const marks: Marks = [
      badge(1, 0, 0),
      box(2, { x: 0, y: 0, width: 10, height: 10 }),
      badge(3, 0, 0),
      arrow(4, 0, 0, 5, 5),
      badge(5, 0, 0),
    ];
    expect(badgeNumber(marks, 1)).toBe(1);
    expect(badgeNumber(marks, 3)).toBe(2);
    expect(badgeNumber(marks, 5)).toBe(3);
    expect(badgeNumber(marks, 2)).toBe(0);
    expect(badgeNumber(marks, 99)).toBe(0);
    const without = removeMark(marks, 3);
    expect(badgeNumber(without, 5)).toBe(2);
    expect(markName(marks[4] as Mark, without)).toBe('Step 2');
  });

  it('names and places marks in words', () => {
    const hidden = redact(1, { x: 10, y: 20, width: 300, height: 40 });
    expect(markName(hidden, [hidden])).toBe('Hidden area');
    expect(markPlace(hidden)).toBe('300 × 40 px, 10 px from the left and 20 px from the top');
    const frame = box(2, { x: 0, y: 0, width: 5, height: 6 });
    expect(markName(frame, [frame])).toBe('Highlight box');
    const pointer = arrow(3, 0, 0, 640, 360);
    expect(markName(pointer, [pointer])).toBe('Arrow');
    expect(markPlace(pointer)).toBe('pointing at 640 px from the left and 360 px from the top');
    const step = badge(4, 12, 34);
    expect(markName(step, [step])).toBe('Step 1');
    expect(markPlace(step)).toBe('12 px from the left and 34 px from the top');
  });
});

describe('finding marks', () => {
  it('bounds each kind of mark by what is drawn', () => {
    expect(markBounds(redact(1, { x: 10, y: 20, width: 30, height: 40 }), METRICS)).toEqual({
      x: 10,
      y: 20,
      width: 30,
      height: 40,
    });
    expect(markBounds(box(1, { x: 10, y: 20, width: 30, height: 40 }), METRICS)).toEqual({
      x: 8,
      y: 18,
      width: 34,
      height: 44,
    });
    expect(markBounds(arrow(1, 300, 100, 100, 400), METRICS)).toEqual({
      x: 88,
      y: 88,
      width: 224,
      height: 324,
    });
    expect(markBounds(badge(1, 50, 60), METRICS)).toEqual({ x: 33, y: 43, width: 34, height: 34 });
  });

  it('measures the distance from a point to a segment', () => {
    const a = { x: 0, y: 0 };
    const b = { x: 10, y: 0 };
    expect(distanceToSegment({ x: 5, y: 3 }, a, b)).toBe(3);
    expect(distanceToSegment({ x: 13, y: 4 }, a, b)).toBe(5);
    expect(distanceToSegment({ x: -3, y: -4 }, a, b)).toBe(5);
    expect(distanceToSegment({ x: 7, y: 0 }, a, b)).toBe(0);
    // A segment with no length is a point.
    expect(distanceToSegment({ x: 3, y: 4 }, a, a)).toBe(5);
  });

  it('finds a hidden area anywhere inside it', () => {
    const mark = redact(1, { x: 100, y: 100, width: 200, height: 100 });
    expect(hitsMark(mark, { x: 200, y: 150 }, METRICS, 0)).toBe(true);
    expect(hitsMark(mark, { x: 100, y: 100 }, METRICS, 0)).toBe(true);
    expect(hitsMark(mark, { x: 99, y: 150 }, METRICS, 0)).toBe(false);
    expect(hitsMark(mark, { x: 95, y: 150 }, METRICS, 6)).toBe(true);
  });

  it('finds a highlight box by its outline, not by what it frames', () => {
    const mark = box(1, { x: 100, y: 100, width: 200, height: 100 });
    expect(hitsMark(mark, { x: 100, y: 150 }, METRICS, 0)).toBe(true);
    expect(hitsMark(mark, { x: 300, y: 200 }, METRICS, 0)).toBe(true);
    expect(hitsMark(mark, { x: 101, y: 150 }, METRICS, 0)).toBe(true);
    expect(hitsMark(mark, { x: 200, y: 150 }, METRICS, 0)).toBe(false);
    expect(hitsMark(mark, { x: 200, y: 150 }, METRICS, 6)).toBe(false);
    expect(hitsMark(mark, { x: 107, y: 150 }, METRICS, 6)).toBe(true);
    expect(hitsMark(mark, { x: 90, y: 150 }, METRICS, 0)).toBe(false);
    // Too small to have an inside: all of it is outline.
    const small = box(2, { x: 100, y: 100, width: 4, height: 4 });
    expect(hitsMark(small, { x: 102, y: 102 }, METRICS, 0)).toBe(true);
  });

  it('finds an arrow along its length and a badge within its circle', () => {
    const pointer = arrow(1, 100, 100, 300, 100);
    expect(hitsMark(pointer, { x: 200, y: 100 }, METRICS, 0)).toBe(true);
    expect(hitsMark(pointer, { x: 200, y: 112 }, METRICS, 0)).toBe(true);
    expect(hitsMark(pointer, { x: 200, y: 113 }, METRICS, 0)).toBe(false);
    expect(hitsMark(pointer, { x: 200, y: 113 }, METRICS, 5)).toBe(true);
    expect(hitsMark(pointer, { x: 330, y: 100 }, METRICS, 0)).toBe(false);
    const step = badge(2, 500, 500);
    expect(hitsMark(step, { x: 517, y: 500 }, METRICS, 0)).toBe(true);
    expect(hitsMark(step, { x: 513, y: 513 }, METRICS, 0)).toBe(false);
    expect(hitsMark(step, { x: 513, y: 513 }, METRICS, 4)).toBe(true);
  });

  it('picks the mark drawn last where several overlap', () => {
    const marks: Marks = [
      redact(1, { x: 0, y: 0, width: 400, height: 400 }),
      badge(2, 200, 200),
      redact(3, { x: 150, y: 150, width: 100, height: 100 }),
    ];
    expect(hitTest(marks, { x: 200, y: 200 }, METRICS)).toBe(3);
    expect(hitTest(marks.slice(0, 2), { x: 200, y: 200 }, METRICS)).toBe(2);
    expect(hitTest(marks, { x: 20, y: 20 }, METRICS)).toBe(1);
    expect(hitTest(marks, { x: 900, y: 900 }, METRICS)).toBeNull();
    expect(hitTest([], { x: 0, y: 0 }, METRICS)).toBeNull();
    // A badge framed by a box is still reachable: the box is only its outline.
    const framed: Marks = [badge(1, 200, 200), box(2, { x: 100, y: 100, width: 200, height: 200 })];
    expect(hitTest(framed, { x: 200, y: 200 }, METRICS)).toBe(1);
  });
});

describe('moving and resizing marks', () => {
  it('moves a box and stops it whole at the edges', () => {
    const mark = box(1, { x: 100, y: 100, width: 200, height: 100 });
    expect(moveMark(mark, 50, -30, SQUARE)).toMatchObject({
      rect: { x: 150, y: 70, width: 200, height: 100 },
    });
    expect(moveMark(mark, 5000, 5000, SQUARE)).toMatchObject({
      rect: { x: 800, y: 900, width: 200, height: 100 },
    });
    expect(moveMark(mark, -5000, -5000, SQUARE)).toMatchObject({
      rect: { x: 0, y: 0, width: 200, height: 100 },
    });
    expect(moveMark(mark, 0.4, 0.6, SQUARE)).toMatchObject({ rect: { x: 100, y: 101 } });
    // The input is left as it was.
    expect(mark).toEqual(box(1, { x: 100, y: 100, width: 200, height: 100 }));
  });

  it('moves an arrow without changing its length or direction', () => {
    const mark = arrow(1, 100, 200, 400, 600);
    expect(moveMark(mark, 10, 20, SQUARE)).toMatchObject({
      from: { x: 110, y: 220 },
      to: { x: 410, y: 620 },
    });
    for (const [dx, dy] of [
      [5000, 5000],
      [-5000, -5000],
      [5000, -5000],
    ] as const) {
      const moved = moveMark(mark, dx, dy, SQUARE);
      if (moved.kind !== 'arrow') throw new Error('an arrow stays an arrow');
      expect(moved.to.x - moved.from.x).toBe(300);
      expect(moved.to.y - moved.from.y).toBe(400);
      for (const end of [moved.from, moved.to]) {
        expect(end.x).toBeGreaterThanOrEqual(0);
        expect(end.x).toBeLessThanOrEqual(1000);
        expect(end.y).toBeGreaterThanOrEqual(0);
        expect(end.y).toBeLessThanOrEqual(1000);
      }
    }
  });

  it('moves a badge and keeps its centre on the screenshot', () => {
    expect(moveMark(badge(1, 500, 500), -20, 30, SQUARE)).toMatchObject({ at: { x: 480, y: 530 } });
    expect(moveMark(badge(1, 500, 500), 9000, -9000, SQUARE)).toMatchObject({
      at: { x: 1000, y: 0 },
    });
  });

  it('offers corners on a rectangle, ends on an arrow, nothing on a badge', () => {
    const frame = box(1, { x: 10, y: 20, width: 30, height: 40 });
    expect(handlesOf(frame)).toEqual(['nw', 'ne', 'se', 'sw']);
    expect(handlesOf(redact(1, { x: 10, y: 20, width: 30, height: 40 }))).toEqual([
      'nw',
      'ne',
      'se',
      'sw',
    ]);
    expect(handlesOf(arrow(1, 0, 0, 5, 5))).toEqual(['from', 'to']);
    expect(handlesOf(badge(1, 0, 0))).toEqual([]);
    expect(handlePoint(frame, 'nw')).toEqual({ x: 10, y: 20 });
    expect(handlePoint(frame, 'ne')).toEqual({ x: 40, y: 20 });
    expect(handlePoint(frame, 'se')).toEqual({ x: 40, y: 60 });
    expect(handlePoint(frame, 'sw')).toEqual({ x: 10, y: 60 });
    expect(handlePoint(arrow(1, 1, 2, 3, 4), 'from')).toEqual({ x: 1, y: 2 });
    expect(handlePoint(arrow(1, 1, 2, 3, 4), 'to')).toEqual({ x: 3, y: 4 });
  });

  it('resizes a rectangle from a corner, with the opposite corner held', () => {
    const mark = redact(1, { x: 100, y: 100, width: 200, height: 100 });
    expect(resizeMark(mark, 'se', { x: 400, y: 300 }, SQUARE)).toMatchObject({
      rect: { x: 100, y: 100, width: 300, height: 200 },
    });
    expect(resizeMark(mark, 'nw', { x: 50, y: 60 }, SQUARE)).toMatchObject({
      rect: { x: 50, y: 60, width: 250, height: 140 },
    });
    expect(resizeMark(mark, 'ne', { x: 350, y: 80 }, SQUARE)).toMatchObject({
      rect: { x: 100, y: 80, width: 250, height: 120 },
    });
    // Dragged past the held corner, it turns inside out rather than vanish.
    expect(resizeMark(mark, 'se', { x: 40, y: 30 }, SQUARE)).toMatchObject({
      rect: { x: 40, y: 30, width: 60, height: 70 },
    });
    // And never leaves the picture.
    expect(resizeMark(mark, 'se', { x: 9000, y: 9000 }, SQUARE)).toMatchObject({
      rect: { x: 100, y: 100, width: 900, height: 900 },
    });
    expect(resizeMark(mark, 'se', { x: 100, y: 100 }, SQUARE)).toMatchObject({
      rect: { width: 1, height: 1 },
    });
  });

  it('moves one end of an arrow and leaves the other', () => {
    const mark = arrow(1, 100, 100, 300, 300);
    expect(resizeMark(mark, 'to', { x: 520.4, y: 80 }, SQUARE)).toMatchObject({
      from: { x: 100, y: 100 },
      to: { x: 520, y: 80 },
    });
    expect(resizeMark(mark, 'from', { x: -50, y: 2000 }, SQUARE)).toMatchObject({
      from: { x: 0, y: 1000 },
      to: { x: 300, y: 300 },
    });
  });

  it('nudges from the keyboard: plain to move, with resize to grow', () => {
    const frame = box(1, { x: 100, y: 100, width: 200, height: 100 });
    expect(nudgeMark(frame, 10, 0, SQUARE, false)).toMatchObject({ rect: { x: 110, width: 200 } });
    expect(nudgeMark(frame, 10, -5, SQUARE, true)).toMatchObject({
      rect: { x: 100, y: 100, width: 210, height: 95 },
    });
    expect(nudgeMark(frame, -5000, 5000, SQUARE, true)).toMatchObject({
      rect: { width: 1, height: 900 },
    });
    const pointer = arrow(2, 100, 100, 300, 300);
    expect(nudgeMark(pointer, 0, 10, SQUARE, true)).toMatchObject({
      from: { x: 100, y: 100 },
      to: { x: 300, y: 310 },
    });
    expect(nudgeMark(pointer, 1, 0, SQUARE, false)).toMatchObject({
      from: { x: 101, y: 100 },
      to: { x: 301, y: 300 },
    });
    // A badge has no size to change: it moves either way.
    expect(nudgeMark(badge(3, 50, 50), 1, 0, SQUARE, true)).toMatchObject({ at: { x: 51, y: 50 } });
  });

  it('replaces, adds, removes and recolors without touching the list given', () => {
    const marks: Marks = [badge(1, 0, 0), badge(2, 5, 5)];
    const moved = badge(2, 9, 9);
    expect(putMark(marks, moved)).toEqual([badge(1, 0, 0), moved]);
    expect(putMark(marks, badge(3, 1, 1))).toHaveLength(3);
    expect(removeMark(marks, 1)).toEqual([badge(2, 5, 5)]);
    expect(removeMark(marks, 42)).toEqual(marks);
    expect(marks).toEqual([badge(1, 0, 0), badge(2, 5, 5)]);
    expect(recolorMark(badge(1, 0, 0), '#ffffff')).toMatchObject({ color: '#ffffff' });
    const hidden = redact(1, { x: 0, y: 0, width: 1, height: 1 });
    expect(recolorMark(hidden, '#ffffff')).toBe(hidden);
  });
});

describe('drawing marks', () => {
  it('outlines an arrow whose tip is exactly where it points', () => {
    const from = { x: 100, y: 500 };
    const to = { x: 400, y: 500 };
    const outline = arrowOutline(from, to, METRICS);
    expect(outline).toHaveLength(7);
    expect(outline[3]).toEqual(to);
    // The head starts a head's length back from the tip, and is wider than the shaft.
    expect(outline[2]?.x).toBeCloseTo(376, 9);
    expect(outline[1]?.x).toBeCloseTo(376, 9);
    expect(Math.abs((outline[2]?.y ?? 0) - 500)).toBeCloseTo(11.04, 9);
    expect(Math.abs((outline[1]?.y ?? 0) - 500)).toBeCloseTo(2.75, 9);
    // The tail is narrower than the neck: the shaft tapers.
    expect(Math.abs((outline[0]?.y ?? 0) - 500)).toBeLessThan(2.75);
  });

  it('keeps an arrow symmetrical about its own line, in any direction', () => {
    for (const to of [
      { x: 400, y: 500 },
      { x: 100, y: 100 },
      { x: -200, y: 650 },
      { x: 333, y: 911 },
    ]) {
      const from = { x: 100, y: 500 };
      const outline = arrowOutline(from, to, METRICS);
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      const ux = (to.x - from.x) / length;
      const uy = (to.y - from.y) / length;
      const across = (point: { x: number; y: number }) =>
        (point.x - from.x) * uy - (point.y - from.y) * ux;
      const along = (point: { x: number; y: number }) =>
        (point.x - from.x) * ux + (point.y - from.y) * uy;
      for (const [left, right] of [
        [0, 6],
        [1, 5],
        [2, 4],
      ] as const) {
        const a = outline[left];
        const b = outline[right];
        if (!a || !b) throw new Error('an arrow has seven points');
        expect(across(a)).toBeCloseTo(-across(b), 8);
        expect(along(a)).toBeCloseTo(along(b), 8);
      }
      expect(across(outline[3] ?? from)).toBeCloseTo(0, 8);
    }
  });

  it('shortens the head of an arrow too short to carry it, and draws nothing for a point', () => {
    const short = arrowOutline({ x: 0, y: 0 }, { x: 10, y: 0 }, METRICS);
    expect(short[2]?.x).toBeCloseTo(4, 9);
    expect(Math.abs(short[2]?.y ?? 0)).toBeLessThan(METRICS.head * 0.46);
    expect(Math.abs(short[1]?.y ?? 0)).toBeLessThanOrEqual(Math.abs(short[2]?.y ?? 0));
    expect(arrowOutline({ x: 5, y: 5 }, { x: 5, y: 5 }, METRICS)).toEqual([]);
  });

  it('cuts a hidden area into squares coarse enough to hide text', () => {
    expect(redactionGrid({ width: 280, height: 42 }, 14)).toEqual({ columns: 20, rows: 3 });
    expect(redactionGrid({ width: 281, height: 43 }, 14)).toEqual({ columns: 21, rows: 4 });
    expect(redactionGrid({ width: 5, height: 5 }, 14)).toEqual({ columns: 1, rows: 1 });
    // A block that is not a size cannot make the grid finer than the pixels.
    expect(redactionGrid({ width: 30, height: 20 }, 0)).toEqual({ columns: 30, rows: 20 });
    expect(redactionGrid({ width: 30, height: 20 }, -8)).toEqual({ columns: 30, rows: 20 });
    expect(redactionGrid({ width: 0, height: 0 }, 14)).toEqual({ columns: 1, rows: 1 });
  });
});

describe('history', () => {
  const one: Marks = [badge(1, 0, 0)];
  const two: Marks = [badge(1, 0, 0), badge(2, 5, 5)];

  it('starts empty with nothing to undo', () => {
    expect(NO_MARKS.present).toEqual([]);
    expect(canUndo(NO_MARKS)).toBe(false);
    expect(undo(NO_MARKS)).toBe(NO_MARKS);
  });

  it('records a step and goes back to it', () => {
    const first = record(NO_MARKS, one);
    const second = record(first, two);
    expect(second.present).toBe(two);
    expect(canUndo(second)).toBe(true);
    expect(undo(second).present).toBe(one);
    expect(undo(undo(second)).present).toEqual([]);
    expect(canUndo(undo(undo(second)))).toBe(false);
    // Clearing is a step like any other.
    expect(undo(record(second, [])).present).toBe(two);
  });

  it('counts a whole drag as one step', () => {
    let history = record(NO_MARKS, one);
    history = record(history, [badge(1, 1, 1)]);
    for (let frame = 2; frame < 40; frame += 1) history = amend(history, [badge(1, frame, frame)]);
    expect(history.present).toEqual([badge(1, 39, 39)]);
    expect(history.past).toHaveLength(2);
    expect(undo(history).present).toBe(one);
  });

  it('keeps a limited number of steps', () => {
    let history = NO_MARKS;
    for (let step = 1; step <= HISTORY_LIMIT + 25; step += 1) {
      history = record(history, [badge(step, 0, 0)]);
    }
    expect(history.past).toHaveLength(HISTORY_LIMIT);
    let steps = 0;
    while (canUndo(history)) {
      history = undo(history);
      steps += 1;
    }
    expect(steps).toBe(HISTORY_LIMIT);
    expect(history.present).toEqual([badge(25, 0, 0)]);
  });
});
