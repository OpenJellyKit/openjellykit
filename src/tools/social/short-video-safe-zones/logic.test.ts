import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  MARGINS,
  SCREEN,
  aspectLabel,
  buildReadout,
  checkFrameSize,
  clearAreaInFrame,
  coveredZones,
  firstFrameTime,
  formatTime,
  isNineBySixteen,
  isVideoFile,
  marginsFor,
  placeFrame,
  safeArea,
} from './logic';
import { s } from './strings';

const platforms = ['all', 'tiktok', 'reels', 'shorts'] as const;

describe('safe areas', () => {
  it('takes the largest margin of the three apps on every side for "all"', () => {
    expect(marginsFor('all')).toEqual({ top: 220, right: 150, bottom: 480, left: 60 });
    expect(safeArea('all')).toEqual({ x: 60, y: 220, width: 870, height: 1220 });
  });

  it('gives each app its own area', () => {
    expect(safeArea('tiktok')).toEqual({ x: 60, y: 150, width: 870, height: 1350 });
    expect(safeArea('reels')).toEqual({ x: 60, y: 220, width: 880, height: 1220 });
    expect(safeArea('shorts')).toEqual({ x: 60, y: 170, width: 870, height: 1350 });
  });

  it('keeps the "all" area inside every single app’s area', () => {
    const all = safeArea('all');
    for (const platform of ['tiktok', 'reels', 'shorts'] as const) {
      const one = safeArea(platform);
      expect(all.x).toBeGreaterThanOrEqual(one.x);
      expect(all.y).toBeGreaterThanOrEqual(one.y);
      expect(all.x + all.width).toBeLessThanOrEqual(one.x + one.width);
      expect(all.y + all.height).toBeLessThanOrEqual(one.y + one.height);
    }
  });

  it('covers the whole screen exactly once with the safe area and the four zones', () => {
    for (const platform of platforms) {
      const safe = safeArea(platform);
      const zones = coveredZones(platform);
      const area = zones.reduce((sum, z) => sum + z.rect.width * z.rect.height, 0);
      expect(area + safe.width * safe.height).toBe(SCREEN.width * SCREEN.height);
      expect(zones.map((z) => z.label)).toEqual([s.zoneTop, s.zoneBottom, s.zoneLeft, s.zoneRight]);
    }
  });

  it('leaves every app a usable middle', () => {
    for (const m of Object.values(MARGINS)) {
      expect(m.top + m.bottom).toBeLessThan(SCREEN.height / 2);
      expect(m.left + m.right).toBeLessThan(SCREEN.width / 2);
    }
  });
});

describe('placeFrame', () => {
  it('maps a 9:16 frame onto the whole screen either way', () => {
    expect(placeFrame(2160, 3840, 'contain')).toEqual({
      scale: 0.5,
      x: 0,
      y: 0,
      width: 1080,
      height: 1920,
    });
    expect(placeFrame(720, 1280, 'cover')).toEqual({
      scale: 1.5,
      x: 0,
      y: 0,
      width: 1080,
      height: 1920,
    });
  });

  it('letterboxes a landscape frame when showing it whole', () => {
    const place = placeFrame(1920, 1080, 'contain');
    expect(place.scale).toBeCloseTo(0.5625, 10);
    expect(place.height).toBeCloseTo(607.5, 10);
    expect(place.y).toBeCloseTo(656.25, 10);
  });

  it('crops a landscape frame at the sides when filling the screen', () => {
    const place = placeFrame(1920, 1080, 'cover');
    expect(place.height).toBeCloseTo(1920, 10);
    expect(place.x).toBeCloseTo(-1166.6667, 3);
  });
});

