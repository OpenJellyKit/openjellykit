import { describe, expect, it } from 'vitest';
import { calculate, filterSizes, SIZES, templateFileName, templateLayout } from './logic';
import { s } from './strings';

const byId = (id: string) => SIZES.find((entry) => entry.id === id);

describe('SIZES', () => {
  it('has unique ids and a name and tip for each', () => {
    expect(new Set(SIZES.map((e) => e.id)).size).toBe(SIZES.length);
    for (const entry of SIZES) {
      expect(s[entry.id]).toBeTruthy();
      expect(s[entry.tip]).toBeTruthy();
    }
  });

  it('states ratios that match the pixel sizes', () => {
    for (const entry of SIZES) {
      const [a = 0, b = 0] = entry.ratio.split(':').map(Number);
      expect(Math.abs(entry.width / entry.height - a / b) / (a / b)).toBeLessThan(0.02);
    }
  });

  it('keeps every safe area inside its image, and every template within what phones can draw', () => {
    for (const entry of SIZES) {
      if (entry.safe) {
        expect(entry.safe.x).toBeGreaterThanOrEqual(0);
        expect(entry.safe.y).toBeGreaterThanOrEqual(0);
        expect(entry.safe.x + entry.safe.width).toBeLessThanOrEqual(entry.width);
        expect(entry.safe.y + entry.safe.height).toBeLessThanOrEqual(entry.height);
      }
      expect(entry.width * entry.height).toBeLessThanOrEqual(4096 * 4096);
    }
  });

  it('holds the well-known sizes', () => {
    expect(byId('ig-portrait')).toMatchObject({ width: 1080, height: 1350 });
    expect(byId('yt-thumb')).toMatchObject({ width: 1280, height: 720 });
    expect(byId('yt-banner')).toMatchObject({
      width: 2560,
      height: 1440,
      safe: { width: 1546, height: 423 },
    });
    expect(byId('li-banner')).toMatchObject({ width: 1584, height: 396 });
    expect(byId('x-header')).toMatchObject({ width: 1500, height: 500 });
  });

  it('centres the YouTube banner safe area', () => {
    const safe = byId('yt-banner')?.safe;
    expect(safe && Math.abs(safe.x * 2 + safe.width - 2560)).toBeLessThanOrEqual(1);
    expect(safe && Math.abs(safe.y * 2 + safe.height - 1440)).toBeLessThanOrEqual(1);
  });
});

describe('filterSizes', () => {
  it('filters by platform and by use, together', () => {
    expect(filterSizes({ platform: 'all', use: 'all' })).toHaveLength(SIZES.length);
    const yt = filterSizes({ platform: 'youtube', use: 'all' });
    expect(yt.every((e) => e.platform === 'youtube')).toBe(true);
    expect(yt).toHaveLength(5);
    const profiles = filterSizes({ platform: 'all', use: 'profile' });
    expect(profiles.every((e) => e.use === 'profile')).toBe(true);
    expect(filterSizes({ platform: 'tiktok', use: 'post' })).toEqual([]);
  });
});

describe('calculate', () => {
  it('lists the filtered sizes in a table', () => {
    const readout = calculate({ platform: 'x', use: 'all' });
    expect(readout.summary?.text).toBe(s.showing(4));
    const table = readout.sections[0];
    expect(table?.kind === 'table' && table.rows[0]).toEqual([
      'X',
      s['x-post'],
      s.pixels(1600, 900),
      '16:9',
      s.tipXPost,
    ]);
  });

  it('says so when nothing matches', () => {
    expect(calculate({ platform: 'tiktok', use: 'post' })).toEqual({
      summary: { tone: 'info', text: s.noneMatch },
      sections: [],
    });
  });
});

describe('templates', () => {
  it('names the file after the size', () => {
    const entry = byId('ig-story');
    expect(entry && templateFileName(entry)).toBe('ig-story-1080x1920-template.png');
  });

  it('marks the circle for profile photos and scales text to the image', () => {
    const profile = byId('tt-profile');
    expect(profile && templateLayout(profile)).toMatchObject({
      width: 200,
      height: 200,
      circle: { cx: 100, cy: 100, r: 100 },
      safe: null,
      fontPx: 13,
    });
    const banner = byId('li-company');
    expect(banner && templateLayout(banner).fontPx).toBe(12);
  });
});