describe('clearAreaInFrame', () => {
  it('is the safe area itself for a 1080 × 1920 frame', () => {
    expect(clearAreaInFrame(1080, 1920, 'tiktok', 'contain')).toEqual({
      x: 60,
      y: 150,
      width: 870,
      height: 1350,
    });
  });

  it('scales with the frame', () => {
    expect(clearAreaInFrame(2160, 3840, 'all', 'cover')).toEqual({
      x: 120,
      y: 440,
      width: 1740,
      height: 2440,
    });
  });

  it('works out a letterboxed landscape frame by hand', () => {
    // Scale 0.5625: x 60 → 106.67 (rounded in to 107), x 930 → 1653.33 (in to 1653).
    // The frame sits at y 656.25 to 1263.75, wholly inside y 220 to 1440.
    expect(clearAreaInFrame(1920, 1080, 'all', 'contain')).toEqual({
      x: 107,
      y: 0,
      width: 1546,
      height: 1080,
    });
  });

  it('works out a cropped landscape frame by hand', () => {
    // Scale 16/9, x offset −1166.67: x 60 → 690, x 930 → 1179.4; y 220 → 123.75, y 1440 → 810.
    expect(clearAreaInFrame(1920, 1080, 'all', 'cover')).toEqual({
      x: 690,
      y: 124,
      width: 489,
      height: 686,
    });
  });

  it('is null when no whole pixel of a tiny frame is clear', () => {
    expect(clearAreaInFrame(1, 1, 'all', 'contain')).toBeNull();
  });

  it('handles the largest frame taken', () => {
    // Scale 0.1171875: y 220 → 1877.33 (rounded in to 1878), y 1440 → 12288.
    expect(clearAreaInFrame(9216, 16384, 'all', 'contain')).toEqual({
      x: 512,
      y: 1878,
      width: 7424,
      height: 10410,
    });
  });
});

describe('frame size checks', () => {
  it('refuses empty, negative and non-numeric sizes', () => {
    for (const [w, h] of [
      [0, 100],
      [100, -1],
      [Number.NaN, 10],
      [10, Number.POSITIVE_INFINITY],
    ] as const) {
      expect(() => checkFrameSize(w, h)).toThrow(new ToolError(s.badSize));
    }
  });

  it('refuses a side past 16,384 pixels and names the size', () => {
    expect(() => checkFrameSize(16_385, 100)).toThrow(s.tooLarge(16_385, 100));
    expect(s.tooLarge(16_385, 100)).toContain('16,385 × 100');
    expect(() => checkFrameSize(16_384, 16_384)).not.toThrow();
  });

  it('applies the checks to the readout too', () => {
    expect(() => buildReadout(0, 0, { platform: 'all', fit: 'contain' })).toThrow(ToolError);
  });
});

describe('aspect ratio', () => {
  it('names common shapes in small whole numbers', () => {
    expect(aspectLabel(1080, 1920)).toBe('9:16');
    expect(aspectLabel(720, 1280)).toBe('9:16');
    expect(aspectLabel(1080, 1350)).toBe('4:5');
    expect(aspectLabel(1920, 1080)).toBe('16:9');
    expect(aspectLabel(500, 500)).toBe('1:1');
  });

  it('falls back to a decimal for odd shapes', () => {
    expect(aspectLabel(1170, 2532)).toBe('0.46:1');
    expect(aspectLabel(1081, 1920)).toBe('0.56:1');
  });

  it('accepts 9:16 to within one per cent', () => {
    expect(isNineBySixteen(1080, 1920)).toBe(true);
    expect(isNineBySixteen(1088, 1920)).toBe(true);
    expect(isNineBySixteen(1100, 1920)).toBe(false);
    expect(isNineBySixteen(1170, 2532)).toBe(false);
  });
});

describe('times', () => {
  it('formats seconds as m:ss.s', () => {
    expect(formatTime(0)).toBe('0:00.0');
    expect(formatTime(9.94)).toBe('0:09.9');
    expect(formatTime(61.25)).toBe('1:01.3');
    expect(formatTime(3599.96)).toBe('60:00.0');
    expect(formatTime(Number.NaN)).toBe('0:00.0');
    expect(formatTime(-4)).toBe('0:00.0');
  });

  it('starts a video one second in, or halfway through a shorter clip', () => {
    expect(firstFrameTime(30)).toBe(1);
    expect(firstFrameTime(1)).toBe(0.5);
    expect(firstFrameTime(0)).toBe(0);
    expect(firstFrameTime(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('isVideoFile', () => {
  it('trusts the declared type first', () => {
    expect(isVideoFile('frame', 'video/mp4')).toBe(true);
    expect(isVideoFile('clip.mp4', 'image/png')).toBe(false);
  });

  it('falls back to the name when no type was given', () => {
    expect(isVideoFile('Clip.MOV', '')).toBe(true);
    expect(isVideoFile('видео 🎬.webm', '')).toBe(true);
    expect(isVideoFile('still.png', '')).toBe(false);
    expect(isVideoFile('', '')).toBe(false);
  });
});

describe('buildReadout', () => {
  it('confirms a 9:16 frame and lists where the clear area is', () => {
    const readout = buildReadout(1080, 1920, { platform: 'reels', fit: 'contain' });
    expect(readout.summary).toEqual({
      tone: 'ok',
      text: s.summaryNineBySixteen('Instagram Reels'),
    });
    const stats = readout.sections[0];
    expect(stats?.kind).toBe('stats');
    if (stats?.kind !== 'stats') return;
    expect(stats.stats.map((x) => x.value)).toEqual([
      s.size(1080, 1920),
      '9:16',
      s.size(880, 1220),
      s.percent(51.77),
    ]);
    const rows = readout.sections[1];
    expect(rows?.kind === 'rows' && rows.rows.map((r) => r.value)).toEqual([
      s.pixels(60),
      s.pixels(940),
      s.pixels(220),
      s.pixels(1440),
    ]);
    expect(readout.sections.some((x) => x.kind === 'note' && x.text === s.approximate)).toBe(true);
  });

  it('warns about a landscape frame and says where the bars go', () => {
    const readout = buildReadout(1920, 1080, { platform: 'all', fit: 'contain' });
    expect(readout.summary).toEqual({ tone: 'warn', text: s.summaryOtherShape('16:9') });
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: s.barsNote(s.barsTopBottom),
    });
  });

  it('puts the bars at the sides of a frame taller than 9:16', () => {
    const readout = buildReadout(1170, 2532, { platform: 'tiktok', fit: 'contain' });
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: s.barsNote(s.barsSides),
    });
  });

  it('says how much is cut off when filling the screen', () => {
    const readout = buildReadout(1920, 1080, { platform: 'all', fit: 'cover' });
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: s.cropNote(656, 0),
    });
  });

  it('says so when nothing is clear', () => {
    const readout = buildReadout(1, 1, { platform: 'all', fit: 'contain' });
    expect(readout.sections).toContainEqual({ kind: 'note', tone: 'warn', text: s.nothingClear });
  });
});

describe('odd frame shapes', () => {
  it('keeps the clear area inside the frame and inside the safe area', () => {
    const sizes = [
      [16_384, 1],
      [1, 16_384],
      [16_384, 16_384],
      [2, 3],
      [1081, 1920],
      [1079, 1921],
      [3840, 2160],
      [720, 1280],
      [1242, 2688],
    ] as const;
    const eps = 1e-6;
    for (const [w, h] of sizes) {
      for (const platform of platforms) {
        for (const fit of ['contain', 'cover'] as const) {
          expect(buildReadout(w, h, { platform, fit }).sections.length).toBeGreaterThan(0);
          const clear = clearAreaInFrame(w, h, platform, fit);
          if (!clear) continue;
          expect(clear.x).toBeGreaterThanOrEqual(0);
          expect(clear.y).toBeGreaterThanOrEqual(0);
          expect(clear.x + clear.width).toBeLessThanOrEqual(w);
          expect(clear.y + clear.height).toBeLessThanOrEqual(h);
          const place = placeFrame(w, h, fit);
          const safe = safeArea(platform);
          expect(place.x + clear.x * place.scale).toBeGreaterThanOrEqual(safe.x - eps);
          expect(place.y + clear.y * place.scale).toBeGreaterThanOrEqual(safe.y - eps);
          expect(place.x + (clear.x + clear.width) * place.scale).toBeLessThanOrEqual(
            safe.x + safe.width + eps,
          );
          expect(place.y + (clear.y + clear.height) * place.scale).toBeLessThanOrEqual(
            safe.y + safe.height + eps,
          );
        }
      }
    }
  });
});
